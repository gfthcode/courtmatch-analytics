"""Build compact NBA season snapshots from official LeagueSeasonMatchups totals.

Use --cache PATH to replay a previously verified release or omit it to download
the public SportsDataverse releases. Only --apply changes the published set.
Requires duckdb. Game files supply roster membership and team splits. Season
totals are authoritative and must match all additive fields for every split.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.request import Request, urlopen

from portrait_ids import download_crosswalk, photo_catalogue
from matchup_team_splits import offense_team_splits

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
TAGS = ("nba_stats_matchups", "nba_stats_game_matchups")
PERIODS = [(year, kind) for year in range(2027, 2023, -1)
           for kind in ("regular", "playoffs") if (year, kind) != (2027, "playoffs")]
FIELDS = ["offense", "defense", "games", "possTenths", "points", "assists", "turnovers",
          "blocks", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "timeTenths", "teamPoints", "shootingFouls"]


def filenames(year: int, kind: str):
    season_type = "regular-season" if kind == "regular" else "playoffs"
    return f"leagueseasonmatchups_{season_type}_totals_{year}.parquet", f"game_matchups_{year}.parquet"


def get_bytes(url: str) -> bytes:
    request = Request(url, headers={"User-Agent": "CourtMatch-snapshot-import/1.0"})
    with urlopen(request, timeout=90) as response:
        return response.read()


def download(cache: Path) -> None:
    wanted = {name for p in PERIODS for name in filenames(*p)}
    releases = []
    for tag in TAGS:
        url = f"https://api.github.com/repos/sportsdataverse/sportsdataverse-data/releases/tags/{tag}"
        for asset in json.loads(get_bytes(url))["assets"]:
            if asset["name"] in wanted:
                if asset["browser_download_url"] != ORIGIN + tag + "/" + asset["name"]:
                    raise ValueError("Unexpected release URL")
                (cache / asset["name"]).write_bytes(get_bytes(asset["browser_download_url"]))
                releases.append({key: asset[key] for key in ("name", "browser_download_url", "size", "digest", "updated_at")})
    download_crosswalk(cache, get_bytes)
    (cache / "releases.json").write_text(json.dumps(releases), encoding="utf8")


def verified_assets(cache: Path, *, files=None, periods=None) -> dict:
    if files is None:
        files = json.loads((cache / "releases.json").read_text(encoding="utf8"))
    assets = {asset["name"]: asset for asset in files}
    if len(files) != len(assets):
        raise ValueError("Duplicate release asset")
    for period in PERIODS if periods is None else periods:
        for name, tag in zip(filenames(*period), TAGS):
            row = assets[name]
            if row["browser_download_url"] != ORIGIN + tag + "/" + name:
                raise ValueError(f"Untrusted release path {name}")
            raw = (cache / name).read_bytes()
            if len(raw) != row["size"] or "sha256:" + hashlib.sha256(raw).hexdigest() != row["digest"]:
                raise ValueError(f"Release digest mismatch for {name}")
            stamp = datetime.fromisoformat(row["updated_at"].replace("Z", "+00:00"))
            if stamp.tzinfo is None or stamp > datetime.now(timezone.utc):
                raise ValueError(f"Future-dated release {name}")
    return assets


def build_period(db, year: int, kind: str, cache: Path, stage: Path, assets: dict, teams: dict, rosters: dict) -> dict:
    totals, roster = filenames(year, kind)
    db.read_parquet(str(cache / totals)).create_view("totals", replace=True)
    db.read_parquet(str(cache / roster)).create_view("games", replace=True)
    digit = "2" if kind == "regular" else "4"
    season_type = "regular-season" if kind == "regular" else "playoffs"
    season = f"{year - 1}-{year % 100:02}"
    if db.sql("SELECT DISTINCT season,season_id,season_type,per_mode FROM totals").fetchall() != [
        (year, digit + str(year - 1), season_type, "totals")
    ]:
        raise ValueError(f"Season identity mismatch in {totals}")
    if db.sql("SELECT DISTINCT season FROM games").fetchall() != [(year,)]:
        raise ValueError(f"Season mismatch in {roster}")
    team_rows = db.execute("""
        WITH memberships AS (
          SELECT off_person_id pid, off_team_id tid, game_id FROM games WHERE season_type_id=?
          UNION SELECT def_person_id, def_team_id, game_id FROM games WHERE season_type_id=?
        )
        SELECT pid, tid, count(*) games FROM memberships GROUP BY pid, tid ORDER BY pid, games DESC, tid
    """, [digit, digit]).fetchall()
    memberships = {}
    for pid, tid, games in team_rows:
        if str(tid) not in teams or not games:
            raise ValueError(f"Invalid NBA team {tid} for {pid}")
        memberships.setdefault(pid, []).append([tid, games])
    names = db.sql("""
        SELECT off_player_id, off_player_name FROM totals
        UNION SELECT def_player_id, def_player_name FROM totals ORDER BY 1
    """).fetchall()
    if len(dict(names)) != len(names):
        raise ValueError(f"Ambiguous player identity in {totals}")
    missing = [(pid, name) for pid, name in names if pid not in memberships]
    if missing:
        raise ValueError(f"{len(missing)} players without verified team membership in {roster}: {missing[:6]}")
    players = [[pid, name, memberships[pid]] for pid, name in names]
    if kind == "regular":
        rosters[year] = {pid: (name, {teams[str(tid)] for tid, _ in periods}) for pid, name, periods in players}
    records = db.sql("""
        SELECT off_player_id,def_player_id,gp,partial_poss*10,player_pts,matchup_ast,
          matchup_tov,matchup_blk,matchup_fgm,matchup_fga,matchup_fg3_m,matchup_fg3_a,
          matchup_ftm,matchup_fta,matchup_time_sec*10,team_pts,sfl
        FROM totals ORDER BY off_player_id,def_player_id
    """).fetchall()
    rows, zero = [], []
    for values in records:
        if any(val is None or not float(val).is_integer() or val < 0 for val in values):
            raise ValueError(f"Invalid numeric field in {totals}: {values[:4]}")
        # Keep zero-exposure events visible for audit without treating them as matchup samples.
        (zero if values[3] == 0 else rows).append(list(map(int, values)))
    stints = offense_team_splits(db, digit, rows)
    split_pairs = len({(r[0], r[1]) for r in stints})
    source = assets[totals]["updated_at"]
    doc = {"version": 1, "season": season, "type": kind, "sourceUpdatedAt": source,
           "fields": FIELDS, "players": players, "rows": rows, "zeroPossessionEvents": zero,
           "offenseTeamSplits": stints}
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    file = f"tracking-{year}-{kind}.json.gz"
    (stage / file).write_bytes(gzip.compress(raw, compresslevel=7, mtime=0))
    return {"season": season, "type": kind, "file": file, "sha256": hashlib.sha256(raw).hexdigest(),
            "playerCount": len(players), "recordCount": len(rows), "sourceRecordCount": len(records),
            "splitPairCount": split_pairs, "splitRowCount": len(stints),
            "byOffenseTeamRecordCount": len(records) + len(stints) - split_pairs,
            "excludedZeroPossessions": len(records) - len(rows), "sourceUpdatedAt": source,
            "rosterUpdatedAt": assets[roster]["updated_at"], "sourceDigest": assets[totals]["digest"],
            "rosterDigest": assets[roster]["digest"]}


def build(cache: Path, stage: Path, directory: Path, apply: bool) -> None:
    import duckdb
    assets = verified_assets(cache)
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf8"))
    if manifest["league"] != "NBA" or manifest["isDemo"] or manifest["teams"] != "teams.json":
        raise ValueError("An NBA catalogue with a verified team directory is required")
    teams = {team["id"]: team["abbreviation"] for team in json.loads((directory / "teams.json").read_text(encoding="utf8"))}
    if len(teams) != 30:
        raise ValueError("Expected all 30 NBA teams")
    rosters = {}
    with duckdb.connect() as db:
        periods = [build_period(db, year, kind, cache, stage, assets, teams, rosters) for year, kind in PERIODS]
    photos = photo_catalogue(cache, rosters)
    known = dict(manifest.get("matchupPortraitIds", []))
    identities = dict(photos["matchupPortraitIds"])
    if any(identities.get(pid) != eid for pid, eid in known.items()):
        raise ValueError("Photo identity mapping changed or lost. Check source before publishing.")
    manifest.update(photos)
    print("Verified photo ID links:", photos["matchupPortraitRecordCount"])
    previous = {x["file"]: x for x in manifest.get("matchupSeasons", [])}
    for p in periods:
        prior = previous.get(p["file"])
        if prior and (p["sourceUpdatedAt"] < prior["sourceUpdatedAt"] or p["rosterUpdatedAt"] < prior["rosterUpdatedAt"]
                      or p["recordCount"] < prior["recordCount"] or p["playerCount"] < prior["playerCount"]
                      or p["splitPairCount"] < prior.get("splitPairCount", 0)
                      or p["splitRowCount"] < prior.get("splitRowCount", 0)):
            raise ValueError(f"Unexpected regression in {p['file']}. Review upstream revisions before publishing.")
        print(p["season"], p["type"], p["playerCount"], p["recordCount"], "excluded", p["excludedZeroPossessions"])
    manifest["matchupSeasons"] = periods
    manifest["matchupSeasonsRecordCount"] = sum(entry["recordCount"] for entry in periods)
    manifest["matchupSeasonsSource"] = "NBA Stats via SportsDataverse"
    (stage / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
    shutil.copyfile(directory / "teams.json", stage / "teams.json")
    subprocess.run(["node", str(ROOT / "scripts/validate-matchup-seasons.mjs"), str(stage)], check=True)
    if apply:
        for entry in periods:
            (stage / entry["file"]).replace(directory / entry["file"])
        (stage / "manifest.json").replace(directory / "manifest.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="Directory of release files and releases.json")
    parser.add_argument("--data", type=Path, default=ROOT / "data")
    parser.add_argument("--apply", action="store_true", help="Install the validated snapshot locally, manifest last")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(dir=args.data.parent) as temp:
        stage = Path(temp)
        if not args.cache:
            download(stage)
        build(args.cache or stage, stage, args.data, args.apply)

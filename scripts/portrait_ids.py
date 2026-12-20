"""Match display-only ESPN photo IDs to NBA identities already verified in the season rosters."""
from __future__ import annotations

import csv
import hashlib
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

TAG = "nba_crosswalk"
ORIGIN = f"https://github.com/sportsdataverse/sportsdataverse-data/releases/download/{TAG}/"
YEARS = (2024, 2025, 2026, 2027)
CODES = {"GS":"GSW","NY":"NYK","UTAH":"UTA","SA":"SAS","NO":"NOP","WSH":"WAS","PHO":"PHX"}


def name_key(name):
    text = unicodedata.normalize("NFKD", name.casefold())
    return re.sub(r"(?:jr|sr|iii|iv|ii)$", "", re.sub(r"[^a-z]", "", text))


def matches(row: dict, name: str, teams: set[str]) -> bool:
    # The join is always by official ID. Names and season membership only reject conflicts.
    code = row["team_abbreviation"]
    if CODES.get(code, code) not in teams or row["match_confidence"] != "1.0":
        return False
    if row["match_keys"] != "game_id+team+name+jersey" or not name_key(name):
        return False
    nba, espn = row["nba_player_name"], row["espn_full_name"]
    if row["match_method"] == "exact_name":
        return name_key(nba) == name_key(name) == name_key(espn)
    if row["match_method"] == "name_order":
        return len(nba.split()) == 2 and name_key(" ".join(reversed(nba.split()))) == name_key(espn) and name_key(name) in {name_key(espn), name_key(nba)}
    return False


def add_mapping(by_nba: dict, by_espn: dict, nba: int, espn: int) -> None:
    if nba <= 0 or espn <= 0 or by_nba.get(nba, espn) != espn or by_espn.get(espn, nba) != nba:
        raise ValueError(f"Conflicting photo IDs for NBA {nba}, ESPN {espn}")
    by_nba[nba], by_espn[espn] = espn, nba


def filename(year):
    return f"nba_player_crosswalk_{year}.csv"


def download_crosswalk(cache: Path, read) -> None:
    assets = json.loads(read(f"https://api.github.com/repos/sportsdataverse/sportsdataverse-data/releases/tags/{TAG}"))["assets"]
    sources = []
    for asset in assets:
        name = asset["name"]
        if name not in {filename(year) for year in YEARS}:
            continue
        if asset["browser_download_url"] != ORIGIN + name:
            raise ValueError("Unexpected player crosswalk URL")
        (cache / name).write_bytes(read(ORIGIN + name))
        sources.append({key:asset[key] for key in ("name","browser_download_url","size","digest","updated_at")})
    (cache / "crosswalk-releases.json").write_text(json.dumps(sources), encoding="utf8")


def photo_catalogue(cache: Path, rosters: dict) -> dict:
    assets = json.loads((cache / "crosswalk-releases.json").read_text(encoding="utf8"))
    files = {a["name"]: a for a in assets}
    if len(assets) != len(YEARS) or set(files) != {filename(y) for y in YEARS}:
        raise ValueError("Missing or duplicate player crosswalk")
    by_nba, by_espn, sources = {}, {}, []
    for year in YEARS:
        name = filename(year)
        asset = files[name]
        path = cache / name
        data = path.read_bytes()
        if (asset["browser_download_url"] != ORIGIN + name or asset["size"] != len(data)
                or asset["digest"] != "sha256:" + hashlib.sha256(data).hexdigest()):
            raise ValueError(f"Unverified player crosswalk {name}")
        if datetime.fromisoformat(asset["updated_at"].replace("Z", "+00:00")) > datetime.now(timezone.utc):
            raise ValueError(f"Future-dated player crosswalk {name}")
        sources.append({"year":year,"digest":asset["digest"],"updatedAt":asset["updated_at"]})
        for row in csv.DictReader(data.decode("utf8").splitlines()):
            if row["season"] != str(year):
                raise ValueError(f"Crosswalk season mismatch in {name}")
            if not row["nba_player_id"] or not row["espn_athlete_id"]:
                continue
            nba, espn = int(row["nba_player_id"]), int(row["espn_athlete_id"])
            if nba in rosters[year] and matches(row, *rosters[year][nba]):
                add_mapping(by_nba, by_espn, nba, espn)
    if not by_nba:
        raise ValueError("No usable photo identities")
    return {"matchupPortraitIds":sorted(by_nba.items()), "matchupPortraitRecordCount":len(by_nba),
            "matchupPortraitSources": sources}

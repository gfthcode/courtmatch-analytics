"""Create browser-safe CourtMatch JSON from suren504/surennba_stats exports.

This program is intentionally fail-closed. It never parses XLSX in the browser and
does not overwrite the published manifest until every output has been validated.
Provide a normalized player directory (JSON) so raw NBA ids can be joined to names.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import ssl
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
WORK_DATA = Path(os.environ.get("COURTMATCH_DATA_WORK_DIR", ROOT / "data"))
PUBLISHED = Path(os.environ.get("COURTMATCH_PUBLISHED_DATA_DIR", ROOT / "public" / "data"))
PREVIOUS_PUBLISHED = Path(os.environ.get("COURTMATCH_PREVIOUS_PUBLISHED_DATA_DIR", PUBLISHED))
MATCHUPS_URL = os.environ.get("COURTMATCH_MATCHUP_SOURCE", "https://raw.githubusercontent.com/suren504/surennba_stats/main/data/matchups/2025-26NBA_Regular_Matchups.xlsx")
PLAYTYPES_URL = os.environ.get("COURTMATCH_PLAYTYPE_SOURCE", "https://raw.githubusercontent.com/suren504/surennba_stats/main/data/2025-26_player_playtype.xlsx")
PLAYER_DIRECTORY = os.environ.get("COURTMATCH_PLAYER_DIRECTORY", "")
SEASON = os.environ.get("COURTMATCH_SEASON", "2025-26")


def latest_source_timestamp(rows: list[dict], label: str) -> str:
    updates: list[tuple[datetime, str]] = []
    for row in rows:
        value = row.get("updatedAt")
        if not isinstance(value, str):
            continue
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            continue
        if parsed.tzinfo is not None:
            updates.append((parsed.astimezone(timezone.utc), value))
    if not updates:
        raise ValueError(f"{label} source timestamps are required; refusing publication")
    return max(updates, key=lambda item: item[0])[1]


def download(source: str, destination: Path) -> Path:
    if source.startswith(("http://", "https://")):
        try:
            import certifi
            context = ssl.create_default_context(cafile=certifi.where())
        except ImportError:
            context = ssl.create_default_context()
        with urlopen(source, timeout=60, context=context) as response:
            destination.write_bytes(response.read())
        return destination
    path = Path(source)
    if not path.is_file():
        raise FileNotFoundError(f"Source not found: {source}")
    return path


def value(row, *names, default=0):
    for name in names:
        if name in row and row[name] is not None:
            try:
                return float(row[name])
            except (TypeError, ValueError):
                return default
    return default


def text(row, *names) -> str:
    for name in names:
        if name in row and row[name] is not None:
            candidate = str(row[name]).strip()
            if candidate and candidate.lower() != "nan":
                return candidate.split(".")[0] if candidate.replace(".", "", 1).isdigit() else candidate
    return ""


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


def validate_catalogue_stage(stage: Path) -> None:
    """Run the browser-facing validator before changing the public catalogue."""
    completed = subprocess.run(
        ["node", "scripts/validate-data.mjs", str(stage)],
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    if completed.returncode:
        detail = (completed.stderr or completed.stdout).strip()
        raise RuntimeError(f"staged NBA catalogue failed validation: {detail}")


def prepare_stage_id_maps(stage: Path) -> None:
    """Stage the verified player crosswalk and derive canonical team IDs."""
    source = WORK_DATA / "mappings"
    mappings = stage / "mappings"
    mappings.mkdir(parents=True, exist_ok=True)
    for name in ("player-id-map.json", "team-id-map.json"):
        path = source / name
        if path.is_file():
            shutil.copy2(path, mappings / name)
    environment = os.environ.copy()
    environment["COURTMATCH_ID_DATA_DIR"] = str(stage)
    environment["COURTMATCH_ID_MAPPINGS_DIR"] = str(mappings)
    completed = subprocess.run(
        [sys.executable, "scripts/build_id_maps.py"],
        cwd=ROOT,
        env=environment,
        text=True,
        capture_output=True,
    )
    if completed.returncode:
        detail = (completed.stderr or completed.stdout).strip()
        raise RuntimeError(f"staged NBA ID maps failed validation: {detail}")


def validate_stage(players: list[dict], teams: list[dict], matchups: list[dict], playtypes: list[dict]) -> None:
    """Validate foreign keys and basic numeric invariants before any public file moves."""
    player_ids = [player["id"] for player in players]
    team_ids = [team["id"] for team in teams]
    matchup_ids = [record["id"] for record in matchups]
    if len(player_ids) != len(set(player_ids)) or len(team_ids) != len(set(team_ids)) or len(matchup_ids) != len(set(matchup_ids)):
        raise ValueError("Refusing to publish duplicate ids")
    player_set, team_set = set(player_ids), set(team_ids)
    if any(player["teamId"] not in team_set for player in players):
        raise ValueError("Refusing to publish players with missing teams")
    if any(record["offensivePlayerId"] not in player_set or record["defensivePlayerId"] not in player_set for record in matchups):
        raise ValueError("Refusing to publish matchups with missing players")
    if any(record["playerId"] not in player_set for record in playtypes):
        raise ValueError("Refusing to publish play types with missing players")
    if any(record["matchupPossessions"] <= 0 or record["fieldGoalAttempts"] < 0 for record in matchups):
        raise ValueError("Refusing to publish invalid matchup metrics")


def load_players(source: str) -> list[dict]:
    if not source:
        raise RuntimeError("COURTMATCH_PLAYER_DIRECTORY is required; refusing to publish unmatched player ids")
    source_path = download(source, Path(tempfile.mkdtemp()) / "players.json")
    payload = json.loads(source_path.read_text(encoding="utf8"))
    if not isinstance(payload, list) or not payload:
        raise ValueError("Player directory must be a non-empty JSON array")
    required = {"id", "name", "chineseName", "teamId", "teamName", "teamAbbreviation", "position"}
    for player in payload:
        if not required.issubset(player):
            raise ValueError(f"Player directory record missing: {sorted(required-set(player))}")
        player.update({"id": str(player["id"]), "aliases": player.get("aliases", []), "shortName": player.get("shortName", player["name"]), "height": str(player.get("height", "")), "weight": float(player.get("weight", 0)), "jerseyNumber": str(player.get("jerseyNumber", "")), "headshotUrl": player.get("headshotUrl", ""), "league": "NBA"})
    return payload


def normalize_matchups(frame, player_ids: set[str], now: str) -> list[dict]:
    records = []
    for index, row in enumerate(frame.to_dict("records")):
        off = text(row, "personIdOff", "OFF_PLAYER_ID", "offensivePlayerId", "off_player_id")
        defender = text(row, "personIdDef", "DEF_PLAYER_ID", "defensivePlayerId", "def_player_id")
        possessions = value(row, "partialPossessions", "MATCHUP_POSS", "matchupPossessions", "possessions", "partial_poss")
        if not off or not defender or off not in player_ids or defender not in player_ids or possessions <= 0:
            continue
        records.append({"id": f"{SEASON}-regular-{index}-{off}-{defender}", "offensivePlayerId": off, "defensivePlayerId": defender, "season": SEASON, "seasonType": "regular", "league": "NBA", "matchupPossessions": round(possessions, 2), "points": value(row, "playerPoints", "PTS", "points", "player_pts"), "fieldGoalAttempts": value(row, "fieldGoalsAttempted", "FGA", "fieldGoalAttempts", "matchup_fga"), "fieldGoalsMade": value(row, "fieldGoalsMade", "FGM", "matchup_fgm"), "threePointAttempts": value(row, "threePointersAttempted", "FG3A", "threePointAttempts", "matchup_fg3a"), "threePointMade": value(row, "threePointersMade", "FG3M", "threePointMade", "matchup_fg3m"), "freeThrowAttempts": value(row, "freeThrowsAttempted", "FTA", "freeThrowAttempts", "matchup_fta"), "freeThrowsMade": value(row, "freeThrowsMade", "FTM", "freeThrowsMade", "matchup_ftm"), "turnovers": value(row, "turnovers", "TOV", "matchup_tov"), "assists": value(row, "assists", "AST", "matchup_ast"), "updatedAt": now})
    if len(records) < 500:
        raise ValueError("Refusing to publish fewer than 500 joined matchup records")
    return records


def normalize_playtypes(frame, player_ids: set[str], now: str) -> list[dict]:
    allowed = {"Isolation", "Transition", "PRBallHandler", "PRRollman", "Postup", "Spotup", "Handoff", "Cut", "OffScreen", "OffRebound", "Misc"}
    records = []
    for row in frame.to_dict("records"):
        player_id = text(row, "personId", "PERSON_ID", "playerId", "player_id")
        play_type = text(row, "playType", "PLAY_TYPE", "play_type").replace("PRRollMan", "PRRollman")
        possessions = value(row, "possessions", "POSS", "poss")
        if player_id not in player_ids or play_type not in allowed or possessions <= 0:
            continue
        ppp = value(row, "pointsPerPossession", "PPP", "ppp", default=None)
        percentile = value(row, "percentile", default=None)
        grouping = text(row, "type_grouping_custom", "type_grouping").lower()
        records.append({"playerId": player_id, "playType": play_type, "grouping": grouping if grouping in {"offensive", "defensive"} else "offensive", "possessions": round(possessions, 2), "pointsPerPossession": ppp, "percentile": percentile, "season": SEASON, "seasonType": "regular", "updatedAt": now})
    return records


def main() -> None:
    import pandas as pd
    now = datetime.now(timezone.utc).isoformat()
    with tempfile.TemporaryDirectory() as work:
        work_path = Path(work)
        players = load_players(PLAYER_DIRECTORY)
        player_ids = {player["id"] for player in players}
        player_stats = json.loads((WORK_DATA / "processed/nba-player-stats.json").read_text(encoding="utf8"))
        daily = json.loads((WORK_DATA / "processed/nba-daily.json").read_text(encoding="utf8"))
        if not player_stats or not daily:
            raise ValueError("NBA Stats API player averages and game logs are required for this release")
        if any(row.get("playerId") not in player_ids for row in player_stats + daily):
            raise ValueError("NBA Stats API rows reference a player outside the verified directory")
        if len({(row["playerId"], row["seasonType"]) for row in player_stats}) != len(player_stats):
            raise ValueError("NBA Stats API returned duplicate player season summaries")
        if len({row["id"] for row in daily}) != len(daily):
            raise ValueError("NBA Stats API returned duplicate daily game-log rows")
        matchups = normalize_matchups(pd.read_excel(download(MATCHUPS_URL, work_path / "matchups.xlsx")), player_ids, now)
        playtypes = normalize_playtypes(pd.read_excel(download(PLAYTYPES_URL, work_path / "playtypes.xlsx")), player_ids, now)
        teams = list({player["teamId"]: {"id": player["teamId"], "name": player["teamName"], "chineseName": player["teamName"], "abbreviation": player["teamAbbreviation"], "logoUrl": ""} for player in players}.values())
        position_report_path = WORK_DATA / "reports/player-position-report.json"
        position_report = json.loads(position_report_path.read_text(encoding="utf8")) if position_report_path.exists() else {}
        identity_report_path = WORK_DATA / "reports/player-directory-report.json"
        identity_report = json.loads(identity_report_path.read_text(encoding="utf8")) if identity_report_path.exists() else {}
        previous_manifest_path = PREVIOUS_PUBLISHED / "manifest.json"
        previous_manifest = json.loads(previous_manifest_path.read_text(encoding="utf8")) if previous_manifest_path.exists() else {}
        stats_updated = latest_source_timestamp(player_stats, "Player statistics")
        daily_updated = latest_source_timestamp(daily, "Daily player logs")
        directory_mode = "verified-cache" if identity_report.get("cachedDirectoryUsed") else "live"
        directory_updated = identity_report.get("cachedDirectoryGeneratedAt") if directory_mode == "verified-cache" else identity_report.get("generatedAt")
        directory_note = " · player identity directory: last verified NBA Stats cache" if directory_mode == "verified-cache" else " · player identity directory: NBA Stats API"
        manifest = {"provider": "github-json", "status": "stale", "league": "NBA", "lastUpdated": now, "version": f"{SEASON}-{datetime.now(timezone.utc).strftime('%Y%m%d')}", "coverage": f"{SEASON} NBA regular season + playoffs · NBA Stats API player stats and game logs · {position_report.get('mapped_position_count', 0)}/{position_report.get('total_players', len(players))} positions verified{directory_note}", "players": "players.json", "teams": "teams.json", "matchups": "matchups.json", "playerStats": "player-stats.json", "playerStatsSourceUpdatedAt": stats_updated, "daily": "daily.json", "dailyRecordCount": len(daily), "dailySourceUpdatedAt": daily_updated, "playtypes": "playtypes.json", "playerPlaytypesSourceUpdatedAt": previous_manifest.get("playerPlaytypesSourceUpdatedAt"), "playerCount": len(players), "matchupRecordCount": len(matchups), "playtypeRecordCount": len(playtypes), "positionMappingRate": position_report.get('mapping_success_rate', 0), "positionQualityReport": "reports/player-position-report.json", "playerDirectoryMode": directory_mode, "playerDirectorySourceUpdatedAt": directory_updated, "dataSource": "NBA Stats API + reference matchup and Synergy exports", "delivery": "GitHub JSON", "isDemo": False}
        if not manifest["playerPlaytypesSourceUpdatedAt"]:
            raise ValueError("existing verified Synergy source timestamp is required; refusing a partial catalog release")
        stage = work_path / "stage"; stage.mkdir()
        # Keep the separately verified season snapshots in a full catalogue refresh.
        for field in ("matchupSeasons", "matchupSeasonsRecordCount", "matchupSeasonsSource",
                      "matchupPortraitIds", "matchupPortraitRecordCount", "matchupPortraitSources"):
            manifest[field] = previous_manifest[field]
        for snapshot in manifest["matchupSeasons"]:
            name = snapshot["file"]
            if not isinstance(name, str) or not re.fullmatch(r"tracking-202[4-7]-(regular|playoffs)\.json\.gz", name):
                raise ValueError("Invalid tracking snapshot filename")
            shutil.copyfile(PREVIOUS_PUBLISHED / name, stage / name)
        validate_stage(players, teams, matchups, playtypes)
        for name, payload in (("players.json", players), ("teams.json", teams), ("matchups.json", matchups), ("player-stats.json", player_stats), ("daily.json", daily), ("playtypes.json", playtypes)):
            write_json(stage / name, payload)
        write_json(stage / "manifest.json", manifest)
        prepare_stage_id_maps(stage)
        validate_catalogue_stage(stage)
        # Data files first, manifest last: clients observe either the old complete dataset or the new complete dataset.
        PUBLISHED.mkdir(parents=True, exist_ok=True)
        for name in ("players.json", "teams.json", "matchups.json", "player-stats.json", "daily.json", "playtypes.json"):
            shutil.move(str(stage / name), str(PUBLISHED / name))
        for snapshot in manifest["matchupSeasons"]:
            name = snapshot["file"]
            shutil.move(str(stage / name), str(PUBLISHED / name))
        published_mappings = PUBLISHED / "mappings"
        published_mappings.mkdir(parents=True, exist_ok=True)
        for name in ("player-id-map.json", "team-id-map.json"):
            shutil.move(str(stage / "mappings" / name), str(published_mappings / name))
        shutil.move(str(stage / "manifest.json"), str(PUBLISHED / "manifest.json"))
    print(f"Published {len(matchups)} NBA matchup rows and {len(playtypes)} play-type rows")


if __name__ == "__main__":
    main()

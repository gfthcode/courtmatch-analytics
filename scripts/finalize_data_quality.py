"""Finalize manifest counts and freshness metadata before staged validation."""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ValueError(f"Required candidate input is missing or invalid: {path}: {error}") from error


def read_rows(data_dir: Path, manifest: dict, key: str) -> list:
    name = manifest.get(key)
    if not isinstance(name, str) or not name.endswith(".json") or "/" in name or "\\" in name or ".." in name:
        raise ValueError(f"Unsafe or missing manifest reference: {key}")
    path = (data_dir / name).resolve()
    if not path.is_relative_to(data_dir.resolve()):
        raise ValueError(f"Manifest reference escapes candidate data directory: {key}")
    rows = read_json(path)
    if not isinstance(rows, list):
        raise ValueError(f"Candidate data file must contain an array: {key}")
    return rows


def age_days(value: object, now: datetime) -> int:
    if not isinstance(value, str):
        raise ValueError("sourceUpdatedAt must be an ISO-8601 timestamp")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError(f"invalid sourceUpdatedAt timestamp: {value}") from error
    if parsed.tzinfo is None:
        raise ValueError(f"sourceUpdatedAt timestamp must include timezone: {value}")
    return max(0, (now - parsed.astimezone(timezone.utc)).days)


def finalize_manifest(data_dir: Path, now: datetime) -> dict:
    manifest_path = data_dir / "manifest.json"
    manifest = read_json(manifest_path)
    if not isinstance(manifest, dict) or manifest.get("league") != "NBA":
        raise ValueError("Cannot finalize quality metadata without an NBA manifest")

    count_fields = {
        "players": "playerCount",
        "teams": "teamCount",
        "matchups": "matchupRecordCount",
        "playerStats": "playerStatsFileRecordCount",
        "daily": "dailyRecordCount",
        "playtypes": "playtypeRecordCount",
        "teamPlaytypes": "teamPlaytypeRecordCount",
        "teamStats": "teamStatsRecordCount",
    }
    datasets = {key: read_rows(data_dir, manifest, key) for key in count_fields}
    for key, field in count_fields.items():
        manifest[field] = len(datasets[key])
    if manifest.get("playerStatsSeason"):
        manifest["playerStatsRecordCount"] = sum(
            row.get("season") == manifest["playerStatsSeason"] for row in datasets["playerStats"]
        )

    api = read_json(data_dir / "reports/nba-api-data-report.json")
    directory_report = read_json(data_dir / "reports/player-directory-report.json")
    if not isinstance(api, dict) or not isinstance(directory_report, dict):
        raise ValueError("Candidate quality reports must be JSON objects")

    refresh_mode = api.get("refreshMode")
    if refresh_mode not in {"live", "verified-cache", "unknown"}:
        raise ValueError(f"Invalid upstream refresh mode: {refresh_mode!r}")
    manifest["refreshMode"] = refresh_mode
    manifest["dataQualityCheckedAt"] = now.astimezone(timezone.utc).isoformat()
    manifest["positionMappingRate"] = directory_report.get(
        "positionMappingRate", manifest.get("positionMappingRate")
    )
    manifest["positionUnknownCount"] = directory_report.get("positionUnknownCount")
    manifest["nbaStatsDataThrough"] = api.get("lastGameDate")

    reasons: list[str] = []
    game_date = api.get("lastGameDate")
    try:
        game_age = max(0, (now.date() - datetime.fromisoformat(game_date).date()).days)
    except (TypeError, ValueError):
        game_age = None
    manifest["nbaStatsDataAgeDays"] = game_age
    if game_age is None:
        reasons.append("NBA 球员比赛日志缺少有效的最后比赛日期")
    elif game_age > 7:
        reasons.append(f"NBA 球员比赛日志截止 {game_date}，已 {game_age} 天无更新")
    if refresh_mode != "live":
        reasons.append("NBA Stats 未确认本轮上游实时刷新")
    if directory_report.get("officialDirectoryAvailable") is not True:
        reasons.append("球员目录未由本轮官方来源验证")
    rate = manifest["positionMappingRate"]
    if not isinstance(rate, (int, float)) or rate < 100:
        reasons.append(f"位置映射覆盖率未达到 100%（当前 {rate!r}），未知位置不作推测填充")

    source_specs = {
        "球员目录": ("playerDirectorySourceUpdatedAt", 30),
        "对位记录": ("matchupSourceUpdatedAt", 30),
        "球员统计与比赛日志": ("playerStatsSourceUpdatedAt", 30),
        "每日球员日志": ("dailySourceUpdatedAt", 30),
        "球员打法快照": ("playerPlaytypesSourceUpdatedAt", 30),
        "球队打法快照": ("teamPlaytypesSourceUpdatedAt", 30),
        "球队统计快照": ("teamStatsSourceUpdatedAt", 30),
    }
    source_ages: dict[str, int] = {}
    for label, (field, limit) in source_specs.items():
        age = age_days(manifest.get(field), now)
        source_ages[label] = age
        if age > limit:
            reasons.append(f"{label}源快照已 {age} 天，超过 {limit} 天新鲜度阈值")

    manifest["sourceAgeDays"] = source_ages
    manifest["staleReasons"] = reasons
    manifest["status"] = "stale" if reasons else "live"
    manifest["isDemo"] = False

    with NamedTemporaryFile("w", encoding="utf8", dir=data_dir, delete=False) as handle:
        json.dump(manifest, handle, ensure_ascii=False, separators=(",", ":"))
        handle.write("\n")
        temporary_path = Path(handle.name)
    temporary_path.replace(manifest_path)
    print(json.dumps({
        "status": manifest["status"],
        "refreshMode": refresh_mode,
        "counts": {field: manifest[field] for field in count_fields.values()},
        "positionMappingRate": rate,
        "staleReasons": reasons,
    }, ensure_ascii=False))
    return manifest


def main() -> None:
    data_dir = Path(os.environ.get("COURTMATCH_PUBLISHED_DATA_DIR", "data")).resolve()
    finalize_manifest(data_dir, datetime.now(timezone.utc))


if __name__ == "__main__":
    main()

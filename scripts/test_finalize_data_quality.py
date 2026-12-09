import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from finalize_data_quality import finalize_manifest


class FinalizeDataQualityTests(unittest.TestCase):
    def fixture(self, root: Path, stale_days: int = 0):
        reports = root / "reports"
        reports.mkdir()
        now = datetime.now(timezone.utc)
        fresh = (now - timedelta(days=1)).isoformat()
        older = (now - timedelta(days=stale_days)).isoformat()
        refs = {
            "players": ("players.json", [{"id": "2544"}]),
            "teams": ("teams.json", [{"id": "1610612747"}]),
            "matchups": ("matchups.json", [{"id": "g-1"}]),
            "playerStats": ("player-stats.json", [{"playerId": "2544", "season": "2026-27"}]),
            "daily": ("daily.json", [{"id": "d-1"}]),
            "playtypes": ("playtypes.json", [{"playerId": "2544"}]),
            "teamPlaytypes": ("team-playtypes.json", [{"teamId": "1610612747"}]),
            "teamStats": ("team-stats.json", [{"teamId": "1610612747"}]),
        }
        manifest = {
            "league": "NBA", "lastUpdated": fresh, "playerStatsSeason": "2026-27",
            "playerDirectorySourceUpdatedAt": fresh, "matchupSourceUpdatedAt": fresh,
            "playerStatsSourceUpdatedAt": fresh, "dailySourceUpdatedAt": fresh,
            "playerPlaytypesSourceUpdatedAt": fresh, "teamPlaytypesSourceUpdatedAt": older,
            "teamStatsSourceUpdatedAt": fresh,
        }
        for key, (name, rows) in refs.items():
            manifest[key] = name
            (root / name).write_text(json.dumps(rows), encoding="utf8")
        (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf8")
        (reports / "nba-api-data-report.json").write_text(json.dumps({
            "refreshMode": "live", "lastGameDate": now.date().isoformat(),
        }), encoding="utf8")
        (reports / "player-directory-report.json").write_text(json.dumps({
            "officialDirectoryAvailable": True, "positionMappingRate": 100, "positionUnknownCount": 0,
        }), encoding="utf8")
        return now

    def test_recounts_every_file_and_marks_old_source_stale(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            now = self.fixture(root, stale_days=45)
            result = finalize_manifest(root, now)
            self.assertEqual(result["playerCount"], 1)
            self.assertEqual(result["teamCount"], 1)
            self.assertEqual(result["playerStatsFileRecordCount"], 1)
            self.assertEqual(result["playerStatsRecordCount"], 1)
            self.assertEqual(result["sourceAgeDays"]["球队打法快照"], 45)
            self.assertEqual(result["status"], "stale")
            self.assertTrue(result["staleReasons"])

    def test_fresh_live_sources_are_marked_live(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            now = self.fixture(root)
            result = finalize_manifest(root, now)
            self.assertEqual(result["status"], "live")
            self.assertEqual(result["staleReasons"], [])
            self.assertEqual(result["refreshMode"], "live")

    def test_missing_source_timestamp_fails_closed(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            now = self.fixture(root)
            path = root / "manifest.json"
            manifest = json.loads(path.read_text())
            del manifest["dailySourceUpdatedAt"]
            path.write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError, "sourceUpdatedAt"):
                finalize_manifest(root, now)

    def test_missing_referenced_dataset_fails_closed(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            now = self.fixture(root)
            (root / "teams.json").unlink()
            with self.assertRaisesRegex(ValueError, "Required candidate input"):
                finalize_manifest(root, now)

    def test_rejects_path_traversal_in_manifest_dataset_reference(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            now = self.fixture(root)
            path = root / "manifest.json"
            manifest = json.loads(path.read_text())
            manifest["players"] = "../players.json"
            path.write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError, "Unsafe or missing manifest reference"):
                finalize_manifest(root, now)


if __name__ == "__main__":
    unittest.main()

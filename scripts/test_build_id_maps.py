"""Regression tests for official, complete entity-ID mappings."""
from __future__ import annotations
import unittest
from build_id_maps import build_team_id_map, validate_id_map


class OfficialIdMapTests(unittest.TestCase):
    def test_maps_every_canonical_nba_team_id_to_itself(self):
        teams = [
            {"id": "1610612745", "abbreviation": "HOU"},
            {"id": "1610612753", "abbreviation": "ORL"},
        ]
        self.assertEqual(build_team_id_map(teams), {
            "1610612745": "1610612745", "1610612753": "1610612753",
        })

    def test_rejects_duplicate_or_non_numeric_team_ids(self):
        with self.assertRaisesRegex(ValueError, "Duplicate official NBA team ID"):
            build_team_id_map([
                {"id": "1610612745", "abbreviation": "HOU"},
                {"id": "1610612745", "abbreviation": "ORL"},
            ])
        with self.assertRaisesRegex(ValueError, "numeric official NBA ID"):
            build_team_id_map([{"id": "HOU", "abbreviation": "HOU"}])

    def test_rejects_duplicate_team_abbreviations(self):
        with self.assertRaisesRegex(ValueError, "unique abbreviation"):
            build_team_id_map([
                {"id": "1610612745", "abbreviation": "HOU"},
                {"id": "1610612753", "abbreviation": "HOU"},
            ])

    def test_rejects_empty_map_and_display_name_keys(self):
        with self.assertRaisesRegex(ValueError, "non-empty"):
            validate_id_map({}, {"2544"}, "Player")
        with self.assertRaisesRegex(ValueError, "non-numeric"):
            validate_id_map({"LeBron James": "2544"}, {"2544"}, "Player")

    def test_rejects_uncovered_or_non_identity_canonical_ids(self):
        with self.assertRaisesRegex(ValueError, "incomplete"):
            validate_id_map({"2544": "2544"}, {"2544", "201939"}, "Player")
        with self.assertRaisesRegex(ValueError, "canonical identity"):
            validate_id_map({"1": "2544"}, {"2544"}, "Player")


if __name__ == "__main__":
    unittest.main()

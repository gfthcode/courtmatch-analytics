from pathlib import Path
import json
import tempfile
import unittest

from portrait_ids import add_mapping, matches, photo_catalogue


class PhotoIdentityTests(unittest.TestCase):
    def setUp(self):
        self.row = dict(team_abbreviation="GS", match_confidence="1.0", match_method="exact_name",
                        match_keys="game_id+team+name+jersey", nba_player_name="Stephen Curry", espn_full_name="Stephen Curry")

    def test_name_is_a_check_only_not_a_lookup(self):
        self.assertTrue(matches(self.row, "Stephen Curry", {"GSW"}))
        self.assertFalse(matches(self.row, "Stephen Curry", {"DEN"}))
        self.assertFalse(matches(self.row, "Seth Curry", {"GSW"}))
        for key, value in (("match_keys","name"), ("match_method","espn_id_carry"), ("match_confidence","0.99")):
            self.assertFalse(matches({**self.row, key:value}, "Stephen Curry", {"GSW"}))

    def test_verified_reversed_names_require_the_same_person(self):
        row = {**self.row, "match_method":"name_order", "team_abbreviation":"POR",
               "nba_player_name":"Hansen Yang", "espn_full_name":"Yang Hansen"}
        self.assertTrue(matches(row, "Yang Hansen", {"POR"}))
        self.assertFalse(matches(row, "Hansen Hansen", {"POR"}))

    def test_repeated_seasons_are_allowed_but_conflicting_ids_are_not(self):
        nba, espn = {}, {}
        for _ in range(3):
            add_mapping(nba, espn, 201939, 3975)
        self.assertEqual(nba, {201939:3975})
        for a,b in [(201939,1),(2,3975),(0,3)]:
            with self.assertRaises(ValueError):
                add_mapping(nba, espn, a, b)

    def test_missing_crosswalk_blocks_refresh(self):
        with tempfile.TemporaryDirectory() as directory:
            cache = Path(directory)
            (cache / "crosswalk-releases.json").write_text(json.dumps([]))
            with self.assertRaisesRegex(ValueError, "Missing"):
                photo_catalogue(cache, {})

    def test_current_stars_keep_separate_stable_identifiers(self):
        manifest = json.loads((Path(__file__).resolve().parents[1] / "data/manifest.json").read_text())
        ids = dict(manifest["matchupPortraitIds"])
        for nba, espn in ((201939,3975),(1629627,4395628),(203932,3064290),(1642905,5217746)):
            self.assertEqual(ids[nba], espn)
        self.assertEqual(len(set(ids.values())), len(ids))

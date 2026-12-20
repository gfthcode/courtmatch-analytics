import unittest

from matchup_team_splits import reconcile_stints, _tenths


class TeamSplitTests(unittest.TestCase):
    def setUp(self):
        self.total = [1, 2, 2, 81, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1290, 9, 0]
        self.a = (103, 11, [9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 140, 2, 0])
        self.b = (226, 12, [72, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1150, 7, 0])
        self.extra = (216, 12, [36, 2, 0, 0, 0, 1, 1, 0, 0, 0, 0, 350, 5, 0])

    def test_unique_set_of_games_matches_all_published_fields(self):
        expected = [[1, 2, 11, 1, *self.a[-1]], [1, 2, 12, 1, *self.b[-1]]]
        self.assertEqual(reconcile_stints(self.total, [self.a, self.extra, self.b]), expected)
        self.assertEqual(reconcile_stints(self.total, [self.b, self.a]), expected)

    def test_no_approximate_or_ambiguous_match(self):
        for i in range(3, len(self.total)):
            changed = self.total.copy()
            changed[i] += 1
            with self.assertRaises(ValueError):
                reconcile_stints(changed, [self.a, self.b])
        with self.assertRaisesRegex(ValueError, "Ambiguous"):
            reconcile_stints(self.total, [self.a, self.b, (229, 13, self.b[-1])])
        with self.assertRaisesRegex(ValueError, "Repeated"):
            reconcile_stints(self.total, [self.a, self.b, self.b])

    def test_rejects_invalid_metrics(self):
        for v in (-1, 7.3, None):
            with self.assertRaises(ValueError):
                reconcile_stints(self.total, [self.a, (226, 12, [v, *self.b[-1][1:]])])
        self.assertEqual(_tenths(10.099999999999998), 101)
        with self.assertRaises(ValueError):
            _tenths(10.11)

    def test_one_team_cannot_be_listed_as_a_trade(self):
        self.assertEqual(reconcile_stints(self.total, [self.a, self.extra, (226, 11, self.b[-1])]), [])
        with self.assertRaisesRegex(ValueError, "game count"):
            reconcile_stints(self.total, [self.a])

import unittest
from normalize_github_data import latest_source_timestamp


class SourceTimestampTests(unittest.TestCase):
    def test_uses_latest_timezone_aware_row_timestamp(self):
        rows = [
            {"updatedAt": "2026-12-07T23:00:00Z"},
            {"updatedAt": "2026-12-08T10:00:00+00:00"},
            {"updatedAt": "2026-12-08T18:00:00+08:00"},
        ]
        self.assertEqual(latest_source_timestamp(rows, "matchups"), "2026-12-08T10:00:00+00:00")

    def test_refuses_to_invent_a_timestamp_when_missing(self):
        with self.assertRaisesRegex(ValueError, "source timestamps are required"):
            latest_source_timestamp([{"updatedAt": None}], "matchups")


if __name__ == "__main__":
    unittest.main()

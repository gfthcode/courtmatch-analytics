from pathlib import Path
import unittest

SKILL = Path(__file__).resolve().parents[1] / "skills/trusted-data-publishing/SKILL.md"


class TrustedDataSkillTests(unittest.TestCase):
    def test_skill_has_frontmatter_and_all_eight_controls(self):
        content = SKILL.read_text(encoding="utf8")
        self.assertTrue(content.startswith("---\nname: trusted-data-publishing\n"))
        for section in (
            "Manifest state", "Structure and business rules", "Referential integrity",
            "Uniqueness", "Path safety", "Freshness", "CI and release", "Honest serving",
        ):
            self.assertIn(section, content)
        self.assertIn("Do not weaken a gate", content)
        self.assertIn("last validated publication", content)


if __name__ == "__main__":
    unittest.main()

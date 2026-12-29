from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class DataWorkflowPolicyTests(unittest.TestCase):
    def test_scheduled_integrity_workflow_is_read_only_validation(self):
        workflow = (ROOT / ".github/workflows/data-integrity.yml").read_text()
        self.assertIn("pull_request:", workflow)
        self.assertIn("schedule:", workflow)
        self.assertEqual(workflow.count("      - 'README.md'"), 2)
        self.assertIn("node --test scripts/*.test.mjs", workflow)
        self.assertIn("project-overview.mjs --check", workflow)
        self.assertNotIn("project-overview.mjs --write", workflow)
        self.assertNotIn("workflow_dispatch:", workflow)
        self.assertIn("contents: read", workflow)
        self.assertNotIn("contents: write", workflow)
        self.assertIn("validate-data.mjs", workflow)
        self.assertIn("courtmatch-integrity.log", workflow)
        self.assertIn("tail -n 80", workflow)

    def test_live_publishing_requires_manual_boolean_and_final_gates(self):
        workflow = (ROOT / ".github/workflows/sync-data.yml").read_text()
        self.assertIn("workflow_dispatch:", workflow)
        self.assertIn("publish_live:", workflow)
        self.assertIn("default: false", workflow)
        self.assertIn("inputs.publish_live == true", workflow)
        self.assertIn("github.ref == 'refs/heads/main'", workflow)
        self.assertIn("assert-live-candidate.mjs", workflow)
        self.assertIn("check-release-scope.mjs --allow", workflow)
        self.assertNotIn("schedule:", workflow)
        self.assertIn("previously published data remains", workflow)
        self.assertIn("shell: bash", workflow)
        self.assertNotIn("git add data", workflow)
        self.assertNotIn("git diff --cached --name-only", workflow)
        gates = ["validate-season-preview.mjs data", "assert-live-candidate.mjs data",
                 "data-release-paths.mjs", 'if (( ${#allowed[@]} )); then',
                 "git diff --exit-code HEAD -- README.md", "project-overview.mjs --write",
                 "project-overview.mjs --check", "allowed+=(README.md)", "git --literal-pathspecs add",
                 "check-release-scope.mjs --allow", "git commit", "git push"]
        positions = [workflow.index(gate) for gate in gates]
        self.assertEqual(positions, sorted(positions))


if __name__ == "__main__":
    unittest.main()

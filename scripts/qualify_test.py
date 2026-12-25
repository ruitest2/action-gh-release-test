"""Deterministic checks for case selection, evidence reuse and run visibility."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import qualify


class SuiteSelection(unittest.TestCase):
    def test_duplicate_writers_are_observations_not_a_release_gate(self):
        required = {name for suite in ("isolated", "legacy", "contracts") for name, _ in qualify.cases(suite)}
        self.assertIn("qualify-assets", required)
        self.assertNotIn("repro-duplicate-asset", required)
        self.assertEqual(list(qualify.cases("observations")), [
            ("repro-duplicate-asset", {"asset_name": asset, "expected_display_name": asset})
            for asset in ("shared.txt", ".config")
        ])


class AffectedCases(unittest.TestCase):
    known = {name for suite in ("isolated", "legacy", "contracts") for name, _ in qualify.cases(suite)}

    def test_every_case_belongs_to_an_area(self):
        self.assertEqual(self.known, qualify.LIFECYCLE | qualify.ASSETS | qualify.INPUTS | qualify.ALWAYS)

    def test_changes_select_their_area(self):
        self.assertIn("repro-many-files", qualify.affected(["src/assets.ts", "README.md"]))
        self.assertNotIn("repro-release-discussion", qualify.affected(["src/assets.ts"]))
        self.assertIn("qualify-metadata", qualify.affected(["src/metadata.ts"]))
        self.assertEqual(qualify.affected(["__tests__/run.test.ts", "RELEASE.md", ".github/workflows/main.yml"]), set())

    def test_shared_unknown_or_dependency_changes_select_everything(self):
        for path in ("src/run.ts", "src/retry.ts", "src/new-module.ts", "package-lock.json", "action.yml", "scripts/build.mjs"):
            self.assertIs(qualify.affected(["README.md", path]), qualify.EVERYTHING, path)


class EvidenceReuse(unittest.TestCase):
    now = datetime(2026, 12, 25, tzinfo=timezone.utc)
    key = {"workflow": "qualify-assets", "inputs": {}, "bundle": "b", "action_yml": "a", "harness": "h"}

    def row(self, **changes):
        return {**self.key, "conclusion": "success", "completed_at": "2026-12-24T00:00:00Z", "url": "u", **changes}

    def test_only_an_identical_key_is_reused(self):
        self.assertEqual(qualify.reusable([self.row()], self.key, self.now)["url"], "u")
        for field, value in (("bundle", "x"), ("action_yml", "x"), ("harness", "x"), ("workflow", "x"), ("inputs", {"v": "1"})):
            self.assertIsNone(qualify.reusable([self.row(**{field: value})], self.key, self.now), field)

    def test_failures_age_and_clock_errors_invalidate(self):
        old = (self.now - qualify.MAX_AGE - timedelta(seconds=1)).isoformat()
        self.assertIsNone(qualify.reusable([self.row(completed_at=old)], self.key, self.now))
        self.assertIsNone(qualify.reusable([self.row(completed_at="2026-12-26T00:00:00Z")], self.key, self.now))
        self.assertIsNone(qualify.reusable([self.row(conclusion="failure")], self.key, self.now))
        later = self.row(conclusion="failure", completed_at="2026-12-24T01:00:00Z")
        self.assertIsNone(qualify.reusable([later, self.row()], self.key, self.now), "a later failure must withdraw the pass")

    def test_final_commit_smoke_is_never_reused(self):
        key = {**self.key, "workflow": "e2e"}
        self.assertIsNone(qualify.reusable([self.row(workflow="e2e")], key, self.now))

    def test_harness_digest_follows_scripts_and_reusable_workflows(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            files = {".github/workflows/case.yml": "uses: ./.github/workflows/shared.yml", ".github/workflows/shared.yml": "run: scripts/a.cjs",
                     "scripts/a.cjs": "require('./b.cjs')", "scripts/b.cjs": "1", "scripts/unrelated.cjs": "1", "README.md": "scripts/a.cjs"}
            for name, text in files.items():
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                (root / name).write_text(text)
            before = qualify.harness_digest("case", root)
            (root / "scripts/unrelated.cjs").write_text("2")
            (root / "README.md").write_text("changed")
            self.assertEqual(qualify.harness_digest("case", root), before)
            for name in ("scripts/b.cjs", "scripts/a.cjs", ".github/workflows/shared.yml", ".github/workflows/case.yml"):
                text = (root / name).read_text()
                (root / name).write_text(text + " # changed")
                self.assertNotEqual(qualify.harness_digest("case", root), before, name)
                (root / name).write_text(text)


class RunVisibility(unittest.TestCase):
    def test_new_run_becomes_readable_without_redispatch(self):
        pending = subprocess.CompletedProcess([], 1, "", "gh: Not Found (HTTP 404)")
        visible = subprocess.CompletedProcess([], 0, '{"id": 123}', "")
        with patch("qualify.subprocess.run", side_effect=[pending, visible]) as api, patch("qualify.time.sleep"):
            self.assertEqual(qualify.get_run("123"), {"id": 123})
        self.assertEqual([c.args[0] for c in api.call_args_list],
                         [["gh", "api", f"repos/{qualify.REPO}/actions/runs/123"]] * 2)

    def test_denial_is_not_a_visibility_retry(self):
        denied = subprocess.CompletedProcess([], 1, "", "gh: Forbidden (HTTP 403)")
        with patch("qualify.subprocess.run", return_value=denied) as api, self.assertRaises(RuntimeError):
            qualify.get_run("123")
        api.assert_called_once()


if __name__ == "__main__":
    unittest.main()

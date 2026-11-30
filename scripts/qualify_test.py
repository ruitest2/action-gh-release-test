"""Deterministic regressions for dispatch acknowledgement vs run visibility."""
import subprocess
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

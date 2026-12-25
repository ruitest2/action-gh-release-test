import copy
import io
import subprocess
import unittest
from contextlib import redirect_stderr
from unittest.mock import patch

import merge_gate
from merge_gate import READY, STOP, WAIT, verdict, wait_until_ready

HEAD = "a" * 40
REQUIRED = ("build", "contracts")
PR = {"state": "open", "merged": False, "draft": False, "mergeable": True, "mergeable_state": "clean",
      "head": {"sha": HEAD}, "base": {"ref": "master"}}


def check(name, conclusion="success", status="completed", id=1):
    return {"name": name, "status": status, "conclusion": conclusion, "id": id}


PASSED = [check("build"), check("contracts")]


class Verdict(unittest.TestCase):
    def judge(self, checks=PASSED, behind=0, statuses=(), required=REQUIRED, **pr):
        return verdict({**copy.deepcopy(PR), **pr}, behind, checks, statuses, HEAD, required)[0]

    def test_ready_only_when_every_required_check_passed(self):
        self.assertEqual(self.judge(), READY)
        self.assertEqual(self.judge(PASSED + [check("optional", "skipped")]), READY)

    def test_missing_or_running_checks_wait(self):
        self.assertEqual(self.judge([]), WAIT)
        self.assertEqual(self.judge([check("build")]), WAIT)
        for status in ("queued", "in_progress", "waiting", "requested", "pending"):
            self.assertEqual(self.judge([check("build"), check("contracts", None, status)]), WAIT, status)
        self.assertEqual(self.judge(PASSED + [check("optional", None, "queued")]), WAIT)

    def test_any_other_conclusion_stops(self):
        for conclusion in ("failure", "timed_out", "action_required", "stale", "startup_failure", "skipped", "neutral", None):
            self.assertEqual(self.judge([check("build"), check("contracts", conclusion)]), STOP, conclusion)
        self.assertEqual(self.judge(PASSED + [check("optional", "failure")]), STOP)
        self.assertEqual(self.judge([check("build"), check("contracts", None, "new_status")]), STOP)

    def test_cancelled_is_never_success(self):
        self.assertEqual(self.judge([check("build"), check("contracts", "cancelled")]), WAIT)
        replaced = [check("build"), check("contracts", "cancelled", id=1), check("contracts", id=2)]
        self.assertEqual(self.judge(replaced), READY)
        self.assertEqual(self.judge(replaced[::-1]), READY)

    def test_a_newer_run_invalidates_an_older_success(self):
        self.assertEqual(self.judge(PASSED + [check("contracts", None, "queued", 2)]), WAIT)
        self.assertEqual(self.judge(PASSED + [check("contracts", "failure", id=2)]), STOP)

    def test_head_or_base_change_invalidates_results(self):
        self.assertEqual(self.judge(head={"sha": "b" * 40}), STOP)
        self.assertEqual(self.judge(behind=1), STOP)

    def test_state_review_and_protection_are_respected(self):
        self.assertEqual(self.judge(state="closed"), STOP)
        self.assertEqual(self.judge(merged=True), STOP)
        self.assertEqual(self.judge(draft=True), STOP)
        for state in ("blocked", "behind", "dirty", "draft", "has_hooks"):
            self.assertEqual(self.judge(mergeable_state=state), STOP, state)
        self.assertEqual(self.judge(mergeable=False), STOP)
        self.assertEqual(self.judge(mergeable=None), WAIT)
        self.assertEqual(self.judge(mergeable_state="unstable"), WAIT)

    def test_commit_statuses_count(self):
        self.assertEqual(self.judge(statuses=[{"context": "dco", "state": "success"}]), READY)
        self.assertEqual(self.judge(statuses=[{"context": "dco", "state": "pending"}]), WAIT)
        self.assertEqual(self.judge(statuses=[{"context": "dco", "state": "error"}]), STOP)

    def test_no_configured_checks_stops(self):
        self.assertEqual(self.judge(required=()), STOP)


class Waiting(unittest.TestCase):
    def run_states(self, *states, timeout=1000):
        clock, seen = [0], list(states)

        def sleep(seconds):
            clock[0] += seconds
        wait_until_ready(lambda: seen.pop(0), lambda state: (state, state), timeout, sleep, lambda: clock[0], lambda _: None)
        return seen

    def test_needs_two_consecutive_ready_reads(self):
        self.assertEqual(self.run_states(WAIT, READY, READY), [])
        self.assertEqual(self.run_states(READY, WAIT, READY, READY), [])

    def test_change_before_the_merge_stops(self):
        with self.assertRaises(SystemExit):
            self.run_states(READY, STOP)

    def test_timeout_is_not_success(self):
        with self.assertRaises(SystemExit):
            self.run_states(*[WAIT] * 10, timeout=30)

    def test_a_failed_read_never_merges(self):
        # The defect this script replaces: an API error was filtered out and read as done.
        failed = subprocess.CalledProcessError(1, "gh")
        with patch.object(merge_gate.subprocess, "run", side_effect=failed) as run, \
                patch("sys.argv", ["merge_gate.py", "softprops/action-gh-release", "1", HEAD]):
            with self.assertRaises(subprocess.CalledProcessError):
                merge_gate.main()
            self.assertFalse(any("PUT" in str(call) for call in run.mock_calls))

    def test_rejects_a_short_head(self):
        with patch("sys.argv", ["merge_gate.py", "softprops/action-gh-release", "1", "abc"]), redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit):
                merge_gate.main()


if __name__ == "__main__":
    unittest.main()

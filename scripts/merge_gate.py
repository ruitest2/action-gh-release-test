#!/usr/bin/env python3
"""Merge a reviewed PR only when every required check passed on its exact head.

python3 scripts/merge_gate.py owner/repo NUMBER FULL_HEAD_SHA [--dry-run] [--timeout SECONDS]

Only a completed success counts. A missing, pending or superseded check waits, and
anything else stops. The head must contain the current base, so the tested tree is
the merged tree. Nothing is cached: each poll reads the PR, base and checks again,
and once more directly before the merge. Reviews and branch protection stay in
force; this never uses an administrator bypass.
"""
import argparse
import json
import re
import subprocess
import sys
import time

# Checks that must exist and pass. A rename here must fail closed, never skip.
REQUIRED = {
    "softprops/action-gh-release": ("build", "contracts (ubuntu-24.04)", "contracts (windows-2025)"),
    "ruitest2/action-gh-release-test": ("contracts (ubuntu-latest)", "contracts (windows-latest)"),
}
WAIT, STOP, READY = "wait", "stop", "ready"
RUNNING = {"queued", "in_progress", "waiting", "requested", "pending"}


def verdict(pr, behind, checks, statuses, head, required):
    """Judge one consistent snapshot. Return (state, reason)."""
    if pr["head"]["sha"] != head:
        return STOP, f"head changed to {pr['head']['sha']}; review and test it again"
    if pr["state"] != "open" or pr["merged"]:
        return STOP, "pull request is not open"
    if pr["draft"]:
        return STOP, "pull request is a draft"
    if behind:
        return STOP, f"head misses {behind} commit(s) of {pr['base']['ref']}; update it and test again"
    if not required:
        return STOP, "no required checks are configured for this repository"

    # A later run replaces an earlier one with the same name, even a passing one.
    latest = {}
    for check in checks:
        if check["name"] not in latest or check["id"] > latest[check["name"]]["id"]:
            latest[check["name"]] = check
    waiting = [name for name in required if name not in latest]
    for name, check in sorted(latest.items()):
        if check["status"] in RUNNING:
            waiting.append(name)
        elif check["status"] != "completed":
            return STOP, f"{name}: unknown status {check['status']}"
        elif check["conclusion"] == "cancelled":
            # Usually superseded by a run that is not listed yet. Never a success.
            waiting.append(name)
        elif check["conclusion"] != "success" and (name in required or check["conclusion"] not in ("skipped", "neutral")):
            return STOP, f"{name}: {check['conclusion']}"
    for status in statuses:
        if status["state"] == "pending":
            waiting.append(status["context"])
        elif status["state"] != "success":
            return STOP, f"{status['context']}: {status['state']}"
    if waiting:
        return WAIT, "waiting for " + ", ".join(sorted(set(waiting)))

    # GitHub reports missing reviews and other protection rules here.
    if pr["mergeable"] is None or pr["mergeable_state"] == "unknown":
        return WAIT, "GitHub is still computing mergeability"
    if pr["mergeable_state"] == "unstable":
        # Lags for a few seconds after the last check. Wait for "clean"; never merge in this state.
        return WAIT, "GitHub still reports an unfinished or failed check"
    if pr["mergeable"] is not True or pr["mergeable_state"] != "clean":
        return STOP, f"GitHub reports merge state {pr['mergeable_state']}"
    return READY, f"{len(latest)} checks passed on {head}"


def api(path, *args):
    # A failed or truncated read raises. It must never look like an empty result.
    return json.loads(subprocess.run(["gh", "api", path, *args], check=True, text=True, stdout=subprocess.PIPE).stdout)


def snapshot(repo, number, head):
    pr = api(f"repos/{repo}/pulls/{number}")
    base = api(f"repos/{repo}/git/ref/heads/{pr['base']['ref']}")["object"]["sha"]
    behind = api(f"repos/{repo}/compare/{base}...{head}")["behind_by"]
    page = api(f"repos/{repo}/commits/{head}/check-runs?per_page=100&filter=latest")
    if page["total_count"] != len(page["check_runs"]):
        raise RuntimeError("incomplete list of checks")
    return pr, behind, page["check_runs"], api(f"repos/{repo}/commits/{head}/status?per_page=100")["statuses"]


def wait_until_ready(read, judge, timeout, sleep=time.sleep, clock=time.monotonic, report=print):
    """Poll until READY twice in a row. The second read guards the moment of the merge."""
    deadline, previous, confirmed = clock() + timeout, None, False
    while True:
        state, reason = judge(read())
        if reason != previous:
            report(f"{state}: {reason}")
            previous = reason
        if state == STOP:
            raise SystemExit(f"Not merging: {reason}")
        if state == READY and confirmed:
            return
        confirmed = state == READY
        if clock() >= deadline:
            raise SystemExit(f"Not merging: timed out, {reason}")
        sleep(2 if confirmed else 10)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("repo", choices=sorted(REQUIRED))
    parser.add_argument("number", type=int)
    parser.add_argument("head", help="reviewed 40-character head commit")
    parser.add_argument("--dry-run", action="store_true", help="judge without merging")
    parser.add_argument("--timeout", type=int, default=900)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.head):
        parser.error("head must be a full lowercase commit SHA")

    required = REQUIRED[args.repo]
    wait_until_ready(lambda: snapshot(args.repo, args.number, args.head),
                     lambda seen: verdict(*seen, args.head, required), args.timeout)
    if args.dry_run:
        return
    # GitHub refuses the merge if the head moved since the last read. Never retry blindly.
    result = api(f"repos/{args.repo}/pulls/{args.number}/merge", "-X", "PUT", "-f", "merge_method=squash", "-f", "sha=" + args.head)
    merged = result["sha"]
    tree = [api(f"repos/{args.repo}/git/commits/{sha}")["tree"]["sha"] for sha in (args.head, merged)]
    if tree[0] != tree[1]:
        sys.exit(f"Merged as {merged}, but its tree differs from the tested head. Inspect the base branch now.")
    print(f"merged {merged}")


if __name__ == "__main__":
    main()

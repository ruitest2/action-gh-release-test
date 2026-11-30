#!/usr/bin/env python3
"""Dispatch trusted consumer workflows; emit exact run URLs as JSON lines."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import time

REPO = "ruitest2/action-gh-release-test"
UPSTREAM = "softprops/action-gh-release"


def cases(suite):
    if suite == "isolated":
        yield "repro-make-latest", {}
        yield "repro-omit-name", {}
    elif suite == "legacy":
        for name in ("e2e", "repro-append-body", "repro-assets-output", "repro-assets-output-windows",
                     "repro-body-too-long", "repro-brace-glob", "repro-dm-asset", "repro-dotfile",
                     "repro-draft-false", "repro-empty-token", "repro-existing-release-ref-tag",
                     "repro-finalize-race", "repro-many-files", "repro-paren-asset", "repro-preserve-order",
                     "repro-previous-tag-release-notes", "repro-race", "repro-release-discussion",
                     "repro-target-commitish", "repro-unicode-asset", "repro-windows", "repro-windows-glob"):
            yield name, {}
        for mode in ("keep", "publish"):
            yield "repro-existing-draft", {"draft_mode": mode}
        for path in ("home-tilde", "working-directory"):
            yield "repro-home-tilde", {"path_case": path}
        for version in ("1.24.7", "1.26.4"):
            yield "repro-gitea-overwrite", {"gitea_version": version, "expected_second_run": "success"}
    elif suite == "observations":
        for asset in ("shared.txt", ".config"):
            yield "repro-duplicate-asset", {"asset_name": asset, "expected_display_name": asset}
    elif suite == "policy":
        for mode in ("blocked-tag", "invalid-action-token"):
            yield "repro-blocked-tag", {"control_mode": mode}
    elif suite == "contracts":
        for name in ("qualify-assets", "qualify-lookup", "qualify-metadata"):
            yield name, {}


def gh(*args):
    return subprocess.check_output(["gh", *args], text=True).strip()


def api(path, *args):
    return json.loads(gh("api", path, *args))


def emit(**row):
    print(json.dumps(row, sort_keys=True), flush=True)


def dispatch(ref, name, inputs):
    if name == "qualify-metadata":
        helper = Path(__file__).with_name("qualify-metadata.py")
        uri = subprocess.check_output([sys.executable, str(helper), "dispatch", ref], text=True).strip()
    else:
        uri = gh("workflow", "run", name + ".yml", "-R", REPO, "--ref", "main", "-f", "action_ref=" + ref,
                 *(arg for key, val in inputs.items() for arg in ("-f", key + "=" + val)))
    match = re.fullmatch(rf"https://github\.com/{REPO}/actions/runs/(\d+)", uri)
    if not match:
        raise RuntimeError(f"Dispatch response did not identify an exact run; inspect before retrying: {uri}")
    emit(workflow=name, inputs=inputs, action_ref=ref, url=uri, status="dispatched")
    return match[1]


# These older workflows intentionally retain fixtures when dispatched on their own.
# Only derive names from this invocation's returned run IDs; never delete by prefix.
RETAINED = {
    "repro-make-latest": ["v999999.{}1", "v999999.{}2"], "repro-assets-output": ["v713.{}1"],
    "repro-dotfile": ["v741.{}1"], "repro-home-tilde": ["vpath.{}"],
    "repro-race": ["v709.{}"], "repro-finalize-race": ["v709final.{}"], "repro-windows": ["v729.{}1"],
}


def clean_retained(tags):
    if not tags:
        return
    base = f"repos/{REPO}"

    def releases():
        rows = gh("api", "--paginate", f"{base}/releases?per_page=100", "--jq",
                  ".[] | [.tag_name, (.id | tostring), (.draft | tostring)] | @tsv")
        return [row for line in rows.splitlines() if (row := line.split("\t"))[0] in tags]

    def has_ref(tag):
        return any(r["ref"] == "refs/tags/" + tag for r in api(f"{base}/git/matching-refs/tags/{tag}"))

    matched = releases()
    for tag, release_id, _ in matched:
        url = f"{base}/releases/{release_id}"
        if api(url)["tag_name"] != tag:
            raise RuntimeError("release identity changed before cleanup; stopping")
        gh("api", "-X", "DELETE", url)
    for tag in sorted(tags):
        if has_ref(tag):
            gh("api", "-X", "DELETE", f"{base}/git/refs/tags/{tag}")
    if releases() or any(has_ref(tag) for tag in tags):
        raise RuntimeError("run-owned fixture still exists after cleanup")
    for tag in sorted(tags):
        emit(fixture=tag, releases_removed=sum(row[0] == tag for row in matched),
             drafts_removed=sum(row[0] == tag and row[2] == "true" for row in matched), cleanup="verified")


def get_run(run_id):
    # A successful dispatch can return its URL before the run is readable.
    # Retry only this read, never the dispatch or a failed workflow.
    for delay in (0, 2, 4, 8):
        if delay:
            time.sleep(delay)
        result = subprocess.run(["gh", "api", f"repos/{REPO}/actions/runs/{run_id}"],
                                capture_output=True, text=True)
        if result.returncode == 0:
            return json.loads(result.stdout)
        if "(HTTP 404)" not in result.stderr:
            raise RuntimeError(f"failed to read run {run_id}; check gh access before continuing")
    raise RuntimeError(f"dispatched run {run_id} not visible; inspect its URL before retrying")


def collect(pending, ref):
    ok = True
    tags = set()
    while pending:
        for run_id, (name, inputs) in list(pending.items()):
            run = get_run(run_id)
            if run["status"] != "completed":
                continue
            if (str(run["id"]) != run_id or run["path"] != f".github/workflows/{name}.yml"
                    or run["head_branch"] != "main" or run["event"] != "workflow_dispatch"):
                raise RuntimeError(f"unexpected identity for run {run_id}")
            for pattern in RETAINED.get(name, ()):
                tags.add(pattern.format(f"{run_id}.{run['run_attempt']}"))
            emit(workflow=name, inputs=inputs, action_ref=ref, harness_sha=run["head_sha"],
                 url=run["html_url"], attempt=run["run_attempt"], conclusion=run["conclusion"])
            ok &= run["conclusion"] == "success"
            del pending[run_id]
        if pending:
            time.sleep(20)
    clean_retained(tags)
    return ok


def main():
    groups = ("isolated", "legacy", "contracts", "policy", "observations")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action_ref", help="reviewed 40-character softprops/action-gh-release commit SHA")
    parser.add_argument("--suite", choices=groups, action="append", help="select group(s); default: isolated, legacy, contracts")
    parser.add_argument("--list", action="store_true", help="show workflows and inputs without any API calls")
    args = parser.parse_args()
    if not re.fullmatch("[0-9a-f]{40}", args.action_ref):
        parser.error("action_ref must be a lowercase 40-character commit, not a branch or tag")
    suites = args.suite or list(groups[:3])
    if len(set(suites)) != len(suites):
        parser.error("duplicate suite")
    if args.list:
        for suite in suites:
            for name, inputs in cases(suite):
                emit(suite=suite, workflow=name, inputs=inputs, action_ref=args.action_ref)
        return 0

    # GitHub accepts reachable fork commits via the upstream repository URL, too.
    # Never run such code with a write token or a testbed secret.
    if api(f"repos/{UPSTREAM}/compare/{args.action_ref}...master")["status"] not in ("ahead", "identical"):
        parser.error("action_ref must already be in trusted upstream master history")
    if api(f"repos/{REPO}/immutable-releases")["enabled"]:
        parser.error("this suite requires a mutable testbed; refusing to change its settings")

    ok = True
    for suite in groups:
        if suite not in suites:
            continue
        pending = {}
        for name, inputs in cases(suite):
            if suite == "isolated":
                for status in ("queued", "in_progress", "waiting", "requested", "pending"):
                    if api(f"repos/{REPO}/actions/runs?status={status}&per_page=1")["workflow_runs"]:
                        parser.error("isolated checks require an idle testbed; wait, then dispatch the isolated suite")
            run_id = dispatch(args.action_ref, name, inputs)
            pending[run_id] = (name, inputs)
            if suite == "isolated":
                ok &= collect(pending, args.action_ref)
        ok &= collect(pending, args.action_ref)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

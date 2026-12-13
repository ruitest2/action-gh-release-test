# Reviewed candidates (not a release gate)

Use the trusted testbed `main` workflow only. A testbed maintainer dispatches after reviewing the diff, including the generated distribution, CI and any unresolved threads. Use the PR number and the **two full SHAs you reviewed**, not branch names:

```bash
gh workflow run candidate.yml -R ruitest2/action-gh-release-test --ref main \
  -f pr="$PR" -f action_ref="$HEAD_SHA" -f base="$MASTER_SHA" -f reviewed_bundle="$REVIEWED_SHA256"
```

The dispatch is the maintainer's explicit review record, **not** a GitHub approval. From a trusted, clean checkout inspect the source and action metadata, run `npm ci && npm run build`, confirm `git diff --exit-code HEAD -- dist/index.js` and copy the first field of `shasum -a 256 dist/index.js` into `REVIEWED_SHA256`. Check upstream CI and review threads before dispatch. A separate reviewer is not required. Do not accept a digest supplied by a contributor.

Admission verifies the dispatcher and upstream PR author against the numeric allowlist (softprops and chenrui333), the repo IDs, a single commit authored and committed by the PR author directly on current master, and the reviewed digest against the immutable upstream bundle. Git author fields alone are not proof of identity. Forks, drafts, stale or dismissed reviews and outstanding change requests are rejected. Existing branch protection and approval rules still apply.

Only after admission does the asset contract receive a run-scoped testbed `contents: write` token; lookup and loopback use read access. No inherited secrets. Inspect the contracts, fixture cleanup and final admission check. Discard results if either SHA changes, review is withdrawn or verification fails. Dispatch anew, never rerun individual jobs. Do not dispatch individual write workflows with an unmerged SHA as a workaround. This does not authorize a release: after merge, use the unchanged master-only driver below.

Admission checks the installation's REST budget before validating the pinned candidate. The three-platform suite uses more than 100 requests for asset downloads and inventory checks alone. Leave 400 requests for the complete run, cleanup and unrelated activity. If below that floor, the job waits once for a reset within 15 minutes, then checks again. For longer waits, dispatch after the reported reset. This is a preflight, not a reservation: avoid overlapping large suites. On a cleanup failure, inspect only the exact `qual-assets-<run>-<attempt>-<os>-latest` fixtures, confirm the recorded tag target and release ID before removal and verify absence of both.

# Local transport, recovery and resource checks

`loopback.yml` runs both drivers against pinned v3.0.6 on testbed PRs and main, or the admitted SHA in `candidate.yml`. Check the final output file against the server state, including draft creation, publication, generated notes, append, multiline, empty and truncated bodies. Older bundles retain the original output contract; `created`, `tag_name` and `body` are asserted when declared by the checked-in manifest.

Run with Node 24 from the testbed on an isolated host with **trusted** source. No GitHub credential is needed. Both drivers verify the supplied full SHA and committed bundle; neither rebuilds it. They run the action against disposable loopback fixtures with synthetic tokens. A clean child environment is not a sandbox.

```bash
node scripts/faults.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"
node scripts/resources.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"
```

`faults` records requests and final diagnostics for authentication, throttling, server errors and connection loss. It compares committed mutation state, draft preservation, replacement failures, rerun IDs, URLs and downloaded bytes. A failed upload after deletion can leave the asset absent; replacement is not atomic.

`resources` emits JSON (`--csv` optional) for small files, streamed files, ordered uploads and injected 429/422 failures. The file counter measures concurrent asset handles, not sockets; RSS is the child high-water mark. Compare repeats on the same idle host. For bounded builds add `--expect-limit 4`, `8` or `16` to assert the compiled limit, stop scheduling on failure and drain in-flight uploads. This flag does not change the action. These measurements are not hosted throughput predictions.

For a single hosted comparison against v3.0.6, run `gh workflow run compare-resources.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$SHA"` with a full upstream master-history commit. Both bundles run on the same Linux runner against loopback, not the live asset service. Keep the per-workload results and the run URL.

For a local POSIX comparison, alternate the two trusted builds, saving each run separately:

```bash
node scripts/resources.mjs "$STABLE_CHECKOUT" "$STABLE_SHA" --representative > stable.json
node scripts/resources.mjs "$CANDIDATE_CHECKOUT" "$CANDIDATE_SHA" --representative --expect-limit 8 > candidate.json
```

`--representative` keeps the five checks above and adds 96 checksum/JSON sidecars, twelve 16 MiB streams, mixed sizes (128 B–8 MiB) in parallel and strict order, and paired stress cases. Compare sidecars with 20 vs 120 ms upload response delay and with a 64-descriptor child limit. Without `--expect-limit`, a verified `EMFILE` on that case is recorded as a failure outcome, never a successful upload; bounded builds must complete. Compare large streams with and without a nominal 50% CPU duty cycle (10 ms run/stop intervals, not a core quota). Only the child pauses; `pausedMs` records the observed pause intervals.

`wallMs` includes child startup through exit, not fixture creation. Rates count accepted files and bytes from first upload request to last response, not the whole action. `peakActive` counts simultaneous upload requests. Compare `failure`, rejected requests, unsent files, open failures (`emfile`), active uploads at the error diagnostic, and publications alongside rates. Every received upload is checked for exact length and digest; successful outputs must match the server's IDs and inventory.

# Qualifying a release

Use a trusted checkout of testbed `main`, Python 3.9+, and an authenticated `gh` that returns a run URL from `gh workflow run`. Run the previous stable first. For an annotated tag, use the **peeled commit**, not the tag object's SHA. The candidate must be the final commit in upstream `master`; replace the candidate **and rerun** if it changes.

```bash
set -e -o pipefail
repo=https://github.com/softprops/action-gh-release.git
previous=v3.0.4              # choose the actual previous stable release
stable=$(git ls-remote "$repo" "refs/tags/$previous^{}" | cut -f1)
test -n "$stable" || stable=$(git ls-remote "$repo" "refs/tags/$previous" | cut -f1)
candidate=$(git ls-remote "$repo" refs/heads/master | cut -f1)
python3 scripts/qualify.py "$candidate" --list
for sha in "$stable" "$candidate"; do
  python3 scripts/qualify.py "$sha" | tee "$sha.core.jsonl"
  # Only after explicit approval of the two run-owned tag-policy checks:
  python3 scripts/qualify.py "$sha" --suite policy | tee "$sha.policy.jsonl"
done
```

The driver dispatches reviewed workflows on testbed `main`. It reports exact URLs as it dispatches, then the harness SHA, run attempt, and conclusion. A non-success conclusion or cleanup error exits nonzero. `--suite isolated`, `--suite legacy`, and `--suite contracts` select parts of the default gate; `--list` performs no API calls. The `isolated` group requires an idle testbed: do not run the two refs concurrently. If a dispatch response is ambiguous, find the existing run before retrying.

## Upload integrity gate

On reviewed candidates, the loopback job also runs `node scripts/integrity.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"`. Run it again against the final master checkout. It expects the v3.1.0 output and integrity contract, not v3.0.6. The server keeps submitted payloads independent from response metadata, then checks actual downloads, IDs, failure diagnostics and mutation counts. A failed POST is not a receipt even if a stale list shows identical bytes. A real receipt may have no digest; a confirmed SHA-256 mismatch fails. The combined-output case exercises step output files above the job output budget, not promotion of an oversized job output.

## Optional ambiguity observation

`OBSERVE_AMBIGUOUS_UPLOAD=1 node scripts/faults.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"` models a failed upload followed by a same-name, equal-size asset belonging to a different writer. It compares actual downloaded bytes. A mismatch **fails** the observation, not the supported single-publisher suite. This is not a reason to delete the other asset or retry its replacement.

## Scenario ownership

All names below denote files in [`.github/workflows/`](.github/workflows/). The driver is the executable case inventory; this table explains what each group proves.

| Group | Scenarios | Workflows |
| --- | --- | --- |
| Contracts | Hosted Linux, Windows and macOS; Node runtime and committed bundle; overlapping globs, replacement, IDs, bytes and reruns | `qualify-assets` |
| Contracts | Published and draft metadata, historical target, generated/explicit notes, append, idempotence and valid vs denied writes | `qualify-metadata` (the driver invokes its fixture seeder) |
| Contracts | Bounded missing-tag lookup and pagination on a controlled inventory; real GitHub permission boundary and Gitea fallback | `qualify-lookup` |
| Isolated | Repo-wide latest selection; updating an existing named release without sending a name | `repro-make-latest`, `repro-omit-name` |
| Legacy | Basic release creation; draft reuse (keep/publish), prerelease transitions including moving tag; existing-tag update; linked discussion | `e2e`, `repro-existing-draft`, `repro-draft-false`, `repro-existing-release-ref-tag`, `repro-release-discussion` |
| Legacy | Existing body append, previous-tag notes, large body, explicit target commit | `repro-append-body`, `repro-previous-tag-release-notes`, `repro-body-too-long`, `repro-target-commitish` |
| Legacy | Concurrent create/finalize; empty input rejection | `repro-race`, `repro-finalize-race`, `repro-empty-token` |
| Legacy | Output fields on Linux and Windows; cross-platform paths, home and working-directory resolution | `repro-assets-output`, `repro-assets-output-windows`, `repro-windows`, `repro-windows-glob`, `repro-brace-glob`, `repro-home-tilde` |
| Legacy | Ordered uploads (not API display order), dotfiles, Unicode and parentheses, DexMetadata, high file counts, and Gitea replacement on both supported fixture versions | `repro-preserve-order`, `repro-dotfile`, `repro-unicode-asset`, `repro-paren-asset`, `repro-dm-asset`, `repro-many-files`, `repro-gitea-overwrite` |
| Policy | Distinguish a blocked tag from unrelated authentication failure. Each mode verifies the precise rejection and absence of leftover state. | `repro-blocked-tag` |
| Observations (opt-in, not a release gate) | Independent writers of ordinary and renamed assets | `repro-duplicate-asset` |

`qualify-assets` seeds a prerelease with multiline Unicode notes and then updates its assets without resupplying the body. When the action declares lifecycle or body outputs, compare creation vs reuse, the tag and both returned bodies with the GitHub API on all three operating systems. Use the loopback suite for generated, appended, empty and oversized notes.

### Same-name assets: acceptance vs observation

`qualify-assets` is the [#875](https://github.com/softprops/action-gh-release/issues/875) acceptance test: one publisher owns the tag. Its Linux job covers absent names with overwrite enabled and disabled, plus existing names with both identical and different bytes in both modes. Each checkpoint compares the canonical release ID, the complete asset inventory, action output IDs and downloaded bytes. Skips retain the original ID; changed-content replacements return the new ID. Identical-byte writes need not churn IDs. Unrelated assets must not change.

`--suite observations` runs `repro-duplicate-asset` outside the default release gate. A green sample does **not** make concurrent replacement supported. Both worker receipts must identify the same published release, and the final asset ID and downloaded bytes must match one submitted payload. Missing receipts, failed workers, an empty inventory or a wrong download fail the observation and the explicitly requested suite. Inspect the pre-cleanup summary for extra drafts separately. For production, collect build outputs and publish them from one job; across runs that target the same tag, serialize the publishers as well.

## Evidence and cleanup

Manual `e2e.yml` runs use testbed `main` and a checked-out upstream master-history commit (full SHA or a release tag). They reserve `ve2e.<run>.<attempt>` before executing the action. Arbitrary release-tag overrides are not supported: do not reuse a real tag as a smoke fixture. Only a successful reservation authorizes cleanup. A changed ref or release identity requires inspection, not forced deletion.

- Inspect assertion steps, not just the run icon. Known differences may be expected **only** on their exact baseline SHA. Record first failures and repaired reruns separately; a shared broken assertion is not evidence that either release works.
- Record the action SHA, bundle hash, harness SHA, run URLs and cleanup in `docs/action-gh-release-<version>-journal.md`. Preserve sanitized outcomes, not raw logs. For races, record extra drafts before cleanup: a published release existing does not establish uniqueness.
- Workflows clean their own run-owned state, or the driver removes fixtures retained by older standalone repros after recording the results. It uses full run/attempt tags and verifies release and ref absence. Never delete by prefix or clean the repository wholesale. After an interruption, use the dispatch receipts to identify only your own outstanding fixtures.
- After publication, resolve the version and major tags independently, compare their peeled commits to the qualified candidate, and dispatch `e2e.yml` **using each tag name**. Check both action checkout revisions, asset assertions and fixture cleanup. Tag-push smoke pinned inside the testbed is not a substitute.

```bash
for tag in v3.0.5 v3; do
  git ls-remote "$repo" "refs/tags/$tag" "refs/tags/$tag^{}"
  gh workflow run e2e.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$tag"
done
```

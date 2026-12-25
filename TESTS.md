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

# Consumer check of upstream master

[`consumer.yml`](.github/workflows/consumer.yml) runs the local contracts, then [`scripts/consumer.mjs`](scripts/consumer.mjs) against GitHub on Linux, Windows and macOS. It runs daily, but stops after its first job when the same bundle, `action.yml` and harness already passed that week. Dispatch it with a master-history SHA for a merged fix or a release candidate:

```bash
gh workflow run consumer.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$SHA" -f lanes="names publish"
```

| Lane | Proves |
| --- | --- |
| `names` | Files GitHub renames are replaced on a rerun, with new IDs, labels and downloaded bytes; a local conflict changes nothing |
| `globs` | Brace lists, number ranges, `**`, bracket escapes and native separators select the right files |
| `publish` | Capitalized booleans keep a draft and prerelease; publishing returns final URLs; `overwrite_files: no` keeps assets. Reports wall time |

Each lane uses its own tag, removes only that tag and its releases by ID, and fails if either is still visible. Add a lane only for behavior that depends on GitHub. Everything else belongs in the local drivers.

# Local transport, recovery and resource checks

`loopback.yml` runs [`scripts/contracts.sh`](scripts/contracts.sh) on every testbed push and PR against the version in [`scripts/released.json`](scripts/released.json), and against the admitted SHA in `candidate.yml`. Dispatch it by hand for merged master or a tag's peeled commit; it uses no credentials. Update `released.json` in the PR that records a release. All seven drivers run: `faults`, `identity`, `integrity`, `publication`, `admission`, `resources` and `regressions`. Windows runs `regressions` only, because the others use POSIX limits and signals.

```bash
scripts/contracts.sh "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"            # every driver
node scripts/regressions.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA" --group names --group publish
```

`regressions` pairs each hazard with the ordinary workflow it must not break. Its filename expectations are [recorded from GitHub](docs/github-asset-names.json), not computed. [`regressions-known.mjs`](scripts/regressions-known.mjs) lists the defects of published bundles by digest. The run fails if a listed defect is missing or another one appears, so the list cannot excuse a new build. Never add an unreleased candidate to it.

Check the final output file against the server state, including draft creation, publication, generated notes, append, multiline, empty and truncated bodies. Older bundles retain the original output contract; `created`, `tag_name` and `body` are asserted when declared by the checked-in manifest.

Run with Node 24 from the testbed on an isolated host with **trusted** source. No GitHub credential is needed. Both drivers verify the supplied full SHA and committed bundle; neither rebuilds it. They run the action against disposable loopback fixtures with synthetic tokens. A clean child environment is not a sandbox.

```bash
node scripts/faults.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"
node scripts/resources.mjs "$ABSOLUTE_ACTION_CHECKOUT" "$SHA"
```

`faults` records requests and final diagnostics for authentication, throttling, server errors and connection loss. It compares committed mutation state, draft preservation, replacement failures, rerun IDs, URLs and downloaded bytes. A failed upload after deletion can leave the asset absent; replacement is not atomic.

`resources` emits JSON (`--csv` optional). `--expect-limit` asserts a compiled request ceiling; it never changes scheduling. Use no limit for v3.0.6 and `96` for v3.1.0 and later. `--representative` requires POSIX signals and `ulimit`.

## Performance gate

Run before promotion, on a trusted idle host. Use separate clean checkouts, **absolute** paths, Node 24, and the full final upstream master SHA. The stable side is the version in [`scripts/released.json`](scripts/released.json); every comparison below reads it from there. When it changes, review the stable request limit in `compare-resources.mjs` and the fixture sizes in the same PR, before measuring a candidate. Never relax thresholds after observing one. Replay an older result directory with the harness revision recorded in its journal.

```bash
stable=$(jq -r .sha scripts/released.json)
node scripts/compare-resources.mjs "$STABLE_CHECKOUT" "$stable" "$CANDIDATE_CHECKOUT" "$SHA" --out "$NEW_RESULTS_DIR"
node scripts/compare-resources.mjs --summarize "$NEW_RESULTS_DIR"
gh workflow run compare-resources.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$SHA"
```

- Five rotating rounds per host, 17 workloads per build. Preserve every observation and the hosted `resource-results` artifact, even on failure. The replay command recomputes the gate from raw rounds, not the previous verdict. Record the full harness and action SHAs, distribution hashes, failures, controls and cleanup in the journal.
- Compare each workload's median paired wall-time ratio to 1 plus twice stable median absolute deviation divided by its median (maximum 10% allowance). Report median, MAD, range and, for 20+ rounds, p95. Compare request counts and paired peak RSS (no more than the larger of 16 MiB or 10% extra). A repeatable throughput regression still warrants investigation even if startup offsets it. No averaging across workloads or choosing only passing runs.
- `wallMs` includes child startup through exit, not fixture creation. Rates cover the window from first upload to last response, not the whole action. Verify submitted digests, inventory pages, IDs, output order, peak active requests, sockets, open asset handles and zero leaked handles. Never treat partial work as a speedup. Both builds must complete the 64-descriptor case.
- Exercise small files, sidecars at 20/120 ms, 100/500/1,000 assets, large binaries, mixed sizes, both ordered profiles, CPU duty cycling, V8 old-space pressure (not an RSS cap), descriptor pressure, 429, partial failure and a stalled response. A failed set must drain without publication or success outputs. A controlled stall is not proof of a transport deadline.

Run `node scripts/resources.mjs "$CANDIDATE_CHECKOUT" "$SHA" --wildcard --expect-limit 96` for the supplementary 96/105/500/1,000-file `asset-*` lane; alternate it with the stable build for 20 rounds. Separately run `node scripts/compare-replacements.mjs "$STABLE_CHECKOUT" "$CANDIDATE_CHECKOUT" "$SHA"` for five rotations of changed and mixed uploads, then kill and rerun controls. Keep the complete output on a fresh path. Do not score failed or incomplete transfers as fast successes.

Run the live comparison separately from other testbed writers. Plan first; `--execute` uses testbed credentials and creates disposable fixtures. It is not a release command.

```bash
python3 -B scripts/compare-live.py "$SHA"
python3 -B scripts/compare-live.py "$SHA" --execute --evidence "$NEW_LEDGER"
```

Run all three rotations (24 runs). Inspect step durations for GitHub (24 files and strict order) and the two complete Gitea lifecycles separately. The gate uses paired median differences, allowing twice baseline MAD capped at 10%, with a one-second timestamp resolution floor. The smaller batch and minimum three-minute spacing reduce write pressure; keep the 105-file core gate. Inspect IDs, downloads, observed order and verified absence, not only run conclusions. Use `--resume` with the same plan only after investigating a pre-write pause or a collection error on a successful run with a recorded receipt. The collector re-reads the original job logs privately (`gh api --allow-escape-sequences`) and rechecks identity, timing and cleanup before advancing. Never redispatch an ambiguous write or discard a failed run.

When a live Gitea timing differs, retain the original score. Run `gh workflow run compare-gitea.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$SHA"` to distinguish runner and image setup from action execution. It pulls each version once on its own runner, alternates the released version and the candidate across six rounds and starts a fresh Gitea container for each sample. `Gitea sample` logs report microseconds from setup through verified cleanup. Creation and overwrite must each pass the paired wall-time rule above. The full lifecycle includes container startup, so it is printed as `Gitea diagnostic` and never fails the run; maintainers approved this for v3.1.0. This does not replace cold-run results.

### Replacement evidence

`compare-replacements` counts from provider state, not client promises. `exposed` starts on admission of a DELETE of the original without a confirmed replacement; `gone` counts originals actually removed while still missing a correct canonical replacement. `missing` counts absent canonical names. It does not model the CDN.

The studies behind these limits are closed: [offline and provider prototypes](archive/replacement-lab/README.md) and the [live 105-file campaign](archive/live105/README.md).

# Qualifying a release

Qualify what consumers run: `dist/index.js` and `action.yml` at the exact commit to tag. Evidence belongs to those digests, not to a commit, so a later commit that changes only tests or documentation keeps it.

| Level | When | What | Cost |
| --- | --- | --- | --- |
| 1. Pull request | Every upstream PR, including forks and Dependabot | Unit tests, reproducible bundle, all local contract drivers | About 2 min, no live writes |
| 2. Upstream master | Daily, or by dispatch | `consumer.yml`: contracts and four live lanes on three platforms: renamed assets, file patterns, publication, and targets (`repository` with an explicit token, drafts without a tag, `fail_on_published_release`). Skips a repeat of the same bundle and harness in a week | 1 run |
| 3. Changed area | Before relying on a risky change | `qualify.py "$SHA" --affected-since "$BASE"` | The cases for the changed files |
| 4. Release | Once per final bundle | Full matrix, then the smoke on the final commit. Add `--suite policy` when tag, publication or permission handling changed | 33 cases, less what is reused |
| 5. Performance | Only when transfer, scheduling or resource code changed | [Paired comparison](#performance-gate) with the released version | 1 hosted run; live campaigns need a stated question and a stop rule first |

```bash
set -euo pipefail
sha=$(git ls-remote https://github.com/softprops/action-gh-release.git refs/heads/master | cut -f1)
python3 scripts/qualify.py "$sha" --plan     # read-only: what would run, and what is reused
python3 scripts/qualify.py "$sha"            # run the rest and record it
```

Use Python 3.9+, an authenticated `gh`, and a clean checkout of testbed `main`. The candidate must be in upstream `master` history. The driver prints exact run URLs and appends each completed case to [`docs/qualification-evidence.jsonl`](docs/qualification-evidence.jsonl). Commit that file with the version journal.

**Reuse.** A pass counts for another commit only when all of these match: workflow, inputs (including the service version), bundle digest, `action.yml` digest, and the digest of every harness file that case can reach. It expires after 30 days, because GitHub and runner images change without a commit. A later failure withdraws it. `e2e` always runs on the final commit. `--fresh` ignores the ledger. Never edit a row by hand.

**Selection.** `--affected-since` maps changed upstream files to cases. Shared code (`run.ts`, `retry.ts`), `action.yml`, dependencies, the build script and any unknown path select everything. Selection speeds up development; it does not replace level 4.

**Baselines.** The released version keeps its functional evidence in the same ledger, so do not run its matrix again. Timings are different: compare both builds in one job, never against a stored number.

**Decide gates before measuring.** Write the workload, limit and stop rule first. If a calculated lower bound already misses the limit, ask for a decision instead of collecting samples. Compare Gitea on its create and overwrite steps; container startup is a diagnostic. The replacement cost accepted for v3.1.0, with at most eight unresolved replacements, remains the baseline.

**Absolute time.** The `publish` lane reports wall time for creating and publishing a release. A paired comparison cannot show a delay that both versions share.

A failed case, a missing receipt or a cleanup error stops qualification. Read the original run before dispatching again, and keep the first result in the journal. The `isolated` group needs an idle testbed.

## Merging

`python3 scripts/merge_gate.py owner/repo NUMBER FULL_HEAD_SHA` merges a reviewed PR of either repository. It waits for every required check on that exact head, stops on any failure, a changed head or an outdated base, and reads everything again directly before merging. `--dry-run` only judges. Reviews and branch protection still apply. Do not replace it with `gh pr checks --watch`: a filtered error or a gap between two runs can look like success.

## Upload integrity gate

`scripts/contracts.sh` runs every local driver and is part of levels 1 and 2. Repeat it on a clean checkout of the final commit. The integrity server keeps submitted payloads independent from response metadata, then checks downloads, IDs, diagnostics and mutation counts. A failed POST is not a receipt even if a stale list shows identical bytes. A real receipt may have no digest; a confirmed SHA-256 mismatch fails.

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

Run `node scripts/identity.mjs "$CANDIDATE_CHECKOUT" "$SHA"`, `node scripts/publication.mjs "$CANDIDATE_CHECKOUT" "$SHA"` and `node scripts/admission.mjs "$CANDIDATE_CHECKOUT" "$SHA"` on the committed bundle. Require unique intended IDs, refusal before ambiguous writes, digest and identity checks before publishing drafts, no new DELETE after terminal headers and full draining of acknowledged deletions. Check surviving bytes and immutable skips. Separate original IDs deleted, unconfirmed outcomes, missing names and losses inherited from earlier runs. A limit of eight unresolved replacements does not bound cumulative loss.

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
for tag in "$VERSION" v3; do
  git ls-remote "$repo" "refs/tags/$tag" "refs/tags/$tag^{}"
  gh workflow run e2e.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$tag"
done
```

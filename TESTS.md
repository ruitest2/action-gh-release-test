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

Run `node scripts/resources.mjs "$CANDIDATE_CHECKOUT" "$SHA" --wildcard --expect-limit 96` for the supplementary 96/105/500/1,000-file `asset-*` lane; alternate it with the stable build for 20 rounds. Separately run `node scripts/replacement-lab/run.mjs compare "$STABLE_CHECKOUT" "$CANDIDATE_CHECKOUT" "$SHA"` for five rotations of changed and mixed uploads, then kill and rerun controls. Keep the complete output on a fresh path. Do not score failed or incomplete transfers as fast successes.

Run the live comparison separately from other testbed writers. Schedule outside the rolling hour of the standalone 105-file pagination check. Plan first; `--execute` uses testbed credentials and creates disposable fixtures. It is not a release command.

```bash
python3 -B scripts/compare-live.py "$SHA"
python3 -B scripts/compare-live.py "$SHA" --execute --evidence "$NEW_LEDGER"
```

Run all three rotations (24 runs). Inspect step durations for GitHub (24 files and strict order) and the two complete Gitea lifecycles separately. The gate uses paired median differences, allowing twice baseline MAD capped at 10%, with a one-second timestamp resolution floor. The smaller batch and minimum three-minute spacing reduce write pressure; keep the 105-file core gate. Inspect IDs, downloads, observed order and verified absence, not only run conclusions. Use `--resume` with the same plan only after investigating a pre-write pause or a collection error on a successful run with a recorded receipt. The collector re-reads the original job logs privately (`gh api --allow-escape-sequences`) and rechecks identity, timing and cleanup before advancing. Never redispatch an ambiguous write or discard a failed run.

When a live Gitea timing differs, retain the original score. Run `gh workflow run compare-gitea.yml -R ruitest2/action-gh-release-test --ref main -f action_ref="$SHA"` to distinguish runner and image setup from action execution. It pulls each version once on its own runner, alternates the released version and the candidate across six rounds and starts a fresh Gitea container for each sample. `Gitea sample` logs report microseconds from setup through verified cleanup. Creation and overwrite must each pass the paired wall-time rule above. The full lifecycle includes container startup, so it is printed as `Gitea diagnostic` and never fails the run; maintainers approved this for v3.1.0. This does not replace cold-run results.

### Archived campaign: v3.1.0 live 105-file replacement

This campaign is closed and is **not part of a normal release**. `live105.yml` and `scripts/live105*` still run, but only with their frozen v3.0.6, pre-release and v3.1.0 pins; they do not follow `released.json` and cannot measure a new candidate. The results and the accepted policy are in the [v3.1.0 journal](docs/action-gh-release-3.1.0-journal.md#preregistered-bulk-series--complete-december-1617-2026). The instructions below are kept for replaying that evidence.

For the final dual-policy assessment use `python3 -B scripts/live105.py --with-frozen --execute NEW_DIRECTORY`. This adds one exact frozen eight-slot control per pair, alternates the two controls around the candidate and preserves the hour-long bulk exclusion. Never mix profiles or resume a different harness. `scripts/live105-score.py` reports the original verdict and exit code unchanged. The separate **proposed** live result requires original creation gates, changed replacement against frozen using the same comparisons, and median candidate active time divided by its per-run `(sum(DELETE) + sum(upload POST)) / 8` floor at most 1.25. Include complete per-phase results, including failed comparisons. Neither result waives any other gate.

The distinct `--single-wave` diagnostic uses four binary/metadata/checksum triples (12 assets) per phase, and separate `perf12-` fixtures and ledgers. Use `python3 -B scripts/live105.py --single-wave --execute NEW_DIRECTORY` only on trusted main with explicit authorization. Keep an hour between any bulk run and a diagnostic, at least three minutes between small samples, and the same 61-second separation between phases. This isolates performance below the first 64-write pause. Compare the five complete pairs with the same per-phase wall, request and RSS limits. Neither a successful diagnostic nor a partial bulk run can be submitted as 105-file evidence. A failed action logs aggregate HTTP counters only, not credentials or response bodies. For each transport failure (at most eight) `LIVE105_FAILURE` adds the error class, allowlisted Undici/errno codes, origin label, whether headers and body were sent, timing relative to the request, the body and the current 61-second wave, and the socket's reuse count and idle time. Before cleanup, `LIVE105_RECONCILE` reads the release once: replaced, original, missing, mismatched, duplicate and unexpected names, with digests and downloaded bytes checked for every present asset. It never retries, deletes or uploads; a present replacement with correct bytes means the interrupted write committed. Stop on failed writes.

`python3 -B scripts/live105.py` prints the five-pair alternating order. Only an explicitly authorized comparison may use `--execute NEW_DIRECTORY` on trusted testbed main. It runs ten serialized samples with over an hour between completed jobs and the next dispatch. Each uses the same checked-in stable or candidate bundle, a unique prerelease and 105 new assets, then replaces all 105. Verify every receipt and every downloaded byte before replacing and after replacement. Credentials are scoped to this testbed. Stop on failed or ambiguous writes; reconcile the original run, never redispatch to improve timing.

If collection stops, investigate first. With the same trusted harness revision, `--resume EXISTING_DIRECTORY` collects the original dispatched IDs, checks completed workflow identity and cleanup, and compares any previously stored sample before advancing. An intent with no receipt blocks the run. Never remove an intent, receipt or sample to force a retry.

A preload counts asset handles, process resource usage and request-to-response-header latency. It forwards the real Undici requests to the same dispatcher with a conservative limit of 64 writes per wave and 61 seconds of cooldown after draining. This is a provider-paced comparison, not unrestricted burst throughput. `wallMs` includes pacing. `activeMs` subtracts measured quota waits only. Fixture preparation, downloads and cleanup are outside both clocks. The first 24 receipts are diagnostic, not a replacement for the 105-file gate.

Run `python3 -B scripts/live105-score.py NEW_DIRECTORY/samples.jsonl`. Require both existing wall rules on each phase (paired relative MAD gate and live absolute delta gate), the relative rule on active time independently, and the same per-pair request and RSS checks. Keep all samples, failures, IDs and original Gitea exceptions. No p95 claim from five action timings; use p95 only for the many individual API requests.

### Replacement safety frontier (offline only)

Replay the [archived observations](docs/action-gh-release-3.1.0-policy-observations.csv) from the repository root with Python 3. This reads only the 490 `frontier` timings (five rotating rounds per cell). Matching the report reproduces the **failed** comparisons, not release clearance.

```bash
set -o pipefail
python3 -B scripts/replacement-lab/frontier_score.py docs/action-gh-release-3.1.0-policy-observations.csv |
  diff -u docs/action-gh-release-3.1.0-frontier.csv -
```

The CSV retains build labels, not per-run bundle digests, temporary-name counts or descriptor-error flags. Raw timing JSONL additionally checks those fields. Compare median paired wall ratios against twice the stable relative MAD capped at 10%. Measurements include process startup through close, not subsequent download verification. Process FD sampling (every 3 ms in separate diagnostics) can miss peaks and count its own descriptor. See the [journal](docs/action-gh-release-3.1.0-journal.md) for the complete synchronous `safety` rerun, the separate incomplete ledger and historical identity outcomes. Neither fault series enters timing scores.

Optional fixture collection requires trusted absolute checkout paths on macOS or Linux with Node 24, no credentials and an empty external `OUT` directory. `STABLE` is `76df9a0d4636bcedaa4271df5a97749b18adabf5`, `FROZEN` is `bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3`, and `PILOT` must already contain the preserved local-only prototype bundle. That prototype is not distributed here and is not the bulk experiment below. Without it, use CSV replay only. Never dispatch or publish these experiments.

```bash
set -euo pipefail
set -C
lab="$PWD/scripts/replacement-lab"
digest=52adbf1f94401af60aa9a01decec374c10a6df46410e8618f226dee2f4169247
for suite in smoke frontier failure descriptors; do
  node "$lab/frontier.mjs" "$suite" "$STABLE" "$FROZEN" "$PILOT" "$digest" > "$OUT/$suite.jsonl"
done
python3 -B "$lab/frontier_score.py" "$OUT/frontier.jsonl" > "$OUT/summary.csv"
```

### Bulk replacement feasibility (offline, not an admission gate)

Use clean, trusted absolute checkouts of `softprops/action-gh-release` on Node 24. `STABLE` is v3.0.6 peeled to `76df9a0d4636bcedaa4271df5a97749b18adabf5`; `FROZEN` and a **disposable** `PILOT` start at `aa29aa0c8101f78575350c106ba845ed032368cc`. Run `npm ci` in the latter two. `OUT` is an existing empty output directory outside the checkouts. Only the control and experiments are built locally. Never push the pilot, use a real token, or substitute an experimental build for a release candidate.

```bash
set -euo pipefail
lab="$PWD/scripts/replacement-lab"
git -C "$PILOT" apply --check "$lab/prefetch.patch"
git -C "$PILOT" apply "$lab/prefetch.patch"
(cd "$PILOT" && npm run build)
node "$lab/build.mjs" "$FROZEN" "$OUT/build"
for suite in smoke faults recovery matrix; do
  node "$lab/run.mjs" "$suite" "$STABLE" "$FROZEN" "$OUT/build" "$PILOT" > "$OUT/$suite.jsonl"
done
python3 -B "$lab/score.py" "$OUT/matrix.jsonl" > "$OUT/summary.csv"
```

The live five-pair result is the reference for GitHub latency. This local matrix runs five rotating rounds, not a prediction of hosted throughput. Wall time spans process startup to exit. The byte checks follow exit and do not count as action calls. The server stores actual request bytes on disk, verifies SHA-256 and downloads all surviving IDs. The 8 ms and 120 ms delays apply to asset mutations; the constrained child has 64 descriptors and 64 MiB of V8 old space. An `EMFILE` or a rejected upload at the 1,000-asset ceiling is not a completed workload. `score.py` emits the flags for every cell; a successful report-generation exit is not a passing performance verdict.

`exposed` starts on admission of a DELETE of the original without a confirmed replacement; `gone` counts originals actually removed while still missing a correct canonical replacement. `missing` counts absent canonical names, even if the original has a backup. `temps` counts visible staging and backup entries. The model uses provider state, not CDN state. Treat `skip` as an intentional contract violation, not a fast path. Fault tests include explicit rejection, interrupted transport, cancellation, compensation denial, immutable writes and a new invocation against the surviving inventory. A rerun that refuses unknown temporary ownership is safe refusal, not automatic recovery.

`replacement-providers.yml` separately exercises just the provider APIs on disposable GitHub and local Gitea fixtures. Dispatch only on testbed main with explicit authorization and idle write capacity. Check public bytes separately from inventory and ID-based reads. A stale public response fails the experiment even if the ID is valid. Timings include deliberate readbacks and are not comparable to the action gates. Verify cleanup even on negative results.

# Qualifying a release

Qualify what consumers run: `dist/index.js` and `action.yml` at the exact commit to tag. Evidence belongs to those digests, not to a commit, so a later commit that changes only tests or documentation keeps it.

| Level | When | What | Cost |
| --- | --- | --- | --- |
| 1. Pull request | Every upstream PR, including forks and Dependabot | Unit tests, reproducible bundle, all local contract drivers | About 2 min, no live writes |
| 2. Upstream master | Daily, or by dispatch | `consumer.yml`: contracts and three live lanes on three platforms. Skips a repeat of the same bundle and harness in a week | 1 run |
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

# v3.1.0 pre-release qualification

**NO-GO under the no-performance-regression requirement.** No tag or upstream release was created. Correctness gates passed; small-file and high-latency batches materially regressed versus stable. Keep the verified SHA distinct from the published v3 tag. Do not promote without a measured correction and new exact-SHA qualification or an explicit change to the performance requirement.

| Revision | Exact upstream commit | Shipped dist/index.js SHA-256 |
| --- | --- | --- |
| v3.0.6 | `76df9a0d4636bcedaa4271df5a97749b18adabf5` | `e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba` |
| Starting master | `b9dd5662f990b32b8b01a61f5be9d7b5372326c5` | `381bf5418771827cb88fd9f4f2d0ce874fa794abd74c0d27fc926e135d0eef31` |
| [Prep merge](https://github.com/softprops/action-gh-release/pull/909) | `29f7d8d3776b6e2cd9f5e2807e6e230f893b6f62` | `efe6f77f09318e44435c7775e62ceb2da5267849db86cf451199e9f163b2aa6f` |

The final build passed formatting, both TypeScript checks, 305 tests, coverage and two reproducible builds from a clean locked install. Coverage: 97.00% statements, 95.26% branches, 96.36% functions and 97.56% lines. The default npm mirror did not serve a glob attestation (404). Explicit verification against the public npm registry succeeded: 88 verified signatures and 54 attestations, zero production audit findings. This is not an attestation for every dependency. Guarded promotion tests used only disposable remotes. No live GHES environment was available.

## Hardening chain

All candidates were dispatched by an authorized maintainer against a current upstream base and rebuilt bundle digest. Each passed the nine-job gate. The full trees of the PR head and squash merge were compared, and each merged SHA received its own smoke. The stronger integrity lane was introduced after the receipt fix and ran on the three subsequent candidate gates.

| Upstream | Exact reviewed head | Candidate | Squash merge | CI | Smoke |
| --- | --- | --- | --- | --- | --- |
| [#905](https://github.com/softprops/action-gh-release/pull/905) | `ec6e5fcf173a760c6c377c5062a2858ff9e4abd1` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49071869912) | `7556c4c042aea07212c0b4e7b759cdc3834f4cb7` | [pass](https://github.com/softprops/action-gh-release/actions/runs/49072018673) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49072021037) |
| [#906](https://github.com/softprops/action-gh-release/pull/906) | `47dc717f1426bb7b10cbbde18073b44f930116d5` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49072539954) | `b7c44cb66c376c5f8236ef04c1af399ec0ca0854` | [pass](https://github.com/softprops/action-gh-release/actions/runs/49072666217) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49072667708) |
| [#908](https://github.com/softprops/action-gh-release/pull/908) | `5930caf32d0a6fbed7c4b59eb9e6b464d62b520b` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49072942788) | `ddff59e470019cee10b7b5dbe25d267c72719ed8` | [pass](https://github.com/softprops/action-gh-release/actions/runs/49073069916) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073071464) |
| [#909](https://github.com/softprops/action-gh-release/pull/909) | `107e6da2117c452b78e55b7f28c683156afa1dde` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073346193) | `29f7d8d3776b6e2cd9f5e2807e6e230f893b6f62` | [pass](https://github.com/softprops/action-gh-release/actions/runs/49073471181) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073472615) |

## Failures reproduced and disposition

- **P1, TD-05 fixed.** The starting bundle failed seven of thirteen initial integrity cases. A single publisher could report the old asset after a POST 404, including delayed inventory, matching size, equal bytes with no receipt, and a second path resolving to the same name. A label retry could target an earlier ID. The correction requires the POST receipt. A label failure is best effort only for that ID. No new delete or POST retries were introduced.
- **P1, F8 fixed for supplied SHA-256 evidence.** Two cases still failed after the receipt fix: an incorrect digest in the POST receipt and one visible only on the listing. The first digest prototype missed errors in an intermediate label refresh and a partial listing superseded by another response. Those cases failed before the correction and passed afterward. The final candidate passed all 16 integrity scenarios. Streaming 128 KiB chunks bounds memory and requires no extra download. No provider digest means unverified, not verified. A mismatch discovered only after publication fails the action but cannot undo publication. Digest equality is not proof of ownership.
- **P1, read budgets fixed.** After a successful create, 403 and 429 with Retry-After 120 were read three times; persistent 503 nine times. Corrected counts are 1, 1 and 3. A lost create response now compares against the truncated body that went over the wire, not the oversized input. Permission errors and exhausted reads stop rather than initiating another mutation. A 10-second scheduling budget does not cancel an in-flight network operation. Use job-level timeouts. Mid-stream disconnect, stalled sibling drain, HTTP failures and lost responses were exercised; no fixed whole-upload timeout was added.
- **P1 open, performance.** The eight-worker limit prevents descriptor exhaustion and bounds failure fallout, but cannot match unbounded throughput for large collections of tiny files. Do not infer performance parity from green functional workflows. Measure a bounded, resource-aware alternative under the same stress and descriptor limits before changing the default. No new configuration input.
- **P2, independent writers unsupported.** [Changes requested on upstream #890](https://github.com/softprops/action-gh-release/pull/890#pullrequestreview-6318118077). Across 44 controlled loopback cases (parent, reviewed patch source, starting master, simulated port), suppressing stale DELETE 404s allowed deletion of peer ID 202 after POST 422; a subsequent 404/502 left no downloadable bytes. Starting master stopped on the stale delete. Overwrite disabled preserved the peer. No fork bundle received testbed credentials. No hosted independent-writer stress run was counted as a supported pass.
- **P2, compatibility limits.** Replacement is non-atomic; on upload failure inspect prior assets and rerun deliberately. Draft discovery remains bounded. The output test exercised 125,000 supplementary Unicode characters plus large asset metadata (1,100,788 bytes estimated as UTF-16 across the step outputs). It verified the step output file, not promotion to job outputs above GitHub's 1 MB budget. Prefer passing the ID between jobs. The body is untrusted; pass it via an environment variable rather than interpolating it into a script.

The local transport driver exercised 24 scenarios plus the separate ambiguous upload observation, which now stops at the failed POST and emits no outputs. Ordinary permission 403 and 401 made one request. Quota 403/429 each recovered after server guidance of one second. Lost update and upload connections did not cause blind write replay. Temporary draft and rerun checks compared downloaded bytes and IDs.

## Performance gate: hold

The [paired hosted run](https://github.com/ruitest2/action-gh-release-test/actions/runs/49074185059) used a single Ubuntu runner and loopback endpoints. Figures are one observation per revision; they are not GitHub network throughput. The [earlier comparison](https://github.com/ruitest2/action-gh-release-test/actions/runs/49071865136) tested the starting master, not the final candidate. Rates are for accepted bytes within the upload window, not end-to-end wall time. Failed scenarios are not throughput wins.

| Workload | Wall ms (stable → final) | MiB/s | Peak RSS MiB | Peak open files | Peak active uploads | Requests | Accepted files |
| --- | --- | --- | --- | --- | --- | --- | --- |
| small | 446.1 → 509.9 | 16.65 → 5.02 | 105.0 → 105.7 | 96 → 8 | 75 → 8 | 101 → 101 | 96 → 96 |
| large | 670.74 → 451.6 | 172.6 → 305.09 | 186.2 → 155.1 | 20 → 8 | 20 → 8 | 25 → 25 | 20 → 20 |
| preserve_order | 394.77 → 381.28 | 0.66 → 0.69 | 101.3 → 100.9 | 1 → 1 | 1 → 1 | 14 → 14 | 9 → 9 |
| rate_limit | 315.51 → 296.16 | — | 102.9 → 103.0 | 32 → 8 | 32 → 8 | 35 → 13 | 31 → 9 |
| partial_failure | 306.5 → 290.66 | — | 102.5 → 103.3 | 32 → 8 | 32 → 8 | 35 → 13 | 31 → 9 |
| checksums_metadata | 342.14 → 508.78 | 0.16 → 0.03 | 105.8 → 105.3 | 96 → 8 | 86 → 8 | 101 → 101 | 96 → 96 |
| large_streamed | 1268.28 → 608.43 | 181.96 → 465.62 | 299.8 → 267.3 | 12 → 8 | 12 → 8 | 17 → 17 | 12 → 12 |
| mixed | 546.25 → 360.74 | 134.39 → 262.81 | 149.0 → 132.5 | 32 → 8 | 32 → 8 | 37 → 37 | 32 → 32 |
| high_latency | 436.31 → 1718.22 | 0.06 → 0.01 | 105.8 → 105.5 | 96 → 8 | 96 → 8 | 101 → 101 | 96 → 96 |
| limited_fds | 257.47 → 493.99 | — | 105.8 → 105.2 | 3 → 8 | 2 → 8 | 5 → 101 | 2 → 96 |
| limited_cpu | 2555.85 → 1171.39 | 89.69 → 244.42 | 305.4 → 253.0 | 12 → 8 | 12 → 8 | 17 → 17 | 12 → 12 |
| mixed_ordered | 709.6 → 599.98 | 42.17 → 52.56 | 111.4 → 103.0 | 1 → 1 | 1 → 1 | 21 → 21 | 16 → 16 |

The real 105-asset GitHub action step took [8 seconds](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073274369) on stable and [16 seconds](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073817415) on the candidate. Both uploaded all 105 files. Release smoke took 6 seconds on both; ordered release steps took 8 seconds on both. Gitea lifecycle steps including setup, overwrite and teardown took 12 → 14 seconds on 1.24.7 and 13 → 10 seconds on 1.26.4. These are single hosted observations at whole-second precision, not a provider benchmark. The two Gitea candidates retained release ID 1, replaced asset ID 1 with 2, compared original and replacement downloads and verified removal of container, anonymous volumes and credential directory.

## Controlled POSIX benchmarks

Three runs of each committed bundle on the same Darwin arm64 host, Node 24.18.0; medians. The comparison uses `scripts/resources.mjs --representative`. Time covers action process startup to exit, not fixture creation. Rates are measured between first upload request and last response. Resource counts are uploaded-file handles, not all process descriptors. CPU pressure uses an approximate 50% duty cycle. The cap is eight, ordered execution is one.

| Workload | Stable wall ms | Initial master wall ms | Final wall ms | Stable → final MiB/s | Stable → final RSS MiB | Peak files | Peak active HTTP |
| --- | ---: | ---: | ---: | --- | --- | --- | --- |
| checksums_metadata | 203.36 | 438.85 | 424.22 | 0.28 → 0.03 | 123.1 → 116.5 | 96 → 8 | 96 → 8 |
| high_latency | 317.64 | 1640.94 | 1648.39 | 0.06 → 0.01 | 123.7 → 115.6 | 96 → 8 | 96 → 8 |
| large | 321.2 | 350.72 | 265.21 | 506.74 → 657.96 | 205.8 → 167.8 | 20 → 8 | 20 → 8 |
| large_streamed | 500.25 | 456.08 | 328.78 | 596.26 → 1185.59 | 333.2 → 256.9 | 12 → 8 | 12 → 8 |
| limited_cpu | 950.9 | 926.06 | 560.88 | 306.3 → 620.25 | 331.7 → 256.2 | 12 → 8 | 12 → 8 |
| mixed | 257.52 | 297.12 | 261.92 | 483.46 → 441.82 | 167.6 → 143.5 | 32 → 8 | 32 → 8 |
| mixed_ordered | 580.37 | 559.19 | 551.05 | 52.29 → 56.99 | 136.8 → 114.1 | 1 → 1 | 1 → 1 |
| limited_fds | 226.94 | 448.31 | 445.35 | not comparable | 114.4 → 116.3 | 3 → 8 | 2 → 8 |
| rate_limit | 238.65 | 249.35 | 251.81 | not comparable | 114.2 → 110.7 | 32 → 8 | 32 → 8 |
| partial_failure | 240.39 | 253.33 | 250.07 | not comparable | 114.4 → 109.8 | 32 → 8 | 32 → 8 |

Under the 64-descriptor limit, stable failed with EMFILE and accepted only two of 96 files (median); the candidate completed all 96. Both injected 429 and 422 failures kept the release unpublished. The candidate attempted 10 uploads and drained before reporting failure. Stable launched 32, with 29 still active at diagnosis. All measured file handles were closed by exit. The 96-file 120 ms workload has a response-delay floor of 1,440 ms with eight workers. The regression is real and should not be averaged away by the large-file improvements.

## Hosted regression gates

All 33 core cases and both separately authorized policy controls passed on each exact revision, attempt 1. [Harness `3794504642db2d075c6ac42c938e57b1bae62e7f`](https://github.com/ruitest2/action-gh-release-test/commit/3794504642db2d075c6ac42c938e57b1bae62e7f) ran both core matrices and the final policy controls. The stable policy controls used `4decb8820aa804c90558b629539ee7f184623bc7`. The invalid-token control reported bad credentials, not a ruleset error; the blocked-tag test deleted its own rejected draft. Post-verification found no remaining temporary rulesets. The driver removed nine retained fixtures per revision, including the intentional Windows draft. Both race inspections reported zero extra drafts before cleanup. A final API and tag inventory found no tracked run or metadata-seed fixtures from this round.

| Scenario | v3.0.6 | Final prep |
| --- | --- | --- |
| e2e | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073248022) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073791882) |
| qualify-assets | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073487777) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073969720) |
| qualify-lookup | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073489772) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073971871) |
| qualify-metadata | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073499122) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073980379) |
| repro-append-body | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073250130) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073794264) |
| repro-assets-output | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073252330) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073796391) |
| repro-assets-output-windows | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073254685) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073798373) |
| repro-body-too-long | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073257128) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073800423) |
| repro-brace-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073259287) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073802524) |
| repro-dm-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073261470) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073804680) |
| repro-dotfile | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073263774) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073806568) |
| repro-draft-false | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073265901) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073808639) |
| repro-empty-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073268060) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073810830) |
| repro-existing-draft draft_mode=keep | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073295898) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073839105) |
| repro-existing-draft draft_mode=publish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073297917) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073841283) |
| repro-existing-release-ref-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073270206) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073813062) |
| repro-finalize-race | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073272259) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073815254) |
| repro-gitea-overwrite gitea_version=1.24.7 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073304404) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073847592) |
| repro-gitea-overwrite gitea_version=1.26.4 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073306570) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073849818) |
| repro-home-tilde path_case=home-tilde | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073300142) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073843577) |
| repro-home-tilde path_case=working-directory | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073302233) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073845705) |
| repro-make-latest | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073134035) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073682140) |
| repro-many-files | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073274369) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073817415) |
| repro-omit-name | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073216554) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073761810) |
| repro-paren-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073276449) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073819393) |
| repro-preserve-order | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073278650) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073821488) |
| repro-previous-tag-release-notes | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073280895) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073823512) |
| repro-race | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073282936) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073825638) |
| repro-release-discussion | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073285465) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073827760) |
| repro-target-commitish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073287312) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073830097) |
| repro-unicode-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073289444) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073832188) |
| repro-windows | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073291682) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073834527) |
| repro-windows-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073293845) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49073836872) |
| repro-blocked-tag control_mode=blocked-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49071388502) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49074101418) |
| repro-blocked-tag control_mode=invalid-action-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49071390621) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49074103603) |

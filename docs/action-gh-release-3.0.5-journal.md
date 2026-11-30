# v3.0.5 consumer qualification

**Pre-release decision: pass.** On the mutable testbed, 37 applicable cases passed on each exact commit: 34 legacy, isolated and policy cases plus three domain workflows. Historical baseline exceptions were observed, not silently skipped. No result below was borrowed from a different candidate.

| Upstream revision | Committed `dist/index.js` SHA-256 |
| --- | --- |
| Prior stable `v3.0.4` peeled to [`8a0cd651e5b2365bd640854a3fa5dfc70e4875f3`](https://github.com/softprops/action-gh-release/commit/8a0cd651e5b2365bd640854a3fa5dfc70e4875f3) | `5eae738ba4e7f70d40b6d30b7de70a53daa781270f3febf4abe6593026d360a2` |
| Final `v3.0.5` candidate [`88b783939ccdbabad21b9a37510aed7fad5f2e60`](https://github.com/softprops/action-gh-release/commit/88b783939ccdbabad21b9a37510aed7fad5f2e60) | `522e1bcf709b6da20984dd112ceed1e8c5feaa1b18036662883f383ce8e43fce` |

[Upstream CI](https://github.com/softprops/action-gh-release/actions/runs/46355697457) passed on the final master SHA. Its release build matched the committed bundle; formatting, type checking and 209 upstream tests passed. [Reproduce the gate](../TESTS.md).

## Domain evidence

| Contract | v3.0.4 | Final candidate | What was verified |
| --- | --- | --- | --- |
| Assets and runtime | [46355194282](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355194282) | [46355718974](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355718974) | Linux, Windows and macOS checked the committed bundle, upload receipts, replacement, outputs and downloaded bytes. Only the exact stable SHA allowed the known extra upload; the candidate uploaded once per resolved path. |
| Metadata | [46355198911](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355198911) | [46355725452](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355725452) | Historical draft/asset/name updates, unchanged metadata and read-only no-op, genuine denials, generated and explicit notes. Stable reproduced the known historical PATCH denials and doubled generated block. The candidate retained exactly one generated block. |
| Lookup | [46355682968](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355682968) | [46355755805](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355755805) | Controlled 200-row inventory and pagination: 239,126 bytes of historical REST responses versus 8,988 bytes of metadata plus two selected hydrations on the candidate. Real GitHub denied writes and real Gitea fallback passed. This is request-shape evidence, not a benchmark of a production repository. |

[Lookup regression before the fix](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355681666): the superseded candidate stopped when a listed draft disappeared during hydration. [Upstream fix](https://github.com/softprops/action-gh-release/pull/874) continues only for an individual missing candidate; the corrected final run found the surviving release. Permission, service and repository-level errors still stopped before mutation. The inventory simulates a paginated service; it did not create 200 public releases.

The metadata suite covers the generated-notes and no-op changes consolidated in [upstream PR 872](https://github.com/softprops/action-gh-release/pull/872), including [generated notes](https://github.com/softprops/action-gh-release/pull/844) and [unchanged metadata](https://github.com/softprops/action-gh-release/pull/852). Exact error classes and state after denial matter as much as the successful updates.

## Legacy, isolated, and policy evidence

Each link is the **successful assertion run**, including both outcomes of negative tests. The four originally failing legacy probes are documented below, not counted as successes.

| Workflow and case | v3.0.4 | Final candidate |
| --- | --- | --- |
| `e2e` | [46354790640](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354790640) | [46355821970](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355821970) |
| `repro-append-body` | [46354793469](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354793469) | [46355824564](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355824564) |
| `repro-assets-output` | [46354796364](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354796364) | [46355827141](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355827141) |
| `repro-assets-output-windows` | [46354799489](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354799489) | [46355829920](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355829920) |
| `repro-blocked-tag` (control_mode=blocked-tag) | [46355535938](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355535938) | [46356084808](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356084808) |
| `repro-blocked-tag` (control_mode=invalid-action-token) | [46355538877](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355538877) | [46356087550](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356087550) |
| `repro-body-too-long` | [46354802071](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354802071) | [46355832503](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355832503) |
| `repro-brace-glob` | [46354805337](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354805337) | [46355835106](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355835106) |
| `repro-dm-asset` | [46354808258](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354808258) | [46355837850](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355837850) |
| `repro-dotfile` | [46354811331](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354811331) | [46355840905](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355840905) |
| `repro-draft-false` | [46354814400](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354814400) | [46355843753](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355843753) |
| `repro-duplicate-asset` (asset_name=.config) | [46354866366](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354866366) | [46355897025](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355897025) |
| `repro-duplicate-asset` (asset_name=shared.txt) | [46354863745](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354863745) | [46355894389](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355894389) |
| `repro-empty-token` | [46355191894](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355191894) | [46355846523](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355846523) |
| `repro-existing-draft` (draft_mode=keep) | [46354852364](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354852364) | [46355883122](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355883122) |
| `repro-existing-draft` (draft_mode=publish) | [46354855402](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354855402) | [46355885439](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355885439) |
| `repro-existing-release-ref-tag` | [46354819937](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354819937) | [46355849158](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355849158) |
| `repro-finalize-race` | [46354822724](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354822724) | [46355851897](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355851897) |
| `repro-gitea-overwrite` (gitea_version=1.24.7) | [46354869482](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354869482) | [46355899832](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355899832) |
| `repro-gitea-overwrite` (gitea_version=1.26.4) | [46354872138](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354872138) | [46355902871](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355902871) |
| `repro-home-tilde` (path_case=home-tilde) | [46354858134](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354858134) | [46355888218](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355888218) |
| `repro-home-tilde` (path_case=working-directory) | [46354860868](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354860868) | [46355891315](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355891315) |
| `repro-make-latest` | [46354430075](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354430075) | [46356202853](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356202853) |
| `repro-many-files` | [46354825409](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354825409) | [46355855225](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355855225) |
| `repro-omit-name` | [46354500162](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354500162) | [46356294860](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356294860) |
| `repro-paren-asset` | [46355194627](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355194627) | [46355858398](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355858398) |
| `repro-preserve-order` | [46355648407](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355648407) | [46355860745](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355860745) |
| `repro-previous-tag-release-notes` | [46354834308](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354834308) | [46355863602](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355863602) |
| `repro-race` | [46354837083](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354837083) | [46355866329](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355866329) |
| `repro-release-discussion` | [46354840327](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354840327) | [46355869526](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355869526) |
| `repro-target-commitish` | [46354843615](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354843615) | [46355872246](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355872246) |
| `repro-unicode-asset` | [46355188682](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355188682) | [46355875391](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355875391) |
| `repro-windows` | [46355542036](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355542036) | [46355877958](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355877958) |
| `repro-windows-glob` | [46354849442](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354849442) | [46355880412](https://github.com/ruitest2/action-gh-release-test/actions/runs/46355880412) |

### Harness revisions

- Stable legacy sweep: [`4adb6cb0`](https://github.com/ruitest2/action-gh-release-test/commit/4adb6cb01dba8571bfb9ea795fbf0760a6920d62). Corrected stable probes: [`0640ec11`](https://github.com/ruitest2/action-gh-release-test/commit/0640ec11a61bc3117bdc744e725f23c8cef462f1) and [`6c5fcbcb`](https://github.com/ruitest2/action-gh-release-test/commit/6c5fcbcb0d7783771ad0b617efd4a66dd6da8264) ([PR 27](https://github.com/ruitest2/action-gh-release-test/pull/27)); policy/Windows: [`73181996`](https://github.com/ruitest2/action-gh-release-test/commit/731819965f9448ca793bd82a5a3d1bc9ba822208) ([PR 28](https://github.com/ruitest2/action-gh-release-test/pull/28)).
- Final legacy/isolated/policy: [`75c84333`](https://github.com/ruitest2/action-gh-release-test/commit/75c843339c0a930ad3380fb2d949faaf414e214a) (27 runs) and [`c493fc0f`](https://github.com/ruitest2/action-gh-release-test/commit/c493fc0f2d0ffd595d64574c3466c7142badf375) (7 runs); only the lookup suite changed between them.
- Assets and metadata: stable [`9fd86274`](https://github.com/ruitest2/action-gh-release-test/commit/9fd862742076de652a56388ec5f82f274a889080), final [`ed64db0d`](https://github.com/ruitest2/action-gh-release-test/commit/ed64db0df34bcedb1e10d2bba066584c19fc64e9). Lookup: [`b7cd92d9`](https://github.com/ruitest2/action-gh-release-test/commit/b7cd92d9f9cfaa1c544955803e98304ee0e3bfd3) on both revisions.

### Repaired comparisons

| Initial stable failure | Repair |
| --- | --- |
| `repro-empty-token` [46354817255](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354817255) | An explicitly empty input is not an omitted input. Require the exact missing-token annotation and no release or tag. |
| `repro-paren-asset` [46354828010](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354828010) | The Windows raw filename was normalized; the display label and SHA-256 match the original upload. |
| `repro-preserve-order` [46354831407](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354831407) | The API list order is not upload order. The repaired check reads ordered start/completion pairs and also asserts the three uploaded filenames. |
| `repro-unicode-asset` [46354846431](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354846431) | An unescaped bracket prevented the second upload. Both files now match a strict glob and are distinguished by payload SHA-256; GitHub may reject a four-byte display label. |

The previous unrelated-rejection sentinel [intentionally failed](https://github.com/ruitest2/action-gh-release-test/actions/runs/46354809229) even after validating cleanup. The corrected verifier requires a single matching rejection, no policy-diagnostic match, and no release, tag or fixture left behind. A failed or skipped workflow cannot satisfy this gate.

## Fixture cleanup

Both domain suites that create GitHub fixtures verified their absence; the Gitea fixtures were disposable. For legacy runs that normally retain evidence, the driver or operator removed only exact run/attempt fixtures. The stable same-tag race produced **one published release and two extra drafts**; this final-candidate sample produced **one published release and no extra drafts**. These observations do not prove the race has been eliminated. After both sweeps, a paginated inventory found no remaining campaign-owned releases (including drafts), tags or tag-policy fixtures.

## Published tags

[v3.0.5 release](https://github.com/softprops/action-gh-release/releases/tag/v3.0.5). An independent `git ls-remote` readback returned two distinct annotated tag objects, both peeling to the qualified `88b783939ccdbabad21b9a37510aed7fad5f2e60` commit:

| Published ref | Tag object | Upstream tag CI |
| --- | --- | --- |
| `v3.0.5` | `bf086daee56da7ada83549cda7cd1bdfa0780815` | [46356473651](https://github.com/softprops/action-gh-release/actions/runs/46356473651) |
| `v3` | `79ade1b0108a09296cab4edce196ffe93c37fbdc` | [46356530943](https://github.com/softprops/action-gh-release/actions/runs/46356530943) |

**Post-release result: 7 of 8 consumer runs passed.** Both basic smokes, both draft-reuse checks and both previous-tag release-notes checks passed. The additional concurrent duplicate-upload probe passed using `v3.0.5` and failed using `v3`: a worker received a 404 referring to “update a release asset”; the published release then had no assets. The error wording does not establish the HTTP method. Both tags select the same code. This is [upstream #875](https://github.com/softprops/action-gh-release/issues/875), not evidence of tag drift.

| Post-publication check | `v3.0.5` | `v3` |
| --- | --- | --- |
| Release and upload smoke | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356607901) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356618307) |
| Existing draft reuse | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356610547) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356620715) |
| Previous-tag release notes | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356615636) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356625621) |
| Concurrent duplicate upload | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356613059) | **[failed: 404 and missing final asset](https://github.com/ruitest2/action-gh-release-test/actions/runs/46356623057)** |

The two concurrency fixtures required explicit removal. Final readback confirmed no release or tag fixtures from any of these eight runs remained.

## #875: independent publishers vs a single publisher

**Finding:** publishing the same asset name from independent jobs can leave a published release with no downloadable asset. A worker's success is not a receipt for the final state. Use one publisher per release tag, and collect the build outputs before publishing. `overwrite_files: false` is a skip policy, not a lock. These observations do not identify which HTTP request failed or establish that v3.0.5 introduced the behavior.

Independent-writer observations on testbed [`e7d350fc`](https://github.com/ruitest2/action-gh-release-test/commit/e7d350fc6c2ca15bb58fd3b0c1b5e1df470485b4), attempt 1. The two jobs used initially absent run-owned tags and the same filename with different worker payloads. The operator verified the published inventory and downloaded the surviving asset ahead of cleanup; the old workflow's green icon alone did not check bytes.

| Pinned revision | Runs | Final readback |
| --- | --- | --- |
| v3.0.4 | [1](https://github.com/ruitest2/action-gh-release-test/actions/runs/46359927391), [2](https://github.com/ruitest2/action-gh-release-test/actions/runs/46359934045), [3](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360235959), [4](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360238624), [5](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360241826) | All five published assets matched submitted bytes (workers 2, 2, 1, 2, 2). Run 5 also left one empty draft before cleanup. Five intact downloads do not rule out intermittent loss. |
| v3.0.5 | [1](https://github.com/ruitest2/action-gh-release-test/actions/runs/46359930706), [2](https://github.com/ruitest2/action-gh-release-test/actions/runs/46359937033) | Run 1 downloaded worker 1's bytes. In run 2 one worker reported success, the other reported a 404 referring to “update a release asset,” and the published release had **zero assets**. This was a failure. |

All seven observations had their run-owned releases (including drafts) and tag refs removed; absence was verified. They did not test every possible scheduling order, pre-seeded concurrent writers, or the same failure on v3.0.4.

**Single-publisher controls passed.** Each run below used the pinned upstream commit and committed bundle identified at the top of this journal. Linux exercised the existing asset with identical and different bytes in both overwrite modes, plus absence with both modes. The checks compared downloaded bytes, returned and remote asset IDs, the canonical release ID, and untouched assets. Windows and macOS passed the existing sequential checks.

| Testbed harness (all attempt 1) | v3.0.4 | v3.0.5 |
| --- | --- | --- |
| Initial controls [`cc5cfa8f`](https://github.com/ruitest2/action-gh-release-test/commit/cc5cfa8fae45268462d258035bb76a92080a6c9f) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360385162) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360495251) |
| Reviewed controls and shared fixture cleanup [`d789c55c`](https://github.com/ruitest2/action-gh-release-test/commit/d789c55c39e56c3d35771e080b862f77acf99ee6) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360817323) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/46360946133) |

All 12 serialized fixture cleanup steps passed. A separate API and ref readback found no published release, draft, or tag for any of the **19 exact fixture names** (12 serialized and seven concurrent). The hardened concurrent observer was checked offline against a valid receipt pair and six invalid snapshots; the seven hosted concurrent runs above used the older observer. They are diagnostic evidence, not a substitute for the supported serialized acceptance gate.

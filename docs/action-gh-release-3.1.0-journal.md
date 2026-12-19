# v3.1.0 pre-release qualification

## Release — December 19, 2026

**Published.** Maintainers approved, on December 19, 2026: (1) the safety-aware replacement performance policy, including the documented full and mixed replacement tradeoffs, with the eight-slot bound preserved; (2) the Gitea timing exception, gating on the action's own create and overwrite steps and keeping container-startup-inclusive lifecycle timing as a diagnostic. They accepted this qualification record and authorized publication and promotion of `v3`. The original v3.0.6 replacement gate result (FAIL) is unchanged and remains recorded below; it was accepted, not waived.

| Item | Value |
|---|---|
| Release | [v3.1.0](https://github.com/softprops/action-gh-release/releases/tag/v3.1.0), latest, not draft or prerelease |
| Commit | `b8fc24e13ab96efed5a0dd7ec0e96411a26065e3` (qualified master; `dist/index.js` SHA-256 `7d835dc71b530e3f4b027b86ac086ec9ed68ee9e711d1c97138fe929e13bf369`) |
| `v3.1.0` | annotated tag object `20c2566187adce5203f00f6cb75b30519b75368d`; [tag CI](https://github.com/softprops/action-gh-release/actions/runs/50521880632) passed before promotion |
| `v3` | `2a726e94…` (→ v3.0.6) replaced by annotated object `aa9b70174f03a7f4ac043d379809f662e5231d03` via `npm run updatetag` with that exact lease; [tag CI](https://github.com/softprops/action-gh-release/actions/runs/50521993442) passed |
| Other tags | Unchanged: the full inventory, with only `v3` restored to its prior object and `v3.1.0` removed, hashes to the pre-release `e323a42a…`. `v2` still `3bb12739…`. |

Post-release consumer verification (testbed `62bb10ed`, every run's action checkout at `b8fc24e`):

| Workflow | `v3.1.0` | `v3` |
|---|---|---|
| e2e smoke | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522130244) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522133096) |
| repro-many-files | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522232938) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522274567) |
| repro-preserve-order | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522239211) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522282242) |
| repro-dotfile | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522245463) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522289771) |
| repro-unicode-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522251339) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522297031) |
| repro-brace-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522258922) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522303945) |
| repro-windows-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522267121) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/50522310943) |

Twelve runs removed their own fixtures. The two `repro-dotfile` runs retain theirs by design; `qualify.clean_retained` removed `v741.50522245463.11` and `v741.50522289771.11` and verified the releases and tags absent. No fixture from these 14 runs remains.

The v3.0.7 fallback [#918](https://github.com/softprops/action-gh-release/pull/918) was closed without merging as superseded; `maintenance/3.0.x` is unchanged and no `v3.0.7` tag exists. Unrelated maintenance: [#96](https://github.com/ruitest2/action-gh-release-test/pull/96) pins Node 24 for local testbed runs; the previously failing `compare-resources.test.cjs` replay test was a Node 22 host running a Node-24-only script.

## Preregistered bulk series — complete, December 16–17, 2026

Raw data: [all 15 run receipts](action-gh-release-3.1.0-bulk-b8fc24e.jsonl), reconstructed from each job log and rescored with `scripts/live105-score.py` to the same verdicts below; and the [120 local loopback observations](action-gh-release-3.1.0-mixed-local.csv) behind the mixed-workload table (four batches of five rotations; stable, reference = frozen `bd0aa6c`, candidate = `b8fc24e`).

All 15 preregistered runs (harness `e639e8ce`, candidate `b8fc24e13ab96efed5a0dd7ec0e96411a26065e3`) completed on the first attempt, in the registered order, with no failed, ambiguous or replaced run. Every run verified 105 created and 105 replaced assets by ID, digest and downloaded bytes (1,050 per build, 3,150 overall), passed the action-output checks, and removed its own release and tag; an independent check found none of the 15 fixture tags or releases remaining. No `upload:transport` or other transport failure occurred in 4,725 paced asset writes (1,575 each of creation uploads, deletions and replacement uploads), so the two earlier interruptions did not recur and their cause remains unattributed. The new telemetry and read-only reconciliation stay in place.

| Pair | v3.0.6 create / replace s | Candidate create / replace s | Frozen create / replace s |
|---|---|---|---|
| 1 | [8.93 / 5.34](https://github.com/ruitest2/action-gh-release-test/actions/runs/49976150010) | [9.18 / 20.33](https://github.com/ruitest2/action-gh-release-test/actions/runs/49985275532) | [9.20 / 20.75](https://github.com/ruitest2/action-gh-release-test/actions/runs/49994887898) |
| 2 | [9.03 / 6.32](https://github.com/ruitest2/action-gh-release-test/actions/runs/50028626030) | [9.00 / 18.44](https://github.com/ruitest2/action-gh-release-test/actions/runs/50016371061) | [8.85 / 19.90](https://github.com/ruitest2/action-gh-release-test/actions/runs/50005041874) |
| 3 | [8.10 / 5.36](https://github.com/ruitest2/action-gh-release-test/actions/runs/50040764975) | [9.10 / 22.11](https://github.com/ruitest2/action-gh-release-test/actions/runs/50052672364) | [10.99 / 21.32](https://github.com/ruitest2/action-gh-release-test/actions/runs/50074099317) |
| 4 | [10.10 / 6.81](https://github.com/ruitest2/action-gh-release-test/actions/runs/50117560859) | [9.05 / 21.95](https://github.com/ruitest2/action-gh-release-test/actions/runs/50103124067) | [9.19 / 19.82](https://github.com/ruitest2/action-gh-release-test/actions/runs/50088672505) |
| 5 | [8.89 / 5.60](https://github.com/ruitest2/action-gh-release-test/actions/runs/50132694916) | [8.20 / 18.69](https://github.com/ruitest2/action-gh-release-test/actions/runs/50146330634) | [8.35 / 20.41](https://github.com/ruitest2/action-gh-release-test/actions/runs/50159577041) |

Active seconds exclude measured pacing idle. Requests were 214 per replacement for every build; peak concurrent requests 64 / 8 / 8; peak payload handles 105 / 8 / 8; peak RSS 108.4 / 101.7 / 100.5 MiB.

**Original policy (unchanged scorer, exit 1): FAIL.** Creation passes every gate (paired wall 0.999× vs 1.002× allowed, −45 ms delta, active 0.997× vs 1.021×, RSS and requests pass). Replacement fails: wall 1.079× (limit 1.003×), +14.9 s (limit 1 s), active 3.34× (limit 1.09×).

**Proposed safety-aware policy: PASS.** Creation gates as above. Replacement versus frozen passes every paired gate (wall 0.998×, −0.4 s, active 0.98×, RSS, requests). Candidate active time over its eight-slot service floor: 1.214, 1.202, 1.202, 1.220, 1.156, median **1.202** (limit 1.25, every pair under 1.25). Median floor 16.7 s from the measured DELETE and upload latencies.

User-visible cost: replacing 105 small assets takes about 15 s more active time than v3.0.6 (20.3 s vs 5.6 s; 203 s vs 189 s wall including GitHub pacing). In exchange, at most eight originals are exposed at once instead of all 105, eight file handles instead of 105, and eight concurrent requests instead of 64. Creation and streamed uploads are unchanged or faster.

**Gitea:** [same-runner run 49975619290](https://github.com/ruitest2/action-gh-release-test/actions/runs/49975619290): create and overwrite pass on both versions; lifecycle excluding container setup −1.0% (1.24.7) and +0.6% (1.26.4). The setup-inclusive lifecycle failed on 1.24.7 (+20%) after failing on 1.26.4 in the previous run; setup alone varied −51% to +80% per pair. The exception was accepted on December 19, 2026.

**Status (at the time):** both policy results stand. Release was held until maintainers accepted the proposed replacement policy and the Gitea setup-time exception; both were approved on December 19, 2026 (see Release).

## Interrupted uploads and preregistered bulk series — December 15, 2026

### What the two interrupted runs established

[Stable 49419397376](https://github.com/ruitest2/action-gh-release-test/actions/runs/49419397376) and [candidate 49468453203](https://github.com/ruitest2/action-gh-release-test/actions/runs/49468453203) each recorded exactly one upload POST ending without an HTTP status (`upload:transport`). No 403/429/5xx, no pending or in-flight request at exit, zero open payload handles. Stable failed in its fourth 64-write wave after three 61-second pauses with 64 concurrent requests; the candidate in its third wave after two pauses with eight. The child output was intentionally discarded, so those runs contain **no error code, socket or body-progress data**, and the fixtures were deleted before anyone read the inventory. Cause is not established: stale-socket reuse, harness pacing, and provider resets remain unattributed. Both incidents are excluded from scoring; neither is pooled with later samples.

Undici 6.29.1 (bundled) closes idle keep-alive sockets after 4 s unless the server hints otherwise, so the 61-second pause alone cannot reuse a stale socket. The harness gate queues writes before Undici creates a request, so a queued request holds no socket. Telemetry must decide the remaining hypotheses.

### Changes before any further live write

- [#91](https://github.com/ruitest2/action-gh-release-test/pull/91): each transport failure logs allowlisted Undici/errno codes, error class, origin label, header/body progress, timing within the request, after the body and within the 61-second wave, and socket reuse count and idle time. Before cleanup, a read-only reconciliation classifies every expected name (replaced, original, missing, mismatched) with digests and downloaded bytes. Tests cover uploads interrupted before and after provider commit, and a real Undici socket reset in a child process.
- [softprops#921](https://github.com/softprops/action-gh-release/pull/921): the action fails closed for both commit points: one DELETE and one POST, no replay, no deletion of a possibly committed replacement, later replacements suspended, original ID reported unresolved. Tests only; `dist/index.js` unchanged (`7d835dc7…`).
- [#92](https://github.com/ruitest2/action-gh-release-test/pull/92) pins candidate `b8fc24e13ab96efed5a0dd7ec0e96411a26065e3` (master after #921). Its PR CI had not reported when it merged; [post-merge CI](https://github.com/ruitest2/action-gh-release-test/actions/runs/49974500397) passed.

Exact-SHA consumer matrix on `b8fc24e`: **35/35 passed on first attempt** (33 core, both tag-policy controls, Linux/macOS/Windows, Gitea 1.24.7 and 1.26.4), harness `8fa31755`, 9 owned fixture releases removed and verified. Example receipts: [qualify-assets](https://github.com/ruitest2/action-gh-release-test/actions/runs/49975258339), [repro-many-files](https://github.com/ruitest2/action-gh-release-test/actions/runs/49974989581), [blocked-tag](https://github.com/ruitest2/action-gh-release-test/actions/runs/49975474110).

### Mixed creation/replacement (local loopback, 20 paired rotations)

| Workload | v3.0.6 | Frozen | `b8fc24e` | Paired vs v3.0.6 | Paired vs frozen |
|---|---:|---:|---:|---:|---:|
| 105 replaced | 303 ms | 494 ms | 493 ms | 1.629× | 0.988× |
| 105 mixed (53 replaced, 52 new) | 291 ms | 347 ms | 345 ms | 1.168× | 1.008× |

A prototype separating the eight file-handle leases from the eight replacement-exposure leases let new files run beside replacements (peak active 15 → 36) but did not change mixed wall time (354 vs 359 ms, 5 rotations). The mixed cost is the 53-replacement chain under the exposure bound, the same mechanism as full replacement. The prototype was not adopted. (It did keep a rerun's missing names from accumulating in the lab's kill-after-eight-deletes fixture, 8/8/8 vs 8/16/24; that recovery-ordering effect is recorded, not claimed as a release property.)

### Preregistered five-triplet series (fixed before dispatch)

`python3 -B scripts/live105.py --with-frozen --execute NEW_DIRECTORY` from testbed main containing this entry. Pins: stable `76df9a0d4636bcedaa4271df5a97749b18adabf5`, frozen `bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3`, candidate `b8fc24e13ab96efed5a0dd7ec0e96411a26065e3`; order printed by the script (pair 1 stable, candidate, frozen; even pairs reversed). Unchanged pacing (64 writes, 61-second waves, one hour between bulk jobs), workloads, fixture isolation and scorer. Every attempt is recorded. On the first failed or ambiguous run the series stops; the failed run is reconciled from its own receipt and is never redispatched, pooled with another series, or replaced. Scoring: `scripts/live105-score.py` original verdict unchanged; the proposed result separately requires original creation gates, replacement versus frozen with the same comparisons, and median candidate active time at most 1.25× its per-run `(sum(DELETE) + sum(upload POST)) / 8` floor. Neither result waives the other or any functional gate.

## Final v3.1.0 qualification — release held

Exact candidate `5a36e001e7b9eb3028ec19a661393b97f050f7ac`, testbed `282305f1c331e8ff3c54d2379813b592e9c9161c`. Distribution SHA-256 `7d835dc71b530e3f4b027b86ac086ec9ed68ee9e711d1c97138fe929e13bf369`. Only [tests](https://github.com/softprops/action-gh-release/pull/919) and [compatibility and release guidance](https://github.com/softprops/action-gh-release/pull/920) changed since `b98ebead`. Source, action metadata, package, lockfile and distribution were identical. No publication or promotion authorized.

- [Upstream CI](https://github.com/softprops/action-gh-release/actions/runs/49312783422) and [harness CI](https://github.com/ruitest2/action-gh-release-test/actions/runs/49313498229) passed. Clean install, formatting, type checks, two builds and checked-in bundle comparison passed. 363 tests; 95.43% branch coverage vs 90.58%. Zero known npm vulnerabilities, 88 verified registry signatures and 54 attestations. 66 Node and 26 Python tests passed in the harness.
- Exact bundle: 24 transport cases plus the ambiguous POST control, 16 integrity, 16 identity, 23 publication, 13 admission and cancellation observations. 35/35 independent consumer cases below, all first attempts. No run-owned release, draft, tag or temporary policy remained in the reconciliation. Live GHES not available; no certification claimed. Independent publishers remain unsupported.

| Case | Evidence | Case | Evidence |
|---|---|---|---|
| repro-make-latest  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314287014) | repro-omit-name  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314492171) |
| e2e  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314647846) | repro-append-body  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314655537) |
| repro-assets-output  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314661690) | repro-assets-output-windows  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314667563) |
| repro-body-too-long  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314673491) | repro-brace-glob  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314680149) |
| repro-dm-asset  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314686167) | repro-dotfile  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314693086) |
| repro-empty-token  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314704796) | repro-existing-release-ref-tag  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314712401) |
| repro-many-files  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314726992) | repro-previous-tag-release-notes  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314747092) |
| repro-release-discussion  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314760002) | repro-target-commitish  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314766621) |
| repro-unicode-asset  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314773525) | repro-existing-draft keep | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314792720) |
| repro-draft-false  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314698973) | repro-paren-asset  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314733267) |
| repro-preserve-order  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314740485) | repro-windows  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314779484) |
| repro-windows-glob  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314786261) | repro-existing-draft publish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314799012) |
| repro-home-tilde home-tilde | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314806526) | repro-home-tilde working-directory | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314813806) |
| repro-gitea-overwrite success 1.24.7 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314819807) | repro-gitea-overwrite success 1.26.4 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314825570) |
| repro-finalize-race  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314719391) | repro-race  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49314753030) |
| qualify-lookup  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49315183538) | qualify-metadata  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49315209757) |
| qualify-assets  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49315176144) | repro-blocked-tag blocked-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49316477311) |
| repro-blocked-tag invalid-action-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49316484565) | — | — |

### Unchanged workload gates

[Hosted resources](https://github.com/ruitest2/action-gh-release-test/actions/runs/49313546322) passed all comparable gates; replay matched the artifact. Median stable → candidate wall ms: large streams 553 → 444, high latency 347 → 330, mixed sizes 299 → 258, strictly ordered 330 → 320, 1,000 files 817 → 609. Stable hit EMFILE at 64 descriptors; the candidate completed. All 20 wildcard rotations at 96/105/500/1,000 files passed the paired workload thresholds.

The first five local ordered rounds **missed** by 0.40 percentage points (+4.72% vs +4.32% allowed), despite similar transfer spans. Adding 15 rotations to the same five, not replacing them, gave +0.80% wall against a 4.42% allowance, +0.20% transfer time, 14 calls each, one active upload and one source handle. On the full 20, p95 stable → candidate was 375 → 386 ms. No reproducible ordered regression.

Do not conflate mixed **file sizes** with mixed **replacement and creation**. In the additional 105-name loopback control, replacing every other asset took 197 / 278 / 287 ms median (stable / frozen / candidate). Its +43.20% paired delta against stable exceeds the unchanged 3.75% allowance; +0.42% vs frozen does not offset it. Full replacement took 208 / 434 / 428 ms. No faster creation result offsets a mixed replacement failure.

### Provider timing exception requested, not applied

Retain the prior cold Gitea 1.24.7 miss (+2 s vs +1.1 s). Both versions passed the final functional tests. [Six fresh controlled rotations per version](https://github.com/ruitest2/action-gh-release-test/actions/runs/49313541463) passed creation and overwrite on both. Gitea 1.24.7 lifecycle passed too. Gitea 1.26.4 full lifecycle **failed** (+11.48% paired vs +10% allowed). Two of three slow pairs spent an extra 3.07 and 2.98 seconds in setup while both action phases were faster. One outlier also spent more time in the action and cleanup. Median paired lifecycle excluding setup improved 5.11%; create 2.249 → 2.241 s, overwrite 179 → 174 ms. This supports a setup-inclusive timing exception, not a waiver of functional failures, an unconditional attribution to runner variance or a change to the action timing gate.

### Fresh single-wave pairs

Five complete alternating pairs on separate run-owned fixtures, not bulk evidence. Each run verified 12 uploaded assets and 12 replacements by ID and downloaded bytes. All 10 receipts reported cleanup. Stable → final medians: creation 7.735 → 7.842 s (paired +1.89% vs +3.26% allowed); replacement 2.668 → 3.868 s (+44.98% vs +10% allowed, +1.200 s vs +1 s). Requests remained 25/27, peak source handles 12 → 8, RSS within allowance. A 12-file control does not establish the 105-file efficiency ratio.

Stable runs: [1](https://github.com/ruitest2/action-gh-release-test/actions/runs/49328154810), [2](https://github.com/ruitest2/action-gh-release-test/actions/runs/49331477213), [3](https://github.com/ruitest2/action-gh-release-test/actions/runs/49332576614), [4](https://github.com/ruitest2/action-gh-release-test/actions/runs/49335916063), [5](https://github.com/ruitest2/action-gh-release-test/actions/runs/49337085611). Final runs: [1](https://github.com/ruitest2/action-gh-release-test/actions/runs/49329236357), [2](https://github.com/ruitest2/action-gh-release-test/actions/runs/49330337617), [3](https://github.com/ruitest2/action-gh-release-test/actions/runs/49333691795), [4](https://github.com/ruitest2/action-gh-release-test/actions/runs/49334800193), [5](https://github.com/ruitest2/action-gh-release-test/actions/runs/49338209447).

### First 105-file series: failed stable control

No pooling or retries against the same release. [Stable round 2](https://github.com/ruitest2/action-gh-release-test/actions/runs/49419397376) returned exit 1: 105 successful DELETEs, 104 upload 201s, one upload transport error without a response; 64 peak active requests, three pacing pauses and zero open handles at exit. The provider may have committed the unacknowledged upload. No HTTP 403/429/5xx was observed. This identifies the failure boundary, not a proven network cause for the older run without telemetry. Cleanup succeeded and independent release, draft and tag checks found nothing left. All complete timing receipts before the stop follow. The next measurement series uses entirely new fixtures and the same pins and rules. This failure stands.

| Round | Build | Create active s | Replace active s | Replace wall s | Floor s (bounded) | Active / floor | Requests | Open handles |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | [stable](https://github.com/ruitest2/action-gh-release-test/actions/runs/49351599749) | 9.783 | 6.242 | 189.372 | — | — | 214 | 105 |
| 1 | [candidate](https://github.com/ruitest2/action-gh-release-test/actions/runs/49365672150) | 12.520 | 23.693 | 206.704 | 20.013 | 1.184 | 214 | 8 |
| 1 | [frozen](https://github.com/ruitest2/action-gh-release-test/actions/runs/49379696780) | 10.239 | 19.259 | 202.269 | 16.404 | 1.174 | 214 | 8 |
| 2 | [frozen](https://github.com/ruitest2/action-gh-release-test/actions/runs/49393524243) | 10.315 | 19.509 | 202.518 | 16.685 | 1.169 | 214 | 8 |
| 2 | [candidate](https://github.com/ruitest2/action-gh-release-test/actions/runs/49407060909) | 9.747 | 20.643 | 203.651 | 17.456 | 1.183 | 214 | 8 |

### Independent confirmation series: failed candidate transport

A second and final separately registered series used fresh run-owned fixtures, unchanged pacing, the same pins and the same acceptance rules. [Candidate round 2](https://github.com/ruitest2/action-gh-release-test/actions/runs/49468453203) failed during replacement. The trace showed 87 acknowledged DELETEs, 86 upload 201s, one upload transport failure, two pauses, peak eight active requests, zero pending or inflight and zero handles open at exit. No HTTP rejection was recorded. The action failed closed. An unknown outcome is not a confirmed missing file or a confirmed successful upload. The original mutation was not replayed. The workflow and independent readbacks confirmed cleanup. This does not establish the root cause of the transport interruption. No remaining sample was dispatched after this failure.

| Round | Build | Create active s | Replace active s | Replace wall s | Floor s (bounded) | Active / floor | Requests | Open handles |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | [stable](https://github.com/ruitest2/action-gh-release-test/actions/runs/49430444165) | 10.821 | 6.243 | 189.382 | — | — | 214 | 105 |
| 1 | [candidate](https://github.com/ruitest2/action-gh-release-test/actions/runs/49440730303) | 7.642 | 17.232 | 200.239 | 14.455 | 1.192 | 214 | 8 |
| 1 | [frozen](https://github.com/ruitest2/action-gh-release-test/actions/runs/49450236108) | 7.857 | 17.803 | 200.810 | 14.911 | 1.194 | 214 | 8 |
| 2 | [frozen](https://github.com/ruitest2/action-gh-release-test/actions/runs/49459379374) | 9.224 | 20.738 | 203.750 | 16.959 | 1.223 | 214 | 8 |

### Disposition — no promotion

Both ledgers fail validation as incomplete (five full triplets required). No cross-series pairing or substitution. The first complete triplet in each series was 23.693 vs 6.242 s and 17.232 vs 6.243 s active replacement, respectively. The same 214 requests were observed on each complete replacement. Median proposal checks cannot be certified from partial ledgers.

- **Original stable policy: NO-GO.** Changed-content replacement does not achieve stable throughput. Preserve the earlier five-pair failure. Fresh creation is verified in functional, hosted resource and single-wave lanes but the full live comparison is incomplete.
- **Proposed replacement-only policy: not qualified.** The three completed candidate observations were 1.184×, 1.183× and 1.192× their own service floors (sum of DELETE and upload POST request-to-header intervals divided by eight, excluding explicit idle pacing). Each is below the proposed 1.25× threshold. Active deltas versus the matched frozen runs were +23.0%, +5.8% and −3.2%; no five-pair verdict. The mixed replacement case is outside the proposed exception, and the unconfirmed upload prevents a functional pass regardless of timing.
- **Next decision:** retain the hold. No approval for the timing exception, mixed replacement regression, incomplete qualification or publication is inferred. Require an approved, safe qualification plan for interrupted writes before another live attempt. A retry of the same upload or a silent reduction in sample count is not a fix. No live GHES certification. Keep `skip_unchanged_files` and `replacement_concurrency` deferred.
- **Fallback:** [3.0.7 #918](https://github.com/softprops/action-gh-release/pull/918) remains separate at `f39143ca084eece81cffc8557e988d388ba44e57`, descended only from v3.0.6. [Candidate checks](https://github.com/ruitest2/action-gh-release-test/actions/runs/49312230687) passed, as did 227 local tests and 16 identity cases. It is not a published or independently release-certified patch. Prefer 3.1.0 if it clears promptly; if not, complete the patch-specific gate before considering publication. Do not move `v3` on the basis of this record.

## Correctness recovery — December 14, 2026

**NO-GO.** Upstream `b98ebead2a30fbc378a4972d25146e1605fbbc3b`, testbed `d975a04546786b6ce84dcb98d54b3201f5b967db`, Node 24, committed distribution SHA-256 `7d835dc71b530e3f4b027b86ac086ec9ed68ee9e711d1c97138fe929e13bf369`. No release or tag promotion. Stable is v3.0.6 `76df9a0d4636bcedaa4271df5a97749b18adabf5`; reference is frozen `bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3`.

### Integration record

All four head trees matched their corresponding squash merges. The consumer gate checked the base, head and reviewed bundle before and after the platform jobs. Each master merge ran CI and a separate release smoke.

| Upstream | Reviewed head | Merge | Reviewed candidate | Master | Smoke |
|---|---|---|---|---|---|
| [Identity #914](https://github.com/softprops/action-gh-release/pull/914) | `8265e2687e87c76e285c15d90c33dc75c4046eb5` | `6ee0526b30e25553e0cb58735cf6fa33f7b011d2` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49216419374) | [pass](https://github.com/softprops/action-gh-release/actions/runs/49216665877) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49216669283) |
| [Publication #915](https://github.com/softprops/action-gh-release/pull/915) | `993e72cb450d72ecd28ef62058d8bd5d40a3aacb` | `7c38859f298bb9a096549a778a86692047bce021` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49217188823) | [pass](https://github.com/softprops/action-gh-release/actions/runs/49217387293) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49217389427) |
| [Immutable #916](https://github.com/softprops/action-gh-release/pull/916) | `ca802bf32890d41d7914428949f0307362a608c3` | `96b1e12160e5a8b545c3eb73fbe5b997dd77190c` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49217839324) | [pass](https://github.com/softprops/action-gh-release/actions/runs/49218074834) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218077186) |
| [Admission #917](https://github.com/softprops/action-gh-release/pull/917) | `668c0bece6eb7d07535dd81f9083699d57e9f325` | `b98ebead2a30fbc378a4972d25146e1605fbbc3b` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218246832) | [pass](https://github.com/softprops/action-gh-release/actions/runs/49218456447) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218458847) |

[First #916 dispatch](https://github.com/ruitest2/action-gh-release-test/actions/runs/49217607378): Windows reservation GET of releases page 2 returned 502 before tag creation. Verified absence of run-owned tags and releases, then made one new full admission with the same reviewed head. No failed mutation replayed. Prior local backport assertions were corrected to require refusal or a safe skip, not a new upload for a label-only match.

### Final functional evidence

- Clean install, formatting, production and test type checks, 345 passing tests (95.10% statement / 90.58% branch coverage), two identical builds matching the committed bundle. Both npm audits found zero known vulnerabilities. The configured mirror returned 404 for attestations; the public npm registry verified 88 registry signatures and 54 attestations. No configuration persisted.
- 60 Node and 23 Python harness tests. All 24 transport cases plus the ambiguous POST control, 16 integrity cases, 16 identity cases, 23 publication cases and 13 admission/control observations ran on the final committed bundle. No new API write credentials or runtime prototype were introduced. No live GHES environment was certified.
- Alias fixtures before → after: eight rejected uploads deleted 16 → 8 intended-or-unrelated IDs; unauthorized deletions fell from eight to zero. Both 24-success orders now retain all 24 unrelated IDs, labels and bytes. Missing, duplicate or contradictory receipts stop publication; pre-existing published releases cannot be rolled back.
- Delayed 429 / 403 / 503 controls: 16 / 16 / 40 new DELETEs after negative headers → 0 / 0 / 0. The final observed DELETE preceded the client failure event by 3.6 / 4.0 / 2.0 ms respectively; error bodies arrived 102–103 ms later. These measure dispatch relative to the signal, not an absolute network cancellation deadline. All eight acknowledged removals received upload attempts, including the last one acknowledged after failure. A lost POST response remained unconfirmed, not replayed. The no-digest first wave with a contradictory inventory stopped at eight corrupted replacements and did not publish. The synchronized 503 wave had eight gaps. Immutable mixed metadata, overwrite, and new-file plans sent zero writes; no-op skips succeeded.
- Three forced interruptions left 8 → 16 → 24 missing names. The repair reached 32 gaps counting prior runs, then verified all 105 new files with zero remaining gaps. This is not a cumulative loss limit. The protocol cannot recover original IDs, ownership of ambiguous writes, or a prior public URL's cached contents.

### Controlled performance

[Hosted resource run](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219583307) replayed identically. Both hosts completed five rotating rounds over 17 workloads. All comparable gates passed. At 64 descriptors stable exhausted handles, so its shorter partial run is not a speedup. Both bounded builds completed the workload; final used eight source handles, eight active requests. Ordered peak was one. Wall medians in ms:

| Workload | Local stable / frozen / final | Hosted stable / frozen / final |
|---|---|---|
| High latency | 293 / 277 / 277 | 363 / 342 / 349 |
| Large streamed | 401 / 296 / 294 | 632 / 465 / 447 |
| Mixed | 236 / 208 / 204 | 333 / 283 / 275 |
| 1,000 sidecars | 443 / 416 / 420 | 910 / 657 / 663 |

Single wildcard, 20 rotations: paired changes against stable at 96/105/500/1,000 were −3.08% / −3.42% / +0.73% / +0.35% against allowances 0.91% / 1.18% / 1.51% / 1.25%. Final p95: 287 / 193 / 303 / 426 ms. Five 105-file loopback rotations: full replacement 208 / 440 / 428 ms, mixed 197 / 278 / 278 ms. Final vs frozen paired differences −2.48% and +0.81%. Neither restores stable all-changed throughput.

[Controlled Gitea comparison](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219581665): six same-runner rotations per version, fresh containers. All six creation / overwrite / lifecycle controls passed. Overwrite medians stable → final were 181 → 177 ms (1.24.7) and 201 → 187 ms (1.26.4). These are not a waiver of any cold-run result.


### Testbed integration

| PR | Merge | Main CI |
|---|---|---|
| [Evidence and scorer #77](https://github.com/ruitest2/action-gh-release-test/pull/77) | `0908e8728b6b47c7c3bdf3b4a7813a3dbefe0bbf` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49215983309) |
| [Identity contracts #78](https://github.com/ruitest2/action-gh-release-test/pull/78) | `df16314e8247c4c92a7ebaeef6088a85d6eed98e` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49216361358) |
| [Draft verification #79](https://github.com/ruitest2/action-gh-release-test/pull/79) | `1f4fd552c8552c09f286f8870bc946d23d3710c1` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49217105334) |
| [Immutable preflight #80](https://github.com/ruitest2/action-gh-release-test/pull/80) | `2a30160652b57c3b6f88b06e95e4c52220dbabf8` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49217457257) |
| [Admission and cancellation #81](https://github.com/ruitest2/action-gh-release-test/pull/81) | `c1a183f474ebd692789637651543a09e604eba21` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218165565) |
| [Final performance pins #82](https://github.com/ruitest2/action-gh-release-test/pull/82) | `d975a04546786b6ce84dcb98d54b3201f5b967db` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218692680) |
| [Separate diagnostics #84](https://github.com/ruitest2/action-gh-release-test/pull/84) | `6a168b4b53a9bcb3421f04c67c7d74002cc8e42a` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49241601136) |
| [Cleanup confirmation #85](https://github.com/ruitest2/action-gh-release-test/pull/85) | `824e9f8a6335d48cd6bdaea3ecd3a44decc219d2` | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49258485889) |

### Final matrix and cleanup

35/35 on the above exact master and harness, each on its first attempt. Nine retained fixture tags were separately reconciled. Release, draft, ref and ruleset searches for the owned run IDs and seeded metadata fixture returned no leftovers. This does not certify independent publishers, which are outside the contract.

| Case | Run | Case | Run |
|---|---|---|---|
| repro-make-latest  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218764511) | repro-omit-name  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218881888) |
| e2e  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218930150) | repro-append-body  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218933715) |
| repro-assets-output  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218936912) | repro-assets-output-windows  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218939876) |
| repro-body-too-long  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218943410) | repro-brace-glob  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218946479) |
| repro-dm-asset  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218949645) | repro-dotfile  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218952909) |
| repro-empty-token  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218960007) | repro-existing-release-ref-tag  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218963135) |
| repro-many-files  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218969926) | repro-paren-asset  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218973235) |
| repro-previous-tag-release-notes  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218980211) | repro-release-discussion  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218988306) |
| repro-unicode-asset  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218994950) | repro-existing-draft keep | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219006063) |
| repro-draft-false  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218956800) | repro-preserve-order  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218976719) |
| repro-target-commitish  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218991671) | repro-windows  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218998822) |
| repro-windows-glob  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219002798) | repro-existing-draft publish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219009281) |
| repro-home-tilde home-tilde | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219012210) | repro-home-tilde working-directory | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219015721) |
| repro-gitea-overwrite success 1.24.7 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219019095) | repro-gitea-overwrite success 1.26.4 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219022312) |
| repro-finalize-race  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218966588) | repro-race  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49218983878) |
| qualify-lookup  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219216833) | qualify-assets  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219213302) |
| qualify-metadata  | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219231945) | repro-blocked-tag invalid-action-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219425423) |
| repro-blocked-tag blocked-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49219421764) | — | — |

### Separate live rotations

All 36 runs passed their functional checks. Each GitHub fixture was verified absent, each Gitea container and volume removed. Columns show the three successive whole-step timings in seconds. Each time links to its original workflow. The 24-file and ordered comparisons passed against both stable and frozen. Gitea 1.26.4 passed both. Gitea 1.24.7 passed against stable but **failed against frozen**: paired +2 s vs +1.1 s allowed. The 17 s run spent 14.06 s from image download through the first upload log vs 8.52 s on its paired frozen runner. The two upload completion messages were 0.23 s apart vs 0.27 s. This localizes the excess mostly before replacement; intervals include setup and are not pure action timings. Keep this failure and the earlier cold exception separate and unwaived.

| Workload | Stable | Frozen | Corrected |
|---|---|---|---|
| bulk-24 | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49226770915) / [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229374885) / [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230439042) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227285156) / [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228339067) / [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230958939) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227821180) / [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228855597) / [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229908621) |
| ordered | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49226889905) / [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229493534) / [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230552299) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227398285) / [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228453997) / [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49231071104) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227934990) / [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228974106) / [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230030471) |
| gitea-1.24.7 | [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227002871) / [11](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229618163) / [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230663167) | [10](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227518103) / [11](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228569270) / [13](https://github.com/ruitest2/action-gh-release-test/actions/runs/49231184160) | [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228048103) / [17](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229087883) / [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230152980) |
| gitea-1.26.4 | [13](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227109972) / [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229730906) / [11](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230773788) | [10](https://github.com/ruitest2/action-gh-release-test/actions/runs/49227642510) / [13](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228676414) / [11](https://github.com/ruitest2/action-gh-release-test/actions/runs/49231291192) | [10](https://github.com/ruitest2/action-gh-release-test/actions/runs/49228153024) / [14](https://github.com/ruitest2/action-gh-release-test/actions/runs/49229197845) / [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49230268489) |

### Bulk control and decision

[Live105 stable control](https://github.com/ruitest2/action-gh-release-test/actions/runs/49239708060), attempt 1: v3.0.6 created and verified 105 assets, then its replacement action exited 1 before the inventory inspection. The workflow verified the owned release and tag were absent. Independent API checks confirmed both were absent. This is **not a timing sample**. No paired bulk score exists for this SHA. There was no retained trace or child output and no workflow artifact: the 199-second step duration cannot establish an API cause or measure action performance. No retry, substitution, or change to the failed ledger.

The subsequent review also found a stale candidate pin in the verifier (not the cause of the stable failure). [Testbed #84](https://github.com/ruitest2/action-gh-release-test/pull/84) shares the revision table and reports allowlisted aggregate status counts on failure. No raw runner output, requests, or credentials are published. The single-wave diagnostic separates ordinary replacement from workloads that cross the 64-write pause. It cannot pass the 105-asset gate.

For the corrected direct path each changed original requires a DELETE then a POST. At eight unresolved originals the 105-file fixture requires at least 14 rounds with equal service times. A heterogeneous lower bound is the sum of DELETE and POST service intervals divided by eight. The new 8 ms loopback control has a 210 ms service-only floor (224 ms with indivisible equal rounds), before Node startup, file reads or listings. Its v3.0.6 wall median was 207.62 ms and allowance 1.91%. The measured paired change was +106.42%; against frozen it was −2.48%. Both made 213 requests, final peak active requests / source handles were 8 / 8 versus 105 / 105. A loopback floor is not a GitHub forecast. The prior five hosted pairs imply a 14.669 s service-only floor at those latencies, **not** a fresh final measurement.

**Proposed, not applied:** retain the stable gate for creation, ordering, streaming, mixed loads, request counts and resource use. For a separately approved all-changed, digest-bearing 105-asset replacement policy compare against the frozen eight-slot algorithm in fresh interleaved measurements. Keep the existing paired MAD rule, 10% cap, and absolute wall delta rule versus frozen. Also require the median active time to be at most 1.25 times the per-run eight-slot service floor on GitHub (historical ratio of medians 1.21; about 18.34 s at historical latencies), independent of idle pauses. No allowance for extra mutations or weaker byte/identity checks. This would require a new baseline study, not retrospective rescoring. The stable gate and cold Gitea exceptions remain open until explicitly decided.

**Optional reuse:** defer. The prior controlled savings apply to matching bytes only and change identity, labels and timestamp semantics. A stale digest on an old inventory is not current ownership, and the final contract now requires POST receipts for uploaded outputs. A proposal would need a separately defined reused-ID outcome, authoritative revalidation and provider fallback tests. No public input added. Do not increase the replacement limit.

### Single-wave diagnostic (not a substitute for the failed bulk comparison)

Testbed `6a168b4b53a9bcb3421f04c67c7d74002cc8e42a`, same final upstream and stable pins. Four complete alternating pairs had identical within-phase payload manifests, 12 verified downloads per phase and 25 create / 27 replacement requests each. Stable → final medians: creation 7.486 → 7.506 s; replacement 2.532 → 3.896 s (paired median +54.6%). Peak replacement handles 12 → 8. These are descriptive, **not a five-pair score**. No timing was imputed for the fifth pair.

| Pair | Stable create / replace ms | Final create / replace ms |
|---|---:|---:|
| 1 | [7291 / 2564](https://github.com/ruitest2/action-gh-release-test/actions/runs/49250466939) | [6801 / 3407](https://github.com/ruitest2/action-gh-release-test/actions/runs/49251337004) |
| 2 | [7657 / 2472](https://github.com/ruitest2/action-gh-release-test/actions/runs/49253100121) | [7674 / 4087](https://github.com/ruitest2/action-gh-release-test/actions/runs/49252194666) |
| 3 | [7315 / 2517](https://github.com/ruitest2/action-gh-release-test/actions/runs/49254025911) | [7617 / 4122](https://github.com/ruitest2/action-gh-release-test/actions/runs/49254945037) |
| 4 | [7776 / 2547](https://github.com/ruitest2/action-gh-release-test/actions/runs/49256767463) | [7395 / 3706](https://github.com/ruitest2/action-gh-release-test/actions/runs/49255859483) |

[Fifth stable control](https://github.com/ruitest2/action-gh-release-test/actions/runs/49257690100) verified both phases but failed the immediate read after successful tag deletion. Neither timing was emitted. The run-specific tag, release and draft were absent on the independent checks. No redispatch or fifth candidate run. [#85](https://github.com/ruitest2/action-gh-release-test/pull/85) adds bounded confirmation reads for an acknowledged deletion only, refusing moved refs without another write. The final harness passed 64 Node and 25 Python tests.

The corrected build's observed single-wave DELETE + POST service intervals give a median 1.929 s occupancy floor for 12 changes. Holding those latencies fixed and scaling to 105 yields a **conditional** 16.88 s floor. The distribution of service times, idle windows and provider throttling can change with volume; this is not 105-file certification.

## Replacement safety policy — December 14, 2026

**Historical NO-GO.** “Current” below refers to the frozen study baseline at `bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3`. The prior “eight originals” wording below describes a goal, not a proven invariant. The code limits simultaneous replacement jobs. It is not transactional. No gate waiver, approval to expand exposure, hosted experiment, upstream change or release is implied.

[Offline procedure](../TESTS.md#replacement-safety-frontier-offline-only) · [All timing cells](action-gh-release-3.1.0-frontier.csv) · [Individual observations](action-gh-release-3.1.0-policy-observations.csv)

### What eight actually bounds

- [Admission](https://github.com/softprops/action-gh-release/blob/bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3/src/upload-queue.ts#L58-L126) covers a job, not a unique remote ID. A normal 105-file overwrite destroys 105 previous IDs even on success; that is not 105 missing files. After a truthful successful receipt a permit can be reused. A pending request is not a committed deletion. SIGKILL cannot roll back an accepted mutation.
- **Single-publisher identity failure.** Ambiguous asset matches caused unintended deletions on both pinned bundles. Eight failed jobs left 16 names absent; 24 successful replacements also lost 24 unrelated names. The local ambiguity guard preserved the originals. Admission is not a bound on distinct IDs removed.
- **Provider fault, not an observed hosted incident.** When the provider committed incorrect bytes and omitted receipt digests, the final listing correctly failed SHA-256 reconciliation. All 24 names were present but all 24 contents were wrong. The draft had already been published: [finalization precedes listing](https://github.com/softprops/action-gh-release/blob/bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3/src/run.ts#L67-L99). Treat verifiable contradictions before publication as a separate safety gate; absent evidence is not proof of correctness. A provider may also change after a check.
- **Restart risk.** Three kills after eight committed DELETEs per invocation, rotating intact files first, left 8, 16, then 24 gaps on the current bundle. Recovery briefly reached 32, then restored all 105 requested payloads, not the old versions or IDs. Independent prefetch repaired earlier holes concurrently in this run (8/8/8 remaining); that depends on ordering and is not a guarantee.
- **Detection latency.** In a delayed-429 control the current bundle started 42 new DELETEs after negative headers, zero after body completion. Drain from headers took 161 ms (165 ms in the incomplete ledger), including the injected 140 ms delay. Closing admission at headers started zero additional DELETEs, drained in 141 ms and still lost one requested name. Existing mutations still settle. Header detection is a diagnostic prototype, not a portable retry policy or a substitute for operation-specific errors.

### Measured tradeoff

Five rotating paired runs per cell, Node 24.18.0, macOS arm64. Small published workload: 105 changed 96/2,048-byte assets, 45 ms per mutation, 213 HTTP requests in this fixture. Spawn through process close, excluding verification. RSS is peak child RSS; FD samples are separate 35 ms diagnostics. Width is an admission limit, not a file-open limit. The last column counts actual absent names after a synchronized interruption, not just in-flight requests.

| Direct policy | ms median ± MAD | Peak RSS MiB | Sampled FDs | Missing at kill |
|---|---:|---:|---:|---:|
| v3.0.6 | 276 ± 4 | 133.5 | — | 105 |
| Current | 1524 ± 9 | 119.2 | 39 | 8 |
| 4 | 2794 ± 27 | 119.5 | 26 | 4 |
| 8 | 1527 ± 11 | 120.5 | 38 | 8 |
| 12 | 1030 ± 9 | 119.7 | 43 | 12 |
| 16 | 843 ± 12 | 118.8 | 50 | 16 |
| 20 | 730 ± 4 | 119.8 | 60 | 20 |
| 24 | 642 ± 4 | 122.4 | 62 | 24 |
| 32 | 547 ± 3 | 122.9 | 76 | 32 |
| 64 | 344 ± 2 | 122.2 | 111 | 64 |

The fastest fixed limit was **24.17% slower paired**, allowance **2.91%**. Keep the high baseline outlier. Up to eight source handles, 96 requests, 96 × 16 KiB small snapshots (not a total RSS bound) and eight streams in the pilot. Under `ulimit -n 64` with a 64 MiB JS heap, effective HTTP concurrency stayed ≤8, sampled process FDs ≤39. Ordered replacement stayed serial. Streamed controls were 12 × 1 MiB; the earlier large-asset study remains separate.

- Early stop at eight took 1519 ms; completion-first cohorts 1580 ms; adaptive 4→8 took 1532 ms. On adding 75 ms after the first 12 uploads, the adaptive policy repeatedly halved its limit against a stale minimum, taking 5693 ms vs 1003 ms current. Reject this controller.
- State-aware 8 published / 32 draft took 1534 / 525 ms. The draft interruption lost 32 originals vs eight. Less visibility does not make drafts disposable. `immutable:true` refused asset mutation after one discovery request vs eight rejected DELETEs on current. Do not infer mutability from absence, or block metadata-only edits.
- For 12, 320 and 120 half-new assets, stable/current/32-slot medians were 162/182/161, 303/1226/433 and 206/337/203 ms. Timing wins on small or mixed workloads cost 12 or 32 exposed originals; no offset against other failures.
- `replacement_concurrency` (integer 1–64, default 8) and `skip_unchanged_files` (default false) are **lab proposals only**. At 0/25/50/75/100% unchanged, 100 files, 10 ms mutations, reuse at eight took 469/386/312/231/145 ms and 202/152/102/52/2 calls. Ordinary overwrite took 483/478/481/485/483 ms. Reuse requires a unique exact uploaded name, valid ID, matching size and authoritative SHA-256 with final recheck. Reused entries retain ID, creation time, label and metadata and appear in outputs. `overwrite_files:false` still excludes skipped entries. Missing digest falls back to replacement. A changed stream may need a second local read. Equality does not establish authorship. This is a different ID contract, not a fix for changed files.

### Gate review and decision

The archived five live pairs compared v3.0.6 with `aa29aa0`; `bd0aa6c` changes maintenance docs only. Replaying the original scorer reproduced the failed report byte for byte. All wall deltas were +10.42–12.80 s (median +12.17 s, limit +1 s). Active medians 5.590→17.722 s give 3.17×; median of paired ratios **3.272×** vs limit **1.068×**. Removing exactly 183 s instead still gives 3.190×. The 64-write waves pause on headers, not completed bodies; subtracting pauses does not restore socket reuse or ordering. Both used 214 requests. Median per-run median DELETE/POST latencies fell from 570/927 to 396/691 ms. Lost overlap, not added requests, explains the dominant cost. Do not project local wall times onto GitHub.

- **A:** Keep eight and hold. No new maintenance; identity and pre-publication integrity need separate remediation.
- **B:** Reject widening or state-aware scheduling. Even 64 misses the published gate; header-aware stopping is promising for safety only.
- **C:** Do not ship either input now. Reuse merits independent consideration for repeat publishers, not as an exemption. A concurrency input permanently expands support and loss exposure.
- **D:** Only a prospective, separately authorized replacement budget could accept slower direct publishing under today's provider contract. No proposed threshold applies retroactively. Maintain all other gates, including safety, independent cold Gitea acceptance and exact-SHA qualification.

[GitHub](https://docs.github.com/en/rest/releases/assets), [GHES 3.20](https://docs.github.com/en/enterprise-server@3.20/rest/releases/assets), [Gitea 1.24.7](https://github.com/go-gitea/gitea/blob/v1.24.7/templates/swagger/v1_json.tmpl#L14397-L15034) and [1.26.4](https://github.com/go-gitea/gitea/blob/v1.26.4/templates/swagger/v1_json.tmpl#L15518-L16158) document no atomic replace, conditional swap, batch asset commit, server-side promotion or durable mutation lookup. [GET validators do not imply conditional writes](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests). **Provider request, not filed:** stage bytes privately, atomically commit against expected old IDs/digests or absence, enforce immutability, retain old downloads on failure, and return a queryable idempotency receipt with final IDs and SHA-256.

### Evidence limits

490 timed trials, 165 fault/control records (including 52 successful explicit repairs), 26 descriptor/restart records, nine identity cases and 27 smoke observations. A 503 wave left as many missing names as SIGKILL at every fixed width. The old lab smoke also passed 25 cases. These are local measurements; because no runtime design qualified, no additional hosted, Gitea, GHES, or release-matrix run was initiated.

The first scorer assertions incorrectly charged inherited gaps against one attempt, treated −1 as a valid exposure ceiling, then assumed prefetched repairs could not overlap later kills. Corrected against observed state, not by changing thresholds. Two host storage errors interrupted the last rotation at 453 and 466 completed samples; no completed observation was discarded. Resumed from the verified prefix on a disposable RAM volume. Only the last four latency-step observations and final rotation of reuse used that volume. The first four rotations independently show the same tradeoffs. All five primary published, draft, mixed, small and 320-file rotations finished before either interruption. The initial fault ledger (`initial-incomplete-safety`, 164 records) lacks the first fixed-width 4 reject-wave attempt. Keep it for provenance only. All reported fault results use the complete separate synchronous-write rerun (`safety`, 165 records), not a splice or pooled sample. The timing study was not rerun. No production benchmark, tag, release, or remote fixture was mutated.

## Bulk replacement feasibility — December 14, 2026

**NO-GO.** No experimental implementation meets the existing timing, request, integrity, availability and exposure requirements together. Keep the eight-original safety bound. The decision is whether to continue the hold under the v3.0.6 replacement target, or explicitly authorize a separate replacement-only performance budget for the safer algorithm. No threshold, action implementation or upstream release tag changed. The cold Gitea exception below remains independent.

### What limits the direct path

Use the five live pairs in the next section below, not loopback milliseconds, for release acceptance. GitHub [requires removing an existing name before a same-name upload](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset). PATCH edits metadata, not file bytes. For 105 changed files the direct path uses 210 mutations out of 214 measured requests. With the observed candidate latencies, summing DELETE and POST intervals per run and dividing by eight gives a median **14.669 s** lower bound for perfect overlap. This omits preparation, discovery and output time. Making DELETE free still gives **9.395 s** from POSTs alone. Stable took **5.590 s** active; the paired active allowance was 6.83%.

Even donating the four non-mutation requests to a hybrid and removing the four slowest POSTs from the eight-slot window for free leaves a median **8.792 s** floor and a paired ratio of **1.618**. The observed direct path would need roughly 20 perfectly utilized slots to meet the median paired target, before overhead. That is a lower bound under the recorded timings, not a recommended cap, a benchmark at 20 slots, or a universal claim about future provider performance.

A server-side backup or staged rename needs at least one additional mutation per changed name. That exceeds the request gate before any timing claim. Under the live 64-write pacing rule, 315 mutations require at least four 61 s waits (244 s) versus three on the direct path. An exchange with 420 mutations needs six. At the [1,000-asset limit](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases#storage-and-bandwidth-quotas) even one spare asset is unavailable. A preflight and direct fallback could avoid leaving parked names, but would restore the original performance problem at capacity.

### Controlled experiments

[Reproduction](../TESTS.md#bulk-replacement-feasibility-offline-not-an-admission-gate) · [All 790 timed and 314 safety/control observations](action-gh-release-3.1.0-replacement-observations.csv). Node 24.18.0, macOS arm64, five rotating rounds per workload. Wall medians in ms include action startup through exit; inventory and download readbacks follow. These are 8 ms loopback asset mutations unless marked high latency (120 ms). Small files alternate 96 and 2,048 bytes. Large files are 8 MiB each. Mixed batches replace every other file and create the rest. No paced GitHub timing was inferred from these results.

| Controlled strategy | 24 | 105 | 500 | 1,000 | 105 mixed | 105 high latency | 24 large |
|---|---:|---:|---:|---:|---:|---:|---:|
| v3.0.6 (unbounded reference) | 167.3 | 200.2 | 372.9 | 607.0 | 198.6 | 435.0 | 486.5 |
| Frozen (eight held slots) | 199.0 | 443.8 | 1554.8 | 3007.0 | 277.8 | 3663.7 | 444.5 |
| Prefetch and hash before admission | 199.9 | 428.9 | 1524.4 | 2923.1 | 276.6 | 3670.6 | 438.3 |
| Adaptive (4 → 8) | 217.2 | 431.6 | 1520.0 | 2974.2 | 292.1 | 3712.3 | 488.9 |
| Stage new, delete old, promote | 217.9 | 428.9 | 1414.5 | capacity failure | 290.5 | 3728.3 | 487.1 |
| Park old, upload new, remove backup | 171.9 | 214.2 | 380.8 | capacity failure | 201.8 | 892.0 | 487.2 |
| Stage new, park old, promote, remove backup | 182.2 | 234.0 | 440.1 | capacity failure | 217.2 | 1128.3 | 500.4 |

CPU and API calls are medians. Other resource columns are maxima. Exposure starts with the original DELETE before canonical replacement. The raw `peakGone` records actual removal while a correct canonical replacement is still absent. A parked original preserves recoverability, but its canonical name is missing. These counters use authoritative server state, not cached public URLs.

| 105 changed assets | CPU ms | Peak RSS MiB | File handles | HTTP | Calls | Exposed | Names missing | Temporary |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| v3.0.6 (unbounded reference) | 204.19 | 130.23 | 105 | 105 | 213 | 105 | 105 | 0 |
| Frozen (eight held slots) | 199.05 | 118.92 | 8 | 8 | 213 | 8 | 8 | 0 |
| Prefetch and hash before admission | 195.37 | 118.09 | 8 | 8 | 213 | 8 | 8 | 0 |
| Adaptive (4 → 8) | 200.25 | 117.69 | 8 | 8 | 213 | 8 | 8 | 0 |
| Stage new, delete old, promote | 235.49 | 122.78 | 8 | 52 | 318 | 8 | 8 | 96 |
| Park old, upload new, remove backup | 219.99 | 124.95 | 8 | 75 | 318 | 0 | 41 | 57 |
| Stage new, park old, promote, remove backup | 243.13 | 133.02 | 8 | 87 | 423 | 0 | 39 | 99 |

- Pre-reading and hashing small files with separate handle and mutation pools did not recover latency-bound throughput. Adaptive admission grew from four to eight on slow operations, stopped on refusal, and did not retry writes. At 105 replacements, both remained more than 100% over stable by the paired metric. The frozen and pipelined builds completed the 192 MiB replacement workload by streaming and all 105 files with a 64-descriptor limit; stable exhausted descriptors in all five constrained rounds.
- Parking the old asset was fastest among temporary strategies. Even its 105-file paired wall delta was +5.32% versus +1.30% allowed. It exposed up to 96 missing names under high latency. At 500 it cleared the timing rule but used 1,506 calls versus 1,006. All three temporary strategies hit capacity in all five full, mixed and identical runs at 1,000. The backup experiment left up to 48 names parked on a full release. All of these were local fixtures only.
- Digest skipping on 105 identical assets took 144 ms and three calls, but retained all 105 old IDs under overwrite. It is a negative control, not a compatible optimization. Disabled overwrites preserved seeded IDs and uploaded only absent names. Ordered tests checked serial mutations across the original input order.
- Exploratory failures were retained: the first smoke check followed name-map rather than listing order after rename; the second flagged the deliberately retained IDs. An early rerun check mistook a parked original for a new upload. The corrected checks use listing order, explicit negative-control classification and the original ID-to-byte mapping. The direct prototype's scoped tests all passed, but selecting only five files tripped global coverage thresholds. Its full 315-test run passed. No failed score was retried for a better time.

### Failure and recovery boundaries

157 first attempts covered 403, 404, 422, 429, 5xx, connection loss before or after mutation, forced cancellation, collisions, immutable rejection, invalid promotion identity and bad integrity evidence. None published the partial set. Of 144 fresh invocations against the resulting inventories, 86 completed and 58 refused without another mutation because temporary ownership was ambiguous. A definitive 422 allowed one in-process restoration after checking inventory and backup ID/digest. A 403 during restoration left the original under the backup name and the canonical name unavailable. A lost response did not authorize blind rollback. A new process cannot infer ownership from a name prefix. The digest-required staging experiments failed closed without provider digests; the direct controls remained compatible. No temporary strategy is approved for use.

### Provider observations

The [initial probe](https://github.com/ruitest2/action-gh-release-test/actions/runs/49192114519) failed on GitHub: after deletion the public name still returned HTTP 200 with old bytes. The [separate ID-verified diagnostic](https://github.com/ruitest2/action-gh-release-test/actions/runs/49192662448) retained that negative result. The promoted GitHub ID stayed `877269630`, the later replacement ID was `877269903`, and by-ID downloads matched. Yet the public name still returned the original bytes for `877269577`, and former temporary URLs still served bytes after rename or deletion. This does not establish a cache lifetime or attribute the effect exclusively to staging. The probe refused an occupied target before issuing a PATCH; it did not test server-side compare-and-swap.

Gitea 1.24.7 and 1.26.4 both retained ID 2 on rename, returned 404 during the canonical gap, and served the correct replacement ID 3. Temporary names were observable on all providers. Both GitHub fixtures and the Gitea containers and volumes were removed. The provider probes are capability checks, not action qualification. None of the experimental bundles was dispatched with live credentials.

### Source, qualification and decision

The only upstream change was [#913](https://github.com/softprops/action-gh-release/pull/913), `AGENTS.md` and `RELEASE.md`. Master `bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3` has the same action sources, manifest, lockfile and 679,420-byte distribution as the frozen revision. [Trusted admission](https://github.com/ruitest2/action-gh-release-test/actions/runs/49193442216), [post-merge smoke](https://github.com/ruitest2/action-gh-release-test/actions/runs/49193609282) and [master CI](https://github.com/softprops/action-gh-release/actions/runs/49193606933) passed. Clean install, formatting, both typechecks, two byte-identical builds, 315 tests, 16 integrity and 24 transport scenarios plus the ambiguous upload control passed. npm found no production vulnerabilities; 88 signatures and 54 attestations verified. All 17 local and [hosted](https://github.com/ruitest2/action-gh-release-test/actions/runs/49198174965) resource gates passed, as did 20-round 96/105/500/1,000 single-glob controls. These do not override the full-replacement failure. All 35 testbed cases passed on attempt 1 at `a5294eb4f301b32863d1129e85a9dd09ab5fb9c4`. Pre/post release, draft and tag inventories matched, and no policy rulesets remained.

[Provider experiments](https://github.com/ruitest2/action-gh-release-test/pull/72), [by-ID correction](https://github.com/ruitest2/action-gh-release-test/pull/73) and [local-only prototypes](https://github.com/ruitest2/action-gh-release-test/pull/74) live in the testbed. The 790-run matrix used pilot digest `6c90bda3fd144eeaeab01e027e9b421490295147eb758446940cea7fe2d9c591` and experimental digest `9ae5b6aadcca187c4eaf243bd75adfcb152b10692ef807856d3be4cd0b0b326c`. Adding the lab-only compensation path produced `80ed3475625dbc961876611875ad421517736b60acd06a904aeb2a80978d3bc8` for the final safety controls. The unmodified build reproduced the frozen digest. The CSV's `matrix` and `safety` rows are separate; interrupted processes have no exit counters. No rejected algorithm qualified for repeated live 105-file writes. The original cold Gitea 1.26.4 timing miss and [same-runner evidence](https://github.com/ruitest2/action-gh-release-test/actions/runs/49087639391) still require a separate decision. No live GHES certification is claimed.

<details>
<summary>Exact master: 33 core cases and two policy controls</summary>

- [e2e](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197580013)
- [qualify-assets](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197855629)
- [qualify-lookup](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197858974)
- [qualify-metadata](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197872906)
- [repro-append-body](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197583587)
- [repro-assets-output](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197587547)
- [repro-assets-output-windows](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197591348)
- [repro-blocked-tag control_mode=blocked-tag](https://github.com/ruitest2/action-gh-release-test/actions/runs/49198039899)
- [repro-blocked-tag control_mode=invalid-action-token](https://github.com/ruitest2/action-gh-release-test/actions/runs/49198043405)
- [repro-body-too-long](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197594434)
- [repro-brace-glob](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197597549)
- [repro-dm-asset](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197600976)
- [repro-dotfile](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197604011)
- [repro-draft-false](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197607505)
- [repro-empty-token](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197610767)
- [repro-existing-draft draft_mode=keep](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197651651)
- [repro-existing-draft draft_mode=publish](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197654924)
- [repro-existing-release-ref-tag](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197613665)
- [repro-finalize-race](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197616569)
- [repro-gitea-overwrite gitea_version=1.24.7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197663750)
- [repro-gitea-overwrite gitea_version=1.26.4](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197666870)
- [repro-home-tilde path_case=home-tilde](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197658255)
- [repro-home-tilde path_case=working-directory](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197660908)
- [repro-make-latest](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197425865)
- [repro-many-files](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197619806)
- [repro-omit-name](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197536869)
- [repro-paren-asset](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197623278)
- [repro-preserve-order](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197626651)
- [repro-previous-tag-release-notes](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197629892)
- [repro-race](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197633452)
- [repro-release-discussion](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197637129)
- [repro-target-commitish](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197639984)
- [repro-unicode-asset](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197642843)
- [repro-windows](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197645857)
- [repro-windows-glob](https://github.com/ruitest2/action-gh-release-test/actions/runs/49197648504)

</details>

## Live GitHub: 105-asset creation and replacement — December 13–14, 2026

**NO-GO.** Creation passed. Full replacement failed both wall gates and the active-time gate, in both run orders. All ten workflows passed the state, download and cleanup checks. The performance scorer correctly exited 1; replay reproduced its output exactly. No upstream code or tags changed.

Five alternating pairs on live GitHub, stable first in pairs 1, 3 and 5. Frozen revisions: stable `76df9a0d4636bcedaa4271df5a97749b18adabf5` and candidate `aa29aa0c8101f78575350c106ba845ed032368cc`. [Testbed #70](https://github.com/ruitest2/action-gh-release-test/pull/70) ran at `ddbd16cb7e81ac4b5fe19cf5f68a02d120d244ee`. Both bundle digests were bound to the committed action. The driver reconciled the first dispatch from its original run ID because the initial run metadata check stopped before collecting a complete receipt. No write was repeated.

Each fresh testbed prerelease received 35 binaries, 35 JSON metadata files and 35 SHA-256 sidecars. The second call changed the bytes of every file at the same size and name. Each phase checked the release ID, paginated inventory and outputs, final URLs, provider digests and 105 serial downloads. Replacements required 105 new IDs, with no ID reuse. Download time is excluded from action execution.

The [predeclared protocol](https://github.com/ruitest2/action-gh-release-test/blob/ddbd16cb7e81ac4b5fe19cf5f68a02d120d244ee/TESTS.md#frozen-v310-live-105-file-check) keeps more than an hour between samples and paces each bundle's real HTTP dispatcher at 64 writes per wave. Wall time includes the 61-second cooldown after each drained wave (one for creation, three for replacement). Active time excludes only measured quota waits. The relative gate applies independently to wall and active time, and the live absolute-delta gate applies to wall time. The HTTP latencies measure request creation to response headers, not time spent waiting at the harness quota gate. These are paced tests, not a claim about unpaced throughput.

### Five-pair results

Medians per build, maximum RSS and concurrent counts. API counts cover the action only. Latencies are milliseconds across 525 uploads per build per phase and 525 deletes per build during replacement. There are only five timings per phase per build, so no action p95 is reported.

| Phase | Build | Wall (s) | Active (s) | Active MAD (s) | API calls | POST p50/p95 ms | DELETE p50/p95 ms | CPU ms | Peak RSS MiB | Peak files / HTTP |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| create | stable | 69.771 | 8.720 | 0.291 | 119 | 904.9 / 1074.8 | — | 629.7 | 107.9 | 105 / 55 |
| create | candidate | 69.397 | 8.394 | 0.153 | 119 | 820.1 / 1037.1 | — | 753.5 | 107.5 | 8 / 55 |
| replace | stable | 188.724 | 5.590 | 0.191 | 214 | 902.1 / 1106.1 | 560.3 / 673.9 | 902.1 | 108.6 | 105 / 64 |
| replace | candidate | 200.730 | 17.722 | 0.677 | 214 | 691.5 / 858.7 | 394.2 / 502.2 | 776.9 | 96.6 | 8 / 8 |

Paired differences and ratios use each matched pair, not ratios of the aggregate medians. Values after each slash are the limits fixed before dispatch.

| Phase | Wall ratio Δ / limit | Live Δ / limit | Active ratio Δ / limit | Requests | Peak RSS |
|---|---:|---:|---:|---|---|
| create | -0.44% / 0.93% | -0.305 s / 1.000 s | -3.19% / 6.68% | Pass | Pass |
| replace | 6.46% / 0.18% | 12.172 s / 1.000 s | 227.23% / 6.83% | Pass | Pass |

All 105 old IDs changed within each release, the release ID remained the same, and all **2,100** downloads matched. There were no open asset handles, pending requests or active requests at exit. All ten run/attempt fixtures were removed; the final testbed release, draft and tag inventory matched the initial snapshot. The first-24 diagnostic was −1.03% for creation and +23.58% for replacement, not a substitute for the complete measurements.

| Pair | Revision | Run | Create s (active) | Replace s (active) | Calls C/R | Peak handles C/R | RSS MiB C/R | Downloads |
|---|---|---|---:|---:|---:|---:|---:|---:|
| 1 | stable | [49124758838](https://github.com/ruitest2/action-gh-release-test/actions/runs/49124758838) | 69.244 (8.198) | 188.724 (5.590) | 119/214 | 105/105 | 107.2/107.7 | 210 |
| 1 | candidate | [49131935268](https://github.com/ruitest2/action-gh-release-test/actions/runs/49131935268) | 68.938 (7.937) | 200.050 (17.044) | 119/214 | 8/8 | 106.3/96.2 | 210 |
| 2 | candidate | [49139149515](https://github.com/ruitest2/action-gh-release-test/actions/runs/49139149515) | 69.422 (8.420) | 201.215 (18.209) | 119/214 | 8/8 | 107.5/96.4 | 210 |
| 2 | stable | [49146371726](https://github.com/ruitest2/action-gh-release-test/actions/runs/49146371726) | 69.943 (8.892) | 188.417 (5.302) | 119/214 | 105/105 | 107.0/106.9 | 210 |
| 3 | stable | [49153600950](https://github.com/ruitest2/action-gh-release-test/actions/runs/49153600950) | 69.771 (8.720) | 188.558 (5.399) | 119/214 | 105/105 | 107.9/108.6 | 210 |
| 3 | candidate | [49160832577](https://github.com/ruitest2/action-gh-release-test/actions/runs/49160832577) | 69.755 (8.754) | 200.730 (17.722) | 119/214 | 8/8 | 103.9/96.3 | 210 |
| 4 | candidate | [49168106623](https://github.com/ruitest2/action-gh-release-test/actions/runs/49168106623) | 69.243 (8.241) | 199.549 (16.544) | 119/214 | 8/8 | 107.3/96.6 | 210 |
| 4 | stable | [49175272786](https://github.com/ruitest2/action-gh-release-test/actions/runs/49175272786) | 69.445 (8.429) | 189.129 (5.992) | 119/214 | 105/105 | 106.7/105.5 | 210 |
| 5 | stable | [49182266167](https://github.com/ruitest2/action-gh-release-test/actions/runs/49182266167) | 70.132 (9.091) | 188.774 (5.635) | 119/214 | 105/105 | 106.9/107.9 | 210 |
| 5 | candidate | [49189786606](https://github.com/ruitest2/action-gh-release-test/actions/runs/49189786606) | 69.397 (8.394) | 201.448 (18.441) | 119/214 | 8/8 | 103.2/96.4 | 210 |

### Why replacement is a blocker

The candidate was 10.42–12.80 seconds slower on every full replacement, even though it issued the same number of requests and individual POST and DELETE latencies were lower. [GitHub requires deletion before uploading a same-name replacement](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset). The action keeps a slot from local preparation through the replacement receipt to bound the number of originals exposed to a failure. The paced baseline reached 64 active HTTP requests during replacement; the candidate reached eight.

With the observed request durations, even perfect scheduling at eight slots has a median lower bound of **14.669 s** (sum of the 105 DELETE and 105 upload latencies for each run divided by eight, then median). This excludes setup and inventory time. It already exceeds stable's entire median active time of 5.590 s. This is a bound for these observations, not a prediction of unpaced latency. Raising the cap would weaken the previously tested failure bound; temporary uploads and renames would change the API and failure contract. Neither was adopted. No alternate SHA was introduced.

The [cold Gitea 1.26.4 timing exception](#live-provider-measurements) still requires explicit maintainer acceptance. The [same-runner controls](https://github.com/ruitest2/action-gh-release-test/actions/runs/49087639391) passed but do not waive it. Accepting only the Gitea exception would not clear this replacement failure. Publication and tag movement remain separately gated.

## Historical performance recovery — December 13, 2026

**NO-GO pending explicit risk acceptance.** The action at `aa29aa0c8101f78575350c106ba845ed032368cc` passed the exact functional, integrity, failure, build, local and hosted loopback gates. The live comparison failed the cold Gitea 1.26.4 timing requirement. Same-runner controls found no action slowdown, but that does not turn the failed gate green. The single live 105-file measurement also remains inconclusive. Do not publish or move tags without separate explicit authorization.

Maintainer decision: accept or reject the cold-environment variance in light of the controlled comparison, the limits of live high-fan-out evidence and lower small-file request-window throughput, plus the GHES, policy-visibility and stalled-transport exclusions below. Do not restore unlimited concurrency or replay failed writes to match an unsafe baseline. The release and tag inventories in the testbed matched their pre-run snapshots after the live series. No temporary rulesets remained.

### Recovery work and rejected approaches

The old scheduler held eight upload slots from opening each file to receiving the HTTP response. This serialized the 96 sidecars into twelve waves. In a local three-round cap sweep, 120 ms sidecars took 902, 645, 521, 398, 394 and 283 ms with caps of 16, 24, 32, 48, 64 and 96 respectively. These are exploratory builds, not release qualifications. The 96-request ceiling is below GitHub's [100 concurrent-request secondary limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#about-secondary-rate-limits); it is not a promise of quota or a reason to overlap publishers.

- New uploads up to 16 KiB can close the file before transmission. At most 96 snapshots (1.5 MiB of payload excluding HTTP copies) are in flight. Larger assets stream with 128 KiB reads. The POSIX soft limit is checked without credentials; unknown or low limits and low available memory restrict the queue. A single upload remains strictly sequential when ordered. A separate eight-slot budget bounds open files and destructive work, including 422 recovery. Idle capacity can return to either class.
- A direct-buffer prototype supplied a duplicate content length. The real transport rejected it. Fetch now derives that header for buffers, with redirects disabled to prevent replay. Streaming requests still use the opened handle's length. The build and consumer tests check empty, binary and textual payloads.
- Review rejected the first scheduler head `06a2672e195f63a503a0fc9e65d06e8254eb97a7`. In a 96-file replacement fixture returning a delayed 429, the old preparation exposed eight missing originals at once, the prototype exposed 96, and the corrected scheduler exposed eight. A failed replacement can still leave **one or more missing files**. The action did not publish or report success. Tests cover both direct replacement and conflict recovery. No failed POST is accepted by name alone.
- [Scheduler admission](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077121655), [merge CI](https://github.com/softprops/action-gh-release/actions/runs/49077308316) and [smoke](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077310368) passed. All 17 local gates passed but the [first hosted comparison](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077668495) failed two: small files were 3.71% slower against a 1.58% allowance; checksums were 1.76% slower against 1.04%. The artifact reproduced the same failures. These numbers were not rerun away.
- A six-round local experiment compared synchronous and parallel reads against precomputing the content-type table. Only the latter consistently saved 7–8 ms on the short workloads. The new build resolves MIME conflicts once with the locked dependency and retains the same lookup behavior for all 1,239 extensions. Bundle size: 794,043 → 679,420 bytes. The hosted driver now checks the HTTP type as well as bytes. [Build-change admission](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078427715), [merge CI](https://github.com/softprops/action-gh-release/actions/runs/49078569187) and [smoke](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078571538) passed. The acceptance formula did not change.

| Repository / PR | Reviewed head | Identical squash tree at |
| --- | --- | --- |
| [Testbed #58](https://github.com/ruitest2/action-gh-release-test/pull/58) | `90e46cf85c64963c6e758d339a5fd376b1e999ab` | `968e23bc56096673da892c851f9f459cf73e13fc` |
| [Testbed #59](https://github.com/ruitest2/action-gh-release-test/pull/59) | `baae92c5e46ee671baec83fd808790807e2637a6` | `aa5315a90d21e0606308a6d51e0b36876cf989a6` |
| [Testbed #60](https://github.com/ruitest2/action-gh-release-test/pull/60) | `e73060ec7d5b8b5e3517ab356e1586a0d0bc49cd` | `24afda100316ca1c48c854c9c1cc67fd51b8c728` |
| [Testbed #62](https://github.com/ruitest2/action-gh-release-test/pull/62) | `239f515bc7972f18ef11463d4284a276561960ec` | `3f9dde419e1385d27ae3eb4eda3089e813d656f7` |
| [Testbed #63](https://github.com/ruitest2/action-gh-release-test/pull/63) | `c68598276180d7d3ac5956f4d668ea7691e73b26` | `a9b6d5a7d6187619c7181788fe9d5805cbdcc97c` |
| [Action #910](https://github.com/softprops/action-gh-release/pull/910) | `82c8227122e3e20fee3beee73c5bb73969e28b78` | `7b5792441c2f8e00abcabce918370d33eb7d5c51` |
| [Testbed #65](https://github.com/ruitest2/action-gh-release-test/pull/65) | `5fccd0c7d594e8337bc322f2a3c345cd69fa8e3d` | `f7a099a65ac754280792078bbaa61531e0d20731` |
| [Action #911](https://github.com/softprops/action-gh-release/pull/911) | `dc30ffdf07531194eb0d537cca3bc23d129c15a2` | `aa29aa0c8101f78575350c106ba845ed032368cc` |
| [Testbed #67](https://github.com/ruitest2/action-gh-release-test/pull/67) | `14059f2441b859bd0cd0a1fd4c1e0b033c05f822` | `97b4a5526f13677704deb961b7a3f37396a8c6a5` |
| [Testbed #68](https://github.com/ruitest2/action-gh-release-test/pull/68) | `aacc001874ce8483970814b11c0ee9f96be9dfc2` | `da6ae99088e41066f3af1cda39b9b3db1d047ff2` |

### Performance measurements on `aa29aa0c8101f78575350c106ba845ed032368cc`

The [final hosted comparison](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078924357) and local comparison passed all 17 gates per host. Both hosted summaries were independently recomputed from retained observations, including the [rejected result](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077668495/artifacts/16660524689) and the [new result](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078924357/artifacts/16660992536). Five rotating three-revision rounds per host; no tail estimate from five observations. Each row compares identical fixtures. Time is whole-process wall time. The gate compares the median of the paired ratios, not the ratio of the displayed medians. Allowance: twice stable MAD divided by stable median, capped at 10%. Rates use **first upload request to last response**, not process wall time. Failed runs are not counted as successful transfers. Resource columns show stable → final peaks and median request counts.

The distinction matters: the unbounded baseline performs much of its opening and scheduling before the first request. The bounded build overlaps those operations with HTTP, reuses sockets and starts the measured network window earlier. Its 1,000-file hosted runs used 72–79 connections; no upload changes the one-POST-per-asset API. Smaller batches can finish sooner overall even when their request-window throughput is lower. A 96-request cap cannot match unrestricted fan-out at arbitrary latencies. Do not advertise universal throughput parity or assume the cap reserves capacity on a shared token.

#### Ubuntu hosted, loopback

| Workload | Stable ms | Original prep ms | Final ms ± MAD | Final range ms | Paired wall Δ / allowance | Stable → final MiB/s | Peak RSS MiB | Peak files | Peak HTTP | API calls | Result |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| small | 280.1 | 448.1 | 257.3 ± 0.3 | 254.8–257.7 | -8.15% / 1.09% | 30.438 → 12.625 | 105.8 → 98.7 | 96 → 8 | 94 → 40 | 101 → 101 | pass |
| large | 473.6 | 371.1 | 364.2 ± 5.2 | 359.0–373.8 | -23.00% / 3.57% | 260.756 → 349.727 | 188.0 → 156.8 | 20 → 8 | 20 → 8 | 25 → 25 | pass |
| preserve_order | 345.2 | 337.0 | 326.3 ± 3.2 | 322.5–329.5 | -5.53% / 1.01% | 0.698 → 0.694 | 101.4 → 97.3 | 1 → 1 | 1 → 1 | 14 → 14 | pass |
| rate_limit | 263.9 | 245.9 | 237.5 ± 0.3 | 233.4–242.7 | -9.91% / 3.03% | — | 103.4 → 98.3 | 32 → 8 | 32 → 32 | 35 → 35 | pass |
| partial_failure | 261.0 | 249.7 | 241.7 ± 2.2 | 232.6–244.0 | -8.38% / 2.62% | — | 103.5 → 98.4 | 32 → 8 | 32 → 32 | 35 → 35 | pass |
| checksums_metadata | 272.8 | 443.4 | 246.9 ± 5.9 | 241.0–260.1 | -9.19% / 4.72% | 0.174 → 0.078 | 106.1 → 98.6 | 96 → 8 | 94 → 38 | 101 → 101 | pass |
| large_streamed | 822.2 | 505.8 | 492.9 ± 1.9 | 484.7–496.9 | -39.82% / 8.09% | 297.596 → 561.108 | 304.3 → 260.7 | 12 → 8 | 12 → 8 | 17 → 17 | pass |
| mixed | 378.8 | 294.1 | 287.5 ± 3.0 | 281.9–321.6 | -24.34% / 2.85% | 215.878 → 305.488 | 149.7 → 133.3 | 32 → 8 | 32 → 15 | 37 → 37 | pass |
| high_latency | 359.9 | 1659.3 | 340.0 ± 3.8 | 334.0–349.4 | -5.53% / 2.08% | 0.058 → 0.043 | 105.7 → 100.9 | 96 → 8 | 96 → 96 | 101 → 101 | pass |
| limited_fds | 207.7 | 446.6 | 423.4 ± 3.3 | 410.7–428.3 | — | — | 105.7 → 100.9 | 3 → 8 | 2 → 8 | 5 → 101 | stable EMFILE |
| limited_cpu | 1600.0 | 931.4 | 908.1 ± 4.8 | 895.2–913.2 | -43.55% / 4.46% | 151.153 → 315.338 | 304.7 → 250.6 | 12 → 8 | 12 → 8 | 17 → 17 | pass |
| mixed_ordered | 604.7 | 543.0 | 527.5 ± 0.8 | 523.0–532.2 | -13.45% / 0.25% | 47.988 → 55.141 | 120.2 → 110.1 | 1 → 1 | 1 → 1 | 21 → 21 | pass |
| bulk_100 | 276.2 | 467.2 | 253.0 ± 4.1 | 242.3–263.7 | -7.61% / 2.19% | 0.185 → 0.078 | 107.0 → 98.7 | 100 → 8 | 98 → 40 | 106 → 106 | pass |
| bulk_500 | 626.6 | 1656.7 | 481.2 ± 3.2 | 478.0–486.8 | -22.50% / 2.73% | 0.269 → 0.136 | 171.3 → 120.4 | 500 → 8 | 225 → 56 | 510 → 510 | pass |
| bulk_1000 | 1014.3 | 3038.7 | 693.2 ± 12.4 | 679.0–712.7 | -31.97% / 2.90% | 0.273 → 0.171 | 239.8 → 139.4 | 1000 → 8 | 327 → 71 | 1014 → 1014 | pass |
| memory_limited | 864.7 | 545.8 | 541.5 ± 5.0 | 534.4–553.1 | -37.42% / 4.56% | 277.368 → 492.131 | 304.9 → 227.5 | 12 → 8 | 12 → 8 | 17 → 17 | pass |
| stall | 834.8 | 708.2 | 739.2 ± 0.9 | 738.3–741.8 | -11.45% / 0.34% | — | 117.5 → 98.8 | 192 → 8 | 190 → 96 | 195 → 101 | pass |

#### Darwin arm64, loopback

| Workload | Stable ms | Original prep ms | Final ms ± MAD | Final range ms | Paired wall Δ / allowance | Stable → final MiB/s | Peak RSS MiB | Peak files | Peak HTTP | API calls | Result |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| small | 193.7 | 433.4 | 181.7 ± 1.4 | 180.0–185.5 | -6.23% / 2.59% | 49.917 → 33.274 | 125.2 → 116.4 | 96 → 8 | 96 → 88 | 101 → 101 | pass |
| large | 286.9 | 284.7 | 261.2 ± 5.7 | 252.7–273.1 | -5.93% / 3.46% | 659.141 → 679.406 | 206.6 → 179.9 | 20 → 8 | 20 → 8 | 25 → 25 | pass |
| preserve_order | 369.8 | 349.9 | 360.0 ± 5.4 | 341.6–365.4 | -2.64% / 0.37% | 0.675 → 0.670 | 109.3 → 107.4 | 1 → 1 | 1 → 1 | 14 → 14 | pass |
| rate_limit | 249.4 | 267.9 | 230.4 ± 6.5 | 216.9–248.6 | -9.76% / 10.00% | — | 115.3 → 109.4 | 32 → 8 | 32 → 32 | 35 → 35 | pass |
| partial_failure | 238.1 | 248.8 | 215.1 ± 1.3 | 211.8–218.7 | -10.69% / 1.05% | — | 116.4 → 110.0 | 32 → 8 | 32 → 32 | 35 → 35 | pass |
| checksums_metadata | 197.5 | 431.5 | 179.2 ± 2.5 | 172.9–186.8 | -6.40% / 2.43% | 0.293 → 0.207 | 124.8 → 114.1 | 96 → 8 | 96 → 96 | 101 → 101 | pass |
| large_streamed | 422.8 | 326.2 | 305.1 ± 10.6 | 292.2–325.6 | -27.53% / 4.30% | 780.171 → 1206.409 | 335.4 → 267.9 | 12 → 8 | 12 → 8 | 17 → 17 | pass |
| mixed | 258.0 | 263.6 | 207.1 ± 1.4 | 205.6–227.4 | -19.75% / 1.12% | 511.310 → 619.175 | 170.5 → 142.1 | 32 → 8 | 32 → 22 | 37 → 37 | pass |
| high_latency | 298.2 | 1656.2 | 278.1 ± 4.1 | 272.8–282.2 | -6.73% / 2.53% | 0.067 → 0.061 | 125.1 → 114.5 | 96 → 8 | 96 → 96 | 101 → 101 | pass |
| limited_fds | 188.2 | 449.0 | 435.2 ± 1.6 | 432.5–444.3 | — | — | 115.6 → 111.0 | 3 → 8 | 2 → 8 | 5 → 101 | stable EMFILE |
| limited_cpu | 804.6 | 557.1 | 535.6 ± 16.4 | 519.2–561.2 | -34.11% / 1.36% | 358.657 → 621.721 | 336.0 → 267.2 | 12 → 8 | 12 → 8 | 17 → 17 | pass |
| mixed_ordered | 577.0 | 557.8 | 526.9 ± 7.4 | 518.4–555.7 | -9.68% / 3.32% | 53.970 → 57.201 | 140.6 → 118.2 | 1 → 1 | 1 → 1 | 21 → 21 | pass |
| bulk_100 | 203.6 | 469.9 | 185.7 ± 0.6 | 185.1–203.8 | -3.34% / 9.14% | 0.306 → 0.196 | 127.0 → 115.1 | 100 → 8 | 100 → 89 | 106 → 106 | pass |
| bulk_500 | 299.1 | 1669.1 | 285.8 ± 0.7 | 283.2–288.1 | -4.60% / 0.70% | 0.893 → 0.324 | 195.9 → 142.0 | 500 → 8 | 478 → 96 | 510 → 510 | pass |
| bulk_1000 | 432.6 | 3135.5 | 418.1 ± 8.2 | 409.8–433.5 | -3.87% / 1.08% | 1.135 → 0.348 | 274.5 → 165.0 | 1000 → 8 | 796 → 96 | 1014 → 1014 | pass |
| memory_limited | 446.1 | 335.6 | 328.6 ± 17.5 | 307.1–366.6 | -25.48% / 2.21% | 719.424 → 1109.057 | 334.4 → 242.7 | 12 → 8 | 12 → 8 | 17 → 17 | pass |
| stall | 729.0 | 689.7 | 678.5 ± 1.6 | 676.6–680.4 | -7.03% / 0.77% | — | 142.1 → 116.5 | 192 → 8 | 192 → 96 | 195 → 101 | pass |

#### Additional wildcard control

Repeated the same sidecar generation and checks with a single `asset-*` pattern rather than named inputs. The first five rounds missed the 500-file allowance (+2.88% vs 1.81%). To estimate tails, retained all five and added 15 rounds for **every** workload. Below are all 20 rounds, same formula, nearest-rank p95. The 96-file case uses 120 ms delay; other sizes use 20 ms. These controls supplement rather than replace the hosted gate.

| Single wildcard | Stable ms | Original prep ms | Final ms | Paired Δ / allowance | Stable → final p95 ms |
|---|---:|---:|---:|---:|---:|
| 96 | 289.4 | 1636.9 | 280.0 | -3.33% / 2.43% | 299.0 → 303.9 |
| 105 | 192.6 | 472.2 | 185.9 | -3.13% / 3.02% | 199.6 → 204.0 |
| 500 | 290.1 | 1641.7 | 292.8 | +1.03% / 4.60% | 305.9 → 305.9 |
| 1000 | 421.0 | 3147.5 | 421.1 | +0.46% / 6.00% | 467.2 → 442.6 |

### Applicable regression and risk boundaries

The released baseline was `76df9a0d4636bcedaa4271df5a97749b18adabf5`. The original preparation was `29f7d8d3776b6e2cd9f5e2807e6e230f893b6f62`. The two new master merges are `7b5792441c2f8e00abcabce918370d33eb7d5c51` and `aa29aa0c8101f78575350c106ba845ed032368cc`. The latter shipped `dist/index.js` SHA-256 `cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a`. Fresh install, formatting, both type checks, two byte-identical builds and 315 tests passed. Coverage was 96.82% statements, 94.51% branches, 96.72% functions and 97.83% lines. The testbed passed 52 Node tests, 12 Python tests and actionlint on the six affected workflows after the collector and diagnostic changes. Production audit found no known vulnerabilities. npm verified 88 registry signatures and 54 attestations. npm warned that esbuild and the optional fsevents install scripts have no explicit allowScripts policy; no trust settings changed.

All 16 integrity and 24 transport cases plus the extra ambiguous-POST observation passed against the checked-out merge. A lost PATCH failed without replay. A missing POST receipt failed without name-only adoption. Publication stayed off after faults, and reruns verified remote bytes. Large streamed transfers preserved incremental SHA-256 and receipt checks. Ordered publishing used one handle and one active upload. The 64-descriptor run completed all 96 files; stable exhausted descriptors. The stall test left 94 of 192 files unscheduled after rejection, drained started operations and did not publish.

The retry window bounds scheduling, not the lifetime of a transfer. The shipped Undici HTTP/1 path has separate header and body timers (300 s defaults); it refreshes timers on backpressure and response progress. Neither that nor an action-side timer on stream pulls proves remote progress. A proxy, blocked local read or trickling connection can still keep a job open. Use workflow-level timeouts. No arbitrary total upload deadline or blind POST replay was added. Replacement remains non-atomic. Serialize publishers. Unavailable digests do not certify bytes. A mismatch visible only after publication fails without an automated rollback. Large combined step outputs are not certified for promotion past the job output limit. No live GHES endpoint was available; repository-wide upstream Actions-policy inspection returned HTTP 403. No independent-writer observation is counted as a supported guarantee.

### Functional workflows

All 35 cases per revision passed on attempt 1. Stable ran on testbed `24afda100316ca1c48c854c9c1cc67fd51b8c728`, the scheduler on `a9b6d5a7d6187619c7181788fe9d5805cbdcc97c`, and the optimized bundle on `f7a099a65ac754280792078bbaa61531e0d20731`. Each matrix cleaned nine retained fixtures including one intentional Windows draft. Policy outcomes verify the diagnostic and state rather than treating the failing inner action as a pass. Linux-only identical-byte assertions supplement the three-platform receipt, byte, overwrite and skip checks.

| Core case or control | Stable | Scheduler | MIME build |
| --- | --- | --- | --- |
| e2e | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076489047) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077496565) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078776817) |
| qualify-assets | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076685274) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077678296) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078967608) |
| qualify-lookup | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076687990) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077680484) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078969866) |
| qualify-metadata | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076698175) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077689583) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078978769) |
| repro-append-body | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076491093) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077498443) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078778755) |
| repro-assets-output | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076493041) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077500608) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078781017) |
| repro-assets-output-windows | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076495079) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077502878) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078783237) |
| repro-blocked-tag control_mode=blocked-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076820852) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077813777) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49079105872) |
| repro-blocked-tag control_mode=invalid-action-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076822969) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077816699) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49079108278) |
| repro-body-too-long | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076497428) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077505367) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078785991) |
| repro-brace-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076499616) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077507786) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078788216) |
| repro-dm-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076501944) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077510152) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078790478) |
| repro-dotfile | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076504034) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077512393) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078792875) |
| repro-draft-false | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076506374) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077514624) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078795062) |
| repro-empty-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076508647) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077516700) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078797274) |
| repro-existing-draft draft_mode=keep | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076541618) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077545896) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078826761) |
| repro-existing-draft draft_mode=publish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076544089) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077548154) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078829559) |
| repro-existing-release-ref-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076510836) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077518895) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078799357) |
| repro-finalize-race | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076512962) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077520988) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078801631) |
| repro-gitea-overwrite gitea_version=1.24.7 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076551241) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077555942) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078836361) |
| repro-gitea-overwrite gitea_version=1.26.4 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076553618) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077558398) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078838281) |
| repro-home-tilde path_case=home-tilde | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076546428) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077550553) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078832025) |
| repro-home-tilde path_case=working-directory | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076548959) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077553333) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078834141) |
| repro-make-latest | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076379052) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077382301) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078656745) |
| repro-many-files | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076515468) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077523171) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078803751) |
| repro-omit-name | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076457218) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077464727) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078743915) |
| repro-paren-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076518018) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077525422) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078805870) |
| repro-preserve-order | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076520503) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077527638) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078808010) |
| repro-previous-tag-release-notes | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076523050) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077529845) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078810206) |
| repro-race | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076525753) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077531841) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078812775) |
| repro-release-discussion | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076528153) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077534793) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078815199) |
| repro-target-commitish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076531138) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077537069) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078817312) |
| repro-unicode-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076533398) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077539128) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078819650) |
| repro-windows | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076536409) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077541668) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078822180) |
| repro-windows-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076538970) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077543754) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078824312) |

### Live provider measurements

Three serial rotations against the same harness `f7a099a65ac754280792078bbaa61531e0d20731`. All 36 workflow runs passed their assertions and verified cleanup. The live **timing** gate failed for the cold Gitea 1.26.4 lifecycle against stable. The numbers below link every independent run in rotation order. Gate: median paired differences, twice baseline MAD capped at 10%, with a one-second floor for step timestamps. No p95 from three samples.

| Live workload (seconds) | Stable | Original prep | Final | Median paired Δ vs stable | Allowance |
| --- | --- | --- | --- | --- | --- |
| bulk-24 | [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084085671), [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085884923), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086576233) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084508711), [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085206403), [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086926045) | [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084860230), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085539938), [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086225870) | +0 | 1.0 |
| ordered | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084260863), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085956794), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086655312) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084578318), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085282734), [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49087007355) | [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084937844), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085617896), [7](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086301413) | +0 | 1.0 |
| gitea-1.24.7 | [14](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084337454), [14](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086030776), [13](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086734367) | [14](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084646439), [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085357222), [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49087082338) | [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085012300), [18](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085697594), [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086377003) | -2 | 1.0 |
| gitea-1.26.4 | [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084405738), [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086109936), [11](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086808360) | [8](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084724991), [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085427576), [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49087153023) | [9](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085086426), [12](https://github.com/ruitest2/action-gh-release-test/actions/runs/49085769121), [14](https://github.com/ruitest2/action-gh-release-test/actions/runs/49086449603) | +3 | 1.1 |

- The initial log collection stopped after the [first successful run](https://github.com/ruitest2/action-gh-release-test/actions/runs/49084085671) because `gh` rejected terminal control sequences. The local collector correction in testbed PR 67 revalidated that same run's receipt and resumed at case two. The ledger contains 36 unique dispatches and 36 samples, not 37. All 18 GitHub release fixtures were absent and 18 Gitea container/volume cleanup receipts were present. No cold-run timing was replaced. The original preparation is also scored separately: paired differences were −1 s for bulk, 0 s for ordered, 0 s on 1.24.7 and +1 s on 1.26.4, all within allowance.
- The separate core 105-file GitHub action step measured [7 s on stable](https://github.com/ruitest2/action-gh-release-test/actions/runs/49076515468), [9 s after scheduling](https://github.com/ruitest2/action-gh-release-test/actions/runs/49077523171) and [9 s after MIME optimization](https://github.com/ruitest2/action-gh-release-test/actions/runs/49078803751). These are individual coarse samples, not proof of live parity at 105. The pre-recovery 16 s observation belongs to an earlier round. No repeated 500/1,000-file stress was sent to GitHub. Those are loopback tests, not a way around provider limits.
- For Gitea 1.26.4, the final and stable clocks from first release-ready log flush to second were 0.269/0.276 s, 0.218/0.273 s and 0.301/0.225 s. That interval includes download and verification, not pure action time. In the two slower pairs, most of the difference occurred before the first receipt. Cold image pull alone added 0.98 and 1.22 s respectively; the original logs did not separate initialization from the first action call.

#### Same-runner Gitea diagnosis

[Six rotating rounds per version](https://github.com/ruitest2/action-gh-release-test/actions/runs/49087639391), with one image pull per runner and fresh containers for every sample. All 36 verified release identity, replacement, downloaded bytes and removal of the container, volumes and credentials. Both full warm-image lifecycle gates and all four action-call gates passed. Measured with microsecond timestamps and the same twice-MAD relative rule (10% ceiling). This controls for image retrieval and runner choice. It does not supersede the original cold-run failure.

| Gitea | Phase | Stable ms | Original prep ms | Final ms | Paired Δ / allowance |
|---|---|---:|---:|---:|---:|
| 1.24.7 | create | 2201.8 | 2202.4 | 2195.3 | -0.39% / 0.32% |
| 1.24.7 | overwrite | 149.0 | 151.7 | 143.5 | -4.38% / 1.05% |
| 1.24.7 | lifecycle | 6162.1 | 6672.6 | 6144.9 | -0.10% / 0.75% |
| 1.26.4 | create | 2188.4 | 2187.4 | 2177.9 | -0.51% / 0.33% |
| 1.26.4 | overwrite | 154.6 | 159.0 | 149.5 | -3.33% / 3.82% |
| 1.26.4 | lifecycle | 7187.0 | 6671.0 | 6146.4 | -7.68% / 10.00% |


## Historical qualification of the original preparation (29f7d8d)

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

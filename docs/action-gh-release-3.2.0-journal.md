# v3.2.0 qualification

## Decision — December 25, 2026

**GO, waiting for maintainer approval.** Nothing is published or tagged.

| Item | Value |
|---|---|
| Commit to tag | `68548d16fef1848a358cdd0ebde4a2d4e623b261` |
| `dist/index.js` SHA-256 | `3390f3e0cc62cd0d2a12dfb468fcef82d8d1e89ebd8e1452f83c4e5a8b042035` |
| `action.yml` SHA-256 | `aad9095b92612b2a95fd4782cbf1c3a2ab27b71c1282c325e40c4b3accb79049` |
| Compared with | v3.1.1, `4b16ca36ffa01f3b44351ceb81325d21f48602d5` |
| Harness | testbed `19a9bfc`; `373ad8f` for the two cases on the final commit |
| Upstream CI | [build](https://github.com/softprops/action-gh-release/actions/runs/51724345023), [contracts on Ubuntu and Windows](https://github.com/softprops/action-gh-release/actions/runs/51724345079) |
| Current `v3` | tag object `7328c0b6ca940af2e15c575577c40f7ed73f0d9c` (v3.1.1), unchanged |

The matrix ran on `9c7f5c5` (softprops/action-gh-release#947). A changelog correction (#948) followed. Both digests stayed the same, so the driver reused 33 cases and ran `e2e` and `qualify-lookup` on `68548d1`.

## Evidence

| Check | Result |
|---|---|
| Consumer matrix and tag-policy suite | 35 of 35 pass: [ledger](qualification-evidence.jsonl) with every run URL |
| Smoke on the final commit | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/51724697155) |
| Live `names`, `globs`, `publish`, `targets` | [12 of 12 pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/51727351982) on hosted Linux, Windows and macOS, on the final commit |
| Contract drivers, clean checkout of the final commit | pass, 178 of 178 scenarios. v3.1.1 fails 4 of the 172 that apply to it |
| Unit tests, reproducible bundle | 800 pass; rebuild identical |
| Overlapping runs on live GitHub, four at a time | with a tag 16 of 16, without a tag 16 of 16, publishing 31 of 32 |
| Real Gitea 1.26.4, 20 replacements in one run | 20 of 20 correct, verified by asset ID (on #936) |

**Reviews.** Two independent reviews of the combined diff from v3.1.1:

- *Compatibility:* two new checks would have broken shared workflows without notice. #945 turned them into warnings.
- *Lifecycle:* **BLOCK.** An update could turn a release back into a draft if someone published it at the same time. Confirmed on live GitHub, and v3.1.1 is affected as well. #946 fixed it, and the same reviewer then measured 0 cases in 40 rounds, compared with 21 before, and answered SHIP.

## Results that needed an explanation

- **[qualify-lookup](https://github.com/ruitest2/action-gh-release-test/actions/runs/51723626283) failed.** The simulated lane required every update to resend `draft: true`, which is the defect that #946 removes. #119 corrected it and added the lane to the local contract drivers. It then [passed](https://github.com/ruitest2/action-gh-release-test/actions/runs/51724785804).
- **Resource comparison.** Rule set before the first run: repeat once after a miss, and count only a workload that misses twice.
  - [Run 1](https://github.com/ruitest2/action-gh-release-test/actions/runs/51723325831): `small`, `rate_limit` and `limited_fds` missed the wall-time limit by 9 to 18 ms ([summary](action-gh-release-3.2.0-resources-1.json)).
  - [Run 2](https://github.com/ruitest2/action-gh-release-test/actions/runs/51724168059): only `bulk_500` missed, with a candidate median of 641 ms against 645 ms ([summary](action-gh-release-3.2.0-resources-2.json)).
  - No workload missed twice, so there is no regression by that rule. An [earlier run](https://github.com/ruitest2/action-gh-release-test/actions/runs/51716143516) of #942 passed all 17. Requests and memory passed every time. The limit follows the noise of five rounds and can be below 1%, so single misses are expected.
- **One local `resources` failure** on the Mac used for development. Its message was not kept. Eight repeats passed. Under extreme load (120 busy threads) the `stall` workload fails on v3.2.0 and v3.1.1 alike, because it cannot start 96 requests in time. That is the likely cause, not a proven one. CI on the same commit passed.
- **The first [live run](https://github.com/ruitest2/action-gh-release-test/actions/runs/51723322653)** passed on Linux and Windows. GitHub never assigned a macOS runner. The run on the final commit passed on all three.
- **One publisher of 32** still failed with "Published releases must have a valid tag", because the other run needed more than about a second. The release was complete. The changelog says so (#948).

## Performance

Live on GitHub, creating a draft with one small file, in seconds:

| | Linux | Windows | macOS |
|---|---|---|---|
| v3.1.1 | 6.5 | 6.4 | 7.5 |
| v3.2.0 | 3.3 | 3.4 | 4.1 |

One hosted run each, with other runs between 3.0 and 4.0 seconds, so read this as "about three seconds less", which is the removed two-second wait plus two fewer listings. Upload workloads did not change.

## Known limits

- Unsupported boolean, `make_latest` and `repository` values, and an unreadable `body_path` without a fallback, now fail. v3.1.1 warns about the first two, but it was released only hours before this candidate, so most users have not seen a warning yet.
- `fail_on_published_release` is a check, not a lock. If someone publishes the draft during an update, the step fails, but that update has already been applied.
- One publisher per release is still required (#875). Replacement keeps the limit of eight unresolved replacements.
- With `overwrite_files: false`, an asset whose label was edited by hand can still hide a different file with the same stored name.
- Not tested: GitHub Enterprise Server, and immutable releases on live GitHub.

**Cleanup.** No release, tag or ruleset from these runs remains.

## Cost

| | v3.1.0 | v3.1.1 | v3.2.0 |
|---|---|---|---|
| Full matrix sweeps | 12, over 6 bundles | 1 | 2, over 2 bundles |
| Cases run again for a commit with the same bundle | all | 4 of 33 | 2 of 35 |
| Hour-spaced live campaigns | 56 runs | 0 | 0 |

## After approval

1. Tag `68548d1` as `v3.2.0` and wait for tag CI.
2. `npm run updatetag -- v3.2.0 68548d16fef1848a358cdd0ebde4a2d4e623b261 7328c0b6ca940af2e15c575577c40f7ed73f0d9c`, then publish the release and run the checks on both tags.
3. Set `scripts/released.json` to v3.2.0, and move the testbed pin in the upstream `contracts.yml`, which adds the lookup lane to every PR.
4. Close #74, #269, #338, #346, #766 and #866 as released. Keep #155 open: v3.2.0 only warns.

# v3.1.1 qualification

## Decision — December 25, 2026

**GO, waiting for maintainer approval.** Nothing is published or tagged. One conditional case is open: the tag-policy suite needs permission to create temporary rulesets (see [Not run](#not-run)).

| Item | Value |
|---|---|
| Commit to tag | `4b16ca36ffa01f3b44351ceb81325d21f48602d5` |
| `dist/index.js` SHA-256 | `2e3cc39bec85a3225c3e8aa0f689b01a2b50fe578c555ba76de99527308fe3cd` |
| `action.yml` SHA-256 | `6d2e0eef4b4f72bb9d2ce1a328d35fcf3488f98ed82ecc63cdb0b2e69f9f1ebf` |
| Compared with | v3.1.0, `b8fc24e13ab96efed5a0dd7ec0e96411a26065e3`, bundle `7d835dc7…` |
| Harness | testbed `091c54c8b9574e0148c08d5c0f07088564faa449` |
| Upstream CI | [build](https://github.com/softprops/action-gh-release/actions/runs/51702959337), [contracts on Ubuntu and Windows](https://github.com/softprops/action-gh-release/actions/runs/51702959254) |
| Current `v3` | tag object `aa9b70174f03a7f4ac043d379809f662e5231d03`, unchanged |

The matrix ran on `e6f730f` (#931). A README correction (#934) followed, so the commit changed but both digests did not. The driver reused 29 cases and ran the other four on `4b16ca3`.

## Regressions: v3.1.0 against v3.1.1

Same 167 local scenarios, run against each committed bundle:

| Group | Fail on v3.1.0 | Fail on v3.1.1 | Fix |
|---|---|---|---|
| All | 104 | 0 | |
| Reruns with names GitHub changes, and existing release states | 33 | 0 | #923, #932, #933 |
| Unclear or rejected publication | 22 | 0 | #925, #932 |
| Label updates | 3 | 0 | #926 |
| Boolean inputs | 45 | 0 | #928, #932 |
| Zero-padded range step (`{1..10..02}`) | 1 | 0 | #922, a deliberate change that follows Bash |

Live on GitHub, v3.1.0 fails the `names` and `publish` lanes; v3.1.1 passes them.

An independent review held the first candidate (`283004d` plus the version bump). With `overwrite_files: false` it skipped a file because a *different* file held its stored name, and published without it. #932 and #933 fixed that and three smaller findings. Seven new scenarios failed on that candidate first.

## Evidence

| Check | Result |
|---|---|
| Consumer matrix | 33 of 33 pass: [ledger](qualification-evidence.jsonl) with every run URL |
| Smoke on the final commit | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/51704971129) |
| Live `names`, `globs`, `publish` on Linux, Windows and macOS | [9 of 9 pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/51705772629), and 3 of 3 again on a local Mac |
| All seven contract drivers, clean checkout of the final commit | pass, 167 of 167 scenarios |
| Unit tests | 563 pass |
| [Resource comparison](https://github.com/ruitest2/action-gh-release-test/actions/runs/51702274421) with v3.1.0 | pass on the first run, 17 of 17 workloads, unchanged limits ([summary](action-gh-release-3.1.1-resources.json)) |
| Independent review of the runtime diff | BLOCK, fixed, then SHIP |

The stop rule for the comparison was set before the run: repeat once on a miss, and count only a miss on the same workload twice. No repeat was needed.

**One failed run, kept in the ledger.** [qualify-assets](https://github.com/ruitest2/action-gh-release-test/actions/runs/51702760161): Linux and Windows passed, but GitHub never assigned a macOS runner ("The job was not acquired by Runner of type hosted"). No action code ran in that job. The [next run](https://github.com/ruitest2/action-gh-release-test/actions/runs/51705061274) passed on all three systems.

**Cleanup.** No release or tag from these runs remains. Older fixtures from November are unrelated and were left alone.

## Known limits

- An unrecognized boolean such as `yes` still means `false`, now with a warning. v3.2.0 will reject it. `overwrite_files: 'no'` never enables replacement.
- `overwrite_files: 'TRUE'` now replaces assets. Before, it silently skipped them.
- A draft without a tag is still reused even if its name differs, now with a warning. This is confirmed live and is at least as old as v2.6.2.
- `repository` set to a former repository name: creating a release works, but replacing or labeling an asset fails. Confirmed live; v3.0.6 worked, v3.1.0 has the same failure. Nothing is deleted.
- With `overwrite_files: false`, an asset whose label was edited by hand can still hide a different file with the same stored name. The action has no evidence to tell them apart.
- Replacement keeps the limit of eight unresolved replacements and the cost accepted for v3.1.0.

## Not run

- **Tag-policy suite** (`--suite policy`). The release changes publication handling, so TESTS.md asks for it. It creates temporary rulesets and needs explicit permission. Until then, a tag blocked by a rule is covered only locally, by unit tests and a contract scenario.
- GitHub Enterprise Server, and immutable releases on live GitHub.

## Cost compared with v3.1.0

| | v3.1.0 cycle | v3.1.1 cycle |
|---|---|---|
| Testbed workflow runs | 800 in 7 days | 55 in 1 day, including the new tooling's own checks |
| Full matrix sweeps | 12, over 6 different bundles | 1, plus 4 cases on the final commit |
| Matrix time | not comparable | 18 min (15 of them waiting for the macOS runner) + 8 min |
| Live bulk campaigns | 56 runs of the 105-file job | 0; the 105-file case ran once in the matrix |
| Second upload of awkward filenames | not covered | 18 names locally, 10 live on three systems |
| Unclear publish responses | not covered | 24 scenarios |
| Wrong boolean values | not covered | 74 scenarios |
| Checks on Dependabot and fork PRs | unit tests only | all contract drivers |

## After approval

1. Tag `4b16ca3` as `v3.1.1`, publish, and run `e2e` on the tag.
2. `npm run updatetag -- v3.1.1 4b16ca36ffa01f3b44351ceb81325d21f48602d5 aa9b70174f03a7f4ac043d379809f662e5231d03`, then run `e2e` on `v3`.
3. Set `scripts/released.json` to v3.1.1.

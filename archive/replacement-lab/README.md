# Replacement studies, December 2026

One-off research from the v3.1.0 cycle on replacing release assets faster or without a gap. Every study ended in NO-GO: the action still deletes and uploads directly, with at most eight unresolved replacements. Nothing here runs in a release or in Actions, and none of it may be used with real credentials.

| Files | What they were | Conclusions |
| --- | --- | --- |
| `frontier.mjs`, `frontier-trace.cjs`, `frontier-fds.cjs`, `frontier_score.py` | Offline comparison of replacement widths and stop policies | [Replacement safety policy](../../docs/action-gh-release-3.1.0-journal.md#replacement-safety-policy--december-14-2026) |
| `run.mjs`, `build.mjs`, `strategies.mjs`, `prefetch.patch`, `score.py` | Offline prototypes that stage, back up or swap assets, with fault and recovery suites | [Bulk replacement feasibility](../../docs/action-gh-release-3.1.0-journal.md#bulk-replacement-feasibility--december-14-2026) |
| `replacement-providers.yml`, `replacement-providers.cjs`, `replacement-gitea.sh` | Probe of rename and delete behavior on GitHub and Gitea | [Provider observations](../../docs/action-gh-release-3.1.0-journal.md#provider-observations) |

The files are unchanged, so their relative imports and paths no longer resolve. To run them, check out testbed commit [`ff96b2f`](https://github.com/ruitest2/action-gh-release-test/tree/ff96b2f/scripts/replacement-lab); its `TESTS.md` has the full procedure and pins. The recurring parts stayed in `scripts/`: `replacement-provider.mjs` and `compare-replacements.mjs`.

The recorded frontier timings can still be replayed from the repository root. A match reproduces the **failed** comparisons:

```bash
set -o pipefail
python3 -B archive/replacement-lab/frontier_score.py docs/action-gh-release-3.1.0-policy-observations.csv |
  diff -u docs/action-gh-release-3.1.0-frontier.csv -
```

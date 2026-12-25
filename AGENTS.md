# Working in the release testbed

- Use [TESTS.md](TESTS.md) for the release gate. `scripts/qualify.py SHA --plan` shows the selected cases and reusable evidence. Reuse depends on digests; never extend it by hand.
- Test each hazard together with the ordinary workflow it must not break, including a second run. Prefer the local drivers. Use GitHub only for behavior that depends on GitHub.
- Require [paired performance evidence](TESTS.md#performance-gate) per workload. Keep all samples and cleanup receipts. Never offset regressions with wins elsewhere or compare partial transfers as speedups.
- For replacement studies distinguish irreversible exposure, absent canonical names and visible temporary objects. Verify by ID and by the previously used public URL. Never use a loopback prototype or a lab patch in a credentialed workflow.
- Test the checked-in `action.yml` and `dist/index.js` from that exact commit. Do not rebuild, substitute a local checkout, or use a floating tag for pre-release qualification.
- For new workflows, assert action checkout HEAD and bundle identity. Give each run and attempt its own fixtures; verify names, IDs, payloads, and final absence. Leave historical fixtures and unrelated runs alone.
- Keep write-capable runs on trusted inputs. Never run contributor code with elevated permissions, bypass approval, or change repository-wide settings to make a test pass.
- Use `candidate.yml` only after maintainer review of the exact upstream head, master base and rebuilt bundle digest. Requalify changed heads or bases. Keep `qualify.py` restricted to master history.
- An expected failure needs an exact diagnostic and an assertion about side effects. A failed workflow, a skipped action step, or a comparison against a different commit is not a passing gate.
- Keep reusable commands and scenario ownership in [TESTS.md](TESTS.md); put dated findings and public run links in the corresponding [version journal](docs/). Use full upstream links for upstream issues and PRs.

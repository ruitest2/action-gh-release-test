# action-gh-release-test

This is the external release gate for [softprops/action-gh-release](https://github.com/softprops/action-gh-release). It runs the **committed bundle**, not a rebuild, against real release APIs on hosted runners.

See [reviewed candidate admission](TESTS.md#reviewed-candidates-not-a-release-gate) for pre-merge testing and [local transport and resource checks](TESTS.md#local-transport-recovery-and-resource-checks) for repeatable failure injection without GitHub credentials.

For a release, start with the [commands and scenario matrix](TESTS.md). Run the matrix once on the final bundle; recorded evidence for an identical bundle and harness is reused. Save the decision, run URLs and cleanup results in the version's [journal](docs/). After publication, smoke-test both the version tag and the supported major tag.

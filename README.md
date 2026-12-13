# action-gh-release-test

This is the external release gate for [softprops/action-gh-release](https://github.com/softprops/action-gh-release). It runs the **committed bundle**, not a rebuild, against real release APIs on hosted runners.

See [reviewed candidate admission](TESTS.md#reviewed-candidates-not-a-release-gate) for pre-merge testing and [local transport and resource checks](TESTS.md#local-transport-recovery-and-resource-checks) for repeatable failure injection without GitHub credentials.

For a release, start with the [commands and scenario matrix](TESTS.md). Run the previous stable commit first, then the exact final candidate. Save the run URLs, harness revisions, assertions, and cleanup results in the version's [regression journal](docs/). After publication, smoke-test both the version tag and the supported major tag.

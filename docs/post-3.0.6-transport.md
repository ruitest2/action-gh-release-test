# Post-v3.0.6 transport and resource experiments

Upstream [v3.0.6](https://github.com/softprops/action-gh-release/commit/76df9a0d4636bcedaa4271df5a97749b18adabf5) and the maintenance-only master use the same bundle. These are local experiments on trusted builds, **not** hosted qualification or release claims. See [local driver instructions](../TESTS.md#local-transport-recovery-and-resource-checks).

## Scheduling

Node 24.18.0, Darwin arm64, 20 ms loopback delay, medians of three measurements per build. Durations measure the upload window, not action startup. Small = 96 × 16 KiB, large = 20 × 4 MiB. Open counts exclude sockets. Failure cases inject 429 or 422 on the third receipt, holding later responses open. The bounded builds all preserved ordered execution, drained pending uploads and did not publish or emit success outputs on failure.

| Workers | Small ms | Small requests / peak files | Large ms | Large MiB/s | Large peak RSS KiB | Large peak files | Failure uploads / still active at diagnostic |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| v3.0.6 unbounded | 31.67 | 101 / 96 | 131.49 | 608.40 | 211056 | 20 | 32 / 29 |
| 4 | 598.11 | 101 / 4 | 330.77 | 241.86 | 174352 | 4 | 6 / 0 |
| 8 | 283.64 | 101 / 8 | 193.11 | 414.27 | 175776 | 8 | 10 / 0 |
| 16 | 146.87 | 101 / 16 | 151.88 | 526.72 | 211936 | 16 | 18 / 0 |

[Upstream scheduler proposal](https://github.com/softprops/action-gh-release/pull/889) selects eight, not because it is fastest but because it keeps the memory reduction of four at higher throughput. Small-file throughput falls substantially versus unbounded fan-out. Absolute performance on a hosted runner will differ. No benchmark here establishes cross-workflow safety. The exact PR build was rechecked after the base refresh; its bundle matched the eight-worker measurement.

| Local variant | Action commit | Bundle SHA-256 |
| --- | --- | --- |
| baseline | `76df9a0d4636bcedaa4271df5a97749b18adabf5` | `e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba` |
| 4 | `5137d7be839e1fb61fb32310ce3b24d20b9f5011` | `8833f02dc99988cfb4a83f2dc5c5285e52a851461892227ecd8675f6b92c6ecd` |
| 8 | `e9a0ae51ba7cf5f76708e00ba383b221ebc59a50` | `dfb1f39ae4e3f40101693f9858fdc39f5df5366ec7154cb1d58ac680ea889a14` |
| 16 | `1b0c3e6d15be2f2fa00187ffebd8845af6138a9e` | `df4f1ae41a060079e4cde5bf0b5d77c39eaf2f86bb417916baa1437a53cef8ee` |

## Transport findings

The stable bundle made one lookup request on both a quota 403 and 429, despite retry callbacks in source. It immediately repeated a failed inventory GET. An experimental read-only retry policy respected one-second Retry-After guidance, retried a persistent 503 at roughly 250 and 750 ms from the first GET, and left 401/ordinary 403 at one request. A lost create response was followed by lookup, not a second create. Three partial failures retained the draft, preserved unrelated bytes and recovered on explicit rerun. Failure after deletion can still leave an asset absent.

The separate ambiguity observation **failed** on v3.0.6 and the experimental integration: POST 404, two successful asset lists, zero action exit status, different downloaded bytes of equal length. A name or label match does not prove ownership. Do not retry deletion against an independent writer.

A disposable GitHub draft accepted both ASCII and Unicode bodies of 125,000 code points and rejected 125,001 with 422. The stable bundle submitted only 124,999 ASCII characters; the experimental corrected build submitted 125,000. Draft removal and absence of both possible tag refs were verified. This does not establish limits on GHES or Gitea.

# v3.0.6 consumer qualification

[Release PR](https://github.com/softprops/action-gh-release/pull/884) · [Master CI](https://github.com/softprops/action-gh-release/actions/runs/49053667018) · [Testbed](https://github.com/ruitest2/action-gh-release-test/commit/6489c20985018a4bb5ba1ad329bbdbeb23607404)

All 33 core cases passed on each committed bundle (attempt 1). The upstream build was reproducible and all 217 tests passed. The two optional tag-policy controls were explicitly excluded for this dependency-only patch. Concurrent replacement observations were not run; serialize publishers targeting the same tag.

| Revision | Committed bundle SHA-256 |
| --- | --- |
| v3.0.5 `88b783939ccdbabad21b9a37510aed7fad5f2e60` | `522e1bcf709b6da20984dd112ceed1e8c5feaa1b18036662883f383ce8e43fce` |
| v3.0.6 `76df9a0d4636bcedaa4271df5a97749b18adabf5` | `e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba` |

The driver verified removal of nine retained fixtures per revision, including the Windows draft. Neither create nor finalize races left extra drafts on either revision. Asset checks compared IDs and downloaded bytes on Linux, Windows and macOS. Metadata cleanup and GitHub/Gitea lookup checks passed.

| Case | v3.0.5 | v3.0.6 |
| --- | --- | --- |
| e2e | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053600478) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054069402) |
| qualify-assets | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053804865) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054276687) |
| qualify-lookup | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053807954) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054278955) |
| qualify-metadata | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053817340) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054289036) |
| repro-append-body | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053602986) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054072268) |
| repro-assets-output | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053605959) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054075147) |
| repro-assets-output-windows | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053608244) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054078233) |
| repro-body-too-long | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053610904) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054080692) |
| repro-brace-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053613433) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054083490) |
| repro-dm-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053618817) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054086277) |
| repro-dotfile | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053621381) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054089152) |
| repro-draft-false | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053623781) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054091989) |
| repro-empty-token | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053625995) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054094593) |
| repro-existing-draft keep | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053659817) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054129984) |
| repro-existing-draft publish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053661886) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054132811) |
| repro-existing-release-ref-tag | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053628421) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054097394) |
| repro-finalize-race | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053630617) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054099885) |
| repro-gitea-overwrite 1.24.7 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053668141) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054140744) |
| repro-gitea-overwrite 1.26.4 | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053670199) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054143206) |
| repro-home-tilde home-tilde | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053664190) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054135669) |
| repro-home-tilde working-directory | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053666293) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054138147) |
| repro-make-latest | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053486847) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053946701) |
| repro-many-files | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053633497) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054102398) |
| repro-omit-name | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053567255) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054030013) |
| repro-paren-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053637324) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054105118) |
| repro-preserve-order | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053640591) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054107879) |
| repro-previous-tag-release-notes | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053643141) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054110970) |
| repro-race | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053646076) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054113711) |
| repro-release-discussion | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053648549) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054116514) |
| repro-target-commitish | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053651100) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054119399) |
| repro-unicode-asset | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053653193) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054122138) |
| repro-windows | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053655408) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054124964) |
| repro-windows-glob | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49053657626) | [pass](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054127525) |

## Publication

[Release](https://github.com/softprops/action-gh-release/releases/tag/v3.0.6) published as latest. Annotated tags [v3.0.6](https://github.com/softprops/action-gh-release/actions/runs/49054466704) and [v3](https://github.com/softprops/action-gh-release/actions/runs/49054517225) passed CI and peeled to the qualified candidate. v2 was unchanged.

Post-publication [v3.0.6](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054561238) and [v3](https://github.com/ruitest2/action-gh-release-test/actions/runs/49054563777) smokes checked out that same commit, uploaded both sample assets and cleaned up the disposable releases and tags.

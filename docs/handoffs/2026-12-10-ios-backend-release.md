# iPhone backend release handoff

The iPhone work starts at `5673e2600c182cdc0e19fa3491ede3768d1376c7`. The shared PDF fix also applies to the combined web Development line, starting at `6b91a7b87fdab187db8ce43cd7655bba0cd81f04`.

| Work | Verified behavior |
| --- | --- |
| Owner push preview | The guarded mobile endpoint uses the same notification visibility checks and pending-request queue as the Owner app. Its response contains a short name and request fields needed for the banner. Preview reads leave the notification unread. Stale or inaccessible requests get no preview. |
| Decision links and receipts | Native request links carry the exact row ID. The client refreshes the Employee request before opening it. Terminal time-off and exchange decisions and informational schedule notifications use the canonical Employee read receipt for the visible source version. Required actions keep their separate confirmation. |
| Original pay statements | Classic and supported compressed-object PDFs survive upload and download byte for byte. Structural decompression is capped and active content and encryption are refused. Compatibility with an employer's actual provider format requires an approved representative sample. |
| Owner time off | The approved immediate decision remains in force. An owned SQL test verifies one approved row with the Owner and own-change marker after retry. A Manager's request still goes to an Owner even when the Manager changes roles. |
| Manuals | The six guides on each topic branch are regenerated from that branch's web application source and verified with the repository qualifier. |
| Account links and Release | Existing hosted signup routes still depend on the signup admission configuration. Source now contains the per-host Apple association and the native destinations for signup verification, employee activation and password reset. A Release build fails without an explicit HTTPS backend and succeeds with the fictional QA origin. |

## Hosted acceptance

The signup QA host and both fictional company hosts served only the legacy Development activation entry when checked on December 10. Signup returned `closed`. Keep the approved admission and mail-sink restrictions while rehearsing signup. The association needs `NEVORA_IOS_ACCOUNT_LINK_APP_ID` set to the application identifier of the signed build, `NEVORA_SIGNUP_ORIGIN` set on the signup host, and the existing Development application's invitation association. Check Apple's CDN and all three Mail taps on the same signed iPhone build.

The standalone iPhone Development Render service is manually pinned to `6e338c57bf17c147af6e485080bc10b4931cde6e` in the build command. A new deployment must explicitly change that pin and confirm the checkout in the build log, with the previous deployment available for rollback. It is a single-company service. Signup acceptance uses the separate multi-company QA service.

Production activation, the production URL and TestFlight remain release decisions for Jose.

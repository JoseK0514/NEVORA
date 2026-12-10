# NEVORA Development integration · December 9, 2026

The combined iPhone backend runs on the dedicated fictional Development service. Render explicitly fetched and built `f874ed9b9738a9ea07c2ddaa852723d06f840762`. The build merges the gap-picks backend with the Owner screens at `1f8ebfbe5`. Hosted health and the Mail association returned HTTP 200. The Owner Today and timecard summary routes returned HTTP 401 without a session. [Render deploy](https://dashboard.render.com/web/srv-dcbh3tjm8hqs73brf1s0/deploys/dep-dccu9tqvcj2c739smj10)

Owner Home receives minutes since shift start for a person who still has to clock in, reads the waiting claim count from Today, and reads one summary for ready timecards. The company-local date remains on the schedule week. The existing weekly timecard read is the fallback for earlier backends. The targeted Owner contracts passed 21 tests.

Build 5 stalled on the launch logo on the physical iPhone. The regression tests reproduced a launch that never left the logo after a failed session read and a known QA session being sent to a different server. Build 6 includes the app-only fix at `9cfbdb85fe16d49cfebf545dd9240f8d51adda8e`. The app now offers recovery when session verification fails and keeps an origin-bound saved session with its issuing server. All 344 Swift kit tests passed. Signed Build 6 loaded Owner Home on the physical iPhone from the signup QA service using the saved session. The authenticated Owner Today check on the combined Render Development service remains open.

## Web and security

The web patch is committed locally at `6c18dcf6f86888c3974631338575f1626f0fa4a1` in the attached Development checkout. It exposes Today on both first-release Home layouts and advances the public offline cache from v6 to v7. TypeScript and all 177 targeted tests passed. The signed-in fictional web fixture read two clock-ins and showed Today at 390 and 1440 pixels. Chrome verified that the previous worker kept the active tab and the updated worker served the illustrated fallback offline. Shared web publication remains gated by the existing Development source-inventory check.

Draft security pull request #79 updates Next.js and its ESLint config to 16.4.6. The lockfile corrected an npm resolver crash in CI. GitHub validation and the Vercel preview checks passed. [Security PR](https://github.com/JoseK0514/NEVORA/pull/79)

## Signup and Apple Sandbox

The native signup integration suite passed both cases on owned PostgreSQL, including Owner activation and isolation between companies. The Swift signup and session checks passed on Build 6 source. The physical Build 4 QA run completed registration and password setup in the browser, then signed in and reached Owner Home in NEVORA. A fresh registration fully inside the app on the hosted QA backend remains open. [Signup QA record](2026-12-09-ios-signup-qa-acceptance.md)

The Apple QA commerce configuration selects Sandbox for the App Store bundle. The six Apple verification tests and the 273-test commerce suite passed on owned fixtures. The hosted QA notification route rejected a request without a signature with HTTP 400. A genuine Apple Sandbox purchase and an Apple-delivered subscription notification remain open. [Billing setup](2026-12-06-plan-limits-30-50.md#configuration-for-development)

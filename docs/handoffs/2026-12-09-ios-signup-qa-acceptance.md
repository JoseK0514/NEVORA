# Signed iPhone signup QA · December 9, 2026

The physical iPhone completed signup across NEVORA and the browser. NEVORA requested the verification email. The browser handled email verification, company registration, and Owner password setup. Jose then signed in to NEVORA as `IOSQAOWNER`. The control database recorded one active workspace at `company-a.portal-ios-qa.nevora.team`, and the commerce catalog recorded one 30-day trial. [Verification email delivery](https://resend.com/emails/01a25bed-02f8-7b02-a976-10858a679080)

## Physical iPhone request evidence

| Time (AST) | Client | Request | Status |
| --- | --- | --- | --- |
| 13:49:48 | NEVORA | `POST /api/mobile/v1/signup/registration` | 202 |
| 13:50:02 | Browser | `POST /api/onboarding/verification` | 200 |
| 13:53:50 | Browser | `POST /api/onboarding/workspaces` | 202 |
| 14:03:01 | Browser | `POST /api/onboarding/owner-activation` | 200 |
| 14:03:59 | NEVORA | `POST /api/mobile/v1/auth/sign-in` | 200 |
| 14:04:00 | NEVORA | `GET /api/mobile/v1/owner/me` | 200 |

The December 9 signup test leaves native-only physical iPhone acceptance open. Build 4 supports pasting the signup verification link into NEVORA. Tapping the link from Mail opens the browser at `/onboarding/verify`. The published association covers the separate employee invitation path `/activate`.

## Exact source and checks

- Signed NEVORA 1.0.0 build 4 used the Development app identity and the four explicit associated domains in `c2874ed88`. [Native source](https://github.com/JoseK0514/NEVORA/commit/c2874ed88b272c9ecf91c1e91e7b4fa21dae10d8)
- The approved-recipient signup deployment used backend `2a55aa1e3`. The Neon worker used source `3ef86b73` in deployment 6. Its initial retry recovered and the job completed. A registration request using an unapproved test address was refused. [Signup QA deployment](https://vercel.com/josekarlo-5933s-projects/nevora-ios-signup-qa-20261207/6SufAdUYY4KTAYXnwvgZWuok4xkf)
- `FirstFlowUITests` ran against isolated local PostgreSQL on a signed iOS 27 simulator. Ten cases passed in the first full run and the remaining three passed in a fresh focused run after fixing test selectors and timing. Zero cases were skipped. Both local native signup integration cases passed, including two-company isolation. [Native QA fixes](https://github.com/JoseK0514/NEVORA/commit/8a47c9f9345c9836166f5167e189fa3329677a22)
- The physical Apple Mail invitation test ran separately against iPhone Development. [Invitation handoff](./2026-12-08-codex-request-invitation-universal-link.md)

## Closeout

Signup QA was returned to its closed deployment after the physical sign-in. The staged provisioning schedule was disabled and the temporary provider key was revoked. The association files and QA workspace were retained.

The Free-plan signup QA project’s active-time cap was raised from 10,800 to 14,400 seconds. The fictional native Development project’s active-time cap was raised from 14,400 to 18,000 seconds and its compute-time cap from 3,600 to 4,800 seconds. Both projects had exhausted their prior caps. The new caps keep the verified QA workspaces within bounded Free-plan capacity.

## Build 6 QA session recovery

Later on December 9 the signup QA database exhausted its 14,400-second active-time cap. The workplace lookup returned HTTP 503 and the existing Owner session could not load its profile. Raising the Free-plan cap to 16,200 seconds restored lookup. New signup remained closed.

At 19:59:48 AST, signed Build 6 reopened the existing QA workspace on the physical iPhone. Its saved Owner session received HTTP 200 from `/api/mobile/v1/owner/me`, followed by HTTP 200 from `/api/mobile/v1/owner/today` and the Owner schedule. This confirms the saved session recovered and Owner Home loaded. The earlier Build 4 run supplies the fresh password sign-in evidence. Build 6 also made a device notification status request that returned HTTP 503. Push remains unverified.

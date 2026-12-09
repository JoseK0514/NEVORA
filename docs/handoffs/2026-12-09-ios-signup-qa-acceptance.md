# Signed iPhone signup QA · December 9, 2026

Jose verified his test email in NEVORA on the physical iPhone, submitted the fictional company, set the Owner password, and confirmed signing in as `IOSQAOWNER`. The control database recorded one activated provisioning operation and one active workspace at `company-a.portal-ios-qa.nevora.team`. The commerce catalog recorded one 30-day trial. [Verification email delivery](https://resend.com/emails/01a25bed-02f8-7b02-a976-10858a679080)

## Exact source and checks

- Signed NEVORA 1.0.0 build 4 used the Development app identity and the four explicit associated domains in `c2874ed88`. [Native source](https://github.com/JoseK0514/NEVORA/commit/c2874ed88b272c9ecf91c1e91e7b4fa21dae10d8)
- The approved-recipient signup deployment used backend `2a55aa1e3`. The Neon worker used source `3ef86b73` in deployment 6. Its initial retry recovered and the job completed. A registration request using an unapproved test address was refused. [Signup QA deployment](https://vercel.com/josekarlo-5933s-projects/nevora-ios-signup-qa-20261207/6SufAdUYY4KTAYXnwvgZWuok4xkf)
- `FirstFlowUITests` ran against isolated local PostgreSQL on a signed iOS 27 simulator. Ten cases passed in the first full run and the remaining three passed in a fresh focused run after fixing test selectors and timing. Zero cases were skipped. Both local native signup integration cases passed, including two-company isolation. [Native QA fixes](https://github.com/JoseK0514/NEVORA/commit/8a47c9f9345c9836166f5167e189fa3329677a22)
- The physical Apple Mail invitation test ran separately against iPhone Development. [Invitation handoff](./2026-12-08-codex-request-invitation-universal-link.md)

## Closeout

Signup QA was returned to its closed deployment after the physical sign-in. The staged provisioning schedule was disabled and the temporary provider key was revoked. The association files and QA workspace were retained.

The Free-plan signup QA project’s active-time cap was raised from 10,800 to 14,400 seconds. The fictional native Development project’s active-time cap was raised from 14,400 to 18,000 seconds and its compute-time cap from 3,600 to 4,800 seconds. Both projects had exhausted their prior caps. The new caps keep the verified QA workspaces within bounded Free-plan capacity.

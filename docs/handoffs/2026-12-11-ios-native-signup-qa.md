# iPhone Owner signup QA · December 11, 2026

## Backend and hosting

The Vercel `ios-qa` environment serves backend commit `96e5f24b8f50bee7bcaa402a5eb3c0fa9ef91993` on `signup-ios-qa.nevora.team`. The closed-signup deployment became ready at 07:15 AST and serves the signup and two company QA aliases. It is the rollback target for future approved-recipient windows. [Source](https://github.com/JoseK0514/NEVORA/commit/96e5f24b8f50bee7bcaa402a5eb3c0fa9ef91993) · [Vercel deployment](https://vercel.com/josekarlo-5933s-projects/nevora-ios-signup-qa-20261207/G5X8CDFz7WaRpzsEjSRvQGnD3puC)

The signup origin and Apple’s CDN returned HTTP 200 with `application/json` and the same association. The company QA aliases retained Development activation and Release activation and reset. [Signup association](https://signup-ios-qa.nevora.team/.well-known/apple-app-site-association) · [Apple CDN](https://app-site-association.cdn-apple.com/a/v1/signup-ios-qa.nevora.team)

```json
{
  "applinks": {
    "details": [
      {
        "appIDs": ["N3J53VF587.com.velani.nevora.employee.development"],
        "components": [{ "/": "/activate" }, { "/": "/onboarding/verify" }]
      },
      {
        "appIDs": ["N3J53VF587.com.velani.nevora"],
        "components": [{ "/": "/onboarding/verify" }]
      }
    ]
  }
}
```

57 targeted backend and browser-client unit tests, lint, and 16 Swift account-link and signup tests passed. Two native signup API integration tests passed on isolated PostgreSQL, covering verification through Owner sign-in and isolation between two fictional companies. The Swift parser received the complete verification URL and extracted the fictional fragment proof. Hosted iPhone-sized WebKit sent that exact proof in the verification POST, cleared it from the address bar, and showed the Spanish business form using a mocked success response. On a clean iPhone simulator with NEVORA absent, Safari rendered the hosted Spanish invalid-link page for a deliberately malformed proof.

## QA opening and closeout

The isolated QA control project in **VELANI LLC (MAIN)** ran provisioner deployment 8 with a fresh temporary Neon key. The window used the existing approved inbox and Resend SMTP configuration. The sender domain was verified, click tracking was off, and email usage was within the existing quota. The temporary policy allowed one project total and one per day, with fixed 0.25 CU compute, five minutes to suspend, six-hour history, and explicit per-project resource quotas. The worker reported `idle`. Provisioning a project under the new policy and live Mail delivery remain unverified.

- **07:20 AST** — Vercel automatically assigned the QA aliases when the approved-recipient deployment finished. Native signup reported open at 07:20:29. The aliases were restored to the closed deployment at 07:20:38, with the worker schedule still off. [Window deployment](https://vercel.com/josekarlo-5933s-projects/nevora-ios-signup-qa-20261207/DzDanunom4kF87brZDP4SBRqdC5A)
- **07:21 AST** — The scheduled worker tick reported `idle` at 07:21:01. The aliases reopened at 07:21:05, native signup returned HTTP 200 with `state: open`, and an unapproved fictional address returned HTTP 503 `ONBOARDING_DISABLED`. The signup alias returned to the closed deployment at 07:21:13.
- **07:21:27 AST** — Native signup reported `closed`. The schedule was disabled with no next run, the temporary Neon key was revoked, and the worker was parked on deployment 9. The control database recorded zero registration requests and verification deliveries across both windows and zero provisioning operations under the new policy.

## Signed iPhone acceptance

`ios-nevora` still pointed to `5673e2600c182cdc0e19fa3491ede3768d1376c7` at the final branch check. The device initially reported signed Development build 11 and was unavailable at the final check. Once Claude publishes the verification router and the phone is reachable, install a signed build from that SHA. Reopen the same approved-recipient QA window and carry an actual Mail tap through verification, business setup, Owner password, and Owner Home before closing the window again. Promotion to main requires Jose’s separate approval.

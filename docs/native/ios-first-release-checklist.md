# NEVORA SwiftUI iPhone first-release checklist

Jose's checklist, December 5, 2026. First iPhone release for **Owners and Employees**. Claude owns the SwiftUI
implementation. **Managers are outside the current native scope.** Punches stay on the shared Clocker tablet.

## Source and current status

- SwiftUI source is under `native/ios-employee` on `claude/ios-employee-swiftui`. The local head checked on December 5,
  2026 was `4ff4b2193`, which adds Privacy Policy, Terms of Use, and Help & Support. Its sign-in and backend role
  checks currently admit Employees.
- Owner sign-in, the Owner home and tools, backend role authorization, and role-specific signed-build testing remain
  open. Confirm the initial Owner management actions before expanding the screen list.

## Employee screens and workflows

- [ ] Sign in, recover access, and sign out. Check incorrect credentials, expired sessions, and recovery errors.
- [ ] Home, next shift, weekly published schedule, shift details, and schedule changes.
- [ ] Time, recorded hours and breaks, reporting a missed or incorrect punch, and correction status.
- [ ] Time off submission, request details, Waiting and Decided, and the outcome after a decision.
- [ ] Confirm native parity for swaps, can't-work reports, eligible pickup, and basic Availability. Availability covers
  usual hours and a one-week change.
- [ ] In-app notifications for schedule changes and leave decisions. Native push is deferred.

## Owner screens and workflows

- [ ] Admit Owner accounts at native sign-in and in the backend. Route a signed-in Owner to an Owner home. Update the
  current Employee-only sign-in message.
- [ ] Define and build the first set of Owner actions and screen states. Check server-side role and workspace
  authorization for each action.
- [ ] Provide Owner Profile, Help & Support, Privacy Policy, Terms of Use, sign-out, and account deletion. Preserve the
  last-Owner safeguard. Verify Owner and Employee outcomes separately.

## Profile, support, and App Store checks

- [ ] On the signed iPhone build, verify that both roles can easily open **Privacy Policy**, **Terms of Use**, and
  **Help & Support**, and can find the separate **Delete my account** action. The local Employee More screen has all
  four. Help opens the public Support page and shows `support@thevelani.com`.
- [ ] Verify the publicly accessible Privacy Policy and Support URLs and set them in App Store Connect. Confirm that App
  Privacy answers match the features and data of the submitted iPhone build. NEVORA's Terms of Use stay in the app.
  Apple's standard license applies unless a custom EULA is submitted.
- [ ] Deploy the native API used by the signed build, including the account-deletion and status-check endpoints. Test
  password confirmation, receipt, session revocation, and sign-in refusal with fictional accounts. Verify fulfillment
  and completion notice. Claude documented a completed local simulator rehearsal with a fictional Employee and a
  simulated notice. The signed-build check is still open.
- [ ] Review core flows on a physical iPhone in English and Spanish. Check Dynamic Type, VoiceOver, long labels, tap
  targets, transitions, and loading, waiting, success, empty, and error states. Supply fictional App Review sign-ins
  for the roles shipped.

[Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) ·
[Apple account deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) ·
[App Store Connect license agreement](https://developer.apple.com/help/app-store-connect/manage-app-information/provide-a-custom-license-agreement/)

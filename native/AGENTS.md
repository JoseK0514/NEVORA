# Native clients

- iOS and Android have separate build projects and distribution inputs.
  Read their platform instructions and `native/contracts/` before changing
  the shell, navigation bridge or account flows.
- Session handoff, permission and notification behavior is shared with
  `src/lib/native-shell/` and the web API route adapters.
- Pin build settings and public association identities to the intended
  environment. Signing, provisioning and distribution have their own release
  approvals.
- Distinguish native unit and packaging checks from a device walkthrough.
  Desktop Chromium and iPhone-sized WebKit are web evidence.

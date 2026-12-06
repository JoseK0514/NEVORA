# Role interface components

- `owner-b/` and `employee-b/` contain Direction B surfaces. `corp/` and
  `quiet/` provide the underlying controls and sheets.
- `employee-mobile/` renders private, session-bound mobile reads and their
  loading, stale, denied and recovery states. Its server-rendered sibling
  can remain visible before the responsive client attaches.
- Shared colors, type and spacing come from the tokens referenced in
  `DESIGN.MD`. Reuse the existing primitive before adding a local variation.
- Keep product copy in the owning English and Puerto Rico Spanish copy module.
  Keep action labels tied to the actual destination and outcome.
- For sheet changes, test keyboard focus and dismissal with both an intercepted
  route and a directly loaded URL. Check phone, tablet, desktop and large text.
  Use the required Rams rules review for changed UI files.

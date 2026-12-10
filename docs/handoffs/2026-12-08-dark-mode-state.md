# Dark mode for the iPhone app: state at hand-over

December 8, 2026. Branch `claude/ios-dark-mode`, cut from `claude/ios-phase1` at `60f1b6036`, in the worktree
`.claude/worktrees/ios-dark-mode`. Nothing was pushed. Work stopped when Jose consolidated work into two sessions, so
this is unfinished. The main session takes over dark mode.

## Release sequence

1. Development, with fictional data only: build this branch, check every screen in both modes, and confirm light mode
   is pixel-unchanged.
2. A combined test after the merge into `claude/ios-phase1`, with the dial and `.transition(.inPlace)` work in place.
3. Jose approves, and only then does it go to `ios-nevora` or `main`.

There's no production, push or paid step in this work.

## Done

- **Spec.** `docs/design/dark-mode.md` lists each token's light, dark and Increase Contrast value with measured WCAG
  contrast. It also covers the band stops, the band pills, the tab bar, the spot drawings, the wordmark, the
  exceptions that stay light, accessibility, the proposed in-app Appearance choice (proposed, not built) and the
  known gaps. Its status is a draft for Jose.
- **Token layer** in `native/ios-employee/App/Design/Theme.swift`:
  - `Color(light:dark:darkContrast:)` resolves per trait, and every light value is unchanged.
  - Teal is split in two. `teal` is for text and icons. `tealFill` carries white.
  - New tokens: `redFill`, `greenFill`, `greyFill`, `raised`, `thumb`, `hairline`, `rowPress`, `bandPill`,
    `bandPillInk` and `NV.Color.Band.*`.
- **Kit.** `Hero.swift`, the Shimmer in `Components.swift`, the buttons, card edges and row press now use the tokens.
- **Follows the system.** The `UIUserInterfaceStyle Light` key is removed from `Configuration/Debug-Info.plist`,
  `Configuration/Release-Info.plist` and `generate-project.py`.
- **Spot drawings.** `docs/design/illustrations/dark.py` writes dark and dark high-contrast SVGs into all ten
  imagesets, and each `Contents.json` has the four appearances. I reviewed them on a contact sheet.
- **Launch colour.** `Assets.xcassets/LaunchBackground.colorset` has a dark value, `#094F4B`.
- **Screen swaps, all done this session:**
  - White marks on teal now use `tealFill`: `TeamEditViews`, `ChecklistViews` (locked → `greyFill`),
    `OwnerCoverView`, `SignupView`, `OwnerDayGrid` and `ChecklistEditorSheet`.
  - Green and red fills under white now use `greenFill` or `redFill`: `ShiftChangeSheets`, `AccountSheets` (checks
    and `DangerButtonStyle`), `SignupView`, and the `OwnerRequestsView` swipe actions.
  - The selected ink chip in `OwnerHistoryView` puts its label in `card` and its idle edge in `hairline`.
  - Band pills use `bandPill`, `bandPillInk` and `Band.dayInk`: `RequestsView`, `TeamViews` (the icon keeps
    `tealPress`, 5.42 in dark), `ScheduleView` and `OwnerScheduleView`.
  - Thumbs use `thumb`: `TimeOffSheets` and `OwnerScheduleView`.
  - White surfaces become `card`, with `hairline` edges: `OwnerScheduleView` and `OwnerDayGrid`.
- **Light values.** Every swap maps to a token whose light value equals the colour it replaced. I checked each one by
  hand, and the Team filter icon was the one fix.

## Left to do (checklist)

- [ ] **Compile.** The swaps in the second commit have never compiled. Build with
  `heavy.sh "<label>" xcodebuild -scheme NEVORA ...`.
  - The scheme is `NEVORA`, not `NevoraEmployee`. The wrong name stalls with no output.
  - Building inside the worktree stalled twice on an `NSFileCoordinator` claim while opening the project. A copy
    outside the repository (`rsync` to the scratchpad) got past it.
- [ ] **Screenshots for Jose.** Employee Home and Owner Today in light and dark. None were captured.
- [ ] **Check every screen in both modes, with their states:**
  - Employee: Sign in, Home, Schedule, Time, Requests, Inbox, More, and the sheets.
  - Owner: Today, Requests, Schedule (week and day grid), Team, History, Timecards, Checklists, Cover, More, and the
    sheets.
  - States: loading (shimmer), empty (the spot drawings), error and success.
  - Variants: xxxLarge text in dark, Reduce Transparency, Increase Contrast (the `darkContrast` values and the
    `-dark-contrast.svg` drawings), and Spanish.
- [ ] **Light mode pixel-unchanged.** Diff light screenshots against `claude/ios-phase1` at the same fixture state.
- [ ] **Tests.** Run `OwnerHomeUITests` in light and dark (`xcrun simctl ui <device> appearance dark`). Its
  `performAccessibilityAudit` includes contrast, so it doubles as the contrast check in dark.
  - It signs in as Owner "ANA" against `home_stub.py`, with `TEST_RUNNER_NEVORA_ORIGIN` and
    `TEST_RUNNER_NEVORA_OWNER_PASSWORD_FILE`.
  - Run the other UI tests whose stubs are local.
- [ ] **Sites to look at on screen; they may need no change:**
  - `OwnerDayGrid.swift:165`: the lift shadow. In dark, `shadow` is black, which may be invisible on the dark card.
  - `RequestsView.swift:152`: the pill shadow.
  - `AvailabilityView.swift:139`: `.regularMaterial`.
  - `PunchDetailSheet.swift:194`.
  - `ChecklistViews.swift:235`: the progress bars.
- [ ] **Out of scope, still light:** the Widgets target, the Live Activity, the Banner and the NotificationService
  extension.
- [ ] **DESIGN.MD.** Add a dated refinement ("iPhone dark mode, Dec 8, 2026", pointing to `docs/design/dark-mode.md`)
  after Jose approves.
- [ ] **In-app Appearance choice.** Automatic, Light or Dark ("Apariencia: Automática, Clara, Oscura"). It is
  proposed in the spec and not built.

## Known issues

- Nothing has been built or run since the token layer. Compile errors are possible but unlikely, because every name
  used exists in `Theme.swift`.
- QR tiles (`ClockerSetupSheet`, `InviteCodeSheet`, `SignInHelpView`) stay white on purpose, so cameras can read
  them. Their edges still use `shadow.opacity`, which is fine on dark.
- The web app stays light. Only the iPhone app follows the system.

## Tests run

- WCAG contrast for every token pair, with the script in the session scratchpad. The figures are in the spec.
- No Xcode build finished, and no UI test ran. Builds stalled (see the checklist), and then the session was stopped.

## Screenshots

- None from the Simulator.
- The spot-drawing contact sheet was rendered with `qlmanage` into the session scratchpad
  (`/private/tmp/claude-501/s/059858624914/scratchpad/`). It's temporary. Regenerate it with
  `python3 docs/design/illustrations/dark.py` plus a contact-sheet render.

## Environment notes

- My stub copies (ports 4950 and 4951) are stopped.
- My Simulator, EA68B6A2, was shut down. Another session's test run has since booted it, and I left it alone.
- I never touched FFDB8DB9, `qa-boot.sh`, the stash, `phase-0b-rc1` or Jose's Xcode.

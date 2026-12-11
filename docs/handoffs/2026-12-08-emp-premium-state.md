# Employee premium: state at hand-over (December 8, 2026)

Branch `claude/emp-premium`, worktree `.claude/worktrees/emp-premium`. Nothing is pushed. The main session takes over
all Employee work from here.

**Release sequence:** this is UI work on local fictional stubs only. It goes to development for the combined check
first, and to main and production only after Jose approves.

## The approved direction: depth beyond the white canvas

Jose saw the prototypes and said the flat white background felt plain. He picked **B + C** from
`docs/product/employee-premium-direction-2026-12-08.md` (section "Depth and atmosphere", prototype `p5-depth`):

- **B:** the teal band's light follows the time of day.
- **C:** each screen's main card sits on deep teal. Every other card stays white.

### How far it got, by file

| File | State |
|---|---|
| `App/Design/Depth.swift` (new) | Done. It holds: <ul><li>`HeroLight` (morning 5 to 11, day 11 to 5, night), with the ramp, glow and shade for each light</li><li>`HeroLightReader`, which re-reads the light each minute</li><li>`HeroLightLayers`, with a 1.2 s crossfade and none under Reduce Motion</li><li>`SurfaceInk`: colours for content on white (`.card`), on deep teal (`.feature`) and on the solid fallback (`.featureSolid`)</li><li>`FeatureSurface` and `featureCard()`</li><li>the `NV.Color` extension tokens</li></ul>A Debug-only launch argument `-nevora-hero-light morning\|day\|night` picks a light for screenshots and tests. |
| `App/Design/Hero.swift` | Done. `HeroBackground` reads the light. The pull-down overscroll uses the light's top colour. `CardHeader` takes its title colour from `SurfaceInk`. |
| `App/Screens/MainTabs.swift` | Done. `.environment(\.heroFollowsDay, true)` is set on the Employee tabs only. Owner screens, sign-in and paused keep the approved day band. |
| `App/Screens/HomeView.swift` | Done. `NextShiftCard` is the feature card. It uses `SurfaceInk.feature` directly, because the environment it sets reaches only its children. The loading skeleton is deep teal too. `LiveChip` and `RowPressStyle` read `SurfaceInk`. |
| `App/Screens/HomeShiftDetails.swift` | Done. The coworkers list, dial and actions read `SurfaceInk`. The action rows are inset 8 pt and filled with `rowFill`; this fixes Apple's contrast audit, see Tests. |
| `App/Screens/TimeView.swift` | Done. `NowCard` ("Right now") is Time's feature card. |
| `App/Design/Components.swift` | Done. `Shimmer`, `Bone`, `RowsSkeleton` and `Note` read `SurfaceInk`. `ShiftCardSkeleton(feature:)` was added. |
| `App/Design/Theme.swift` | Done, one small change: `StatusChip` reads `SurfaceInk`. On white cards the output is the same as before. |

**Not finished. This is why the commit is WIP:**

1. **The last fix hasn't been built.** Under Increased Contrast or Reduce Transparency, the action row showed as a
   darker strip on the solid card (screenshot `after-en-morning-increased-contrast-before-row-fix.png`). The fix,
   `SurfaceInk.featureSolid` with `rowFill: featureTop`, is committed but not built or rechecked. The build was
   stopped for the load rule. **Next step:** build through the heavy queue, then recapture Increased Contrast.
2. **Schedule has no feature card yet.** It needs a choice of which card is the focal one; the week strip card is
   my recommendation. Requests and More have no natural focal card, so leave them white.
3. **Dark mode isn't tied in.** The `ios-dark-mode` session hasn't committed adaptive tokens yet. The feature card
   and the night light already look like dark mode. Check them once the tokens land.

### Things measured that the main session should know

- **Morning light and contrast.** Warm light over teal mixes to sage unless it's strong, and strong warm light
  washes out the white bell, initials and battery.
  - The built glow is a wide, low ellipse that starts just above the screen.
  - In the Simulator it matches or beats the approved day band at every text spot: bell chip 4.38:1 against 4.22:1.
    The status bar corner is 3.84:1, above the 3:1 needed for icons.
  - It's quieter than the HTML mock Jose saw. The table is in the direction doc, "Built: B and C".
- **Apple's contrast audit on the deep card.**
  - It failed semi-transparent white text, so secondary text is now solid (`ink2OnDeep`, `greyOnDeep`).
  - It failed the Add to Calendar and View schedule buttons even though the pixels measure 10:1, apparently because
    it reads a button without the card behind it. The fix is that the action rows fill with the card's foot colour
    (`featureFoot`, within 3 levels of the gradient).
  - Link words on deep teal are white, beside mint glyphs.
- **Builds hang under Desktop.** `xcodebuild` started from the Desktop worktree hangs in `NSFileCoordinator` when it
  opens the project. iCloud Desktop sync is the likely cause. Building a copy at
  `/private/tmp/claude-501/s/658500907093/scratchpad/src/ios-employee` (rsync of `native/ios-employee`) works.

## Tests run

Every run was against the local fictional stubs from the notes folder's `profile/` (`profile_stub.py` on 4877,
`employee_stub.py` on 4876), on simulator EA68B6A2 (iPhone 18 Pro Max, iOS 27).

| Suite | Result on the final colours, before the last unbuilt fix |
|---|---|
| HomeUITests test0 to test5 | **Pass**, with clean accessibility audits. Test1 failed once on a flaky swipe that opened Schedule and once on an all-screen Dynamic Type audit, then passed. |
| HomeUITests test6 and test7 (dial) | Fail. **They fail the same way on the unchanged baseline:** the stub has no `live` or `later` mode. |
| TimeUITests test2 (no schedule) | **Pass**, with a clean audit. |
| TimeUITests test1 and test3 | Fail. **They also fail on the unchanged baseline:** the stub serves punches dated after today (Dec 9). |
| TimeUITests test4 to test7 | Not run. |

Result bundles and logs, which are temporary, are in `/private/tmp/claude-501/s/658500907093/scratchpad/tests/`:
`home*.log`, `time*.log` and `base-*.log`.

## Screenshots and mocks

- **Before and after:** `docs/product/employee-premium-direction-2026-12-08/screens/phase2/`.
  - Before: English, Spanish at AX5, and Time.
  - After: English in morning, day and night; Spanish at AX5 in morning and night; Time at night; night with Reduce
    Motion; and Increased Contrast from before the row fix.
  - Reduce Motion is shown only as a still: the crossfade and the dial's draw-on are switched off in code, which a
    still can't prove.
- **Mocks:** `docs/product/employee-premium-direction-2026-12-08/mocks/`. They are `p1` to `p5`, with `p5-depth` for
  the depth options, and the renders sit beside them as `p*.png`.

## Remaining proposals: build or skip

The numbers are from the direction doc, with scores out of 16.

| # | Proposal | Recommendation |
|---|---|---|
| 3 | Glass bar that keeps the key figure (13) | **Build next.** Needs no backend. It fixes the bell and profile scrolling away (a walk finding). It touches `Hero.swift`. |
| 6 | The dial as the time language (13) | **Build.** Needs no backend. Reuse `ShiftDial` on Schedule rows and the Time week, and fix the dial tests' stub modes first. |
| 5 | Motion and haptics system (14) | **Build.** Needs no backend. Respect Reduce Motion everywhere. |
| 4 | Week in hours and shift receipts (14) | **Build the app side.** Approver names need Codex (`HoursWeek` carries none), so show status only until then. |
| 1 | Shift-day Live Activity (15) | **Start the app side.** Push-to-start and updates need Codex (the APNs key). |
| 2 | Answer from the Lock Screen (14) | **Skip until the APNs key.** Needs Codex. |
| 7 | Control Center control and Siri actions (13) | **Build later.** Needs no backend, but needs a careful Siri review (Jose approved Siri review on Dec 7). |
| 8 | iOS 27 surfaces (12) | **Later.** iOS 18 is the minimum, so these are progressive extras. |
| 9 | Wallet shift pass (9) | **Skip.** Not recommended: it needs pass signing and backend work. |

**For the morning:**

- Nothing here changes brand, fonts or icons.
- Codex owns proposals 1 and 2 (APNs) and the approver names in proposal 4.
- No paid services are involved.

## Overlap with the other Employee branches

| Branch | Overlapping files |
|---|---|
| `claude/emp-usability` | `App/Screens/HomeView.swift`, `App/Screens/MainTabs.swift` and `App/Screens/TimeView.swift` |
| `claude/emp-cleanup` | None yet: no commits against `claude/ios-phase1` |

Expect simple conflicts in `HomeView.swift` and `TimeView.swift`: my hunks are colour and surface swaps inside
`NextShiftCard`, `LiveChip`, `RowPressStyle` and `NowCard`.

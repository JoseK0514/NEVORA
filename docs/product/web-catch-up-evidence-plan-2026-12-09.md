# Web catch-up: browser evidence plan (December 9, 2026)

Runs only after the main session says "go" (two heavy jobs at most on the Mac). One `next dev` from this worktree, the
built-in browser, fictional data only. Stop the server when done.

## Pages

| Page | What it shows |
|---|---|
| `/ui-preview/catch-up?view=employee` | Employee Home: band by time of day, green Next shift card, dial, Working with you |
| `/ui-preview/catch-up?view=owner` | Owner Home: green Today card, faces, one alert, Things to do |
| `/ui-preview/catch-up?view=states` | Empty, offline and paused drawings; the empty-week moment |
| `/ui-preview/catch-up?view=timeoff` | Time off sheet: offline line, waiting button, back-online announcement |
| `/login` | Remember me row (if the page renders without a database) |

Each with `&lang=es` too.

## Checks per page

1. Widths 320, 390, 768, 1440: screenshot; no horizontal scroll (`scrollWidth <= innerWidth`); nothing clipped.
2. Targets: every button and link at least 44 px tall (computed box).
3. Keyboard: Tab through; focus visible on each stop; order matches what is drawn (Owner Today before Things to do).
4. Reduced motion: emulate `prefers-reduced-motion: reduce`; the drawings' fade and the dial don't animate.
5. 200% text: root font size 32 px (the root layout's text-scale script then sets `data-text-step="200"`); the Today figure and faces stack, drawings 96 px, dial centre fits
   "2 h 15 min" and its Spanish.
6. Contrast: white text on the deep-teal card and the morning band, computed colours, at least 4.5:1.
7. Band light: the preview has no signed-in shell, so no BandLightClock; set `<html data-nv-light>` to morning and
   night (none for day) and screenshot each on Employee Home. The clock itself (`nv-band-light` override) is covered by
   unit tests only.
8. Offline (time off sheet): override `navigator.onLine` to false and fire `offline`; the line shows and the button
   reads "Send when you're back online" and is disabled; then online: the button returns and the status says once
   "You're back online. Your request is ready to send."
9. Remember me: switch on, fill and submit (no real sign-in), reload; the ID is filled and the password focused; switch
   off deletes the kept ID.
10. Console: no errors or hydration warnings on any page.

## Not covered by this run

Real screen readers (VoiceOver), real network loss, the live `/app` routes with a session, the service worker's cached
offline page, and the Owner's billing page.

## Results (December 9, 2026, local dev server, fictional data)

Run in the Claude app's browser pane against `next dev` on port 3108, `/ui-preview/catch-up` and `/login`, with the
full release profile (a temporary, uncommitted `NEXT_PUBLIC_NEVORA_RELEASE_PROFILE=full`) so Owner Home shows its Today
card. The temporary `turbopack.root` and env file were removed after the run.

| Check | Result |
| --- | --- |
| 1. Widths 320, 390, 768, 1440, EN and ES | Pass on Employee Home, Owner Home, the states and the time off sheet: no sideways scroll at any width. Employee: the dial stacks above the times at 320; at 1440 the green card leads the left column with Your week and Coming up on the right. Owner: one column; the Today card comes first, then Things to do. |
| 2. 44 px targets | Pass on both Homes and Remember me (48 px row). The time off sheet's All day / Part of day segments measure 36 px. That control is older and this round did not change it, so it is listed below. |
| 3. Keyboard | Pass. The order follows the reading order on both Homes. Every stop shows a 2 px ring (white on the green cards and band, teal on white). |
| 4. Reduced motion | Not emulated: the pane can't set `prefers-reduced-motion`. In the stylesheets, every new animation sits under `prefers-reduced-motion: no-preference` (the drawings, the shift card, the feature cards). The new components have no script motion. |
| 5. 200% text | Pass on Employee Home, Owner Home and the states. Nothing scrolls sideways, the card's two actions stack, and the drawings drop to 96 px as designed. |
| 6. Contrast | Pass. Measured against the lightest colour of each card's gradient, the lowest text contrast is 6.81:1 on the Next shift card and 6.81:1 on the Today card. |
| 7. Band light | Pass. `data-nv-light="morning"` adds the warm glow and `"night"` the darker ramp; no value keeps the day band. |
| 8. Offline | Pass in EN and ES. The note shows, the button reads "Send when you're back online" / "Enviar cuando vuelvas a tener conexión" and is disabled. Back online, it reads Send request again and the status says once "You're back online. Your request is ready to send." |
| 9. Remember me | Pass. A kept ID fills the field and focus goes to Password; turning it off stores `{"on":false}` and forgets the ID. EN and ES, 320, 390 and 1440. |
| 10. Console | Pass on the final loads. The only errors are 401s from `/api/workforce/settings` and `/api/workforce/pto`, the time off sheet's paid-time read, which has no session in the preview. |

### Fixed during the run

- **Sign-in:** the Remember me row sat flush under the Password field. It now keeps the fields' rhythm: 16 px on phones, 20 px from 1024 px (`auth-b.css`).
- **Preview only, all in `catch-up-preview.tsx`:**
  - Fixtures are now built from the server's time, which removes a hydration mismatch.
  - The preview gives the shell its sidebar and main columns.
  - Each view is wrapped in the page each one has in the app (`OwnerHomeCorp`, `CorpPage`).
  - Things to do receives the no-clock-in list, which proves Luis shows once.
  - The band light sheet now loads.

### Follow-ups found

- The time off sheet's All day / Part of day segments were 36 px tall (under 44 px). Fixed afterwards; see "All day / Part
  of day at 44 px" below.

## Decision after the run (December 9, 2026)

Jose decided the Owner's Today card shows in the first release too, matching the iPhone. A December 3 commit
("Remove Today card from first-release Home") had hidden it in the first-release build. That gate is now gone from both
Home layouts: the new Home (`owner-b/home-b.tsx`) and the older desktop cards (`owner-home-corp.tsx`). The first-release
test now checks that Today shows. Checked in the browser with the default first-release profile at 390 and 1440 px, in
English and Spanish. The Today card needs today's clock-in read on Development. That read is Codex's to confirm before
the combined test.

## All day / Part of day at 44 px (December 9, 2026)

The main session asked for the time off sheet's All day / Part of day options to reach 44 px, at every width and in
English and Spanish, matching the iPhone's `DayKindToggle`. On the iPhone the track is 44 pt, inset 4 pt, with a 36 pt
white thumb.

Before, each option's box was the 36 px thumb and only an invisible `::after` reached 44 px. Now each option's own box
is 44 px tall. The thumb is still drawn 4 px inside the box, and the track stays 44 px, so the look is unchanged and
matches the iPhone (`employee-b-work.css`, inside `@layer nv-b`). The rule sets the segment item height to the 44 px
target, so the 200% text rule in `b-foundation.css` still lets a wrapped label grow. The change is in CSS only, so the
words are the same in both languages.

- **Checked:** `src/app/app/time-off-toggle-44.test.ts` checks the values. It also checks that the new rule outranks
  every layered rule that sets the options' margins and insets. The typecheck and lint are clean, and 670 related unit
  tests pass.
- **Browser check (December 9, 2026):** run on `/ui-preview/catch-up?view=timeoff` with fictional data. The 320 and
  390 px runs used a touch-screen emulation and the 768 and 1440 px runs a mouse, so both the touch and the desktop
  rules were exercised.

| Check | Result |
| --- | --- |
| Height at 320, 390, 768 and 1440 px, EN and ES | Pass in all eight. Each option measures 44 px, the track is 44 px and the white thumb is 36 px, drawn 4 px inside the option. There's no sideways scroll. |
| Keyboard | Pass. Tab from Cancel reaches All day, then Part of day. Each shows a 2 px teal ring around its 44 px box. Space chooses Part of day: `aria-pressed` flips, and the form shows Date, Start and End. |
| Reduced motion | The toggle has no animation, before or after this change: it doesn't use the sliding thumb (`data-slide`), and its computed transition is none. Reduced motion can't be emulated in the pane. |
| 200% text | Pass, including Spanish at 320 px. The options grow to 48 px and both labels stay on one line, with nothing cut off. |
| Console | Only the expected 401s from the paid-time read, because the preview has no session. |

  The screenshots are in the shared session notes folder, not in the repository.
- **Not changed:** the Owner's own time off form (`own-time-off.tsx`, `.c-own-off__seg`) has the same toggle and was
  not part of this request.

## Known failure from before this round

`src/test/manual-publication.test.ts` fails with "Stale or foreign application content hash". It already fails on
881329cd6, the commit this branch started from. The published guides are tied to fe7cdfad0 (December 2). Every app
commit since then makes them stale. The fix is to rebuild the guides, which counts as publishing and needs Jose's
yes (gaps ledger G44).

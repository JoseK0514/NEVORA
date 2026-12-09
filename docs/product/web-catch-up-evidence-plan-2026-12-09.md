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

### Follow-ups found (not changed in this round)

- The time off sheet's All day / Part of day segments are 36 px tall (under 44 px).

## Decision after the run (December 9, 2026)

Jose decided the Owner's Today card shows in the first release too, matching the iPhone. A December 3 commit
("Remove Today card from first-release Home") had hidden it in the first-release build. That gate is now gone from both
Home layouts: the new Home (`owner-b/home-b.tsx`) and the older desktop cards (`owner-home-corp.tsx`). The first-release
test now checks that Today shows. Checked in the browser with the default first-release profile at 390 and 1440 px, in
English and Spanish. The Today card needs today's clock-in read on Development. That read is Codex's to confirm before
the combined test.

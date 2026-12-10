# Web catch-up round: plan (December 9, 2026)

Status: **plan, waiting for Jose's OK.** Nothing is built yet.

Branch `claude/web-catch-up`, worktree `.claude/worktrees/web-catch-up`, cut from `claude/clocker-offline-web`
(881329cd6, which contains `claude/owner-own-web`). Not pushed. Fictional data only.

## What this round does

Over December 8 and 9 the iPhone app got work the web doesn't have. This round brings the Owner and Employee web
(phone and desktop widths, one Next.js app) up to the iPhone in five places:

| # | Gap | iPhone source (read, not edited) | Web today |
|---|---|---|---|
| 1 | Employee Home: deep-green Next shift card with the dial, and the band that follows the time of day | `ios-phase1`: `App/Design/Depth.swift`, `Hero.swift`, `Screens/HomeView.swift`, `HomeShiftDetails.swift` | White shift card with a time range and the clock-in line (`employee-b/home-b.tsx`, last changed Dec 3) |
| 2 | Owner Home: green Today card ("2 / 4 clocked in", faces, one alert) and the ordered list under it | `owner-app`: `Screens/OwnerHome.swift`, `OwnerTodayCard.swift`, `OwnerHomeCards.swift`; mock `owner-home-v2.png` | White Today card with people rows and the two-hour chart (`owner-b/home-b.tsx` `OnNow`, `DayChart`) |
| 3 | The ten adopted spot drawings | `ios-phase1`: `docs/design/illustrations/` (`brief.md`, `svg/`, `svg/hc/`) | Six thin drawings in `components/illustrations/`, imported by no page, so the web shows none |
| 4 | Remember me on sign-in | `ios-phase1`: `Screens/SignInView.swift` (`RememberSwitch`) | The typed ID comes back for 5 minutes after a failed sign-in only (`login/kept-id.ts`) |
| 5 | Requests made offline | `ios-phase1`: `Kit/.../PendingRequests.swift`, `PendingViews.swift` | A server action that fails with a generic error when there is no connection |

Out of scope, as asked: dark mode (the web stays light only, DESIGN.MD), and the Owner web review's section 9 items,
including F1 page motion, until Jose picks them.

---

## Decision 1 (first): how the two web lines reach Development

**The situation.** Two web lines have diverged since September 30:

- `claude/owner-web-batch1`: 14 Owner desktop polish commits on top of `origin/development` (60 files). Its owner session
  is waiting on Jose to choose between GitHub CI and a quiet-machine rerun for 15 load-related test timeouts.
- The collab line (`claude/owner-own-web`, `claude/clocker-offline-web`, and now this branch): 1866 commits ahead of
  `origin/development`, 2 behind. It carries Codex's backend contracts and verification for the iPhone work.

A merge-tree of the two shows conflicts in CI, migrations, guides, DESIGN.MD and scripts. Of the files this round
plans to touch, batch1 also changes `src/app/app/owner-b-home.css`, `owner-b-shell.css` and `src/components/app-shell.tsx`.

**Recommendation: the collab line is the trunk.** It already holds the backend that the iPhone and these web screens
read, and Codex has verified it for Development. So:

1. Codex lands the collab line on Development first (fictional data), as the combined release.
2. Batch1's 14 commits are replayed on top of it by cherry-pick, in batch1's own session, with conflicts resolved in
   favour of the collab line for CI, migrations and scripts (Codex-owned) and by hand for DESIGN.MD and the guides.
   That session reruns its focused tests there, which also settles its 15 timeouts on a newer base.
3. This branch rebases onto the result last, so its three overlapping files are reconciled once, against the final
   batch1 styles.

The other way round (batch1 to Development first, then 1866 commits merged over it) puts every conflict on Codex's
backend files, and makes batch1's CI decision block the iPhone backend. **Who decides:** Codex (hosting and the
Development merge) and Jose. I won't merge either line.

## Other decisions in this plan

I've made these by recommendation (Jose's standing rule for product, UX and wording). Each is easy to change.

| # | Decision | Pick | Why |
|---|---|---|---|
| D2 | Owner Home's two-hour chart | Leave it off Home. "See today on Schedule" opens Schedule's day view | Jose rejected the day-bar chart on the iPhone Owner Home (Dec 8); the green card says who's in. This replaces part of Wave 2 (Dec 2) for Home only |
| D3 | Owner Home band figure "Clocked in 2 of 3 on shift now" | Drop it; the green card carries the figure | Each fact once (density rule). The band keeps the date and workspace, as on the iPhone |
| D4 | Name of the Owner's list under Today | Keep "Things to do" on the web, restyled and ordered like the iPhone's "For you today" | The web sidebar entry and the page the card opens are both "Things to do"; one name per concept |
| D5 | Time-of-day band scope | Every Employee and Lead page, phones and desktop | Matches the iPhone ("Set on the Employee tabs"). Owner, Manager and sign-in keep the day band |
| D6 | Remember me off | Keeps nothing; the 14-day session cookie is unchanged | Same as the iPhone; a session-length change is a security change |
| D7 | Offline requests on the web | Keep the form and send on one tap when back online; no background queue | Explained under gap 5 |

---

## Gap 1. Employee Home: the green Next shift card and the time-of-day band

### What changes

**The band follows the time of day (B).** Morning (5 to 11) gets a soft warm glow at the top right, day (11 to 5) is the
approved band unchanged, evening and night get a deeper teal with a cool mint glow. Hour from the device clock, as on
the iPhone, read after hydration; the server renders the day band, so nothing flashes, and a change crossfades over 1.2s
(at once under reduced motion). Under `prefers-contrast: more` and `prefers-reduced-transparency` the glows go and the
ramp is plain. Colours are Depth.swift's, copied as tokens. White text stays 4.5:1 or better everywhere on each ramp
(checked with the morning glow's core, which was the iPhone's weakest spot).

**The Next shift card is the one feature card (C).** It replaces the white `ShiftCard`. Deep teal gradient (`#0A4744`
to `#052E2D`), a soft mint light at the top right, a lit 1px top rim, a deeper shadow; solid `#0A4744` with a firmer rim
under increased contrast. Every other Home card stays white. Inside, top to bottom, as on the iPhone:

1. Header: "Next shift" / "Próximo turno" with "Tomorrow" or the weekday in mint; while on shift, "On shift now" / "En
   turno ahora" with the live dot and "Now" / "Ahora" (two pulses, then still; no pulse under reduced motion).
2. The dial beside the facts. A 24-hour SVG dial (midnight at the top), the shift as one mint arc, a coral dot for now
   when the shift is under a day away, and the centre counting down: "starts in" / "empieza en" or "ends in" / "termina
   en", then "2 h 13 min" on one line (wraps hours over minutes only when it can't fit; never shrinks). A shift a day or
   more away shows the weekday and date number. The arc draws in once (0.9s); under reduced motion it is simply there.
   The drawing is `aria-hidden`; the words carry every fact. Beside it: "Starts" / "Empieza" and "Ends" / "Termina"
   over each time (with "· next day" for an overnight end), the day and length, the position and place, and "Lead for
   this shift" / "Líder de este turno" when it applies. At 200% text and under 360px the dial sits above the facts.
3. A hairline, then "Working with you" / "Trabajan contigo": who else works at that place during the shift, name, role
   and hours, each in its own state (loading bones, "No one else is scheduled at {place} during this shift." / "Nadie
   más tiene turno en {place} a esa hora.", "Coworkers didn't load." / "Tus compañeros no cargaron." with Try again,
   and the offline sentence). The read already exists (`readShiftCoworkers` in
   `src/lib/data/employee-shift-coworkers.server.ts`, used by the iPhone's API); the page calls it in a streamed
   Suspense boundary so it never slows Home.
4. The "Not published yet at {places}" note when it applies (moved inside the card, as on the iPhone).
5. The clock-in line, kept from today's card (Time's live state: "Clocked in at 9:02 AM", "On break", "Not clocked in ·
   12 min", or "Clock in on the tablet at {place}"), restyled for deep teal.
6. Actions on the card's foot: "Add to calendar" / "Añadir al calendario" and "Shift details" (the existing link). Add to
   calendar builds a one-event `.ics` file in the browser ("Shift at {place}", the address, the company's time zone; no
   coworker names or notes), so there is no server route and no calendar access.

No shift: "No upcoming shifts" / "No tienes turnos próximos", "New shifts show up here once they're published." / "Los
turnos nuevos aparecen aquí cuando se publican.", and "View schedule" / "Ver horario". The schedule can't be checked:
the card keeps its colour and says so, as today.

Hero figures and the other Home cards (Right now, Things to do, shortcuts, Your week, Coming up) keep their content.
On desktop the green card leads the left column; the right column is unchanged.

### Files

`src/components/employee-b/home-b.tsx` (the card), new `src/components/employee-b/shift-dial.tsx` and
`feature-card.css`, `src/components/employee-b/work-copy.ts` (EN and ES strings), `src/app/b-tokens.css` (feature and
band-light tokens), the band layer that paints the Employee hero (`owner-b.css` `BHero` and the desktop border-image band,
scoped to Employee and Lead), `src/app/app/page.tsx` (stream the coworkers read), the `/ui-preview/home` fixture (states
for the evidence), and tests beside each.

### States

| State | What shows |
|---|---|
| Loading | The card's own shape on deep teal with shimmering bones (shimmer still under reduced motion) |
| Empty | No upcoming shifts, with View schedule |
| Error | Home's existing failed state with Try again; coworkers fail alone inside the card |
| Offline | Home's offline pill and the last loaded card; the coworkers line says "You're offline. Coworkers didn't load." |
| Success | The full card; the countdown ticks every 30 seconds |

## Gap 2. Owner Home: the green Today card

### What changes

`OnNow` and `DayChart` leave Home (D2); a green `TodayCard` takes their place, first on phones under the setup card
while setup shows, and first in the left column on desktop. From the Today read Home already has (`TodayShift`: status,
late, lateMinutes, firstClockInAt), with the iPhone's words and order (`OwnerTodayWords`):

1. Header "Today" / "Hoy", with the live dot and "Now" when anyone is clocked in.
2. The verdict, one link to Schedule's day view: "2" large, " / 4" smaller, "clocked in" / "en turno" and "Next starts at
   2:00 PM" / "El próximo empieza a las 2:00 p. m.". Beside it up to four faces (the existing `BAvatar` initials and tint)
   ringed green for in, amber for needs a look, plain for later; "+N" for the rest and "{name} on break" / "{name} en
   descanso" under them. Its accessible name is the iPhone's spoken sentence ("2 of 4 clocked in. Next starts at 2:00 PM.
   Luis Ortiz, working. Pedro Santiago, not in yet.").
3. The one alert: the first person who needs a look ("Pedro Santiago isn't in yet" / "Pedro Santiago no ha llegado",
   "has no clock-in", "is 12 min late"), with when and where, and "1 more needs a look" when others do. It opens the
   person's existing Not clocked in sheet (Find someone to cover, then Call), so the Dec 2 cover flow stays one tap
   away.
4. "1 more person is clocked in without a shift today." when the figure can't count someone.
5. Footer "See today on Schedule" / "Ver hoy en Horario" ("Open the schedule" when the day is empty).

The band drops its clocked-in figure (D3). Things to do stays, restyled to the iPhone list's order and tones (D4):
answers people are waiting for first with amber marks, then the Owner's own jobs (publish, approve timecards, build next
week, set up the Clocker) in teal, counts on the right. The rows and their links are today's; only order and tone
change. Payday, This week and the shortcuts stay where they are.

### Files

`src/components/owner-b/home-b.tsx` (new `TodayCard`, `TodayFaces`, `todayWords.ts` with the ordering rules), the
feature-card CSS shared with gap 1 (one component, `BFeatureCard`, in `b-kit.tsx`), `src/components/owner-b/owner-b-copy.ts`
(EN and ES), `src/app/app/owner-b-home.css` (overlaps batch1, see Decision 1), and tests.

### States

| State | What shows |
|---|---|
| Loading | The card's own skeleton on deep teal: figure, four face circles, the alert line, the foot |
| Empty | "No shifts today" / "Hoy no hay turnos" and "Next shifts: Wednesday, December 9" / "Próximos turnos: miércoles, 9 de diciembre", or, with none this week or next, "Shifts you publish show up here, with who's in and who's late." / "Los turnos que publicas aparecen aquí, con quién llegó y quién está atrasado." |
| Error | The card keeps its place and colour: "Today didn't load." / "Hoy no cargó." with Try again |
| Offline | "You're offline. Today didn't load." / "No tienes conexión. Hoy no cargó." when nothing is loaded; otherwise the last read with the band's offline pill |
| Success | The figure, faces and alert; the figure updates in place when the read refreshes |

## Gap 3. The adopted drawings on the web

### What changes

Replace the six thin drawings with the ten adopted SVGs from `docs/design/illustrations/svg/` (copied, not redrawn), as
inline React components: accent as `currentColor` so a company's brand colour carries through, `aria-hidden`, and the
`svg/hc/` version under `prefers-contrast: more`. One `Moment` component: drawing (160px, 96px at 200% text, 128px
under 360px wide), title, one sentence, at most one action; fade and rise 8px over 400ms once, none under reduced
motion. Same rules as the iPhone: one per screen, never on Home or a list with items, never before the server confirms,
never on loading or errors.

| Moment | Page | Drawing | Title (EN / ES) |
|---|---|---|---|
| Things to do, verified empty | `/app/inbox` (Owner, Manager) | `all-caught-up` | You're all caught up / Estás al día |
| Nothing waiting | `/app/requests`, `/app/exchange` Waiting tab (Owner, Manager) | `all-caught-up` | Nothing waiting / No hay nada pendiente |
| Nothing waiting | Employee Requests, Waiting, empty | `nothing-waiting` | Nothing waiting / No hay nada pendiente |
| No notifications yet | Notifications, All, empty (every role) | `nothing-yet` | No notifications yet / Todavía no tienes notificaciones |
| Empty week | Employee Schedule, a published week with no shifts; Owner Schedule when the whole week is empty and Fill the week shows | `empty-week` | No shifts this week / No tienes turnos esta semana (Owner: Nothing planned this week / No hay nada planificado esta semana) |
| No open shifts | `/app/exchange/open-shifts` | `no-open-shifts` | No open shifts right now / No hay turnos disponibles ahora |
| First setup | Team's "It's just you so far" card | `first-setup` | Existing title kept |
| Paused | Paused screen and `/app/billing` (trial ended, payment failed, plan cancelled) | `paused` | Existing titles kept |
| Offline, nothing loaded | Schedule, Things to do, Requests on a first load with no cached content | `offline` | You're offline / No tienes conexión |

Not on the web yet: `hours-approved` and `time-off-approved` (no web screen confirms them as a full-panel moment).
Final titles follow `docs/design/voice.md` and existing page copy; where a page already has an empty title, it keeps it.

### Files

`src/components/illustrations/` (ten drawings and their contrast versions, `Moment`), the pages in the table (their
existing empty branches only), `src/components/empty-state.tsx` (retired or pointed at `Moment`), `.21st/DESIGN.md` and
DESIGN.MD (record the set), tests.

### States

Drawings appear only in confirmed-empty and offline-with-nothing states. Loading, errors and lists with items are
unchanged; tests assert that.

## Gap 4. Remember me on sign-in

**No Codex contract is needed.** The iPhone's Remember me keeps the Employee ID on the device and never changes the
server session; the web matches that in the browser.

### What changes

Under the password field on `/login`: a switch, "Remember me" / "Recordarme", line "Keeps your ID on this device" /
"Guarda tu ID en este dispositivo", on by default, 44px row. On: when the form is sent, the Employee ID (or email) is
kept in this browser's local storage and filled in next time (the 5-minute after-error cookie still wins when present).
Off: nothing is kept, and turning it off deletes what was kept. Signing out keeps the ID only while the switch is on.
The password is never stored by NEVORA; the browser's password manager does that (`autocomplete` is already right).
The workspace address, when the sign-in page asks for one, is kept the same way.

The session cookie stays 14 days whatever the switch says (D6). If Jose later wants "off" to also end the session when
the browser closes (shared computers), that's a server change: Codex makes the cookie session-scoped for that sign-in.
I'll write that handoff only if he asks for it.

### Files

`src/app/login/page.tsx`, new `src/app/login/remember-id.tsx` (client), `src/app/login/login.css`, login copy (EN and
ES), tests. `kept-id.ts` and `actions.ts` don't change.

### States

| State | What shows |
|---|---|
| First visit | Switch on, fields empty |
| Kept ID | ID filled, focus on the password |
| Storage blocked (private mode) | Switch works, nothing is kept, no error shown |
| Error after sign-in | The existing error and kept ID, as today |

## Gap 5. Requests made while offline

### Recommendation: keep it, and send it on one tap when back online

The iPhone saves a request on the phone and sends it later on its own, with the first try's bytes and operation ID so
the server never files it twice. The web can't do that safely today:

- Web requests go through Next.js server actions. An action's ID changes with each deploy, so a request saved before a
  deploy can fail after it, silently.
- A browser on a shared computer can hold a person's request after they've walked away, and a queue that sends on its
  own would send it under whoever's session is open then.
- Sending without a person present needs a stable endpoint with an operation ID, which is a backend contract.

So the web does this instead, with no server change:

1. While offline, the time off, can't work and time fix forms stay usable, and the main button reads "Send when you're
   back online" / "Enviar cuando vuelvas a tener conexión", disabled, with one line above it: "You're offline. We'll keep
   this here until you're back." / "No tienes conexión. Lo guardamos aquí hasta que vuelvas."
2. What's typed is kept in this tab's session storage, so a reload or a dropped connection doesn't lose it. It's cleared
   when sent, on sign-out, and when the tab closes.
3. When the connection returns, the button becomes "Send request" / "Enviar solicitud" again and an announcement says
   "You're back online. Your request is ready to send." / "Ya tienes conexión. Tu solicitud está lista para enviar." One
   tap sends it through the existing action.
4. A send that fails because the connection dropped mid-send says so and keeps the form. After the review the words
   say the result is unknown and that sending again is safe (see "What changed after the independent review").

A true web queue (Service Worker background sync with operation IDs) is possible later. It needs Codex: JSON endpoints
for the three requests that take a client operation ID, the same ones the iPhone uses. I'll note it as a proposal in the
handoff, not as work for this round.

### Files

`src/components/employee-b/timeoff-b.tsx`, the can't work and time fix forms, a shared `use-offline-draft.ts` hook,
`requests-copy.ts` and `time-copy.ts` (EN and ES), tests.

### States

Online (as today), offline before sending, back online, offline during a send, sent (as today).

---

## What changed while building (December 9, 2026)

- **Drawings under 360px** are 128px, not hidden: at 320px the 128px drawing, title, line and action still fit the first
  screen, and hiding it made the narrowest phones the only ones without it.
- **D4 is deferred.** Things to do keeps its order and tones for now. Its rows (`NeedsYouCard`) are being changed on
  `claude/owner-web-batch1`, and reordering them here would collide. It goes in after that branch lands.
- **First-release builds don't show Today.** Jose removed Today from first-release Home on December 3 (f10ad3b90); the
  green card keeps that gate (`showToday = !firstReleaseEnabled()`). Whether first release should get the green card is
  Jose's call.
- **The Owner's billing page has no paused drawing.** It reads its billing status after the page loads, so the drawing
  would arrive late and push the page down. The paused drawing is on the gate page others see, the Clocker's paused
  screen, and (offline) the fallback page. A server-known status would let the Owner's page have it too.
- **Gap 5 keeps nothing in tab storage.** The phone time off form already says "Keep notes and dates out of tab
  storage", a privacy rule, so drafts stay in the open form (as they did) instead of session storage. The rest is as
  planned: the waiting button, the offline line, the back-online announcement, and an offline failure said as one. The
  missing-time form already hides while offline (its own private-data rule), so it has no offline line.
- **The offline fallback page** (`public/fuel-portal-offline.html`) gets the offline drawing. The service worker's cache
  name is unchanged, so installed copies pick it up at the next cache bump, which is Codex's.

## What changed after the independent review (December 9, 2026)

A fresh reviewer read the code and this plan only. It found no blockers; these changed:

- **Working with you is streamed by the page, as planned.** The first build read it through a new server action; that
  is gone. `src/app/app/page.tsx` starts the iPhone's coworkers read for today's shifts and the next one, without
  waiting, and the card reads it inside Suspense. Try again refreshes the page in a transition. A shift the page didn't
  read shows no list.
- **A daily Owner's Today leads one column at every width.** It used to sit in a right column on desktop and move up on
  phones by CSS order, so keyboard and screen reader order differed from what is drawn. A daily Owner (no payroll) now
  has the single column first-release builds already use, with Today first.
- **Today never shows 0 / 0.** With no shifts and someone on the clock, it says "No shifts today" and "1 person is
  clocked in without a shift today."
- **No fact twice.** The Today card's alert skips people Things to do already lists as not clocked in (Jose's Nov 22
  rule). The faces still show everyone.
- **Drawings:** the open-shifts drawing stays off when reserved shifts or a result show; the billing page's paused
  drawing needs the gate's pause reason; the empty-week drawing stays off when an error shows.
- **An offline failure is said honestly.** Send waits while offline, so a send only fails offline when the connection
  drops mid-send, when nobody can tell whether it arrived. The desktop time off sheet says so, and that sending again
  won't file it twice (same request ID): "You're offline, so we can't tell if it sent. Send it again when you're back;
  it won't be filed twice." The phone sheet and the time fix form already say the result is unknown and resend with the
  same ID. Can't work keeps "Send" (disabled, with the offline line) because the longer words don't fit its navigation
  bar.
- **Names match what's shown** (Try again, Add to calendar). The calendar event's ID is a one-way hash. Remember me's
  fill reaches the ID field's own listeners. "Sin ponchar" and "Abrir el horario" match the iPhone and the sibling
  links. The new style sheets are in the Direction B rule tests.

## Order

1. Shared pieces: feature-card tokens and `BFeatureCard`, the time-of-day band, `Moment` and the ten drawings.
2. Gap 1, Employee Home (largest; uses 1).
3. Gap 2, Owner Home (uses 1).
4. Gap 3 placements, page by page.
5. Gap 4, Remember me.
6. Gap 5, offline requests.
7. Evidence round, then the independent review and fixes.

One commit per step, each with its tests, on `claude/web-catch-up`. Nothing pushed.

## Tests

- **Unit (Vitest, `vitest.unit.config.mts`):** the band's hour boundaries (4:59, 5:00, 10:59, 11:00, 16:59, 17:00);
  dial geometry (arc start and length, overnight wrap, now dot only under a day away); countdown words (nbsp, hours over
  minutes, never "0 h"); `todayWords` ordering, alert pick, spoken sentence, faces note; Things to do order and tones;
  `.ics` contents (times in the company zone, no names); Remember me storage on, off, blocked; offline draft keep, clear
  on send and sign-out; each drawing placement shows only in its confirmed-empty branch.
- **Component (React Testing Library):** every state in each table above, English and Spanish, with the copy checks
  (no exclamation marks, no em dashes, tú, "localidad", "dueño", "gerente").
- **Browser (Playwright, fictional data):** `/ui-preview/home` and the Owner fixture at 320, 390, 768 and 1440px, EN and
  ES; keyboard order and visible focus on both cards; reduced motion (no dial draw, no crossfade, no pulse); 200% text;
  forced morning, day and night bands; increased contrast; axe on each page; contrast measured on the band and the green
  card; edges measured with `getBoundingClientRect` (page done gate 4).
- **Mac load rule:** before any full browser suite, check that no `xcodebuild test` is running; if one is, run focused
  specs only or wait. At most two heavy test sessions at once. I stop only my own processes.

## Risks

| Risk | What I'll do |
|---|---|
| Batch1 overlaps three files (Decision 1) | Keep my changes in new files where I can; note the overlap in the commit messages |
| White text on the morning glow | Measure contrast at the glow's core at every width; soften it as the iPhone did on Dec 9 if needed |
| A Lead's Home (same screen) | Lead keeps "Today's team" and the Shift lead marker; tested as a Lead too |
| Coworkers on the web shows names to staff | It's the read the iPhone already uses, with its own authority checks; Jose approved coworkers on Home for the iPhone on Dec 6. If he wants the web to stay without names, the list comes out and the card still works |
| Dropping the Owner chart (D2) | The chart's "who's on in this block" answer moves to Schedule's day view; if Jose wants it back, it returns under the green card |
| The Mac is loaded by Simulator runs | Focused tests first; full browser suites only on a quiet machine |
| Spanish length in the dial | Countdown wraps hours over minutes; tested at 320px and 200% text in Spanish |

## What Codex must do

Nothing is required for this round: every read it uses already exists on this branch, and no server code changes.

- **Required:** land the collab line on Development and decide with Jose how batch1 follows (Decision 1).
- **Optional, only if Jose asks:** a session-scoped cookie when Remember me is off (gap 4); JSON endpoints with client
  operation IDs for time off, can't work and time fix, so a later web round can queue offline requests (gap 5).

Handoffs, if any are needed, go to `docs/handoffs/` with the release sequence: Development with fictional data, then a
combined test of backend and UI there, then Jose approves the promotion to main.

## Done looks like

Gaps 1 to 5 built on `claude/web-catch-up` with unit and browser tests; browser evidence at 320, 390, 768 and 1440px in
English and Spanish, with keyboard focus, reduced motion and large text; an independent strict review by a fresh
subagent that sees only the code and this plan, with its findings fixed or answered; commits on the branch, not pushed;
and a report of what was tested and what wasn't.

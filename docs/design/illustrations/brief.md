# NEVORA illustration brief (adopted, December 7, 2026)

Status: adopted. Jose approved the pilot style on December 7, 2026 ("Yes, draw the set"), then adopted it the same day after
seeing it in the app ("this gives such a clean and unique look to the app"). Ten drawings exist (two quiet empty-state drawings added the same
evening); eight are in the iPhone app. The web app's six thin line drawings move to this set next.

## Why

Apps like Hinge and Gusto mark a few calm or happy moments with one consistent drawing style. Those moments feel
human, and the rest of the app stays plain. NEVORA's web app already has six thin line drawings (empty schedule, all
caught up, payday, open shift, offline, setup checklist), and the iPhone app has none. This brief sets one richer
style for both.

## Where illustrations go (about 8 moments)

| Moment | Who | EN title | ES title |
|---|---|---|---|
| Empty schedule week | Employee | No shifts this week | No tienes turnos esta semana |
| Inbox clear (verified empty) | Both | You're all caught up | Estás al día |
| Hours approved (after the server confirms) | Employee | Your hours are approved | Tus horas están aprobadas |
| Time off approved (after the server confirms) | Employee | Your time off is approved | Tu tiempo libre está aprobado |
| No open shifts | Employee | No open shifts right now | No hay turnos disponibles ahora |
| Offline | Both | You're offline | No tienes conexión |
| First setup | Owner | Set up your team | Prepara tu equipo |
| Trial ended | Owner | Your trial has ended | Tu prueba terminó |

The final titles follow `docs/design/voice.md` and the string catalog. This table only names the moments.

## Never

- On Home (an approved rule), or on screens where people do their work: schedule editing, timecards, clock-in, and a
  requests list that has requests in it. An empty list may show its moment; a list with items never does.
- A "success" picture before the server confirms the action. Loading and errors never show a success or "all clear"
  drawing.
- Words, numbers, logos or brand marks inside a drawing. Text stays real text, so Spanish and Dynamic Type work.
- More than one drawing on a screen.

## Style

- **Line:** one ink line, `#111517`, about 2.2 pt at the 240 × 200 artboard, round caps and joins. Lines wobble a
  little, like a fine pen, and never look geometric.
- **Texture:** a light speckle of small dots inside a soft wash shape behind the subject.
- **Colour:** ink, white and three fills, no gradients:
  - accent teal `#0B6E69` (on the web it follows the company colour, as the current drawings do)
  - wash `#E8F3F1` (teal50)
  - warm blush `#F6DCD5`, a soft tint of NEVORA's coral `#FF6B5E`
- **Subjects:** small-business work in Puerto Rico (cafés, restaurants, shops): aprons, cups, a cat asleep on the
  counter, people in work clothes with a range of skin tones and hair. Warm and a little playful, never cute or silly.
- **Composition:** one subject, centred on the wash, with lots of air. It reads at 160 pt wide.

## Accessibility and motion

- Decorative: VoiceOver skips them (`accessibilityHidden`), and the title beside them says what's true.
- At accessibility text sizes the drawing shrinks to 96 pt or hides, so the title and action stay on the first
  screen.
- Increased Contrast drops the wash and the speckle.
- Entrance: fade and rise 8 pt over 0.4 s, once, when the moment appears (`Moment` in `Illustration.swift`, Dec 7). None
  under Reduce Motion.

## Files and licensing

- The SVG is the source. The iPhone asset catalog uses the same SVG (Preserve Vector Data). The web uses it inline,
  with the accent set to `currentColor`.
- Claude drew the pilot pieces as original SVG, so no licence questions apply. Canva is for mood boards only. Any
  Canva or AI-generated art needs a licence check first and an entry in `public/assets/manifest.json`.

## The set

`svg/` holds the ten drawings and `svg/hc/` their Increased Contrast versions (no wash, no speckle). `make.py`
(with `more.py` and `extra.py`) draws them: `python3 -I make.py svg` from this folder. The iPhone asset catalog copies them into
`App/Assets.xcassets/Illustrations/`, one imageset each, with the contrast file as the high-contrast appearance.

| Drawing | Shows | In the iPhone app |
|---|---|---|
| `empty-week` | A cat asleep on a folded apron | Employee Schedule, a published week with no shifts. It takes the day list's place |
| `all-caught-up` | Coffee on its saucer, a pastry, a sprig | Inbox (Unread, empty) and Owner Requests (nothing waiting) |
| `paused` | A café table with its chair up, the lamp off, a moon | The paused screen (trial ended, payment failed, plan cancelled) |
| `first-setup` | A shopfront with an awning and a blank sign | Owner signup, while the company is set up |
| `hours-approved` | A worker in an apron cheering, confetti | Not yet: no screen confirms approved hours |
| `time-off-approved` | A beach chair, umbrella and sun hat | Not yet: no full-panel approval moment |
| `nothing-yet` | A counter bell nobody has rung, a plant, a folded napkin | Notifications (All, empty): no notifications yet |
| `nothing-waiting` | An empty kitchen ticket rail, finished tickets on the spike | Employee Requests (Waiting, empty, no coworker swap waiting) |
| `no-open-shifts` | A clipboard with blank lines and a pencil | Not yet: no open-shifts screen on iPhone |
| `offline` | A plug pulled from its socket | "Can't reach NEVORA" at launch (a saved session, no answer), and Schedule, Inbox and Owner Requests when nothing loaded yet. Other screens keep the plain panel |

`Moment` (App/Design/Illustration.swift) is the full-panel layout: drawing, title, one sentence, at most one action.
`LoadProblem(drawing: true)` is the offline moment; only screens that already have a moment turn it on, so a screen
never shows two drawings.
`pilot.html` shows the first three on iPhone screens in English and Spanish.

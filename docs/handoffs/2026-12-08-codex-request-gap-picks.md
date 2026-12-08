# Request to Codex: Jose's picks from the product gap report (December 8, 2026)

Status: Owner time changes implemented on the Codex branch; combined Development acceptance open. Offline Clocker backend and encrypted journal checked locally. Items 2–9 remain open until the remaining work below is verified. See [contracts for Claude](2026-12-08-codex-gap-picks-contracts.md). Jose approved every item below on December 8, 2026, unless an item says it waits on him. Codex: update
this Status line and each item's status when done.

Source: GitHub JoseK0514/NEVORA, branch ios-nevora at 74d29db70 (iPhone CI run 48088679451). Work on your own branch
from that SHA. Paths below are relative to the repo root. Background: reports/NEVORA product gap analysis.md (in the
ios-employee-swiftui worktree) and the map Claude made of what exists today, summarised under each item.

Jose's goal: every item works and is tested on the iPhone app, the web on desktop and the web on a phone. You own the
server, the data and hosting. Claude owns every screen on all three surfaces and the copy (English and Puerto Rico
Spanish), and writes the UI tests. For each item, send Claude the endpoint contract (request, response, refusal
states) before you build it, so the screens can be built against a stand-in at the same time.

Release sequence (unchanged policy): build and verify on Development with fictional data, Claude and Jose test the
combined backend and UI there (iPhone, desktop web, phone web), then the exact verified release goes to main only after
Jose approves. This request doesn't authorise a main merge, a production deploy, production data or credentials, new
paid services, live charges or weaker security.

## 1. The Owner's own changes take effect at once (approved)

Today a request about the Owner can only be decided by someone else, so in a company with one Owner and no Manager it
can never be decided. Jose's rule: the Owner has no one above them.

- When the person is an Owner, their own time off, hours fix (time correction), timecard approval and open-punch close
  are recorded as decided at the moment they're made, by that Owner. No waiting state, no reviewer.
- Keep the record: reviewed_by and reviewed_at are the Owner; the event ledgers carry the Owner as actor with a clear
  "own change" marker, and owner/history shows it. With two Owners, each one's own changes still apply at once and
  appear in history for the other.
- Employees, Leads and Managers keep today's rules (someone above decides; a Manager's own time off goes to an Owner).
- Where it's enforced today: src/lib/workforce/leave-authority.server.ts:45 and db/migrations/0072 (time off);
  0018_timecards.sql:93 and src/lib/timecards/service.ts:260; 0016:398 and 0058:312 plus
  src/lib/time-corrections/service.ts (time fixes); 0057 and src/lib/management-close/service.server.ts:76 (punch
  close); src/lib/native-api/owner-timecards.server.ts:80 and owner.ts:78-88 (native pre-checks). Please also confirm
  an Owner's own swap or can't-work can't dead-end.
- Native: the Owner's own time off returns a decided state (not Waiting); /owner/timecards/fix accepts the Owner's own
  time.

Backend status: own time off, hours corrections, timecard approvals and managed punch closes are recorded immediately through migration `0106_owner_own_time_changes.sql`. The branch preserves the separate finalization command and prints the Owner decision marker in the history data. The web and native UI still need integration on Development.

Swap and can't-work finding: the existing self-service command and terms paths admit Employees and Leads. Owner managers can process a valid existing case under the usual consent and scope rules. No new Owner swap or can't-work request can enter that queue through those paths today. Owner Cover has a separate schedule release path. Opening self-service shift-change submission to Owners needs a contract for both the initiating and receiving roles and is still open.

## 2. Clocker keeps recording during an outage (approved by Jose today)

Today the tablet saves a punch only after NEVORA confirmed the person, and refuses while offline ("No connection.
Wait for it to return..."). This is direction item B6, "Offline Clocker punches with two honest states".

Requirements:
- An enrolled tablet can take a punch while offline. It saves the punch durably (the IndexedDB journal already exists:
  src/lib/clocker/recovery-journal*.ts) with the tablet's time, the command ID and the person, and says the punch is
  saved on this tablet and will be sent.
- Back online, it sends every saved punch once (command IDs already make retries safe). NEVORA records both the tablet
  time and the time it arrived, and labels it "recorded offline" everywhere hours are shown or exported.
- Big gaps go to the Owner to check instead of being applied silently: a tablet clock that disagrees with NEVORA, a
  long delay before it arrived, or a punch that conflicts with the person's state. Please propose the thresholds.
- Offline identity: the PIN check has to work without NEVORA. Please propose how (for example a per-location verifier
  cached on the enrolled tablet), with local lockout after failed tries, nothing readable at rest, and a maximum offline
  window after which the tablet stops accepting punches. Photos are not taken offline.
- Send Claude the states and contract first; Claude does the Clocker screens and copy for both states.
- Prove persistence on a real iPad (Safari and the installed web app), including a reload and a restart while offline
  (open item U-03 from the Dec 3 audit).
- Lawyer item: how long offline punch logs must be kept in Puerto Rico. Keep at least 3 years until confirmed.

Backend status: migration `0107_clocker_offline_receipts.sql` and the signed device-bound capture grant are on the Codex branch. The journal stores encrypted commands and PIN verification material, and the backend accepts an exact-once outcome for each command ID. The signed grant and local PIN verifier are created after the person's successful online PIN check at that location. A restarted browser cannot prove continuous clock time, so its punches go to Owner review. The proposal uses 12 hours for capture authority, five failed PIN tries until re-verification online, five minutes of clock drift, and four hours of delivery delay. Timecard and export data retain provenance. Fixed-format RUN import files keep their existing column contract. These records have no automated deletion.

Local evidence: owned PostgreSQL Clocker tests and a Chromium/WebKit journal fixture verified save, reload, lost-response reconciliation, and persisted lockout. The actual Clocker screens, offline page loading, Owner review completion, and real iPad Safari and home-screen restart checks remain open. Leave `NEVORA_CLOCKER_OFFLINE_ENABLED` disabled until the combined Development flow is tested.

## 3. Push notifications (approved; sending waits on Jose)

Built: device registration, APNs and FCM senders, the worker, the iPhone extension. Off: first release turns
registration and the notification core off (src/lib/native-push/config.ts:17, notifications/runtime-config.ts:49), and
nothing runs the native worker on a schedule (vercel.json has no crons).
- Let push run in the first-release profile, add a scheduled run for the native worker, and set the Development env
  (sandbox APNs, test delivery limited to fictional accounts).
- Every message says what changed, in the person's language, and opens the right screen.
- Waits on Jose: the APNs key from his Apple developer account, and his OK on the first send to a real device.

## 4. Open shifts, with Owner confirmation on iPhone (approved)

Web only today (/api/open-shifts, src/lib/data/open-shifts.server.ts), blocked in first release, no native endpoint.
- Allow open shifts in the first-release profile; add native endpoints for the Owner (post, withdraw, see claims,
  confirm) and the Employee (see and claim).
- The iPhone says to confirm open shifts "on the web" when publishing (native maps OpenShiftOwnerConfirmationError to
  OPEN_SHIFT_CONFIRMATION). Please confirm whether an Owner's publish from the phone can ever hit that error; Claude
  will change the iPhone side to confirm in the app.

## 5. Team Updates with "Got it" (approved; turning on waits on Jose's D04 decision)

Built: communications tables with acknowledgement (0024), web endpoints. Off three ways: first release, the updates
module, and the D04 development guard. No native endpoint.
- Build native endpoints (Owner: write, send to everyone or a location, see who confirmed; Employee: read, "Got it").
  One-way only, no replies or chat.
- Keep the D04 guard until Jose decides how long messages are kept. Claude will bring him a recommendation.

## 6. "Fill the week" on iPhone (approved)

generateWeekDraft (src/lib/data/schedule-generation.ts:78, modes BUILD_WEEK and FILL_GAPS_ONLY) is refused in first
release (src/app/app/schedule/generation-actions.ts:59,80) and has no native endpoint.
- Allow it in first release and add a native endpoint that returns a draft the Owner reviews before publishing. It
  never publishes by itself.

## 7. Opening and closing checklists (approved)

Staff tasks exist (0061_staff_tasks.sql, /api/staff-tasks/...) with no screens anywhere and blocked in first release.
- Allow them in first release; add native endpoints (Owner: make templates for opening and closing, see what's done;
  Employee: today's list for their shift, check items). Claude builds the screens on all three surfaces.

## 8. Clocker setup from the Owner's phone (approved)

Today the Owner registers a tablet only at /app/settings/clocker (10-minute one-use code shown as a QR).
- Add a native endpoint that issues the same enrollment code for a location, so the iPhone can show the QR. Same
  limits: 10 minutes, one use, Owner only.

## 9. Small fixes (approved)

- Calendar feed: the token sits in the URL path (/api/calendar/{token}/schedule.ics), so hosting logs record it. Move
  it out of the logged path or make logged URLs safe; keep existing subscriptions working or give people a way to
  renew.
- Paid-time export language (G98): already fixed by dbc8f8540. Claude will close the stale ledger entry.
- Web shell offline clicks: Claude's (UI). Claude will make sidebar and tab links hold the click while offline and
  show the offline page without needing push enrollment.

## Order

1 and 2 first (they're about trust in hours), then 4, 6 and 8, then 3 when Jose has the key, 7, and 5 once D04 is
decided. Send Claude each contract as soon as it's settled.

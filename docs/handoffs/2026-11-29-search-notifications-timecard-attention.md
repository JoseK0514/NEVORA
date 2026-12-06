# Owner search, inbox links and current timecard issues

Local release only; no push, deployment or production mutation. Jose delegated these UI corrections to staffing. Existing executive approval exception for this bounded release work applies. Development remains the acceptance line; promotion requires Jose's separate approval.

## Changes

- `b282cc7a0`: retire finder reads on offline/session-end/unmount. A late response cannot repopulate private results; recovery starts a fresh read. No authority guards changed.
- `20c24d6fc`: expose **Needs attention** on desktop Timecards using its existing actual-issue predicate. In an open period **In progress** excludes those exceptions; legitimate unfinished work and no-time rows retain their meanings. Closed-period review/finalization and approval guards remain intact. Phone already has the **Attention** filter.
- `20c24d6fc`: **Copy previous week** search now opens **Fill the week**, with **Copy last week** selected, instead of outdated directions to More. Valid week/location/day/view context survives; unrelated operation parameters do not. Nothing is copied until explicit submission through the existing guarded action.
- `4a4dd833a`: return focus after closing that native modal. Browser evidence found focusing the still-inert opener before removing the modal had failed.

## Evidence and reproducible invocations

Evidence roots:

- `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/search-notifications-final`
- `/Users/josek0514/.codex/nevora-evidence/release-ready-20261129/timecard-attention-final`

Actual shared fictional app: `http://127.0.0.1:57010`; independent Chromium contexts, 1440×1000 and 390×1000. The user's visible tab was not operated. Each bounded browser process ran through `live-owner-review/owner-audit/one-browser.py node <absolute script>`. Application mirror hashes are in `timecard-attention-final/sync-final.json`.

| Scenario | Observable | Artifact |
| --- | --- | --- |
| Search empty/failure | Empty query result distinct from503 unavailable; no private options on failed read | `search-notifications-final/live-states.json` |
| Person and task search | Alexandra Rivera opens her exact employee profile; approve-time-off query opens actual Time off requests; Back restores query | `search-notifications-final/live.json` |
| Search and bell keyboard | Escape/Close restore their trigger focus, actual empty bell reads Nothing new | `search-notifications-final/live.json` |
| Delayed finder completion after retirement | Eight Chromium/WebKit desktop/phone component cases pass; offline cannot restore private people, session end prevents reopening, reconnect reads afresh | `search-notifications-final/lifetime-final/report.json`; original red `lifetime-red-correct-event/report.json` |
| Preview resize, keyboard, retry | Actual hydrated preview component; no resize writes; busy retry deduplicated; focus and viewport bounds hold in both engines | `search-notifications-final/notification-component.json` |
| Intercepted unread/failure recovery |503 retries into synthetic unread row; unknown notice correctly rejects then returns to inbox. This is interception, **not** persisted-notification evidence | `search-notifications-final/notification-states.json` |
| Copy workflow | One selected-copy modal at both widths; validated week/day/view retained; Close focus restored; no mutation requests | `timecard-attention-final/copy-live.json`, `copy-1440.png`, `copy-390.png` |
| Copy focus red | Both widths fail opener focus before correction | `timecard-attention-final/copy-live-red-focus.json` |
| Open-period issue classification | Exception is discoverable; ordinary ongoing work separate; no-time distinct; no approval command | `timecard-attention-final/red.log`, `final-unit-after-focus.log` |

Unit invocation on detached candidate `e3453d80f`:

```
npm test -- src/components/timecards.batch.test.tsx src/components/timecards.employee-unchanged.test.tsx src/components/timecards-copy.test.ts src/lib/finder.test.ts src/components/command-finder.test.ts src/components/command-finder.portal.test.tsx src/app/app/schedule/page.test.tsx
npx tsc --noEmit
```

167 tests passed, zero failures; final TypeScript exit0. Logs `final-unit-after-focus.log`, `typecheck-after-focus.log`, explicit exit receipt `checks.json`. Earlier search/destination suites are separately captured in `unit.log` and `destination-unit.log`; do not sum overlapping tests.

## Limits and controls

No individual task-record search index was added: people results open the named person, action results open the relevant workflow. Existing role/module restrictions and historical request destinations remain enforced. No approvals, schedule copies, real notifications, email or push deliveries were sent. POST `/api/timecards` and `/api/compensation/labor-cost` are existing read endpoints; the read-only browser driver records other POSTs as forbidden. Earlier driver mistakes (incorrect phone name, counting hidden responsive duplicates, treating POST reads as writes) and an initial navigation-load timeout remain in the evidence instead of being represented as product failures.

Real browser language is English; EN/ES copy and lookup contracts are unit-tested. This is local fictional browser qualification, not physical iPhone or hosted-production evidence. Rams was not called: parent confirmed included15/15 quota exhausted with zero purchased/available calls and prohibited duplicate/paid review. Existing palette/font/icon system retained; screenshots were inspected locally.

## Actual timecard filter and inspector receipt

`timecard-attention-final/live.json` passes both1440 and390. Each shows exactly three visible Missing shift time rows. Keyboard Enter opens Alexandra Rivera’s actual Timecard inspector, which states that a published shift needs review and offers Request time correction. It has zero enabled Approve controls; desktop In progress0 displays No timecards in progress. No page errors or mutation requests. Screenshots `attention-1440.png` and `attention-390.png` were inspected. Machine-readable audit receipt: `live-owner-review/owner-audit/staffing-search-timecard-ledger.json`.

## Genuine persisted inbox receipt

`search-notifications-final/persisted-inbox-final/report.json` passes1440 and390 with no errors on pinned detached `bd79fc5c1` (notification code unchanged by the later timecard/copy commits). The existing `createTimeOffRequest` production service, using a fixture-issued employee proof, created a request and its ordinary collection seed. The driver waited until the **actual five-minute due_at**, then ran canonical `runReminders` with the existing owned-device fixture config: feature enabled, delivery and test delivery disabled, no provider constructed. No notification row was manually inserted.

The resulting persisted MANAGER_REVIEW summary belonged to QAOWNER. Its preview left `read_at` null. Owner followed See all, clicked the notice, received readPOST200, and reached `/app/requests?tab=pending&requestId=53b2d1fb-fef4-4517-bad5-ecabbf9ba509#request-53b2d1fb-fef4-4517-bad5-ecabbf9ba509`, with actual Notice Employee request content. DB `read_at` became `2026-11-30T00:42:49.150Z`; Back retained it. Phone opened the **same already-read notice**, reached the same request and retained the same timestamp. The phone screenshot named `unread-390.png` is an inbox screenshot of that already-read item, not a second unread-state claim.

Reproduction from `team-settings-source`:

```
PUSH_ENVIRONMENT=test PUSH_FEATURE_ENABLED=false PUSH_DELIVERY_ENABLED=false PUSH_TEST_DELIVERY_ENABLED=false NEVORA_TEST_PG_BIN=/Users/josek0514/.codex/nevora-evidence/20261126-first-release-ui/claude-audit/pgxml/install/bin node .omo/evidence/search-notifications/owned-persisted.mjs remediation
```

The wrapper and driver are retained under that source’s ignored `.omo/evidence/search-notifications/`; final log `persisted-inbox-final.log`. Actual screenshots `persisted-inbox-final/destination-{1440,390}.png`. Owned runtime receipt `persisted-inbox-final/owned-next-Sk1ek5/ownership.json`: closed, sourceVerified and mirrorVerified true; its build cache released. Wrapper confirms the owned PostgreSQL cluster stopped and removed. Shared57010 remains running.

Earlier attempts are preserved: raw seed correctly invisible before collection; first collector configuration was disabled until the canonical fixture supplied its required fictional key/origin config; one completed desktop path failed a driver Date-reference comparison, corrected to structural timestamp equality before the full final replay. None is claimed as a product defect or passing scenario.


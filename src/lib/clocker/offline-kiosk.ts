import type { BreakSelection, BreakType } from './break-types';
import type { OfflineCaptureGrant } from './offline-journal.browser';
import type { OfflinePunchCommand } from './offline-contract';
import type { PunchAction, PunchExpected } from './punch-types';

/** What the offline Clocker shows for one person (Dec 8, 2026; Codex contract "Clocker during outages"): their state as
 * the grant's snapshot left it, moved on by each punch already saved on this tablet, and what they can do next. Presentation
 * and command shape only: the server decides at sync, and a disagreement goes to the Owner's review. */
export type OfflineState = {
  status: 'out' | 'in' | 'break';
  /** When the shift (or break) began, when the tablet knows it: the snapshot's time, or a punch saved here. */
  since: string | null;
  revision: number;
  /** The last saved punch on this tablet in the chain, if any. */
  tail: string | null;
  entryId: string | null; entryVersion: number | null;
  breakId: string | null; breakVersion: number | null;
};

type Saved = Pick<OfflinePunchCommand, 'commandId' | 'action' | 'tabletRecordedAt'>;

export function offlineState(capture: Pick<OfflineCaptureGrant, 'snapshot'>, pending: readonly Saved[]): OfflineState {
  const s = capture.snapshot;
  let state: OfflineState = {
    status: s.entry ? s.entry.status === 'ON_BREAK' || s.break ? 'break' : 'in' : 'out',
    since: s.break?.breakStartAt ?? s.entry?.clockInAt ?? null,
    revision: s.revision, tail: null,
    entryId: s.entry?.id ?? null, entryVersion: s.entry?.version ?? null,
    breakId: s.break?.id ?? null, breakVersion: s.break?.version ?? null,
  };
  for (const saved of pending) {
    // A saved punch's entry and break IDs exist only once it syncs. The server replaces these stand-ins with the IDs from
    // the previous punch's receipt (migration 0107, previous_command_id), so the stand-in is that punch's own command ID.
    const ref = saved.commandId;
    const next = { ...state, revision: state.revision + 1, tail: ref };
    if (saved.action === 'CLOCK_IN') state = { ...next, status: 'in', since: saved.tabletRecordedAt, entryId: ref, entryVersion: 1, breakId: null, breakVersion: null };
    else if (saved.action === 'START_BREAK') state = { ...next, status: 'break', since: saved.tabletRecordedAt, breakId: ref, breakVersion: 1 };
    else if (saved.action === 'END_BREAK') state = { ...next, status: 'in', since: state.status === 'break' ? null : state.since, breakId: null, breakVersion: null };
    else state = { ...next, status: 'out', since: null, entryId: null, entryVersion: null, breakId: null, breakVersion: null };
  }
  return state;
}

/** The actions for a state. A break needs an active break type, as online. */
export function offlineActions(state: OfflineState, breakTypes: readonly BreakType[]): PunchAction[] {
  if (state.status === 'out') return ['CLOCK_IN'];
  if (state.status === 'break') return ['END_BREAK'];
  return breakTypes.some(type => type.active) ? ['START_BREAK', 'CLOCK_OUT'] : ['CLOCK_OUT'];
}

/** The command the journal saves (it adds the tablet time, the elapsed time and the chain). */
export function offlineCommand(action: PunchAction, state: OfflineState, commandId: string, breakType?: BreakSelection):
  Omit<OfflinePunchCommand, 'tabletRecordedAt' | 'elapsedSinceGrantMs' | 'previousCommandId'> {
  const expected: PunchExpected = {
    revision: state.revision,
    timeEntryId: state.entryId, timeEntryVersion: state.entryVersion,
    breakEntryId: state.breakId, breakEntryVersion: state.breakVersion,
  };
  return { commandId, action, expected, ...(action === 'START_BREAK' && breakType ? { breakType: { id: breakType.id, version: breakType.version } } : {}) };
}

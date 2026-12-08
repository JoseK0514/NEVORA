import { describe, expect, it } from '@rstest/core';
import { parseOfflineInput } from './offline-contract';
import { offlineActions, offlineCommand, offlineState } from './offline-kiosk';
import type { BreakType } from './break-types';
import type { PunchSnapshot } from './punch-types';

const rest: BreakType = { id: 'rest-1', version: 2, name: 'Rest', category: 'REST', targetMinutes: 10, active: true };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const off: PunchSnapshot = { revision: 4, entry: null, break: null };
const working: PunchSnapshot = { revision: 9, entry: { id: 'entry-1', locationId: 'loc-1', clockInAt: '2026-12-08T13:00:00.000Z', status: 'CLOCKED_IN', version: 3 }, break: null };
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 8, 14, minutes)).toISOString();

/** The journal's own check: what it would save must parse as a sync command. */
function parses(command: ReturnType<typeof offlineCommand>, previous: string | null, tabletAt: string) {
  return parseOfflineInput({ operation: 'sync', grant: 'g', command: { ...command, tabletRecordedAt: tabletAt, elapsedSinceGrantMs: 1000, previousCommandId: previous } });
}

describe('the offline Clocker’s state and commands (Dec 8, 2026)', () => {
  it('starts from the grant’s snapshot', () => {
    expect(offlineState({ snapshot: off }, [])).toMatchObject({ status: 'out', revision: 4, since: null });
    expect(offlineState({ snapshot: working }, [])).toMatchObject({ status: 'in', since: working.entry!.clockInAt, entryId: 'entry-1', entryVersion: 3 });
  });

  it('offers what the state allows, and a break only with an active break type', () => {
    expect(offlineActions(offlineState({ snapshot: off }, []), [rest])).toEqual(['CLOCK_IN']);
    expect(offlineActions(offlineState({ snapshot: working }, []), [rest])).toEqual(['START_BREAK', 'CLOCK_OUT']);
    expect(offlineActions(offlineState({ snapshot: working }, []), [{ ...rest, active: false }])).toEqual(['CLOCK_OUT']);
  });

  it('chains a whole shift saved on the tablet, each command parsing as the server expects', () => {
    const saved: { commandId: string; action: 'CLOCK_IN' | 'START_BREAK' | 'END_BREAK' | 'CLOCK_OUT'; tabletRecordedAt: string }[] = [];
    const steps = [['CLOCK_IN', rest], ['START_BREAK', rest], ['END_BREAK', rest], ['CLOCK_OUT', rest]] as const;
    steps.forEach(([action], index) => {
      const state = offlineState({ snapshot: off }, saved);
      expect(offlineActions(state, [rest])).toContain(action);
      const command = offlineCommand(action, state, id(index + 1), action === 'START_BREAK' ? { id: rest.id, version: rest.version } : undefined);
      expect(command.expected.revision).toBe(4 + index);
      const parsed = parses(command, state.tail, at(index * 10));
      expect(parsed?.operation).toBe('sync');
      saved.push({ commandId: command.commandId, action, tabletRecordedAt: at(index * 10) });
    });
    expect(offlineState({ snapshot: off }, saved)).toMatchObject({ status: 'out', revision: 8, tail: id(4) });
  });

  it('keeps the real entry for a first punch, and the previous punch as the stand-in after it', () => {
    const first = offlineCommand('CLOCK_OUT', offlineState({ snapshot: working }, []), id(1));
    expect(first.expected).toEqual({ revision: 9, timeEntryId: 'entry-1', timeEntryVersion: 3, breakEntryId: null, breakEntryVersion: null });
    const state = offlineState({ snapshot: off }, [{ commandId: id(7), action: 'CLOCK_IN', tabletRecordedAt: at(0) }]);
    expect(offlineCommand('CLOCK_OUT', state, id(8)).expected).toEqual({ revision: 5, timeEntryId: id(7), timeEntryVersion: 1, breakEntryId: null, breakEntryVersion: null });
  });

  it('shows a break that started on the tablet as the time to count from', () => {
    const state = offlineState({ snapshot: working }, [{ commandId: id(2), action: 'START_BREAK', tabletRecordedAt: at(30) }]);
    expect(state).toMatchObject({ status: 'break', since: at(30) });
    expect(offlineActions(state, [rest])).toEqual(['END_BREAK']);
  });
});

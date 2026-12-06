export class WorkspaceUnavailableError extends Error {
  constructor() { super('Workspace configuration is unavailable.'); }
}

export class WorkspaceInactiveError extends WorkspaceUnavailableError {}

export type WorkspaceTimeZoneShift = {
  id: string; date: string; startTime: string; endTime: string;
  week: string; locationId: string; location: string; employee: string; editable: boolean;
};
export class WorkspaceTimeZoneShiftsError extends Error {
  constructor(readonly shifts: WorkspaceTimeZoneShift[], readonly count: number) {
    super('Published shifts need attention before the business time zone can change.');
  }
}

/** A calendar month in the signed-in company's timezone, used only to select history. */
export function isEmployeeActivityMonth(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(value);
}

export type ActivityPeriod = { month: string; timeZone: string };

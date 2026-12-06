/** Wave 2 (Jose, Dec 2, 2026; review finding 15, verifier's correction c): Add employee suggests the next Employee ID
 * only when every existing ID is a number ("7", "10482", "0042"). One ID with letters ("DM-01", "OWNER-1"), or no IDs at
 * all, means no suggestion: the field stays blank, as before. The suggestion is one more than the largest number, kept at
 * the same width when the IDs are zero-padded ("0042" then "0043"). The field stays editable and the server still
 * refuses an ID that is taken, so a suggestion can never replace that check. */
export function suggestNextEmployeeId(ids: readonly string[]): string | undefined {
  const numbers = ids.map(id => id.trim());
  if (!numbers.length || numbers.some(id => !/^\d{1,15}$/.test(id))) return undefined;
  const largest = numbers.reduce((max, id) => Number(id) > Number(max) ? id : max);
  const next = Number(largest) + 1;
  if (!Number.isSafeInteger(next)) return undefined;
  // Zero-padded IDs keep their width ("0099" then "0100"); a number that outgrows it simply gets longer.
  const width = numbers.every(id => id.length === numbers[0].length) && numbers.some(id => id.length > 1 && id.startsWith("0")) ? numbers[0].length : 0;
  return String(next).padStart(width, "0");
}

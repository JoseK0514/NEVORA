/** Week by shift (Jose, Nov 29, 2026). The model moved to src/lib/scheduling/shift-board.ts (Dec 2, 2026) so the
 * server's open-shift rule builds the same board the Schedule draws; this path keeps the page's imports. */
export { buildShiftBoard, dayOfWeek, UNCOVERED_NOTE_MINUTES } from "@/lib/scheduling/shift-board";
export type { BoardCell, BoardLocation, BoardPerson, BoardRow, BoardShift, OpenSeat, ShiftBoard, UncoveredStretch } from "@/lib/scheduling/shift-board";

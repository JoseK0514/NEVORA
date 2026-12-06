import {expect, it} from '@rstest/core';
import {backOverlapsTools} from './back-fit';

const rect = (left: number, right: number, top = 4, bottom = 48) => ({left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({})}) as DOMRect;

it('moves the back control only when it reaches the header tools on their row', () => {
  const tools = rect(170, 308, 8, 52);
  // 320 px at standard text: "Schedule" ends well before Search.
  expect(backOverlapsTools(rect(14, 132), tools)).toBe(false);
  // 320 px at 200% text: the label runs under Search (Codex review of 36042a715).
  expect(backOverlapsTools(rect(14, 194), tools)).toBe(true);
  // Within the 4 px gap counts as touching.
  expect(backOverlapsTools(rect(14, 167), tools)).toBe(true);
  // Already on its own row below the tools.
  expect(backOverlapsTools(rect(14, 194, 60, 104), tools)).toBe(false);
  // Hidden tools (desktop) never move it.
  expect(backOverlapsTools(rect(14, 194), rect(0, 0, 0, 0))).toBe(false);
});

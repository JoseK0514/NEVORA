import { normalizePhoneNumber } from "@/lib/phone";

/** A ten-digit phone as the boards show it: "(787) 555-0142". Anything else is shown as stored. */
export function phoneDisplay(value: string | null | undefined) {
  if (!value) return "";
  const normal = normalizePhoneNumber(value);
  if (!normal) return value;
  const [area, prefix, line] = normal.split("-");
  return `(${area}) ${prefix}-${line}`;
}

/** Formats a phone while it's typed: "(787) 555-0142". The saved value is normalized by the form's command. */
export function phoneTyping(value: string) {
  const raw = value.replace(/\D/g, "");
  const digits = raw.length === 11 && raw.startsWith("1") ? raw.slice(1) : raw.slice(0, 10);
  if (digits.length === 0) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** Keep separator deletion useful without treating a paste/autofill as Backspace. */
export function phoneInput(next: string, previous: string, inputType = '') {
  return phoneEdit(next, previous, inputType).value;
}

const digitsOf = (value: string) => value.replace(/\D/g, '');

/** Owner Profile inspection (Dec 1, 2026): one edit of the formatted field, with where the caret belongs afterwards (as a
 * count of digits before it), so typing or deleting in the middle of a number edits there instead of at the end.
 * Backspace (or Delete) over a separator removes the digit beside the caret, not the last digit. */
export function phoneEdit(next: string, previous: string, inputType = '', caret?: number | null) {
  const at = caret ?? next.length;
  let raw = digitsOf(next), before = digitsOf(next.slice(0, at)).length;
  const separatorOnly = inputType.startsWith('delete') && next.length < previous.length && raw === digitsOf(previous);
  if (separatorOnly) {
    if (caret == null) { raw = raw.slice(0, -1); before = raw.length; }
    else if (inputType === 'deleteContentForward') raw = raw.slice(0, before) + raw.slice(before + 1);
    else if (before > 0) { raw = raw.slice(0, before - 1) + raw.slice(before); before -= 1; }
  }
  const value = phoneTyping(raw);
  return { value, digitsBefore: Math.min(before, digitsOf(value).length) };
}

/** The caret position in a formatted phone just after its `digits`-th digit ("(787) 5|55-0142" for 4). */
export function phoneCaret(value: string, digits: number) {
  if (digits <= 0) return value.startsWith('(') ? 1 : 0;
  let seen = 0;
  for (let index = 0; index < value.length; index++) if (/\d/.test(value[index]) && ++seen === digits) return index + 1;
  return value.length;
}

/** True for a four-digit PIN anyone could guess on a shared tablet: one digit four times (1111), or four digits that run
 * up or down by one (1234, 4321). Wrapping runs such as 8901 are allowed. */
export function guessablePin(pin: string): boolean {
  if (!/^[0-9]{4}$/.test(pin)) return false;
  const digits = [...pin].map(Number);
  const step = digits[1] - digits[0];
  return [0, 1, -1].includes(step) && digits.every((digit, index) => index === 0 || digit - digits[index - 1] === step);
}

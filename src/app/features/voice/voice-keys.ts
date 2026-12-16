/**
 * How a key, as a `KeyboardEvent.code`, is written on a key cap: the letter or digit for those keys,
 * the code itself for any other.
 */
export function keyCapLabel(code: string): string {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1];
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
  if (digit) return digit[1];
  return code;
}

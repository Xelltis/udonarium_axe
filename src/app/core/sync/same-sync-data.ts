/**
 * Whether two values of sync data say the same. Objects and arrays are compared by what they hold, and
 * a key holding undefined is the same as a key left out, as one written and then cleared is. A number is
 * the same as the text it is written as, which is what a field it is typed in makes of it.
 */
export function sameSyncData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'number' || typeof b === 'number') {
    return (typeof a === 'string' || typeof b === 'string') && String(a) === String(b);
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((item, index) => sameSyncData(item, other[index]));
  }
  const one = a as Record<string, unknown>;
  const other = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(one), ...Object.keys(other)])) {
    if (!sameSyncData(one[key], other[key])) return false;
  }
  return true;
}

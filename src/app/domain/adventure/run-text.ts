/**
 * The readers the lists of an adventure, which are kept as text, are read by. What is missing, cannot be
 * read, or is of another kind than it ought to be reads as nothing at all.
 */

/** What a text that was written as JSON says, or null for one that says nothing. */
export function parsed(raw: unknown): unknown {
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** A value as a record, an empty one for anything else. */
export function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** A value as a list, an empty one for anything else. */
export function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The strings of a list, the empty ones left out. */
export function strings(value: unknown): string[] {
  return listOf(value).filter((one): one is string => typeof one === 'string' && one !== '');
}

/** A whole number within bounds, or what it stands in for where it is none. */
export function whole(value: unknown, least: number, most: number, otherwise: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(most, Math.max(least, Math.round(value)))
    : otherwise;
}

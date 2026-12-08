/**
 * Reads the names of sheet items a room setting lists one after another: split at each comma, each
 * name trimmed, and the blank ones dropped. A name written twice is read twice; whoever reads the
 * list decides whether that matters.
 */
export function parseItemNames(written: string): string[] {
  return written
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

import type { ChatMessageTargetContext } from '@axe/domain/chat/chat-message';

/**
 * The reference a line fills in with how many pieces it goes to, as `:MP-{対象数}*2` pays for an area
 * spell by the pieces it reaches: every piece the line is aimed at, whether it goes to them one at a
 * time or to them all at once, and none for a line aimed at nobody. A sheet or palette item of the
 * same name answers it first, as it answers any reference.
 */
export const TARGET_COUNT_REFERENCE = '対象数';

const TARGET_COUNT_PATTERN = /(?<![tTｔＴ])[{｛]\s*対象数\s*[}｝]/g;
const HOLDS_TARGET_COUNT = new RegExp(TARGET_COUNT_PATTERN.source);

/** Whether a reference, its braces taken off, is the one filled in with how many pieces the line goes to. */
export function isTargetCountReference(name: string): boolean {
  return name.trim() === TARGET_COUNT_REFERENCE;
}

/** Whether a line holds the reference to how many pieces it goes to, waiting to be filled in. */
export function holdsTargetCount(text: string): boolean {
  return HOLDS_TARGET_COUNT.test(text);
}

/**
 * Fills the references to how many pieces a line goes to, asking for the count only where the line
 * holds one. A `t{対象数}`, which reads the target's own item, and every other reference are left as
 * they are.
 */
export function fillTargetCount(text: string, count: () => number): string {
  if (!holdsTargetCount(text)) return text;
  return text.replace(TARGET_COUNT_PATTERN, String(count()));
}

/**
 * How many pieces a line goes to, read from the copies of it its aiming made: one for each piece a
 * copy goes to, as a line aimed at them one at a time and one aimed at them all at once each keep a
 * copy for every piece, and none for a line aimed at nobody or said with no copies at all.
 */
export function targetCountOf(contexts: readonly ChatMessageTargetContext[] | null | undefined): number {
  return (contexts ?? []).filter((context) => context.object != null).length;
}

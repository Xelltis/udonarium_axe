/**
 * Whom a whisper is to, written as one string: each recipient's id, apart by a space, and nothing at
 * all for a line said to everyone. A line keeps its recipients' user ids so in `to`, and a chat box
 * the cursors chosen in it, so that one recipient reads the same as it did when there could be only
 * one. Every reader of such a string goes through {@link recipientsOf}, never comparing it whole.
 */

/** The recipients written, in the order they were chosen, each once; none for a line to everyone. */
export function recipientsOf(written: string | null | undefined): string[] {
  const words = `${written ?? ''}`.trim();
  return words.length > 0 ? [...new Set(words.split(/\s+/))] : [];
}

/** Writes recipients as one string, each once, those without an id left out. */
export function writeRecipients(recipients: Iterable<string>): string {
  return recipientsOf([...recipients].join(' ')).join(' ');
}

/** The recipients written, with one more, or without it where it is one of them already. */
export function toggleRecipient(written: string, recipient: string): string {
  const chosen = recipientsOf(written);
  return writeRecipients(
    chosen.includes(recipient) ? chosen.filter((other) => other !== recipient) : [...chosen, recipient]
  );
}

/** Whether two writings name the same recipients, in whatever order. */
export function sameRecipients(one: string, other: string): boolean {
  const others = new Set(recipientsOf(other));
  const ones = recipientsOf(one);
  return ones.length === others.size && ones.every((recipient) => others.has(recipient));
}

/** The name a whisper is shown under: `speaker > listener、listener`, or the speaker's alone with nobody to name. */
export function whisperName(speaker: string, listeners: readonly string[]): string {
  return listeners.length > 0 ? `${speaker} > ${listeners.join('、')}` : speaker;
}

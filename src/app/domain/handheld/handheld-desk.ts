import type { HandheldWay } from '@axe/domain/handheld/handheld-link';

/** How long a code that nobody has read yet lets somebody in, in milliseconds. */
export const CODE_LASTS_MS = 15 * 60 * 1000;
/** How long a phone that was let in once may come back, in milliseconds: over a night of play and into the next. */
export const PASS_LASTS_MS = 24 * 60 * 60 * 1000;

/** A code handed out, and whose it has become. */
export interface HandheldRecord {
  readonly code: string;
  readonly way: HandheldWay;
  readonly name: string;
  /** The pieces that go to whoever comes in by it, for a seat of its own. */
  readonly pieces: readonly string[];
  readonly madeAt: number;
  /** The word of the phone that read it first, which alone comes in by it from then on; empty until one has. */
  readonly pass: string;
  /** The user id the phone was last here under, for a seat of its own. */
  readonly userId: string;
}

/** Why a phone is not let in: its code was read by another before it, or is none that was handed out, or no longer. */
export type HandheldRefusal = 'used' | 'unknown';

export type HandheldVerdict =
  | { readonly isLetIn: true; readonly record: HandheldRecord; readonly records: readonly HandheldRecord[] }
  | { readonly isLetIn: false; readonly reason: HandheldRefusal };

/** The codes still worth keeping: one read is kept for as long as its phone may come back, one unread while it lets in. */
export function recordsStanding(records: readonly HandheldRecord[], now: number): HandheldRecord[] {
  return records.filter(({ madeAt, pass }) => now - madeAt < (pass ? PASS_LASTS_MS : CODE_LASTS_MS));
}

/**
 * Judges a phone that says which code it read. The first to come by a code makes it its own, by a word the phone made up
 * itself, so that it is still let in where it never heard that it was; whoever comes by it after with another is not.
 */
export function judgeHandheld(
  records: readonly HandheldRecord[],
  { code, pass }: { readonly code: string; readonly pass: string },
  now: number
): HandheldVerdict {
  const standing = recordsStanding(records, now);
  const record = standing.find((one) => one.code === code);
  if (!record || !pass) return { isLetIn: false, reason: 'unknown' };
  if (record.pass && record.pass !== pass) return { isLetIn: false, reason: 'used' };
  const known = record.pass ? record : { ...record, pass, madeAt: now };
  return { isLetIn: true, record: known, records: standing.map((one) => (one === record ? known : one)) };
}

/** Reads the codes a browser has written down, leaving out what is none. */
export function readRecords(value: unknown): HandheldRecord[] {
  return (Array.isArray(value) ? value : []).flatMap((one: Partial<HandheldRecord> | null) => {
    if (typeof one?.code !== 'string' || typeof one.madeAt !== 'number') return [];
    const words = (held: unknown) => (typeof held === 'string' ? held : '');
    return [
      {
        code: one.code,
        way: one.way === 'seat' ? 'seat' : 'screen',
        name: words(one.name),
        pieces: (Array.isArray(one.pieces) ? one.pieces : []).filter((piece) => typeof piece === 'string'),
        madeAt: one.madeAt,
        pass: words(one.pass),
        userId: words(one.userId),
      } satisfies HandheldRecord,
    ];
  });
}

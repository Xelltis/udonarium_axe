/** A part as it is written to be made: its name, and what it lives by now and at most, where that is written. */
export interface WrittenPart {
  readonly name: string;
  readonly now: number | null;
  readonly max: number | null;
}

/** How many parts one line may name; what is written past that is left out. */
export const PARTS_A_LINE = 20;

/** How long the name of a part may be; what is past that is cut off. */
const NAME_LONGEST = 40;

const BETWEEN_PARTS = /[\s、，,;；]+/;
const COUNT = String.raw`([0-9０-９]{1,9})(?:[/／]([0-9０-９]{1,9}))?`;
const COUNT_ALONE = new RegExp(`^[:：=＝]?${COUNT}$`);
const NAME_AND_COUNT = new RegExp(`^(.*?)[:：=＝]?${COUNT}$`);

/**
 * Reads the parts of a creature written one after another in a line: `頭30 右腕20 尾`. A number right
 * after a name, or standing alone behind it, is what the part lives by, and `15/30` is what is left of
 * it and all of it. A name ending in a number keeps it where another number follows: `触手1 20` is
 * `触手1` with 20. A number with no name before it is passed over.
 */
export function readWrittenParts(line: string): WrittenPart[] {
  const read: { whole: string; name: string; now: number | null; max: number | null; counted: boolean }[] = [];
  for (const word of line.split(BETWEEN_PARTS)) {
    if (word.length < 1) continue;
    const alone = COUNT_ALONE.exec(word);
    if (alone) {
      const last = read.at(-1);
      if (!last || last.counted) continue;
      Object.assign(last, { name: last.whole, counted: true }, countOf(alone[1], alone[2]));
      continue;
    }
    const both = NAME_AND_COUNT.exec(word);
    const count = both ? countOf(both[2], both[3]) : { now: null, max: null };
    read.push({ whole: word, name: both ? both[1] : word, ...count, counted: false });
  }
  return read
    .map(({ name, now, max }) => ({ name: name.replace(/[:：=＝]+$/, '').slice(0, NAME_LONGEST), now, max }))
    .filter((part) => part.name.length > 0)
    .slice(0, PARTS_A_LINE);
}

function countOf(first: string, second: string | undefined): { now: number; max: number } {
  const now = Number(first.normalize('NFKC'));
  return { now, max: second === undefined ? now : Number(second.normalize('NFKC')) };
}

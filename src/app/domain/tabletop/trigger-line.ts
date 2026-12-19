/** What a line written for ground can name: the piece, the resource it changed, and how it stands. */
export interface TriggerLineValues {
  /** The piece's name, as the room is told it. */
  piece: string;
  /** The name of the resource changed, or nothing where none was. */
  resource: string;
  /** How much was taken or given back, without its sign. */
  amount: number;
  /** What was taken off the damage before it landed, or null where nothing was. */
  reduced: number | null;
  /** What the resource holds after the change, or null where none was changed. */
  left: number | null;
  /** The full the resource was written with, or null where it has none. */
  most: number | null;
}

/**
 * The words a line written for ground names what it can name by, in braces: in Japanese, as the
 * map editor shows them, and in English, for a room playing in another language.
 */
const TRIGGER_LINE_WORDS: Readonly<Record<string, keyof TriggerLineValues>> = {
  コマ: 'piece',
  piece: 'piece',
  リソース: 'resource',
  resource: 'resource',
  量: 'amount',
  amount: 'amount',
  残り: 'left',
  left: 'left',
  最大: 'most',
  max: 'most',
  軽減: 'reduced',
  reduced: 'reduced',
};

/**
 * A line written for ground with the words in braces it knows filled in: `{コマ}` the piece,
 * `{リソース}` the resource, `{量}` how much, `{軽減}` what was taken off it, `{残り}` what is left and
 * `{最大}` the full, or the same in English. A word it does not know is left as it was written, and one naming nothing, such as
 * the full of a resource that has none, is left empty.
 */
export function fillTriggerLine(line: string, values: TriggerLineValues): string {
  return line.replace(/\{([^{}]+)\}/g, (whole, word: string) => {
    const key = TRIGGER_LINE_WORDS[word.trim()];
    if (!key) return whole;
    const value = values[key];
    return value === null ? '' : String(value);
  });
}

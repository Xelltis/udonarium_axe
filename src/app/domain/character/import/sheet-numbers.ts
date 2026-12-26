import { ImportedCharacter, paletteWords, toFiniteNumber } from '@axe/domain/character/import/imported-character';
import { SheetReading, SheetRow } from '@axe/domain/character/import/sheet-layout';

/**
 * What a piece of a system carries as numbers, and what is rolled with them.
 *
 * Every key is one of the system's layout, so what a number is called can be held against the page it was read
 * from. A value the sheet leaves empty is left off the piece.
 */
export interface SheetNumbers {
  /** What is spent and won back, by its name: the key of what it stands at, or that and the key of its most. */
  readonly spent?: Readonly<Record<string, string | readonly [now: string, most: string]>>;
  /** Those of what is spent that go up as they are played with, and past where the sheet has them. */
  readonly rising?: readonly string[];
  /** What the piece is rolled with or measured by, by its name. */
  readonly values?: Readonly<Record<string, string>>;
  /** Values only some pieces have, left off where they are nought: the power of a magic nobody learnt is 0. */
  readonly some?: Readonly<Record<string, string>>;
  /** What the form writes on every sheet, though its page shows it only to those who have come to it. */
  readonly learnt?: readonly LearntFields[];
  /** The chat palette, a heading and the lines under it at a time. */
  readonly rolls?: readonly SheetRolls[];
}

/** Fields that are the character's own once one of the levels a sheet has stands at a number or over. */
export interface LearntFields {
  readonly keys: readonly string[];
  readonly levels: readonly string[];
  readonly from: number;
}

/** Lines of a chat palette under a heading, which is left out along with them where there are none. */
export interface SheetRolls {
  readonly title: string;
  readonly lines: (sheet: NumberedSheet) => string[];
}

/** A sheet with the numbers of its piece told apart. */
export interface NumberedSheet {
  /** Whether the piece has a value by this name to refer to. */
  readonly has: (name: string) => boolean;
  readonly reading: SheetReading;
}

/** A line for each of the values the piece has, written with the value's name. */
export function each(title: string, names: readonly string[], line: (name: string) => string): SheetRolls {
  return { title, lines: (sheet) => names.filter(sheet.has).map(line) };
}

/** Lines as they are, for rolls that need nothing of the sheet. */
export function plain(title: string, ...lines: readonly string[]): SheetRolls {
  return { title, lines: () => [...lines] };
}

/**
 * Lines for each thing of the list a key is a column of. A thing answers its lines, those it has no roll for as
 * an empty text; its name is written so that it stays within the words of a line.
 */
export function things(title: string, key: string, lines: (thing: SheetRow) => readonly string[]): SheetRolls {
  return {
    title,
    lines: ({ reading }) =>
      reading
        .things(key)
        .flatMap((thing) => lines({ ...thing, name: paletteWords(thing.name) }))
        .filter((line) => line !== ''),
  };
}

/** A roll and a number added to it, empty where the sheet has no number there. */
export function plus(roll: string, bonus: string): string {
  const words = bonus.replace(/^\+/, '').trim();
  if (!/^-?\d+$/.test(words)) return '';
  return words.startsWith('-') ? `${roll}${words}` : `${roll}+${words}`;
}

/** Dice as a sheet writes them, such as `5d+24`, empty for anything that is not a roll. */
export function dice(written: string): string {
  const words = written.normalize('NFKC').replace(/\s+/g, '');
  return /^\d*[dD]\d*([-+]\d+([dD]\d*)?)*$/.test(words) ? words.replace(/^[dD]/, '1d') : '';
}

/** Puts the numbers of a sheet on its piece, with the palette that rolls them. Answers the keys it took. */
export function putNumbers(character: ImportedCharacter, reading: SheetReading, numbers: SheetNumbers): Set<string> {
  const taken = new Set<string>();
  for (const [label, keys] of Object.entries(numbers.spent ?? {})) {
    const [now, most] = typeof keys === 'string' ? [keys, keys] : keys;
    const max = reading.at(most) || reading.at(now);
    if (max === '') continue;
    const value = toFiniteNumber(max.normalize('NFKC'), Number.NaN);
    if (!Number.isFinite(value)) continue;
    character.statuses.push({
      label,
      value: toFiniteNumber(reading.at(now).normalize('NFKC'), value),
      max: value,
      ...(numbers.rising?.includes(label) ? { rises: true } : {}),
    });
    [now, most].forEach((key) => taken.add(key));
  }
  for (const { keys, levels, from } of numbers.learnt ?? []) {
    if (!levels.some((level) => toFiniteNumber(reading.at(level), 0) >= from)) keys.forEach((key) => taken.add(key));
  }
  // What the sheet itself counts among what is spent is no value beside it as well.
  const spent = new Set(character.statuses.map(({ label }) => label));
  for (const [label, key] of Object.entries({ ...numbers.values, ...numbers.some })) {
    if (spent.has(label)) {
      taken.add(key);
      continue;
    }
    const value = reading.at(key).normalize('NFKC');
    if (numbers.some && label in numbers.some && (value === '' || value === '0')) taken.add(key);
    if (value === '' || (value === '0' && label in (numbers.some ?? {}))) continue;
    character.params.push({ label, value });
    taken.add(key);
  }
  const names = new Set([...character.params, ...character.statuses].map(({ label }) => label));
  const sheet: NumberedSheet = { has: (name) => names.has(name), reading };
  const blocks = (numbers.rolls ?? []).map(({ title, lines }) => [title, lines(sheet)] as const);
  character.commands = blocks
    .filter(([, lines]) => lines.length > 0)
    .flatMap(([title, lines]) => (title === '' ? lines : [`◆${title}`, ...lines]))
    .join('\n');
  return taken;
}

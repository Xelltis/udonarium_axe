/** What became of a roll, as its dice are shown to have come to it, or what it is so much of. */
export const ROLL_ENDS = ['hit', 'miss', 'crit', 'fumble', 'made', 'failed', 'harm', 'heal', 'shield'] as const;
export type RollEnd = (typeof ROLL_ENDS)[number];

/** A die of a roll shown to the room: its face, and whether it counts for nothing or is taken away. */
export interface ShownDie {
  readonly sides: number;
  readonly face: number;
  readonly as?: 'idle' | 'less';
}

/** The dice somebody rolled, shown to the room as they fall. */
export interface ShownRoll {
  /** The piece that rolled, or an empty string for one nobody is to know. */
  readonly who: string;
  /** The piece it was rolled at, or an empty string where there is none to tell of. */
  readonly at: string;
  /** Whether whoever rolled stands against the party. */
  readonly isFoe: boolean;
  readonly dice: readonly ShownDie[];
  /** What is added to the dice. */
  readonly plus: number;
  readonly total: number;
  /** What the roll had to come to, and whether that is an armour class and not a difficulty; nothing where it had to come to nothing. */
  readonly against?: number;
  readonly isArmour?: boolean;
  readonly end?: RollEnd;
  /** What so much of is dealt or given, as a message each screen puts into its own language. */
  readonly of: string;
}

/** Dice rolled for one thing, shown to every screen for a moment. */
export interface RollsShownEvent {
  /** What they are rolled for, as a message each screen puts into its own language. */
  readonly what: string;
  readonly rolls: readonly ShownRoll[];
  /** Whether they go on with the deed the dice shown last were rolled for. */
  readonly goesOn: boolean;
  /** How long the dice tumble before they come to rest, in ms; they lie there from the start where it is none. */
  readonly ms: number;
}

const MAX_ROLLS = 40;
const MAX_DICE = 60;
const MAX_WORD = 2_000;
const MAX_MS = 5_000;
const SIDES: readonly unknown[] = [4, 6, 8, 10, 12, 20];

/** Dice shown to the room as another peer sent them, or null for anything else. */
export function readRollsShown(data: unknown): RollsShownEvent | null {
  const { what, rolls, goesOn, ms } = fieldsOf(data);
  if (!isWord(what) || !Array.isArray(rolls) || !isNumber(ms) || ms < 0) return null;
  const read = rolls.slice(0, MAX_ROLLS).flatMap((one) => readRoll(one) ?? []);
  if (read.length < 1) return null;
  return { what, rolls: read, goesOn: goesOn === true, ms: Math.min(ms, MAX_MS) };
}

function readRoll(data: unknown): ShownRoll | null {
  const { who, at, isFoe, dice, plus, total, against, isArmour, end, of } = fieldsOf(data);
  if (!isWord(who) || !isWord(at) || !isWord(of) || !isNumber(plus) || !isNumber(total) || !Array.isArray(dice)) {
    return null;
  }
  const came = ROLL_ENDS.find((one) => one === end);
  return {
    who,
    at,
    isFoe: isFoe === true,
    dice: dice.slice(0, MAX_DICE).flatMap((one) => readDie(one) ?? []),
    plus,
    total,
    ...(isNumber(against) ? { against, isArmour: isArmour === true } : {}),
    ...(came ? { end: came } : {}),
    of,
  };
}

function readDie(data: unknown): ShownDie | null {
  const { sides, face, as } = fieldsOf(data);
  if (!isNumber(sides) || !SIDES.includes(sides) || !isNumber(face) || !Number.isInteger(face)) return null;
  if (face < 1 || face > sides) return null;
  return { sides, face, ...(as === 'idle' || as === 'less' ? { as } : {}) };
}

function fieldsOf(data: unknown): Record<string, unknown> {
  return (data ?? {}) as Record<string, unknown>;
}

function isWord(one: unknown): one is string {
  return typeof one === 'string' && one.length <= MAX_WORD;
}

function isNumber(one: unknown): one is number {
  return typeof one === 'number' && Number.isFinite(one);
}

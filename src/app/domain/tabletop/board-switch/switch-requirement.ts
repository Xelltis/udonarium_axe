import { isSwitchRecord, readSwitchText, switchLeftOver } from '@axe/domain/tabletop/board-switch/switch-read';

/**
 * How a number is weighed against the one a switch was set with: equal to it, not equal to it, at
 * least it, at most it, more than it, or less than it.
 */
export const SWITCH_COMPARES = ['eq', 'ne', 'ge', 'le', 'gt', 'lt'] as const;

export type SwitchCompare = (typeof SWITCH_COMPARES)[number];

/** How a number is weighed where nothing readable says, which is how a key or a count is asked for. */
export const DEFAULT_SWITCH_COMPARE: SwitchCompare = 'ge';

/** As far from nought as a number a switch counts with may go, either way. */
export const SWITCH_NUMBER_LIMIT = 999_999;

/** As many things as a switch may ask for before it can be pressed. */
export const MAX_SWITCH_REQUIREMENTS = 4;

/** As much of a value as one press may use up, such as the keys a lock takes. */
export const MAX_SWITCH_CONSUME = 999;

/** A flag of the room weighed against a number. */
export interface SwitchFlagTest {
  kind: 'flag';
  /** The flag's name, as the room keeps it. */
  name: string;
  compare: SwitchCompare;
  value: number;
  /** Whatever a newer version wrote on this and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** A value on the sheet of the presser's piece weighed against a number, found by its name. */
export interface SwitchSheetTest {
  kind: 'sheet';
  name: string;
  compare: SwitchCompare;
  value: number;
  extra: Record<string, unknown>;
}

/**
 * A roll made as the presser's piece, which passes where the dice bot calls it a success and fails
 * otherwise, a roll that names no target included.
 */
export interface SwitchRollTest {
  kind: 'roll';
  /** What is rolled, as it would be typed into the chat. */
  formula: string;
  /** Whether the roll is kept from the room, as a secret roll typed into the chat is. */
  secret: boolean;
  extra: Record<string, unknown>;
}

/**
 * Something a newer version asks and this one cannot read, kept whole so that writing it back hands
 * it on. It never passes here: a lock this version cannot read stays shut rather than opening.
 */
export interface SwitchUnknownTest {
  kind: 'unknown';
  /** The test as it was written, its own kind included. */
  raw: Record<string, unknown>;
}

/** What a branch of a switch asks before it goes one way or the other. */
export type SwitchTest = SwitchRollTest | SwitchFlagTest | SwitchSheetTest | SwitchUnknownTest;

/** A flag the room has to hold before a switch can be pressed. */
export type SwitchFlagRequirement = SwitchFlagTest;

/**
 * A value the presser's piece has to hold before a switch can be pressed, and how much of it a
 * press uses up, as a lock takes a key.
 */
export interface SwitchSheetRequirement extends SwitchSheetTest {
  consume: number;
}

/** Something that has to hold before a switch can be pressed. */
export type SwitchRequirement = SwitchFlagRequirement | SwitchSheetRequirement | SwitchUnknownTest;

/** Whether a number held passes against the number a switch was set with. */
export function passesSwitchCompare(held: number, compare: SwitchCompare, value: number): boolean {
  switch (compare) {
    case 'eq':
      return held === value;
    case 'ne':
      return held !== value;
    case 'ge':
      return held >= value;
    case 'le':
      return held <= value;
    case 'gt':
      return held > value;
    case 'lt':
      return held < value;
  }
}

/** A whole number a switch counts with, read from what was stored, kept within the limit either way. */
export function clampSwitchNumber(value: unknown): number {
  const held = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim() || NaN) : NaN;
  if (!Number.isFinite(held)) return 0;
  return Math.max(-SWITCH_NUMBER_LIMIT, Math.min(SWITCH_NUMBER_LIMIT, Math.round(held)));
}

/** How much of a value a press uses up, from none to the most. */
export function clampSwitchConsume(value: unknown): number {
  const held = clampSwitchNumber(value);
  return Math.max(0, Math.min(MAX_SWITCH_CONSUME, held));
}

/** How a number is weighed, read from what was stored; anything it cannot read asks for at least. */
export function readSwitchCompare(value: unknown): SwitchCompare {
  return typeof value === 'string' && (SWITCH_COMPARES as readonly string[]).includes(value)
    ? (value as SwitchCompare)
    : DEFAULT_SWITCH_COMPARE;
}

const WEIGHED_KEYS = ['kind', 'name', 'compare', 'value'];
const ROLL_KEYS = ['kind', 'formula', 'secret'];
const SHEET_REQUIREMENT_KEYS = [...WEIGHED_KEYS, 'consume'];

/**
 * What a branch asks, read from what was stored, or null where nothing is stored. A test of a kind
 * this version does not know is kept as it came.
 */
export function readSwitchTest(raw: unknown): SwitchTest | null {
  if (!isSwitchRecord(raw)) return null;
  const kind = raw['kind'];
  if (kind === 'roll') {
    return {
      kind,
      formula: readSwitchText(raw['formula']),
      secret: raw['secret'] === true,
      extra: switchLeftOver(raw, ROLL_KEYS),
    };
  }
  if (kind === 'flag' || kind === 'sheet') {
    return {
      kind,
      name: readSwitchText(raw['name']),
      compare: readSwitchCompare(raw['compare']),
      value: clampSwitchNumber(raw['value']),
      extra: switchLeftOver(raw, WEIGHED_KEYS),
    };
  }
  return typeof kind === 'string' && kind.length > 0 ? { kind: 'unknown', raw: { ...raw } } : null;
}

/** What a branch asks, as it is stored. */
export function writeSwitchTest(test: SwitchTest): Record<string, unknown> {
  if (test.kind === 'unknown') return { ...test.raw };
  if (test.kind === 'roll') return { ...test.extra, kind: test.kind, formula: test.formula, secret: test.secret };
  return { ...test.extra, kind: test.kind, name: test.name, compare: test.compare, value: test.value };
}

/** A test that asks nothing yet, which a new branch starts with. */
export function newSwitchTest(): SwitchTest {
  return { kind: 'roll', formula: '', secret: false, extra: {} };
}

function readRequirement(raw: unknown): SwitchRequirement | null {
  if (!isSwitchRecord(raw)) return null;
  const kind = raw['kind'];
  if (kind === 'flag') {
    return {
      kind,
      name: readSwitchText(raw['name']),
      compare: readSwitchCompare(raw['compare']),
      value: clampSwitchNumber(raw['value']),
      extra: switchLeftOver(raw, WEIGHED_KEYS),
    };
  }
  if (kind === 'sheet') {
    return {
      kind,
      name: readSwitchText(raw['name']),
      compare: readSwitchCompare(raw['compare']),
      value: clampSwitchNumber(raw['value']),
      consume: clampSwitchConsume(raw['consume']),
      extra: switchLeftOver(raw, SHEET_REQUIREMENT_KEYS),
    };
  }
  return typeof kind === 'string' && kind.length > 0 ? { kind: 'unknown', raw: { ...raw } } : null;
}

/**
 * What has to hold before a switch can be pressed, read from what was stored. A requirement of a
 * kind this version does not know is kept, and never passes.
 */
export function readSwitchRequirements(raw: unknown): SwitchRequirement[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(readRequirement)
    .filter((held): held is SwitchRequirement => held !== null)
    .slice(0, MAX_SWITCH_REQUIREMENTS);
}

/** What has to hold before a switch can be pressed, as it is stored. */
export function writeSwitchRequirements(requirements: readonly SwitchRequirement[]): Record<string, unknown>[] {
  return requirements.slice(0, MAX_SWITCH_REQUIREMENTS).map((held) =>
    held.kind === 'unknown'
      ? { ...held.raw }
      : held.kind === 'flag'
        ? { ...held.extra, kind: held.kind, name: held.name, compare: held.compare, value: held.value }
        : {
            ...held.extra,
            kind: held.kind,
            name: held.name,
            compare: held.compare,
            value: held.value,
            consume: clampSwitchConsume(held.consume),
          }
  );
}

/**
 * Whether a requirement asks for anything: one that names nothing asks for nothing, and one this
 * version cannot read asks for something it cannot give.
 */
export function requirementAsksSomething(requirement: SwitchRequirement): boolean {
  return requirement.kind === 'unknown' || requirement.name.trim().length > 0;
}

/**
 * How what a switch asks for stands: all of it held, something not held, or something asked of the
 * presser's sheet with no piece pressing.
 */
export type SwitchRequirementVerdict = 'met' | 'unmet' | 'noPiece';

/**
 * Where a switch reads what it weighs: a flag of the room by its name, nought where the room has
 * none of that name; and the sheet of the presser's piece by an item's name, null where the sheet
 * holds no number under it. No sheet at all where nobody presses as a piece.
 */
export interface SwitchWeighing {
  flag(name: string): number;
  sheet: ((name: string) => number | null) | null;
}

/**
 * How a flag or a value on a sheet stands against the number it is weighed against. A sheet with no
 * number under the name does not hold it, and a test this version cannot read never holds.
 */
export function weighSwitchTest(
  test: SwitchFlagTest | SwitchSheetTest | SwitchUnknownTest,
  weighing: SwitchWeighing
): SwitchRequirementVerdict {
  if (test.kind === 'flag') {
    return passesSwitchCompare(weighing.flag(test.name), test.compare, test.value) ? 'met' : 'unmet';
  }
  if (test.kind === 'sheet') {
    if (!weighing.sheet) return 'noPiece';
    const held = weighing.sheet(test.name);
    return held !== null && passesSwitchCompare(held, test.compare, test.value) ? 'met' : 'unmet';
  }
  return 'unmet';
}

/**
 * How everything a switch asks for stands, weighed in the order written: the first thing not held
 * answers for all. What names nothing asks for nothing.
 */
export function weighSwitchRequirements(
  requirements: readonly SwitchRequirement[],
  weighing: SwitchWeighing
): SwitchRequirementVerdict {
  for (const requirement of requirements) {
    if (!requirementAsksSomething(requirement)) continue;
    const verdict = weighSwitchTest(requirement, weighing);
    if (verdict !== 'met') return verdict;
  }
  return 'met';
}

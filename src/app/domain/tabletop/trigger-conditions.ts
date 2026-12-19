import {
  isSwitchRecord,
  readSwitchFlag,
  readSwitchText,
  switchLeftOver,
} from '@axe/domain/tabletop/board-switch/switch-read';
import {
  clampSwitchNumber,
  passesSwitchCompare,
  readSwitchCompare,
  SwitchCompare,
} from '@axe/domain/tabletop/board-switch/switch-requirement';

/** As many conditions as one piece of ground may weigh before it goes off. */
export const MAX_TRIGGER_CONDITIONS = 4;

/**
 * What a condition weighs about the piece walking in: a value on its sheet against a number, whether
 * it carries a state or a buff of a name, the way it is getting about, or a flag of the room against
 * a number.
 */
export const TRIGGER_CONDITION_KINDS = ['sheet', 'buff', 'moveMode', 'flag'] as const;

export type TriggerConditionKind = (typeof TRIGGER_CONDITION_KINDS)[number];

/** Something about the piece walking in that has to hold, or not hold, for ground to go off. */
export interface TriggerCondition {
  /**
   * What it weighs, one of {@link TRIGGER_CONDITION_KINDS}. Kept as text, so that one a newer version
   * weighs is handed on; ground weighing one this version cannot read does not go off.
   */
  kind: string;
  /** The value on the sheet, the state or buff, or the flag, by name. */
  name: string;
  compare: SwitchCompare;
  value: number;
  /** The way of getting about, one of `MOVE_MODES`, where the kind is one. */
  mode: string;
  /** Whether the ground goes off where what is weighed does not hold, rather than where it does. */
  not: boolean;
  /** Whatever a newer version wrote on this and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** How the piece walking in stands, for the conditions of ground to weigh. */
export interface TriggerConditionWeighing {
  /** The number the piece's sheet holds under a name, or null where it holds none. */
  sheet: (name: string) => number | null;
  /** Whether the piece carries a state or a buff of a name. */
  carries: (name: string) => boolean;
  /** The way the piece is getting about, one of `MOVE_MODES`. */
  moveMode: string;
  /** What a flag of the room holds; nought where the room has none of that name. */
  flag: (name: string) => number;
}

const CONDITION_KEYS = ['kind', 'name', 'compare', 'value', 'mode', 'not'];

/** A condition as one is first added: that the piece is not flying. */
export function newTriggerCondition(): TriggerCondition {
  return { kind: 'moveMode', name: '', compare: 'ge', value: 0, mode: 'fly', not: true, extra: {} };
}

function readTriggerCondition(raw: unknown): TriggerCondition | null {
  if (!isSwitchRecord(raw)) return null;
  const kind = readSwitchText(raw['kind']);
  return {
    kind: kind.length > 0 ? kind : 'sheet',
    name: readSwitchText(raw['name']),
    compare: readSwitchCompare(raw['compare']),
    value: clampSwitchNumber(raw['value']),
    mode: readSwitchText(raw['mode']),
    not: readSwitchFlag(raw['not']),
    extra: switchLeftOver(raw, CONDITION_KEYS),
  };
}

/** The conditions of ground, read from a stored list: no more than the most, anything else read as none. */
export function readTriggerConditions(raw: unknown): TriggerCondition[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(readTriggerCondition)
    .filter((condition): condition is TriggerCondition => condition !== null)
    .slice(0, MAX_TRIGGER_CONDITIONS);
}

/** The conditions of ground as they are stored, each with what a newer version wrote on it. */
export function writeTriggerConditions(conditions: readonly TriggerCondition[]): Record<string, unknown>[] {
  return conditions.map((condition) => ({
    ...condition.extra,
    kind: condition.kind,
    name: condition.name,
    compare: condition.compare,
    value: condition.value,
    mode: condition.mode,
    not: condition.not,
  }));
}

/**
 * Whether what a condition weighs holds, before `not` turns it round; null where it weighs what this
 * version cannot read.
 */
function holds(condition: TriggerCondition, weighing: TriggerConditionWeighing): boolean | null {
  const name = condition.name.trim();
  switch (condition.kind) {
    case 'sheet': {
      const held = weighing.sheet(name);
      return held !== null && passesSwitchCompare(held, condition.compare, condition.value);
    }
    case 'buff':
      return weighing.carries(name);
    case 'moveMode':
      return weighing.moveMode === condition.mode;
    case 'flag':
      return passesSwitchCompare(weighing.flag(name), condition.compare, condition.value);
    default:
      return null;
  }
}

/** The kinds of condition that weigh something by its name, and so ask nothing where they name nothing. */
const NAMED_KINDS: readonly string[] = ['sheet', 'buff', 'flag'];

/** Whether a condition asks anything: one naming no value, state or flag asks nothing. */
function asksSomething(condition: TriggerCondition): boolean {
  return !NAMED_KINDS.includes(condition.kind) || condition.name.trim().length > 0;
}

/**
 * Whether the ground goes off for the piece: every condition that asks something holds, or does not
 * hold where it is turned round. A value the sheet does not hold does not hold. One weighing what this
 * version cannot read keeps the ground from going off, turned round or not.
 */
export function triggerConditionsMet(
  conditions: readonly TriggerCondition[],
  weighing: TriggerConditionWeighing
): boolean {
  for (const condition of conditions) {
    if (!asksSomething(condition)) continue;
    const held = holds(condition, weighing);
    if (held === null || held === condition.not) return false;
  }
  return true;
}

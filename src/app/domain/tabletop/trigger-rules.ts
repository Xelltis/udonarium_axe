import { isSwitchRecord, readSwitchText, switchLeftOver } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  clampSwitchNumber,
  passesSwitchCompare,
  readSwitchCompare,
  SwitchCompare,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import {
  readTriggerConditions,
  TriggerCondition,
  writeTriggerConditions,
} from '@axe/domain/tabletop/trigger-conditions';

/** As many results as one piece of ground may weigh after it goes off. */
export const MAX_TRIGGER_RESULTS = 3;

/**
 * What a result weighs: what is left of the resource the ground changed, what is left of it as a
 * percentage of its full, or another value on the piece's sheet, found by its name.
 */
export const TRIGGER_RESULT_SUBJECTS = ['left', 'percent', 'sheet'] as const;

export type TriggerResultSubject = (typeof TRIGGER_RESULT_SUBJECTS)[number];

/** Something that happens after ground goes off, where what it weighs passes. */
export interface TriggerResult {
  /**
   * What it weighs, one of {@link TRIGGER_RESULT_SUBJECTS}. Kept as text, so that one a newer version
   * weighs is handed on; it never passes here.
   */
  subject: string;
  /** The value on the sheet weighed, where the subject is one. */
  name: string;
  compare: SwitchCompare;
  value: number;
  /** The line said, the words in braces filled in as the ground's own line fills them. */
  say: string;
  /** The cut-in played, by name. */
  cutIn: string;
  /** The sound played, by name. */
  sound: string;
  /** Whatever a newer version wrote on this and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** What ground weighs about the piece it goes off under, stored as one piece of JSON. */
export interface TriggerRules {
  /** What has to hold of the piece walking in for the ground to go off at all. */
  conditions: TriggerCondition[];
  /** The line said where a condition keeps the ground from going off; empty says nothing. */
  unmetSay: string;
  /**
   * What is taken off damage before it lands: a number, or a value on the piece's sheet by its name,
   * such as 防護点. Empty takes nothing off.
   */
  reduce: string;
  /** What happens after it goes off, weighed from the top: only the first that passes happens. */
  results: TriggerResult[];
  /** Whatever a newer version wrote and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** How a piece stands once the ground has changed it, for its results to weigh. */
export interface TriggerResultWeighing {
  /** What the resource changed holds now, or null where nothing was changed. */
  left: number | null;
  /** The full of that resource, or null where it has none. */
  most: number | null;
  /** The number the piece's sheet holds under a name, or null where it holds none. */
  sheet: (name: string) => number | null;
}

const RESULT_KEYS = ['subject', 'name', 'compare', 'value', 'say', 'cutIn', 'sound'];
const RULES_KEYS = ['conditions', 'unmetSay', 'reduce', 'results'];

/** Ground that weighs nothing. */
export function emptyTriggerRules(): TriggerRules {
  return { conditions: [], unmetSay: '', reduce: '', results: [], extra: {} };
}

/** A result as one is first added: at nought or below what is left, doing nothing yet. */
export function newTriggerResult(): TriggerResult {
  return { subject: 'left', name: '', compare: 'le', value: 0, say: '', cutIn: '', sound: '', extra: {} };
}

function readTriggerResult(raw: unknown): TriggerResult | null {
  if (!isSwitchRecord(raw)) return null;
  const subject = readSwitchText(raw['subject']);
  return {
    subject: subject.length > 0 ? subject : 'left',
    name: readSwitchText(raw['name']),
    compare: readSwitchCompare(raw['compare']),
    value: clampSwitchNumber(raw['value']),
    say: readSwitchText(raw['say']),
    cutIn: readSwitchText(raw['cutIn']),
    sound: readSwitchText(raw['sound']),
    extra: switchLeftOver(raw, RESULT_KEYS),
  };
}

/**
 * What ground weighs, read from what it stored. Nothing stored, as ground painted before it could
 * weigh anything stored, and anything that does not parse, weighs nothing.
 */
export function parseTriggerRules(text: string): TriggerRules {
  if (text.trim().length < 1) return emptyTriggerRules();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return emptyTriggerRules();
  }
  if (!isSwitchRecord(raw)) return emptyTriggerRules();
  return {
    conditions: readTriggerConditions(raw['conditions']),
    unmetSay: readSwitchText(raw['unmetSay']),
    reduce: readSwitchText(raw['reduce']),
    results: readTriggerResults(raw['results']),
    extra: switchLeftOver(raw, RULES_KEYS),
  };
}

/** The results of ground, read from a stored list: no more than the most, anything else read as none. */
export function readTriggerResults(raw: unknown): TriggerResult[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(readTriggerResult)
    .filter((result): result is TriggerResult => result !== null)
    .slice(0, MAX_TRIGGER_RESULTS);
}

/** The results of ground as they are stored, each with what a newer version wrote on it. */
export function writeTriggerResults(results: readonly TriggerResult[]): Record<string, unknown>[] {
  return results.map((result) => ({
    ...result.extra,
    subject: result.subject,
    name: result.name,
    compare: result.compare,
    value: result.value,
    say: result.say,
    cutIn: result.cutIn,
    sound: result.sound,
  }));
}

/** What ground weighs, as it is stored: nothing at all where it weighs nothing. */
export function encodeTriggerRules(rules: TriggerRules): string {
  const empty =
    rules.conditions.length < 1 &&
    rules.unmetSay.length < 1 &&
    rules.reduce.trim().length < 1 &&
    rules.results.length < 1 &&
    Object.keys(rules.extra).length < 1;
  if (empty) return '';
  return JSON.stringify({
    ...rules.extra,
    conditions: writeTriggerConditions(rules.conditions),
    unmetSay: rules.unmetSay,
    reduce: rules.reduce,
    results: writeTriggerResults(rules.results),
  });
}

/** The number a result weighs, or null where there is nothing to weigh, as a percentage of no full. */
function weighedBy(result: TriggerResult, weighing: TriggerResultWeighing): number | null {
  switch (result.subject) {
    case 'left':
      return weighing.left;
    case 'percent':
      return weighing.left === null || weighing.most === null || weighing.most <= 0
        ? null
        : (weighing.left / weighing.most) * 100;
    case 'sheet':
      return result.name.trim().length > 0 ? weighing.sheet(result.name.trim()) : null;
    default:
      return null;
  }
}

/**
 * The first result, from the top, whose value passes, or null where none does. A result with
 * nothing to weigh, such as what is left where the ground changed nothing, does not pass.
 */
export function triggerResultFor(
  results: readonly TriggerResult[],
  weighing: TriggerResultWeighing
): TriggerResult | null {
  for (const result of results) {
    const held = weighedBy(result, weighing);
    if (held !== null && passesSwitchCompare(held, result.compare, result.value)) return result;
  }
  return null;
}

/**
 * What is taken off damage, written as a formula its names are filled in from: a number as it is, a
 * name with no braces as the value on the sheet under it, anything else, such as `{防護点}+1`, as it
 * is. Empty where nothing is taken off.
 */
export function triggerReduceFormula(reduce: string): string {
  const written = reduce.trim();
  if (written.length < 1) return '';
  if (Number.isFinite(Number(written)) || written.includes('{')) return written;
  return `{${written}}`;
}

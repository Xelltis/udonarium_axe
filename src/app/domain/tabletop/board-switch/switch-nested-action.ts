import type { SwitchAction, SwitchActionBase } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  isSwitchRecord,
  readSwitchCount,
  readSwitchFlag,
  readSwitchText,
  readSwitchWord,
  switchLeftOver,
} from '@axe/domain/tabletop/board-switch/switch-read';
import {
  newSwitchTest,
  readSwitchTest,
  SwitchTest,
  writeSwitchTest,
} from '@axe/domain/tabletop/board-switch/switch-requirement';

/** Reads a list of actions held inside another action, one level further in. */
export type SwitchListReader = (raw: unknown) => SwitchAction[];

/** Writes a list of actions held inside another action, as it is stored. */
export type SwitchListWriter = (actions: readonly SwitchAction[]) => Record<string, unknown>[];

/**
 * A fork in what a switch does: what it asks decides which of the two lists it goes on with. A
 * test this version cannot read goes the second way.
 */
export interface SwitchBranch extends SwitchActionBase {
  kind: 'branch';
  test: SwitchTest;
  /** What it does where the test passes. */
  then: SwitchAction[];
  /** What it does where the test fails. */
  otherwise: SwitchAction[];
}

/** As few buttons as a question put to the presser offers, and as many. */
export const MIN_SWITCH_CHOICES = 2;
export const MAX_SWITCH_CHOICES = 6;

/** One button of a question put to the presser, and what choosing it does. */
export interface SwitchChoiceOption {
  label: string;
  actions: SwitchAction[];
  extra: Record<string, unknown>;
}

/**
 * A question put to whoever pressed the switch, on their screen alone, which goes on with what the
 * button they choose does. Closing it does nothing more.
 */
export interface SwitchChoice extends SwitchActionBase {
  kind: 'choice';
  prompt: string;
  options: SwitchChoiceOption[];
  /** Whether the room is told which button was chosen. */
  announce: boolean;
}

/** As many lots as a switch draws one from, and the heaviest a lot may be. */
export const MAX_SWITCH_LOTS = 10;
export const MAX_SWITCH_WEIGHT = 100;

/** One lot a switch may draw, how likely it is against the others, and what it does. */
export interface SwitchLot {
  weight: number;
  actions: SwitchAction[];
  extra: Record<string, unknown>;
}

/** One of several lots drawn each time the switch is pressed, the heavier the likelier. */
export interface SwitchRandom extends SwitchActionBase {
  kind: 'random';
  lots: SwitchLot[];
  /** Whether the room is told which was drawn; otherwise only the master is. */
  announce: boolean;
}

/**
 * Which lot a draw lands on, the heavier the likelier: the lots are laid end to end by weight and
 * the point given, from nought up to one, finds the one it falls in. Minus one where there is no lot
 * to draw.
 */
export function drawSwitchLot(lots: readonly Pick<SwitchLot, 'weight'>[], point: number): number {
  const weights = lots.map((lot) => clampSwitchWeight(lot.weight));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return -1;
  let left = Math.min(Math.max(point, 0), 1) * total;
  for (const [index, weight] of weights.entries()) {
    if (left < weight) return index;
    left -= weight;
  }
  return weights.length - 1;
}

/** Who sees a switch's countdown: the whole room, or the presser and the master. */
export const SWITCH_TIMER_AUDIENCES = ['all', 'presser'] as const;

export type SwitchTimerAudience = (typeof SWITCH_TIMER_AUDIENCES)[number];

/** As long as a switch's countdown runs, in seconds, which is as long as an alarm does. */
export const MAX_SWITCH_TIMER_SECONDS = 3600;

/** How long a new countdown runs, in seconds. */
export const DEFAULT_SWITCH_TIMER_SECONDS = 60;

/**
 * A countdown started for the room to see, which does what it holds when it runs out, unless a
 * switch stops it first. It goes by its title, which is how another switch stops it.
 */
export interface SwitchTimer extends SwitchActionBase {
  kind: 'timer';
  title: string;
  seconds: number;
  audience: SwitchTimerAudience;
  /** What it does when it runs out. */
  actions: SwitchAction[];
}

/** The actions that hold lists of actions inside them. */
export type SwitchNestedAction = SwitchBranch | SwitchChoice | SwitchRandom | SwitchTimer;

export const SWITCH_NESTED_KINDS = ['branch', 'choice', 'random', 'timer'] as const;

export type SwitchNestedKind = (typeof SWITCH_NESTED_KINDS)[number];

/** Whether a kind of action holds lists of actions inside it. */
export function isSwitchNestedKind(kind: unknown): kind is SwitchNestedKind {
  return typeof kind === 'string' && (SWITCH_NESTED_KINDS as readonly string[]).includes(kind);
}

const BRANCH_KEYS = ['kind', 'delayMs', 'test', 'then', 'otherwise'];
const CHOICE_KEYS = ['kind', 'delayMs', 'prompt', 'options', 'announce'];
const CHOICE_OPTION_KEYS = ['label', 'actions'];
const RANDOM_KEYS = ['kind', 'delayMs', 'lots', 'announce'];
const LOT_KEYS = ['weight', 'actions'];
const TIMER_KEYS = ['kind', 'delayMs', 'title', 'seconds', 'audience', 'actions'];

/** How long a countdown runs, read from what was stored, from a second to an hour. */
export function clampSwitchTimerSeconds(value: unknown): number {
  return readSwitchCount(value, 1, MAX_SWITCH_TIMER_SECONDS, DEFAULT_SWITCH_TIMER_SECONDS);
}

/** How heavy a lot is, read from what was stored, from one to the heaviest. */
export function clampSwitchWeight(value: unknown): number {
  return readSwitchCount(value, 1, MAX_SWITCH_WEIGHT, 1);
}

function listOf(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

/**
 * An action that holds lists of actions, read from what was stored, its lists read by the reader
 * given, which reads them one level further in.
 */
export function readNestedAction(
  raw: Record<string, unknown>,
  delayMs: number,
  readList: SwitchListReader
): SwitchNestedAction | null {
  const kind = raw['kind'];
  if (kind === 'branch') {
    return {
      kind,
      delayMs,
      test: readSwitchTest(raw['test']) ?? newSwitchTest(),
      then: readList(raw['then']),
      otherwise: readList(raw['otherwise']),
      extra: switchLeftOver(raw, BRANCH_KEYS),
    };
  }
  if (kind === 'choice') {
    return {
      kind,
      delayMs,
      prompt: readSwitchText(raw['prompt']),
      options: listOf(raw['options'])
        .filter(isSwitchRecord)
        .slice(0, MAX_SWITCH_CHOICES)
        .map((option) => ({
          label: readSwitchText(option['label']),
          actions: readList(option['actions']),
          extra: switchLeftOver(option, CHOICE_OPTION_KEYS),
        })),
      announce: raw['announce'] === undefined ? true : readSwitchFlag(raw['announce']),
      extra: switchLeftOver(raw, CHOICE_KEYS),
    };
  }
  if (kind === 'random') {
    return {
      kind,
      delayMs,
      lots: listOf(raw['lots'])
        .filter(isSwitchRecord)
        .slice(0, MAX_SWITCH_LOTS)
        .map((lot) => ({
          weight: clampSwitchWeight(lot['weight']),
          actions: readList(lot['actions']),
          extra: switchLeftOver(lot, LOT_KEYS),
        })),
      announce: readSwitchFlag(raw['announce']),
      extra: switchLeftOver(raw, RANDOM_KEYS),
    };
  }
  if (kind === 'timer') {
    return {
      kind,
      delayMs,
      title: readSwitchText(raw['title']),
      seconds: clampSwitchTimerSeconds(raw['seconds']),
      audience: readSwitchWord(raw['audience'], SWITCH_TIMER_AUDIENCES),
      actions: readList(raw['actions']),
      extra: switchLeftOver(raw, TIMER_KEYS),
    };
  }
  return null;
}

/** An action that holds lists of actions, as it is stored, its lists written by the writer given. */
export function writeNestedAction(action: SwitchNestedAction, writeList: SwitchListWriter): Record<string, unknown> {
  switch (action.kind) {
    case 'branch':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        test: writeSwitchTest(action.test),
        then: writeList(action.then),
        otherwise: writeList(action.otherwise),
      };
    case 'choice':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        prompt: action.prompt,
        options: action.options
          .slice(0, MAX_SWITCH_CHOICES)
          .map((option) => ({ ...option.extra, label: option.label, actions: writeList(option.actions) })),
        announce: action.announce,
      };
    case 'random':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        lots: action.lots
          .slice(0, MAX_SWITCH_LOTS)
          .map((lot) => ({ ...lot.extra, weight: clampSwitchWeight(lot.weight), actions: writeList(lot.actions) })),
        announce: action.announce,
      };
    case 'timer':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        title: action.title,
        seconds: clampSwitchTimerSeconds(action.seconds),
        audience: action.audience,
        actions: writeList(action.actions),
      };
  }
}

/** A fresh action of a kind that holds lists, with nothing in its lists yet. */
export function newNestedAction(kind: SwitchNestedKind): SwitchNestedAction {
  switch (kind) {
    case 'branch':
      return { kind, test: newSwitchTest(), then: [], otherwise: [], delayMs: 0, extra: {} };
    case 'choice':
      return {
        kind,
        prompt: '',
        options: Array.from({ length: MIN_SWITCH_CHOICES }, () => ({ label: '', actions: [], extra: {} })),
        announce: true,
        delayMs: 0,
        extra: {},
      };
    case 'random':
      return {
        kind,
        lots: Array.from({ length: 2 }, () => ({ weight: 1, actions: [], extra: {} })),
        announce: false,
        delayMs: 0,
        extra: {},
      };
    case 'timer':
      return {
        kind,
        title: '',
        seconds: DEFAULT_SWITCH_TIMER_SECONDS,
        audience: 'all',
        actions: [],
        delayMs: 0,
        extra: {},
      };
  }
}

/** The lists of actions an action holds inside it, in the order they are written. */
export function listsInside(action: SwitchNestedAction): SwitchAction[][] {
  switch (action.kind) {
    case 'branch':
      return [action.then, action.otherwise];
    case 'choice':
      return action.options.map((option) => option.actions);
    case 'random':
      return action.lots.map((lot) => lot.actions);
    case 'timer':
      return [action.actions];
  }
}

/** The action with each list it holds put through a change, in the order they are written. */
export function withListsInside(
  action: SwitchNestedAction,
  change: (list: SwitchAction[]) => SwitchAction[]
): SwitchNestedAction {
  switch (action.kind) {
    case 'branch':
      return { ...action, then: change(action.then), otherwise: change(action.otherwise) };
    case 'choice':
      return { ...action, options: action.options.map((option) => ({ ...option, actions: change(option.actions) })) };
    case 'random':
      return { ...action, lots: action.lots.map((lot) => ({ ...lot, actions: change(lot.actions) })) };
    case 'timer':
      return { ...action, actions: change(action.actions) };
  }
}

import { MAX_GAME_CLOCK_PERIODS } from '@axe/domain/game-clock/game-clock';
import { MAX_CLOCK_SEGMENTS } from '@axe/domain/progress-clock/progress-clock';
import type { SwitchActionBase, SwitchTargetRef } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  namesSwitchTarget,
  readSwitchCell,
  readSwitchCount,
  readSwitchFlag,
  readSwitchTarget,
  readSwitchText,
  readSwitchWord,
  switchLeftOver,
} from '@axe/domain/tabletop/board-switch/switch-read';
import { clampSwitchNumber } from '@axe/domain/tabletop/board-switch/switch-requirement';

/**
 * A switch somewhere on the table, named by the thing it hangs on and which face of it, empty for
 * the one on the whole thing.
 */
export interface SwitchHostRef extends SwitchTargetRef {
  face: string;
}

/** What one switch does to another: presses it, stops it working, lets it work again, or forgets its presses. */
export const SWITCH_OTHER_MOVES = ['press', 'disable', 'enable', 'reset'] as const;

export type SwitchOtherMove = (typeof SWITCH_OTHER_MOVES)[number];

/** Another switch pressed, stopped, let work again, or set back, as one lever can open every door. */
export interface SwitchOther extends SwitchActionBase {
  kind: 'switch';
  target: SwitchHostRef;
  move: SwitchOtherMove;
}

/** What a switch does to a flag of the room: adds to it, takes from it, or sets it. */
export const SWITCH_FLAG_MOVES = ['add', 'subtract', 'set'] as const;

export type SwitchFlagMove = (typeof SWITCH_FLAG_MOVES)[number];

/** A flag of the room changed by a number, or set to it. */
export interface SwitchFlagChange extends SwitchActionBase {
  kind: 'flag';
  name: string;
  move: SwitchFlagMove;
  value: number;
}

/** Where an area a switch reaches into is measured from: the switch, or the presser's piece. */
export const SWITCH_AREA_CENTRES = ['host', 'presser'] as const;

export type SwitchAreaCentre = (typeof SWITCH_AREA_CENTRES)[number];

/**
 * Whose pieces within an area a switch reaches: everyone's, the presser's side and its allies, the
 * rest, the master's pieces, or the players'.
 */
export const SWITCH_AREA_SIDES = ['all', 'allies', 'others', 'npc', 'pc'] as const;

export type SwitchAreaSide = (typeof SWITCH_AREA_SIDES)[number];

/** As far as an area a switch reaches into goes, in cells. */
export const MAX_SWITCH_AREA_RADIUS = 20;

/**
 * A line said as each piece within reach, one line for each, as a rockfall strikes all beneath it:
 * the values and buffs it writes land on that piece.
 */
export interface SwitchArea extends SwitchActionBase {
  kind: 'area';
  centre: SwitchAreaCentre;
  radius: number;
  side: SwitchAreaSide;
  /** What each piece says, as it would be typed into the chat, such as `:HP-2d6`. */
  line: string;
  /** Whether the dice are rolled once for all, rather than once for each. */
  sharedRoll: boolean;
}

/** Where a switch moves a thing: it leaves it where it is, sets it on a cell, or shifts it. */
export const SWITCH_MOVE_PLACES = ['keep', 'to', 'by'] as const;

export type SwitchMovePlace = (typeof SWITCH_MOVE_PLACES)[number];

/** As far as a switch shifts a thing at once, raises or lowers it, in cells, and turns it, in steps. */
export const MAX_SWITCH_SHIFT = 99;
export const MAX_SWITCH_LIFT = 99;
export const MAX_SWITCH_TURN = 11;

/**
 * A thing on the table moved, raised or lowered, or turned, as a hidden wall slides aside or a
 * bridge comes down. A turn is counted in steps: a quarter on a square grid, a sixth on a hex one.
 */
export interface SwitchMove extends SwitchActionBase {
  kind: 'move';
  target: SwitchTargetRef;
  place: SwitchMovePlace;
  /** The cell it is set on, counted from nought, where it is set on one. */
  col: number;
  row: number;
  /** How far it is shifted, in cells, where it is shifted. */
  dx: number;
  dy: number;
  /** How far it is raised, in cells; below nought lowers it. */
  lift: number;
  /** How many steps it is turned clockwise; below nought turns it the other way. */
  turn: number;
}

/** Whose hand a switch deals into: the presser's piece's, or the presser's own seat's. */
export const SWITCH_DEAL_HANDS = ['piece', 'seat'] as const;

export type SwitchDealHand = (typeof SWITCH_DEAL_HANDS)[number];

/** As many cards as one press deals. */
export const MAX_SWITCH_DEAL = 10;

/** Cards dealt from the top of a deck into the presser's hand. */
export interface SwitchDeal extends SwitchActionBase {
  kind: 'deal';
  deck: SwitchTargetRef;
  count: number;
  to: SwitchDealHand;
}

/** A note shown to whoever pressed the switch alone: a title, a picture and some words. */
export interface SwitchHandout extends SwitchActionBase {
  kind: 'handout';
  title: string;
  /** The picture, one of the room's images. */
  image: SwitchTargetRef;
  text: string;
}

/**
 * How a switch moves the story's clock: on by steps, to a part of the day, or to a time of it.
 */
export const SWITCH_CLOCK_MOVES = ['advance', 'period', 'minutes'] as const;

export type SwitchClockMove = (typeof SWITCH_CLOCK_MOVES)[number];

/** As many steps as a switch moves the story's clock on or back at once. */
export const MAX_SWITCH_CLOCK_STEPS = 999;

/** The last part of the day a switch may set the story's clock to, counted from nought: the clock's last. */
export const MAX_SWITCH_PERIOD = MAX_GAME_CLOCK_PERIODS - 1;

/** The story's clock moved on, or set to a part or a time of the day. */
export interface SwitchClock extends SwitchActionBase {
  kind: 'clock';
  move: SwitchClockMove;
  /** How many steps it moves on, where it moves on; below nought moves it back. */
  steps: number;
  /** Which part of the day it is set to, by its place among the parts, where it is set to one. */
  period: number;
  /** The time it is set to, in minutes past midnight, where it is set to one. */
  minutes: number;
}

/** As many segments as a switch moves a clock of progress on or back at once. */
export const MAX_SWITCH_PROGRESS = MAX_CLOCK_SEGMENTS;

/** One of the room's clocks of progress, by its name, moved on so many segments, or back below nought. */
export interface SwitchProgress extends SwitchActionBase {
  kind: 'progress';
  name: string;
  by: number;
}

/** What a switch turns the room's screens to: the switch, the presser's piece, a cell, or a thing. */
export const SWITCH_FOCUS_ON = ['host', 'presser', 'cell', 'thing'] as const;

export type SwitchFocusOn = (typeof SWITCH_FOCUS_ON)[number];

/** Everyone's screen turned to one place, as a door heard opening far off is shown to all. */
export interface SwitchFocus extends SwitchActionBase {
  kind: 'focus';
  on: SwitchFocusOn;
  col: number;
  row: number;
  target: SwitchTargetRef;
}

/** What a switch does to the turn order: puts pieces in it, starts the next round, or passes the turn. */
export const SWITCH_TURN_MOVES = ['add', 'round', 'next'] as const;

export type SwitchTurnMove = (typeof SWITCH_TURN_MOVES)[number];

/**
 * Whose pieces a switch puts in the turn order: those the same press set down, the presser's, or
 * one named.
 */
export const SWITCH_TURN_WHO = ['made', 'presser', 'target'] as const;

export type SwitchTurnWho = (typeof SWITCH_TURN_WHO)[number];

/** The turn order changed, as foes that appear go straight into the fight. */
export interface SwitchTurn extends SwitchActionBase {
  kind: 'turn';
  move: SwitchTurnMove;
  who: SwitchTurnWho;
  target: SwitchTargetRef;
}

/** A countdown a switch started stopped, by its title, before what it holds is done. */
export interface SwitchTimerStop extends SwitchActionBase {
  kind: 'timerStop';
  title: string;
}

/** The actions that work on the room rather than holding lists of their own. */
export type SwitchEffectAction =
  | SwitchOther
  | SwitchFlagChange
  | SwitchArea
  | SwitchMove
  | SwitchDeal
  | SwitchHandout
  | SwitchClock
  | SwitchProgress
  | SwitchFocus
  | SwitchTurn
  | SwitchTimerStop;

export const SWITCH_EFFECT_KINDS = [
  'switch',
  'flag',
  'area',
  'move',
  'deal',
  'handout',
  'clock',
  'progress',
  'focus',
  'turn',
  'timerStop',
] as const;

export type SwitchEffectKind = (typeof SWITCH_EFFECT_KINDS)[number];

/** Whether a kind of action works on the room in one of the ways this file knows. */
export function isSwitchEffectKind(kind: unknown): kind is SwitchEffectKind {
  return typeof kind === 'string' && (SWITCH_EFFECT_KINDS as readonly string[]).includes(kind);
}

const KEYS: Record<SwitchEffectKind, readonly string[]> = {
  switch: ['kind', 'delayMs', 'target', 'move'],
  flag: ['kind', 'delayMs', 'name', 'move', 'value'],
  area: ['kind', 'delayMs', 'centre', 'radius', 'side', 'line', 'sharedRoll'],
  move: ['kind', 'delayMs', 'target', 'place', 'col', 'row', 'dx', 'dy', 'lift', 'turn'],
  deal: ['kind', 'delayMs', 'deck', 'count', 'to'],
  handout: ['kind', 'delayMs', 'title', 'image', 'text'],
  clock: ['kind', 'delayMs', 'move', 'steps', 'period', 'minutes'],
  progress: ['kind', 'delayMs', 'name', 'by'],
  focus: ['kind', 'delayMs', 'on', 'col', 'row', 'target'],
  turn: ['kind', 'delayMs', 'move', 'who', 'target'],
  timerStop: ['kind', 'delayMs', 'title'],
};

/** The minutes of a day, less one, which is the latest a switch can set the clock to. */
export const LAST_SWITCH_MINUTE = 24 * 60 - 1;

function readHost(value: unknown): SwitchHostRef {
  const target = readSwitchTarget(value);
  const face = typeof value === 'object' && value !== null ? (value as Record<string, unknown>)['face'] : '';
  return { ...target, face: readSwitchText(face) };
}

/** An action that works on the room, read from what was stored, or null where it is of another kind. */
export function readEffectAction(raw: Record<string, unknown>, delayMs: number): SwitchEffectAction | null {
  const kind = raw['kind'];
  if (!isSwitchEffectKind(kind)) return null;
  const extra = switchLeftOver(raw, KEYS[kind]);
  switch (kind) {
    case 'switch':
      return {
        kind,
        delayMs,
        extra,
        target: readHost(raw['target']),
        move: readSwitchWord(raw['move'], SWITCH_OTHER_MOVES),
      };
    case 'flag':
      return {
        kind,
        delayMs,
        extra,
        name: readSwitchText(raw['name']),
        move: readSwitchWord(raw['move'], SWITCH_FLAG_MOVES),
        value: clampSwitchNumber(raw['value']),
      };
    case 'area':
      return {
        kind,
        delayMs,
        extra,
        centre: readSwitchWord(raw['centre'], SWITCH_AREA_CENTRES),
        radius: readSwitchCount(raw['radius'], 0, MAX_SWITCH_AREA_RADIUS, 1),
        side: readSwitchWord(raw['side'], SWITCH_AREA_SIDES),
        line: readSwitchText(raw['line']),
        sharedRoll: readSwitchFlag(raw['sharedRoll']),
      };
    case 'move':
      return {
        kind,
        delayMs,
        extra,
        target: readSwitchTarget(raw['target']),
        place: readSwitchWord(raw['place'], SWITCH_MOVE_PLACES),
        col: readSwitchCell(raw['col']),
        row: readSwitchCell(raw['row']),
        dx: readSwitchCount(raw['dx'], -MAX_SWITCH_SHIFT, MAX_SWITCH_SHIFT, 0),
        dy: readSwitchCount(raw['dy'], -MAX_SWITCH_SHIFT, MAX_SWITCH_SHIFT, 0),
        lift: readSwitchCount(raw['lift'], -MAX_SWITCH_LIFT, MAX_SWITCH_LIFT, 0),
        turn: readSwitchCount(raw['turn'], -MAX_SWITCH_TURN, MAX_SWITCH_TURN, 0),
      };
    case 'deal':
      return {
        kind,
        delayMs,
        extra,
        deck: readSwitchTarget(raw['deck']),
        count: readSwitchCount(raw['count'], 1, MAX_SWITCH_DEAL, 1),
        to: readSwitchWord(raw['to'], SWITCH_DEAL_HANDS),
      };
    case 'handout':
      return {
        kind,
        delayMs,
        extra,
        title: readSwitchText(raw['title']),
        image: readSwitchTarget(raw['image']),
        text: readSwitchText(raw['text']),
      };
    case 'clock':
      return {
        kind,
        delayMs,
        extra,
        move: readSwitchWord(raw['move'], SWITCH_CLOCK_MOVES),
        steps: readSwitchCount(raw['steps'], -MAX_SWITCH_CLOCK_STEPS, MAX_SWITCH_CLOCK_STEPS, 1),
        period: readSwitchCount(raw['period'], 0, MAX_SWITCH_PERIOD, 0),
        minutes: readSwitchCount(raw['minutes'], 0, LAST_SWITCH_MINUTE, 0),
      };
    case 'progress':
      return {
        kind,
        delayMs,
        extra,
        name: readSwitchText(raw['name']),
        by: readSwitchCount(raw['by'], -MAX_SWITCH_PROGRESS, MAX_SWITCH_PROGRESS, 1),
      };
    case 'focus':
      return {
        kind,
        delayMs,
        extra,
        on: readSwitchWord(raw['on'], SWITCH_FOCUS_ON),
        col: readSwitchCell(raw['col']),
        row: readSwitchCell(raw['row']),
        target: readSwitchTarget(raw['target']),
      };
    case 'turn':
      return {
        kind,
        delayMs,
        extra,
        move: readSwitchWord(raw['move'], SWITCH_TURN_MOVES),
        who: readSwitchWord(raw['who'], SWITCH_TURN_WHO),
        target: readSwitchTarget(raw['target']),
      };
    case 'timerStop':
      return { kind, delayMs, extra, title: readSwitchText(raw['title']) };
  }
}

/** An action that works on the room, as it is stored. */
export function writeEffectAction(action: SwitchEffectAction): Record<string, unknown> {
  const { extra, ...fields } = action;
  const written: Record<string, unknown> = { ...extra };
  for (const [key, value] of Object.entries(fields)) {
    written[key] = typeof value === 'object' && value !== null ? { ...value } : value;
  }
  return written;
}

function nothingNamed(): SwitchTargetRef {
  return { identifier: '', name: '' };
}

/** A fresh action of a kind that works on the room, with nothing chosen in it yet. */
export function newEffectAction(kind: SwitchEffectKind): SwitchEffectAction {
  const base = { delayMs: 0, extra: {} };
  switch (kind) {
    case 'switch':
      return { ...base, kind, target: { ...nothingNamed(), face: '' }, move: 'press' };
    case 'flag':
      return { ...base, kind, name: '', move: 'add', value: 1 };
    case 'area':
      return { ...base, kind, centre: 'host', radius: 1, side: 'all', line: '', sharedRoll: false };
    case 'move':
      return { ...base, kind, target: nothingNamed(), place: 'by', col: 0, row: 0, dx: 0, dy: 0, lift: 0, turn: 0 };
    case 'deal':
      return { ...base, kind, deck: nothingNamed(), count: 1, to: 'piece' };
    case 'handout':
      return { ...base, kind, title: '', image: nothingNamed(), text: '' };
    case 'clock':
      return { ...base, kind, move: 'advance', steps: 1, period: 0, minutes: 0 };
    case 'progress':
      return { ...base, kind, name: '', by: 1 };
    case 'focus':
      return { ...base, kind, on: 'host', col: 0, row: 0, target: nothingNamed() };
    case 'turn':
      return { ...base, kind, move: 'add', who: 'made', target: nothingNamed() };
    case 'timerStop':
      return { ...base, kind, title: '' };
  }
}

/** Whether an action that works on the room would do anything, as set. */
export function effectDoesAnything(action: SwitchEffectAction): boolean {
  switch (action.kind) {
    case 'switch':
      return namesSwitchTarget(action.target);
    case 'flag':
      return action.name.trim().length > 0;
    case 'area':
      return action.line.trim().length > 0;
    case 'move':
      return (
        namesSwitchTarget(action.target) &&
        (action.place === 'to' ||
          (action.place === 'by' && (action.dx !== 0 || action.dy !== 0)) ||
          action.lift !== 0 ||
          action.turn !== 0)
      );
    case 'deal':
      return namesSwitchTarget(action.deck);
    case 'handout':
      return action.title.trim().length > 0 || action.text.trim().length > 0 || namesSwitchTarget(action.image);
    case 'clock':
      return action.move !== 'advance' || action.steps !== 0;
    case 'progress':
      return action.name.trim().length > 0 && action.by !== 0;
    case 'focus':
      return action.on !== 'thing' || namesSwitchTarget(action.target);
    case 'turn':
      return action.move !== 'add' || action.who !== 'target' || namesSwitchTarget(action.target);
    case 'timerStop':
      return action.title.trim().length > 0;
  }
}

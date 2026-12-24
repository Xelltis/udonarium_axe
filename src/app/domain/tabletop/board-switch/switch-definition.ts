import {
  effectDoesAnything,
  isSwitchEffectKind,
  newEffectAction,
  readEffectAction,
  SWITCH_EFFECT_KINDS,
  SwitchEffectAction,
  SwitchEffectKind,
  writeEffectAction,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import {
  isSwitchHeardWritten,
  noSwitchHeard,
  readSwitchHeard,
  SwitchHeard,
  writeSwitchHeard,
} from '@axe/domain/tabletop/board-switch/switch-heard';
import {
  isSwitchNestedKind,
  listsInside,
  newNestedAction,
  readNestedAction,
  SWITCH_NESTED_KINDS,
  SwitchNestedAction,
  SwitchNestedKind,
  withListsInside,
  writeNestedAction,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';
import {
  isSwitchRecord,
  namesSwitchTarget,
  readSwitchCell,
  readSwitchFlag,
  readSwitchTarget,
  readSwitchText,
  readSwitchWord,
  switchLeftOver,
} from '@axe/domain/tabletop/board-switch/switch-read';
import {
  readSwitchRequirements,
  SwitchRequirement,
  writeSwitchRequirements,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import { CarryHeight, readCarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { asTriggerRepeat, DEFAULT_TRIGGER_REPEAT, TriggerRepeat } from '@axe/domain/tabletop/trigger-event';

/**
 * Who a switch speaks as.
 *
 * `presser` is whoever pressed it, as the piece they have picked to speak as, which is how a
 * line typed into the chat would go out. `host` is the thing the switch sits on, speaking under
 * its own name, which is how a door or a chest describes itself. `system` is the room's own voice.
 */
export const SWITCH_SPEAKERS = ['presser', 'host', 'system'] as const;

export type SwitchSpeaker = (typeof SWITCH_SPEAKERS)[number];

export const DEFAULT_SWITCH_SPEAKER: SwitchSpeaker = 'presser';

/**
 * The kinds of thing a switch can be set to do, as the editor and the AI link offer them. This
 * version reads and writes the kinds that hold lists and the kinds that work on the room besides
 * (`SWITCH_NESTED_KINDS`, `SWITCH_EFFECT_KINDS`), and keeps them whole.
 */
export const SWITCH_ACTION_KINDS = [
  'say',
  'secret',
  'sound',
  'effect',
  'cutIn',
  'reveal',
  'conceal',
  'door',
  'removeSelf',
  'spawn',
  'showTable',
  'scene',
  'carry',
  'tableSetting',
  'battle',
] as const;

export type SwitchActionKind = (typeof SWITCH_ACTION_KINDS)[number] | SwitchNestedKind | SwitchEffectKind;

/** As long as a switch will wait between one thing and the next, and no longer. */
export const MAX_SWITCH_DELAY_MS = 10_000;

/**
 * As many things as one switch may do, those held inside others and those of both its lists
 * counted, so a pasted file cannot hold the room up for an hour.
 */
export const MAX_SWITCH_ACTIONS = 60;

/**
 * As many things as an older version reads off a switch. A switch that does more is written so
 * that an older version reads it as doing nothing, rather than as doing its first twenty.
 */
export const LEGACY_SWITCH_ACTIONS = 20;

/** How many lists deep actions may sit inside other actions. A list deeper still is read as empty. */
export const MAX_SWITCH_DEPTH = 3;

/**
 * The kinds of action a press does in this version, which the master's panel and the AI link write:
 * every kind this version knows. An action of a kind a newer version wrote is read and kept as it
 * came, and does nothing.
 */
export const WORKING_SWITCH_KINDS: readonly SwitchActionKind[] = [
  ...SWITCH_ACTION_KINDS,
  ...SWITCH_NESTED_KINDS,
  ...SWITCH_EFFECT_KINDS,
];

/** Whether a press does an action of a kind in this version. */
export function isWorkingSwitchKind(kind: unknown): kind is SwitchActionKind {
  return (WORKING_SWITCH_KINDS as readonly unknown[]).includes(kind);
}

/**
 * Whether an action of a kind may be written in a list at a depth: a kind a press does, and one that
 * holds lists of its own only where a list put inside it is still read back.
 */
export function switchKindFitsAt(kind: unknown, depth: number): kind is SwitchActionKind {
  return isWorkingSwitchKind(kind) && (!isSwitchNestedKind(kind) || depth < MAX_SWITCH_DEPTH);
}

/** As far away as a switch can ask the presser's piece to stand, in cells. */
export const MAX_SWITCH_RANGE = 99;

/**
 * Who reads a line kept back from the room: the presser and the master, or the master alone.
 *
 * What a search turns up is for whoever searched, and a trip wire the party is not meant to notice
 * is for the master; either way the rest of the room sees only that something was kept back.
 */
export const SWITCH_SECRET_READERS = ['presser', 'master'] as const;

export type SwitchSecretReader = (typeof SWITCH_SECRET_READERS)[number];

/** What every action of a switch has. */
export interface SwitchActionBase {
  /** How long to wait after the thing before this one. The first runs at once. */
  delayMs: number;
  /** Whatever a newer version wrote on this action and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

/** A line spoken into the chat, with dice rolled and references filled in as a typed line would be. */
export interface SwitchSay extends SwitchActionBase {
  kind: 'say';
  text: string;
}

/** A line kept back from the room, which only the presser and the master, or the master alone, read. */
export interface SwitchSecret extends SwitchActionBase {
  kind: 'secret';
  text: string;
  to: SwitchSecretReader;
}

/** Something played by name: a sound, an effect or a cut-in. */
export interface SwitchCue extends SwitchActionBase {
  kind: 'sound' | 'effect' | 'cutIn';
  name: string;
}

/**
 * Something on the table, named the way a map carried into another room can still find it: by what
 * it was in the room it was chosen in, and failing that by what it is called.
 */
export interface SwitchTargetRef {
  identifier: string;
  name: string;
}

interface SwitchTargetAction extends SwitchActionBase {
  target: SwitchTargetRef;
}

/** Where the copies a reveal sets out go: where the thing was, round the switch, or round the presser. */
export const SWITCH_COPY_PLACES = ['origin', 'host', 'presser'] as const;

export type SwitchCopyPlace = (typeof SWITCH_COPY_PLACES)[number];

/**
 * Something the master put out of sight, brought back to where it was; or, where it shows copies,
 * as many copies of it set out each time, the thing itself left out of sight.
 */
export interface SwitchReveal extends SwitchTargetAction {
  kind: 'reveal';
  copy: boolean;
  /** How many copies each press sets out, where it shows copies. */
  count: number;
  place: SwitchCopyPlace;
}

/** Something on the table, put out of sight where it stands. */
export interface SwitchConceal extends SwitchTargetAction {
  kind: 'conceal';
}

export type SwitchShowHide = SwitchReveal | SwitchConceal;

/** What a switch does to a door: opens it, shuts it, or turns it the other way from how it stands. */
export const SWITCH_DOOR_MOVES = ['toggle', 'open', 'close'] as const;

export type SwitchDoorMove = (typeof SWITCH_DOOR_MOVES)[number];

/** What a switch does to a door where nothing readable says, which is what a lever by a door does. */
export const DEFAULT_SWITCH_DOOR_MOVE: SwitchDoorMove = 'toggle';

/**
 * A door on the table opened, shut or turned the other way, as the master's mechanism does it: past
 * its lock, which it leaves as it is, and whoever presses it, shown the door or not.
 */
export interface SwitchDoor extends SwitchTargetAction {
  kind: 'door';
  move: SwitchDoorMove;
}

/** As many copies as one press may set down, so a slip of the keyboard does not fill the table. */
export const MAX_SWITCH_SPAWN = 10;

/** Where copies are set down: round the switch, or round the presser's piece. */
export const SWITCH_SPAWN_PLACES = ['host', 'presser'] as const;

export type SwitchSpawnPlace = (typeof SWITCH_SPAWN_PLACES)[number];

/**
 * Copies of a piece set down on the table, as many as asked for, nearest first round where they
 * are to stand. The piece copied is left where it is, which is usually the graveyard or somewhere
 * out of sight, kept for the purpose.
 */
export interface SwitchSpawn extends SwitchTargetAction {
  kind: 'spawn';
  count: number;
  place: SwitchSpawnPlace;
}

/** Everybody's view turned to another table, which is how a scene changes. */
export interface SwitchShowTable extends SwitchActionBase {
  kind: 'showTable';
  table: SwitchTargetRef;
}

/**
 * A scene put on for whoever pressed the switch, as the game master set it up: the table it shows,
 * its look, its characters and its sounds, with the music left as it is, or every piece where it
 * stands, where asked.
 */
export interface SwitchScene extends SwitchActionBase {
  kind: 'scene';
  scene: SwitchTargetRef;
  keepBgm: boolean;
  keepCast: boolean;
}

/**
 * The presser's piece carried to a cell, on the table being looked at or on another, which turns
 * the room's view with it the way a pitfall to the floor below does.
 */
export interface SwitchCarry extends SwitchActionBase {
  kind: 'carry';
  col: number;
  row: number;
  /** The table it is carried onto. Empty keeps it on the one being looked at. */
  table: SwitchTargetRef;
  /** How high it is set down, in cells, or null for on top of whatever stands on the cell. */
  height: CarryHeight;
}

/** What a switch does to a setting of the table: leaves it, turns it on, or turns it off. */
export const SWITCH_TOGGLES = ['keep', 'on', 'off'] as const;

export type SwitchToggle = (typeof SWITCH_TOGGLES)[number];

/** As many ambient sounds as a switch puts on at once. */
export const MAX_SWITCH_BGS = 4;

/**
 * The table being looked at changed: its darkness, its fog, its picture, the music, and the
 * ambient sounds.
 */
export interface SwitchTableSetting extends SwitchActionBase {
  kind: 'tableSetting';
  darkness: SwitchToggle;
  fog: SwitchToggle;
  /** The picture laid on the table. Empty leaves it. */
  image: SwitchTargetRef;
  /** The music to put on. Empty leaves whatever is playing. */
  bgm: SwitchTargetRef;
  /** Whether the music stops, which it does before anything is put on. */
  bgmStop: boolean;
  /** The ambient sounds to put on. None leaves whatever is playing. */
  bgs: SwitchTargetRef[];
  /** Whether the ambient sounds playing stop, which they do before anything is put on. */
  bgsStop: boolean;
}

/**
 * The thing the switch sits on taken away once it has done everything else: a block is taken off
 * the table, and painted ground is put away where only the master sees it.
 */
export interface SwitchRemoveSelf extends SwitchActionBase {
  kind: 'removeSelf';
}

/**
 * The battle stage played for the room, with the pieces the master put on its two sides: whose turn
 * it is strikes if they stand in the lineup, then the presser's piece, then the first on the left.
 */
export interface SwitchBattle extends SwitchActionBase {
  kind: 'battle';
}

/**
 * Something a newer version knows how to do and this one does not.
 *
 * Kept whole rather than read as something this version does know: a switch that makes monsters
 * appear, read by a version that cannot, is better left doing nothing than saying its settings
 * aloud in the chat.
 */
export interface SwitchUnknownAction extends SwitchActionBase {
  kind: 'unknown';
  /** The action as it was written, its own kind included. */
  raw: Record<string, unknown>;
}

export type SwitchAction =
  | SwitchSay
  | SwitchSecret
  | SwitchCue
  | SwitchReveal
  | SwitchConceal
  | SwitchDoor
  | SwitchRemoveSelf
  | SwitchSpawn
  | SwitchShowTable
  | SwitchScene
  | SwitchCarry
  | SwitchTableSetting
  | SwitchBattle
  | SwitchNestedAction
  | SwitchEffectAction
  | SwitchUnknownAction;

/**
 * When a switch goes off: when it is pressed, when a piece ends its move on it, when a piece steps
 * on it on the way, when a piece ends its move beside it, or when a line it listens for is said.
 */
export const SWITCH_MOMENTS = ['press', 'stop', 'enter', 'adjacent', 'heard'] as const;

export type SwitchMoment = (typeof SWITCH_MOMENTS)[number];

/** How a switch goes: the same each time, or on and off by turns, with a list for each. */
export const SWITCH_FLOWS = ['same', 'toggle'] as const;

export type SwitchFlow = (typeof SWITCH_FLOWS)[number];

/** What a switch is called and what it does when it is pressed. */
export interface SwitchDefinition {
  /** What is written beside it for whoever is looking at the table. */
  label: string;
  speaker: SwitchSpeaker;
  /** The chat tab it speaks into, by identifier. Empty speaks into the tab the presser has open. */
  tab: string;
  /** The dice system its lines are rolled under. Empty takes the speaker's or the room's. */
  gameType: string;
  /** Whether somebody watching may press it, where the tab lets watchers speak. */
  guests: boolean;
  /**
   * How near the presser's piece has to stand, in cells counted the way pieces step. Nought lets
   * it be pressed from anywhere.
   */
  range: number;
  /** Whether it can only be pressed by somebody who can see it. */
  needsSight: boolean;
  /** How often it can be pressed, in the words painted ground uses. */
  repeat: TriggerRepeat;
  /** When it goes off, in the order of `SWITCH_MOMENTS`; never none. */
  when: SwitchMoment[];
  /** What it listens for, kept while it does not listen as well, so that it is there to listen for again. */
  heard: SwitchHeard;
  flow: SwitchFlow;
  /** What has to hold before it can be pressed. */
  requires: SwitchRequirement[];
  /** The words shown where what it requires does not hold. Empty shows the usual words. */
  refusal: string;
  /** What it does; for a switch going on and off by turns, what it does as it goes on. */
  actions: SwitchAction[];
  /** What a switch going on and off by turns does as it goes off. */
  offActions: SwitchAction[];
  /** Whatever a newer version wrote on the switch and this one cannot read, kept as it came. */
  extra: Record<string, unknown>;
}

export function defaultSwitchDefinition(): SwitchDefinition {
  return {
    label: '',
    speaker: DEFAULT_SWITCH_SPEAKER,
    tab: '',
    gameType: '',
    guests: false,
    range: 0,
    needsSight: false,
    repeat: DEFAULT_TRIGGER_REPEAT,
    when: ['press'],
    heard: noSwitchHeard(),
    flow: 'same',
    requires: [],
    refusal: '',
    actions: [],
    offActions: [],
    extra: {},
  };
}

/**
 * Whether a switch asks anything of whoever presses it past what every switch starts with: a limit
 * on how often, a distance, sight of it, watchers let in, something that has to hold, or words of
 * its own for a press turned away. The panel opens with what a switch asks shown where it asks
 * anything, and folded away where it asks nothing.
 */
export function switchAsksOfPresser(definition: SwitchDefinition): boolean {
  const usual = defaultSwitchDefinition();
  return (
    definition.repeat !== usual.repeat ||
    definition.range !== usual.range ||
    definition.needsSight !== usual.needsSight ||
    definition.guests !== usual.guests ||
    definition.requires.length > 0 ||
    definition.refusal !== usual.refusal
  );
}

const DEFINITION_KEYS = [
  'v',
  'label',
  'speaker',
  'tab',
  'gameType',
  'guests',
  'range',
  'needsSight',
  'repeat',
  'actions',
  'steps',
  'offSteps',
  'when',
  'heard',
  'flow',
  'requires',
  'refusal',
];
const SAY_KEYS = ['kind', 'delayMs', 'text'];
const SECRET_KEYS = ['kind', 'delayMs', 'text', 'to'];
const TARGET_KEYS = ['kind', 'delayMs', 'target'];
const REVEAL_KEYS = ['kind', 'delayMs', 'target', 'copy', 'count', 'place'];
const DOOR_KEYS = ['kind', 'delayMs', 'target', 'move'];
const BARE_KEYS = ['kind', 'delayMs'];
const SPAWN_KEYS = ['kind', 'delayMs', 'target', 'count', 'place'];
const SHOW_TABLE_KEYS = ['kind', 'delayMs', 'table'];
const SCENE_KEYS = ['kind', 'delayMs', 'scene', 'keepBgm', 'keepCast'];
const CARRY_KEYS = ['kind', 'delayMs', 'col', 'row', 'table', 'height'];
const TABLE_SETTING_KEYS = ['kind', 'delayMs', 'darkness', 'fog', 'image', 'bgm', 'bgmStop', 'bgs', 'bgsStop'];
const CUE_KEYS = ['kind', 'delayMs', 'name'];

function readToggle(value: unknown): SwitchToggle {
  return value === 'on' || value === 'off' ? value : 'keep';
}

/** A wait read from what was stored, as a whole number of milliseconds from none to the longest. */
export function clampSwitchDelay(value: unknown): number {
  const held = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(held) || held <= 0) return 0;
  return Math.min(MAX_SWITCH_DELAY_MS, Math.round(held));
}

/** A reach read from what was stored, as a whole number of cells from none to the farthest. */
export function clampSwitchRange(value: unknown): number {
  const held = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(held) || held <= 0) return 0;
  return Math.min(MAX_SWITCH_RANGE, Math.round(held));
}

/** How many copies a press sets down, from one to the most. */
export function clampSwitchSpawn(value: unknown): number {
  const held = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(held) || held < 1) return 1;
  return Math.min(MAX_SWITCH_SPAWN, Math.round(held));
}

function readSecretReader(value: unknown): SwitchSecretReader {
  return value === 'master' ? 'master' : 'presser';
}

/** What a switch does to a door, read from what was stored; anything it cannot read turns the door. */
export function readSwitchDoorMove(value: unknown): SwitchDoorMove {
  return typeof value === 'string' && (SWITCH_DOOR_MOVES as readonly string[]).includes(value)
    ? (value as SwitchDoorMove)
    : DEFAULT_SWITCH_DOOR_MOVE;
}

function readSpeaker(value: unknown): SwitchSpeaker {
  return typeof value === 'string' && (SWITCH_SPEAKERS as readonly string[]).includes(value)
    ? (value as SwitchSpeaker)
    : DEFAULT_SWITCH_SPEAKER;
}

/**
 * When a switch goes off, read from what was stored or handed over: the moments named, in the order
 * of `SWITCH_MOMENTS` and each once, and a press where none is named.
 */
export function readSwitchMoments(value: unknown): SwitchMoment[] {
  const named = Array.isArray(value) ? value : [];
  const moments = SWITCH_MOMENTS.filter((moment) => named.includes(moment));
  return moments.length > 0 ? moments : ['press'];
}

function readBgs(value: unknown): SwitchTargetRef[] {
  if (!Array.isArray(value)) return [];
  return value.map(readSwitchTarget).filter(namesSwitchTarget).slice(0, MAX_SWITCH_BGS);
}

/**
 * How many more actions may still be read or written off one switch, shared by every list it holds
 * so that the most it does is counted across them all.
 */
interface SwitchBudget {
  left: number;
}

/** Reads one action, its lists one level further in, or null where it is nothing this version can keep. */
function readAction(raw: unknown, depth: number, budget: SwitchBudget): SwitchAction | null {
  if (!isSwitchRecord(raw)) return null;
  const delayMs = clampSwitchDelay(raw['delayMs']);
  const kind = raw['kind'];
  if (kind === 'say') return { kind, text: readSwitchText(raw['text']), delayMs, extra: switchLeftOver(raw, SAY_KEYS) };
  if (kind === 'secret') {
    return {
      kind,
      text: readSwitchText(raw['text']),
      to: readSecretReader(raw['to']),
      delayMs,
      extra: switchLeftOver(raw, SECRET_KEYS),
    };
  }
  if (kind === 'sound' || kind === 'effect' || kind === 'cutIn') {
    return { kind, name: readSwitchText(raw['name']), delayMs, extra: switchLeftOver(raw, CUE_KEYS) };
  }
  if (kind === 'reveal') {
    return {
      kind,
      target: readSwitchTarget(raw['target']),
      copy: readSwitchFlag(raw['copy']),
      count: clampSwitchSpawn(raw['count']),
      place: readSwitchWord(raw['place'], SWITCH_COPY_PLACES),
      delayMs,
      extra: switchLeftOver(raw, REVEAL_KEYS),
    };
  }
  if (kind === 'conceal') {
    return { kind, target: readSwitchTarget(raw['target']), delayMs, extra: switchLeftOver(raw, TARGET_KEYS) };
  }
  if (kind === 'door') {
    return {
      kind,
      target: readSwitchTarget(raw['target']),
      move: readSwitchDoorMove(raw['move']),
      delayMs,
      extra: switchLeftOver(raw, DOOR_KEYS),
    };
  }
  if (kind === 'removeSelf' || kind === 'battle') return { kind, delayMs, extra: switchLeftOver(raw, BARE_KEYS) };
  if (kind === 'showTable')
    return { kind, table: readSwitchTarget(raw['table']), delayMs, extra: switchLeftOver(raw, SHOW_TABLE_KEYS) };
  if (kind === 'scene') {
    return {
      kind,
      scene: readSwitchTarget(raw['scene']),
      keepBgm: raw['keepBgm'] === true,
      keepCast: raw['keepCast'] === true,
      delayMs,
      extra: switchLeftOver(raw, SCENE_KEYS),
    };
  }
  if (kind === 'carry') {
    return {
      kind,
      col: readSwitchCell(raw['col']),
      row: readSwitchCell(raw['row']),
      table: readSwitchTarget(raw['table']),
      height: readCarryHeight(raw['height']),
      delayMs,
      extra: switchLeftOver(raw, CARRY_KEYS),
    };
  }
  if (kind === 'tableSetting') {
    return {
      kind,
      darkness: readToggle(raw['darkness']),
      fog: readToggle(raw['fog']),
      image: readSwitchTarget(raw['image']),
      bgm: readSwitchTarget(raw['bgm']),
      bgmStop: readSwitchFlag(raw['bgmStop']),
      bgs: readBgs(raw['bgs']),
      bgsStop: readSwitchFlag(raw['bgsStop']),
      delayMs,
      extra: switchLeftOver(raw, TABLE_SETTING_KEYS),
    };
  }
  if (kind === 'spawn') {
    return {
      kind,
      target: readSwitchTarget(raw['target']),
      count: clampSwitchSpawn(raw['count']),
      place: raw['place'] === 'presser' ? 'presser' : 'host',
      delayMs,
      extra: switchLeftOver(raw, SPAWN_KEYS),
    };
  }
  if (isSwitchNestedKind(kind)) return readNestedAction(raw, delayMs, (list) => readActions(list, depth + 1, budget));
  const effect = readEffectAction(raw, delayMs);
  if (effect) return effect;
  if (typeof kind !== 'string' || kind.length < 1) return null;
  return { kind: 'unknown', raw: { ...raw }, delayMs, extra: {} };
}

/**
 * Reads a list of actions at a depth, each taken from the budget before what it holds is read, so
 * that the first written are the ones kept. A list deeper than the deepest allowed is read as empty.
 */
function readActions(raw: unknown, depth: number, budget: SwitchBudget): SwitchAction[] {
  if (!Array.isArray(raw) || depth > MAX_SWITCH_DEPTH) return [];
  const actions: SwitchAction[] = [];
  for (const item of raw) {
    if (budget.left <= 0) break;
    budget.left--;
    const action = readAction(item, depth, budget);
    if (action) actions.push(action);
    else budget.left++;
  }
  return actions;
}

/**
 * Reads a switch back from what it stored, or a switch that does nothing where there is nothing
 * readable to read.
 *
 * Forgiving throughout: an action it cannot make sense of is dropped rather than taking the rest
 * with it, and whatever a newer version wrote that this one cannot read is kept so that writing
 * the switch back hands it on unchanged. A switch written with steps (`encodeSwitchDefinition`) is
 * read from them, else from the actions an older version wrote.
 *
 * What a switch listens for says itself whether it listens, since an older version writing the
 * switch back keeps it whole and leaves the moment it does not know out of `when`. One that does
 * nothing but listen keeps what it does there as well, out of an older version's reach, and is read
 * so for as long as no older version has given it something to do as it is pressed.
 */
export function parseSwitchDefinition(stored: string | null | undefined): SwitchDefinition {
  const fallback = defaultSwitchDefinition();
  if (typeof stored !== 'string' || stored.trim().length < 1) return fallback;
  let held: unknown;
  try {
    held = JSON.parse(stored);
  } catch {
    return fallback;
  }
  if (!isSwitchRecord(held)) return fallback;
  const stepped = Array.isArray(held['steps']);
  const listening = isSwitchRecord(held['heard']) ? held['heard'] : {};
  const moments = readSwitchMoments(held['when']);
  const listens = moments.includes('heard') || (isSwitchRecord(held['heard']) && !readSwitchFlag(listening['off']));
  const onlyListens =
    listens &&
    Array.isArray(listening['steps']) &&
    ![held['actions'], held['steps'], held['offSteps']].some((list) => Array.isArray(list) && list.length > 0);
  const lists = onlyListens
    ? listening
    : { steps: stepped ? held['steps'] : held['actions'], offSteps: held['offSteps'] };
  const budget: SwitchBudget = { left: MAX_SWITCH_ACTIONS };
  const actions = readActions(lists['steps'], 0, budget);
  const offActions = stepped || onlyListens ? readActions(lists['offSteps'], 0, budget) : [];
  return {
    label: readSwitchText(held['label']),
    speaker: readSpeaker(held['speaker']),
    tab: readSwitchText(held['tab']),
    gameType: readSwitchText(held['gameType']),
    guests: readSwitchFlag(held['guests']),
    range: clampSwitchRange(held['range']),
    needsSight: readSwitchFlag(held['needsSight']),
    repeat: asTriggerRepeat(held['repeat']),
    when: onlyListens ? ['heard'] : readSwitchMoments([...moments, ...(listens ? ['heard'] : [])]),
    heard: readSwitchHeard(held['heard'], (list) => readActions(list, 0, budget)),
    flow: readSwitchWord(held['flow'], SWITCH_FLOWS),
    requires: readSwitchRequirements(held['requires']),
    refusal: readSwitchText(held['refusal']),
    actions,
    offActions,
    extra: switchLeftOver(held, DEFINITION_KEYS),
  };
}

function writeTarget(ref: SwitchTargetRef): SwitchTargetRef {
  return { identifier: ref.identifier, name: ref.name };
}

/** Writes one action, its lists one level further in. */
function writeAction(action: SwitchAction, depth: number, budget: SwitchBudget): Record<string, unknown> {
  switch (action.kind) {
    case 'say':
      return { ...action.extra, kind: action.kind, delayMs: action.delayMs, text: action.text };
    case 'secret':
      return { ...action.extra, kind: action.kind, delayMs: action.delayMs, text: action.text, to: action.to };
    case 'sound':
    case 'effect':
    case 'cutIn':
      return { ...action.extra, kind: action.kind, delayMs: action.delayMs, name: action.name };
    case 'reveal': {
      const written = {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        target: writeTarget(action.target),
      };
      if (!action.copy) return written;
      return { ...written, copy: true, count: clampSwitchSpawn(action.count), place: action.place };
    }
    case 'conceal':
      return { ...action.extra, kind: action.kind, delayMs: action.delayMs, target: writeTarget(action.target) };
    case 'door':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        target: writeTarget(action.target),
        move: action.move,
      };
    case 'removeSelf':
    case 'battle':
      return { ...action.extra, kind: action.kind, delayMs: action.delayMs };
    case 'showTable':
      return { ...action.extra, kind: action.kind, delayMs: action.delayMs, table: writeTarget(action.table) };
    case 'scene':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        scene: writeTarget(action.scene),
        keepBgm: action.keepBgm,
        ...(action.keepCast ? { keepCast: true } : {}),
      };
    case 'carry':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        col: action.col,
        row: action.row,
        table: writeTarget(action.table),
        ...(action.height !== null ? { height: action.height } : {}),
      };
    case 'tableSetting': {
      const written = {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        darkness: action.darkness,
        fog: action.fog,
        image: writeTarget(action.image),
        bgm: writeTarget(action.bgm),
        bgmStop: action.bgmStop,
      };
      if (!usesBgs(action)) return written;
      return { ...written, bgs: action.bgs.slice(0, MAX_SWITCH_BGS).map(writeTarget), bgsStop: action.bgsStop };
    }
    case 'spawn':
      return {
        ...action.extra,
        kind: action.kind,
        delayMs: action.delayMs,
        target: writeTarget(action.target),
        count: clampSwitchSpawn(action.count),
        place: action.place,
      };
    case 'branch':
    case 'choice':
    case 'random':
    case 'timer':
      return writeNestedAction(action, (list) => writeActions(list, depth + 1, budget));
    case 'unknown':
      return { ...action.raw, delayMs: action.delayMs };
    default:
      return writeEffectAction(action);
  }
}

/** Writes a list of actions at a depth, within the same budget and depth reading keeps to. */
function writeActions(
  actions: readonly SwitchAction[],
  depth: number,
  budget: SwitchBudget
): Record<string, unknown>[] {
  if (depth > MAX_SWITCH_DEPTH) return [];
  const written: Record<string, unknown>[] = [];
  for (const action of actions) {
    if (budget.left <= 0) break;
    budget.left--;
    written.push(writeAction(action, depth, budget));
  }
  return written;
}

function usesBgs(action: SwitchTableSetting): boolean {
  return action.bgsStop || action.bgs.some(namesSwitchTarget);
}

/** Whether an action, or any held inside it, is one an older version would not do as written. */
function needsNewer(action: SwitchAction): boolean {
  if (action.kind === 'reveal') return action.copy;
  if (action.kind === 'tableSetting') return usesBgs(action);
  if (isSwitchNestedKind(action.kind) || isSwitchEffectKind(action.kind)) return true;
  return false;
}

/** Every action of a list and every action held inside those, in the order they are written. */
export function everySwitchAction(actions: readonly SwitchAction[]): SwitchAction[] {
  const every: SwitchAction[] = [];
  for (const action of actions) {
    every.push(action);
    if (isSwitchNestedKind(action.kind)) {
      for (const list of listsInside(action as SwitchNestedAction)) every.push(...everySwitchAction(list));
    }
  }
  return every;
}

/**
 * Every action a switch holds, with every action held inside those: what it does as it is pressed,
 * either way it goes, and what each word it listens for does on its own, whether it listens now or not.
 */
export function switchActionsOf(definition: SwitchDefinition): SwitchAction[] {
  return everySwitchAction([
    ...definition.actions,
    ...definition.offActions,
    ...definition.heard.words.flatMap((word) => word.actions),
  ]);
}

function mapActions(actions: readonly SwitchAction[], change: (action: SwitchAction) => SwitchAction): SwitchAction[] {
  return actions.map((action) =>
    change(
      isSwitchNestedKind(action.kind)
        ? withListsInside(action as SwitchNestedAction, (list) => mapActions(list, change))
        : action
    )
  );
}

/**
 * The switch with every action put through a change: those of both its lists, those of the words it
 * listens for and every one held inside those, an action held inside another changed before the one
 * holding it.
 */
export function mapSwitchActions(
  definition: SwitchDefinition,
  change: (action: SwitchAction) => SwitchAction
): SwitchDefinition {
  return {
    ...definition,
    actions: mapActions(definition.actions, change),
    offActions: mapActions(definition.offActions, change),
    heard: {
      ...definition.heard,
      words: definition.heard.words.map((word) => ({ ...word, actions: mapActions(word.actions, change) })),
    },
  };
}

/**
 * Whether a switch has to be written in steps: it uses something an older version would read
 * wrongly, or does more than an older version reads. Written so, an older version reads it as a
 * switch that does nothing, so a lock it cannot read is not left open.
 */
export function switchNeedsSteps(definition: SwitchDefinition): boolean {
  const every = everySwitchAction(definition.actions);
  return (
    definition.flow !== 'same' ||
    definition.when.length !== 1 ||
    definition.when[0] !== 'press' ||
    definition.requires.length > 0 ||
    definition.refusal.trim().length > 0 ||
    definition.offActions.length > 0 ||
    every.length > LEGACY_SWITCH_ACTIONS ||
    every.some(needsNewer)
  );
}

/**
 * The switch as text, for the one place it is kept. A switch an older version can do as written
 * keeps the shape it always had; any other puts what it does in steps and leaves the actions an
 * older version reads empty.
 *
 * A switch that does nothing but listen puts what it does beside what it listens for and leaves the
 * steps empty too: an older version, to which a switch it knows no moment of is pressed, reads it as
 * one that does nothing, so that pressing it there gives nothing away.
 */
export function encodeSwitchDefinition(definition: SwitchDefinition): string {
  const budget: SwitchBudget = { left: MAX_SWITCH_ACTIONS };
  const head = {
    ...definition.extra,
    v: 1,
    label: definition.label,
    speaker: definition.speaker,
    tab: definition.tab,
    gameType: definition.gameType,
    guests: definition.guests,
    range: clampSwitchRange(definition.range),
    needsSight: definition.needsSight,
    repeat: definition.repeat,
  };
  const when = readSwitchMoments(definition.when);
  const listens = when.includes('heard');
  const onlyListens = listens && when.length === 1;
  const steps = writeActions(definition.actions, 0, budget);
  const offSteps = writeActions(definition.offActions, 0, budget);
  const heard =
    listens || isSwitchHeardWritten(definition.heard)
      ? {
          heard: {
            ...(listens ? {} : { off: true }),
            ...(onlyListens ? { steps, offSteps } : {}),
            ...writeSwitchHeard(definition.heard, (actions) => writeActions(actions, 0, budget)),
          },
        }
      : {};
  if (!switchNeedsSteps(definition)) return JSON.stringify({ ...head, ...heard, actions: steps });
  return JSON.stringify({
    ...head,
    ...heard,
    actions: [],
    steps: onlyListens ? [] : steps,
    offSteps: onlyListens ? [] : offSteps,
    when,
    flow: definition.flow,
    requires: writeSwitchRequirements(definition.requires),
    refusal: definition.refusal,
  });
}

/**
 * One list of actions as a switch stores it, within the most a switch holds, for a tool that hands
 * over a list on its own rather than the whole switch.
 */
export function writeSwitchActionList(actions: readonly SwitchAction[]): Record<string, unknown>[] {
  return writeActions(actions, 0, { left: MAX_SWITCH_ACTIONS });
}

/**
 * One list of actions read back from what a tool handed over, as forgivingly as a stored switch: as
 * many as a switch holds, or as many as given, so that a list holding more can be told by reading one
 * past the most.
 */
export function readSwitchActionList(raw: unknown, most = MAX_SWITCH_ACTIONS): SwitchAction[] {
  return readActions(raw, 0, { left: most });
}

/** A fresh action of a kind, with nothing written in it yet. */
export function newSwitchAction(kind: 'say'): SwitchSay;
export function newSwitchAction(kind: 'secret'): SwitchSecret;
export function newSwitchAction(kind: 'reveal'): SwitchReveal;
export function newSwitchAction(kind: SwitchShowHide['kind']): SwitchShowHide;
export function newSwitchAction(kind: 'door'): SwitchDoor;
export function newSwitchAction(kind: 'removeSelf'): SwitchRemoveSelf;
export function newSwitchAction(kind: 'battle'): SwitchBattle;
export function newSwitchAction(kind: 'spawn'): SwitchSpawn;
export function newSwitchAction(kind: 'showTable'): SwitchShowTable;
export function newSwitchAction(kind: 'scene'): SwitchScene;
export function newSwitchAction(kind: 'carry'): SwitchCarry;
export function newSwitchAction(kind: 'tableSetting'): SwitchTableSetting;
export function newSwitchAction(kind: SwitchCue['kind']): SwitchCue;
export function newSwitchAction<K extends SwitchNestedKind>(kind: K): Extract<SwitchNestedAction, { kind: K }>;
export function newSwitchAction<K extends SwitchEffectKind>(kind: K): Extract<SwitchEffectAction, { kind: K }>;
export function newSwitchAction(kind: SwitchActionKind): SwitchAction;
export function newSwitchAction(kind: SwitchActionKind): SwitchAction {
  if (isSwitchNestedKind(kind)) return newNestedAction(kind);
  if (isSwitchEffectKind(kind)) return newEffectAction(kind);
  if (kind === 'say') return { kind, text: '', delayMs: 0, extra: {} };
  if (kind === 'secret') return { kind, text: '', to: 'presser', delayMs: 0, extra: {} };
  if (kind === 'reveal') {
    return {
      kind,
      target: { identifier: '', name: '' },
      copy: false,
      count: 1,
      place: 'origin',
      delayMs: 0,
      extra: {},
    };
  }
  if (kind === 'conceal') return { kind, target: { identifier: '', name: '' }, delayMs: 0, extra: {} };
  if (kind === 'door') {
    return { kind, target: { identifier: '', name: '' }, move: DEFAULT_SWITCH_DOOR_MOVE, delayMs: 0, extra: {} };
  }
  if (kind === 'removeSelf' || kind === 'battle') return { kind, delayMs: 0, extra: {} };
  if (kind === 'spawn') {
    return { kind, target: { identifier: '', name: '' }, count: 1, place: 'host', delayMs: 0, extra: {} };
  }
  if (kind === 'showTable') return { kind, table: { identifier: '', name: '' }, delayMs: 0, extra: {} };
  if (kind === 'scene')
    return { kind, scene: { identifier: '', name: '' }, keepBgm: false, keepCast: false, delayMs: 0, extra: {} };
  if (kind === 'carry') {
    return { kind, col: 0, row: 0, table: { identifier: '', name: '' }, height: null, delayMs: 0, extra: {} };
  }
  if (kind === 'tableSetting') {
    return {
      kind,
      darkness: 'keep',
      fog: 'keep',
      image: { identifier: '', name: '' },
      bgm: { identifier: '', name: '' },
      bgmStop: false,
      bgs: [],
      bgsStop: false,
      delayMs: 0,
      extra: {},
    };
  }
  return { kind, name: '', delayMs: 0, extra: {} };
}

/** Whether one action would do anything this version knows how to do, those held inside it counted. */
function actionDoesAnything(action: SwitchAction): boolean {
  switch (action.kind) {
    case 'say':
    case 'secret':
      return action.text.trim().length > 0;
    case 'reveal':
    case 'conceal':
    case 'door':
    case 'spawn':
      return namesSwitchTarget(action.target);
    case 'removeSelf':
    case 'carry':
    case 'battle':
      return true;
    case 'showTable':
      return namesSwitchTarget(action.table);
    case 'scene':
      return namesSwitchTarget(action.scene);
    case 'tableSetting':
      return (
        action.darkness !== 'keep' ||
        action.fog !== 'keep' ||
        namesSwitchTarget(action.image) ||
        namesSwitchTarget(action.bgm) ||
        action.bgmStop ||
        usesBgs(action)
      );
    case 'sound':
    case 'effect':
    case 'cutIn':
      return action.name.trim().length > 0;
    case 'choice':
      return action.options.length > 0;
    case 'timer':
      return true;
    case 'branch':
    case 'random':
      return listsInside(action).some((list) => list.some(actionDoesAnything));
    case 'unknown':
      return false;
    default:
      return effectDoesAnything(action);
  }
}

/** Whether a list of actions would do anything this version knows how to do. */
export function listDoesAnything(actions: readonly SwitchAction[]): boolean {
  return actions.some(actionDoesAnything);
}

/** Whether pressing the switch would do anything this version knows how to do, either way it goes. */
export function switchDoesAnything(definition: SwitchDefinition): boolean {
  return listDoesAnything(definition.actions) || listDoesAnything(definition.offActions);
}

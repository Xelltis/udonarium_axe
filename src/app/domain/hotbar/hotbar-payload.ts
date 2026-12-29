import { clamp } from '@axe/core/util/clamp';
import { readPictureEffects, writePictureEffects } from '@axe/domain/character/picture-effect';
import type { PictureEffectWholeChange } from '@axe/domain/character/picture-effect-words';
import { holdsHotbarCell, HotbarCell } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';
import {
  asSolidKind,
  DEFAULT_SOLID_HEIGHT,
  DEFAULT_SOLID_REACH,
  SolidKind,
} from '@axe/domain/tabletop/solid/solid-kind';
import { CharacterPanelName, DEFAULT_CHARACTER_PANEL, toCharacterPanelName } from '@axe/domain/ui/room-panel';

export type EffectCastMode = 'cast' | 'field' | 'preview';
export type TurnAction = 'next' | 'prev' | 'reset';
/** What a slot that changes a piece's look does to the effects on its picture: leaves them, lays its own, or takes them off. */
export type PictureEffectAction = 'keep' | 'lay' | 'clear';

export type RangeSlotOptions = Extract<HotbarPayload, { kind: 'range' }>;

/** As long as a reader will wait for the next step of a group, and no longer. */
export const MAX_STEP_DELAY_MS = 10_000;

/**
 * One slot a group runs.
 *
 * The slot itself is named, so the group follows it when the reader drags it somewhere else.
 * A bar read in from a file makes its slots afresh under new identifiers, and there the cell
 * it sat in is what finds it again.
 */
export interface HotbarStep extends HotbarCell {
  slotIdentifier: string;
  /** How long to wait after the step before this one. The first step of a group runs at once. */
  delayMs: number;
}

export type HotbarPayload =
  | {
      kind: 'chat';
      tab: string;
      gameType: string;
      /** Which of its colours the piece says the line in; 0, as every slot made here has it, for the one it speaks in. */
      colorIndex: number;
    }
  | { kind: 'effect'; mode: EffectCastMode; onSelf: boolean }
  | {
      kind: 'range';
      dock: boolean;
      /** Whether aiming at what the range takes in aims at the piece it follows as well. */
      takesInCaster: boolean;
      name: string;
      length: number;
      width: number;
      borderColor: string;
      fillColor: string;
      opacity: number;
      fillOutline: boolean;
      rotateSnap: boolean;
      shiftX: boolean;
      shiftY: boolean;
      /** What the range stands up as; flat where empty. */
      solid: SolidKind;
      /** How tall a column stands, how far round its caster a sphere or a column may be put, in squares. */
      solidHeight: number;
      solidReach: number;
      /** How steeply a cone or a beam points up, in degrees. */
      pitch: number;
    }
  | { kind: 'panel'; panel: CharacterPanelName }
  /**
   * An entry of the menu, by its key. The key is kept here rather than as the slot's value, so a
   * version that does not know this kind, and reads it as a chat line, finds nothing to send.
   */
  | { kind: 'menu'; command: string }
  | { kind: 'sound'; local: boolean }
  | { kind: 'cutIn'; soundOnly: boolean }
  /** The scene, by identifier and by the name it went by, and whether the music is left as it is. */
  | { kind: 'scene'; scene: string; sceneName: string; keepBgm: boolean; keepCast: boolean }
  | { kind: 'turn'; action: TurnAction }
  /**
   * A piece changing what it looks like. A part left at its "leave it" value is not touched: the
   * effects on its picture are left alone unless `pictureEffect` lays those `pictureEffectCode`
   * names in place of the ones laid before, or takes every one off. The picture and the portrait are
   * kept by the image they were chosen as beside their numbers, for them to be found again once the
   * character's pictures stand in another order; `folder` is the folder of portraits taken into use,
   * empty for all of them, and null to keep the one in use.
   */
  | {
      kind: 'appearance';
      image: number;
      imagePicture: string;
      portrait: number;
      portraitPicture: string;
      folder: string | null;
      size: number;
      pictureEffect: PictureEffectAction;
      pictureEffectCode: string;
    }
  | { kind: 'group'; steps: HotbarStep[] }
  | { kind: 'plain' };

/**
 * Whether a step and a slot are the same slot.
 *
 * The identifier is asked for first, and the cell answers where it cannot: a bar read in from
 * a file makes its slots afresh under new identifiers, and a group written before that would
 * otherwise point at nothing, so the editor would show every step of a run as gone while the
 * run itself keeps working.
 */
export function sameHotbarStep(
  step: HotbarCell & { slotIdentifier: string },
  slot: HotbarCell & { slotIdentifier: string }
): boolean {
  if (step.slotIdentifier && slot.slotIdentifier && step.slotIdentifier === slot.slotIdentifier) return true;
  return step.page === slot.page && step.slotIndex === slot.slotIndex;
}

/** What an appearance slot holds for a part it leaves alone: no image chosen, and no size given. */
export const KEEP_INDEX = -1;
export const KEEP_SIZE = 0;

export const EFFECT_MODES: readonly EffectCastMode[] = ['cast', 'field', 'preview'];
export const TURN_ACTIONS: readonly TurnAction[] = ['next', 'prev', 'reset'];
export const PICTURE_EFFECT_ACTIONS: readonly PictureEffectAction[] = ['keep', 'lay', 'clear'];

/**
 * What a slot that changes a piece's look does to the effects on its picture: null where it leaves
 * them, as every other kind of slot does, and one that lays a code naming no effect this version
 * knows does too.
 */
export function pictureEffectChangeOf(payload: HotbarPayload): PictureEffectWholeChange | null {
  if (payload.kind !== 'appearance') return null;
  if (payload.pictureEffect === 'clear') return { kind: 'clear' };
  if (payload.pictureEffect !== 'lay') return null;
  const code = writePictureEffects(readPictureEffects(payload.pictureEffectCode));
  return code !== '' ? { kind: 'lay', code } : null;
}

/** The options a new slot of this kind starts with. Kinds that take no options get a plain payload. */
export function defaultHotbarPayload(kind: HotbarSlotKind): HotbarPayload {
  switch (kind) {
    case 'chat':
      return { kind: 'chat', tab: '', gameType: '', colorIndex: 0 };
    case 'effect':
      return { kind: 'effect', mode: 'cast', onSelf: false };
    case 'range':
      return {
        kind: 'range',
        dock: true,
        takesInCaster: false,
        name: '',
        length: 0,
        width: 0,
        borderColor: '',
        fillColor: '',
        opacity: 100,
        fillOutline: false,
        rotateSnap: true,
        shiftX: false,
        shiftY: false,
        solid: '',
        solidHeight: DEFAULT_SOLID_HEIGHT,
        solidReach: DEFAULT_SOLID_REACH,
        pitch: 0,
      };
    case 'panel':
      return { kind: 'panel', panel: DEFAULT_CHARACTER_PANEL };
    case 'menu':
      return { kind: 'menu', command: '' };
    case 'sound':
      return { kind: 'sound', local: false };
    case 'cutIn':
      return { kind: 'cutIn', soundOnly: false };
    case 'scene':
      return { kind: 'scene', scene: '', sceneName: '', keepBgm: false, keepCast: false };
    case 'turn':
      return { kind: 'turn', action: 'next' };
    case 'appearance':
      return {
        kind: 'appearance',
        image: KEEP_INDEX,
        imagePicture: '',
        portrait: KEEP_INDEX,
        portraitPicture: '',
        folder: null,
        size: KEEP_SIZE,
        pictureEffect: 'keep',
        pictureEffectCode: '',
      };
    case 'group':
      return { kind: 'group', steps: [] };
    default:
      return { kind: 'plain' };
  }
}

/**
 * Reads a slot's stored options for its kind, from a JSON string or an object already parsed.
 *
 * Anything missing or of the wrong type falls back to the kind's default, so a slot written by
 * an older version, or by hand, still reads. The kind given decides the shape, not anything in
 * the stored options.
 */
export function parseHotbarPayload(kind: HotbarSlotKind, raw: unknown): HotbarPayload {
  const fallback = defaultHotbarPayload(kind);
  const held = readObject(raw);
  if (!held) return fallback;

  switch (fallback.kind) {
    case 'chat':
      return {
        kind: 'chat',
        tab: readString(held.tab, fallback.tab),
        gameType: readString(held.gameType, fallback.gameType),
        colorIndex: readIndex(held.colorIndex, fallback.colorIndex),
      };
    case 'effect':
      return {
        kind: 'effect',
        mode: readOneOf(held.mode, EFFECT_MODES, fallback.mode),
        onSelf: readBoolean(held.onSelf, fallback.onSelf),
      };
    case 'range':
      return {
        kind: 'range',
        dock: readBoolean(held.dock, fallback.dock),
        takesInCaster: readBoolean(held.takesInCaster, fallback.takesInCaster),
        name: readString(held.name, fallback.name),
        length: readIndex(held.length, fallback.length),
        width: readIndex(held.width, fallback.width),
        borderColor: readString(held.borderColor, fallback.borderColor),
        fillColor: readString(held.fillColor, fallback.fillColor),
        opacity: readPercent(held.opacity, fallback.opacity),
        fillOutline: readBoolean(held.fillOutline, fallback.fillOutline),
        rotateSnap: readBoolean(held.rotateSnap, fallback.rotateSnap),
        shiftX: readBoolean(held.shiftX, fallback.shiftX),
        shiftY: readBoolean(held.shiftY, fallback.shiftY),
        solid: asSolidKind(held.solid),
        solidHeight: readBetween(held.solidHeight, 0.1, Number.POSITIVE_INFINITY, fallback.solidHeight),
        solidReach: readBetween(held.solidReach, 0, Number.POSITIVE_INFINITY, fallback.solidReach),
        pitch: readBetween(held.pitch, -90, 90, fallback.pitch),
      };
    case 'panel':
      return { kind: 'panel', panel: toCharacterPanelName(held.panel) };
    case 'menu':
      return { kind: 'menu', command: readString(held.command, fallback.command) };
    case 'sound':
      return { kind: 'sound', local: readBoolean(held.local, fallback.local) };
    case 'cutIn':
      return { kind: 'cutIn', soundOnly: readBoolean(held.soundOnly, fallback.soundOnly) };
    case 'scene':
      return {
        kind: 'scene',
        scene: readString(held.scene, fallback.scene),
        sceneName: readString(held.sceneName, fallback.sceneName),
        keepBgm: readBoolean(held.keepBgm, fallback.keepBgm),
        keepCast: readBoolean(held.keepCast, fallback.keepCast),
      };
    case 'turn':
      return { kind: 'turn', action: readOneOf(held.action, TURN_ACTIONS, fallback.action) };
    case 'appearance':
      return {
        kind: 'appearance',
        image: readChoice(held.image, fallback.image),
        imagePicture: readString(held.imagePicture, fallback.imagePicture),
        portrait: readChoice(held.portrait, fallback.portrait),
        portraitPicture: readString(held.portraitPicture, fallback.portraitPicture),
        folder: typeof held.folder === 'string' ? held.folder : null,
        size: readIndex(held.size, fallback.size),
        pictureEffect: readOneOf(held.pictureEffect, PICTURE_EFFECT_ACTIONS, fallback.pictureEffect),
        pictureEffectCode: readString(held.pictureEffectCode, fallback.pictureEffectCode),
      };
    case 'group':
      // A group written before each step had a wait of its own kept one wait for the lot;
      // it is read as that wait before every step but the first, which is what it meant.
      return { kind: 'group', steps: readSteps(held.steps, readIndex(held.delayMs, 0)) };
    default:
      return fallback;
  }
}

/** Writes a slot's options as the JSON string a slot stores, leaving out the kind. A plain payload writes as empty. */
export function encodeHotbarPayload(payload: HotbarPayload): string {
  if (payload.kind === 'plain') return '';
  const { kind: _kind, ...rest } = payload;
  return JSON.stringify(rest);
}

function readObject(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** An index into the pictures a character carries, or {@link KEEP_INDEX} for the one it has. */
function readChoice(value: unknown, fallback: number): number {
  const held = Number(value);
  if (!Number.isFinite(held)) return fallback;
  return held < 0 ? KEEP_INDEX : Math.floor(held);
}

function readIndex(value: unknown, fallback: number): number {
  const held = Number(value);
  return Number.isFinite(held) && held >= 0 ? Math.floor(held) : fallback;
}

/** Only the cells the bar actually has, so a file naming a sixth page names nothing. */
function readSteps(value: unknown, fallbackDelayMs: number): HotbarStep[] {
  if (!Array.isArray(value)) return [];

  const steps: HotbarStep[] = [];
  for (const held of value as unknown[]) {
    const record = held as Record<string, unknown> | null;
    const cell = { page: Number(record?.['page']), slotIndex: Number(record?.['slotIndex']) };
    if (!holdsHotbarCell(cell)) continue;
    steps.push({
      ...cell,
      slotIdentifier: readString(record?.['slotIdentifier'], ''),
      delayMs: Math.min(MAX_STEP_DELAY_MS, readIndex(record?.['delayMs'], steps.length < 1 ? 0 : fallbackDelayMs)),
    });
  }
  return steps;
}

/** A number between two bounds, held to them; the fallback where it is not a number, or is empty. */
function readBetween(value: unknown, least: number, most: number, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const held = Number(value);
  return Number.isFinite(held) ? clamp(held, least, most) : fallback;
}

function readPercent(value: unknown, fallback: number): number {
  const held = Number(value);
  if (!Number.isFinite(held)) return fallback;
  return Math.round(clamp(held, 0, 100));
}

function readOneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

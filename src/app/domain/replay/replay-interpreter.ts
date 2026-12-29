import { characterOfHolder, handHolderOf } from '@axe/domain/card/hand-location';
import { hidesNumberOnChange } from '@axe/domain/character/resource-feedback';
import { backgroundSoundLevel } from '@axe/domain/media/background-sound-level';
import { liveJingleIn } from '@axe/domain/media/jingle';
import {
  diffSyncData,
  flattenSyncData,
  hasChangedKey,
  type SyncData,
  type SyncDataDiff,
  syncValueOf,
} from '@axe/domain/replay/replay-diff';
import {
  ReplayDetailLevel,
  ReplayEventKind,
  type ReplayPatch,
  type ReplaySignal,
} from '@axe/domain/replay/replay-event';
import { REPLAY_CAUGHT_UP_FLAG, REPLAY_HIDDEN_NUMBER_FLAG } from '@axe/domain/replay/replay-event-category';
import { isUnrecordedAlias, recordedSyncData } from '@axe/domain/replay/replay-unrecorded';

export interface ReplayDraft {
  kind: ReplayEventKind;
  targetIdentifier?: string;
  detail: Record<string, unknown>;
  patch?: ReplayPatch;
  signal?: ReplaySignal;
  relatedIdentifiers?: readonly string[];
}

export interface ObjectChangeInput {
  aliasName: string;
  identifier: string;
  before: SyncData | null;
  after: SyncData;
}

export const REPLAY_IGNORED_EVENT_NAMES: ReadonlySet<string> = new Set([
  'CURSOR_MOVE',
  'DICE_THROW',
  'HEART_BEAT',
  'HANDHELD_HELLO',
  'HANDHELD_ANSWER',
  'WRITING_A_MESSAGE',
  'WRITING_A_MESSAGE_DETAIL',
  'LOCAL_OBJECT_UPDATED',
  'NETWORK_ERROR',
  'PEER_RECONNECT',
  'OPEN_NETWORK',
  'CLOSE_NETWORK',
  'FIRST_SYNC_SETTLED',
  'REQUEST_CATALOG',
  'CATALOG_DIGEST',
  'REQUEST_GAME_OBJECT',
  'SYNCHRONIZE_GAME_OBJECT',
  'SYNCHRONIZE_FILE_LIST',
  'SYNCHRONIZE_AUDIO_LIST',
  'SYNCHRONIZE_MODEL_LIST',
  'UPDATE_FILE_RESOURE',
  'UPDATE_AUDIO_RESOURE',
  'UPDATE_MODEL_RESOURE',
  'START_FILE_TRANSMISSION',
  'START_AUDIO_TRANSMISSION',
  'START_MODEL_TRANSMISSION',
  'HANDOUT_BACK',
  'HANDOUT_KEPT',
  'HANDOUT_ASKED',
  'HANDOUT_CHOSEN',
  'STAGE_LEFT',
  'STAGE_TALK',
  'SAFETY_SIGNAL',
  'SAFETY_RESUME',
  'SAFETY_LINES_ASKED',
]);

const CHAT_ALIAS = 'chat';
const DATA_ALIAS = 'data';
const CUT_IN_LAUNCHER_ALIAS = 'cut-in-launcher';
const JUKEBOX_ALIAS = 'jukebox';
const BACKGROUND_SOUND_ALIAS = 'background-sound';
const VN_STAGE_ALIAS = 'vn-stage';
const TURN_STATE_ALIAS = 'TurnState';
const VOTE_ALIAS = 'Vote';
const GAME_TABLE_ALIAS = 'game-table';
const PEER_CURSOR_ALIAS = 'PeerCursor';
const TABLE_SELECTER_ALIAS = 'TableSelecter';
const CHARACTER_ALIAS = 'character';
/** The field a piece keeps the effects laid on its picture in. */
const PICTURE_EFFECTS_KEY = 'pictureEffects';

const TABLE_SCENE_KEYS: readonly string[] = [
  'imageIdentifier',
  'backgroundImageIdentifier',
  'northWallImageIdentifier',
  'eastWallImageIdentifier',
  'southWallImageIdentifier',
  'westWallImageIdentifier',
  'darknessEnabled',
  'darknessLevel',
  'ambientColor',
];
const DICEBOT_SENDER = 'System-BCDice';

const CHAT_ONLY_KINDS: ReadonlySet<ReplayEventKind> = new Set([
  ReplayEventKind.ChatMessage,
  ReplayEventKind.ChatDice,
  ReplayEventKind.Marker,
]);

/**
 * Whether a network event is left out of the recording.
 *
 * Besides the listed names, all file transfer, audio transfer and task cancel traffic is left out.
 */
export function isIgnoredReplayEvent(eventName: string): boolean {
  if (REPLAY_IGNORED_EVENT_NAMES.has(eventName)) return true;
  return eventName.startsWith('FILE_') || eventName.startsWith('AUDIO_') || eventName.startsWith('CANCEL_TASK_');
}

/**
 * Whether a change to this object is worth taking the difference for.
 *
 * Taken and then thrown away, one move of one piece would copy and compare a room's worth,
 * and the lightest setting would be the heaviest. At the narrowest only the lines survive: a new
 * one, and one changed, as a secret roll made public is told then.
 */
export function shouldDiffObjectChange(level: ReplayDetailLevel, aliasName: string): boolean {
  if (level !== ReplayDetailLevel.ChatOnly) return true;
  return aliasName === CHAT_ALIAS;
}

/**
 * Whether events of this kind are kept at the given level of detail.
 *
 * Full keeps everything, chat only keeps chat lines, dice lines and markers, and notable keeps
 * everything but bare object updates.
 */
export function isRecordableKind(kind: ReplayEventKind, level: ReplayDetailLevel): boolean {
  if (level === ReplayDetailLevel.Full) return true;
  if (level === ReplayDetailLevel.ChatOnly) return CHAT_ONLY_KINDS.has(kind);
  return kind !== ReplayEventKind.ObjectUpdate;
}

/**
 * Whether a draft is kept at the given level of detail: its kind is (see {@link isRecordableKind}),
 * or, at the notable level, it is a bare object update flagged as belonging to the board alone, which
 * is kept so the board can be rebuilt with it and is told as no event of its own.
 */
export function isRecordableDraft(draft: Pick<ReplayDraft, 'kind' | 'detail'>, level: ReplayDetailLevel): boolean {
  if (isRecordableKind(draft.kind, level)) return true;
  return (
    level === ReplayDetailLevel.Notable &&
    draft.kind === ReplayEventKind.ObjectUpdate &&
    draft.detail[REPLAY_CAUGHT_UP_FLAG] === true
  );
}

/**
 * Turns a change to an object into a draft event, carrying a patch of just the fields that
 * changed, attribute by attribute.
 *
 * Null when nothing actually changed, counting none of the fields a recording keeps out, and for a
 * kind it keeps out altogether.
 */
export function interpretObjectChange(given: ObjectChangeInput): ReplayDraft | null {
  if (isUnrecordedAlias(given.aliasName)) return null;
  const input: ObjectChangeInput = {
    ...given,
    before: given.before ? recordedSyncData(given.aliasName, given.before) : null,
    after: recordedSyncData(given.aliasName, given.after),
  };
  const diff = diffSyncData(input.before ? flattenSyncData(input.before) : null, flattenSyncData(input.after));
  if (!diff) return null;

  const patch: ReplayPatch = {
    identifier: input.identifier,
    aliasName: input.aliasName,
    before: diff.before,
    after: diff.after,
  };
  const draft = describeChange(input, diff);
  return { ...draft, targetIdentifier: draft.targetIdentifier ?? input.identifier, patch };
}

/** The draft event for an object taken out of the room, naming what kind of object it was. */
export function interpretObjectRemove(identifier: string, aliasName: string): ReplayDraft {
  return { kind: ReplayEventKind.ObjectRemove, targetIdentifier: identifier, detail: { aliasName } };
}

/**
 * Turns a network event into a draft event for the recording.
 *
 * Dice and coin rolls, shuffles, sound effects, effect casts, table changes, resource changes,
 * visual novel mode and peers joining or leaving are understood. Resource changes and peers
 * coming and going carry no signal to play back. Null for any other event.
 */
export function interpretSignal(eventName: string, data: unknown): ReplayDraft | null {
  const record = (data ?? {}) as Record<string, unknown>;
  const signal: ReplaySignal = { name: eventName, data };
  switch (eventName) {
    case 'ROLL_DICE_SYMBOL':
      return {
        kind: ReplayEventKind.ObjectDiceRoll,
        targetIdentifier: asString(record['identifier']),
        detail: {},
        signal,
      };
    case 'FLIP_COIN':
      return {
        kind: ReplayEventKind.ObjectFace,
        targetIdentifier: asString(record['identifier']),
        detail: { to: asString(record['face']) },
        signal,
      };
    case 'SHUFFLE_CARD_STACK':
      return {
        kind: ReplayEventKind.ObjectShuffle,
        targetIdentifier: asString(record['identifier']),
        detail: {},
        signal,
      };
    case 'SOUND_EFFECT':
      return { kind: ReplayEventKind.MediaSoundEffect, detail: { identifier: asString(data) }, signal };
    case 'EFFECT_CAST':
      return describeEffectCast(record, signal);
    case 'SELECT_GAME_TABLE':
      return {
        kind: ReplayEventKind.TableChange,
        targetIdentifier: asString(record['identifier']),
        detail: {},
        signal,
      };
    case 'RESOURCE_CHANGE':
      return {
        kind: ReplayEventKind.ObjectValue,
        targetIdentifier: asString(record['characterIdentifier']),
        detail: { changes: record['changes'] ?? [] },
      };
    case 'VN_MODE':
      return {
        kind: ReplayEventKind.VnMode,
        detail: { active: Boolean(record['active']) },
        signal,
      };
    case 'CONNECT_PEER':
      return { kind: ReplayEventKind.PeerJoin, detail: { peerId: asString(record['peerId']) } };
    case 'DISCONNECT_PEER':
      return { kind: ReplayEventKind.PeerLeave, detail: { peerId: asString(record['peerId']) } };
    default:
      return null;
  }
}

function describeChange(
  input: ObjectChangeInput,
  diff: SyncDataDiff
): Pick<ReplayDraft, 'kind' | 'detail' | 'targetIdentifier' | 'relatedIdentifiers'> {
  const { aliasName, before, after } = input;
  const keys = new Set(diff.keys);

  if (aliasName === CHAT_ALIAS && !before) return describeChatMessage(after);
  // A secret roll made public is told then, to those who could not see it before.
  if (aliasName === CHAT_ALIAS && isSecretLine(before) && !isSecretLine(after)) {
    const revealed = describeChatMessage(after);
    revealed.detail['revealed'] = true;
    return revealed;
  }
  if (aliasName === CUT_IN_LAUNCHER_ALIAS && before) {
    const cutIn = describeCutIn(before, after, keys);
    if (cutIn) return cutIn;
  }
  if (aliasName === JUKEBOX_ALIAS && before) {
    const bgm = describeBgm(before, after, keys);
    if (bgm) return bgm;
  }
  if (aliasName === VN_STAGE_ALIAS && before) {
    const stage = describeVnStage(after, keys);
    if (stage) return stage;
  }
  if (aliasName === TURN_STATE_ALIAS && before) {
    const turn = describeTurn(after, keys);
    if (turn) return turn;
  }
  if (aliasName === VOTE_ALIAS && before) {
    const vote = describeVote(after, keys);
    if (vote) return vote;
  }
  if (aliasName === GAME_TABLE_ALIAS && before && TABLE_SCENE_KEYS.some((key) => hasChangedKey(keys, key))) {
    return { kind: ReplayEventKind.TableScene, detail: {} };
  }
  if (aliasName === PEER_CURSOR_ALIAS && before && hasChangedKey(keys, 'role')) {
    return {
      kind: ReplayEventKind.PeerRoleChange,
      detail: { role: asString(syncValueOf(after, 'role')), name: asString(syncValueOf(after, 'name')) },
    };
  }
  if (aliasName === TABLE_SELECTER_ALIAS && before && hasChangedKey(keys, 'viewTableIdentifier')) {
    const table = describeTableChange(before, after);
    if (table) return table;
  }
  if (aliasName === BACKGROUND_SOUND_ALIAS) {
    const sound = describeBackgroundSound(before, after, keys);
    if (sound) return sound;
  }
  if (!before) return { kind: ReplayEventKind.ObjectCreate, detail: { aliasName } };

  if (hasChangedKey(keys, 'location') || hasChangedKey(keys, 'posZ')) return describeMove(before, after);
  if (hasChangedKey(keys, 'rotate') || hasChangedKey(keys, 'roll')) return describeRotate(before, after, keys);
  if (aliasName === 'card' && hasChangedKey(keys, 'state'))
    return describeFace(syncValueOf(before, 'state'), syncValueOf(after, 'state'));
  if (hasChangedKey(keys, 'face')) return describeFace(syncValueOf(before, 'face'), syncValueOf(after, 'face'));
  if (aliasName === DATA_ALIAS && (hasChangedKey(keys, 'value') || hasChangedKey(keys, 'currentValue')))
    return describeValue(before, after, keys);
  if (hasChangedKey(keys, 'owner'))
    return {
      kind: ReplayEventKind.ObjectOwner,
      detail: fromTo(syncValueOf(before, 'owner'), syncValueOf(after, 'owner')),
    };
  if (hasChangedKey(keys, 'isLock') || hasChangedKey(keys, 'isLocked'))
    return {
      kind: ReplayEventKind.ObjectLock,
      detail: { locked: Boolean(syncValueOf(after, 'isLock') ?? syncValueOf(after, 'isLocked')) },
    };
  if (hasChangedKey(keys, 'imageIdentifier'))
    return {
      kind: ReplayEventKind.ObjectImage,
      detail: fromTo(syncValueOf(before, 'imageIdentifier'), syncValueOf(after, 'imageIdentifier')),
    };
  if (aliasName === CHARACTER_ALIAS && hasChangedKey(keys, PICTURE_EFFECTS_KEY))
    return {
      kind: ReplayEventKind.ObjectLook,
      detail: fromTo(syncValueOf(before, PICTURE_EFFECTS_KEY), syncValueOf(after, PICTURE_EFFECTS_KEY)),
    };

  return { kind: ReplayEventKind.ObjectUpdate, detail: { keys: [...keys] } };
}

function describeEffectCast(record: Record<string, unknown>, signal: ReplaySignal): ReplayDraft {
  const caster = asString(record['casterIdentifier']);
  const targets = (Array.isArray(record['targets']) ? record['targets'] : [])
    .map((target) => asString((target as Record<string, unknown>)?.['identifier']))
    .filter((identifier) => identifier.length > 0);

  return {
    kind: ReplayEventKind.EffectCast,
    targetIdentifier: asString(record['presetIdentifier']),
    detail: { caster, targets },
    relatedIdentifiers: [caster, ...targets].filter((identifier) => identifier.length > 0),
    signal,
  };
}

function describeTurn(
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown>; targetIdentifier?: string } | null {
  if (
    !hasChangedKey(keys, 'round') &&
    !hasChangedKey(keys, 'phase') &&
    !hasChangedKey(keys, 'currentIdentifier') &&
    !hasChangedKey(keys, 'currentSide')
  ) {
    return null;
  }
  return {
    kind: ReplayEventKind.TurnChange,
    targetIdentifier: asString(syncValueOf(after, 'currentIdentifier')),
    detail: {
      round: Number(syncValueOf(after, 'round') ?? 0),
      phase: asString(syncValueOf(after, 'phase')),
      side: asString(syncValueOf(after, 'currentSide')),
    },
  };
}

function describeVote(
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown> } | null {
  if (hasChangedKey(keys, 'isFinish') && syncValueOf(after, 'isFinish') === true) {
    return {
      kind: ReplayEventKind.VoteFinish,
      detail: { title: asString(syncValueOf(after, 'voteTitle')) },
    };
  }
  if (!hasChangedKey(keys, 'voteId') && !hasChangedKey(keys, 'voteTitle')) return null;

  const choices = syncValueOf(after, 'choices');
  return {
    kind: ReplayEventKind.VoteStart,
    detail: {
      title: asString(syncValueOf(after, 'voteTitle')),
      isRollCall: Boolean(syncValueOf(after, 'isRollCall')),
      choices: Array.isArray(choices) ? choices.map((choice) => asString(choice)) : [],
    },
  };
}

function describeVnStage(
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown>; targetIdentifier?: string } | null {
  if (hasChangedKey(keys, 'transitionTrigger') || hasChangedKey(keys, 'backgroundImageIdentifier')) {
    return {
      kind: ReplayEventKind.VnScene,
      targetIdentifier: asString(syncValueOf(after, 'backgroundImageIdentifier')),
      detail: { transition: asString(syncValueOf(after, 'transition')) },
    };
  }
  if (hasChangedKey(keys, 'playheadIdentifier')) {
    return {
      kind: ReplayEventKind.VnPlayhead,
      targetIdentifier: asString(syncValueOf(after, 'playheadIdentifier')),
      detail: { tabIdentifier: asString(syncValueOf(after, 'playheadTabIdentifier')) },
    };
  }
  if (hasChangedKey(keys, 'isDirected')) {
    return {
      kind: ReplayEventKind.VnDirect,
      detail: { isDirected: Boolean(syncValueOf(after, 'isDirected')) },
    };
  }
  return null;
}

/**
 * A change of the room's music: a sound effect played, a jingle come in over the music, which plays
 * once rather than going round, or the track changed, started or stopped. A jingle over is told by the
 * music going on after it where it does, and where the music stays as it was, by the jingle stopped,
 * cut short or heard to its end alike (`liveJingleIn`), so that what plays the recording cuts it there.
 */
function describeBgm(
  before: SyncData,
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown>; targetIdentifier?: string } | null {
  if (hasChangedKey(keys, 'seTrigger')) {
    return {
      kind: ReplayEventKind.MediaSoundEffect,
      detail: { identifier: asString(syncValueOf(after, 'seIdentifier')) },
    };
  }
  const jingle = hasChangedKey(keys, 'jingleCount') ? liveJingleIn((name) => syncValueOf(after, name)) : null;
  if (jingle) {
    return {
      kind: ReplayEventKind.MediaBgm,
      targetIdentifier: jingle.identifier,
      detail: { isPlaying: true, startTime: 0, once: true },
    };
  }
  if (!hasChangedKey(keys, 'audioIdentifier') && !hasChangedKey(keys, 'isPlaying')) {
    const over = liveJingleIn((name) => syncValueOf(before, name));
    if (!over || liveJingleIn((name) => syncValueOf(after, name))) return null;
    return {
      kind: ReplayEventKind.MediaBgm,
      targetIdentifier: over.identifier,
      detail: { isPlaying: false, startTime: 0, once: true },
    };
  }

  return {
    kind: ReplayEventKind.MediaBgm,
    targetIdentifier: asString(syncValueOf(after, 'audioIdentifier')),
    detail: {
      isPlaying: Boolean(syncValueOf(after, 'isPlaying')),
      startTime: Number(syncValueOf(after, 'startTime') ?? 0),
    },
  };
}

/**
 * A background sound started or stopped: one first sent already playing, or one switched on or off.
 * A change of its volume alone is left to the patch.
 */
function describeBackgroundSound(
  before: SyncData | null,
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown>; targetIdentifier?: string } | null {
  const isPlaying = syncValueOf(after, 'isPlaying') === true;
  if (before ? !hasChangedKey(keys, 'isPlaying') : !isPlaying) return null;
  return {
    kind: ReplayEventKind.MediaBackgroundSound,
    targetIdentifier: asString(syncValueOf(after, 'audioIdentifier')),
    detail: { isPlaying, volume: backgroundSoundLevel(syncValueOf(after, 'volume')) },
  };
}

function describeCutIn(
  before: SyncData,
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown>; targetIdentifier?: string } | null {
  if (hasChangedKey(keys, 'soundOnlyTimeStamp')) {
    return {
      kind: ReplayEventKind.MediaCutIn,
      targetIdentifier: asString(syncValueOf(after, 'soundOnlyCutInIdentifier')),
      detail: { soundOnly: true, isStart: true },
    };
  }
  if (hasChangedKey(keys, 'launchTimeStamp')) {
    return {
      kind: ReplayEventKind.MediaCutIn,
      targetIdentifier: asString(syncValueOf(after, 'launchCutInIdentifier')),
      detail: { soundOnly: false, isStart: Boolean(syncValueOf(after, 'launchIsStart')) },
    };
  }
  return null;
}

/** Whether a chat line's tag keeps it secret. */
function isSecretLine(data: SyncData | null): boolean {
  return data !== null && asString(syncValueOf(data, 'tag')).includes('secret');
}

function describeChatMessage(after: SyncData): { kind: ReplayEventKind; detail: Record<string, unknown> } {
  const from = asString(syncValueOf(after, 'from'));
  const detail: Record<string, unknown> = {
    text: asString(after['value']),
    name: asString(syncValueOf(after, 'name')),
    from,
    to: asString(syncValueOf(after, 'to')),
    tag: asString(syncValueOf(after, 'tag')),
    dicebot: asString(syncValueOf(after, 'dicebot')),
    imageIdentifier: asString(syncValueOf(after, 'imageIdentifier')),
    messColor: asString(syncValueOf(after, 'messColor')),
    timestamp: Number(syncValueOf(after, 'timestamp') ?? 0),
    tabIdentifier: asString(after['parentIdentifier']),
  };
  const kind = from === DICEBOT_SENDER ? ReplayEventKind.ChatDice : ReplayEventKind.ChatMessage;
  return { kind, detail };
}

/**
 * The switch to another table, told by the table everyone is now shown.
 *
 * The first table taken up, from none, is where the room begins rather than a switch.
 */
function describeTableChange(
  before: SyncData,
  after: SyncData
): { kind: ReplayEventKind; detail: Record<string, unknown>; targetIdentifier: string } | null {
  const from = asString(syncValueOf(before, 'viewTableIdentifier'));
  const to = asString(syncValueOf(after, 'viewTableIdentifier'));
  if (from.length < 1 || to.length < 1) return null;
  return { kind: ReplayEventKind.TableChange, targetIdentifier: to, detail: { from, to } };
}

/**
 * A move from one place to another, with the characters whose hands it takes a card out of or puts one
 * in, so the recording knows them by name.
 */
function describeMove(before: SyncData, after: SyncData): Pick<ReplayDraft, 'kind' | 'detail' | 'relatedIdentifiers'> {
  const from = positionOf(before);
  const to = positionOf(after);
  const holders = [from, to]
    .map((place) => characterOfHolder(handHolderOf(asString(place['name'])) ?? ''))
    .filter((identifier): identifier is string => identifier !== null);
  return {
    kind: ReplayEventKind.ObjectMove,
    detail: { from, to },
    ...(holders.length > 0 ? { relatedIdentifiers: holders } : {}),
  };
}

function describeRotate(
  before: SyncData,
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown> } {
  const detail: Record<string, unknown> = {};
  if (hasChangedKey(keys, 'rotate'))
    detail['rotate'] = fromTo(syncValueOf(before, 'rotate'), syncValueOf(after, 'rotate'));
  if (hasChangedKey(keys, 'roll')) detail['roll'] = fromTo(syncValueOf(before, 'roll'), syncValueOf(after, 'roll'));
  return { kind: ReplayEventKind.ObjectRotate, detail };
}

function describeFace(before: unknown, after: unknown): { kind: ReplayEventKind; detail: Record<string, unknown> } {
  return { kind: ReplayEventKind.ObjectFace, detail: fromTo(before, after) };
}

function describeValue(
  before: SyncData,
  after: SyncData,
  keys: ReadonlySet<string>
): { kind: ReplayEventKind; detail: Record<string, unknown> } {
  const detail: Record<string, unknown> = { name: asString(syncValueOf(after, 'name')) };
  if (hasChangedKey(keys, 'value')) detail['value'] = fromTo(before['value'], after['value']);
  if (hasChangedKey(keys, 'currentValue'))
    detail['current'] = fromTo(syncValueOf(before, 'currentValue'), syncValueOf(after, 'currentValue'));
  if (hidesNumberOnChange({ getAttribute: (name) => asString(syncValueOf(after, name)) })) {
    detail[REPLAY_HIDDEN_NUMBER_FLAG] = true;
  }
  return { kind: ReplayEventKind.ObjectValue, detail };
}

function positionOf(data: SyncData): Record<string, unknown> {
  const location = (syncValueOf(data, 'location') ?? {}) as Record<string, unknown>;
  const position: Record<string, unknown> = {
    name: asString(location['name']),
    x: Number(location['x'] ?? 0),
    y: Number(location['y'] ?? 0),
    z: Number(syncValueOf(data, 'posZ') ?? 0),
  };
  if (location['surface'] != null) position['surface'] = asString(location['surface']);
  return position;
}

function fromTo(before: unknown, after: unknown): Record<string, unknown> {
  return { from: before ?? null, to: after ?? null };
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

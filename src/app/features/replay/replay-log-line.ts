import { decodeI18nMessage, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { joinList } from '@axe/core/util/join-list';
import { characterOfHolder, handHolderOf } from '@axe/domain/card/hand-location';
import { SAID_HIDDEN_NAME } from '@axe/domain/character/hidden-name';
import { PeerRole, roleLabelKey } from '@axe/domain/peer/peer-role';
import { type ReplayEvent, ReplayEventKind, type ReplayViewer } from '@axe/domain/replay/replay-event';
import { mayNameReplayThing, mayTellReplayOrigin } from '@axe/domain/replay/replay-read-back';

export interface ReplayNameLookup {
  actorName(userId: string): string;
  targetName(identifier: string): string;
  /** The name of the piece an object is part of, or empty when it belongs to none. */
  ownerName?(identifier: string): string;
  /**
   * The name of whoever holds a hand, as its place names them after `hand:`: a seat by the name its
   * user went by, a character by its own; empty where the recording knows none.
   */
  holderName?(holder: string): string;
  /** What kind of thing something is, or the kind of the piece it is part of; empty where the recording knows none. */
  kindOf?(identifier: string): string;
}

export interface ReplayLogLine {
  key: string;
  params: Record<string, string | number>;
  paramKeys?: Record<string, string>;
  /** Parameters that are lists of names, joined the way the reader's language joins a list. */
  lists?: Record<string, readonly string[]>;
  icon: string;
  isSecret: boolean;
}

/** A card's state and a coin's face name their side; a die's face is its number and is shown as it is. */
const FACE_KEYS: ReadonlyMap<string | number, string> = new Map<string | number, string>([
  [0, 'feature.replay.face.front'],
  [1, 'feature.replay.face.back'],
  ['front', 'feature.replay.face.front'],
  ['back', 'feature.replay.face.back'],
]);

const PEER_ROLES: ReadonlySet<string> = new Set(Object.values(PeerRole));

function isPeerRole(value: string): value is PeerRole {
  return PEER_ROLES.has(value);
}

/**
 * The parameters to translate a line with, in the reader's language.
 *
 * Named keys are translated, a notice packed for translation (a system message) is decoded, and
 * lists of names are joined the way the language joins a list.
 */
export function replayLineParams(line: ReplayLogLine, t: TranslateFn, lang: string): Record<string, string | number> {
  const resolved: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(line.params)) {
    resolved[name] = typeof value === 'string' ? decodeI18nMessage(value, t) : value;
  }
  for (const [name, key] of Object.entries(line.paramKeys ?? {})) resolved[name] = t(key);
  for (const [name, items] of Object.entries(line.lists ?? {})) resolved[name] = joinList(items, lang);
  return resolved;
}

const BRIEF_KEYS: Readonly<Record<string, string>> = {
  'feature.replay.line.move': 'feature.replay.line.moveBrief',
  'feature.replay.line.moveHeight': 'feature.replay.line.moveBrief',
  'feature.replay.line.moveSurface': 'feature.replay.line.moveBrief',
  'feature.replay.line.moveTo': 'feature.replay.line.moveBrief',
};

/**
 * A line cut short for a list where the board is only glanced at: a move says what moved and by
 * whose hand, not the squares either side. A move to another place, such as an inventory, keeps its
 * places, which say something the board does not.
 */
export function briefReplayLogLine(line: ReplayLogLine): ReplayLogLine {
  const key = BRIEF_KEYS[line.key];
  return key ? { ...line, key } : line;
}

/** A line as the reader reads it, in their language. */
export function renderReplayLogLine(line: ReplayLogLine, t: TranslateFn, lang: string): string {
  return t(line.key, replayLineParams(line, t, lang));
}

const TABLE_PLACE = 'table';
const DEFAULT_SURFACE = 'floor';
/** What a card is called to a reader it was not shown the front of. */
const UNSEEN_CARD = encodeI18nMessage('feature.replay.target.unseenCard');
const CARD_ALIAS = 'card';

/**
 * The names a line is told by for a reader, every one of them through the one rule a recording read back
 * keeps them by (`mayNameReplayThing`): a thing whose name the event keeps from the reader goes by what a
 * thing of its kind is called unseen, a card as a card and anything else by the marks a hidden name
 * goes by; the piece something is part of goes unnamed, and so does the character whose hand it is.
 * Without a reader, only what everyone may be told is named.
 */
export function namesToldTo(names: ReplayNameLookup, event: ReplayEvent, viewer?: ReplayViewer): ReplayNameLookup {
  const told = (identifier: string) => mayNameReplayThing(event, identifier, viewer);
  const unseen = (identifier: string) => (names.kindOf?.(identifier) === CARD_ALIAS ? UNSEEN_CARD : SAID_HIDDEN_NAME);
  return {
    actorName: (userId) => names.actorName(userId),
    targetName: (identifier) => (told(identifier) ? names.targetName(identifier) : unseen(identifier)),
    ownerName: (identifier) => (told(identifier) ? (names.ownerName?.(identifier) ?? '') : ''),
    holderName: (holder) => {
      const character = characterOfHolder(holder);
      return character !== null && !told(character) ? '' : (names.holderName?.(holder) ?? '');
    },
    kindOf: (identifier) => names.kindOf?.(identifier) ?? '',
  };
}

const ICONS: Record<string, string> = {
  [ReplayEventKind.ChatMessage]: 'chat_bubble',
  [ReplayEventKind.ChatDice]: 'casino',
  [ReplayEventKind.ObjectCreate]: 'add_circle',
  [ReplayEventKind.ObjectRemove]: 'delete',
  [ReplayEventKind.ObjectMove]: 'open_with',
  [ReplayEventKind.ObjectRotate]: 'rotate_right',
  [ReplayEventKind.ObjectFace]: 'flip',
  [ReplayEventKind.ObjectDiceRoll]: 'casino',
  [ReplayEventKind.ObjectShuffle]: 'shuffle',
  [ReplayEventKind.ObjectValue]: 'exposure',
  [ReplayEventKind.ObjectImage]: 'image',
  [ReplayEventKind.ObjectLook]: 'auto_fix_high',
  [ReplayEventKind.ObjectOwner]: 'person',
  [ReplayEventKind.ObjectLock]: 'lock',
  [ReplayEventKind.ObjectUpdate]: 'edit',
  [ReplayEventKind.TableChange]: 'grid_on',
  [ReplayEventKind.TableScene]: 'wallpaper',
  [ReplayEventKind.TurnChange]: 'hourglass_top',
  [ReplayEventKind.VoteStart]: 'how_to_vote',
  [ReplayEventKind.VoteFinish]: 'ballot',
  [ReplayEventKind.MediaSoundEffect]: 'volume_up',
  [ReplayEventKind.MediaBgm]: 'music_note',
  [ReplayEventKind.MediaBackgroundSound]: 'waves',
  [ReplayEventKind.MediaCutIn]: 'movie',
  [ReplayEventKind.EffectCast]: 'auto_awesome',
  [ReplayEventKind.VnScene]: 'wallpaper',
  [ReplayEventKind.VnPlayhead]: 'auto_stories',
  [ReplayEventKind.VnDirect]: 'theaters',
  [ReplayEventKind.VnMode]: 'auto_stories',
  [ReplayEventKind.PeerJoin]: 'login',
  [ReplayEventKind.PeerLeave]: 'logout',
  [ReplayEventKind.PeerRoleChange]: 'shield_person',
  [ReplayEventKind.Marker]: 'bookmark',
};

export { replayScriptElapsed as formatReplayElapsed } from '@axe/domain/replay/replay-script';

/**
 * Turns a replay event into a line of the replay log: a translation key with its parameters, an
 * icon, and whether it was secret.
 *
 * Actor and target names are looked up as they were when the event happened, and every name a line
 * holds is looked up through {@link namesToldTo}: a card is named only to a viewer it was shown the front
 * of just then, and a piece only to one the table would name it to just then, as one in stealth or in
 * the dark is not, the rest being told a card, or the marks a hidden name goes by. A hand is called the
 * hand of whoever holds it, or a hand where the reader may not be told who. A move says whether the piece
 * changed place, surface or height, and where it set out from only to a reader who could see it there
 * (`mayTellReplayOrigin`). An event of an unknown kind reads as a plain update.
 */
export function toReplayLogLine(event: ReplayEvent, lookup: ReplayNameLookup, viewer?: ReplayViewer): ReplayLogLine {
  const names = namesToldTo(lookup, event, viewer);
  const actor = names.actorName(event.actorId);
  const target = event.targetId ? names.targetName(event.targetId) : '';
  const detail = event.detail;
  const isSecret = event.visibility.kind !== 'public';
  const icon = ICONS[event.kind] ?? 'radio_button_unchecked';
  const line = (
    key: string,
    params: Record<string, string | number> = {},
    paramKeys?: Record<string, string>
  ): ReplayLogLine => ({
    key: `feature.replay.line.${key}`,
    params: { actor, target, ...params },
    ...(paramKeys ? { paramKeys } : {}),
    icon,
    isSecret,
  });

  switch (event.kind) {
    case ReplayEventKind.ChatMessage:
      return line('chat', { speaker: text(detail['name']) || actor, text: text(detail['text']) });
    case ReplayEventKind.ChatDice:
      return line('dice', { text: text(detail['text']) });
    case ReplayEventKind.ObjectMove:
      return describeMoveLine(line, detail, names, mayTellReplayOrigin(event, viewer));
    case ReplayEventKind.ObjectRotate:
      return line('rotate', { angle: Math.round(numberOf(pick(detail['rotate'], 'to'))) });
    case ReplayEventKind.ObjectFace: {
      const faceKey = FACE_KEYS.get(detail['to'] as string | number);
      return line('face', { face: text(detail['to']) }, faceKey ? { face: faceKey } : undefined);
    }
    case ReplayEventKind.ObjectDiceRoll:
      return line('diceRoll');
    case ReplayEventKind.ObjectShuffle:
      return line('shuffle');
    case ReplayEventKind.ObjectValue:
      return line('value', {
        target: (event.targetId && names.ownerName?.(event.targetId)) || target,
        name: text(detail['name']),
        from: text(pick(detail['current'] ?? detail['value'], 'from')),
        to: text(pick(detail['current'] ?? detail['value'], 'to')),
      });
    case ReplayEventKind.ObjectImage:
      return line('image');
    case ReplayEventKind.ObjectLook:
      return line('look');
    case ReplayEventKind.ObjectOwner:
      return line('owner', { owner: names.actorName(text(detail['to'])) });
    case ReplayEventKind.ObjectLock:
      return line(detail['locked'] === true ? 'lock' : 'unlock');
    case ReplayEventKind.ObjectCreate:
      return line('create');
    case ReplayEventKind.ObjectRemove:
      return line('remove');
    case ReplayEventKind.TableChange:
      return line('table');
    case ReplayEventKind.TableScene:
      return line('tableScene');
    case ReplayEventKind.TurnChange:
      return describeTurnLine(line, detail, target);
    case ReplayEventKind.VoteStart:
      return line(detail['isRollCall'] === true ? 'rollCall' : 'vote', { title: text(detail['title']) });
    case ReplayEventKind.VoteFinish:
      return line('voteFinish', { title: text(detail['title']) });
    case ReplayEventKind.PeerRoleChange: {
      const role = text(detail['role']);
      return line('role', { role }, isPeerRole(role) ? { role: roleLabelKey(role) } : undefined);
    }
    case ReplayEventKind.MediaSoundEffect:
      return line('soundEffect');
    case ReplayEventKind.MediaBgm:
      if (detail['once'] === true) return line(detail['isPlaying'] === true ? 'jingle' : 'jingleEnd');
      return line(detail['isPlaying'] === true ? 'bgmStart' : 'bgmStop');
    case ReplayEventKind.MediaBackgroundSound:
      return line(detail['isPlaying'] === true ? 'bgsStart' : 'bgsStop');
    case ReplayEventKind.MediaCutIn:
      return line('cutIn');
    case ReplayEventKind.EffectCast:
      return describeEffectLine(line, detail, names, target);
    case ReplayEventKind.VnScene:
      return line(target.length > 0 ? 'vnScene' : 'vnSceneClear');
    case ReplayEventKind.VnPlayhead:
      return line('vnPlayhead');
    case ReplayEventKind.VnDirect:
      return line(detail['isDirected'] === true ? 'vnDirectStart' : 'vnDirectStop');
    case ReplayEventKind.VnMode:
      return line(detail['active'] === true ? 'vnModeOn' : 'vnModeOff');
    case ReplayEventKind.PeerJoin:
      return line('join');
    case ReplayEventKind.PeerLeave:
      return line('leave');
    case ReplayEventKind.Marker:
      return line('marker', { label: text(detail['label']) });
    default:
      return line('update');
  }
}

function describeEffectLine(
  line: LineFactory,
  detail: Readonly<Record<string, unknown>>,
  names: ReplayNameLookup,
  presetName: string
): ReplayLogLine {
  const targetNames = (Array.isArray(detail['targets']) ? detail['targets'] : [])
    .map((identifier) => names.targetName(text(identifier)) || text(identifier))
    .filter((name) => name.length > 0);
  const casterId = text(detail['caster']);
  const caster = casterId.length > 0 ? names.targetName(casterId) || casterId : '';
  const params = { effect: presetName, targets: targetNames.join(', ') };
  const lists = { targets: targetNames };

  if (targetNames.length < 1) return line('effect', { effect: presetName });
  if (caster.length > 0) return { ...line('effectFrom', { ...params, caster }), lists };
  return { ...line('effectOn', params), lists };
}

function describeTurnLine(line: LineFactory, detail: Readonly<Record<string, unknown>>, target: string): ReplayLogLine {
  const round = Math.round(numberOf(detail['round']));
  const phase = text(detail['phase']);
  if (phase === 'roundStart') return line('roundStart', { round });
  if (phase === 'roundEnd') return line('roundEnd', { round });
  if (phase === 'idle') return line('turnEnd');
  return target.length > 0 ? line('turn', { round }) : line('turnEmpty', { round });
}

type LineFactory = (
  key: string,
  params?: Record<string, string | number>,
  paramKeys?: Record<string, string>
) => ReplayLogLine;

/**
 * A move as a line tells it: where the thing went, and where it set out from only where `fromTold` says
 * the reader could see it there.
 */
function describeMoveLine(
  line: LineFactory,
  detail: Readonly<Record<string, unknown>>,
  names: ReplayNameLookup,
  fromTold: boolean
): ReplayLogLine {
  const from = position(detail['from']);
  const to = position(detail['to']);
  const params = { fromX: from.x, fromY: from.y, toX: to.x, toY: to.y };

  if (!fromTold) {
    if (from.place === to.place) return line('moveTo', { toX: to.x, toY: to.y });
    const placeParams: Record<string, string | number> = {};
    const placeKeys: Record<string, string> = {};
    assignPlace(placeParams, placeKeys, 'toPlace', to.place, names);
    return line('movePlaceTo', placeParams, placeKeys);
  }

  if (from.place !== to.place) {
    const placeParams: Record<string, string | number> = { ...params };
    const placeKeys: Record<string, string> = {};
    assignPlace(placeParams, placeKeys, 'fromPlace', from.place, names);
    assignPlace(placeParams, placeKeys, 'toPlace', to.place, names);
    return line('movePlace', placeParams, placeKeys);
  }

  if (from.surface !== to.surface) {
    return line('moveSurface', params, {
      fromSurface: `feature.replay.surface.${from.surface}`,
      toSurface: `feature.replay.surface.${to.surface}`,
    });
  }

  if (from.z !== to.z) return line('moveHeight', { ...params, fromZ: from.z, toZ: to.z });

  return line('move', params);
}

function assignPlace(
  params: Record<string, string | number>,
  paramKeys: Record<string, string>,
  name: string,
  place: string,
  names: ReplayNameLookup
): void {
  if (place === TABLE_PLACE) {
    paramKeys[name] = 'feature.replay.place.table';
    return;
  }
  const holder = handHolderOf(place);
  if (holder !== null) {
    const holderName = names.holderName?.(holder) ?? '';
    if (holderName.length > 0) params[name] = encodeI18nMessage('feature.replay.place.handOf', { holder: holderName });
    else paramKeys[name] = 'feature.replay.place.hand';
    return;
  }
  params[name] = names.targetName(place) || place;
}

function position(value: unknown): { x: number; y: number; z: number; place: string; surface: string } {
  const record = (value ?? {}) as Record<string, unknown>;
  return {
    x: Math.round(numberOf(record['x'])),
    y: Math.round(numberOf(record['y'])),
    z: Math.round(numberOf(record['z'])),
    place: text(record['name']) || TABLE_PLACE,
    surface: text(record['surface']) || DEFAULT_SURFACE,
  };
}

function pick(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

function numberOf(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string {
  return value == null ? '' : String(value);
}

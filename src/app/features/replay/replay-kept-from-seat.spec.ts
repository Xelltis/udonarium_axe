import { PeerRole } from '@axe/domain/peer/peer-role';
import { decodeReplayEvents, encodeReplayEvents } from '@axe/domain/replay/replay-codec';
import { buildReplayDigest } from '@axe/domain/replay/replay-digest';
import {
  PUBLIC_VISIBILITY,
  REPLAY_FORMAT_VERSION,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayTargetSnapshot,
  type ReplayViewer,
} from '@axe/domain/replay/replay-event';
import {
  isShownReplayEvent,
  REPLAY_CAUGHT_UP_FLAG,
  REPLAY_TAB_VIEWS_SINCE_FORMAT,
} from '@axe/domain/replay/replay-event-category';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { buildReplayStoryboard, ReplayShotPacing, ReplayShotScope } from '@axe/domain/replay/replay-storyboard';
import { hiddenPiecesIn, inheritOwnerVisibility, keepHeldThingsAsSeen } from '@axe/domain/replay/replay-visibility';
import { buildReplayVideoTimeline } from '@axe/domain/replay/video/replay-video-timeline';
import { DEFAULT_REPLAY_LOG_FILTER, matchesReplayLogFilter } from '@axe/features/replay/replay-log-filter';

/** The seats a recording is read from, each with what it is. */
const SEATS: Readonly<Record<string, ReplayViewer>> = {
  'the game master': { userId: 'gm', role: PeerRole.GameMaster },
  'its owner': { userId: 'bob', role: PeerRole.Player },
  'a player sharing its party': { userId: 'carol', role: PeerRole.Player },
  'another player': { userId: 'erin', role: PeerRole.Player },
  'a guest': { userId: '', role: PeerRole.Guest },
};

/**
 * The ways the table keeps a piece from some seats while it stands so, each with the seats it is still
 * shown to. A way that keeps a piece from no one is there to show every surface tells of it at all.
 */
const WAYS: Readonly<Record<string, { attributes: Record<string, unknown>; seenBy: readonly string[] }>> = {
  'kept by nothing': { attributes: {}, seenBy: Object.keys(SEATS) },
  'in stealth': {
    attributes: { stealth: '1', partyIdentifier: 'p1' },
    seenBy: ['the game master', 'its owner', 'a player sharing its party'],
  },
  'put out of sight': {
    attributes: { location: { name: 'concealed', x: 0, y: 0 } },
    seenBy: ['the game master', 'its owner'],
  },
  'kept to the game master': { attributes: { disclosureMode: 'gm' }, seenBy: ['the game master'] },
};

const TARGETS: ReplayTargetSnapshot[] = [
  { identifier: 'scout', aliasName: 'character', name: '斥候', sinceSeq: 0 },
  { identifier: 'scout-hp', aliasName: 'data', name: 'HP', ownerIdentifier: 'scout', sinceSeq: 0 },
];

function boardWith(attributes: Record<string, unknown>): ReplayObjectSnapshot[] {
  return [
    {
      identifier: 'scout',
      aliasName: 'character',
      syncData: { attributes: { owner: 'bob', location: { name: 'table', x: 0, y: 0 }, ...attributes } },
    },
    {
      identifier: 'knight',
      aliasName: 'character',
      syncData: { attributes: { owner: 'carol', partyIdentifier: 'p1', location: { name: 'table', x: 400, y: 0 } } },
    },
    { identifier: 'scout-hp', aliasName: 'data', syncData: { value: 10, parentIdentifier: 'scout', attributes: {} } },
  ];
}

/** What happened to the piece, as a recording made before stealth was judged wrote it down: to everyone. */
function recorded(): ReplayEvent[] {
  const base = { actorId: 'gm', visibility: PUBLIC_VISIBILITY };
  return [
    {
      ...base,
      seq: 1,
      at: 1_000,
      t: 1_000,
      kind: ReplayEventKind.ObjectMove,
      targetId: 'scout',
      detail: { from: { name: 'table', x: 0, y: 0 }, to: { name: 'table', x: 200, y: 0 } },
    },
    {
      ...base,
      seq: 2,
      at: 2_000,
      t: 2_000,
      kind: ReplayEventKind.ObjectValue,
      targetId: 'scout-hp',
      detail: { name: 'HP', current: { from: 10, to: 7 } },
    },
    {
      ...base,
      seq: 3,
      at: 2_000,
      t: 2_000,
      kind: ReplayEventKind.ObjectValue,
      targetId: 'scout',
      detail: { changes: [{ name: 'HP', delta: -3, kind: 'damage' }] },
    },
  ];
}

/** The events as the library hands them over once read back (`ReplayLibraryService.load`). */
function readBack(board: readonly ReplayObjectSnapshot[]): ReplayEvent[] {
  return keepHeldThingsAsSeen(inheritOwnerVisibility(recorded(), TARGETS, hiddenPiecesIn(board)), board);
}

const ABOUT_THE_SCOUT = new Set(['scout', 'scout-hp']);

/** Every surface that tells a seat what happened, each asked whether it tells them of the piece. */
const SURFACES: Readonly<Record<string, (events: readonly ReplayEvent[], seat: ReplayViewer) => boolean>> = {
  'the log': (events, seat) =>
    events.some(
      (event) =>
        ABOUT_THE_SCOUT.has(event.targetId ?? '') && matchesReplayLogFilter(event, DEFAULT_REPLAY_LOG_FILTER, seat)
    ),
  'the stops of the player': (events, seat) =>
    events.some((event) => ABOUT_THE_SCOUT.has(event.targetId ?? '') && isShownReplayEvent(event, seat)),
  'the reading': (events, seat) =>
    buildReplayStoryboard(events, [], {
      pacing: ReplayShotPacing.Reading,
      scope: ReplayShotScope.Everything,
      viewer: seat,
      caption: () => 'moved',
    }).shots.length > 0,
  'the summary': (events, seat) =>
    buildReplayDigest(events, { roomName: '', startedAt: 0, endedAt: 3_000, actors: [], targets: TARGETS }, seat).ledger
      .length > 0,
  'the video': (events, seat) =>
    buildReplayVideoTimeline(events, {
      viewer: seat,
      text: { lang: 'en', decode: (text) => text, t: (key) => key },
      subtitle: { measure: (text) => text.length * 10, maxWidth: 1_000, maxLines: 2 },
    }).segments.some((segment) => segment.kind === 'board'),
};

const CASES = Object.entries(WAYS).flatMap(([way, { attributes, seenBy }]) =>
  Object.entries(SEATS).flatMap(([seat, viewer]) =>
    Object.entries(SURFACES).map(([surface, tells]) => ({
      way,
      seat,
      surface,
      tells,
      viewer,
      attributes,
      shown: seenBy.includes(seat),
    }))
  )
);

describe('what happened to a piece the table kept from a seat, read back', () => {
  it.each(CASES)('$surface tells $seat of a piece $way: $shown', ({ tells, viewer, attributes, shown }) => {
    expect(tells(readBack(boardWith(attributes)), viewer)).toBe(shown);
  });
});

describe('a change kept at the standard detail only to rebuild the board', () => {
  const boardOnly: ReplayEvent = {
    seq: 1,
    at: 1_000,
    t: 1_000,
    kind: ReplayEventKind.ObjectUpdate,
    actorId: 'gm',
    targetId: 'scout',
    detail: { keys: ['attributes.stealth'], [REPLAY_CAUGHT_UP_FLAG]: true },
    patch: { identifier: 'scout', aliasName: 'character', before: {}, after: { 'attributes.stealth': '1' } },
    visibility: PUBLIC_VISIBILITY,
  };

  it('goes out in the format every version that knows the flag reads, and comes back with it', () => {
    const [read] = decodeReplayEvents(encodeReplayEvents([boardOnly]));

    expect(REPLAY_FORMAT_VERSION).toBe(REPLAY_TAB_VIEWS_SINCE_FORMAT);
    expect(read.detail[REPLAY_CAUGHT_UP_FLAG]).toBe(true);
    expect(read.patch).toEqual(boardOnly.patch);
  });

  it.each(Object.entries(SURFACES))('is told by %s to no seat', (_surface, tells) => {
    for (const seat of Object.values(SEATS)) expect(tells([boardOnly], seat)).toBe(false);
  });

  it('is left out of the log even where the running of the room is listed', () => {
    for (const seat of Object.values(SEATS)) {
      expect(matchesReplayLogFilter(boardOnly, { ...DEFAULT_REPLAY_LOG_FILTER, showSystem: true }, seat)).toBe(false);
    }
  });
});

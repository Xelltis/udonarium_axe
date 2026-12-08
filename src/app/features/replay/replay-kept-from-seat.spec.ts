import { PeerRole } from '@axe/domain/peer/peer-role';
import { buildReplayBoardScene, replayCharactersNamedTo } from '@axe/domain/replay/replay-board-view';
import { collectReplayCast, replayPhotoCast } from '@axe/domain/replay/replay-cast';
import { decodeReplayEvents, encodeReplayEvents } from '@axe/domain/replay/replay-codec';
import { buildReplayDigest } from '@axe/domain/replay/replay-digest';
import {
  canViewReplayEvent,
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
  REPLAY_PASSING_NAMES_SINCE_FORMAT,
} from '@axe/domain/replay/replay-event-category';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { keepHeldThingsAsSeen, mayTellReplayOrigin } from '@axe/domain/replay/replay-read-back';
import { buildReplayStoryboard, ReplayShotPacing, ReplayShotScope } from '@axe/domain/replay/replay-storyboard';
import { hiddenPiecesIn, inheritOwnerVisibility } from '@axe/domain/replay/replay-visibility';
import { buildReplayVideoTimeline } from '@axe/domain/replay/video/replay-video-timeline';
import { DEFAULT_REPLAY_LOG_FILTER, matchesReplayLogFilter } from '@axe/features/replay/replay-log-filter';
import { renderReplayLogLine, toReplayLogLine } from '@axe/features/replay/replay-log-line';
import { replayNamesAt } from '@axe/features/replay/replay-names';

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
 * shown to and anything the board holds besides, such as a table keeping its pieces in the dark. A way
 * that keeps a piece from no one is there to show every surface tells of it at all.
 */
const WAYS: Readonly<
  Record<
    string,
    { attributes: Record<string, unknown>; room?: readonly ReplayObjectSnapshot[]; seenBy: readonly string[] }
  >
> = {
  'kept by nothing': { attributes: {}, seenBy: Object.keys(SEATS) },
  'in stealth, a player’s in the room': {
    attributes: { stealth: '1', partyIdentifier: 'p1' },
    seenBy: ['the game master', 'its owner', 'a player sharing its party', 'a guest'],
  },
  'put out of sight': {
    attributes: { location: { name: 'concealed', x: 0, y: 0 } },
    seenBy: ['the game master', 'its owner'],
  },
  'kept to the game master': { attributes: { disclosureMode: 'gm' }, seenBy: ['the game master'] },
  'the game master’s, in the dark': {
    attributes: { owner: 'gm' },
    room: darkRoom({ darknessEnabled: true }),
    seenBy: ['the game master'],
  },
  'the game master’s, in the dark, lit where the players see it': {
    attributes: { owner: 'gm', lightEnabled: true, lightBrightRadius: 3, lightDimRadius: 3 },
    room: darkRoom({ darknessEnabled: true }),
    seenBy: Object.keys(SEATS),
  },
  'its owner’s, in the dark where no other player’s eyes reach': {
    attributes: {},
    room: darkRoom({ darknessEnabled: true }),
    seenBy: ['the game master', 'its owner', 'a guest'],
  },
  'the game master’s, lit, beyond a bank nobody sees through from the players’ eyes': {
    attributes: { owner: 'gm', lightEnabled: true, lightBrightRadius: 3, lightDimRadius: 3 },
    room: [...darkRoom({ darknessEnabled: true }), patchOfAir('bank', 600, { blocksSight: true })],
    seenBy: ['the game master', 'its owner', 'another player'],
  },
  'the game master’s, in the dark under a shaft of daylight': {
    attributes: { owner: 'gm' },
    room: [...darkRoom({ darknessEnabled: true }), patchOfAir('shaft', 0, { brightness: 'bright' })],
    seenBy: Object.keys(SEATS),
  },
  'the game master’s, lit, under a pool of darkness': {
    attributes: { owner: 'gm', lightEnabled: true, lightBrightRadius: 3, lightDimRadius: 3 },
    room: [...darkRoom({ darknessEnabled: true }), patchOfAir('pool', 0, { brightness: 'dark' })],
    seenBy: ['the game master'],
  },
  'the game master’s, under the fog': {
    attributes: { owner: 'gm' },
    room: darkRoom({ fogEnabled: true, fogMode: 'soft' }),
    seenBy: ['the game master'],
  },
};

/**
 * A table in view keeping its pieces as the overrides say, in the dark or under the fog or neither, with
 * the players and the game master in the room.
 */
function darkRoom(overrides: Record<string, unknown>): ReplayObjectSnapshot[] {
  const cursor = (userId: string, role: string): ReplayObjectSnapshot => ({
    identifier: `cursor-${userId}`,
    aliasName: 'PeerCursor',
    syncData: { userId, role },
  });
  return [
    {
      identifier: 't1',
      aliasName: 'game-table',
      syncData: { attributes: { width: 30, height: 10, gridSize: 50, darknessLevel: 1, ...overrides } },
    },
    { identifier: 'selecter', aliasName: 'TableSelecter', syncData: { viewTableIdentifier: 't1' } },
    cursor('gm', PeerRole.GameMaster),
    cursor('bob', PeerRole.Player),
    cursor('carol', PeerRole.Player),
    cursor('erin', PeerRole.Player),
  ];
}

/** A patch of air laid over the table in view, two cells across and down, its corner at `x` on the top row. */
function patchOfAir(identifier: string, x: number, attributes: Record<string, unknown>): ReplayObjectSnapshot {
  return {
    identifier,
    aliasName: 'table-ambience',
    syncData: {
      parentIdentifier: 't1',
      attributes: { location: { name: 'table', x, y: 0 }, width: 2, height: 2, ...attributes },
    },
  };
}

const TARGETS: ReplayTargetSnapshot[] = [
  { identifier: 'scout', aliasName: 'character', name: '斥候', sinceSeq: 0 },
  { identifier: 'scout-hp', aliasName: 'data', name: 'HP', ownerIdentifier: 'scout', sinceSeq: 0 },
];

function boardWith(
  attributes: Record<string, unknown>,
  room: readonly ReplayObjectSnapshot[] = darkRoom({})
): ReplayObjectSnapshot[] {
  return [
    ...room,
    {
      identifier: 'scout',
      aliasName: 'character',
      syncData: { attributes: { owner: 'bob', location: { name: 'table', x: 0, y: 0 }, ...attributes } },
    },
    {
      identifier: 'knight',
      aliasName: 'character',
      syncData: {
        attributes: {
          owner: 'carol',
          partyIdentifier: 'p1',
          visionRange: 1,
          location: { name: 'table', x: 1200, y: 0 },
        },
      },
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

const CASES = Object.entries(WAYS).flatMap(([way, { attributes, room, seenBy }]) =>
  Object.entries(SEATS).flatMap(([seat, viewer]) =>
    Object.entries(SURFACES).map(([surface, tells]) => ({
      way,
      seat,
      surface,
      tells,
      viewer,
      board: boardWith(attributes, room),
      shown: seenBy.includes(seat),
    }))
  )
);

describe('what happened to a piece the table kept from a seat, read back', () => {
  it.each(CASES)('$surface tells $seat of a piece $way: $shown', ({ tells, viewer, board, shown }) => {
    expect(tells(readBack(board), viewer)).toBe(shown);
  });
});

/** Lines that name the piece in passing, as the room was told them: to everyone. */
function naming(): ReplayEvent[] {
  const base = { actorId: 'gm', visibility: PUBLIC_VISIBILITY, at: 4_000, t: 4_000 };
  return [
    { ...base, seq: 1, kind: ReplayEventKind.TurnChange, targetId: 'scout', detail: { round: 2, phase: 'turn' } },
    {
      ...base,
      seq: 2,
      kind: ReplayEventKind.EffectCast,
      targetId: 'fx',
      detail: { caster: 'scout', targets: ['knight'] },
    },
    {
      ...base,
      seq: 3,
      kind: ReplayEventKind.EffectCast,
      targetId: 'fx',
      detail: { caster: 'knight', targets: ['scout'] },
    },
  ];
}

const NAMED_TARGETS: ReplayTargetSnapshot[] = [
  ...TARGETS,
  { identifier: 'knight', aliasName: 'character', name: '騎士', sinceSeq: 0 },
  { identifier: 'fx', aliasName: 'effect-preset', name: '火球', sinceSeq: 0 },
];

/** Every surface that names a piece to a seat, each asked what it says of the line. */
const NAMING_SURFACES: Readonly<Record<string, (event: ReplayEvent, seat: ReplayViewer) => string>> = {
  'the log': (event, seat) =>
    renderReplayLogLine(
      toReplayLogLine(event, replayNamesAt({ actors: [], targets: NAMED_TARGETS }, event.seq), seat),
      (key, params) => `${key} ${JSON.stringify(params ?? {})}`,
      'ja'
    ),
};

const NAMING_CASES = Object.entries(WAYS).flatMap(([way, { attributes, room, seenBy }]) =>
  Object.entries(SEATS).flatMap(([seat, viewer]) =>
    Object.entries(NAMING_SURFACES).map(([surface, says]) => ({
      way,
      seat,
      surface,
      says,
      viewer,
      board: boardWith(attributes, room),
      named: seenBy.includes(seat),
    }))
  )
);

describe('a line naming in passing a piece the table kept from a seat, read back', () => {
  it.each(NAMING_CASES)(
    '$surface keeps the line for $seat and names a piece $way to them: $named',
    ({ says, viewer, board, named }) => {
      for (const line of keepHeldThingsAsSeen(naming(), board)) {
        expect(canViewReplayEvent(line, viewer)).toBe(true);
        expect(says(line, viewer).includes('斥候')).toBe(named);
      }
    }
  );
});

describe('a piece moved where a seat did not see it set out from, read back', () => {
  const move = (seq: number, after: Record<string, unknown>): ReplayEvent => ({
    seq,
    at: seq * 1_000,
    t: seq * 1_000,
    kind: ReplayEventKind.ObjectMove,
    actorId: 'gm',
    targetId: 'scout',
    detail: { from: { name: 'table', x: 0, y: 0 }, to: { name: 'table', x: 1100, y: 0 } },
    patch: {
      identifier: 'scout',
      aliasName: 'character',
      before: {},
      after: { 'attributes.location': { name: 'table', x: 1100, y: 0 }, ...after },
    },
    visibility: PUBLIC_VISIBILITY,
  });

  /** Ways a piece comes out where a seat sees it, each with the seats that saw it set out. */
  const OUT: Readonly<
    Record<string, { board: ReplayObjectSnapshot[]; after: Record<string, unknown>; sawIt: readonly string[] }>
  > = {
    'stepping out of stealth as it moves': {
      board: boardWith({ stealth: '1', partyIdentifier: 'p1' }),
      after: { 'attributes.stealth': '' },
      sawIt: ['the game master', 'its owner', 'a player sharing its party', 'a guest'],
    },
    'the game master’s, stepping out of stealth as it moves': {
      board: boardWith({ owner: 'gm', stealth: '1' }),
      after: { 'attributes.stealth': '' },
      sawIt: ['the game master'],
    },
    'walking out of the dark into sight': {
      board: boardWith({ owner: 'gm' }, darkRoom({ darknessEnabled: true })),
      after: {},
      sawIt: ['the game master'],
    },
  };
  const rows = Object.entries(OUT).flatMap(([way, out]) =>
    Object.entries(SEATS).map(([seat, viewer]) => ({ way, seat, viewer, ...out, saw: out.sawIt.includes(seat) }))
  );

  it.each(rows)('tells $seat where a piece $way set out from: $saw', ({ board, after, viewer, saw }) => {
    const knightSees = { 'attributes.lightEnabled': true, 'attributes.lightBrightRadius': 4 };
    const [read] = keepHeldThingsAsSeen([move(1, { ...after, ...knightSees })], board);
    const said = renderReplayLogLine(
      toReplayLogLine(read, replayNamesAt({ actors: [], targets: NAMED_TARGETS }, 1), viewer),
      (key, params) => `${key} ${JSON.stringify(params ?? {})}`,
      'ja'
    );

    expect(canViewReplayEvent(read, viewer)).toBe(true);
    expect(mayTellReplayOrigin(read, viewer)).toBe(saw);
    expect(said.includes('"fromX"')).toBe(saw);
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

  it('goes out in a format no version from before such changes were kept reads, and comes back with it', () => {
    const [read] = decodeReplayEvents(encodeReplayEvents([boardOnly]));

    expect(REPLAY_FORMAT_VERSION).toBe(REPLAY_PASSING_NAMES_SINCE_FORMAT);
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

describe('a piece in stealth, told alike by every surface as the table seats each seat', () => {
  /**
   * Whose a piece in stealth is, each with the seats the table shows it to: the game master, those who
   * share it, and the guests where it is a player's in the room, as a guest looks through the players'
   * pieces (`guestsSeeThroughStealth`).
   */
  const WHOSE: Readonly<Record<string, { attributes: Record<string, unknown>; seenBy: readonly string[] }>> = {
    'a player’s in the room': {
      attributes: { owner: 'bob', stealth: '1' },
      seenBy: ['the game master', 'its owner', 'a guest'],
    },
    'a player’s in the room, in a party': {
      attributes: { owner: 'bob', stealth: '1', partyIdentifier: 'p1' },
      seenBy: ['the game master', 'its owner', 'a player sharing its party', 'a guest'],
    },
    'the game master’s': { attributes: { owner: 'gm', stealth: '1' }, seenBy: ['the game master'] },
    'nobody’s, in a party': {
      attributes: { owner: '', stealth: '1', partyIdentifier: 'p1' },
      seenBy: ['the game master', 'a player sharing its party'],
    },
    'of a player not in the room': { attributes: { owner: 'zed', stealth: '1' }, seenBy: ['the game master'] },
  };

  const text = {
    lang: 'ja',
    decode: (said: string) => said,
    t: (key: string, params?: object) => `${key} ${JSON.stringify(params ?? {})}`,
  };
  const subtitle = { measure: (said: string) => said.length * 10, maxWidth: 1_000, maxLines: 2 };

  /** Every surface, each asked whether it tells the seat of the piece, by what it shows or by its name. */
  const SURFACES_OF_STEALTH: Readonly<
    Record<string, (board: readonly ReplayObjectSnapshot[], seat: ReplayViewer) => boolean>
  > = {
    'the log': (board, seat) => SURFACES['the log'](readBack(board), seat),
    'the summary': (board, seat) => SURFACES['the summary'](readBack(board), seat),
    'the board of the video': (board, seat) =>
      buildReplayBoardScene(board, seat)!.pieces.some((piece) => piece.identifier === 'scout'),
    'the photo': (board, seat) =>
      replayPhotoCast(collectReplayCast(board), replayCharactersNamedTo(board, seat)).some(
        (member) => member.identifier === 'scout'
      ),
    'the name in a line of the log': (board, seat) =>
      keepHeldThingsAsSeen(naming(), board).every((line) => NAMING_SURFACES['the log'](line, seat).includes('斥候')),
    'the name on the banner of the video': (board, seat) => {
      const [turn] = keepHeldThingsAsSeen(naming(), board);
      const banner = buildReplayVideoTimeline([turn], {
        viewer: seat,
        text,
        subtitle,
        nameOf: (identifier) => (identifier === 'scout' ? '斥候' : ''),
      }).segments.find((segment) => segment.kind === 'banner');
      if (!banner || banner.kind !== 'banner') return false;
      const named = buildReplayBoardScene(board, seat)!.named;
      const said = banner.subject && !named.has(banner.subject.identifier) ? banner.subject.nameless : banner.text;
      return said.includes('斥候');
    },
  };

  const rows = Object.entries(WHOSE).flatMap(([whose, { attributes, seenBy }]) =>
    Object.entries(SEATS).flatMap(([seat, viewer]) =>
      Object.entries(SURFACES_OF_STEALTH).map(([surface, tells]) => ({
        whose,
        seat,
        surface,
        tells,
        viewer,
        board: boardWith(attributes),
        shown: seenBy.includes(seat),
      }))
    )
  );

  it.each(rows)(
    '$surface tells $seat of a piece in stealth that is $whose: $shown',
    ({ tells, viewer, board, shown }) => {
      expect(tells(board, viewer)).toBe(shown);
    }
  );
});

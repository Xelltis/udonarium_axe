import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  canViewReplayEvent,
  GM_ONLY_VISIBILITY,
  PLAYERS_VISIBILITY,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayTargetSnapshot,
  type ReplayViewer,
  type ReplayVisibility,
} from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { keepHeldThingsAsSeen, mayNameReplayThing, REPLAY_NAMED_TO } from '@axe/domain/replay/replay-read-back';
import {
  characterHeldIn,
  heldOfSyncData,
  hiddenPiecesIn,
  inheritOwnerVisibility,
  keepOlderLinesAsSeen,
  narrowerVisibility,
  replayPartiesIn,
  visibilityOfChatLine,
  visibilityOfDisclosure,
  visibilityOfEventOn,
  visibilityOfHeld,
  visibilityOfSyncData,
} from '@axe/domain/replay/replay-visibility';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { buildLongReplayFixture, SHORT_SESSION } from '@axe/testing/replay-fixtures';

function event(seq: number, kind: ReplayEventKind, targetId: string, visibility: ReplayVisibility): ReplayEvent {
  return { seq, at: seq, t: seq, kind, actorId: 'gm', targetId, detail: {}, visibility };
}

const TARGETS: ReplayTargetSnapshot[] = [
  { identifier: 'boss', aliasName: 'character', name: 'ボス', sinceSeq: 0 },
  { identifier: 'boss-hp', aliasName: 'data', name: 'HP', ownerIdentifier: 'boss', sinceSeq: 0 },
];

describe('replay visibility', () => {
  describe('visibilityOfHeld', () => {
    it('keeps a thing put out of sight to its owner and the game master, whatever it discloses', () => {
      const away = { disclosureMode: 'all', owner: 'alice', location: { name: CONCEALED_LOCATION } };

      expect(visibilityOfHeld(away)).toEqual({ kind: 'direct', to: ['alice'] });
    });

    it("keeps one nobody owns to the game master alone, in the concealed place or in a table's stash", () => {
      expect(visibilityOfHeld({ owner: '', location: { name: CONCEALED_LOCATION } })).toEqual(GM_ONLY_VISIBILITY);
      expect(visibilityOfHeld({ parent: new BoardStash(), location: { name: 'table' } })).toEqual(GM_ONLY_VISIBILITY);
    });

    it('judges a thing out on the table, and no thing at all, by what it discloses', () => {
      expect(visibilityOfHeld({ disclosureMode: 'gm', location: { name: 'table' } })).toEqual(GM_ONLY_VISIBILITY);
      expect(visibilityOfHeld({ location: { name: 'graveyard' } })).toEqual(PUBLIC_VISIBILITY);
      expect(visibilityOfHeld(null)).toEqual(PUBLIC_VISIBILITY);
    });

    it('reads the place from synced state as well', () => {
      const syncData = {
        attributes: { disclosureMode: 'all', owner: 'alice', location: { name: CONCEALED_LOCATION } },
      };

      expect(visibilityOfSyncData(syncData)).toEqual({ kind: 'direct', to: ['alice'] });
    });
  });

  describe('a thing in stealth', () => {
    const parties = () => ({
      members: [
        { owner: 'bob', partyIdentifier: 'p1' },
        { owner: 'carol', partyIdentifier: 'p1' },
        { owner: 'erin', partyIdentifier: 'p2' },
      ],
      parties: [{ identifier: 'p1', playerIds: ['dave'] }],
      players: [] as string[],
    });

    it('is kept to its owner and whoever shares its party, as the table seats them, and the game master', () => {
      const scout = { owner: 'bob', partyIdentifier: 'p1', stealth: '1', location: { name: 'table' } };
      const seen = visibilityOfHeld(scout, { parties });

      expect(seen.kind).toBe('direct');
      expect([...(seen as { to: readonly string[] }).to].sort()).toEqual(['bob', 'carol', 'dave']);
    });

    it('is kept to its owner alone outside any party, and to the game master alone where nobody owns it', () => {
      expect(visibilityOfHeld({ owner: 'bob', stealth: '1', location: { name: 'table' } }, { parties })).toEqual({
        kind: 'direct',
        to: ['bob'],
      });
      expect(visibilityOfHeld({ owner: '', stealth: '1', location: { name: 'table' } }, { parties })).toEqual({
        kind: 'direct',
        to: [],
      });
    });

    it('is shown to the guests too where it is a player’s in the room, as the table seats a guest', () => {
      const room = () => ({ ...parties(), players: ['bob', 'erin'] });

      expect(visibilityOfHeld({ owner: 'bob', stealth: '1', location: { name: 'table' } }, { parties: room })).toEqual({
        kind: 'direct',
        to: ['bob'],
        guests: true,
      });
      for (const owner of ['', 'gm', 'zed']) {
        expect(
          visibilityOfHeld({ owner, stealth: '1', location: { name: 'table' } }, { parties: room })
        ).not.toHaveProperty('guests');
      }
    });

    it('is kept no wider than what it discloses', () => {
      const kept = { owner: 'bob', stealth: '1', disclosureMode: 'gm', location: { name: 'table' } };

      expect(visibilityOfHeld(kept, { parties })).toEqual(GM_ONLY_VISIBILITY);
    });

    it('asks after the parties of the room only for a thing in stealth', () => {
      const asked = vi.fn(parties);
      visibilityOfHeld({ owner: 'bob', location: { name: 'table' } }, { parties: asked });

      expect(asked).not.toHaveBeenCalled();
    });
  });

  describe('narrowerVisibility', () => {
    const direct = (...to: string[]): ReplayVisibility => ({ kind: 'direct', to });

    const withGuests = (...to: string[]): ReplayVisibility => ({ kind: 'direct', to, guests: true });

    it.each([
      [PUBLIC_VISIBILITY, direct('a'), direct('a')],
      [GM_ONLY_VISIBILITY, direct('a'), GM_ONLY_VISIBILITY],
      [PLAYERS_VISIBILITY, direct('a'), direct('a')],
      [PLAYERS_VISIBILITY, PUBLIC_VISIBILITY, PLAYERS_VISIBILITY],
      [direct('a', 'b'), direct('b', 'c'), direct('b')],
      [PUBLIC_VISIBILITY, withGuests('a'), withGuests('a')],
      [withGuests('a', 'b'), withGuests('b', 'c'), withGuests('b')],
      [withGuests('a'), direct('a'), direct('a')],
      [PLAYERS_VISIBILITY, withGuests('a'), direct('a')],
      [GM_ONLY_VISIBILITY, withGuests('a'), GM_ONLY_VISIBILITY],
    ])('narrows %j and %j to %j, either way round', (a, b, narrowest) => {
      expect(narrowerVisibility(a, b)).toEqual(narrowest);
      expect(narrowerVisibility(b, a)).toEqual(narrowest);
    });

    it('lets a guest see what is sent to the guests, and no player it does not name', () => {
      const seen = { ...event(1, ReplayEventKind.ObjectMove, 'scout', withGuests('alice')), actorId: 'gm' };

      expect(canViewReplayEvent(seen, { userId: 'g-1', role: PeerRole.Guest })).toBe(true);
      expect(canViewReplayEvent(seen, { userId: 'alice', role: PeerRole.Player })).toBe(true);
      expect(canViewReplayEvent(seen, { userId: 'bob', role: PeerRole.Player })).toBe(false);
      expect(
        canViewReplayEvent({ ...seen, visibility: direct('alice') }, { userId: 'g-1', role: PeerRole.Guest })
      ).toBe(false);
    });
  });

  describe('keepHeldThingsAsSeen', () => {
    const character = (attributes: Record<string, unknown>): ReplayObjectSnapshot => ({
      identifier: 'scout',
      aliasName: 'character',
      syncData: { attributes: { owner: 'bob', location: { name: 'table', x: 0, y: 0 }, ...attributes } },
    });
    const hp: ReplayObjectSnapshot = {
      identifier: 'scout-hp',
      aliasName: 'data',
      syncData: { value: 10, parentIdentifier: 'scout', attributes: { name: 'HP' } },
    };
    const patched = (seq: number, kind: ReplayEventKind, after: Record<string, unknown>): ReplayEvent => ({
      ...event(seq, kind, 'scout', PUBLIC_VISIBILITY),
      patch: { identifier: 'scout', aliasName: 'character', before: {}, after },
    });

    it('keeps what happens to a piece in stealth, and to its parts, to those who see through it', () => {
      const events = [
        event(1, ReplayEventKind.ObjectMove, 'scout', PUBLIC_VISIBILITY),
        event(2, ReplayEventKind.ObjectValue, 'scout-hp', PUBLIC_VISIBILITY),
      ];

      const kept = keepHeldThingsAsSeen(events, [character({ stealth: '1' }), hp]);

      expect(kept.map((one) => one.visibility)).toEqual([
        { kind: 'direct', to: ['bob'] },
        { kind: 'direct', to: ['bob'] },
      ]);
    });

    it('keeps the event that puts a piece into stealth, and shows the one that brings it out', () => {
      const events = [
        patched(1, ReplayEventKind.ObjectUpdate, { 'attributes.stealth': '1' }),
        event(2, ReplayEventKind.ObjectMove, 'scout', PUBLIC_VISIBILITY),
        patched(3, ReplayEventKind.ObjectUpdate, { 'attributes.stealth': '' }),
        event(4, ReplayEventKind.ObjectMove, 'scout', PUBLIC_VISIBILITY),
      ];

      const kept = keepHeldThingsAsSeen(events, [character({})]);

      expect(kept.map((one) => one.visibility.kind)).toEqual(['direct', 'direct', 'public', 'public']);
    });

    it('judges a piece taken away as it was just before', () => {
      const removal = event(1, ReplayEventKind.ObjectRemove, 'scout', PUBLIC_VISIBILITY);

      expect(keepHeldThingsAsSeen([removal], [character({ stealth: '1' })])[0].visibility.kind).toBe('direct');
    });

    it('never widens what was recorded, and hands back what nothing narrows untouched', () => {
      const secret = event(1, ReplayEventKind.ObjectMove, 'scout', GM_ONLY_VISIBILITY);
      const open = event(2, ReplayEventKind.ObjectMove, 'scout', PUBLIC_VISIBILITY);

      const kept = keepHeldThingsAsSeen([secret, open], [character({})]);

      expect(kept[0]).toBe(secret);
      expect(kept[1]).toBe(open);
    });

    it('reads who shares a party as the board then stands', () => {
      const companion: ReplayObjectSnapshot = {
        identifier: 'knight',
        aliasName: 'character',
        syncData: { attributes: { owner: 'carol', partyIdentifier: '', location: { name: 'table', x: 0, y: 0 } } },
      };
      const joins: ReplayEvent = {
        ...event(1, ReplayEventKind.ObjectUpdate, 'knight', PUBLIC_VISIBILITY),
        patch: {
          identifier: 'knight',
          aliasName: 'character',
          before: {},
          after: { 'attributes.partyIdentifier': 'p1' },
        },
      };
      const moves = event(2, ReplayEventKind.ObjectMove, 'scout', PUBLIC_VISIBILITY);

      const kept = keepHeldThingsAsSeen(
        [joins, moves],
        [character({ stealth: '1', partyIdentifier: 'p1' }), companion]
      );

      expect([...(kept[1].visibility as { to: readonly string[] }).to].sort()).toEqual(['bob', 'carol']);
    });
  });

  describe('a card', () => {
    const SEATS: Readonly<Record<string, ReplayViewer>> = {
      'the game master': { userId: 'gm-user', role: PeerRole.GameMaster },
      'the one keeping it': { userId: 'alice', role: PeerRole.Player },
      'another player': { userId: 'bob', role: PeerRole.Player },
      'a guest': { userId: '', role: PeerRole.Guest },
    };
    const FACE_UP = 0;
    const FACE_DOWN = 1;

    const card = (attributes: Record<string, unknown>, parentIdentifier = ''): ReplayObjectSnapshot => ({
      identifier: 'k',
      aliasName: 'card',
      syncData: {
        parentIdentifier,
        attributes: { location: { name: 'table', x: 0, y: 0 }, state: FACE_UP, owner: '', ...attributes },
      },
    });
    const inHand = (holder: string, state: number) => card({ location: { name: `hand:${holder}`, x: 0, y: 0 }, state });
    const nameOfIt: ReplayObjectSnapshot = {
      identifier: 'k-name',
      aliasName: 'data',
      syncData: { value: 'ace', parentIdentifier: 'k', attributes: { name: 'name' } },
    };
    const hero = (attributes: Record<string, unknown> = {}): ReplayObjectSnapshot => ({
      identifier: 'hero',
      aliasName: 'character',
      syncData: { attributes: { owner: 'alice', location: { name: 'table', x: 0, y: 0 }, ...attributes } },
    });
    const pile: ReplayObjectSnapshot[] = [
      { identifier: 'deck', aliasName: 'card-stack', syncData: { attributes: { location: { name: 'table' } } } },
      {
        identifier: 'root',
        aliasName: 'data',
        syncData: { parentIdentifier: 'deck', attributes: { name: 'cardRoot' } },
      },
    ];
    const room: ReplayObjectSnapshot[] = [
      { identifier: 'c-gm', aliasName: 'PeerCursor', syncData: { userId: 'gm-user', role: PeerRole.GameMaster } },
      { identifier: 'c-alice', aliasName: 'PeerCursor', syncData: { userId: 'alice', role: PeerRole.Player } },
    ];
    const outOf = (place: string) => ({ from: { name: place, x: 0, y: 0 }, to: { name: 'table', x: 0, y: 0 } });

    /** A way a card is kept, as the board stands once the event is done, and who is told of the event. */
    interface Kept {
      readonly board: readonly ReplayObjectSnapshot[];
      /** What the event is about: the card, or a part of it. */
      readonly target: 'k' | 'k-name';
      readonly kind?: ReplayEventKind;
      readonly detail?: Readonly<Record<string, unknown>>;
      readonly toldTo: readonly string[];
    }

    const EVERYONE = Object.keys(SEATS);
    const KEEPER_AND_MASTER = ['the game master', 'the one keeping it'];
    const MASTER = ['the game master'];

    /** Every way a card is kept from somebody, and the ways it is shown to all that sit beside them. */
    const KEPT: Readonly<Record<string, Kept>> = {
      'face down in a seat’s hand': { board: [inHand('alice', FACE_DOWN)], target: 'k', toldTo: KEEPER_AND_MASTER },
      'face up in a seat’s hand, as one shown to the room': {
        board: [inHand('alice', FACE_UP)],
        target: 'k',
        toldTo: EVERYONE,
      },
      'face down in a character’s hand': {
        board: [inHand('@hero', FACE_DOWN), hero()],
        target: 'k',
        toldTo: KEEPER_AND_MASTER,
      },
      'face up in the hand of a character kept to the game master': {
        board: [inHand('@hero', FACE_UP), hero({ disclosureMode: 'gm' })],
        target: 'k',
        toldTo: MASTER,
      },
      'face up in the hand of a character put out of sight': {
        board: [inHand('@hero', FACE_UP), hero({ location: { name: 'concealed', x: 0, y: 0 } })],
        target: 'k',
        toldTo: KEEPER_AND_MASTER,
      },
      'face up in the hand of a character in stealth': {
        board: [inHand('@hero', FACE_UP), hero({ owner: 'gm-user', stealth: '1' }), ...room],
        target: 'k',
        toldTo: MASTER,
      },
      'face down in the hand of a character nobody owns': {
        board: [inHand('@hero', FACE_DOWN), hero({ owner: '' })],
        target: 'k',
        toldTo: MASTER,
      },
      'face down in the hand of a character that is not there': {
        board: [inHand('@hero', FACE_DOWN)],
        target: 'k',
        toldTo: MASTER,
      },
      'played out of the hand of a character put out of sight': {
        board: [card({}), hero({ location: { name: 'concealed', x: 0, y: 0 } })],
        target: 'k',
        kind: ReplayEventKind.ObjectMove,
        detail: outOf('hand:@hero'),
        toldTo: KEEPER_AND_MASTER,
      },
      'played face down out of a seat’s hand': {
        board: [card({ state: FACE_DOWN })],
        target: 'k',
        kind: ReplayEventKind.ObjectMove,
        detail: outOf('hand:alice'),
        toldTo: EVERYONE,
      },
      'face down on the table, its name changed': {
        board: [card({ state: FACE_DOWN }), nameOfIt],
        target: 'k-name',
        kind: ReplayEventKind.ObjectValue,
        toldTo: MASTER,
      },
      'peeked at on the table, its name changed': {
        board: [card({ state: FACE_DOWN, owner: 'alice' }), nameOfIt],
        target: 'k-name',
        kind: ReplayEventKind.ObjectValue,
        toldTo: KEEPER_AND_MASTER,
      },
      'held in a pile, its name changed': {
        board: [...pile, card({}, 'root'), nameOfIt],
        target: 'k-name',
        kind: ReplayEventKind.ObjectValue,
        toldTo: MASTER,
      },
      'face up on the table, its name changed': {
        board: [card({}), nameOfIt],
        target: 'k-name',
        kind: ReplayEventKind.ObjectValue,
        toldTo: EVERYONE,
      },
      'face down on the table': { board: [card({ state: FACE_DOWN })], target: 'k', toldTo: EVERYONE },
    };

    const eventOf = (kept: Kept): ReplayEvent => ({
      ...event(1, kept.kind ?? ReplayEventKind.ObjectUpdate, kept.target, PUBLIC_VISIBILITY),
      actorId: 'someone-else',
      detail: kept.detail ?? {},
    });

    /** Who an event is told to as a recording is read back, the board standing as the event left it. */
    const readBack = (kept: Kept) => keepHeldThingsAsSeen([eventOf(kept)], kept.board)[0];

    /** Who an event is told to as it is recorded, the room standing as the event left it. */
    const recorded = (kept: Kept): ReplayEvent => {
      const objects = new Map(kept.board.map((one) => [one.identifier, one]));
      const heldOf = (one: ReplayObjectSnapshot) =>
        heldOfSyncData(one.syncData, objects.get(String(one.syncData['parentIdentifier'] ?? '')), one.aliasName);
      const visibility = visibilityOfEventOn(
        heldOf(objects.get('k')!),
        { part: kept.target !== 'k', detail: kept.detail ?? {} },
        {
          parties: () => replayPartiesIn(kept.board),
          character: (identifier) => {
            const one = objects.get(identifier);
            return one ? characterHeldIn(heldOf(one)) : null;
          },
        }
      );
      return { ...eventOf(kept), visibility };
    };

    const rows = Object.entries(KEPT).flatMap(([way, kept]) =>
      Object.entries(SEATS).map(([seat, viewer]) => [way, seat, kept, viewer] as const)
    );

    it.each(rows)(
      'tells of a card %s to %s only as the table shows it, recorded or read back',
      (_way, seat, kept, viewer) => {
        const told = kept.toldTo.includes(seat);

        expect(canViewReplayEvent(recorded(kept), viewer)).toBe(told);
        expect(canViewReplayEvent(readBack(kept), viewer)).toBe(told);
      }
    );

    it('says of every way who is told of it, among the seats there are', () => {
      for (const kept of Object.values(KEPT)) {
        expect(kept.toldTo.every((seat) => seat in SEATS)).toBe(true);
      }
    });

    /** Who is told a card's name, as a line reads it, the board standing as the event left it. */
    const NAMED: Readonly<Record<string, { board: readonly ReplayObjectSnapshot[]; namedTo: readonly string[] }>> = {
      'face up on the table': { board: [card({})], namedTo: EVERYONE },
      'face down on the table': { board: [card({ state: FACE_DOWN })], namedTo: MASTER },
      'peeked at on the table': { board: [card({ state: FACE_DOWN, owner: 'alice' })], namedTo: KEEPER_AND_MASTER },
      'held in a pile': { board: [...pile, card({}, 'root')], namedTo: MASTER },
      'face down in a seat’s hand': { board: [inHand('alice', FACE_DOWN)], namedTo: KEEPER_AND_MASTER },
      'face up in a seat’s hand': { board: [inHand('alice', FACE_UP)], namedTo: EVERYONE },
      'face down in a character’s hand': { board: [inHand('@hero', FACE_DOWN), hero()], namedTo: KEEPER_AND_MASTER },
    };
    const naming = Object.entries(NAMED).flatMap(([way, named]) =>
      Object.entries(SEATS).map(([seat, viewer]) => [way, seat, named, viewer] as const)
    );

    it.each(naming)('names a card %s to %s only where it was shown its front', (_way, seat, named, viewer) => {
      const told = keepHeldThingsAsSeen([eventOf({ board: named.board, target: 'k', toldTo: [] })], named.board)[0];

      expect(canViewReplayEvent(told, viewer) && mayNameReplayThing(told, 'k', viewer)).toBe(
        named.namedTo.includes(seat)
      );
    });

    it('names a card shown to everyone even where no reader is given, and one that is not to nobody', () => {
      const [shown] = keepHeldThingsAsSeen([eventOf({ board: [card({})], target: 'k', toldTo: [] })], [card({})]);
      const down = [card({ state: FACE_DOWN })];
      const [hidden] = keepHeldThingsAsSeen([eventOf({ board: down, target: 'k', toldTo: [] })], down);

      expect(mayNameReplayThing(shown, 'k')).toBe(true);
      expect(mayNameReplayThing(hidden, 'k')).toBe(false);
    });

    it('works who was shown the front out afresh each time, whatever an earlier reading left in the detail', () => {
      const stale = {
        ...eventOf({ board: [card({})], target: 'k', toldTo: [] }),
        detail: { [REPLAY_NAMED_TO]: { k: { kind: 'direct', to: [] } }, frontSeenBy: { kind: 'direct', to: [] } },
      };

      const [read] = keepHeldThingsAsSeen([stale], [card({})]);

      expect(read.detail).toEqual({});
      expect(mayNameReplayThing(read, 'k', SEATS['another player'])).toBe(true);
    });

    it('turns a card into a hand face down from the table, judging the move as it leaves the card', () => {
      const dealt: ReplayEvent = {
        ...eventOf({ board: [], target: 'k', toldTo: [] }),
        kind: ReplayEventKind.ObjectMove,
        patch: {
          identifier: 'k',
          aliasName: 'card',
          before: {},
          after: { 'attributes.location': { name: 'hand:alice', x: 0, y: 0 }, 'attributes.state': FACE_DOWN },
        },
      };

      const [told] = keepHeldThingsAsSeen([dealt], [card({})]);

      expect(told.visibility).toEqual({ kind: 'direct', to: ['alice'] });
    });
  });

  describe('visibilityOfDisclosure', () => {
    it('reads the three disclosures', () => {
      expect(visibilityOfDisclosure('gm', [])).toEqual(GM_ONLY_VISIBILITY);
      expect(visibilityOfDisclosure('selected', ['alice'])).toEqual({ kind: 'direct', to: ['alice'] });
      expect(visibilityOfDisclosure('all', [])).toEqual(PUBLIC_VISIBILITY);
    });

    it('reads a missing or unknown disclosure as public', () => {
      expect(visibilityOfDisclosure(undefined, undefined)).toEqual(PUBLIC_VISIBILITY);
      expect(visibilityOfDisclosure('selected', 'alice')).toEqual(PUBLIC_VISIBILITY);
    });
  });

  it('finds the hidden pieces on a board', () => {
    const hidden = hiddenPiecesIn([
      { identifier: 'boss', aliasName: 'character', syncData: { attributes: { disclosureMode: 'gm' } } },
      { identifier: 'hero', aliasName: 'character', syncData: { attributes: { disclosureMode: 'all' } } },
      { identifier: 'hp', aliasName: 'data', syncData: { value: 10 } },
    ]);

    expect([...hidden.keys()]).toEqual(['boss']);
  });

  it('judges a card on a board inside the pile that holds it, as the board holds it', () => {
    const hidden = hiddenPiecesIn([
      {
        identifier: 'pile',
        aliasName: 'card-stack',
        syncData: { location: { name: 'hand:seat-alice' }, attributes: { owner: '' } },
      },
      {
        identifier: 'piled',
        aliasName: 'card',
        syncData: { parentIdentifier: 'pile', location: { name: 'hand:seat-alice' }, attributes: { state: 0 } },
      },
    ]);

    expect(hidden.get('piled')).toEqual({ kind: 'direct', to: [] });
  });

  describe('keepOlderLinesAsSeen', () => {
    const board = [
      { identifier: 'gm-tab', aliasName: 'chat-tab', syncData: { plCanView: false, guestCanView: false } },
      {
        identifier: 'pl-tab',
        aliasName: 'chat-tab',
        syncData: { attributes: { plCanView: true, guestCanView: 'false' } },
      },
      { identifier: 'main-tab', aliasName: 'chat-tab', syncData: {} },
    ];
    const line = (
      seq: number,
      tabIdentifier: string,
      visibility: ReplayVisibility = PUBLIC_VISIBILITY
    ): ReplayEvent => ({
      ...event(seq, ReplayEventKind.ChatMessage, `line-${seq}`, visibility),
      detail: { tabIdentifier },
    });

    it('keeps each line to those who could read its tab as the board began', () => {
      const events = [line(1, 'gm-tab'), line(2, 'pl-tab'), line(3, 'main-tab'), line(4, 'made-later')];

      expect(keepOlderLinesAsSeen(events, board).map((e) => e.visibility)).toEqual([
        GM_ONLY_VISIBILITY,
        PLAYERS_VISIBILITY,
        PUBLIC_VISIBILITY,
        PUBLIC_VISIBILITY,
      ]);
    });

    it('keeps a secret roll whispered to somebody to its roller and the GM', () => {
      const whispered = {
        ...line(1, 'main-tab', { kind: 'direct', to: ['bob', 'alice'] }),
        detail: { tabIdentifier: 'main-tab', to: 'bob alice', tag: 'DiceBot secret' },
      };

      expect(keepOlderLinesAsSeen([whispered], board)[0].visibility).toEqual({ kind: 'direct', to: [] });
    });

    it('leaves alone a whisper, and what is not a line', () => {
      const whisper = {
        ...line(1, 'gm-tab', { kind: 'direct', to: ['bob'] }),
        detail: { tabIdentifier: 'gm-tab', to: 'bob' },
      };
      const move = {
        ...event(2, ReplayEventKind.ObjectMove, 'piece', PUBLIC_VISIBILITY),
        detail: { tabIdentifier: 'gm-tab' },
      };

      expect(keepOlderLinesAsSeen([whisper, move], board)).toEqual([whisper, move]);
    });
  });

  describe('visibilityOfChatLine', () => {
    const open = { plCanView: true, guestCanView: true };

    it('keeps a whisper to those it was said to, and a secret roll to its roller and the GM', () => {
      expect(visibilityOfChatLine({ to: 'bob carol', tag: '' }, open)).toEqual({
        kind: 'direct',
        to: ['bob', 'carol'],
      });
      expect(visibilityOfChatLine({ to: '', tag: 'secret' }, open)).toEqual({ kind: 'direct', to: [] });
    });

    it('keeps a secret roll whispered to somebody from the one it was whispered to, as its words were', () => {
      expect(visibilityOfChatLine({ to: 'bob alice', tag: 'secret' }, open)).toEqual({ kind: 'direct', to: [] });
    });

    it('keeps a line to those who may read its tab', () => {
      expect(visibilityOfChatLine({ to: '', tag: '' }, open)).toEqual(PUBLIC_VISIBILITY);
      expect(visibilityOfChatLine({ to: '', tag: '' }, { plCanView: false, guestCanView: false })).toEqual(
        GM_ONLY_VISIBILITY
      );
      expect(visibilityOfChatLine({ to: '', tag: '' }, { plCanView: true, guestCanView: false })).toEqual(
        PLAYERS_VISIBILITY
      );
      expect(visibilityOfChatLine({ to: '', tag: '' }, null)).toEqual(PUBLIC_VISIBILITY);
    });

    it('keeps a line of a tab whose readers were chosen one by one to them and the GM', () => {
      const chosen = { plCanView: false, guestCanView: false, readers: 'akira haru' };

      expect(visibilityOfChatLine({ to: '', tag: '' }, chosen)).toEqual({ kind: 'direct', to: ['akira', 'haru'] });
      expect(visibilityOfChatLine({ to: 'akira', tag: '' }, chosen)).toEqual({ kind: 'direct', to: ['akira'] });
    });
  });

  describe('inheritOwnerVisibility', () => {
    it('hides a part of a piece that was hidden on the board it started from', () => {
      const events = [event(1, ReplayEventKind.ObjectValue, 'boss-hp', PUBLIC_VISIBILITY)];

      const [fixed] = inheritOwnerVisibility(events, TARGETS, new Map([['boss', GM_ONLY_VISIBILITY]]));

      expect(fixed.visibility).toEqual(GM_ONLY_VISIBILITY);
    });

    it('follows the owner’s own events once they say it was hidden', () => {
      const events = [
        event(1, ReplayEventKind.ObjectValue, 'boss-hp', PUBLIC_VISIBILITY),
        event(2, ReplayEventKind.ObjectMove, 'boss', GM_ONLY_VISIBILITY),
        event(3, ReplayEventKind.ObjectValue, 'boss-hp', PUBLIC_VISIBILITY),
      ];

      const fixed = inheritOwnerVisibility(events, TARGETS, new Map());

      expect(fixed.map((e) => e.visibility.kind)).toEqual(['public', 'gm-only', 'gm-only']);
    });

    it('lets the parts show again once the owner is shown', () => {
      const events = [
        event(1, ReplayEventKind.ObjectMove, 'boss', PUBLIC_VISIBILITY),
        event(2, ReplayEventKind.ObjectValue, 'boss-hp', PUBLIC_VISIBILITY),
      ];

      const fixed = inheritOwnerVisibility(events, TARGETS, new Map([['boss', GM_ONLY_VISIBILITY]]));

      expect(fixed[1].visibility).toEqual(PUBLIC_VISIBILITY);
    });

    it('does not take a turn that names the owner for the owner’s own state', () => {
      const events = [
        event(1, ReplayEventKind.TurnChange, 'boss', PUBLIC_VISIBILITY),
        event(2, ReplayEventKind.ObjectValue, 'boss-hp', PUBLIC_VISIBILITY),
      ];

      const fixed = inheritOwnerVisibility(events, TARGETS, new Map([['boss', GM_ONLY_VISIBILITY]]));

      expect(fixed[0].visibility).toEqual(PUBLIC_VISIBILITY);
      expect(fixed[1].visibility).toEqual(GM_ONLY_VISIBILITY);
    });

    it('never shows an event to more people than it was recorded for', () => {
      const whisper: ReplayVisibility = { kind: 'direct', to: ['alice'] };
      const events = [event(1, ReplayEventKind.ObjectValue, 'boss-hp', whisper)];

      const [fixed] = inheritOwnerVisibility(events, TARGETS, new Map());

      expect(fixed.visibility).toEqual(whisper);
    });

    it('hides the values of the hidden pieces in a recording written the old way', () => {
      const fixture = buildLongReplayFixture(SHORT_SESSION);

      const fixed = inheritOwnerVisibility(
        fixture.events,
        fixture.manifest.targets,
        hiddenPiecesIn(fixture.keyframes[0].objects)
      );

      const values = fixed.filter((e) => e.targetId?.startsWith('pc-0-'));
      expect(values.length).toBeGreaterThan(0);
      expect(values.every((e) => e.visibility.kind === 'gm-only')).toBe(true);
      const others = fixed.filter((e) => e.targetId?.startsWith(`pc-${SHORT_SESSION.characters - 1}-`));
      expect(others.every((e) => e.visibility.kind === 'public')).toBe(true);
    });
  });
});

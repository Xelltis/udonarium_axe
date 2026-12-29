import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import visibility from '@axe/core/network/server/contract/visibility.json';
import { AUTHORITY_PEER_ID, AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectContext } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { knownHere } from '@axe/domain/tabletop/board-switch/my-sight-seat';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { beMyself } from '@axe/testing/peer-context-stub';
import type { MockInstance } from 'vitest';

/** The attributes of a secret line the server empties for those who may not read it. */
const MASKED_CHAT_ATTRIBUTES = ['dicebot', 'stamp', 'attachmentImageIdentifiers', 'editHistory', 'vnEmote'];

/** The seats this spec takes, those the fixture says of in every case: a player's and a guest's. */
type Viewer = 'player' | 'guest';
type Room = keyof typeof visibility.rooms;

/** How the server shows an object to a viewer, by the fixture: as it is unless a case says otherwise. */
function kindFor(room: Room, identifier: string, viewer: Viewer): string {
  const said = visibility.cases.filter((entry) => entry.room === room && entry.identifier === identifier);
  return said.map(({ expect: shown }) => shown[viewer]).find((kind) => kind !== undefined) ?? 'full';
}

/** An object kept back in part as the server describes it: a secret line, a die's face, a memo's words. */
function masked(context: ObjectContext): ObjectContext {
  const syncData = structuredClone(context.syncData) as Record<string, unknown>;
  const attributes = (syncData['attributes'] ?? {}) as Record<string, unknown>;
  if (context.aliasName === 'chat') {
    syncData['value'] = '';
    for (const name of MASKED_CHAT_ATTRIBUTES) attributes[name] = '';
  } else if (context.aliasName === 'dice-symbol') {
    attributes['face'] = '';
  } else if (typeof syncData['value'] === 'string') {
    syncData['value'] = (syncData['value'] as string).replace(/\S/g, '█');
  }
  syncData['attributes'] = attributes;
  return { ...context, syncData };
}

/**
 * The shell of a thing the master put out of sight, as the server hands it to a seat that does not
 * know of it: where it hangs and stands among its siblings, with no words, and of its attributes only
 * the name of the place it is in, its spot taken away.
 */
function shell(context: ObjectContext): ObjectContext {
  const syncData = context.syncData as Record<string, unknown>;
  const attributes = (syncData['attributes'] ?? {}) as Record<string, unknown>;
  const location = attributes['location'] as { name?: unknown } | undefined;
  const kept: Record<string, unknown> = {
    value: '',
    attributes: location ? { location: { name: location.name, x: 0, y: 0 } } : {},
  };
  for (const name of ['parentIdentifier', 'majorIndex', 'minorIndex']) {
    if (name in syncData) kept[name] = syncData[name];
  }
  return { ...context, syncData: kept };
}

/**
 * A room as the server hands it to a viewer: what they may not see, or what waits for a parent or a
 * line not there yet, left out, the rest masked where it says, and only the shell of what the master
 * put out of sight where they do not know of it.
 */
function handedTo(room: Room, viewer: Viewer): ObjectContext[] {
  const shapes: Record<string, ((context: ObjectContext) => ObjectContext) | undefined> = {
    full: (context) => context,
    masked,
    shell,
  };
  return (visibility.rooms[room] as ObjectContext[]).flatMap((context) => {
    const shape = shapes[kindFor(room, context.identifier, viewer)];
    return shape ? [shape(context)] : [];
  });
}

describe('objects a room server hands over with parts kept back', () => {
  type Sent = { eventName: string; data: { aliasName?: string; identifier?: string } };
  let send: MockInstance<(data: unknown, sendTo?: string, replaceKey?: string) => void>;
  const written = () =>
    send.mock.calls
      .map(([context]) => context as Sent)
      .filter(({ eventName }) => eventName === 'UPDATE_GAME_OBJECT' || eventName === 'DELETE_GAME_OBJECT')
      .map(({ eventName, data }) => `${eventName} ${data.aliasName} ${data.identifier}`);
  const settle = () => vi.advanceTimersByTimeAsync(20);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    // The classes register the aliases the server's objects arrive under.
    void [
      Card,
      CardStack,
      ChatMessage,
      ChatTab,
      DataElement,
      DiceSymbol,
      GameCharacter,
      GameTable,
      BoardStash,
      Terrain,
      TextNote,
    ];
    vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue(AUTHORITY_PEER_ID);
    send = vi.spyOn(Network.instance, 'send').mockImplementation(() => {});
    beMyself(visibility.viewers.player.userId);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = visibility.viewers.player.userId;
    PeerCursor.myCursor.role = PeerRole.Player;
    ObjectSynchronizer.instance.initialize();
    send.mockClear();
  });

  afterEach(() => {
    for (const room of Object.keys(visibility.rooms) as Room[]) {
      for (const context of visibility.rooms[room]) {
        const object = ObjectStore.instance.get(context.identifier);
        if (object) ObjectStore.instance.remove(object);
      }
    }
    ObjectStore.instance.clearDeleteHistory();
    ObjectSynchronizer.instance.destroy();
    PeerCursor.myCursor.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** Takes the seat of a viewer in the fixture. */
  function beViewer(viewer: Viewer, role: PeerRole): void {
    beMyself(visibility.viewers[viewer].userId);
    PeerCursor.myCursor.userId = visibility.viewers[viewer].userId;
    PeerCursor.myCursor.role = role;
  }

  // The server hands things over as updates, and as its own word for those that come into view
  // later or for a change it puts back.
  const handings = ['UPDATE_GAME_OBJECT', AuthorityEvent.AUTHORITATIVE];
  const seats = [
    ['player', PeerRole.Player],
    ['guest', PeerRole.Guest],
  ] as const;
  for (const room of Object.keys(visibility.rooms) as Room[]) {
    for (const [viewer, role] of seats) {
      for (const eventName of handings) {
        it(`takes the ${room} as a ${viewer} is handed it in ${eventName}, and writes nothing back`, async () => {
          beViewer(viewer, role);
          await settle();
          send.mockClear();
          for (const context of handedTo(room, viewer)) {
            localDispatch(eventName, context, AUTHORITY_PEER_ID);
          }
          await settle();

          expect(written()).toEqual([]);
        });
      }
    }
  }

  it('keeps what it was handed only the shell of out of sight, nameless and unknown to the seat, where it was put', async () => {
    for (const room of ['concealedPiece', 'concealedDeck', 'stashedBlock'] as const) {
      for (const context of handedTo(room, 'player')) {
        localDispatch(AuthorityEvent.AUTHORITATIVE, context, AUTHORITY_PEER_ID);
      }
    }
    await settle();

    const piece = ObjectStore.instance.get<GameCharacter>('piece1')!;
    const block = ObjectStore.instance.get<Terrain>('block1')!;
    expect(piece.location.name).toBe(CONCEALED_LOCATION);
    expect(piece.name).toBe('');
    expect(block.parent).toBeInstanceOf(BoardStash);
    for (const thing of [piece, ObjectStore.instance.get('deck1')!, block]) expect(knownHere(thing)).toBe(false);
    expect(written()).toEqual([]);
  });

  it('shows a guest a die the server kept the face of as kept, and a memo as masked', () => {
    beViewer('guest', PeerRole.Guest);
    for (const room of ['dice', 'note'] as const) {
      for (const context of handedTo(room, 'guest')) {
        localDispatch(AuthorityEvent.AUTHORITATIVE, context, AUTHORITY_PEER_ID);
      }
    }
    const kept = visibility.cases.filter(
      (entry) => (entry.room === 'dice' || entry.room === 'note') && entry.expect.guest === 'masked'
    );

    expect(kept.length).toBeGreaterThan(0);
    for (const entry of kept) expect(ObjectStore.instance.get(entry.identifier)).not.toBeNull();
  });

  it('shows a player the back of a card whose face it was not handed', () => {
    for (const context of handedTo('faceDownCard', 'player')) {
      localDispatch('UPDATE_GAME_OBJECT', context, AUTHORITY_PEER_ID);
    }
    const card = ObjectStore.instance.get<Card>('card1')!;

    expect(card.frontImage).toBeNull();
    expect(card.name).toBe('');
    expect(card.isVisible).toBe(false);
  });

  it("shows a player the face of a card shown in another's hand, which every seat is handed whole", () => {
    const shown = (visibility.rooms.handCard as ObjectContext[]).map((context) =>
      context.aliasName === 'card'
        ? {
            ...context,
            syncData: {
              ...context.syncData,
              attributes: { ...(context.syncData['attributes'] as Record<string, unknown>), state: 0 },
            },
          }
        : context
    );
    for (const context of shown) localDispatch('UPDATE_GAME_OBJECT', context, AUTHORITY_PEER_ID);
    const card = ObjectStore.instance.get<Card>('card1')!;

    expect([card.isInAnyHand, card.isInMyHand]).toEqual([true, false]);
    expect(card.isFaceWithheld).toBe(false);
    expect(card.isVisible).toBe(true);
  });

  it('keeps a secret line it was handed emptied as a secret', () => {
    for (const context of handedTo('chat', 'player')) {
      localDispatch('UPDATE_GAME_OBJECT', context, AUTHORITY_PEER_ID);
    }
    const secret = ObjectStore.instance.get<ChatMessage>('secret')!;

    expect(secret.isSecret).toBe(true);
    expect(secret.text).toBe('');
    expect(ObjectStore.instance.get('whisper')).not.toBeNull();
  });
});

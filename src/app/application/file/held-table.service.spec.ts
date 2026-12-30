import { TestBed } from '@angular/core/testing';
import { HeldTableService } from '@axe/application/file/held-table.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { roomReplaced$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import type { GameObject } from '@axe/core/sync/game-object';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ROOM_KINDS } from '@axe/domain/peer/room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HeldTableService', () => {
  let service: HeldTableService;
  let room: string;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = '';
    vi.spyOn(Network, 'peerContext', 'get').mockImplementation(() => ({ isRoom: room !== '', roomId: room }) as never);
    service = TestBed.inject(HeldTableService);
  });

  afterEach(() => vi.restoreAllMocks());

  function make<T extends GameObject>(kind: { aliasName: string }): T {
    const made = ObjectFactory.instance.create(kind.aliasName) as T;
    ObjectStore.instance.add(made);
    return made;
  }

  /** Opens the network into a room, or outside any. */
  function open(roomId: string): void {
    room = roomId;
    const change = TestBed.inject(ObjectChangeService) as unknown as {
      _networkOpen$: { emit(event: { peerId: string }): void };
    };
    change._networkOpen$.emit({ peerId: 'me' });
  }

  /** Opens a saved room holding one card outside any room, as reading one in does. */
  async function openSave(): Promise<Card> {
    roomReplaced$.emit();
    const card = make<Card>(Card);
    await Promise.resolve();
    return card;
  }

  it('knows a table of the page’s own from one opened on it, wherever the seat goes, until it is counted as its own', async () => {
    make(Card);
    expect(service.originFor('there')).toBeNull();

    await openSave();
    expect(service.originFor('there')).toBe('file');
    service.takeAsOwn();
    expect(service.originFor('there')).toBeNull();
  });

  it('has what was picked of a table go along into the room it was picked for alone, until another is opened', async () => {
    const came = await openSave();
    make(Card);
    expect(service.alongInto('there')).toEqual([]);

    service.takeAlong('there', [came.identifier, 'gone']);
    expect(service.alongInto('there')).toEqual([came]);
    expect(service.alongInto('elsewhere')).toEqual([]);
    expect(service.originFor('there')).toBe('file');

    await openSave();
    expect(service.alongInto('there')).toEqual([]);
  });

  it('knows a table a room left on the page, as the seat goes into another room and not back into that one', () => {
    open('abc');
    expect(service.originFor('abc')).toBeNull();
    expect(service.originFor('xyz')).toBe('room');

    open('');
    expect(service.originFor('abc')).toBeNull();
    expect(service.originFor('xyz')).toBe('room');
  });

  it('takes a save read in while in a room for the room’s', async () => {
    open('abc');
    await openSave();
    expect(service.originFor('abc')).toBeNull();
    expect(service.originFor('xyz')).toBe('room');
  });

  it('tells what the seat made since from what came with the table', async () => {
    const came = await openSave();
    const own = make<Card>(Card);
    expect(service.things()).toEqual([came]);

    open('abc');
    expect(service.things()).toEqual(expect.arrayContaining([came, own]));
    open('');
    const later = make<Card>(Card);
    expect(service.things()).not.toContain(later);
    expect(service.things()).toHaveLength(2);
  });

  it('takes the chat of a save, read in after its table, for the save’s', async () => {
    await openSave();
    const tab = make<ChatTab>(ChatTab);
    expect(service.things()).toContain(tab);
  });

  it('names a thing standing on another of them once, with that one', async () => {
    roomReplaced$.emit();
    const stack = make<CardStack>(CardStack);
    const card = make<Card>(Card);
    stack.appendChild(card);
    await Promise.resolve();

    expect(service.things()).toEqual([stack]);
    expect(service.isOnTable(card)).toBe(true);
  });

  it.each(ROOM_KINDS.map((kind) => kind.aliasName))(
    'counts every %s among what came with a table',
    async (aliasName) => {
      roomReplaced$.emit();
      const thing = make({ aliasName });
      await Promise.resolve();

      if (ObjectStore.instance.get(thing.identifier)) expect(service.things()).toContain(thing);
    }
  );
});

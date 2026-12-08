import { TestBed } from '@angular/core/testing';
import { type AgentEvent, AgentEventLog } from '@axe/application/agent/agent-event-log.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { getMyPeerId, resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A peer id in the form a seat in a room has, naming the room by its three letters. */
function peerIn(room: string): string {
  return `abcdef${room}ghijklmn-`;
}

describe('AgentEventLog', () => {
  let log: AgentEventLog;

  /** Changes this seat's cursor as the room would, and lets what follows it run. */
  function change(apply: (cursor: PeerCursor) => void): void {
    apply(PeerCursor.myCursor);
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    TestBed.tick();
  }

  async function told(): Promise<readonly AgentEvent[]> {
    return (await log.waitFor('0', 10)).events.filter((event) => event.kind === 'seat_role_changed');
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'ai-user' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: peerIn('r01'),
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.name = 'AI';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const table = new GameTable();
    table.name = '洞窟';
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    log = TestBed.inject(AgentEventLog);
  });

  afterEach(() => {
    log.stop();
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('tells the seat’s role changing within its room, with the role it had', async () => {
    log.start();
    TestBed.tick();

    change((cursor) => (cursor.role = PeerRole.Player));
    change((cursor) => (cursor.role = PeerRole.Guest));

    expect(await told()).toEqual([
      expect.objectContaining({ kind: 'seat_role_changed', role: 'pl', was: 'gm' }),
      expect.objectContaining({ kind: 'seat_role_changed', role: 'guest', was: 'pl' }),
    ]);
  });

  it('tells nothing for the role the seat holds as the log starts, nor for a change that leaves it as it was', async () => {
    log.start();
    TestBed.tick();

    change((cursor) => (cursor.name = 'AI GM'));
    change((cursor) => (cursor.role = PeerRole.GameMaster));

    expect(await told()).toEqual([]);
  });

  it('takes the role a seat comes into a room with as where it starts there, and tells what changes after', async () => {
    change((cursor) => {
      cursor.peerId = 'standby';
      cursor.role = PeerRole.Player;
    });
    log.start();
    TestBed.tick();

    change((cursor) => (cursor.role = PeerRole.GameMaster));
    change((cursor) => (cursor.peerId = '???'));
    change((cursor) => {
      cursor.peerId = peerIn('r02');
      cursor.role = PeerRole.Guest;
    });
    expect(await told()).toEqual([]);

    change((cursor) => (cursor.role = PeerRole.Player));
    change((cursor) => {
      cursor.peerId = peerIn('r03');
      cursor.role = PeerRole.GameMaster;
    });

    expect(await told()).toEqual([expect.objectContaining({ kind: 'seat_role_changed', role: 'pl', was: 'guest' })]);
  });

  it('tells nothing once stopped', async () => {
    log.start();
    TestBed.tick();
    log.stop();

    change((cursor) => (cursor.role = PeerRole.Player));

    expect(await told()).toEqual([]);
  });

  describe('the links of the other seats', () => {
    /** A seat of another person in the room, as its cursor comes in. */
    async function arrive(name: string, userId: string, role: PeerRole = PeerRole.Player): Promise<PeerCursor> {
      const cursor = new PeerCursor();
      cursor.name = name;
      cursor.userId = userId;
      cursor.role = role;
      cursor.initialize();
      await comeBack(cursor);
      return cursor;
    }

    /** A seat's cursor coming in again, as the room hands it back. */
    async function comeBack(cursor: PeerCursor): Promise<void> {
      if (ObjectStore.instance.get(cursor.identifier) !== cursor) cursor.initialize();
      cursor.update();
      await Promise.resolve();
    }

    function leave(cursor: PeerCursor): void {
      ObjectStore.instance.remove(cursor);
    }

    /** The seats' comings and goings and their links, as told so far, read without waiting on the clock. */
    async function seatNews(): Promise<readonly AgentEvent[]> {
      const reading = log.waitFor('0', 0);
      vi.advanceTimersByTime(0);
      return (await reading).events
        .filter((event) => event.kind.startsWith('seat_') && event.kind !== 'seat_role_changed')
        .map(({ at: _at, ...event }: AgentEvent & { at?: number }) => event);
    }

    async function linkNews(): Promise<readonly AgentEvent[]> {
      return (await seatNews()).filter((event) => event.kind.startsWith('seat_link_'));
    }

    /** Stays out for a while and comes back, a number of times, staying in a while between. */
    async function flap(cursor: PeerCursor, times: number): Promise<void> {
      for (let i = 0; i < times; i++) {
        leave(cursor);
        vi.advanceTimersByTime(10_000);
        await comeBack(cursor);
        vi.advanceTimersByTime(10_000);
      }
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    });

    afterEach(() => {
      log.stop();
      vi.useRealTimers();
    });

    it('tells a seat out of the room for a minute as away, and back once it has stayed half a minute', async () => {
      const alice = await arrive('アリス', 'u-alice');
      const bob = await arrive('ボブ', 'u-bob', PeerRole.GameMaster);
      log.start();
      TestBed.tick();

      leave(alice);
      vi.advanceTimersByTime(59_000);
      await comeBack(alice);
      vi.advanceTimersByTime(120_000);
      expect(await linkNews()).toEqual([]);

      leave(bob);
      vi.advanceTimersByTime(59_999);
      expect(await linkNews()).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(await linkNews()).toEqual([{ kind: 'seat_link_trouble', seat: 'ボブ', reason: 'away' }]);

      await comeBack(bob);
      vi.advanceTimersByTime(20_000);
      leave(bob);
      vi.advanceTimersByTime(120_000);
      await comeBack(bob);
      vi.advanceTimersByTime(29_999);
      expect(await linkNews()).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(await linkNews()).toEqual([
        { kind: 'seat_link_trouble', seat: 'ボブ', reason: 'away' },
        { kind: 'seat_link_back', seat: 'ボブ' },
      ]);
    });

    it("counts no seat's going against its link while this tab's own link is down, and watches the seats afresh once back", async () => {
      const alice = await arrive('アリス', 'u-alice');
      const bob = await arrive('ボブ', 'u-bob');
      log.start();
      TestBed.tick();

      localDispatch('PEER_RECONNECT', { peerId: getMyPeerId(), state: 'retrying' });
      leave(alice);
      leave(bob);
      vi.advanceTimersByTime(120_000);
      expect(await linkNews()).toEqual([]);

      localDispatch('PEER_RECONNECT', { peerId: getMyPeerId(), state: 'resumed' });
      await comeBack(alice);
      vi.advanceTimersByTime(120_000);
      expect(await linkNews()).toEqual([]);

      window.dispatchEvent(new Event('offline'));
      leave(alice);
      vi.advanceTimersByTime(120_000);
      expect(await linkNews()).toEqual([]);

      window.dispatchEvent(new Event('online'));
      localDispatch('PEER_RECONNECT', { peerId: peerIn('r02'), state: 'retrying' });
      await comeBack(alice);
      leave(alice);
      vi.advanceTimersByTime(60_000);
      expect(await linkNews()).toEqual([{ kind: 'seat_link_trouble', seat: 'アリス', reason: 'away' }]);
    });

    it('tells a seat that left and came back four times within ten minutes as unstable, once until it stays ten minutes', async () => {
      const alice = await arrive('アリス', 'u-alice');
      log.start();
      TestBed.tick();

      await flap(alice, 3);
      expect(await linkNews()).toEqual([]);
      await flap(alice, 1);
      expect(await linkNews()).toEqual([{ kind: 'seat_link_trouble', seat: 'アリス', reason: 'unstable' }]);

      await flap(alice, 3);
      vi.advanceTimersByTime(30_000);
      expect(await linkNews()).toEqual([
        { kind: 'seat_link_trouble', seat: 'アリス', reason: 'unstable' },
        { kind: 'seat_link_back', seat: 'アリス' },
      ]);

      vi.advanceTimersByTime(9 * 60_000);
      await flap(alice, 4);
      expect(await linkNews()).toHaveLength(2);

      vi.advanceTimersByTime(10 * 60_000);
      await flap(alice, 4);
      expect((await linkNews()).slice(2)).toEqual([{ kind: 'seat_link_trouble', seat: 'アリス', reason: 'unstable' }]);
    });

    it('leaves a seat watching the room out, as it plays no part', async () => {
      const watcher = await arrive('見学', 'u-watcher', PeerRole.Guest);
      log.start();
      TestBed.tick();

      await flap(watcher, 5);
      leave(watcher);
      vi.advanceTimersByTime(5 * 60_000);

      expect(await linkNews()).toEqual([]);
      expect(await seatNews()).toContainEqual({ kind: 'seat_left', seat: '見学' });
    });

    it('tells a person by the user they stand for, the cursor they come back on and this seat’s own left out', async () => {
      PeerCursor.myCursor.userId = 'ai-user';
      const alice = await arrive('アリス', 'u-alice');
      const mineBefore = await arrive('AI', 'ai-user');
      log.start();
      TestBed.tick();

      // Opening the page again, a seat comes in on a new cursor before the one it left is cleared away.
      await arrive('アリス', 'u-alice');
      leave(alice);
      leave(mineBefore);
      vi.advanceTimersByTime(5 * 60_000);
      expect(await seatNews()).toEqual([]);
    });

    it('watches the seats of the room this seat is in only', async () => {
      const alice = await arrive('アリス', 'u-alice');
      log.start();
      TestBed.tick();

      change((cursor) => (cursor.peerId = peerIn('r02')));
      leave(alice);
      vi.advanceTimersByTime(5 * 60_000);

      expect(await linkNews()).toEqual([]);
    });

    it('times nothing until an AI is linked, and lets go of every timer once the link stops', async () => {
      // What is still waiting once the screen's own redraw, due at once, has run.
      const waiting = () => {
        vi.advanceTimersByTime(0);
        return vi.getTimerCount();
      };
      const alice = await arrive('アリス', 'u-alice');
      const idle = waiting();
      leave(alice);
      expect(waiting()).toBe(idle);
      await comeBack(alice);

      log.start();
      TestBed.tick();
      const linked = waiting();
      leave(alice);
      expect(waiting()).toBe(linked + 1);

      log.stop();
      expect(waiting()).toBe(linked);
      log.start();
      vi.advanceTimersByTime(5 * 60_000);
      expect(await linkNews()).toEqual([]);
    });
  });
});

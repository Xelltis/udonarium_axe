import { TestBed } from '@angular/core/testing';
import { type AgentEvent, AgentEventLog } from '@axe/application/agent/agent-event-log.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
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
});

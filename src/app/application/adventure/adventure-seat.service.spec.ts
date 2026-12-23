import { TestBed } from '@angular/core/testing';
import { AdventureSeatService, CLAIM_MS } from '@axe/application/adventure/adventure-seat.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('AdventureSeatService', () => {
  let seat: AdventureSeatService;
  let store: ObjectStore;
  let run: DungeonRun;
  let linked: PeerCursor[];

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: TEST_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    Object.assign(PeerCursor.myCursor, { peerId: 'mine', role: PeerRole.Player, adventureProtocol: '2' });
    linked = [PeerCursor.myCursor];
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => linked);
    run = new DungeonRun('run');
    run.initialize();
    seat = TestBed.inject(AdventureSeatService);
  });

  afterEach(() => {
    vi.useRealTimers();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function sits(peerId: string, role: PeerRole, adventureProtocol = '2'): PeerCursor {
    const cursor = new PeerCursor(`cursor-${peerId}`);
    Object.assign(cursor, { peerId, role, adventureProtocol });
    cursor.initialize();
    linked = [...linked, cursor];
    return cursor;
  }

  async function passes(ms: number): Promise<void> {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  }

  it('says it runs an adventure nobody runs, and waits a moment before it does', async () => {
    await passes(CLAIM_MS / 2);
    expect([run.claim, seat.runs()]).toEqual(['1:mine', false]);
    await passes(CLAIM_MS);
    expect(seat.runs()).toBe(true);
  });

  it('gives way to another that said so at the same moment', async () => {
    const other = sits('other', PeerRole.Player);
    await passes(CLAIM_MS / 2);
    run.claim = `2:${other.peerId}`;
    await passes(CLAIM_MS * 2);
    expect([run.claim, seat.runs()]).toEqual(['2:other', false]);
  });

  it('runs at once one it has claimed as it began it', async () => {
    seat.claim(run);
    await passes(1);
    expect(seat.runs()).toBe(true);
  });

  it('leaves it to the one that runs it, and takes it up as that one leaves', async () => {
    run.claim = '3:other';
    sits('other', PeerRole.GameMaster);
    await passes(CLAIM_MS * 2);
    expect(seat.runs()).toBe(false);

    linked = [PeerCursor.myCursor];
    run.paused = '1';
    await passes(CLAIM_MS / 2);
    expect(run.claim).toBe('4:mine');
    await passes(CLAIM_MS);
    expect(seat.runs()).toBe(true);
  });

  it('leaves it to a game master, but for one whose version knows nothing of it', async () => {
    const master = sits('master', PeerRole.GameMaster, '');
    await passes(CLAIM_MS * 2);
    expect(seat.runs()).toBe(true);
    master.adventureProtocol = '1';
    await passes(CLAIM_MS * 2);
    expect(seat.runs()).toBe(true);

    run.claim = '';
    master.adventureProtocol = '2';
    await passes(CLAIM_MS * 2);
    expect(seat.runs()).toBe(false);
  });

  it('stops as the adventure is over, and runs none as a seat that only watches', async () => {
    await passes(CLAIM_MS * 2);
    expect(seat.runs()).toBe(true);
    PeerCursor.myCursor.role = PeerRole.Guest;
    await passes(1);
    expect(seat.runs()).toBe(false);

    PeerCursor.myCursor.role = PeerRole.Player;
    await passes(CLAIM_MS * 2);
    run.destroy();
    await passes(1);
    expect(seat.runs()).toBe(false);
  });
});

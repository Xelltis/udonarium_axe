import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChohanSceneFeedService } from '@axe/features/chohan/chohan-scene-feed.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChohanSceneFeedService', () => {
  let table: ChohanTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.name = 'アリス';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('tags a bet with the seat and the amount while the round is open', () => {
    const feed = TestBed.inject(ChohanSceneFeedService);
    table.open('r1', 'dealer-peer', 1);
    TestBed.inject(ChohanService).bet('han', 1200, { kind: 'points' });

    expect(feed.round()).toBe('r1');
    expect(feed.stakes()).toEqual([
      { key: 'me-peer', side: 'han', amount: 1000, label: 'アリス', change: '1,000', outcome: null, mine: true },
    ]);
    expect(feed.call()).toBeNull();
  });

  it('tags a bet with what it came to once the throw is shown, and calls the throw out', () => {
    const feed = TestBed.inject(ChohanSceneFeedService);
    table.open('r1', 'dealer-peer', 1);
    TestBed.inject(ChohanService).bet('han', 100, { kind: 'points' });
    table.show([4, 6], 2);

    expect(feed.stakes()[0]).toMatchObject({ change: '−100', outcome: 'lost' });
    expect(feed.call()).toBe('四・六の丁');
    expect(feed.dice()).toEqual([4, 6]);
  });
});

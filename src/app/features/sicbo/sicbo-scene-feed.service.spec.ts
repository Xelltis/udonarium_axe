import { TestBed } from '@angular/core/testing';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { POINTS_STAKE } from '@axe/domain/minigame/minigame-stake';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { SicboSceneFeedService } from '@axe/features/sicbo/sicbo-scene-feed.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('SicboSceneFeedService', () => {
  let table: SicboTable;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.name = 'アリス';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('stacks each spot of a seat’s bet with the amount, giving way to what it came to once shown', async () => {
    const feed = TestBed.inject(SicboSceneFeedService);
    table.open('r1', 'dealer-peer', 1);
    TestBed.inject(SicboService).bet(
      [
        { spot: 'big', amount: 100 },
        { spot: 'total-14', amount: 10 },
      ],
      POINTS_STAKE
    );

    expect(feed.stakes().map(({ key, spot, change, outcome, mine }) => ({ key, spot, change, outcome, mine }))).toEqual(
      [
        { key: 'me-peer|big', spot: 'big', change: '100', outcome: null, mine: true },
        { key: 'me-peer|total-14', spot: 'total-14', change: '10', outcome: null, mine: true },
      ]
    );

    table.show([2, 3, 4], 2);
    await waitFor(() => feed.dice() !== null);
    expect(feed.stakes().map(({ change, outcome }) => ({ change, outcome }))).toEqual([
      { change: '−100', outcome: 'lost' },
      { change: '−10', outcome: 'lost' },
    ]);
  });

  it('stamps a throw big, small or the triple and calls it with its total', async () => {
    const feed = TestBed.inject(SicboSceneFeedService);
    table.open('r1', 'dealer-peer', 1);
    table.show([2, 2, 2], 2);
    await waitFor(() => feed.dice() !== null);

    expect(feed.stamp()).toEqual({ glyph: 'ゾロ目', call: '2・2・2　合計6', triple: true });
    expect(feed.wonSpots()).toEqual(
      expect.arrayContaining(['anyTriple', 'triple-2', 'total-6', 'double-2', 'single-2'])
    );
    expect(feed.wonSpots()).not.toContain('small');
    expect(feed.houseTakes()).toBe('大・小・奇・偶は胴元の取り');
  });
});

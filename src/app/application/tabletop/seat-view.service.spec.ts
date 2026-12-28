import { TestBed } from '@angular/core/testing';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { PLAIN_TOP_DOWN_LOOK, topDownAdviceOf, TopDownLook } from '@axe/domain/tabletop/top-down-look';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

const NORTH: TopDownLook = { northUp: true, bare: false, labelsBelow: false };

describe('SeatViewService', () => {
  let service: SeatViewService;
  let here: GameTable;
  let there: GameTable;

  const lookAt = async (table: GameTable) => {
    emitSelectGameTable({ identifier: table.identifier });
    const tabletop = TestBed.inject(TabletopService);
    await waitFor(() => tabletop.tableInView() === table.identifier, { description: 'the table to come into view' });
  };

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(SeatViewService);
    here = new GameTable();
    there = new GameTable();
    for (const table of [here, there]) table.initialize();
    await lookAt(here);
  });

  afterEach(() => {
    for (const table of [here, there]) ObjectStore.instance.remove(table);
  });

  it('is shown each table as it recommends until it chooses, and again once it goes back to that', async () => {
    service.recommend('flat', there);
    service.recommendLook(NORTH, there);
    expect(service.seen()).toMatchObject({ view: 'perspective', follows: true });

    await lookAt(there);
    expect(service.seen()).toMatchObject({ view: 'flat', look: NORTH, follows: true });

    service.choose('perspective');
    expect(service.seen()).toMatchObject({ view: 'perspective', follows: false });
    service.follow();
    expect(service.seen()).toMatchObject({ view: 'flat', look: NORTH, follows: true });
  });

  it('sets how its screen draws and reaches the table without coming off what is recommended', () => {
    service.setDisplay({ panelRotationEnabled: true });

    expect(service.seen()).toMatchObject({ view: 'perspective', follows: true });
    expect(service.hasFine()).toBe(true);
    service.forgetFine();
    expect(service.hasFine()).toBe(false);

    service.setIsometric(true);
    expect(service.seen()).toMatchObject({ view: 'perspective', isometric: true, follows: false });
  });

  it('has a look of its own on the tables that recommend looking down, and goes on by the view of every table', async () => {
    service.recommend('flat', there);
    service.recommendLook(NORTH, there);
    await lookAt(there);

    service.chooseLook('bare', true);
    expect(service.seen()).toMatchObject({ view: 'flat', look: { northUp: true, bare: true }, follows: false });
    await lookAt(here);
    expect(service.seen()).toMatchObject({ view: 'perspective', follows: true });
    expect(service.whereFlat()).toBe('flat');
    service.follow();
    expect(service.whereFlat()).toBeNull();
  });

  it('goes by the look a table says on a view of its own, on one that recommends looking along it too', async () => {
    service.recommendLook(NORTH, here);
    service.choose('tabletop');
    expect(service.seen().look).toEqual(PLAIN_TOP_DOWN_LOOK);

    service.setFollowsLook(true);
    await waitFor(() => service.seen().look.northUp, { description: 'the look of the table to reach the seat' });
    expect(service.seen()).toMatchObject({ view: 'tabletop', lookFollows: true });
    expect(service.followsLook()).toBe(true);

    service.setOnlyWhereFlat(true);
    expect(service.seen()).toMatchObject({ view: 'perspective', follows: true });
    service.setOnlyWhereFlat(false);
    expect(service.whereFlat()).toBe('tabletop');
  });

  it('sets the look of the way it next looks down by while it looks along the table, without moving to it', () => {
    service.chooseLook('northUp', true);

    expect(service.seen()).toMatchObject({ view: 'perspective', follows: true });
    expect(service.look()).toEqual(NORTH);
    service.choose('flat');
    expect(service.seen().look).toEqual(NORTH);
  });

  it('measures the screen without choosing a way of looking', () => {
    service.setCellMm(30);

    expect(service.seen().follows).toBe(true);
    expect(TestBed.inject(TabletopService).cellMm()).toBe(30);
  });

  it('knows what it has a table recommend from what another seat does', async () => {
    service.recommend('flat', here);
    await waitFor(() => service.seen().view === 'flat', { description: 'the recommendation to reach the seat' });
    expect(service.recommendedHere()).toBe(true);

    here.mode2d = false;
    await waitFor(() => service.seen().view === 'perspective', { description: 'the change to reach the seat' });
    expect(service.recommendedHere()).toBe(false);
  });

  it('has a table recommend a view for whoever may change the table, and a look for the master alone', () => {
    PeerCursor.myCursor.role = PeerRole.Player;
    expect(service.recommend('flat', here)).toBe(true);
    expect(service.recommendLook(NORTH, here)).toBe(false);
    PeerCursor.myCursor.role = PeerRole.Guest;
    expect(service.recommend('perspective', here)).toBe(false);
    expect(here.mode2d).toBe(true);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(service.recommendLook(PLAIN_TOP_DOWN_LOOK, here)).toBe(true);
    expect(topDownAdviceOf(here)).toEqual(PLAIN_TOP_DOWN_LOOK);
    service.recommendLook(null, here);
    expect(topDownAdviceOf(here)).toBeNull();
    expect(service.recommend('flat', null)).toBe(false);
  });
});

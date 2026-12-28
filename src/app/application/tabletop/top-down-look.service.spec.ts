import { TestBed } from '@angular/core/testing';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { PLAIN_TOP_DOWN_LOOK, TopDownLook } from '@axe/domain/tabletop/top-down-look';
import type { Table3dCamera } from '@axe/infrastructure/table-3d/table-3d-port';
import { lookBy, setSeatLook } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

const ALL: TopDownLook = { northUp: true, bare: true, labelsBelow: true };

describe('TopDownLookService', () => {
  let service: TopDownLookService;
  let here: GameTable;
  let there: GameTable;

  function makeTable(): GameTable {
    const table = new GameTable();
    table.initialize();
    return table;
  }

  const lookAt = async (table: GameTable) => {
    emitSelectGameTable({ identifier: table.identifier });
    const tabletop = TestBed.inject(TabletopService);
    await waitFor(() => tabletop.tableInView() === table.identifier, {
      description: 'the table to come into view',
    });
  };

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(TopDownLookService);
    here = makeTable();
    there = makeTable();
    await lookAt(here);
  });

  afterEach(() => {
    ObjectStore.instance.remove(here);
    ObjectStore.instance.remove(there);
  });

  describe('when it is in effect', () => {
    beforeEach(() => setSeatLook(ALL));

    it('is plain while the table is looked at along its length, whatever the seat chose', () => {
      expect(service.lookingStraightDown()).toBe(false);
      expect(service.look()).toEqual(PLAIN_TOP_DOWN_LOOK);
      expect([service.northUp(), service.bare(), service.labelsBelow()]).toEqual([false, false, false]);
    });

    it('takes the look chosen once the seat looks straight down', () => {
      lookBy('flat');

      expect(service.lookingStraightDown()).toBe(true);
      expect(service.look()).toEqual(ALL);
      expect([service.northUp(), service.bare(), service.labelsBelow()]).toEqual([true, true, true]);
    });

    it('is plain while an eye stands among the pieces, or a camera follows one, and comes back after', () => {
      lookBy('flat');
      const eyes = TestBed.inject(TableEyeService);

      eyes.show({ camera: {} as Table3dCamera, standsAt: { x: 0, y: 0 }, without: 'knight', ceilings: [] });
      expect(service.look()).toEqual(PLAIN_TOP_DOWN_LOOK);
      eyes.clear();
      expect(service.look()).toEqual(ALL);

      eyes.showFollowed({ owner: 'knight', near: false });
      expect(service.lookingStraightDown()).toBe(false);
      expect(service.look()).toEqual(PLAIN_TOP_DOWN_LOOK);
      eyes.showFollowed(null);
      expect(service.look()).toEqual(ALL);
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import { ViewModePreferenceService } from '@axe/application/ui/view-mode-preference.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  adviseTopDownLook,
  PLAIN_TOP_DOWN_LOOK,
  TOP_DOWN_ADVICE_ATTRIBUTE,
  TopDownLook,
} from '@axe/domain/tabletop/top-down-look';
import type { Table3dCamera } from '@axe/infrastructure/table-3d/table-3d-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

const NORTH: TopDownLook = { northUp: true, bare: false, labelsBelow: false };
const ALL: TopDownLook = { northUp: true, bare: true, labelsBelow: true };

describe('TopDownLookService', () => {
  let service: TopDownLookService;
  let preference: TopDownLookPreferenceService;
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
    await waitFor(() => tabletop.currentTableVersion().identifier === table.identifier, {
      description: 'the table to come into view',
    });
  };

  const advise = async (table: GameTable, look: TopDownLook | null) => {
    adviseTopDownLook(table, look);
    await waitFor(() => JSON.stringify(service.advice()) === JSON.stringify(look), {
      description: 'the advice to reach the seat',
    });
  };

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(TopDownLookService);
    preference = TestBed.inject(TopDownLookPreferenceService);
    here = makeTable();
    there = makeTable();
    await lookAt(here);
  });

  afterEach(() => {
    ObjectStore.instance.remove(here);
    ObjectStore.instance.remove(there);
  });

  describe('when it is in effect', () => {
    beforeEach(() => preference.setOwn(ALL));

    it('is plain while the table is looked at along its length, whatever the seat chose', () => {
      expect(service.lookingStraightDown()).toBe(false);
      expect(service.look()).toEqual(PLAIN_TOP_DOWN_LOOK);
      expect([service.northUp(), service.bare(), service.labelsBelow()]).toEqual([false, false, false]);
    });

    it('takes the look chosen once the seat looks straight down', () => {
      TestBed.inject(ViewModePreferenceService).choose('flat');

      expect(service.lookingStraightDown()).toBe(true);
      expect(service.look()).toEqual(ALL);
      expect([service.northUp(), service.bare(), service.labelsBelow()]).toEqual([true, true, true]);
    });

    it('is plain while an eye stands among the pieces, or a camera follows one, and comes back after', () => {
      TestBed.inject(ViewModePreferenceService).choose('flat');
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

  describe("a table's advice", () => {
    beforeEach(() => {
      TestBed.inject(ViewModePreferenceService).choose('flat');
      preference.setOwn(NORTH);
    });

    it('is not followed by a seat that asks until it says so, and then on that table alone', async () => {
      await advise(here, ALL);
      await advise(there, ALL);
      expect(service.asksAboutAdvice()).toBe(true);
      expect(service.look()).toEqual(NORTH);

      service.followAdviceHere();
      expect(service.followsAdvice()).toBe(true);
      expect(service.asksAboutAdvice()).toBe(false);
      expect(service.look()).toEqual(ALL);

      await lookAt(there);
      expect(service.look()).toEqual(NORTH);
      await lookAt(here);
      expect(service.look()).toEqual(ALL);
    });

    it('is followed on, as the table advises otherwise, and let go of in silence once taken back', async () => {
      await advise(here, ALL);
      service.followAdviceHere();

      const below = { northUp: false, bare: false, labelsBelow: true };
      await advise(here, below);
      expect(service.look()).toEqual(below);

      await advise(here, null);
      expect(service.look()).toEqual(NORTH);
      expect(preference.own()).toEqual(NORTH);
    });

    it('is not asked about again once declined, until the table advises otherwise', async () => {
      await advise(here, ALL);
      service.declineAdviceHere();
      expect(service.asksAboutAdvice()).toBe(false);

      await advise(here, { northUp: false, bare: true, labelsBelow: false });
      expect(service.asksAboutAdvice()).toBe(true);
    });

    it('is followed unasked by a seat that always follows, and never by one that never does', async () => {
      await advise(here, ALL);

      preference.setTreatment('always');
      expect(service.look()).toEqual(ALL);
      expect(service.asksAboutAdvice()).toBe(false);

      preference.setTreatment('never');
      expect(service.look()).toEqual(NORTH);
      expect(service.asksAboutAdvice()).toBe(false);
    });

    it('stops being followed on the table where the seat changes a choice, and the seat keeps what it saw with the change as its own', async () => {
      await advise(here, ALL);
      service.followAdviceHere();

      service.choose('bare', false);

      expect(service.followsAdvice()).toBe(false);
      expect(preference.own()).toEqual({ northUp: true, bare: false, labelsBelow: true });
      expect(service.look()).toEqual({ northUp: true, bare: false, labelsBelow: true });
    });

    it("changes the seat's own look alone while it follows none", () => {
      service.choose('labelsBelow', true);

      expect(preference.own()).toEqual({ northUp: true, bare: false, labelsBelow: true });
    });
  });

  describe('advising', () => {
    it('is the master’s alone', () => {
      expect(service.advise(ALL)).toBe(false);
      expect(here.getAttribute(TOP_DOWN_ADVICE_ATTRIBUTE)).toBe('');
    });

    it('writes the advice on the table in view, which a master who asks each time is not asked about', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ViewModePreferenceService).choose('flat');

      expect(service.advise(ALL)).toBe(true);
      await waitFor(() => service.advice() !== null, { description: 'the advice to reach the seat' });

      expect(here.getAttribute(TOP_DOWN_ADVICE_ATTRIBUTE)).toBe('north bare below');
      expect(service.asksAboutAdvice()).toBe(false);
      expect(service.look()).toEqual(ALL);

      service.advise(null);
      expect(TOP_DOWN_ADVICE_ATTRIBUTE in here.toAttributes()).toBe(false);
    });

    it('writes on the table it is given, out of view, which the master is not asked about once it comes into view', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ViewModePreferenceService).choose('flat');

      expect(service.advise(ALL, there)).toBe(true);
      expect(there.getAttribute(TOP_DOWN_ADVICE_ATTRIBUTE)).toBe('north bare below');
      expect(here.getAttribute(TOP_DOWN_ADVICE_ATTRIBUTE)).toBe('');

      await lookAt(there);
      await waitFor(() => service.advice() !== null, { description: 'the advice to reach the seat' });
      expect(service.asksAboutAdvice()).toBe(false);
      expect(service.adviceWrittenHere()).toBe(true);
    });

    it('knows advice as written here only while the table advises what this seat wrote', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      service.advise(NORTH);
      await waitFor(() => service.advice() !== null, { description: 'the advice to reach the seat' });
      expect(service.adviceWrittenHere()).toBe(true);

      await advise(here, ALL);
      expect(service.adviceWrittenHere()).toBe(false);
    });
  });
});

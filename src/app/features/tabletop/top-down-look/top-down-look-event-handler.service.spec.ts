import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import { ViewModePreferenceService } from '@axe/application/ui/view-mode-preference.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { adviseTopDownLook, TopDownLook } from '@axe/domain/tabletop/top-down-look';
import {
  TOP_DOWN_NOTICE_MS,
  TOP_DOWN_SETTLE_MS,
  TopDownLookEventHandlerService,
} from '@axe/features/tabletop/top-down-look/top-down-look-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const NORTH: TopDownLook = { northUp: true, bare: false, labelsBelow: false };
const ALL: TopDownLook = { northUp: true, bare: true, labelsBelow: true };

describe('TopDownLookEventHandlerService', () => {
  const recordingOpen = signal(false);
  let service: TopDownLookService;
  let preference: TopDownLookPreferenceService;
  let snackbar: SnackbarService;
  let here: GameTable;
  let there: GameTable;

  function makeTable(): GameTable {
    const table = new GameTable();
    table.initialize();
    return table;
  }

  /** Lets what was changed reach the seat, and the time a run of changes is gathered over go by. */
  async function settle(ms = TOP_DOWN_SETTLE_MS): Promise<void> {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  async function lookAt(table: GameTable): Promise<void> {
    emitSelectGameTable({ identifier: table.identifier });
    await settle();
  }

  async function advise(table: GameTable, look: TopDownLook | null): Promise<void> {
    adviseTopDownLook(table, look);
    await settle();
  }

  const notice = () => snackbar.current()?.message ?? null;

  /** Starts the handler on a seat looking at the first table, with the start loaded unless told otherwise. */
  async function start({ loaded = true } = {}): Promise<void> {
    if (loaded) TestBed.inject(StartupLoadingService).finish();
    TestBed.inject(TopDownLookEventHandlerService);
    await lookAt(here);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    recordingOpen.set(false);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ReplayPlaybackService, useValue: { isOpen: recordingOpen } }],
    });
    service = TestBed.inject(TopDownLookService);
    preference = TestBed.inject(TopDownLookPreferenceService);
    snackbar = TestBed.inject(SnackbarService);
    TestBed.inject(ViewModePreferenceService).choose('flat');
    here = makeTable();
    there = makeTable();
  });

  afterEach(() => {
    snackbar.dismiss();
    ObjectStore.instance.remove(here);
    ObjectStore.instance.remove(there);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('a seat that asks each time', () => {
    it('is asked whether to follow advice that would show it the table otherwise, and follows it on that table', async () => {
      await start();
      await advise(here, ALL);

      expect(notice()).toContain('北を上に固定、台座と影を隠す、名前とバーを下に');
      expect(snackbar.current()?.action?.label).toBe('このテーブルで従う');

      snackbar.runAction();
      expect(service.followsAdvice()).toBe(true);
      expect(service.look()).toEqual(ALL);
    });

    it('is asked as it comes onto a table that advises a look, and as it lays its view flat', async () => {
      adviseTopDownLook(there, ALL);
      TestBed.inject(ViewModePreferenceService).choose('perspective');
      await start();
      await lookAt(there);
      expect(notice()).toBeNull();

      TestBed.inject(ViewModePreferenceService).choose('flat');
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('is asked once about the same advice on the same table, and again once the table advises otherwise', async () => {
      await start();
      await advise(here, ALL);
      snackbar.dismiss();

      await lookAt(there);
      await lookAt(here);
      expect(notice()).toBeNull();

      await advise(here, NORTH);
      expect(notice()).toContain('北を上に固定');
    });

    it('is not asked where following would show it nothing new', async () => {
      preference.setOwn(ALL);
      await start();
      await advise(here, ALL);

      expect(notice()).toBeNull();
    });

    it('is asked once about a run of changes, as it ends', async () => {
      await start();
      const show = vi.spyOn(snackbar, 'show');

      adviseTopDownLook(here, NORTH);
      await settle(TOP_DOWN_SETTLE_MS / 2);
      adviseTopDownLook(here, ALL);
      await settle(TOP_DOWN_SETTLE_MS / 2);
      await settle();

      expect(show).toHaveBeenCalledOnce();
      expect(notice()).toContain('台座と影を隠す');
    });
  });

  describe('a seat that follows the advice', () => {
    it('is told when the master changes it, and may stop following it on that table', async () => {
      await start();
      await advise(here, ALL);
      snackbar.runAction();
      await settle();

      await advise(here, NORTH);
      expect(notice()).toContain('変わりました');
      expect(snackbar.current()?.action?.label).toBe('従うのをやめる');

      snackbar.runAction();
      expect(service.followsAdvice()).toBe(false);
    });

    it('is told nothing of a change to advice it would see the table by with its own look', async () => {
      preference.setOwn(NORTH);
      await start();
      await advise(here, ALL);
      snackbar.runAction();
      await settle();

      await advise(here, NORTH);

      expect(notice()).toBeNull();
      expect(service.look()).toEqual(NORTH);
    });

    it('is told nothing as the advice is taken back, and goes back to its own look', async () => {
      await start();
      await advise(here, ALL);
      snackbar.runAction();
      await settle();

      await advise(here, null);

      expect(notice()).toBeNull();
      expect(service.followsAdvice()).toBe(false);
    });

    it('when it always follows, is told of a change to the advice of the table in view, and of nothing as it comes onto a table', async () => {
      preference.setTreatment('always');
      adviseTopDownLook(here, ALL);
      adviseTopDownLook(there, ALL);
      await start();
      expect(notice()).toBeNull();

      await lookAt(there);
      expect(notice()).toBeNull();

      await advise(there, NORTH);
      expect(notice()).toContain('変わりました');
    });
  });

  it('tells a seat that never follows nothing', async () => {
    preference.setTreatment('never');
    await start();
    await advise(here, ALL);

    expect(notice()).toBeNull();
  });

  it('tells the master nothing of advice it wrote itself, first or as it changes it', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    await start();

    service.advise(ALL);
    await settle();
    expect(notice()).toBeNull();

    service.advise(NORTH);
    await settle();
    expect(notice()).toBeNull();
  });

  it('asks the master nothing about advice it wrote while it never followed advice, once it asks each time', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    preference.setTreatment('never');
    await start();
    service.advise(ALL);
    await settle();

    preference.setTreatment('ask');
    TestBed.inject(ViewModePreferenceService).choose('perspective');
    await settle();
    TestBed.inject(ViewModePreferenceService).choose('flat');
    await settle();

    expect(notice()).toBeNull();
  });

  describe('holding back', () => {
    it('tells nothing until the start has loaded, and what is due once it has', async () => {
      adviseTopDownLook(here, ALL);
      await start({ loaded: false });
      expect(notice()).toBeNull();

      TestBed.inject(StartupLoadingService).finish();
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('tells nothing while the room is still arriving', async () => {
      const arriving = vi.spyOn(ObjectSynchronizer.instance, 'pendingCount', 'get').mockReturnValue(12);
      await start();
      await advise(here, ALL);
      expect(notice()).toBeNull();

      arriving.mockRestore();
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('tells nothing while a recording is open, and judges again once it is closed', async () => {
      recordingOpen.set(true);
      await start();
      await advise(here, ALL);
      expect(notice()).toBeNull();

      recordingOpen.set(false);
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('tells nothing while the view looks out of a piece or after one, and judges again once it is back', async () => {
      const eyes = TestBed.inject(TableEyeService);
      await start();
      eyes.showFollowed({ owner: 'knight', near: false });
      await advise(here, ALL);
      expect(notice()).toBeNull();

      eyes.showFollowed(null);
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('tells nothing on a screen laid over a stream', async () => {
      const bodyClass = document.body.className;
      TestBed.inject(OverlayModeService).activate();
      try {
        await start();
        await advise(here, ALL);

        expect(notice()).toBeNull();
      } finally {
        document.body.className = bodyClass;
      }
    });

    it('waits for another notice to go before asking', async () => {
      await start();
      snackbar.show('another', { ms: 3_000 });
      await advise(here, ALL);
      expect(notice()).toBe('another');

      await settle(3_000);
      await settle();
      expect(notice()).toContain('台座と影を隠す');
    });

    it('asks again where a newer notice took the place of its own before its time', async () => {
      await start();
      await advise(here, ALL);
      snackbar.show('another', { ms: 3_000 });
      await settle();

      await settle(3_000);
      await settle();
      expect(notice()).toContain('台座と影を隠す');
    });

    it('does not ask again once its own notice has run its time', async () => {
      await start();
      await advise(here, ALL);

      await settle(TOP_DOWN_NOTICE_MS);
      await settle();
      expect(notice()).toBeNull();
    });
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { ISOMETRIC_RECOMMENDATION } from '@axe/domain/tabletop/seat-view';
import { adviseTopDownLook, TopDownLook } from '@axe/domain/tabletop/top-down-look';
import {
  SEAT_VIEW_NOTICE_MS,
  SEAT_VIEW_SETTLE_MS,
  SeatViewEventHandlerService,
} from '@axe/features/tabletop/seat-view/seat-view-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const NORTH: TopDownLook = { northUp: true, bare: false, labelsBelow: false };

describe('SeatViewEventHandlerService', () => {
  const recordingOpen = signal(false);
  let seatView: SeatViewService;
  let snackbar: SnackbarService;
  let here: GameTable;
  let there: GameTable;

  /** Lets what was changed reach the seat, and the time a run of changes is gathered over go by. */
  async function settle(ms = SEAT_VIEW_SETTLE_MS): Promise<void> {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  async function lookAt(table: GameTable): Promise<void> {
    emitSelectGameTable({ identifier: table.identifier });
    await settle();
  }

  /** Has a table recommend a view as another seat's writing of it reaches this one. */
  async function recommend(table: GameTable, flat: boolean, look: TopDownLook | null = null): Promise<void> {
    table.mode2d = flat;
    adviseTopDownLook(table, look);
    await settle();
  }

  const notice = () => snackbar.current()?.message ?? null;

  /** Starts the handler on a seat looking at the first table, with the start loaded unless told otherwise. */
  async function start({ loaded = true } = {}): Promise<void> {
    if (loaded) TestBed.inject(StartupLoadingService).finish();
    TestBed.inject(SeatViewEventHandlerService);
    await lookAt(here);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    recordingOpen.set(false);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ReplayStateService, useValue: { isOpen: recordingOpen } }],
    });
    seatView = TestBed.inject(SeatViewService);
    snackbar = TestBed.inject(SnackbarService);
    here = new GameTable();
    there = new GameTable();
    for (const table of [here, there]) table.initialize();
  });

  afterEach(() => {
    snackbar.dismiss();
    for (const table of [here, there]) ObjectStore.instance.remove(table);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('tells a seat that goes by the table why its screen changed, and takes it back to the way it saw before', async () => {
    await start();
    expect(notice()).toBeNull();

    await recommend(here, true);
    expect(seatView.seen()).toMatchObject({ view: 'flat', follows: true });
    expect(notice()).toContain('おすすめの見かたが「2D」になった');
    expect(snackbar.current()?.action?.label).toBe('3Dに戻す');

    snackbar.runAction();
    expect(seatView.seen()).toMatchObject({ view: 'perspective', follows: false });
  });

  it('tells it as another table comes into view that recommends another way', async () => {
    there.mode2d = true;
    await start();
    await lookAt(there);

    expect(notice()).toContain('「2D」');
  });

  it('tells it of something going on that is best seen another way', async () => {
    await start();
    TestBed.inject(SeatViewPreferenceService).suggest(ISOMETRIC_RECOMMENDATION);
    await settle();

    expect(notice()).toContain('「3D（アイソメ）」');
  });

  it('tells it of a change to the look alone by what the look is, and gives back the look before', async () => {
    await recommend(here, true);
    await start();

    await recommend(here, true, NORTH);
    expect(notice()).toContain('「北を上に固定」');
    expect(snackbar.current()?.action?.label).toBe('前の見せ方に戻す');

    snackbar.runAction();
    expect(seatView.seen()).toMatchObject({ view: 'flat', look: { northUp: false }, follows: false });
    await recommend(here, false);
    expect(seatView.seen()).toMatchObject({ view: 'perspective', follows: true });
  });

  it('tells a seat with a view of its own that goes by the look of the table of a change to that look', async () => {
    seatView.choose('tabletop');
    seatView.setFollowsLook(true);
    adviseTopDownLook(here, NORTH);
    await start();

    await recommend(here, false, { ...NORTH, bare: true });
    expect(notice()).toContain('「北を上に固定、台座と影を隠す」');

    snackbar.runAction();
    expect(seatView.seen()).toMatchObject({ view: 'tabletop', look: NORTH, lookFollows: false });
  });

  it('tells a seat with a look or a display of its own from above as well, by what the table suggests', async () => {
    for (const view of ['flat', 'tabletop'] as const) {
      seatView.choose(view);
      seatView.setOnlyWhereFlat(true);
      here.mode2d = false;
      there.mode2d = true;
      if (view === 'flat') await start();
      else await lookAt(here);
      snackbar.dismiss();

      await lookAt(there);
      expect(seatView.seen().view).toBe(view);
      expect(notice(), view).toContain('「2D」');
      expect(snackbar.current()?.action?.label).toBe('3Dに戻す');
      snackbar.dismiss();
      await lookAt(here);
      expect(notice(), view).toContain('「3D」');
      seatView.choose(view);
      snackbar.dismiss();
      await settle();
    }
  });

  it('tells a seat left to its own look by a table that says none nothing', async () => {
    seatView.choose('flat');
    seatView.setFollowsLook(true);
    adviseTopDownLook(here, NORTH);
    await start();
    await recommend(here, false, null);

    expect(seatView.seen()).toMatchObject({ look: { northUp: false }, lookFollows: false });
    expect(notice()).toBeNull();
  });

  it('does nothing from a notice the seat has since answered by choosing for itself', async () => {
    await start();
    await recommend(here, true);
    const action = snackbar.current()!.action!;
    seatView.choose('tabletop');

    action.run();
    expect(seatView.seen().view).toBe('tabletop');
  });

  it('gives back the view before from a notice even where something finer was set since', async () => {
    await start();
    await recommend(here, true);
    seatView.setDisplay({ panelRotationEnabled: true });

    snackbar.runAction();
    expect(seatView.seen()).toMatchObject({ view: 'perspective', follows: false });
  });

  it('tells a seat that chose its own way nothing, and none of a change it made by its own choice', async () => {
    await start();
    seatView.choose('perspective');
    await settle();
    await recommend(here, true);
    expect(notice()).toBeNull();

    seatView.follow();
    await settle();
    expect(seatView.seen().view).toBe('flat');
    expect(notice()).toBeNull();
  });

  it('tells the seat that wrote the recommendation nothing of it', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    await start();
    seatView.recommend('flat', here);
    await settle();
    seatView.recommendLook(NORTH, here);
    await settle();

    expect(seatView.seen()).toMatchObject({ view: 'flat', look: NORTH });
    expect(notice()).toBeNull();
  });

  it('tells once of a run of changes, as it ends, and nothing where it ends as it began', async () => {
    await start();
    const show = vi.spyOn(snackbar, 'show');
    here.mode2d = true;
    await settle(SEAT_VIEW_SETTLE_MS / 2);
    await recommend(here, true, NORTH);
    expect(show).toHaveBeenCalledOnce();
    snackbar.dismiss();

    here.mode2d = false;
    await settle(SEAT_VIEW_SETTLE_MS / 2);
    await recommend(here, true, NORTH);
    expect(show).toHaveBeenCalledOnce();
  });

  describe('holding back', () => {
    it('takes the table as the start leaves it for how it is seen, and tells nothing of it', async () => {
      here.mode2d = true;
      await start({ loaded: false });
      TestBed.inject(StartupLoadingService).finish();
      await settle();

      expect(notice()).toBeNull();
      await recommend(here, false);
      expect(notice()).toContain('「3D」');
    });

    it('tells nothing while the room is still arriving, and what is due once it has', async () => {
      await start();
      const arriving = vi.spyOn(ObjectSynchronizer.instance, 'pendingCount', 'get').mockReturnValue(12);
      await recommend(here, true);
      expect(notice()).toBeNull();

      arriving.mockRestore();
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('tells nothing while a recording is open, and what is due once it is closed', async () => {
      await start();
      recordingOpen.set(true);
      await recommend(here, true);
      expect(notice()).toBeNull();

      recordingOpen.set(false);
      await settle();
      expect(notice()).not.toBeNull();
    });

    it('tells nothing while the view looks out of a piece or after one, and what is due once it is back', async () => {
      const eyes = TestBed.inject(TableEyeService);
      await start();
      eyes.showFollowed({ owner: 'knight', near: false });
      await recommend(here, true);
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
        await recommend(here, true);

        expect(notice()).toBeNull();
      } finally {
        document.body.className = bodyClass;
      }
    });

    it('waits for another notice to go before telling', async () => {
      await start();
      snackbar.show('another', { ms: 3_000 });
      await recommend(here, true);
      expect(notice()).toBe('another');

      await settle(3_000);
      await settle();
      expect(notice()).toContain('「2D」');
    });

    it('tells again where a newer notice took the place of its own before its time, and not once it has run it', async () => {
      await start();
      await recommend(here, true);
      snackbar.show('another', { ms: 3_000 });
      await settle();

      await settle(3_000);
      await settle();
      expect(notice()).toContain('「2D」');

      await settle(SEAT_VIEW_NOTICE_MS);
      await settle();
      expect(notice()).toBeNull();
    });
  });
});

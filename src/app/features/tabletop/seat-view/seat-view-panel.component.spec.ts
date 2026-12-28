import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TABLETOP_MODE_SETTINGS, TabletopDisplayKey } from '@axe/domain/tabletop/tabletop-display';
import { adviseTopDownLook } from '@axe/domain/tabletop/top-down-look';
import { SeatViewPanelComponent } from '@axe/features/tabletop/seat-view/seat-view-panel.component';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

/** What the window calls each of the settings a screen laid on a table has. */
const CONTROLS: Record<TabletopDisplayKey, string> = {
  orthographicProjection: 'orthographicProjection',
  cellMm: 'cellMm',
  tabletopMenuStyle: 'tabletopMenuStyle',
  radialMenuRotationSpeed: 'radialMenuRotationSpeed',
  hoverDetailPlacement: 'hoverDetailPlacement',
  multiAngleEnabled: 'multiAngleEnabled',
  multiAngleResourceBuffEnabled: 'multiAngleResourceBuffEnabled',
  multiAngleMotionMode: 'multiAngleMotionMode',
  multiAngleRevolutionSeconds: 'multiAngleRevolutionSeconds',
  multiAnglePauseSeconds: 'multiAnglePauseSeconds',
  multiAnglePieceRevolutionSeconds: 'multiAnglePieceRevolutionSeconds',
  multiAngleFontScale: 'multiAngleFontScale',
  multiAngleTickerEnabled: 'tickerEnabled',
  multiAngleTickerPixelsPerSecond: 'tickerPixelsPerSecond',
  cutInMultiDirectionMode: 'cutInMultiDirectionMode',
  panelRotationEnabled: 'panelRotationEnabled',
};

describe('SeatViewPanelComponent', () => {
  let fixture: ComponentFixture<SeatViewPanelComponent>;
  let table: GameTable;
  let seatView: SeatViewService;

  const panel = () => fixture.nativeElement as HTMLElement;
  const control = <T extends HTMLElement>(id: string) => panel().querySelector<T>(`[data-testid="${id}"]`);
  const press = (id: string) => {
    control(id)!.click();
    fixture.detectChanges();
  };
  const checked = () =>
    [...panel().querySelectorAll('[role="radio"]')]
      .filter((card) => card.getAttribute('aria-checked') === 'true')
      .map((card) => card.getAttribute('data-testid'));

  /** Seats a reader before the window, with a table in view. */
  async function open(role: PeerRole): Promise<void> {
    PeerCursor.myCursor.role = role;
    fixture = TestBed.createComponent(SeatViewPanelComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SeatViewPanelComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    });
    PeerCursor.createMyCursor();
    table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    seatView = TestBed.inject(SeatViewService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    Config.forget();
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(SeatViewPanelComponent);
  });

  it('marks the way in view and the one recommended, and says it is the recommendation that is gone by', async () => {
    await open(PeerRole.Player);

    expect(checked()).toEqual(['seat-view-perspective']);
    expect(control('seat-view-perspective')!.textContent).toContain('おすすめ');
    expect(control('seat-view-flat')!.textContent).not.toContain('おすすめ');
    expect(control('seat-view-state')!.textContent).toContain('おすすめ（3D）で見ています');
    expect(control('seat-view-follow')).toBeNull();
  });

  it('looks another way in one press, says so, and goes back to the recommendation in one more', async () => {
    await open(PeerRole.Player);

    press('seat-view-tabletop');
    expect(seatView.seen()).toMatchObject({ view: 'tabletop', follows: false });
    expect(checked()).toEqual(['seat-view-tabletop']);
    expect(control('seat-view-state')!.textContent).toContain('自分で選んだ見かた（卓上ディスプレイ）');
    expect(TestBed.inject(TabletopService).display()).toMatchObject(TABLETOP_MODE_SETTINGS);

    press('seat-view-follow');
    expect(seatView.seen()).toMatchObject({ view: 'perspective', follows: true });
  });

  it('shows no reader but the master what the table recommends, and nothing it may not press', async () => {
    for (const role of [PeerRole.Player, PeerRole.Guest]) {
      await open(role);
      for (const view of ['seat-view-perspective', 'seat-view-flat', 'seat-view-tabletop']) {
        press(view);
        expect(control('seat-view-recommendation')).toBeNull();
        const held = [...panel().querySelectorAll<HTMLInputElement>('input, select, button')].filter(
          (each) => each.disabled
        );
        expect(held).toEqual([]);
      }
      fixture.destroy();
    }

    await open(PeerRole.GameMaster);
    expect(control('seat-view-recommendation')).not.toBeNull();
  });

  it('has the master recommend a view and how it is shown from above, which the table in view takes', async () => {
    await open(PeerRole.GameMaster);
    control<HTMLInputElement>('recommended-view-flat')!.click();
    await waitFor(() => seatView.seen().view === 'flat', { description: 'the recommendation to reach the seat' });
    fixture.detectChanges();

    press('recommends-look');
    await waitFor(() => control('recommended-look-bare') !== null || (fixture.detectChanges(), false), {
      description: 'the choices of the look to be offered',
    });
    control<HTMLInputElement>('recommended-look-bare')!.click();
    await waitFor(() => seatView.seen().look.bare, { description: 'the look to reach the seat' });

    expect(seatView.seen().follows).toBe(true);
  });

  it('offers each way what belongs to it: no perspective along the table, the look and the lock from above', async () => {
    await open(PeerRole.Player);
    expect(control('isometric')).not.toBeNull();
    expect(control('top-down-northUp')).toBeNull();

    press('seat-view-flat');
    expect(control('isometric')).toBeNull();
    expect(control('orthographic-projection')).not.toBeNull();
    expect(control('view-locked')).not.toBeNull();
    expect(control('seat-view-around')).toBeNull();
    press('top-down-northUp');
    expect(seatView.seen().look).toEqual({ northUp: true, bare: false, labelsBelow: false });
  });

  it('keeps every way of going by the table in reach from a view of its own: its look alone, or its view alone', async () => {
    adviseTopDownLook(table, { northUp: true, bare: false, labelsBelow: false });
    await waitFor(() => seatView.recommendation().advised !== null, { description: 'the look to reach the seat' });
    await open(PeerRole.Player);
    expect(control('follows-look')).toBeNull();

    press('seat-view-flat');
    expect(control('advised-look')!.textContent).toContain('「北を上に固定」');
    press('follows-look');
    expect(seatView.seen()).toMatchObject({ view: 'flat', look: { northUp: true }, lookFollows: true });
    press('top-down-bare');
    expect(control<HTMLInputElement>('follows-look')!.checked).toBe(false);
    expect(seatView.seen().look).toEqual({ northUp: true, bare: true, labelsBelow: false });

    press('only-where-flat');
    expect(seatView.seen()).toMatchObject({ view: 'perspective', follows: true });
    expect(control('seat-view-state')!.textContent).toContain('2Dをすすめるテーブルでは、自分で選んだ見かた（2D）');
    press('seat-view-follow');
    expect(seatView.whereFlat()).toBeNull();
  });

  it('gives a screen laid on a table a control for every setting it has', async () => {
    await open(PeerRole.Player);
    press('seat-view-tabletop');
    seatView.setDisplay({ multiAngleMotionMode: 'quarter-turn' });
    fixture.detectChanges();
    await fixture.whenStable();

    for (const name of Object.values(CONTROLS)) {
      expect(panel().querySelector(`[name="${name}"]`), name).not.toBeNull();
    }
    expect(control('real-size-enabled')).not.toBeNull();
    expect(control('calibrate')).not.toBeNull();
  });

  it('puts what was set for the way in view back, and offers that only where something was', async () => {
    await open(PeerRole.Player);
    press('seat-view-tabletop');
    expect(control('seat-view-forget-fine')).toBeNull();
    await fixture.whenStable();

    press('ticker-enabled');
    expect(TestBed.inject(TabletopService).display().multiAngleTickerEnabled).toBe(false);
    press('seat-view-forget-fine');

    expect(TestBed.inject(TabletopService).display()).toMatchObject(TABLETOP_MODE_SETTINGS);
    expect(seatView.seen().view).toBe('tabletop');
  });

  it('asks for the screen to be measured before a square is drawn at its real size', async () => {
    const ask = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(undefined as never);
    await open(PeerRole.Player);
    press('seat-view-tabletop');

    press('real-size-enabled');

    expect(ask).toHaveBeenCalledOnce();
    expect(TestBed.inject(DisplayCalibrationService).realSizeEnabled()).toBe(false);
  });

  it('says that what is chosen shows once back at the table while a piece is seen through', async () => {
    await open(PeerRole.Player);
    expect(control('seat-view-through-piece')).toBeNull();

    TestBed.inject(TableEyeService).showFollowed({ owner: 'knight', near: false });
    fixture.detectChanges();
    expect(control('seat-view-through-piece')).not.toBeNull();
    TestBed.inject(TableEyeService).showFollowed(null);
  });
});

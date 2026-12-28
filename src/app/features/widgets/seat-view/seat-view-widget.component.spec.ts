import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { SeatViewWidgetComponent } from '@axe/features/widgets/seat-view/seat-view-widget.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('SeatViewWidgetComponent', () => {
  let fixture: ComponentFixture<SeatViewWidgetComponent>;
  let seatView: SeatViewService;
  let table: GameTable;

  const control = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      ['-open', '-close', ''].includes(id)
        ? `[data-testid="seat-view-widget${id}"]`
        : `[data-testid="seat-view-switch${id}"]`
    );
  const press = (id: string) => {
    control(id)!.click();
    fixture.detectChanges();
  };
  const lit = () =>
    ['-follow', '-perspective', '-flat', '-tabletop'].filter(
      (id) => control(id)!.getAttribute('aria-pressed') === 'true'
    );

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [SeatViewWidgetComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Guest;
    table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    seatView = TestBed.inject(SeatViewService);
    fixture = TestBed.createComponent(SeatViewWidgetComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('looks each way in one press, lights the way in view, and goes by the recommendation again in one', () => {
    expect(lit()).toEqual(['-follow', '-perspective']);

    for (const view of ['tabletop', 'flat', 'perspective'] as const) {
      press(`-${view}`);
      expect(seatView.seen()).toMatchObject({ view, follows: false });
      expect(lit()).toEqual([`-${view}`]);
    }

    press('-follow');
    expect(seatView.seen()).toMatchObject({ view: 'perspective', follows: true });
    expect(lit()).toEqual(['-follow', '-perspective']);
  });

  it('says what is recommended, and turns to it with the table while it is gone by', async () => {
    expect(control('-follow')!.textContent).toContain('おすすめ（3D）');

    table.mode2d = true;
    await waitFor(() => seatView.seen().view === 'flat', { description: 'the recommendation to reach the seat' });
    fixture.detectChanges();

    expect(control('-follow')!.textContent).toContain('おすすめ（2D）');
    expect(lit()).toEqual(['-follow', '-flat']);
  });

  it('brings a look of its own from above back with the recommendation, there and back or pressed twice', () => {
    seatView.chooseLook('northUp', true);
    press('-tabletop');
    press('-follow');
    press('-follow');

    expect(seatView.whereFlat()).toBe('flat');
    expect(seatView.look().northUp).toBe(true);
    expect(lit()).toEqual(['-follow', '-perspective']);
  });

  it('goes on saying the view of every table is gone by where only the look from above is its own', () => {
    seatView.choose('flat');
    seatView.chooseLook('northUp', true);
    seatView.setOnlyWhereFlat(true);
    fixture.detectChanges();

    expect(lit()).toEqual(['-follow', '-perspective']);
  });

  it('wears the mark of the isometric view on the way along the table while the seat has it so', () => {
    seatView.setIsometric(true);
    press('-flat');
    expect(control('-perspective')!.textContent).toContain('layers');

    press('-perspective');
    expect(seatView.seen()).toMatchObject({ view: 'perspective', isometric: true });
  });

  it('opens the window for what is finer, and puts itself away to be brought back from the widgets', () => {
    const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => {});
    press('-open');
    expect(show).toHaveBeenCalledWith('tabletopDisplay');

    press('-close');
    expect(control('')).toBeNull();
    TestBed.inject(WidgetVisibilityService).toggleSeatView();
    fixture.detectChanges();
    expect(control('')).not.toBeNull();
  });
});

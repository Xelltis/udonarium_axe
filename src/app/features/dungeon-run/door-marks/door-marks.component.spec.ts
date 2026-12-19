import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AtHandService, SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { DoorMarksComponent } from '@axe/features/dungeon-run/door-marks/door-marks.component';
import { ThingPressService } from '@axe/features/dungeon-run/thing-press.service';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('DoorMarksComponent', () => {
  let fixture: ComponentFixture<DoorMarksComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  const show = vi.fn<SnackbarService['show']>();

  beforeEach(() => {
    vi.useFakeTimers();
    show.mockReset();
    TestBed.configureTestingModule({
      imports: [DoorMarksComponent],
      providers: [
        ...ADVENTURE_PROVIDERS,
        AtHandService,
        ThingPressService,
        { provide: SnackbarService, useValue: { show } },
      ],
    });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(TableCameraService), 'sceneMatrix').mockReturnValue(new Matrix3D().identity());
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(PointerDeviceService).isDragging = false;
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function shown(...rows: string[]): Promise<void> {
    floor = littleFloor(rows);
    TestBed.inject(ThingPressService);
    fixture = TestBed.createComponent(DoorMarksComponent);
    await settled();
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    fixture.detectChanges();
  }

  const marks = () => [...fixture.nativeElement.querySelectorAll('[data-testid="door-mark"]')] as HTMLElement[];
  const outline = () =>
    fixture.nativeElement.querySelector('[data-testid="door-outline"] polygon')?.getAttribute('points') ?? null;

  it('marks each shut door somebody stands by over the middle of where it is drawn, and opens it at a press', async () => {
    await shown('a+..+');
    const [near, far] = floor.doors;
    expect(marks().map((mark) => [mark.dataset['door'], mark.style.left, mark.getAttribute('aria-label')])).toEqual([
      [near.identifier, '55px', '扉を開ける'],
    ]);
    expect(marks()[0].textContent!.trim()).toBe('開ける');
    marks()[0].click();
    await settled();
    expect([near.isDoorOpen, far.isDoorOpen, marks(), show.mock.calls]).toEqual([true, false, [], []]);
  });

  it('says a door is locked at a press on its mark, and leaves it shut', async () => {
    await shown('a+');
    floor.doors[0].isDoorLocked = true;
    marks()[0].click();
    expect([floor.doors[0].isDoorOpen, show.mock.calls]).toEqual([false, [['鍵がかかっていて開かない']]]);
  });

  it('leaves out the marks of doors off the part of the screen the table is drawn in, and all while something is carried', async () => {
    const range = { left: 80, top: 0, right: 1000, bottom: 1000, width: 920, height: 1000 };
    vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue(range);
    await shown('+a+');
    const [, right] = floor.doors;
    expect(marks().map((mark) => mark.dataset['door'])).toEqual([right.identifier]);
    TestBed.inject(PointerDeviceService).isDragging = true;
    await settled();
    expect(marks()).toHaveLength(0);
  });

  it('marks no door the hand of this seat does not reach, as one it is not shown', async () => {
    const pieces = TestBed.inject(TablePiecesService);
    const shownBlock = pieces.isBlockShown.bind(pieces);
    vi.spyOn(pieces, 'isBlockShown').mockImplementation((block) => block !== floor.doors[0] && shownBlock(block));
    await shown('+a+');
    expect(marks().map((mark) => mark.dataset['door'])).toEqual([floor.doors[1].identifier]);
  });

  it('outlines the door the mouse is over, on its mark or on the table, where it is drawn', async () => {
    await shown('a+');
    expect(outline()).toBeNull();
    marks()[0].dispatchEvent(new PointerEvent('pointerenter'));
    fixture.detectChanges();
    expect(outline()).toBe('50,0 100,0 100,50 50,50');
    marks()[0].dispatchEvent(new PointerEvent('pointerleave'));
    fixture.detectChanges();
    expect(outline()).toBeNull();
    TestBed.inject(ThingPressService)['pointedAt'].set(floor.doors[0]);
    fixture.detectChanges();
    expect(outline()).toBe('50,0 100,0 100,50 50,50');
  });
});

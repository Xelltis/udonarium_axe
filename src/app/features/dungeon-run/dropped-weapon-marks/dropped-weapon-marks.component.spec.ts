import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { DroppedWeaponMarksComponent } from '@axe/features/dungeon-run/dropped-weapon-marks/dropped-weapon-marks.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('DroppedWeaponMarksComponent', () => {
  let fixture: ComponentFixture<DroppedWeaponMarksComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DroppedWeaponMarksComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(TableCameraService), 'sceneMatrix').mockReturnValue(new Matrix3D().identity());
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor with a goblin whose weapons lie where told, its fight going on, and the marks shown over it. */
  async function shown(dropped: readonly { readonly name: string; readonly at: number }[]): Promise<void> {
    floor = littleFloor(['a...G']);
    const who = floor.piece('G').sceneKey;
    const fight = { bands: ['G'], order: [who], standing: [], who, round: 1 };
    floor.run.fight = JSON.stringify({ ...fight, dropped: dropped.map((one) => ({ who, ...one })) });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fixture = TestBed.createComponent(DroppedWeaponMarksComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const marks = () => [...fixture.nativeElement.querySelectorAll('[data-testid="dropped-weapon"]')] as HTMLElement[];
  const names = () =>
    marks().map((mark) => mark.querySelector('[data-testid="dropped-weapon-name"]')!.textContent!.trim());

  it('marks each weapon lying on the table over the middle of its cell, with whose it is and what it is', async () => {
    await shown([
      { name: 'Scimitar', at: 2 },
      { name: 'Shortbow', at: 1 },
    ]);
    expect(marks().map(({ style }) => [style.left, style.top])).toEqual([
      ['125px', '10px'],
      ['75px', '10px'],
    ]);
    expect(names()).toEqual(['Gの曲刀', 'Gの短弓']);
    expect(marks()[0].querySelector('img')!.getAttribute('src')).toBe('./assets/images/deeds/weapons/scimitar.webp');
  });

  it('says that a weapon lies there once the mouse is over it', async () => {
    await shown([{ name: 'Scimitar', at: 2 }]);
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((tell) => frames.push(tell));
    const moveTo = (clientX: number, pointerType = 'mouse') => {
      document.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY: 20, pointerType }));
      for (const tell of frames.splice(0)) tell(0);
      fixture.detectChanges();
    };
    moveTo(130);
    expect(names()).toEqual(['Gの曲刀（落ちている）']);
    moveTo(200);
    expect(names()).toEqual(['Gの曲刀']);
    moveTo(140);
    expect(names()).toEqual(['Gの曲刀（落ちている）']);
    moveTo(141);
    expect(names()).toEqual(['Gの曲刀']);
    moveTo(130, 'touch');
    expect(names()).toEqual(['Gの曲刀']);
  });

  it('marks nothing where nothing lies', async () => {
    await shown([]);
    expect(marks()).toEqual([]);
  });

  it('marks nothing on a cell this seat is not shown', async () => {
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell !== 2);
    await shown([
      { name: 'Scimitar', at: 2 },
      { name: 'Shortbow', at: 1 },
    ]);
    expect(names()).toEqual(['Gの短弓']);
  });

  it('marks nothing on a cell behind the eye', async () => {
    const scene = new Matrix3D().identity();
    scene.m14 = -0.01;
    vi.mocked(TestBed.inject(TableCameraService).sceneMatrix).mockReturnValue(scene);
    const everywhere = { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6, width: 2e6, height: 2e6 };
    vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue(everywhere);
    await shown([
      { name: 'Scimitar', at: 2 },
      { name: 'Shortbow', at: 1 },
    ]);
    expect(names()).toEqual(['Gの短弓']);
  });

  it('marks nothing off the part of the screen the table is drawn in', async () => {
    const range = { left: 100, top: 0, right: 1000, bottom: 1000, width: 900, height: 1000 };
    vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue(range);
    await shown([
      { name: 'Scimitar', at: 2 },
      { name: 'Shortbow', at: 1 },
    ]);
    expect(names()).toEqual(['Gの曲刀']);
  });

  it('leaves untold whose a weapon is where its holder may not be listed to this seat', async () => {
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockReturnValue(false);
    await shown([{ name: 'Scimitar', at: 2 }]);
    expect(names()).toEqual(['曲刀']);
  });
});

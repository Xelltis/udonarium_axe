import { inject, provideAppInitializer } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CardTargetService } from '@axe/application/card/card-target.service';
import { DiceRenderService } from '@axe/application/dice/dice-render.service';
import { EffectPlaybackService } from '@axe/application/effect/effect-playback.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { BackdropFrameService } from '@axe/application/ui/backdrop-frame.service';
import { ContextMenuAction, ContextMenuService, ContextMenuType } from '@axe/application/ui/context-menu.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { RotationGuideService } from '@axe/application/ui/rotation-guide.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { TabletopOverlapService } from '@axe/application/ui/tabletop-overlap.service';
import { ViewLockService } from '@axe/application/ui/view-lock.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { standToSee } from '@axe/domain/tabletop/camera/camera-glide';
import { FilterType, GameTable } from '@axe/domain/tabletop/game-table';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { PLAIN_TOP_DOWN_LOOK } from '@axe/domain/tabletop/top-down-look';
import { DOCK_ISLAND_GAP_PX } from '@axe/domain/ui/panel-dock';
import { GameTableComponent } from '@axe/features/tabletop/game-table/game-table.component';
import { GridFaceCache } from '@axe/features/tabletop/game-table/grid-face-cache';
import { TerrainMenuService } from '@axe/features/tabletop/terrain/terrain-menu.service';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { lookBy, setSeatDisplay, setSeatLook } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/**
 * Starts the page as one opened with an invitation, as the app's own initializer would, so the table
 * waits on the room rather than setting out the sample pieces. None of these tests is about the sample,
 * which game-table-start-room.spec sets out, and making its pieces took most of each test.
 */
const OPENED_WITH_INVITATION = provideAppInitializer(() => inject(StartRoomService).prepare('#join?r=room&n=room'));

describe('GameTableComponent', () => {
  let component: GameTableComponent;
  let fixture: ComponentFixture<GameTableComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GameTableComponent],
      providers: [...TEST_PROVIDERS, OPENED_WITH_INVITATION],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(GameTableComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('leaves the layer that draws effects out until an effect plays, and puts it in when one does', async () => {
    fixture.detectChanges();
    const overlay = () => (fixture.nativeElement as HTMLElement).querySelector('table-effect-overlay');
    expect(overlay()).toBeNull();

    const preset = new EffectPreset();
    preset.durationMs = 600;
    ObjectStore.instance.add(preset, false);
    try {
      TestBed.inject(EffectPlaybackService).play({
        presetIdentifier: preset.identifier,
        targets: [{ identifier: 'piece', x: 0, y: 0, z: 0 }],
        seed: 1,
      });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(overlay()).not.toBeNull();
    } finally {
      ObjectStore.instance.remove(preset);
    }
  });

  it('leaves the marks of an effect’s targets out until an effect is held ready, and puts them in when one is', async () => {
    fixture.detectChanges();
    const overlay = () => (fixture.nativeElement as HTMLElement).querySelector('effect-target-overlay');
    expect(overlay()).toBeNull();

    const targeting = TestBed.inject(EffectTargetingService);
    targeting.begin(new EffectPreset());
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(overlay()).not.toBeNull();
    } finally {
      targeting.cancel();
    }
  });

  it('leaves the overlay of ground that goes off out until the table in view has some, and puts it in when it does', async () => {
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    fixture.detectChanges();
    const overlay = () => (fixture.nativeElement as HTMLElement).querySelector('table-trigger-overlay');
    try {
      await fixture.whenStable();
      expect(overlay()).toBeNull();

      const trigger = new TableTrigger();
      trigger.initialize();
      table.appendChild(trigger);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(overlay()).not.toBeNull();
    } finally {
      table.destroy();
    }
  });

  it('leaves how far pieces see out until one says so, and puts it in then', async () => {
    const overlay = () => (fixture.nativeElement as HTMLElement).querySelector('table-vision-volume-overlay');
    const piece = GameCharacter.create('見張り', 1, '');
    piece.setLocation('table');
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      expect(overlay()).toBeNull();

      piece.showVisionRange = true;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(overlay()).not.toBeNull();
    } finally {
      piece.destroy();
    }
  });

  it('leaves the guide of a piece held off the ground out until one that may be lifted is in hand, and puts it in then', async () => {
    fixture.detectChanges();
    const overlay = () => (fixture.nativeElement as HTMLElement).querySelector('table-altitude-guide-overlay');
    const held = TestBed.inject(HeldPieceService);
    const piece = { identifier: 'piece', x: 0, y: 0, widthPx: 50, heightPx: 50, altitude: 0, gridSize: 50 };
    try {
      held.take({ ...piece, liftable: false });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(overlay()).toBeNull();

      held.take({ ...piece, liftable: true });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(overlay()).not.toBeNull();
    } finally {
      held.letGo();
    }
  });

  it('holds its camera still while the first-person view is up, and lets it go after', () => {
    fixture.detectChanges();
    const piece = GameCharacter.create('コマ', 1, '');
    piece.location = { name: 'table', x: 250, y: 250 };
    const firstPerson = TestBed.inject(FirstPersonService);

    firstPerson.enterSeat(piece.identifier);
    TestBed.tick();
    expect(component.gestureService.suspended).toBe(true);

    firstPerson.exitSeat();
    TestBed.tick();
    expect(component.gestureService.suspended).toBe(false);
  });

  it('lays the camera out again as panels are docked beside it, framing the board as across the whole screen', async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    fixture.detectChanges();
    await fixture.whenStable();
    let box = { left: 0, width: 1280 };
    vi.spyOn(component.rootElementRef().nativeElement, 'getBoundingClientRect').mockImplementation(
      () => ({ ...box, top: 0, height: 800, x: box.left, y: 0, right: box.left + box.width, bottom: 800 }) as DOMRect
    );
    const camera = TestBed.inject(TableCameraService);
    const gaps = 2 * DOCK_ISLAND_GAP_PX;
    const inset = (column: number) => (column > 0 ? column + gaps : 0);
    const dockAt = async (left: number, right: number) => {
      box = { left: inset(left), width: 1280 - inset(left) - inset(right) };
      dockStandIns({ left, right });
      TestBed.tick();
      await fixture.whenStable();
    };

    await dockAt(300, 200);
    expect(camera.layout).toEqual(
      expect.objectContaining({ left: 300 + gaps, width: 780 - 2 * gaps, frameWidth: 1280 })
    );

    await dockAt(200, 300);
    expect(camera.layout).toEqual(
      expect.objectContaining({ left: 200 + gaps, width: 780 - 2 * gaps, frameWidth: 1280 })
    );

    await dockAt(0, 0);
    expect(camera.layout).toEqual(expect.objectContaining({ left: 0, width: 1280 }));
    expect(camera.layout?.frameWidth).toBeUndefined();
  });

  it('says why the table is not drawn, where the table would be, once the canvas can be drawn through neither interface', () => {
    fixture.detectChanges();
    const scene = TestBed.inject(Table3dService);
    const notice = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="table-scene-unavailable"]');
    scene.unavailable.set(false);
    fixture.detectChanges();
    expect(notice()).toBeNull();

    scene.unavailable.set(true);
    fixture.detectChanges();

    expect(notice()?.textContent?.trim()).toBeTruthy();
    expect(notice()!.parentElement!.querySelector('[data-testid="table-scene"]')).not.toBeNull();
  });

  it('lies in the dark past its board where the table is under the ground, its background picture unseen', async () => {
    const behind = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="table-background"]')!;
    component.currentTable.backgroundImageIdentifier = ImageStorage.instance.add('hills.png').identifier;
    component.currentTable.backgroundFilterType = FilterType.WHITE;
    await fixture.whenStable();
    expect(component.backgroundImage().url).toContain('hills.png');
    expect([...behind().classList]).toEqual(expect.arrayContaining(['is-filter', 'white']));
    expect(behind().classList).not.toContain('bg-black');

    component.currentTable.skyKind = 'dark';
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.backgroundImage().url).toBe('');
    expect(behind().classList).toContain('bg-black');
    expect(behind().classList).not.toContain('is-filter');
  });

  describe('what stands behind the table as a backdrop', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const follows = (): HTMLElement[] =>
      Array.from(root().querySelectorAll<HTMLElement>('[data-testid="backdrop-layer-follow"]'));

    const lay = (options: Partial<{ follow: number; height: number; speedX: number; speedY: number }> = {}) => {
      const layer = new TableBackgroundLayer();
      layer.initialize();
      layer.imageIdentifier = ImageStorage.instance.add('hills.png').identifier;
      layer.placement = 'backdrop';
      if (options.follow !== undefined) layer.cameraFollow = options.follow;
      if (options.height !== undefined) layer.backdropHeight = options.height;
      layer.speedX = options.speedX ?? 0;
      layer.speedY = options.speedY ?? 0;
      component.currentTable.appendChild(layer);
      (
        component as unknown as { onBackgroundLayerImageLoad(id: string, event: Event): void }
      ).onBackgroundLayerImageLoad(layer.imageIdentifier, {
        target: { naturalWidth: 200, naturalHeight: 100 },
      } as unknown as Event);
      return layer;
    };

    it('draws a backdrop outside the table’s own space, ahead of it in the page so that it lies behind', () => {
      lay();
      fixture.detectChanges();

      const backdrop = root().querySelector('[data-testid="backdrop-layer"]');
      const table = root().querySelector('[data-testid="table-scene"]')!.parentElement!;
      expect(backdrop).not.toBeNull();
      expect(table.contains(backdrop)).toBe(false);
      expect(backdrop!.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('lays the picture across only, its foot standing at the height it was given', () => {
      lay({ height: 0.25 });
      fixture.detectChanges();

      const view = component.backdropLayerViews()[0];
      expect(view.frameStyle['bottom']).toBe('25%');
      expect(view.frameStyle['height']).toBe('100px');
      expect(view.style['background-repeat']).toBe('repeat-x');
      expect(view.followStyle['width']).toBe('calc(100% + 400px)');
    });

    it('moves each backdrop for the camera by how much it follows, further ones less', () => {
      lay({ follow: 0.1 });
      lay({ follow: 0.6 });
      fixture.detectChanges();

      TestBed.inject(BackdropFrameService).apply({ rotateX: 50, rotateZ: 90, positionX: 0, positionY: 0 });

      expect(follows().map((element) => element.style.transform)).toEqual([
        'translate3d(-5px, 0px, 0px)',
        'translate3d(-30px, 0px, 0px)',
      ]);
    });

    it('fades the picture out at its top and its foot, on the part that moves with it', () => {
      lay();
      fixture.detectChanges();

      const view = component.backdropLayerViews()[0];
      expect(view.followStyle['mask-image']).toMatch(/^linear-gradient\(to bottom, transparent 0%/);
      expect(view.followStyle['mask-image']).toMatch(/transparent 100%\)$/);
      expect(view.followStyle['-webkit-mask-image']).toBe(view.followStyle['mask-image']);
      expect(follows()[0].style.getPropertyValue('mask-image')).toContain('linear-gradient');
    });

    it('drifts across but never up or down, the picture being laid across only', () => {
      lay({ speedX: 100, speedY: 100 });
      fixture.detectChanges();

      const view = component.backdropLayerViews()[0];
      expect(view.drifts).toBe(true);
      expect(view.style['--bg-layer-x-name']).toBe('bgLayerScrollX');
      expect(view.style['--bg-layer-y-name']).toBeUndefined();
    });
  });

  describe('saying what more a drag can be turned into', () => {
    const hint = (): HTMLElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="hold-hint"]');

    const takeUp = (liftable: boolean, keptToWalk = false) =>
      TestBed.inject(HeldPieceService).take({
        identifier: 'held',
        x: 0,
        y: 0,
        widthPx: 50,
        heightPx: 50,
        altitude: 0,
        gridSize: 50,
        liftable,
        keptToWalk,
      });

    it('says nothing while there is nothing in hand', () => {
      fixture.detectChanges();

      expect(hint()).toBeNull();
    });

    it('offers the footholds and the air to a piece held on the table', () => {
      takeUp(true);

      fixture.detectChanges();

      expect(hint()?.textContent).toContain('ホイールで足場を上下に辿る');
      expect(hint()?.textContent).toContain('Shift＋ホイールで高さを 1 マスずつ');
    });

    it('offers a piece held on a wall the footholds alone, having no height of its own', () => {
      takeUp(false);

      fixture.detectChanges();

      expect(hint()?.textContent).toContain('ホイールで足場を上下に辿る');
      expect(hint()?.textContent).not.toContain('Shift');
    });

    it('says nothing of a piece kept to the ground it would walk onto, which the wheel does not move', () => {
      takeUp(false, true);

      fixture.detectChanges();

      expect(hint()).toBeNull();
    });

    it('says nothing where there is no wheel to turn', () => {
      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
      takeUp(true);

      fixture.detectChanges();

      expect(hint()).toBeNull();
    });

    it('leaves the band to the planned move, which is already speaking from it', () => {
      takeUp(true);
      vi.spyOn(component, 'isPlanningMove').mockReturnValue(true);

      fixture.detectChanges();

      expect(hint()).toBeNull();
    });

    afterEach(() => TestBed.inject(HeldPieceService).letGo());
  });

  describe('backing out on Escape', () => {
    it('takes the key when it backs out of picking targets, so nothing else acts on it too', () => {
      vi.spyOn(TestBed.inject(EffectTargetingService), 'cancel').mockReturnValue(true);
      const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });

      component.onEscapeKey(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it('leaves the key for others when there was nothing to back out of', () => {
      vi.spyOn(TestBed.inject(EffectTargetingService), 'cancel').mockReturnValue(false);
      vi.spyOn(TestBed.inject(CardTargetService), 'cancelPicking').mockReturnValue(false);
      const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });

      component.onEscapeKey(event);

      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe('saying how far something is being turned', () => {
    const owner = {};
    const hint = (): HTMLElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="rotate-hint"]');

    it('says nothing while nothing is being turned', () => {
      fixture.detectChanges();

      expect(hint()).toBeNull();
    });

    it('reads out the angle and how to snap it while a turn is under way', () => {
      TestBed.inject(RotationGuideService).report(owner, { angle: 30, step: 45, snapping: false });

      fixture.detectChanges();

      expect(hint()?.textContent).toContain('30°');
      expect(hint()?.textContent).toContain('Alt を押しているあいだ 45° ごとにそろえる');
    });

    it('says the turn is being snapped while Alt is held', () => {
      TestBed.inject(RotationGuideService).report(owner, { angle: 90, step: 45, snapping: true });

      fixture.detectChanges();

      expect(hint()?.querySelector('[data-testid="rotate-hint-snap"]')?.textContent).toContain(
        '45° ごとにそろえています'
      );
    });

    it('reads out only the angle where there is no Alt key to hold', () => {
      vi.spyOn(TestBed.inject(ViewportService), 'isTouch').mockReturnValue(true);
      TestBed.inject(RotationGuideService).report(owner, { angle: 120, step: 30, snapping: false });

      fixture.detectChanges();

      expect(hint()?.textContent).toContain('120°');
      expect(hint()?.querySelector('[data-testid="rotate-hint-snap"]')).toBeNull();
    });

    afterEach(() => TestBed.inject(RotationGuideService).end(owner));
  });

  describe('2D camera', () => {
    const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

    /** The view is laid out once the table has started and settles again on whatever the table or the seat changes. */
    beforeEach(async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('straightens the table when entering 2D mode without locking later rotation', async () => {
      component.gestureService.viewRotateX = 35;
      component.gestureService.viewRotateY = 12;
      component.gestureService.viewRotateZ = 27;

      component.currentTable.mode2d = true;
      await fixture.whenStable();

      expect(component.gestureService.viewRotateX).toBe(0);
      expect(component.gestureService.viewRotateY).toBe(0);
      expect(component.gestureService.viewRotateZ).toBe(0);

      component.gestureService.setTransform(0, 0, 0, 0, 0, 15);
      // Any change to the table lays the view out again, and a table already flat keeps its turn.
      component.currentTable.name = '机';
      await fixture.whenStable();
      expect(component.gestureService.viewRotateZ).toBe(15);
    });

    it('holds a flat table north up while the seat asks for it, and lets it turn from there once let go', async () => {
      lookBy('flat');
      await fixture.whenStable();
      component.gestureService.setTransform(0, 0, 0, 0, 0, 40);

      setSeatLook({ northUp: true, bare: false, labelsBelow: false });
      await fixture.whenStable();
      expect(component.gestureService.viewRotateZ).toBe(0);
      component.gestureService.setTransform(0, 0, 0, 0, 0, 25);
      component.currentTable.name = '机';
      await fixture.whenStable();
      expect(component.gestureService.viewRotateZ).toBe(0);

      setSeatLook(PLAIN_TOP_DOWN_LOOK);
      await fixture.whenStable();
      component.gestureService.setTransform(0, 0, 0, 0, 0, 25);
      expect(component.gestureService.viewRotateZ).toBe(25);
    });

    it('leaves a table looked at along its length free to turn, north held or not', async () => {
      setSeatLook({ northUp: true, bare: false, labelsBelow: false });
      component.currentTable.mode2d = false;
      await fixture.whenStable();

      component.gestureService.setTransform(0, 0, 0, 0, 0, 25);

      expect(component.gestureService.turnLocked).toBe(false);
      expect(component.gestureService.viewRotateZ).not.toBe(0);
    });

    it('enters flat mode where this reader asked for it, whatever the table is showing', async () => {
      component.currentTable.mode2d = false;
      component.gestureService.viewRotateX = 35;

      lookBy('flat');
      await fixture.whenStable();

      expect(component.gestureService.tiltLocked).toBe(true);
      expect(component.gestureService.viewRotateX).toBe(0);
    });

    it('stands the table up again as it leaned and faced before it was laid flat', async () => {
      const facing = () => component.gestureService.facing();
      component.gestureService.setTransform(0, 0, 0, -15, 0, 20);
      const before = facing();

      lookBy('flat');
      await fixture.whenStable();
      expect(facing()).toEqual({ rotateX: 0, rotateZ: 0 });
      component.gestureService.setTransform(0, 0, 0, 0, 0, 90);
      lookBy('tabletop');
      await fixture.whenStable();
      expect(facing().rotateX).toBe(0);

      lookBy('perspective');
      await fixture.whenStable();
      expect(facing()).toEqual(before);
      expect(component.gestureService.tiltLocked).toBe(false);
      expect(component.gestureService.orthographicProjection).toBe(false);
    });

    it('stands the table up as it leaned corner on, where it was laid flat from there', async () => {
      lookBy('isometric');
      await fixture.whenStable();
      component.gestureService.setTransform(0, 0, 0, -10, 0, 7);
      const before = component.gestureService.facing();
      expect(before.rotateX).toBe(45);

      lookBy('flat');
      await fixture.whenStable();
      expect(component.gestureService.facing()).toEqual({ rotateX: 0, rotateZ: 0 });

      lookBy('perspective');
      await fixture.whenStable();
      expect(component.gestureService.tableView()).toMatchObject({ ...before, orthographic: false });
    });

    it('leans along the table and lies flat over it, whichever ways it was looked at before', async () => {
      const ways = ['perspective', 'isometric', 'flat', 'tabletop'] as const;
      const wrong: string[] = [];
      component.gestureService.setTransform(0, 0, 0, -15, 0, 20);
      for (const first of ways) {
        for (const second of ways) {
          for (const third of ways) {
            for (const way of [first, second, third]) {
              lookBy(way);
              await fixture.whenStable();
              const lies = component.gestureService.viewRotateX === 0;
              if (lies !== (way === 'flat' || way === 'tabletop')) wrong.push(`${first} ${second} ${third}: ${way}`);
            }
          }
        }
      }
      expect(wrong).toEqual([]);
    });

    it('looks from above a corner where this reader asks for it, and is turned and tilted by hand from there', async () => {
      component.currentTable.mode2d = true;
      lookBy('isometric');
      await fixture.whenStable();
      await nextFrame();
      expect(TestBed.inject(TableCameraService).view).toMatchObject({ rotateX: 55, rotateZ: 45, orthographic: true });
      component.gestureService.setTransform(0, 0, 0, -10, 0, 7);
      component.currentTable.name = '机';
      await fixture.whenStable();
      expect(component.gestureService.tableView()).toMatchObject({ rotateX: 45, rotateZ: 52, orthographic: true });

      lookBy('flat');
      await fixture.whenStable();
      expect(component.gestureService.tableView()).toMatchObject({ rotateX: 0, rotateZ: 0, orthographic: false });

      lookBy('isometric');
      await fixture.whenStable();
      lookBy('perspective');
      await fixture.whenStable();
      component.gestureService.setTransform(0, 0, 0, 10, 0, 0);
      expect(component.gestureService.tableView()).toMatchObject({ rotateX: 65, rotateZ: 45, orthographic: false });
    });

    it('stands corner on however north is held while the table lies flat', async () => {
      setSeatLook({ northUp: true, bare: false, labelsBelow: false });
      lookBy('flat');
      await fixture.whenStable();
      expect(component.gestureService.turnLocked).toBe(true);

      lookBy('isometric');
      await fixture.whenStable();
      component.gestureService.setTransform(5, 0, 0, 0, 0, 3);

      expect(component.gestureService.viewRotateZ).toBe(48);
    });

    it('uses scale-based zoom only while orthographic projection is enabled in 2D mode', async () => {
      component.gestureService.viewPositionZ = -3000;
      component.currentTable.mode2d = true;
      component.currentTable.orthographicProjection = true;
      await fixture.whenStable();
      await nextFrame();
      expect(component.gestureService.orthographicProjection).toBe(true);
      expect(TestBed.inject(TableCameraService).view?.orthographic).toBe(true);

      component.currentTable.orthographicProjection = false;
      await fixture.whenStable();
      await nextFrame();
      expect(component.gestureService.orthographicProjection).toBe(false);
      expect(TestBed.inject(TableCameraService).view?.orthographic).toBe(false);
    });
  });

  describe('characters', () => {
    const MINE = ['いち', 'に'];

    function makeCharacter(name: string): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.location.name = 'table';
      return character;
    }

    const laidOut = () =>
      component
        .characters()
        .map((c) => c.name)
        .filter((name) => MINE.includes(name));

    it('lays no part of another piece over the table, its body showing it, and lays it again once off', () => {
      const body = makeCharacter('いち');
      const part = makeCharacter('に');
      part.ridingOn = body.identifier;
      part.rideSeat = 'part';
      const over = () =>
        component
          .charactersOverCanvas()
          .map((c) => c.name)
          .filter((name) => MINE.includes(name));

      expect(over()).toEqual(['いち']);
      part.rideSeat = '';
      part.ridingOn = '';
      TestBed.inject(ObjectChangeService).notifyChanged(part.identifier);
      expect(over().sort()).toEqual(['いち', 'に']);
      part.destroy();
      body.destroy();
    });

    it('hands the overlay the same list while a piece only moves, and a new one only as the parts change', () => {
      const body = makeCharacter('いち');
      const part = makeCharacter('に');
      const first = component.charactersOverCanvas();

      body.location.x += 50;
      TestBed.inject(ObjectChangeService).notifyChanged(body.identifier);
      expect(component.charactersOverCanvas()).toBe(first);

      part.ridingOn = body.identifier;
      part.rideSeat = 'part';
      TestBed.inject(ObjectChangeService).notifyChanged(part.identifier);
      expect(component.charactersOverCanvas()).not.toBe(first);
      part.destroy();
      body.destroy();
    });

    it('lays the pieces out in the order they are stacked', () => {
      const under = makeCharacter('いち');
      const over = makeCharacter('に');
      under.zindex = 5;
      over.zindex = 1;

      expect(laidOut()).toEqual(['に', 'いち']);
    });

    it('lays them out again once one of them moves up the pile', async () => {
      const first = makeCharacter('いち');
      const second = makeCharacter('に');
      first.zindex = 0;
      second.zindex = 1;
      // Settle the arrivals first: a piece's own change bumps its version and not the
      // collection's, and that is the only thing left to notice the order has moved.
      await Promise.resolve();
      expect(laidOut()).toEqual(['いち', 'に']);

      first.toTopmost();
      await Promise.resolve();

      expect(laidOut()).toEqual(['に', 'いち']);
    });
  });

  describe('buildContextMenuActions', () => {
    const position = { x: 0, y: 0, z: 0 };
    const names = () => component.buildContextMenuActions(position).map((action) => action.name);

    it('leaves out the piece-making item on a desktop', () => {
      TestBed.inject(MobileLayoutService).prefersDesktop.set(true);

      expect(names()).not.toContain('コマを作る…');
      expect(names()).toContain('キャラクターを作成');
      expect(names()).toContain('画像タグから山札を作成');
    });

    it('offers it on a mobile layout', () => {
      const mobileLayout = TestBed.inject(MobileLayoutService);
      mobileLayout.prefersDesktop.set(false);
      Object.defineProperty(mobileLayout, 'isActive', { value: () => true, configurable: true });

      expect(names()).toContain('コマを作る…');
    });

    it('groups table actions for the rotating menu without dropping legacy actions', () => {
      const model = component.buildContextMenuModel(position);
      const groupedActions = model.rotatingGroups.flatMap((group) => group.actions);
      const legacyActions = model.actions.filter((action) => action.name.length > 0);

      expect(model.rotatingGroups.map((group) => group.name)).toEqual([
        'オブジェクト作成1',
        'オブジェクト作成2',
        'テーブル設定',
      ]);
      expect(groupedActions).toEqual(expect.arrayContaining(legacyActions));
      expect(groupedActions).toHaveLength(legacyActions.length);
    });

    describe('gathering a party', () => {
      const GATHER = 'この地点を中心にパーティを配置';
      const made: (Party | GameCharacter)[] = [];

      // The shared setup leaves this seat without a cursor, and a seat with no cursor is a
      // player. The master has to be given one before the role can be written on it.
      const beMaster = () => {
        PeerCursor.createMyCursor();
        PeerCursor.myCursor.role = PeerRole.GameMaster;
      };

      const makeParty = (name: string): Party => {
        const party = new Party();
        party.name = name;
        party.initialize();
        made.push(party);
        const member = GameCharacter.create('花子', 1, '');
        member.partyIdentifier = party.identifier;
        member.setLocation('table');
        made.push(member);
        return party;
      };

      afterEach(() => {
        PeerCursor.myCursor = null!;
        for (const object of made.splice(0)) object.destroy();
      });

      it('offers it to the master, in both menus', () => {
        beMaster();
        makeParty('パーティA');

        const model = component.buildContextMenuModel(position);

        expect(model.actions.map((action) => action.name)).toContain(GATHER);
        expect(model.rotatingGroups.map((group) => group.name)).toContain('同行');
      });

      it('keeps the two menus answering alike while it is offered', () => {
        beMaster();
        makeParty('パーティA');

        const model = component.buildContextMenuModel(position);
        const groupedActions = model.rotatingGroups.flatMap((group) => group.actions);
        const legacyActions = model.actions.filter((action) => action.name.length > 0);

        expect(groupedActions).toEqual(expect.arrayContaining(legacyActions));
        expect(groupedActions).toHaveLength(legacyActions.length);
      });

      it('offers it to nobody else', () => {
        makeParty('パーティA');

        const model = component.buildContextMenuModel(position);

        expect(model.actions.map((action) => action.name)).not.toContain(GATHER);
        expect(model.rotatingGroups.map((group) => group.name)).not.toContain('同行');
      });
    });

    it('splits the create items with a separator between the dice and the coin', () => {
      const model = component.buildContextMenuModel(position);
      const separatorIndexes = model.actions
        .map((action, index) => (action.type === ContextMenuType.SEPARATOR ? index : -1))
        .filter((index) => 0 <= index);

      expect(separatorIndexes).toHaveLength(2);
      expect(model.actions[separatorIndexes[0] - 1].name).toBe('ダイスを作成');
      expect(model.actions[separatorIndexes[0] + 1].name).toBe('コインを作成');
      expect(model.rotatingGroups[0].actions).toHaveLength(separatorIndexes[0]);
    });
  });

  describe('holding the view still', () => {
    const position = { x: 0, y: 0, z: 0 };
    const LOCK_OFF = '☐ ビューを固定';
    const LOCK_ON = '☑ ビューを固定';

    /** The table settings group, which is where the entry lives in the rotating menu. */
    const rotatingSettingNames = (): string[] => {
      const model = component.buildContextMenuModel(position);
      const group = model.rotatingGroups.find((entry) => entry.name === 'テーブル設定');
      return (group?.actions ?? []).map((action) => action.name);
    };
    const flatNames = (): string[] => component.buildContextMenuActions(position).map((action) => action.name);
    /** Starts the table as its view is built, which is when it begins to lay the view out. */
    const started = async (): Promise<void> => {
      fixture.detectChanges();
      await fixture.whenStable();
    };

    it('offers the lock from both menus in 2D, since either one may be the one in use', () => {
      component.currentTable.mode2d = true;

      expect(rotatingSettingNames()).toContain(LOCK_OFF);
      expect(flatNames()).toContain(LOCK_OFF);
    });

    it('leaves it out in 3D, where nothing is standing on the screen', () => {
      component.currentTable.mode2d = false;

      expect(rotatingSettingNames()).not.toContain(LOCK_OFF);
      expect(flatNames()).not.toContain(LOCK_OFF);
    });

    it('flips the lock when the entry is chosen, and says so the next time it is read', () => {
      component.currentTable.mode2d = true;
      const lock = TestBed.inject(ViewLockService);
      const toggle = component
        .buildContextMenuActions(position)
        .find((action) => action.name === LOCK_OFF) as ContextMenuAction;

      toggle.action?.();

      expect(lock.locked()).toBe(true);
      expect(component.gestureService.viewLocked).toBe(true);
      expect(flatNames()).toContain(LOCK_ON);
    });

    it('withholds the way back to real size until the screen has been measured', () => {
      lookBy('tabletop');

      expect(flatNames()).not.toContain('実寸に合わせ直す');

      TestBed.inject(DisplayCalibrationService).calibrateFromCardRun(274, 1);

      expect(flatNames()).toContain('実寸に合わせ直す');
      expect(rotatingSettingNames()).toContain('実寸に合わせ直す');
    });

    it('reaches the camera once for a run of resizes, not once per event', async () => {
      lookBy('tabletop');
      component.gestureService.orthographicProjection = true;
      component.currentTable.gridSize = 50;
      const calibration = TestBed.inject(DisplayCalibrationService);
      calibration.calibrateFromCardRun(274, 1);
      calibration.setRealSizeEnabled(true);
      TestBed.inject(ViewLockService).set(true);
      await started();
      const snap = vi.spyOn(component.gestureService, 'snapToViewPositionZ');
      // Let the setting up settle first, so only the resizes are counted.
      await fixture.whenStable();
      snap.mockClear();

      // A drag of the window edge reports a resize on every pixel it passes.
      for (let i = 0; i < 20; i++) component.onWindowResize();
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(snap).toHaveBeenCalledTimes(1);
    });

    it('leaves the camera alone on a resize while nothing is locked to real size', async () => {
      component.currentTable.mode2d = true;
      TestBed.inject(DisplayCalibrationService).calibrateFromCardRun(274, 1);
      const snap = vi.spyOn(component.gestureService, 'snapToViewPositionZ');

      component.onWindowResize();
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(snap).not.toHaveBeenCalled();
    });

    it('moves the board the moment the screen is measured, with nothing else to prompt it', async () => {
      lookBy('tabletop');
      component.currentTable.gridSize = 50;
      await started();
      const calibration = TestBed.inject(DisplayCalibrationService);
      // Let the table settle first, so nothing but the calibration is left to move the board.
      await fixture.whenStable();
      expect(component.gestureService.viewPositionZ).not.toBeCloseTo(1155.1, 1);

      // What confirming the calibration modal does, and nothing besides.
      calibration.calibrateFromCardRun(274, 1);
      calibration.setRealSizeEnabled(true);
      await fixture.whenStable();

      expect(component.gestureService.viewPositionZ).toBeCloseTo(1155.1, 1);
    });

    it('follows a nudge of the scale, which is how the last of it is settled by eye', async () => {
      lookBy('tabletop');
      component.currentTable.gridSize = 50;
      await started();
      const calibration = TestBed.inject(DisplayCalibrationService);
      calibration.calibrateFromCardRun(274, 1);
      calibration.setRealSizeEnabled(true);
      await fixture.whenStable();
      const before = component.gestureService.viewPositionZ;
      expect(before).toBeGreaterThan(0);

      calibration.nudge(1);
      await fixture.whenStable();

      expect(component.gestureService.viewPositionZ).toBeGreaterThan(before);
    });

    it('follows the width a square is meant to measure being changed', async () => {
      lookBy('tabletop');
      component.currentTable.gridSize = 50;
      await started();
      const calibration = TestBed.inject(DisplayCalibrationService);
      calibration.calibrateFromCardRun(274, 1);
      calibration.setRealSizeEnabled(true);
      await fixture.whenStable();
      const before = component.gestureService.viewPositionZ;
      expect(before).toBeGreaterThan(0);

      // A wider square means a nearer camera; the setting is this screen's, so no table event
      // announces it.
      setSeatDisplay({ cellMm: 40 });
      await fixture.whenStable();

      expect(component.gestureService.viewPositionZ).toBeGreaterThan(before);
    });

    it('hears the lock being set from the settings panel, not only from the menus', async () => {
      component.currentTable.mode2d = true;
      // Settle the table first: otherwise its own pending event would carry the lock across,
      // and this would pass without the board ever having listened to the setting.
      await fixture.whenStable();
      expect(component.gestureService.viewLocked).toBe(false);

      TestBed.inject(ViewLockService).set(true);
      await fixture.whenStable();

      expect(component.gestureService.viewLocked).toBe(true);
    });

    it('leaves a map free, and at whatever size it was brought to, once a tabletop display locked to real size is left', async () => {
      lookBy('tabletop');
      await started();
      const calibration = TestBed.inject(DisplayCalibrationService);
      calibration.calibrateFromCardRun(274, 1);
      calibration.setRealSizeEnabled(true);
      await fixture.whenStable();
      expect(component.gestureService.viewLocked).toBe(true);
      const realSize = component.gestureService.viewPositionZ;

      lookBy('flat');
      setSeatDisplay({ orthographicProjection: true });
      await fixture.whenStable();
      expect(component.gestureService.viewLocked).toBe(false);
      component.gestureService.setTransform(0, 0, -900, 0, 0, 0);
      component.currentTable.name = '机';
      await fixture.whenStable();
      expect(component.gestureService.viewPositionZ).not.toBeCloseTo(realSize, 1);
      expect(flatNames()).not.toContain('実寸に合わせ直す');

      lookBy('tabletop');
      await fixture.whenStable();
      expect(component.gestureService.viewLocked).toBe(true);
      expect(component.gestureService.viewPositionZ).toBeCloseTo(realSize, 1);
    });

    it('takes the lock with it when the view is put back on real size', async () => {
      lookBy('tabletop');
      component.gestureService.orthographicProjection = true;
      component.currentTable.gridSize = 50;
      TestBed.inject(DisplayCalibrationService).calibrateFromCardRun(274, 1);
      await started();
      const snap = component
        .buildContextMenuActions(position)
        .find((action) => action.name === '実寸に合わせ直す') as ContextMenuAction;

      snap.action?.();

      expect(TestBed.inject(ViewLockService).locked()).toBe(true);
      // 3000 * (1 - 1/1.626): the depth at which one square measures an inch.
      expect(component.gestureService.viewPositionZ).toBeCloseTo(1155.1, 1);
    });

    it('offers no way back to real size under perspective, where there is no one scale', () => {
      lookBy('tabletop');
      setSeatDisplay({ orthographicProjection: false });
      TestBed.inject(DisplayCalibrationService).calibrateFromCardRun(274, 1);

      expect(flatNames()).not.toContain('実寸に合わせ直す');

      setSeatDisplay({ orthographicProjection: true });

      expect(flatNames()).toContain('実寸に合わせ直す');
    });

    it('holds the camera still under perspective, however the snap is reached', async () => {
      lookBy('tabletop');
      setSeatDisplay({ orthographicProjection: false });
      component.currentTable.gridSize = 50;
      await started();
      const calibration = TestBed.inject(DisplayCalibrationService);
      calibration.calibrateFromCardRun(274, 1);
      calibration.setRealSizeEnabled(true);
      await fixture.whenStable();
      // The view is laid flat without perspective only when the table asks for it, which it has not.
      expect(component.gestureService.orthographicProjection).toBe(false);
      const before = component.gestureService.viewPositionZ;

      component.onWindowResize();
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(component.gestureService.viewPositionZ).toBe(before);
    });
  });

  describe('table context menu display', () => {
    const menuPosition = { x: 320, y: 240, z: 0 };
    const objectPosition = { x: 10, y: 20, z: 0 };

    it('opens the rotating interface directly on an empty 2D table when enabled', () => {
      component.currentTable.mode2d = true;
      component.currentTable.tabletopMenuStyle = 'radial';
      component.currentTable.radialMenuRotationSpeed = 8;
      const menus = TestBed.inject(ContextMenuService);
      const openRotating = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openLegacy = vi.spyOn(menus, 'open').mockImplementation(() => undefined);

      component.openTableContextMenu(menuPosition, objectPosition);

      expect(openRotating).toHaveBeenCalledWith(
        expect.objectContaining({ x: 320, y: 240 }),
        expect.any(Array),
        expect.any(Array),
        component.currentTable.name,
        true,
        8,
        1
      );
      expect(openLegacy).not.toHaveBeenCalled();
    });

    it('opens the four-direction launcher on an empty 2D table when the style asks for it', () => {
      component.currentTable.mode2d = true;
      component.currentTable.tabletopMenuStyle = 'four-way';
      component.currentTable.radialMenuRotationSpeed = 6;
      const menus = TestBed.inject(ContextMenuService);
      const openRotating = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openLegacy = vi.spyOn(menus, 'open').mockImplementation(() => undefined);

      component.openTableContextMenu(menuPosition, objectPosition);

      expect(openRotating).toHaveBeenCalledWith(
        expect.objectContaining({ x: 320, y: 240 }),
        expect.any(Array),
        expect.any(Array),
        component.currentTable.name,
        false,
        6,
        1
      );
      expect(openLegacy).not.toHaveBeenCalled();
    });

    it('keeps the ordinary menu on a 2D table that never asked for another', () => {
      component.currentTable.mode2d = true;
      const menus = TestBed.inject(ContextMenuService);
      const openRotating = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openLegacy = vi.spyOn(menus, 'open').mockImplementation(() => undefined);

      component.openTableContextMenu(menuPosition, objectPosition);

      expect(openLegacy).toHaveBeenCalled();
      expect(openRotating).not.toHaveBeenCalled();
    });

    it('keeps the existing vertical table menu outside 2D mode', () => {
      component.currentTable.mode2d = false;
      component.currentTable.tabletopMenuStyle = 'four-way';
      const menus = TestBed.inject(ContextMenuService);
      const openRotating = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openLegacy = vi.spyOn(menus, 'open').mockImplementation(() => undefined);

      component.openTableContextMenu(menuPosition, objectPosition);

      expect(openLegacy).toHaveBeenCalledWith(
        expect.objectContaining({ x: 320, y: 240 }),
        expect.any(Array),
        component.currentTable.name
      );
      expect(openRotating).not.toHaveBeenCalled();
    });

    it('opens the four-way menu for a reader whose own seat lies flat over a table that does not', () => {
      component.currentTable.mode2d = false;
      component.currentTable.tabletopMenuStyle = 'radial';
      lookBy('flat');
      const menus = TestBed.inject(ContextMenuService);
      const openRotating = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openLegacy = vi.spyOn(menus, 'open').mockImplementation(() => undefined);

      component.openTableContextMenu(menuPosition, objectPosition);

      expect(openRotating).toHaveBeenCalled();
      expect(openLegacy).not.toHaveBeenCalled();
    });
  });

  describe('walls', () => {
    function picture(url: string): string {
      return TestBed.inject(ImageStorage).add(url).identifier;
    }

    it('raises only the walls that are switched on and have a picture', async () => {
      const table = component.currentTable;
      table.showNorthWall = true;
      table.northWallImageIdentifier = picture('blob:north');
      table.showSouthWall = true;
      table.showEastWall = false;
      table.eastWallImageIdentifier = picture('blob:east');
      table.showWestWall = true;
      table.westWallImageIdentifier = picture('blob:west');
      await Promise.resolve();

      const walls = component.gridFaces.activeWalls();

      expect(walls.map((wall) => wall.surface)).toEqual(['north-wall', 'west-wall']);
      expect(walls.map((wall) => wall.image.url)).toEqual(['blob:north', 'blob:west']);
    });

    it('lays a rasterised grid over each wall while the table shows its grid', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => new Proxy({}, { get: () => () => undefined, set: () => true }) as unknown as RenderingContext
      );
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,GRID');
      const table = component.currentTable;
      table.gridShow = true;
      table.showSouthWall = true;
      table.southWallImageIdentifier = picture('blob:south');
      await Promise.resolve();

      const [south] = component.gridFaces.activeWalls();

      expect(south.surface).toBe('south-wall');
      expect(south.gridUrl).toBe('data:image/png;base64,GRID');
    });

    it('lays the grid only over the walls the table lets it lie on, the floor keeping it', async () => {
      vi.spyOn(GridFaceCache.prototype, 'dataUrl').mockReturnValue('data:image/png;base64,GRID');
      const table = component.currentTable;
      table.gridShow = true;
      for (const side of ['North', 'East', 'South', 'West'] as const) {
        table[`show${side}Wall`] = true;
        table[`${side.toLowerCase() as Lowercase<typeof side>}WallImageIdentifier`] = picture(`blob:${side}`);
      }
      table.northWallGrid = false;
      table.eastWallGrid = false;
      await Promise.resolve();

      const gridded = component.gridFaces
        .activeWalls()
        .filter((wall) => wall.gridUrl !== '')
        .map((wall) => wall.surface);

      expect(gridded).toEqual(['south-wall', 'west-wall']);
      expect(component.gridFaces.faceGrids().has('table:north')).toBe(false);
    });

    it('hands the same walls back while nothing changes', async () => {
      const table = component.currentTable;
      table.showNorthWall = true;
      table.northWallImageIdentifier = picture('blob:north');
      await Promise.resolve();

      const walls = component.gridFaces.activeWalls();

      expect(walls.map((wall) => wall.surface)).toEqual(['north-wall']);
      expect(component.gridFaces.activeWalls()).toBe(walls);
    });

    it('hands the canvas the grid laid over a wall, by the wall of the scene it goes on', async () => {
      vi.spyOn(GridFaceCache.prototype, 'dataUrl').mockReturnValue('data:image/png;base64,GRID');
      const handed = vi.spyOn(TestBed.inject(Table3dService), 'showFaceGrids');
      fixture.detectChanges();
      await fixture.whenStable();
      const table = component.currentTable;
      table.gridShow = true;
      table.showNorthWall = true;
      table.northWallImageIdentifier = picture('blob:north');
      await Promise.resolve();
      TestBed.tick();

      const grids = handed.mock.calls.at(-1)![0];
      expect(grids.get('table:north')).toBe('data:image/png;base64,GRID');
      expect(grids.size).toBe(1);
    });
  });

  describe('blocks the canvas draws together', () => {
    it('keeps each known to what finds the pieces under a point, with its menu, and lets go of one moved again', async () => {
      const open = vi.spyOn(TestBed.inject(TerrainMenuService), 'open').mockImplementation(() => undefined);
      const block = Terrain.create('壁', 1, 1, 2, 'wall.png', 'floor.png');
      block.location = { name: 'table', x: 100, y: 100 };
      block.isLocked = true;
      component.currentTable.appendChild(block);
      const overlap = TestBed.inject(TabletopOverlapService);
      fixture.detectChanges();
      await fixture.whenStable();

      try {
        const entry = overlap.get(block.identifier);
        expect(entry?.element).toBeNull();
        entry?.openMenu?.();
        expect(open).toHaveBeenCalledWith(block);

        block.isLocked = false;
        await fixture.whenStable();
        TestBed.tick();
        fixture.detectChanges();
        expect(overlap.get(block.identifier)?.openMenu).toBeUndefined();
      } finally {
        block.destroy();
      }
    });
  });

  describe('beam grids', () => {
    function terrainOn(surface: string, isGrid: boolean): Terrain {
      const terrain = Terrain.create('梁', 2, 3, 1, '', '');
      terrain.location.surface = surface;
      terrain.isGrid = isGrid;
      component.currentTable.appendChild(terrain);
      return terrain;
    }

    it('lists a grid for each gridded terrain that hangs on a wall', async () => {
      const table = component.currentTable;
      table.gridShow = true;
      terrainOn('floor', true);
      const hung = terrainOn('north-wall', true);
      terrainOn('east-wall', false);
      await Promise.resolve();

      const faces = component.gridFaces.beamWallGrids();

      expect(faces.map((grid) => grid.identifier)).toEqual([hung.identifier]);
      expect(faces[0]).toMatchObject({ width: 2 * table.gridSize, height: 3 * table.gridSize });
      expect(faces[0].matrix3d).toMatch(/^matrix3d\(/);
    });

    it('lists none for a terrain hung on a wall the grid does not lie on', async () => {
      const table = component.currentTable;
      table.gridShow = true;
      table.northWallGrid = false;
      terrainOn('north-wall', true);
      const south = terrainOn('south-wall', true);
      await Promise.resolve();

      expect(component.gridFaces.beamWallGrids().map((grid) => grid.identifier)).toEqual([south.identifier]);
    });

    it('lists none while the table hides its grid', async () => {
      const table = component.currentTable;
      table.gridShow = false;
      terrainOn('north-wall', true);
      await Promise.resolve();

      expect(component.gridFaces.beamWallGrids()).toEqual([]);
    });
  });

  describe('camera glide', () => {
    const FRAME_TIMERS = [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
    ] as const;

    it('glides the table to the focus a frame at a time', () => {
      vi.useFakeTimers({ toFake: [...FRAME_TIMERS] });
      fixture.detectChanges();
      const root = component.rootElementRef().nativeElement;
      const camera = TestBed.inject(TableCameraService);
      vi.advanceTimersByTime(50);
      const before = root.dataset['camera'];

      TestBed.inject(SelectionSignalService).focusCoordinate.set({ x: 100, y: 100, timestamp: 1 });
      fixture.detectChanges();
      vi.advanceTimersByTime(50 + 16 * 3);
      const midway = root.dataset['camera'];
      expect(midway).not.toBe(before);
      expect(camera.view?.positionX).toBe(component.gestureService.viewPositionX);

      vi.advanceTimersByTime(400);
      const landed = root.dataset['camera'];
      expect(landed).not.toBe(midway);
      vi.advanceTimersByTime(100);
      expect(root.dataset['camera']).toBe(landed);
      vi.useRealTimers();
    });

    it('tells whatever reads the view about each step of the glide', () => {
      vi.useFakeTimers({ toFake: [...FRAME_TIMERS] });
      fixture.detectChanges();
      const camera = TestBed.inject(TableCameraService);
      vi.advanceTimersByTime(50);

      TestBed.inject(SelectionSignalService).focusCoordinate.set({ x: 100, y: 100, timestamp: 3 });
      fixture.detectChanges();
      vi.advanceTimersByTime(50);
      const atStart = camera.version();
      vi.advanceTimersByTime(16 * 4);
      expect(camera.version()).toBeGreaterThanOrEqual(atStart + 3);
      vi.useRealTimers();
    });

    it('draws as near as was asked for, and keeps its distance where nothing was', () => {
      vi.useFakeTimers({ toFake: [...FRAME_TIMERS] });
      fixture.detectChanges();
      const camera = TestBed.inject(TableCameraService);
      const signals = TestBed.inject(SelectionSignalService);
      vi.advanceTimersByTime(50);
      const before = camera.view!.positionZ;

      signals.focusToCoordinate(100, 100);
      fixture.detectChanges();
      vi.advanceTimersByTime(500);
      expect(camera.view!.positionZ).toBeCloseTo(before, 3);

      const across = 3000;
      signals.focusToCoordinate(100, 100, 0, across);
      fixture.detectChanges();
      vi.advanceTimersByTime(500);
      expect(camera.view!.positionZ).toBeCloseTo(standToSee(across, camera.layout!), 3);
      vi.useRealTimers();
    });

    it('drops the glide when the table goes before it lands', () => {
      vi.useFakeTimers({ toFake: [...FRAME_TIMERS] });
      fixture.detectChanges();
      vi.advanceTimersByTime(2000);

      TestBed.inject(SelectionSignalService).focusCoordinate.set({ x: 100, y: 100, timestamp: 2 });
      fixture.detectChanges();
      fixture.destroy();
      vi.advanceTimersByTime(200);

      expect(vi.getTimerCount()).toBe(0);
      vi.useRealTimers();
    });
  });
});

describe('GameTableComponent and the dice thrown on it', () => {
  it('starts what draws the dice, which hands those thrown on the table to its scene', () => {
    let started = 0;
    TestBed.configureTestingModule({
      imports: [GameTableComponent],
      providers: [
        ...TEST_PROVIDERS,
        OPENED_WITH_INVITATION,
        {
          provide: DiceRenderService,
          useFactory: () => {
            started++;
            return {};
          },
        },
      ],
    });

    TestBed.createComponent(GameTableComponent);

    expect(started).toBe(1);
  });
});

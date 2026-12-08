import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import type { HudAnchor } from '@axe/application/tabletop/hud-frame.service';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { RangeComponent } from '@axe/features/tabletop/range/range.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { RotableDirective } from '@axe/ui/directives/rotable.directive';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';

describe('RangeComponent', () => {
  let component: RangeComponent;
  let given: { destroy(): void };
  let fixture: ComponentFixture<RangeComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RangeComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    // The 2D context of happy-dom has no drawing functions, and the range redraws even after
    // teardown, so nothing is handed back to draw with. The component already copes with that.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never);
    fixture = TestBed.createComponent(RangeComponent);
    component = fixture.componentInstance;
    // Given its piece at once, as a template gives it, so that no drawing of the page made before a
    // test gives its own reads the required input unset.
    given = RangeArea.create('テスト範囲', 3, 5, 1);
    fixture.componentRef.setInput('range', given);
  });

  afterEach(() => given.destroy());

  afterEach(() => {
    fixture.destroy();
    // Left behind, it would turn up on the table of the next spec.
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('puts the range on the piece it follows as the piece moves on this seat, and leaves a move made on another seat to that seat', async () => {
    const piece = GameCharacter.create('コマ', 1, '');
    piece.location = { name: 'table', x: 100, y: 100 };
    (given as RangeArea).followingCharacterIdentifier = piece.identifier;
    fixture.detectChanges();
    await fixture.whenStable();
    const follow = vi.spyOn(TestBed.inject(PiecePlaceService), 'follow').mockImplementation(() => undefined);

    objectChanged$.emit({ identifier: piece.identifier, aliasName: 'character', isSendFromSelf: false });
    expect(follow).not.toHaveBeenCalled();

    objectChanged$.emit({ identifier: piece.identifier, aliasName: 'character', isSendFromSelf: true });
    expect(follow).toHaveBeenCalledWith(given);
  });

  describe('the guide to how high it floats', () => {
    let table: GameTable;
    let range: RangeArea;

    beforeEach(() => {
      table = new GameTable();
      table.width = 20;
      table.height = 20;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      range = RangeArea.create('浮く範囲', 3, 3, 1);
      range.location = { name: 'table', x: 300, y: 250 };
      range.isAltitudeIndicate = true;
      fixture.componentRef.setInput('range', range);
    });

    type Guide = { lifted: { x: number; y: number; height: number }; altitude: number } | null;
    const guide = () => (component as unknown as { altitudeGuide(): Guide }).altitudeGuide();

    it('runs from the point of a range raised off the face down to the face, in the range’s colour', async () => {
      range.altitude = 2;
      range.rangeColor = '#ff0000';
      fixture.detectChanges();
      await fixture.whenStable();

      expect(guide()).toMatchObject({ lifted: { x: 300, y: 250, height: 2 * component.gridSize }, altitude: 2 });
      const line = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="altitude-guide"]'
      ) as HTMLElement;
      expect(line.style.borderLeftColor).toBe('#ff0000');
    });

    it('stands its handle and its guide on the raised ground the canvas draws it on', () => {
      TestBed.inject(GroundService).dab({ kind: 'raise', x: 6, y: 5, radius: 3, strength: 1 });
      range.altitude = 2;

      const lift = TestBed.inject(TablePiecesService).footOf(range).height;
      expect(lift).toBeGreaterThan(0);
      expect(component.turnPoint().height).toBeCloseTo(lift + 2 * component.gridSize, 6);
      expect(guide()?.lifted.height).toBeCloseTo(lift + 2 * component.gridSize, 6);
    });

    it('is left out within half a cell of the face, or where the range is set not to show it', () => {
      range.altitude = -0.4;
      expect(guide()).toBeNull();

      range.altitude = -2;
      range.isAltitudeIndicate = false;
      expect(guide()).toBeNull();
    });
  });

  describe('the panel for choosing whom the range follows', () => {
    it('opens about this range', () => {
      const range = RangeArea.create('テスト範囲', 3, 5, 1);
      fixture.componentRef.setInput('range', range);
      const openLazy = vi.spyOn(TestBed.inject(PanelService), 'openLazy').mockImplementation(() => {});

      component.dockingWindowOpen();

      const [, option, setup] = openLazy.mock.calls[0];
      const panel = { tabletopObject: null as RangeArea | null };
      setup!(panel as never);
      expect(panel.tabletopObject).toBe(range);
      expect(option!.about).toBe(range);
    });
  });

  describe('the box the pointer rests on over the picture', () => {
    it('is cut to the one shape the range is painted as, and left whole for a range of its own cells', () => {
      const pictures = TestBed.inject(PiecePicturesService);
      const range = given as RangeArea;
      const picture = { url: 'blob:cells', widthPx: 100, heightPx: 100 };
      fixture.detectChanges();

      expect(component.pointerClipPath()).toBeNull();

      const shape = [
        { x: 50, y: 0 },
        { x: 100, y: 100.004 },
        { x: 0, y: 100 },
      ];
      const cell = [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
        { x: 60, y: 60 },
      ];
      pictures.show(range.identifier, { ...picture, pickAreas: [shape, cell] });
      expect(component.pointerClipPath()).toBe('polygon(50px 0px, 100px 100px, 0px 100px)');

      range.type = 'CUSTOM';
      fixture.componentRef.setInput('range', range);
      pictures.show(range.identifier, { ...picture, url: 'blob:cells-2', pickAreas: [cell] });
      expect(component.pointerClipPath()).toBeNull();
    });
  });

  describe('signal-driven CD', () => {
    it('reads the name through a version signal', () => {
      const range = RangeArea.create('テスト範囲', 3, 5, 1);
      fixture.componentRef.setInput('range', range);
      const objectChangeService = TestBed.inject(ObjectChangeService);
      const spy = vi.spyOn(objectChangeService, 'versionOf');
      void component.name();
      expect(spy).toHaveBeenCalledWith(range.identifier);
    });
  });

  it('draws itself anew as its length, width or opacity is edited in its sheet', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const asked = vi.mocked(HTMLCanvasElement.prototype.getContext);
    asked.mockClear();

    (given as RangeArea).commonDataElement!.getFirstElementByName('width')!.value = 7;
    await Promise.resolve();

    expect(asked).toHaveBeenCalled();
  });

  describe('drawing itself anew for a change to it or beneath it', () => {
    it.each<[string, (range: RangeArea) => void]>([
      ['a field of its own', (range) => (range.rotate = 30)],
      ['a value written in its sheet', (range) => (range.commonDataElement!.getFirstElementByName('width')!.value = 7)],
      ['an element put in its sheet', (range) => range.commonDataElement!.appendChild(DataElement.create('メモ', ''))],
      [
        'an element taken from its sheet',
        (range) => range.commonDataElement!.removeChild(range.commonDataElement!.getFirstElementByName('opacity')!),
      ],
    ])('draws again for %s', async (_, change) => {
      fixture.detectChanges();
      await fixture.whenStable();
      const drawn = vi.spyOn(component as unknown as { setRange(): void }, 'setRange');

      change(given as RangeArea);
      await Promise.resolve();

      expect(drawn).toHaveBeenCalled();
    });

    it('does not draw again for a change to another range', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      const other = RangeArea.create('別の範囲', 3, 5, 1);
      await Promise.resolve();
      const drawn = vi.spyOn(component as unknown as { setRange(): void }, 'setRange');

      other.commonDataElement!.getFirstElementByName('width')!.value = 7;
      await Promise.resolve();

      expect(drawn).not.toHaveBeenCalled();
    });
  });

  describe('the clip version signal', () => {
    it('gives a cone a polygon clip path', () => {
      const range = RangeArea.create('テスト', 3, 5, 1);
      range.type = 'CORN';
      fixture.componentRef.setInput('range', range);
      expect(component.clipPath()).toContain('polygon(');
    });
  });

  describe('the move and turn options', () => {
    it('points the move option at the range once it is set', () => {
      const range = RangeArea.create('テスト', 3, 5, 1);
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();
      expect(component.movableOption().tabletopObject).toBe(range);
    });

    it('points the turn option at it as well', () => {
      const range = RangeArea.create('テスト', 3, 5, 1);
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();
      expect(component.rotableOption().tabletopObject).toBe(range);
    });
  });

  describe('the turn handle', () => {
    it('stands on the ground under it where the range lies on the ground, as the range follows the raised ground', () => {
      const table = new GameTable();
      table.width = 20;
      table.height = 20;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      const range = RangeArea.create('テスト', 3, 3, 1);
      range.type = 'SQUARE';
      range.location = { name: 'table', x: 100, y: 200 };
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();
      const flat = component.grabPoint();
      expect(flat.height).toBe(component.turnPoint().height);

      TestBed.inject(GroundService).dab({ kind: 'raise', x: flat.x / 50, y: flat.y / 50, radius: 1, strength: 1 });

      const raised = component.grabPoint();
      expect(raised.height).toBeCloseTo(TestBed.inject(StandingGroundService).heightPxAt(flat.x, flat.y), 6);
      expect(raised.height).toBeGreaterThan(component.turnPoint().height);

      const onBlock = RangeArea.create('テスト', 3, 3, 1);
      onBlock.type = 'SQUARE';
      onBlock.location = { name: 'table', x: 100, y: 200 };
      onBlock.posZ = 50;
      fixture.componentRef.setInput('range', onBlock);
      expect(component.grabPoint().height).toBe(component.turnPoint().height);
      range.destroy();
      onBlock.destroy();
    });

    it('keeps rotation enabled for a rotatable shape in 2D mode', () => {
      const range = RangeArea.create('テスト', 3, 3, 1);
      range.type = 'SQUARE';
      TestBed.inject(TabletopService).currentTable.mode2d = true;
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();

      const rotable = fixture.debugElement.query(By.directive(RotableDirective)).injector.get(RotableDirective);

      expect(rotable.isDisable()).toBe(false);
    });

    it('shows a turn handle on a square', () => {
      const range = RangeArea.create('テスト', 3, 3, 1);
      range.type = 'SQUARE';
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();

      expect(component.usesSingleRotateGrab()).toBe(true);
      expect(fixture.nativeElement.querySelector('.rotate-grab')).toBeTruthy();
    });

    it('puts the turn handle in a root raised over every piece, and the shape in a root among them', () => {
      const range = RangeArea.create('テスト', 3, 3, 1);
      range.type = 'SQUARE';
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();
      const placed = fixture.debugElement.queryAll(By.directive(HudPlaceDirective)).map((found) => ({
        element: found.nativeElement as HTMLElement,
        anchor: found.injector.get(HudPlaceDirective).anchor() as HudAnchor,
      }));
      const rootOf = (element: Element) =>
        placed.find(
          (one) => one.element !== element && one.element.contains(element) && !one.anchor.part && !one.anchor.at
        );

      const handle = fixture.nativeElement.querySelector('.rotate-grab') as HTMLElement;
      const picture = fixture.nativeElement.querySelector('[data-part="picture"]') as HTMLElement;
      expect(rootOf(handle)?.anchor).toEqual({ owner: range.identifier, raised: true });
      expect(rootOf(picture)?.anchor).toEqual({ owner: range.identifier });
      expect(rootOf(picture)?.element.matches('[data-hud-box]')).toBe(true);
      expect((fixture.nativeElement as HTMLElement).classList).toContain('group');
      range.destroy();
    });

    it('shows none on a circle', () => {
      const range = RangeArea.create('テスト', 3, 3, 1);
      range.type = 'CIRCLE';
      fixture.componentRef.setInput('range', range);
      fixture.detectChanges();

      expect(component.isRotatableRangeType()).toBe(false);
      expect(component.usesSingleRotateGrab()).toBe(false);
      expect(fixture.nativeElement.querySelector('.rotate-grab')).toBeNull();
    });

    it.each(['TRIANGLE', 'PENTAGON', 'HEXAGON'])(
      'keeps the turn handle of a %s a single large handle outside the clip',
      (type) => {
        const range = RangeArea.create('テスト', 3, 3, 1);
        range.type = type;
        fixture.componentRef.setInput('range', range);
        fixture.detectChanges();

        const handle = fixture.nativeElement.querySelector('.range-rotate-grab--single') as HTMLElement;

        expect(handle).toBeTruthy();
        expect(handle.closest('.range-clip-layer')).toBeNull();
        const about = component.turnPoint();
        expect(component.grabPoint()).toMatchObject({ x: about.x, y: about.y - 150 });
      }
    );
  });

  describe('context menu display', () => {
    function openMenu(mode2d: boolean, menuStyle: 'four-way' | 'radial' | 'standard'): RangeArea {
      const range = RangeArea.create('射程メニュー', 3, 3, 50);
      fixture.componentRef.setInput('range', range);
      const table = TestBed.inject(TabletopService).currentTable;
      table.mode2d = mode2d;
      table.tabletopMenuStyle = menuStyle;
      table.radialMenuRotationSpeed = 9;
      fixture.detectChanges();
      vi.spyOn(TestBed.inject(PieceContextMenuService), 'openForSelection').mockReturnValue(false);
      TestBed.inject(PointerDeviceService).primeForContextMenu(240, 180);

      component.onContextMenu(new Event('contextmenu', { cancelable: true }));
      return range;
    }

    it.each(['four-way', 'radial'] as const)('opens the four-way menu when the style is %s', (style) => {
      const menus = TestBed.inject(ContextMenuService);
      const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openOrdinary = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
      const range = openMenu(true, style);

      expect(openRadial).toHaveBeenCalledWith(
        expect.objectContaining({ x: 240, y: 180 }),
        expect.any(Array),
        expect.any(Array),
        '射程メニュー',
        style === 'radial',
        9,
        1
      );
      expect(openRadial.mock.calls[0]?.[2].map((group) => group.name)).toEqual([
        '位置・追従',
        '形状',
        '編集・作成',
        'オブジェクト操作',
      ]);
      expect(openOrdinary).not.toHaveBeenCalled();
      range.destroy();
    });

    it('keeps the ordinary menu outside 2D mode', () => {
      const menus = TestBed.inject(ContextMenuService);
      const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openOrdinary = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
      const range = openMenu(false, 'radial');

      expect(openOrdinary).toHaveBeenCalledWith(
        expect.objectContaining({ x: 240, y: 180 }),
        expect.any(Array),
        '射程メニュー'
      );
      expect(openRadial).not.toHaveBeenCalled();
      range.destroy();
    });
  });

  it('hands the aim to the piece targets, counted in the squares of the table being viewed', async () => {
    const range = RangeArea.create('円', 1, 2, 50);
    range.type = 'CIRCLE';
    fixture.componentRef.setInput('range', range);
    const aimed = vi.spyOn(TestBed.inject(PieceTargetService), 'targetInsideRange');
    const table = new GameTable();
    table.squareSpan = 2;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    await new Promise((resolve) => setTimeout(resolve, 20));

    component.targetInside(range);

    expect(aimed).toHaveBeenCalledWith(range, 100);
  });

  it('draws itself anew at once as the shape editor saves', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const range = given as RangeArea;
    let save: (result: unknown) => void = () => undefined;
    const editor = {
      initialize: vi.fn(),
      saved: {
        subscribe: vi.fn((next: (result: unknown) => void) => {
          save = next;
          return { unsubscribe: vi.fn() };
        }),
      },
    };
    vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue(editor as never);
    await (component as unknown as { openCellEditor(range: RangeArea): Promise<void> }).openCellEditor(range);
    const drawn = vi.spyOn(component as unknown as { setRange(): void }, 'setRange');

    save({
      cellPattern: '0,0',
      gridType: 'square',
      gridColor: '#000',
      rangeColor: '#fff',
      isRotatable: false,
      name: '',
    });

    expect(drawn).toHaveBeenCalledOnce();
  });

  it('lets go of what the shape editor says on saving once the range is gone', async () => {
    const range = RangeArea.create('形', 1, 1, 50);
    range.type = 'CUSTOM';
    fixture.componentRef.setInput('range', range);
    const unsubscribe = vi.fn();
    const editor = { initialize: vi.fn(), saved: { subscribe: vi.fn(() => ({ unsubscribe })) } };
    vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue(editor as never);

    await (component as unknown as { openCellEditor(range: RangeArea): Promise<void> }).openCellEditor(range);
    expect(editor.saved.subscribe).toHaveBeenCalledOnce();
    expect(unsubscribe).not.toHaveBeenCalled();

    fixture.destroy();

    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

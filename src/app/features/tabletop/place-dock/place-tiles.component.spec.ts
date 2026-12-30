import { readFileSync } from 'node:fs';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { FEATURE_CATALOG } from '@axe/domain/ui/feature-catalog';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';
import { PlaceTilesComponent } from '@axe/features/tabletop/place-dock/place-tiles.component';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PlaceTilesComponent', () => {
  let fixture: ComponentFixture<PlaceTilesComponent>;
  let root: HTMLElement;
  let placing: PlacingService;
  let landingAt: ReturnType<typeof vi.fn>;
  let overTable: boolean;
  const table = document.createElement('game-table');

  const tile = (id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="place-tile-${id}"]`)!;
  const tileIds = () =>
    [...root.querySelectorAll<HTMLElement>('[data-testid="place-tiles"] button')].map((button) =>
      (button.dataset['testid'] ?? '').replace('place-tile-', '')
    );

  /** A pointer event with where it happened, which the test page's own constructor leaves at nought. */
  function pointer(type: string, x: number, y: number): PointerEvent {
    const event = new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1 });
    for (const [key, value] of Object.entries({ clientX: x, clientY: y, pageX: x, pageY: y })) {
      Object.defineProperty(event, key, { value });
    }
    return event;
  }

  /** Presses a tile and carries it to a place on the screen, letting go there. */
  function carry(id: string, to: { x: number; y: number }): void {
    tile(id).dispatchEvent(pointer('pointerdown', 10, 10));
    document.dispatchEvent(pointer('pointermove', 12, 11));
    document.dispatchEvent(pointer('pointermove', to.x, to.y));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    overTable = true;
    landingAt = vi.fn((pageX: number, pageY: number) => ({ x: pageX, y: pageY, z: 0 }));
    await TestBed.configureTestingModule({
      imports: [PlaceTilesComponent],
      providers: [...TEST_PROVIDERS, { provide: TablePickService, useValue: { landingAt } }],
    }).compileComponents();
    vi.spyOn(document, 'elementFromPoint').mockImplementation(() => (overTable ? table : document.body));
    placing = TestBed.inject(PlacingService);
    fixture = TestBed.createComponent(PlaceTilesComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    placing.disarm();
    fixture.destroy();
    vi.restoreAllMocks();
  });

  it('brings out the shelf at a press of the tile for terrain, and sets a plain block down where it is carried', () => {
    const press = vi.spyOn(TestBed.inject(RoomPanelService), 'press').mockImplementation(() => {});
    tile('terrain').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    tile('terrain').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    expect(press.mock.calls).toEqual([['tableShelf']]);
    expect(placing.armed()).toBeNull();

    const place = vi.spyOn(placing, 'place').mockImplementation(() => {});
    carry('terrain', { x: 200, y: 150 });
    document.dispatchEvent(pointer('pointerup', 200, 150));
    expect(place).toHaveBeenCalledWith(expect.objectContaining({ id: 'terrain' }), 200, 150);
  });

  it('draws a tile for everything the table’s own menu makes, in the menu’s order, each under the name of the thing', () => {
    const entries = TestBed.inject(CreateObjectMenuService).entries();

    expect(tileIds()).toEqual(entries.map((entry) => entry.id));
    expect(tile('note').textContent).toContain('共有メモ');
    expect(tile('note').getAttribute('aria-label')).toBe('共有メモを作成');
    expect(tile('note').getAttribute('data-spot')).toBe('dock:note');
  });

  it('says of the whiteboard that it stands where the table puts it', () => {
    expect(tile('whiteBoard').getAttribute('title')).toContain('卓の奥に立ちます');
  });

  it('says of the bench for characters, under its kind, that it is set out beside the table', () => {
    tile('castPlace').click();
    fixture.detectChanges();

    expect(tile('castPlace-bench').getAttribute('title')).toContain('卓の手前に置きます');
    expect(tile('castPlace-stage').getAttribute('title')).toBeNull();
  });

  it('holds a thing ready from a press on its tile, by the name of the thing, and lets go on a second press', () => {
    const taken = vi.fn();
    fixture.componentInstance.taken.subscribe(taken);

    tile('coin').click();
    fixture.detectChanges();

    expect(placing.armed()?.id).toBe('coin');
    expect(placing.armed()?.name).toBe('コイン');
    expect(tile('coin').getAttribute('aria-pressed')).toBe('true');
    expect(taken).toHaveBeenCalledOnce();

    tile('coin').click();
    expect(placing.armed()).toBeNull();
    expect(taken).toHaveBeenCalledOnce();
  });

  it('sets out a thing the table finds the place of without asking where, once for a double click', () => {
    const make = vi.spyOn(placing, 'place').mockImplementation(() => undefined);
    const taken = vi.fn();
    fixture.componentInstance.taken.subscribe(taken);

    tile('whiteBoard').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    tile('whiteBoard').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));

    expect(placing.armed()).toBeNull();
    expect(make).toHaveBeenCalledOnce();
    expect(taken).toHaveBeenCalledOnce();
  });

  it('takes a thing up from the keyboard as one to be put down from the keyboard', () => {
    tile('coin').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));

    expect(placing.armedBy()).toBe('keyboard');
  });

  it('opens the list of a kind in place of the tiles, and goes back to them', () => {
    tile('dice').click();
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="place-tiles"]')).toBeNull();
    expect(root.querySelector('[data-testid="place-kind-back"]')?.textContent).toContain('ダイス');
    expect(tile('dice-0').textContent).toContain('D4');
    expect(placing.armed()).toBeNull();

    root.querySelector<HTMLButtonElement>('[data-testid="place-kind-back"]')!.click();
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="place-tiles"]')).not.toBeNull();
  });

  it('lists a family of one kind under its caption, each of the family to be placed by itself', () => {
    tile('range').click();
    fixture.detectChanges();
    const kind = root.querySelector('[data-testid="place-kind"]')!;

    expect(kind.textContent).toContain('四角形・ダイヤ');
    expect(root.querySelector('[data-testid="place-tile-range-family-RHOMBUS"]')).toBeNull();
    tile('range-SQUARE').click();

    expect(placing.armed()?.id).toBe('range-SQUARE');
  });

  it('carries a tile to the table and makes the thing where it is let go, without holding it ready', () => {
    const make = vi.spyOn(placing, 'place');
    carry('note', { x: 400, y: 300 });
    expect(root.querySelector('[data-testid="place-carried"]')?.textContent).toContain('共有メモ');

    document.dispatchEvent(pointer('pointerup', 400, 300));
    tile('note').click();
    fixture.detectChanges();

    expect(make).toHaveBeenCalledOnce();
    expect(make.mock.calls[0][0].id).toBe('note');
    expect(make.mock.calls[0].slice(1)).toEqual([400, 300]);
    expect(landingAt).toHaveBeenCalledWith(400, 300);
    expect(root.querySelector('[data-testid="place-carried"]')).toBeNull();
    expect(placing.armed()).toBeNull();
  });

  it('makes nothing for a tile let go of off the table', () => {
    overTable = false;
    const make = vi.spyOn(placing, 'place');

    carry('note', { x: 400, y: 300 });
    document.dispatchEvent(pointer('pointerup', 400, 300));

    expect(make).not.toHaveBeenCalled();
  });

  it('takes a press that barely moves for a press, not a carry', () => {
    tile('note').dispatchEvent(pointer('pointerdown', 10, 10));
    document.dispatchEvent(pointer('pointermove', 13, 12));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="place-carried"]')).toBeNull();

    document.dispatchEvent(pointer('pointerup', 13, 12));
    tile('note').click();

    expect(placing.armed()?.id).toBe('note');
  });

  it('carries nothing from a tile that only opens a kind', () => {
    carry('dice', { x: 400, y: 300 });

    expect(root.querySelector('[data-testid="place-carried"]')).toBeNull();
  });

  it('goes back to the tiles when somebody is shown where one of them is', () => {
    tile('dice').click();
    fixture.detectChanges();

    TestBed.inject(PlaceSpotlightService).show({ surface: 'dock', item: 'note', group: null });
    fixture.detectChanges();

    expect(tile('note')).not.toBeNull();
    TestBed.inject(PlaceSpotlightService).clear();
  });

  describe('the tiles the rest of the app names', () => {
    it('are tiles the table’s menu has, for every feature the guide says is made from the dock', () => {
      const ids = new Set(
        TestBed.inject(CreateObjectMenuService)
          .entries()
          .map((entry) => entry.id)
      );
      const named = FEATURE_CATALOG.filter((entry) => entry.dock !== null);

      expect(named.length).toBeGreaterThan(5);
      expect(named.filter((entry) => !ids.has(entry.dock!)).map((entry) => entry.id)).toEqual([]);
    });

    it.each(APP_LANGUAGES)('each have the name of the thing in %s', (language) => {
      const things = JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf8')).feature.placeDock.thing;
      const ids = TestBed.inject(CreateObjectMenuService)
        .entries()
        .map((entry) => entry.id);

      expect(Object.keys(things).sort()).toEqual([...ids].sort());
    });
  });
});

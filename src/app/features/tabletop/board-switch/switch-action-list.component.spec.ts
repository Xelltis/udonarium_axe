import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { newSwitchAction, SwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { cellCentre } from '@axe/domain/tabletop/map-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { SwitchActionListComponent } from '@axe/features/tabletop/board-switch/switch-action-list.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** The pickers a switch's actions name things with, as the master's panel draws them. */
describe('SwitchActionListComponent', () => {
  let fixture: ComponentFixture<SwitchActionListComponent>;

  function render(actions: SwitchAction[]): void {
    fixture = TestBed.createComponent(SwitchActionListComponent);
    fixture.componentRef.setInput('actions', actions);
    fixture.detectChanges();
  }

  function offered(): string[] {
    const options = fixture.nativeElement.querySelectorAll('[data-testid="switch-action-target"] option');
    return Array.from(options as NodeListOf<HTMLOptionElement>).map((option) => option.textContent?.trim() ?? '');
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function goblinAt(place: string): GameCharacter {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: place, x: 100, y: 100 } as never;
    return goblin;
  }

  let viewed: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchActionListComponent], providers: [...TEST_PROVIDERS] });
    viewed = new GameTable();
    viewed.width = 10;
    viewed.height = 10;
    viewed.gridSize = 50;
    viewed.initialize();
    TableSelecter.instance.viewTableIdentifier = viewed.identifier;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('looks the room over once for every picker, however often the panel is drawn', () => {
    const concealed = vi.spyOn(TestBed.inject(ConcealmentService), 'concealed');
    render([newSwitchAction('reveal'), newSwitchAction('reveal')]);

    fixture.componentRef.setInput('actions', [
      { ...newSwitchAction('reveal'), delayMs: 500 },
      newSwitchAction('reveal'),
    ]);
    fixture.detectChanges();

    expect(concealed).toHaveBeenCalledTimes(1);
  });

  it('offers a piece the master put out of sight after the list was first drawn', async () => {
    const goblin = goblinAt('table');
    render([newSwitchAction('reveal')]);
    expect(offered()).not.toContain('ゴブリン（キャラクター）');

    goblin.setLocation(CONCEALED_LOCATION);
    await settle();

    expect(offered()).toContain('ゴブリン（キャラクター）');
  });

  it('keeps a sound and a piece the room no longer has on offer, listed as missing and still picked', () => {
    render([
      { ...newSwitchAction('sound'), name: '消えた音' } as SwitchAction,
      { ...newSwitchAction('reveal'), target: { identifier: 'gone-piece', name: '消えたコマ' } } as SwitchAction,
    ]);

    const name = fixture.nativeElement.querySelector('[data-testid="switch-action-name"]') as HTMLSelectElement;
    const target = fixture.nativeElement.querySelector('[data-testid="switch-action-target"]') as HTMLSelectElement;
    const picked = (select: HTMLSelectElement) => Array.from(select.options).find((option) => option.selected);

    expect(picked(name)?.value).toBe('消えた音');
    expect(picked(name)?.textContent).toContain('消えた音');
    expect(picked(target)?.value).toBe('gone-piece');
    expect(picked(target)?.textContent).toContain('消えたコマ');
  });

  describe('a door action', () => {
    function doorOn(parent: GameTable, col: number, row: number, name: string): Terrain {
      const door = Terrain.create(name, 1, 1, 2, 'wall.png', 'floor.png');
      door.doorStyle = DoorStyle.SWING;
      door.location = { name: 'table', x: col * 50, y: row * 50 };
      parent.appendChild(door);
      return door;
    }

    function emitted(): SwitchAction[][] {
      const seen: SwitchAction[][] = [];
      fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));
      return seen;
    }

    function select(testId: string): HTMLSelectElement {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLSelectElement;
    }

    it('is added by its button, naming no door yet and turning it', () => {
      render([]);
      const seen = emitted();

      (fixture.nativeElement.querySelector('[data-testid="switch-action-add-door"]') as HTMLButtonElement).click();

      expect(seen).toEqual([[newSwitchAction('door')]]);
    });

    it('offers the doors on the table in view, standing or put out of sight there, each with where it is', () => {
      doorOn(viewed, 3, 4, '扉');
      const hidden = doorOn(viewed, 6, 1, '隠し扉');
      TestBed.inject(ConcealmentService).conceal(hidden);
      doorOn(viewed, 7, 7, '壁').setDoor(DoorStyle.NONE);
      const cellar = new GameTable();
      cellar.initialize();
      doorOn(cellar, 1, 1, '地下の扉');
      TestBed.inject(ConcealmentService).conceal(doorOn(cellar, 2, 2, '地下の隠し扉'));

      render([newSwitchAction('door')]);

      expect(offered()).toEqual(['（選んでください）', '扉（卓上・列3・行4）', '隠し扉（伏せ・列6・行1）']);
    });

    it('lists a door on a hex table by the hex it stands in', () => {
      viewed.gridType = GridType.HEX_VERTICAL;
      const grid = cellGridOf(viewed.width, viewed.height, viewed.gridSize, viewed.gridType);
      const middle = cellCentre({ x: 3, y: 4 }, grid);
      const door = doorOn(viewed, 0, 0, '扉');
      door.location = { name: 'table', x: middle.x - 25, y: middle.y - 25 };

      render([newSwitchAction('door')]);

      expect(offered()).toContain('扉（卓上・列3・行4）');
    });

    it('offers a block once it is made a door, and says so once it is put out of sight', async () => {
      const block = doorOn(viewed, 2, 2, '石の扉');
      block.setDoor(DoorStyle.NONE);
      render([newSwitchAction('door')]);
      expect(offered()).not.toContain('石の扉（卓上・列2・行2）');

      block.setDoor(DoorStyle.SLIDE);
      await settle();
      expect(offered()).toContain('石の扉（卓上・列2・行2）');

      TestBed.inject(ConcealmentService).conceal(block);
      await settle();
      expect(offered()).toEqual(['（選んでください）', '石の扉（伏せ・列2・行2）']);
    });

    it('tells how many in the room a switch working a door does nothing for, and nothing where none is', () => {
      const unaware = signal(2);
      TestBed.overrideProvider(DoorService, { useValue: { unawareSeats: unaware } });
      render([newSwitchAction('door')]);
      const note = () =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="switch-action-door-unaware"]');

      expect(note()?.textContent).toContain('2');

      unaware.set(0);
      fixture.detectChanges();
      expect(note()).toBeNull();
    });

    it('points the action at the door picked, by name too, and at what to do to it', () => {
      const gate = doorOn(viewed, 3, 4, '鉄格子');
      render([newSwitchAction('door')]);
      const seen = emitted();

      const target = select('switch-action-target');
      target.value = gate.identifier;
      target.dispatchEvent(new Event('change'));
      const move = select('switch-action-door-move');
      move.value = 'close';
      move.dispatchEvent(new Event('change'));

      expect(seen[0]).toEqual([
        { ...newSwitchAction('door'), target: { identifier: gate.identifier, name: '鉄格子' } },
      ]);
      expect(seen[1]).toEqual([{ ...newSwitchAction('door'), move: 'close' }]);
      expect(Array.from(move.options).map((option) => option.textContent?.trim())).toEqual([
        '開け閉めを切り替える',
        '開ける',
        '閉める',
      ]);
    });
  });

  it('says where a template is kept as it moves', async () => {
    const goblin = goblinAt('table');
    render([newSwitchAction('spawn')]);
    expect(offered()).toContain('ゴブリン（卓上）');

    goblin.setLocation('graveyard');
    await settle();

    expect(offered()).toContain('ゴブリン（墓場）');
  });
});

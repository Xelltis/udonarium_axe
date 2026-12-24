import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { type StandingSeen, StandingSeenService } from '@axe/application/adventure/standing-seen.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { SpellWallsService } from '@axe/application/tabletop/spell-walls.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import type { StandingSpell } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';
import { spellsSeen } from '@axe/domain/rules5e/standing-looks';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { StandingMarksComponent } from '@axe/features/dungeon-run/standing-marks/standing-marks.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';
import { battleOf, dummy, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 12;
const LINE = [2, 3, 4].map((col) => 3 * COLS + col);

describe('StandingMarksComponent', () => {
  const seen = signal<StandingSeen | null>(null);
  let fixture: ComponentFixture<StandingMarksComponent>;
  let layer: HTMLElement;

  beforeEach(() => {
    seen.set(null);
    TestBed.configureTestingModule({
      imports: [StandingMarksComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: StandingSeenService, useValue: { seen } }],
    });
    vi.spyOn(TestBed.inject(TableCameraService), 'sceneMatrix').mockReturnValue(new Matrix3D().identity());
    vi.spyOn(TestBed.inject(TablePickService), 'landingAt').mockImplementation((x, y) => ({ x, y, z: 0 }));
    layer = document.createElement('div');
    layer.id = 'app-table-layer';
    document.body.append(layer);
    fixture = TestBed.createComponent(StandingMarksComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    layer.remove();
    vi.restoreAllMocks();
    const store = ObjectStore.instance;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Has spells be seen as left on the table, cast by somebody called Ari. */
  function leave(...standing: Partial<StandingSpell>[]): void {
    const battle = battleOf([['a', dummy(), 0, 0]], { ground: openGround(COLS, COLS) });
    battle.standing = standing.map((one) => ({
      spell: 'fog-cloud',
      from: 'a',
      level: 5,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 9,
      ...one,
    }));
    const table = new GameTable();
    table.initialize();
    seen.set({
      table,
      grid: cellGridOf(COLS, COLS, 50, GridType.SQUARE),
      words: new RulesWords(TestBed.inject(TRANSLATE_FN), rulesNames(), rulesShelf('5.2.1').spellOf),
      battle,
      spells: spellsSeen(battle),
      nameOf: () => 'アリ',
      heightOf: () => 0,
    });
    TestBed.tick();
    fixture.detectChanges();
  }

  const pass = async (type: string, clientX: number, clientY: number, pointerType = 'mouse', on: Element = layer) => {
    on.dispatchEvent(new PointerEvent(type, { clientX, clientY, pointerType, bubbles: true }));
    await new Promise((done) => requestAnimationFrame(done));
    fixture.detectChanges();
  };
  const told = () =>
    [...fixture.nativeElement.querySelectorAll('[data-testid="standing-told-one"]')].map((one) =>
      [...(one as HTMLElement).children].map((line) => line.textContent!.trim())
    );

  const ICE: Partial<StandingSpell> = {
    spell: 'wall-of-ice',
    cells: [],
    wall: {
      key: 1,
      cells: LINE,
      form: 'panels',
      high: 10,
      sections: [
        { cells: LINE.slice(0, 2), hp: 12 },
        { cells: LINE.slice(2), hp: 0 },
      ],
    },
  };

  it('stands the walls on the table and colours the floor, and takes them all up once it is gone', () => {
    const walls = TestBed.inject(SpellWallsService);
    const floors = TestBed.inject(FloorCanvasesService);
    leave(ICE);
    expect(walls.all().map(({ stuff, faint }) => [stuff, faint])).toEqual([['ice', false]]);
    expect(floors.all().length).toBeGreaterThan(0);
    fixture.destroy();
    TestBed.tick();
    expect(walls.all()).toEqual([]);
    expect(floors.all()).toEqual([]);
  });

  it('stands none for a wall the table has blocks for, and tells what a part of it has left all the same', async () => {
    const wall = { ...ICE.wall!, built: [0], sections: [{ cells: LINE, hp: 40 }] };
    leave({ ...ICE, spell: 'wall-of-stone', forGood: true, turns: ROUNDS_WITHOUT_END, wall });
    expect(TestBed.inject(SpellWallsService).all()).toEqual([]);
    await pass('pointermove', 125, 175);
    expect(told()).toEqual([
      [rulesNames().spells['wall-of-stone'], 'アリの呪文', expect.any(String), 'ここのHP 40/180'],
    ]);
  });

  it('tells of the spell the mouse is over what it is, whose, and how long it lasts', async () => {
    leave({ cells: LINE, centre: LINE[1] });
    await pass('pointermove', 175, 175);
    expect(told()).toEqual([[rulesNames().spells['fog-cloud'], 'アリの呪文', '残り9ラウンド']]);
    await pass('pointermove', 400, 400);
    expect(told()).toEqual([]);
  });

  it('tells what the part of a wall under the mouse has left', async () => {
    leave(ICE);
    await pass('pointermove', 125, 175);
    expect(told()[0].at(-1)).toBe('ここのHP 12/30');
    await pass('pointermove', 225, 175);
    expect(told().flat()).not.toContain('ここのHP 12/30');
  });

  it('tells of one that lasts until it is ended as that', async () => {
    leave({ cells: LINE, turns: Number.MAX_SAFE_INTEGER - 3 });
    await pass('pointermove', 175, 175);
    expect(told()[0]).toContain('解かれるまで続く');
  });

  it('tells no more of the image of something than that it is there', async () => {
    leave({ cells: LINE, centre: LINE[1] });
    const now = seen()!;
    seen.set({ ...now, spells: now.spells.map((one) => ({ ...one, passes: true as const })) });
    await pass('pointermove', 175, 175);
    expect(told()).toEqual([['何かの姿']]);
  });

  it('tells a finger of it once that has pressed there, till it goes down anew', async () => {
    leave({ cells: LINE });
    await pass('pointermove', 175, 175, 'touch');
    expect(told()).toEqual([]);
    await pass('pointerdown', 175, 175, 'touch');
    await pass('pointerup', 178, 175, 'touch');
    expect(told()).toHaveLength(1);
    await pass('pointerdown', 175, 175, 'touch');
    expect(told()).toEqual([]);
    await pass('pointerup', 230, 175, 'touch');
    expect(told()).toEqual([]);
  });

  it('tells nothing where something else lies over the table', async () => {
    leave({ cells: LINE });
    await pass('pointermove', 175, 175, 'mouse', document.body);
    expect(told()).toEqual([]);
  });
});

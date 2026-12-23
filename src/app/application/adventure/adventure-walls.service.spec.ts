import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureWallsService } from '@axe/application/adventure/adventure-walls.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readFightersKept, readRunFight, readRunStanding } from '@axe/domain/adventure/run-records';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { StandingSpell } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { groundPast } from '@axe/domain/rules5e/wall-heights';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendInspiration } from '@axe/testing/adventure-room';
import { rulesNames } from '@axe/testing/rules5e-fights';

const WIDE = 12;
const at = (col: number, row: number) => row * WIDE + col;
/** Two panels one after the other down a column, and one across from the foot of them. */
const PANELS = [
  { cells: [at(6, 0), at(6, 1)], hp: 180 },
  { cells: [at(6, 2), at(6, 3)], hp: 180 },
  { cells: [at(7, 3), at(8, 3)], hp: 180 },
];

describe('AdventureWallsService', () => {
  let floor: LittleFloor;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    TestBed.inject(AdventureFightService).draw = () => 0.5;
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor with a wall of stone up on it that `a` concentrates on. */
  async function walled(wall: Partial<NonNullable<StandingSpell['wall']>> = {}): Promise<StandingSpell> {
    floor = littleFloor(['a..........G', '............', '............', '............', '............']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const from = floor.piece('a').sceneKey;
    floor.run.fighters = JSON.stringify({ [from]: { holding: 'wall-of-stone' } });
    spendInspiration(floor);
    const cells = PANELS.flatMap((one) => one.cells);
    return {
      spell: 'wall-of-stone',
      from,
      level: 5,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 60,
      held: true,
      cells,
      wall: { key: 1, cells, form: 'panels', high: 10, sections: PANELS.map((one) => ({ ...one })), ...wall },
    };
  }

  /** Begins a fight with something a spell left in it, and has the party win. */
  function winWith(left: StandingSpell): void {
    const fights = TestBed.inject(AdventureFightService);
    fights.begin(floor.run, ['G']);
    floor.run.fight = JSON.stringify({ ...readRunFight(floor.run.fight)!, round: 2, standing: [left] });
    fights.finish(floor.run, 'party');
  }

  const board = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const pass = (rounds: number) => TestBed.inject(AdventureClockService).pass(board(), rounds * ROUND_S);
  /** Has a wall be on the floor with no fight on, its caster at it still, and the last of its time go by. */
  function standFor(left: StandingSpell): void {
    floor.run.standing = JSON.stringify([left]);
    pass(left.turns);
  }

  const blocks = (): Terrain[] => floor.table.terrains as Terrain[];
  const spans = () => blocks().map(({ location, width, depth }) => [location.x / 50, location.y / 50, width, depth]);
  const isSolid = (cell: number) => groundIs(board().battle.ground, cell, GROUND.solid);
  const holding = () => readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey]?.holding;
  const kept = () => readRunStanding(floor.run.standing);

  it('leaves a wall of stone a spell its caster holds as a fight is won, and stands no block for it', async () => {
    winWith(await walled());
    expect(blocks()).toEqual([]);
    expect(kept()).toMatchObject([{ spell: 'wall-of-stone', held: true, turns: 60 }]);
    expect(kept()[0].forGood).toBeUndefined();
    expect(holding()).toBe('wall-of-stone');

    pass(59);
    expect(blocks()).toEqual([]);
    pass(1);
    expect(blocks()).toHaveLength(3);
    expect(holding()).toBeUndefined();
  });

  it('stands one held for all its time on the table as blocks nobody walks or sees through, a panel each', async () => {
    standFor(await walled());
    expect(spans()).toEqual([
      [6, 0, 1, 2],
      [6, 2, 1, 2],
      [7, 3, 2, 1],
    ]);
    for (const block of blocks()) {
      expect([block.name, block.height, block.isLocked]).toEqual([rulesNames().spells['wall-of-stone'], 2, true]);
      expect([block.blocksSight, block.blocksLight, block.hasWall]).toEqual([true, true, true]);
      expect(block.wallImage?.url).toContain('wall_ashlar');
    }
    expect(kept()).toMatchObject([{ forGood: true, wall: { built: [0, 1, 2] } }]);
    expect([at(6, 0), at(8, 3), at(7, 0)].map(isSolid)).toEqual([true, true, false]);
  });

  it('is as high to the rules as it was raised, the blocks of it not told of besides', async () => {
    standFor(await walled());
    const { ground } = board().battle;
    expect(ground.raised?.map(({ high, marks }) => [high, marks.size])).toEqual([[10, 6]]);
    const isShut = (up: number) => groundIs(groundPast(ground, { at: at(6, 0), span: 1, up }), at(6, 0), GROUND.solid);
    expect([0, 5, 10].map(isShut)).toEqual([true, true, false]);
  });

  it('stands no block twice, nor any where a panel of it was broken', async () => {
    const left = await walled();
    left.wall!.sections![1].hp = 0;
    standFor(left);
    pass(10);
    expect(spans()).toEqual([
      [6, 0, 1, 2],
      [7, 3, 2, 1],
    ]);
    expect(kept()).toMatchObject([{ wall: { built: [0, 2] } }]);
  });

  it('takes a panel for gone whose block was taken off the table by hand', async () => {
    standFor(await walled());
    blocks()[1].destroy();
    expect([at(6, 1), at(6, 2), at(6, 3), at(7, 3)].map(isSolid)).toEqual([true, false, false, true]);
    pass(1);
    expect(kept()[0].wall!.sections!.map(({ hp }) => hp)).toEqual([180, 0, 180]);
    expect(blocks()).toHaveLength(2);
  });

  it('takes the block of a panel off the table that is broken, in a fight as well', async () => {
    standFor(await walled());
    const walls = TestBed.inject(AdventureWallsService);
    const breakPanel = (nth: number): StandingSpell[] => {
      const standing = kept().length > 0 ? kept() : [...readRunFight(floor.run.fight)!.standing];
      standing[0].wall!.sections![nth].hp = 0;
      return standing;
    };
    floor.run.standing = JSON.stringify(breakPanel(0));
    walls.fell(floor.run);
    expect(spans()).toEqual([
      [6, 2, 1, 2],
      [7, 3, 2, 1],
    ]);
    expect(kept()).toMatchObject([{ wall: { built: [1, 2] } }]);

    TestBed.inject(AdventureFightService).begin(floor.run, ['G']);
    floor.run.fight = JSON.stringify({ ...readRunFight(floor.run.fight)!, standing: breakPanel(2) });
    walls.fell(floor.run);
    expect(spans()).toEqual([[6, 2, 1, 2]]);
    floor.run.fight = JSON.stringify({ ...readRunFight(floor.run.fight)!, standing: breakPanel(1) });
    walls.fell(floor.run);
    expect([blocks(), readRunFight(floor.run.fight)!.standing]).toEqual([[], []]);
  });

  it('puts none where its caster has let go of it, or it lies flat', async () => {
    const gone = await walled();
    floor.run.fighters = '';
    spendInspiration(floor);
    winWith(gone);
    expect([blocks(), kept()]).toEqual([[], []]);

    standFor(await walled({ flat: true }));
    expect(blocks()).toEqual([]);
    expect(kept()).toMatchObject([{ spell: 'wall-of-stone', forGood: true }]);
    expect(kept()[0].wall?.built).toBeUndefined();
  });

  it('stands a block on each hex of a table of hexes, over the middle of it', async () => {
    const left = await walled();
    floor.table.gridType = GridType.HEX_VERTICAL;
    standFor(left);
    expect(blocks()).toHaveLength(6);
    expect(new Set(blocks().map(({ width, depth }) => `${width}x${depth}`))).toEqual(new Set(['1x1']));
    expect(PANELS.flatMap(({ cells }) => cells).every(isSolid)).toBe(true);
    blocks()[0].destroy();
    expect(PANELS.flatMap(({ cells }) => cells).every(isSolid)).toBe(true);
  });
});

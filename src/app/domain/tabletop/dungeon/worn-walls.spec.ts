import { seededRandom } from '@axe/core/util/seeded-random';
import { SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import { DUNGEON_ATMOSPHERE_IDS } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { generateDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { cellAt, DungeonCell, type DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { cutAwayRock, leavePillars, wearWalls } from '@axe/domain/tabletop/dungeon/worn-walls';

/** A layout drawn as text, `#` being rock and `.` the floor of a room. */
function drawn(...rows: string[]): DungeonLayout {
  const cells = Uint8Array.from(rows.join(''), (cell) => (cell === '#' ? DungeonCell.Rock : DungeonCell.Room));
  return { width: rows[0].length, height: rows.length, cells } as DungeonLayout;
}

const always = () => 0;

describe('cutAwayRock()', () => {
  it('leaves the stone something of the place touches and none past it', () => {
    const layout = drawn('######', '#..###', '#..###', '######', '######');
    cutAwayRock(layout);

    const outside = Array.from({ length: 5 }, (_, y) => [...layout.outside!.subarray(y * 6, y * 6 + 6)].join(''));
    expect(outside).toEqual(['000011', '000011', '000011', '000011', '111111']);
  });

  it('keeps the wall round a round place whole, though nothing dug touches all of it', () => {
    const { outside, width, height } = generateDungeon({ atmosphere: 'wizardTower', roomCount: 8, seed: 7 });
    const isOut = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height || !!outside![y * width + x];
    const rows = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => x).filter((x) => !isOut(x, y))
    );

    expect(rows.every((cells) => cells.length > 0)).toBe(true);
    for (const [y, cells] of rows.entries()) {
      expect(isOut(cells[0] - 1, y) && isOut(cells[cells.length - 1] + 1, y)).toBe(true);
    }
  });
});

describe('leavePillars()', () => {
  const open = () => drawn('#########', ...Array.from({ length: 9 }, () => '#.......#'), '#########');

  it('stands them clear of the walls and of one another', () => {
    const layout = open();
    leavePillars(layout, { fallen: 0, looks: [], pillars: 1, broken: 1 }, always);

    expect(layout.stones!.length).toBeGreaterThan(3);
    for (const { x, y, look } of layout.stones!) {
      expect(look).toBe('stump');
      expect(cellAt(layout, x, y)).toBe(DungeonCell.Rock);
      expect(SQUARE_STEPS_WITH_CORNERS.every(([dx, dy]) => cellAt(layout, x + dx, y + dy) === DungeonCell.Room)).toBe(
        true
      );
    }
  });

  it('leaves rock as it lies where that is asked, plain wall and no pillar', () => {
    const layout = open();
    leavePillars(layout, { fallen: 0, looks: [], pillars: 1, clumped: true }, () => 0.5);

    expect(layout.stones).toEqual([]);
    const rock = Array.from(layout.cells).filter((cell) => cell === DungeonCell.Rock).length;
    expect(rock).toBeGreaterThan(2 * 9 + 2 * 9);
  });

  it('bars no way through a place, whatever it leaves in it', () => {
    for (const atmosphere of DUNGEON_ATMOSPHERE_IDS) {
      const layout = generateDungeon({ atmosphere, roomCount: 12, seed: 5 });
      const seen = new Set([layout.entrance.y * layout.width + layout.entrance.x]);
      for (const at of seen) {
        const [x, y] = [at % layout.width, Math.floor(at / layout.width)];
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          if (cellAt(layout, x + dx, y + dy) !== DungeonCell.Rock) seen.add((y + dy) * layout.width + x + dx);
        }
      }
      expect(seen.size, atmosphere).toBe(layout.cells.filter((cell) => cell !== DungeonCell.Rock).length);
    }
  });
});

describe('wearWalls()', () => {
  const worn = { fallen: 1, looks: ['ruin'] } as const;

  it('has fallen in a wall held up at either end with open floor to either side, and no other', () => {
    const layout = drawn('#####', '#...#', '#####', '#...#', '#####');
    wearWalls(layout, worn, always);

    expect(layout.stones).toEqual([1, 2, 3].map((x) => ({ x, y: 2, look: 'ruin' })));
  });

  it('opens an outer wall to the country about a place under the open sky alone', () => {
    const layout = drawn('#######', '#######', '##...##', '#######', '#######');
    cutAwayRock(layout);
    wearWalls(layout, worn, always);
    expect(layout.stones).toEqual([]);

    wearWalls(layout, worn, always, true);
    expect(layout.stones!.map(({ y }) => y)).toEqual([1, 1, 1, 2, 2, 3, 3, 3]);
  });

  it('leaves a place as it was built where nothing of it has fallen', () => {
    const layout = drawn('#####', '#...#', '#####', '#...#', '#####');
    wearWalls(layout, { fallen: 0, looks: ['ruin'] }, seededRandom(1));
    wearWalls(layout, { fallen: 1, looks: [] }, seededRandom(1));

    expect(layout.stones).toBeUndefined();
  });
});

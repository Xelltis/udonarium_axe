import { DungeonCell, type DungeonLayout, type DungeonStone } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { buriedRock } from '@axe/domain/tabletop/dungeon/halls';
import { groundAlongWalls } from '@axe/domain/tabletop/dungeon/wall-ground';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** A place drawn as rows of text: `#` is stone, `.` open floor, `D` a door. */
function place(rows: string[], stones: DungeonStone[] = []): DungeonLayout {
  const width = rows[0].length;
  const height = rows.length;
  const kinds: Record<string, number> = { '#': DungeonCell.Rock, '.': DungeonCell.Room, D: DungeonCell.Door };
  const cells = Uint8Array.from(rows.join(''), (letter) => kinds[letter]);
  return { width, height, cells, stones, outside: buriedRock({ width, height, cells }) } as DungeonLayout;
}

/** How much of each cell the rectangles cover, in quarters of it. */
function quartersOver(rects: readonly MapRect[], width: number, height: number): number[][] {
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      let covered = 0;
      for (const [qx, qy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        const [px, py] = [x + qx, y + qy];
        if (rects.some((rect) => px > rect.x && px < rect.x + rect.w && py > rect.y && py < rect.y + rect.h)) covered++;
      }
      return covered;
    })
  );
}

describe('groundAlongWalls()', () => {
  const room = ['#####', '#...#', '#...#', '#####'];

  it('leaves the outer half of an outer wall’s cells to the dark, three quarters of each at a corner', () => {
    const { past } = groundAlongWalls(place(room));

    expect(quartersOver(past, 5, 4)).toEqual([
      [3, 2, 2, 2, 3],
      [2, 0, 0, 0, 2],
      [2, 0, 0, 0, 2],
      [3, 2, 2, 2, 3],
    ]);
  });

  it('paints the ground whole under a wall with a room on either side of it', () => {
    const { past } = groundAlongWalls(place(['#######', '#..#..#', '#..#..#', '#######']));

    expect(quartersOver(past, 7, 4)[1]).toEqual([2, 0, 0, 0, 0, 0, 2]);
  });

  it('leaves only the one quarter past the wall where the outer wall turns inwards', () => {
    const { past } = groundAlongWalls(place(['#######', '#.....#', '#.#####', '#.#####', '#######']));

    expect(quartersOver(past, 7, 5)[2]).toEqual([2, 0, 1, 2, 2, 2, 3]);
  });

  it('runs the foot of each stretch of wall along its middle line, thinner than its cells', () => {
    const { feet } = groundAlongWalls(place(room));

    expect(feet).toHaveLength(4);
    for (const [index, foot] of [
      { x: 0.3, y: 0.3, w: 4.4, h: 0.4 },
      { x: 0.3, y: 0.3, w: 0.4, h: 3.4 },
      { x: 4.3, y: 0.3, w: 0.4, h: 3.4 },
      { x: 0.3, y: 3.3, w: 4.4, h: 0.4 },
    ].entries()) {
      expect(feet[index].x).toBeCloseTo(foot.x);
      expect(feet[index].y).toBeCloseTo(foot.y);
      expect(feet[index].w).toBeCloseTo(foot.w);
      expect(feet[index].h).toBeCloseTo(foot.h);
    }
  });

  it.each(['pier', 'stump'] as const)('breaks the foot of a wall at a door, and gives a %s one of its own', (look) => {
    const { feet } = groundAlongWalls(
      place(['#######', '#.....#', '#..#..#', '#.....#', '##D####'], [{ x: 3, y: 2, look }])
    );

    expect(feet[0]).toEqual({ x: 3.25, y: 2.25, w: 0.5, h: 0.5 });
    const below = feet.filter((foot) => foot.y > 4).sort((one, two) => one.x - two.x);
    expect(below.map((foot) => [Math.floor(foot.x), Math.ceil(foot.x + foot.w)])).toEqual([
      [0, 2],
      [3, 7],
    ]);
  });
});

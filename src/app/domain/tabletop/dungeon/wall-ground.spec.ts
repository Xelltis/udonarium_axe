import { hexSideStepsAt } from '@axe/domain/tabletop/cell-steps';
import { DungeonCell, type DungeonLayout, type DungeonStone } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { buriedRock } from '@axe/domain/tabletop/dungeon/masonry';
import { groundAlongWalls } from '@axe/domain/tabletop/dungeon/wall-ground';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { isFlatTopGrid } from '@axe/domain/tabletop/hex-geometry';
import type { GroundPatch, MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

/** A place drawn as rows of text: `#` is stone, `.` open floor, `D` a door. */
function place(rows: string[], stones: DungeonStone[] = []): DungeonLayout {
  const width = rows[0].length;
  const height = rows.length;
  const kinds: Record<string, number> = { '#': DungeonCell.Rock, '.': DungeonCell.Room, D: DungeonCell.Door };
  const cells = Uint8Array.from(rows.join(''), (letter) => kinds[letter]);
  return { width, height, cells, stones, outside: buriedRock({ width, height, cells }) } as DungeonLayout;
}

/** How much of each cell the rectangles cover, in quarters of it. */
function quartersOver(patches: readonly GroundPatch[], width: number, height: number): number[][] {
  const rects = patches as readonly MapRect[];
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
    const feet = groundAlongWalls(place(room)).feet as readonly MapRect[];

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
    const feet = groundAlongWalls(
      place(['#######', '#.....#', '#..#..#', '#.....#', '##D####'], [{ x: 3, y: 2, look }])
    ).feet as readonly MapRect[];

    expect(feet[0]).toEqual({ x: 3.25, y: 2.25, w: 0.5, h: 0.5 });
    const below = feet.filter((foot) => foot.y > 4).sort((one, two) => one.x - two.x);
    expect(below.map((foot) => [Math.floor(foot.x), Math.ceil(foot.x + foot.w)])).toEqual([
      [0, 2],
      [3, 7],
    ]);
  });
});

describe('groundAlongWalls() on hexes', () => {
  /** Whether a point lies in any of the patches. */
  function covered(patches: readonly GroundPatch[], { x, y }: MapPoint): boolean {
    return patches.some((patch) => {
      if (!('corners' in patch)) return x > patch.x && x < patch.x + patch.w && y > patch.y && y < patch.y + patch.h;
      let inside = false;
      patch.corners.forEach((one, at) => {
        const other = patch.corners[(at + patch.corners.length - 1) % patch.corners.length];
        if (one.y > y !== other.y > y && x < ((other.x - one.x) * (y - one.y)) / (other.y - one.y) + one.x) {
          inside = !inside;
        }
      });
      return inside;
    });
  }

  const rows = ['########', '#...#..#', '#......#', '#...#..#', '########', '########'];

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'is black from the line of an outer wall outwards, and dark round the foot of every wall, on grid %i',
    (gridType) => {
      const layout = place(rows);
      const { past, feet } = groundAlongWalls(layout, gridType);
      const grid = { type: gridType, sizePx: 1 };
      const cellOf = (x: number, y: number) => rows[y]?.[x] ?? ' ';
      const isOut = (x: number, y: number) => cellOf(x, y) === ' ' || layout.outside![y * layout.width + x] === 1;
      const seen = { out: 0, floor: 0, wall: 0 };
      for (let y = 0; y < layout.height; y++) {
        for (let x = 0; x < layout.width; x++) {
          const from = cellCentre({ x, y }, grid);
          expect(covered(feet, { x: from.x + 0.01, y: from.y + 0.02 }), `${x},${y}`).toBe(
            cellOf(x, y) === '#' && !isOut(x, y)
          );
          if (cellOf(x, y) !== '#' || isOut(x, y)) continue;
          for (const [dx, dy] of hexSideStepsAt(isFlatTopGrid(gridType), x, y)) {
            const to = cellCentre({ x: x + dx, y: y + dy }, grid);
            const towards = { x: from.x * 0.7 + to.x * 0.3 + 0.002, y: from.y * 0.7 + to.y * 0.3 + 0.003 };
            if (isOut(x + dx, y + dy)) {
              seen.out++;
              expect(covered(past, towards), `${x},${y} out ${dx},${dy}`).toBe(true);
            } else if (cellOf(x + dx, y + dy) === '.') {
              seen.floor++;
              expect(covered(past, towards), `${x},${y} in ${dx},${dy}`).toBe(false);
            } else {
              seen.wall++;
              expect(covered(feet, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }), `${x},${y} along`).toBe(true);
            }
          }
        }
      }
      expect(Math.min(seen.out, seen.floor, seen.wall)).toBeGreaterThan(10);
    }
  );

  it('keeps the floor on the room’s side of a wall that runs along the edge of the place', () => {
    const { past } = groundAlongWalls(place(['#####', '#...#', '#...#', '#####']), GridType.HEX_HORIZONTAL);
    const grid = { type: GridType.HEX_HORIZONTAL, sizePx: 1 };
    const middle = cellCentre({ x: 2, y: 0 }, grid);

    expect(covered(past, { x: middle.x + 0.3, y: middle.y - 0.08 })).toBe(true);
    expect(covered(past, { x: middle.x + 0.3, y: middle.y + 0.08 })).toBe(false);
  });
});

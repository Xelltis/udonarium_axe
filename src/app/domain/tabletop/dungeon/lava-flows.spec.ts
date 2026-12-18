import { atmosphereById } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { layoutToBlocks } from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import { generateDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import {
  cellAt,
  DungeonCell,
  type DungeonLayout,
  DungeonRoomRole,
  roomCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { lockedCells } from '@axe/domain/tabletop/dungeon/locked-by-lever';
import { furnishedCells } from '@axe/domain/tabletop/dungeon/room-furnishing';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { describe, expect, it } from 'vitest';

const SEEDS = Array.from({ length: 24 }, (_, index) => index * 53 + 5);
const ROOM_COUNTS = [4, 8, 16, 20];

function mine(roomCount: number, seed: number, gridType = GridType.SQUARE): DungeonLayout {
  return generateDungeon({ atmosphere: 'lavaMine', roomCount, seed, gridType, trapCount: 4, lever: true });
}

function everyFloor(check: (layout: DungeonLayout) => void): void {
  for (const gridType of [GridType.SQUARE, GridType.HEX_VERTICAL]) {
    for (const roomCount of ROOM_COUNTS) for (const seed of SEEDS) check(mine(roomCount, seed, gridType));
  }
}

function isLava(layout: DungeonLayout, cell: number): boolean {
  return layout.cells[cell] === DungeonCell.Hazard;
}

/** The floor come to from the way in a step at a time across, never into the lava. */
function walkedDry(layout: DungeonLayout): Set<number> {
  const { width, height, entrance } = layout;
  const come = new Set([entrance.y * width + entrance.x]);
  for (const cell of come) {
    const [x, y] = [cell % width, Math.floor(cell / width)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const kind = cellAt(layout, nx, ny);
      if (kind !== DungeonCell.Rock && kind !== DungeonCell.Hazard) come.add(ny * width + nx);
    }
  }
  return come;
}

describe('pourLava', () => {
  it('lets lava into every place that asks for it, and bridges over it into most', () => {
    const floors = SEEDS.map((seed) => mine(16, seed));
    expect(floors.every((layout) => layout.cells.includes(DungeonCell.Hazard))).toBe(true);
    expect(floors.filter((layout) => layout.bridges?.includes(1)).length).toBeGreaterThan(SEEDS.length / 2);
  });

  it('leaves every part of the floor to be come to without a step into the lava', () => {
    everyFloor((layout) => {
      const come = walkedDry(layout);
      const missed = [...layout.cells.keys()].filter(
        (cell) => layout.cells[cell] !== DungeonCell.Rock && !isLava(layout, cell) && !come.has(cell)
      );
      expect(missed, `${layout.seed}`).toEqual([]);
    });
  });

  it('keeps out of the room the party comes into, from about the stairs, and from before every door and tunnel', () => {
    everyFloor((layout) => {
      const { width } = layout;
      const entrance = layout.rooms.filter(({ role }) => role === DungeonRoomRole.Entrance);
      expect(entrance.flatMap((room) => roomCells(layout, room)).filter((cell) => isLava(layout, cell))).toEqual([]);
      for (const { x, y } of [layout.entrance, layout.exit]) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) expect(cellAt(layout, x + dx, y + dy)).not.toBe(DungeonCell.Hazard);
        }
      }
      layout.cells.forEach((kind, cell) => {
        const isWay = kind === DungeonCell.Door || (kind === DungeonCell.Corridor && !layout.bridges?.[cell]);
        if (!isWay) return;
        const [x, y] = [cell % width, Math.floor(cell / width)];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) expect(cellAt(layout, x + dx, y + dy)).not.toBe(DungeonCell.Hazard);
        }
      });
    });
  });

  it('lays no more than about half of any room under it', () => {
    everyFloor((layout) => {
      for (const room of layout.rooms) {
        const cells = [];
        for (let y = room.y; y < room.y + room.h; y++) {
          for (let x = room.x; x < room.x + room.w; x++) {
            const kind = cellAt(layout, x, y);
            if (kind !== DungeonCell.Rock && kind !== DungeonCell.Corridor) cells.push(kind);
          }
        }
        const under = cells.filter((kind) => kind === DungeonCell.Hazard).length;
        expect(under, `${layout.seed}`).toBeLessThanOrEqual(Math.ceil(cells.length * 0.5));
      }
    });
  });

  it('lays a bridge two cells wide, nothing in the lava, and nothing on a bridge but a trap', () => {
    everyFloor((layout) => {
      const { width } = layout;
      const bridges = layout.bridges ?? new Uint8Array(layout.cells.length);
      const isDry = (cell: number): boolean =>
        layout.cells[cell] !== DungeonCell.Rock && layout.cells[cell] !== DungeonCell.Hazard;
      bridges.forEach((bridge, cell) => {
        if (!bridge) return;
        const twoByTwo = [0, -1, -width, -width - 1].some((corner) =>
          [0, 1, width, width + 1].every((step) => isDry(cell + corner + step))
        );
        expect([layout.cells[cell], twoByTwo], `${layout.seed}`).toEqual([DungeonCell.Corridor, true]);
      });
      const set = [
        ...furnishedCells(layout),
        ...lockedCells(layout),
        layout.entrance.y * width + layout.entrance.x,
        layout.exit.y * width + layout.exit.x,
      ];
      for (const cell of set) expect([isLava(layout, cell), bridges[cell]], `${layout.seed}`).toEqual([false, 0]);
      for (const { x, y } of layout.traps ?? []) expect(isLava(layout, y * width + x), `${layout.seed}`).toBe(false);
    });
  });

  it('is let into no place that does not ask for it', () => {
    for (const atmosphere of ['ossuary', 'cathedral', 'stoneDungeon'] as const) {
      for (const seed of SEEDS) {
        const layout = generateDungeon({ atmosphere, roomCount: 12, seed });
        expect([layout.cells.includes(DungeonCell.Hazard), layout.bridges]).toEqual([false, undefined]);
      }
    }
  });

  it('is painted as its kind of ground, and its bridges with the floor they are laid of', () => {
    const atmosphere = atmosphereById('lavaMine');
    const layout = SEEDS.map((seed) => mine(16, seed)).find((each) => each.bridges?.includes(1))!;
    const { paint } = layoutToBlocks(layout, atmosphere, { placeDoors: true, placeStairs: true, floorChosen: true });
    const painted = (kind: string, material?: string): Set<number> =>
      new Set(
        paint
          .filter(
            (one) =>
              one.kind === kind && (!material || (one.material?.kind === 'texture' && one.material.id === material))
          )
          .flatMap(({ rect }) =>
            Array.from(
              { length: rect.w * rect.h },
              (_, at) => (rect.y + Math.floor(at / rect.w)) * layout.width + rect.x + (at % rect.w)
            )
          )
      );
    const lava = painted('hazard');
    const planks = painted('floor', atmosphere.hazard!.bridge);
    layout.cells.forEach((kind, cell) => {
      expect(lava.has(cell)).toBe(kind === DungeonCell.Hazard);
      expect(planks.has(cell)).toBe(layout.bridges![cell] === 1);
    });
    expect(paint.filter((one) => one.kind === 'hazard').every((one) => one.hazard === 'lava')).toBe(true);
  });
});

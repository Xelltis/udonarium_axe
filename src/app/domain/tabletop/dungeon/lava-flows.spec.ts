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
import { afterAll, describe, expect, it } from 'vitest';

const SEEDS = Array.from({ length: 24 }, (_, index) => index * 53 + 5);
const ROOM_COUNTS = [4, 8, 16, 20];

/** The floors laid out so far, which the checks look over by turns rather than lay out again each. */
const floors = new Map<string, DungeonLayout>();

afterAll(() => floors.clear());

function mine(roomCount: number, seed: number, gridType = GridType.SQUARE): DungeonLayout {
  const key = `${roomCount}/${seed}/${gridType}`;
  const layout =
    floors.get(key) ??
    generateDungeon({ atmosphere: 'lavaMine', roomCount, seed, gridType, trapCount: 4, lever: true });
  floors.set(key, layout);
  return layout;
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

  describe.each(
    [GridType.SQUARE, GridType.HEX_VERTICAL].flatMap((grid) => ROOM_COUNTS.map((rooms) => [rooms, grid] as const))
  )('on a floor of %i rooms, on grid %i', (rooms, grid) => {
    const everyFloor = (check: (layout: DungeonLayout) => void): void => {
      for (const seed of SEEDS) check(mine(rooms, seed, grid));
    };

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
        const isNear = (x: number, y: number, off: number): boolean => {
          for (let dy = -off; dy <= off; dy++) {
            for (let dx = -off; dx <= off; dx++) if (cellAt(layout, x + dx, y + dy) === DungeonCell.Hazard) return true;
          }
          return false;
        };
        expect([layout.entrance, layout.exit].filter(({ x, y }) => isNear(x, y, 2))).toEqual([]);
        const ways = [...layout.cells.keys()].filter((cell) => {
          const kind = layout.cells[cell];
          return kind === DungeonCell.Door || (kind === DungeonCell.Corridor && !layout.bridges?.[cell]);
        });
        const burnt = ways.filter((cell) => isNear(cell % width, Math.floor(cell / width), 1));
        expect(burnt, `${layout.seed}`).toEqual([]);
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
        const narrow = [...bridges.keys()].filter((cell) => {
          if (!bridges[cell]) return false;
          const isWide = [0, -1, -width, -width - 1].some((corner) =>
            [0, 1, width, width + 1].every((step) => isDry(cell + corner + step))
          );
          return !isWide || layout.cells[cell] !== DungeonCell.Corridor;
        });
        expect(narrow, `${layout.seed}`).toEqual([]);
        const set = [
          ...furnishedCells(layout),
          ...lockedCells(layout),
          layout.entrance.y * width + layout.entrance.x,
          layout.exit.y * width + layout.exit.x,
        ];
        expect(
          set.filter((cell) => isLava(layout, cell) || bridges[cell] !== 0),
          `${layout.seed}`
        ).toEqual([]);
        const traps = (layout.traps ?? []).filter(({ x, y }) => isLava(layout, y * width + x));
        expect(traps, `${layout.seed}`).toEqual([]);
      });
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
    const cells = [...layout.cells.keys()];
    expect([...lava].sort((a, b) => a - b)).toEqual(cells.filter((cell) => isLava(layout, cell)));
    expect([...planks].sort((a, b) => a - b)).toEqual(cells.filter((cell) => layout.bridges![cell] === 1));
    expect(paint.filter((one) => one.kind === 'hazard').every((one) => one.hazard === 'lava')).toBe(true);
  });
});

import { seededRandom } from '@axe/core/util/seeded-random';
import {
  cellAt,
  countOpenCells,
  DungeonCell,
  type DungeonLayout,
  type DungeonRect,
  reachableCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { generateHalls } from '@axe/domain/tabletop/dungeon/halls';
import { archesAcross, buriedRock } from '@axe/domain/tabletop/dungeon/masonry';

const SEEDS = Array.from({ length: 40 }, (_, index) => index * 37 + 1);
const ROOM_COUNTS = [3, 5, 8, 14, 20];

/** The floors laid out so far, which the checks look over by turns rather than lay out again each. */
const floors = new Map<string, DungeonLayout>();

afterAll(() => floors.clear());

/** A floor of halls laid out on the board a dungeon of this many rooms is given. */
function laidOut(roomCount: number, seed: number): DungeonLayout {
  const board = { width: Math.round(21 + roomCount * 1.4), height: Math.round(15 + roomCount * 1.1) };
  return generateHalls({ ...board, roomCount, seed }, seededRandom(seed));
}

function halls(roomCount: number, seed: number): DungeonLayout {
  const key = `${roomCount}/${seed}`;
  const layout = floors.get(key) ?? laidOut(roomCount, seed);
  floors.set(key, layout);
  return layout;
}

function everyFloor(check: (layout: DungeonLayout, roomCount: number) => void): void {
  for (const roomCount of ROOM_COUNTS) for (const seed of SEEDS) check(halls(roomCount, seed), roomCount);
}

function cellsOf(rect: DungeonRect): [number, number][] {
  return Array.from({ length: rect.w * rect.h }, (_, at) => [rect.x + (at % rect.w), rect.y + Math.floor(at / rect.w)]);
}

describe('generateHalls()', () => {
  it('digs as many rooms as it is asked for, every one of them reached on foot from the way in', () => {
    everyFloor((layout, roomCount) => {
      expect(layout.rooms).toHaveLength(roomCount);
      expect(reachableCells(layout, layout.entrance).size).toBe(countOpenCells(layout));
    });
  });

  it('stands every wall on an even line, with rooms of odd sides between', () => {
    everyFloor((layout) => {
      for (const room of layout.rooms) {
        expect([room.x % 2, room.y % 2, room.w % 2, room.h % 2]).toEqual([1, 1, 1, 1]);
        expect(room.w * room.h).toBeGreaterThanOrEqual(9);
      }
    });
  });

  it('opens rooms straight into one another, digging nothing but rooms and the ways between them', () => {
    everyFloor((layout) => {
      const meant = [
        ...layout.rooms,
        ...(layout.arches ?? []),
        ...layout.doors.map((door) => ({ x: door.x, y: door.y, w: 1, h: 1 })),
      ];
      const dug = new Set(meant.flatMap(cellsOf).map(([x, y]) => y * layout.width + x));
      const more = [...layout.cells.keys()].filter((cell) => layout.cells[cell] !== DungeonCell.Rock && !dug.has(cell));
      expect(more).toEqual([]);
    });
  });

  it('raises four piers in each great hall, each standing clear of the walls, one or two of them broken off', () => {
    everyFloor((layout) => {
      const great = layout.rooms.filter((room) => room.w === 9 && room.h === 9);
      const piered = great.filter((room) =>
        [
          [2, 2],
          [6, 2],
          [2, 6],
          [6, 6],
        ].every(([dx, dy]) => cellAt(layout, room.x + dx, room.y + dy) === DungeonCell.Rock)
      );
      expect(piered.length).toBeGreaterThanOrEqual(1);
      for (const room of piered) {
        const piers = (layout.stones ?? []).filter(
          ({ x, y, look }) =>
            (look === 'pier' || look === 'stump') &&
            x >= room.x &&
            y >= room.y &&
            x < room.x + room.w &&
            y < room.y + room.h
        );
        const broken = piers.filter(({ look }) => look === 'stump').length;
        expect(piers).toHaveLength(4);
        expect([1, 2]).toContain(broken);
        expect(piers.find(({ x, y }) => x === room.x + 6 && y === room.y + 6)?.look).toBe('pier');
      }
    });
  });

  it('carries every arch over open floor between two walls or piers, from one room into another', () => {
    everyFloor((layout) => {
      for (const arch of layout.arches ?? []) {
        for (const [x, y] of cellsOf(arch)) expect(cellAt(layout, x, y)).toBe(DungeonCell.Corridor);
        const runsAcross = arch.w >= arch.h && cellAt(layout, arch.x - 1, arch.y) === DungeonCell.Rock;
        const [before, after] = runsAcross
          ? [cellAt(layout, arch.x - 1, arch.y), cellAt(layout, arch.x + arch.w, arch.y)]
          : [cellAt(layout, arch.x, arch.y - 1), cellAt(layout, arch.x, arch.y + arch.h)];
        expect([before, after]).toEqual([DungeonCell.Rock, DungeonCell.Rock]);
      }
    });
  });

  it('hangs each door in a wall between two rooms', () => {
    everyFloor((layout) => {
      for (const door of layout.doors) {
        expect(door.rooms).toHaveLength(2);
        expect(cellAt(layout, door.x, door.y)).toBe(DungeonCell.Door);
      }
    });
  });

  it('gives a look only to stone that stands', () => {
    everyFloor((layout) => {
      for (const { x, y } of layout.stones ?? []) expect(cellAt(layout, x, y)).toBe(DungeonCell.Rock);
    });
  });

  it('has walls fallen in and walls seen through on every floor of some size, more the more rooms there are', () => {
    everyFloor((layout, roomCount) => {
      if (roomCount < 8) return;
      const count = (...looks: string[]) => (layout.stones ?? []).filter(({ look }) => looks.includes(look)).length;

      expect(count('ruin')).toBeGreaterThanOrEqual(roomCount < 14 ? 1 : Math.floor(roomCount / 5));
      expect(count('window', 'grate')).toBeGreaterThanOrEqual(1);
    });
  });

  it('opens a wall to be seen through between two rooms, and leaves what bars a parted room as it is', () => {
    everyFloor((layout) => {
      const seen = new Set<string>();
      for (const { x, y, look } of layout.stones ?? []) {
        expect(seen).not.toContain(`${x},${y}`);
        seen.add(`${x},${y}`);
        if (look !== 'ruin' && look !== 'window') continue;
        const across = [
          [cellAt(layout, x - 1, y), cellAt(layout, x + 1, y)],
          [cellAt(layout, x, y - 1), cellAt(layout, x, y + 1)],
        ];
        expect(across.some((sides) => sides.every((cell) => cell === DungeonCell.Room))).toBe(true);
      }
    });
  });

  it('opens more than one way round oftener than not once there are many rooms', () => {
    const looped = SEEDS.filter((seed) => {
      const layout = halls(14, seed);
      return layout.links.length > layout.rooms.length - 1;
    });
    expect(looped.length).toBeGreaterThan(SEEDS.length / 2);
  });

  it('keeps no more of the board than the place takes up', () => {
    everyFloor((layout) => {
      expect(Math.min(...layout.rooms.map((room) => room.x))).toBe(1);
      expect(Math.min(...layout.rooms.map((room) => room.y))).toBe(1);
      expect(Math.max(...layout.rooms.map((room) => room.x + room.w))).toBe(layout.width - 1);
      expect(Math.max(...layout.rooms.map((room) => room.y + room.h))).toBe(layout.height - 1);
      expect(layout.cells).toHaveLength(layout.width * layout.height);
    });
  });

  it('digs the same floor again for the same seed, and another for another', () => {
    expect(laidOut(12, 4)).toEqual(laidOut(12, 4));
    expect(laidOut(12, 4).cells).not.toEqual(laidOut(12, 5).cells);
  });
});

describe('archesAcross()', () => {
  it('fills a run of wall with arches of one to three cells, a pier between each and the next', () => {
    for (let length = 1; length <= 11; length++) {
      const spans = archesAcross(length);
      expect(spans.reduce((sum, span) => sum + span, spans.length - 1)).toBe(length);
      for (const span of spans) {
        expect(span).toBeGreaterThanOrEqual(1);
        expect(span).toBeLessThanOrEqual(3);
      }
    }
    expect(archesAcross(5)).toEqual([2, 2]);
    expect(archesAcross(7)).toEqual([3, 3]);
  });
});

describe('buriedRock()', () => {
  it('marks the stone nothing of the place touches, even at a corner, and no other', () => {
    const cells = new Uint8Array(25).fill(DungeonCell.Rock);
    cells[6] = DungeonCell.Room;

    const buried = buriedRock({ width: 5, height: 5, cells });

    const marked = [...buried].flatMap((value, index) => (value ? [index] : []));
    expect(marked).toEqual([3, 4, 8, 9, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
  });
});

import { generateDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import {
  cellAt,
  DungeonCell,
  type DungeonFurnishing,
  type DungeonLayout,
  type DungeonRoom,
  DungeonRoomRole,
  isOpenCell,
  roomCells,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { lockByLever, lockedCells } from '@axe/domain/tabletop/dungeon/locked-by-lever';
import { furnishedCells, FURNISHING_SHAPES } from '@axe/domain/tabletop/dungeon/room-furnishing';

const SEEDS = Array.from({ length: 24 }, (_, at) => at + 1);

function floorOf(seed: number, lever = true): DungeonLayout {
  return generateDungeon({ atmosphere: 'cathedral', roomCount: 16, seed, lever });
}

function leversOf({ furnishings = [] }: DungeonLayout): DungeonFurnishing[] {
  return furnishings.filter(({ piece }) => piece === 'lever');
}

/** The cells somebody comes to from the way in, round the furniture and over what lies on the floor, with some of them shut. */
function walkedFrom(layout: DungeonLayout, shut: readonly number[]): Set<number> {
  const { width, entrance, mouth, furnishings = [] } = layout;
  const inTheWay = furnishings.filter(({ piece }) => !FURNISHING_SHAPES[piece].floor);
  const stopped = new Set([...shut, ...furnishedCells({ ...layout, furnishings: inTheWay })]);
  const start = mouth ?? entrance;
  const come = new Set([start.y * width + start.x]);
  for (const cell of come) {
    for (const [dx, dy] of [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((across) => [across, down]))) {
      const [x, y] = [(cell % width) + dx, Math.floor(cell / width) + dy];
      if (isOpenCell(cellAt(layout, x, y)) && !stopped.has(y * width + x)) come.add(y * width + x);
    }
  }
  return come;
}

/**
 * Lays a floor out as it is drawn: `#` rock, `:` a corridor, `+` a door, `~` dangerous ground and anything else the floor of a room, `<`
 * where the party comes in and `>` where it goes down. A room is given by its corner, its size and its role.
 */
function drawn(
  rows: readonly string[],
  rooms: readonly (readonly [x: number, y: number, w: number, h: number, role?: DungeonRoom['role']])[],
  furnishings: DungeonFurnishing[] = []
): DungeonLayout {
  const cells = rows.flatMap((row) => [...row]);
  const width = rows[0].length;
  const spot = (mark: string) => ({ x: cells.indexOf(mark) % width, y: Math.floor(cells.indexOf(mark) / width) });
  const kinds: Readonly<Record<string, number>> = {
    '#': DungeonCell.Rock,
    ':': DungeonCell.Corridor,
    '+': DungeonCell.Door,
    '~': DungeonCell.Hazard,
  };
  const isBeside = (at: number, [x, y, w, h]: (typeof rooms)[number]): boolean => {
    const [col, row] = [at % width, Math.floor(at / width)];
    return col >= x - 1 && col <= x + w && row >= y - 1 && row <= y + h;
  };
  const doors = cells.flatMap((mark, at) => {
    const served = rooms.flatMap((room, index) => (isBeside(at, room) ? [index] : []));
    return mark === '+' ? [{ x: at % width, y: Math.floor(at / width), rooms: served, locked: true }] : [];
  });
  return {
    width,
    height: rows.length,
    cells: Uint8Array.from(cells, (mark) => kinds[mark] ?? DungeonCell.Room),
    rooms: rooms.map(([x, y, w, h, role = DungeonRoomRole.Chamber], index) => ({ index, x, y, w, h, role })),
    doors,
    doorLeaves: doors.map((door) => ({ ...door, w: 1, h: 1, across: 'x', hidden: false }) as never),
    links: [],
    entrance: spot('<'),
    exit: spot('>'),
    mouth: null,
    keyRoomIndex: 0,
    furnishings,
    seed: 1,
  };
}

function chestAt(x: number, y: number): DungeonFurnishing {
  return { piece: 'treasureChest', x, y, w: 1, h: 1, spin: 0 };
}

/** How many steps there are between two cells, round the furniture and through every door. */
function stepsBetween(layout: DungeonLayout, from: number, to: number): number {
  const { width } = layout;
  const inTheWay = (layout.furnishings ?? []).filter(({ piece }) => !FURNISHING_SHAPES[piece].floor);
  const stopped = new Set(furnishedCells({ ...layout, furnishings: inTheWay }));
  const steps = new Map([[from, 0]]);
  for (const [cell, far] of steps) {
    for (const [dx, dy] of [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((across) => [across, down]))) {
      const [x, y] = [(cell % width) + dx, Math.floor(cell / width) + dy];
      const next = y * width + x;
      if (next === to) return far + 1;
      if (isOpenCell(cellAt(layout, x, y)) && !stopped.has(next) && !steps.has(next)) steps.set(next, far + 1);
    }
  }
  return Infinity;
}

describe('lockByLever', () => {
  const floors = SEEDS.map((seed) => floorOf(seed));

  it('locks a room off the way on every floor, with one lever to open it', () => {
    for (const layout of floors) {
      expect(leversOf(layout)).toHaveLength(1);
      expect(lockedCells(layout).length).toBeGreaterThan(0);
      expect(layout.keyRoomIndex).toBe(-1);
    }
  });

  it('shuts nobody off from the lever, the stairs or any other room', () => {
    for (const layout of floors) {
      const { width, exit } = layout;
      const shut = lockedCells(layout);
      const come = walkedFrom(layout, shut);
      const [lever] = leversOf(layout);
      const isByLever = [...come].some(
        (cell) => Math.abs((cell % width) - lever.x) <= 1 && Math.abs(Math.floor(cell / width) - lever.y) <= 1
      );
      expect(isByLever).toBe(true);
      expect(come.has(exit.y * width + exit.x)).toBe(true);
      const cutOff = [...walkedFrom(layout, [])].filter((cell) => !come.has(cell) && !shut.includes(cell));
      const locked = layout.rooms.filter((room) => roomCells(layout, room).some((cell) => cutOff.includes(cell)));
      expect(locked).toHaveLength(1);
      expect([DungeonRoomRole.Entrance, DungeonRoomRole.Boss]).not.toContain(locked[0].role);
      expect(cutOff.every((cell) => roomCells(layout, locked[0]).includes(cell))).toBe(true);
    }
  });

  it('keeps the lever out of the room it opens, with its back to a wall and no way through beside it', () => {
    for (const layout of floors) {
      const [{ x, y, facing = 0 }] = leversOf(layout);
      const [behind] = { 0: [[0, -1]], 90: [[1, 0]], 180: [[0, 1]], 270: [[-1, 0]] }[facing]!;
      expect(cellAt(layout, x + behind[0], y + behind[1])).toBe(DungeonCell.Rock);
      const about = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => cellAt(layout, x + dx, y + dy)));
      expect(about).not.toContain(DungeonCell.Door);
      expect(about).not.toContain(DungeonCell.Corridor);
    }
  });

  it('stands the lever a walk away from the door, by a wall that is across from whoever looks on', () => {
    for (const layout of floors) {
      const [{ x, y, facing = 0 }] = leversOf(layout);
      const [door] = lockedCells(layout);
      const apart = Math.max(Math.abs((door % layout.width) - x), Math.abs(Math.floor(door / layout.width) - y));
      const steps = stepsBetween(layout, door, y * layout.width + x);
      expect(steps).toBeGreaterThanOrEqual(Math.max(12, apart));
      expect([0, 270]).toContain(facing);
    }
  });

  it('locks neither the way in nor the way down, nor a room no door leads to, whatever is in them', () => {
    const rows = [
      '#################',
      '#....#.....#....#',
      '#<...+.....+..>.#',
      '#....#.....#....#',
      '########+########',
      '#####.......#####',
      '#####.......#####',
      '#################',
    ];
    const [way, hall, down, side] = [
      [1, 1, 4, 3, DungeonRoomRole.Entrance],
      [6, 1, 5, 3],
      [12, 1, 4, 3, DungeonRoomRole.Boss],
      [5, 5, 7, 2],
    ] as const;
    const floor = drawn(rows, [way, hall, down, side], [chestAt(15, 1)]);
    lockByLever(floor, () => 0);
    expect(lockedCells(floor)).toEqual([4 * 17 + 8]);
    expect(floor.doors.map(({ locked }) => locked)).toEqual([false, false, true]);

    const walledUp = rows.map((row, at) => (at === 4 ? '#'.repeat(17) : row));
    const open = drawn(walledUp, [way, hall, down, side], [chestAt(15, 1), chestAt(6, 5)]);
    lockByLever(open, () => 0);
    expect([lockedCells(open), leversOf(open)]).toEqual([[], []]);
  });

  it('takes no way across dangerous ground for a way into a room', () => {
    const rows = [
      '#################',
      '#....#.....#....#',
      '#<...+.....+..>.#',
      '#....#.....#....#',
      '########+####~###',
      '#####.......~####',
      '#####.......#####',
      '#################',
    ];
    const rooms = [
      [1, 1, 4, 3, DungeonRoomRole.Entrance],
      [6, 1, 5, 3],
      [12, 1, 4, 3, DungeonRoomRole.Boss],
      [5, 5, 7, 2],
    ] as const;
    const floor = drawn(rows, rooms);
    lockByLever(floor, () => 0);
    expect(lockedCells(floor)).toEqual([4 * 17 + 8]);
    expect(leversOf(floor)).toHaveLength(1);
  });

  it('takes what only lies on the floor for no bar to a way', () => {
    const drawing: DungeonFurnishing = { piece: 'magicCircle', x: 6, y: 2, w: 1, h: 1, spin: 0 };
    const floor = drawn(
      [
        '######################',
        '#....####.......#....#',
        '#<...+:::.......+..>.#',
        '#....####.......#....#',
        '############+#########',
        '#########.......######',
        '######################',
      ],
      [
        [1, 1, 4, 3, DungeonRoomRole.Entrance],
        [9, 1, 7, 3],
        [17, 1, 4, 3, DungeonRoomRole.Boss],
        [9, 5, 7, 1],
      ],
      [drawing]
    );
    lockByLever(floor, () => 0);
    expect(lockedCells(floor)).toEqual([4 * 22 + 12]);
    expect(leversOf(floor)).toHaveLength(1);
  });

  it('locks nothing where a lever would stand in a way through', () => {
    const floor = drawn(
      [
        '####################',
        '#....#########.....#',
        '#<...+........+..>.#',
        '#....####+####.....#',
        '######.......#######',
        '####################',
      ],
      [
        [1, 1, 4, 3, DungeonRoomRole.Entrance],
        [6, 2, 8, 1],
        [15, 1, 5, 3, DungeonRoomRole.Boss],
        [6, 4, 7, 1],
      ]
    );
    lockByLever(floor, () => 0);
    expect([lockedCells(floor), leversOf(floor)]).toEqual([[], []]);
  });

  it('picks a room with something in it to open where there is one', () => {
    const worth = ['treasureChest', 'sarcophagus', 'wardrobe', 'bookshelf'];
    const rich = floors.filter((layout) => {
      const come = walkedFrom(layout, lockedCells(layout));
      return (layout.furnishings ?? []).some(({ piece, x, y, w, h }) => {
        const about = Array.from({ length: (w + 2) * (h + 2) }, (_, at) => [
          x - 1 + (at % (w + 2)),
          y - 1 + Math.floor(at / (w + 2)),
        ]);
        return worth.includes(piece) && about.every(([col, row]) => !come.has(row * layout.width + col));
      });
    });
    expect(rich.length).toBeGreaterThan(floors.length * 0.9);
  });

  it('leaves a floor nobody asked a lever for as it was, and lays the same floor out of the same seed', () => {
    const plain = floorOf(3, false);
    expect(leversOf(plain)).toEqual([]);
    expect(plain.keyRoomIndex).toBeGreaterThanOrEqual(0);
    const { furnishings, doorLeaves } = floorOf(3);
    expect(furnishings?.slice(0, -1)).toEqual(plain.furnishings);
    expect(doorLeaves.map(({ x, y }) => [x, y])).toEqual(plain.doorLeaves.map(({ x, y }) => [x, y]));
    expect(floorOf(3)).toEqual(floorOf(3));
  });
});

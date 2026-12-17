import type { AdventureZone } from '@axe/domain/adventure/adventure-zone';
import { cellsTooNear } from '@axe/domain/adventure/bands-apart';
import { roundSees } from '@axe/domain/adventure/patrol';
import {
  type BattleGround,
  feetBetween,
  footprintOf,
  GROUND,
  groundIs,
  hasLine,
  hasRoom,
  reachOf,
} from '@axe/domain/rules5e/battle-ground';
import { budgetOf, type EncounterGrade, pickEncounter } from '@axe/domain/rules5e/encounter';
import { CELLS_OF_SIZE, type Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import {
  type DungeonLayout,
  type DungeonRoom,
  DungeonRoomRole,
  roomCells,
  roomCenter,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';

/** What a band is about before anybody disturbs it: asleep, keeping to its room, or walking its round. */
export const BAND_MOODS = ['asleep', 'guard', 'patrol'] as const;
export type BandMood = (typeof BAND_MOODS)[number];

/** The feet across which a creature makes out another that is in the light. */
export const SIGHT_FEET = 60;

/** One of a band as it is set out: what it is, and the cell of its top left corner. */
export interface PlannedFoe {
  readonly creature: Creature;
  readonly at: number;
  readonly span: number;
}

/** A band of foes of one room, set out together and fought together. */
export interface PlannedBand {
  /** The room it is set out in, by its place among the rooms. */
  readonly room: number;
  readonly mood: BandMood;
  /** Whether it is the one the floor is kept by. */
  readonly boss: boolean;
  readonly foes: readonly PlannedFoe[];
}

/** What the bands of a floor are planned from. */
export interface BandsWanted {
  readonly layout: DungeonLayout;
  readonly ground: BattleGround;
  readonly zone: AdventureZone;
  readonly monsters: readonly Creature[];
  /** The levels of the party. */
  readonly levels: readonly number[];
  readonly grade: EncounterGrade;
  /** The cells the party comes in on, out of whose sight every foe is set. */
  readonly start: readonly number[];
  readonly draw: Draw;
}

/** The share of the rooms somebody is met in, where they can all be kept apart. */
const MET_SHARE = 0.4;
/** The most of a band there is room for, however big the room. */
const MOST_FOES = 8;
/** The cells of a room one of a band wants about it. */
const CELLS_A_FOE = 4;
/** The fewest cells a band is set out on. */
const FEWEST_CELLS = 4;
/** The cells past its room a creature has to be able to get to, to be met there at all. */
const WAY_OUT_CELLS = 6;

/** How hard the fights of a floor are, by how hard it is asked to be: most of them, the one that stands out, and the last. */
const GRADES: Readonly<
  Record<
    EncounterGrade,
    { readonly usual: EncounterGrade; readonly hard: EncounterGrade; readonly boss: EncounterGrade }
  >
> = {
  low: { usual: 'low', hard: 'moderate', boss: 'moderate' },
  moderate: { usual: 'moderate', hard: 'high', boss: 'high' },
  high: { usual: 'high', hard: 'high', boss: 'high' },
};

/** How hard the hardest fight is of a floor asked to be so hard. */
export function hardestOf(grade: EncounterGrade): EncounterGrade {
  return GRADES[grade].boss;
}

interface RoomForFoes {
  readonly room: DungeonRoom;
  readonly cells: readonly number[];
  /** Whether the party sees into it from where it comes in. */
  readonly seen: boolean;
}

/**
 * Sets out the foes of a floor, a band to a room, each worth as much as a fight is meant to be.
 *
 * Four rooms in ten have somebody in them, or fewer where there is no keeping so many apart: a band is neither
 * near another nor in sight of it. The deepest has the one that keeps the floor, the treasure is guarded before
 * any of the rest, and one of those is harder than the others. Nobody stands where the party sees them from where
 * it comes in, unless asleep in a room that is seen all over, nor on a stair, nor where the party cannot come to
 * them, as in a room locked off, nor in a room they are too big to have come into; and nobody walks a round that
 * would take them into sight of it. The same draws set out the same foes.
 */
export function planBands(wanted: BandsWanted): PlannedBand[] {
  const { layout, levels, draw } = wanted;
  if (levels.length < 1) return [];
  const { feet } = reachOf(wanted.ground, { at: wanted.start[0], span: 1, opens: true }, Infinity);
  const rooms = layout.rooms
    .filter((room) => room.role !== DungeonRoomRole.Entrance)
    .map((room) => roomForFoes(wanted, room, (cell) => feet[cell] < Infinity))
    .filter(({ cells }) => cells.length >= FEWEST_CELLS);
  const grades = GRADES[wanted.grade];
  const most = Math.max(1, Math.round(layout.rooms.length * MET_SHARE));
  const hard = 1 + Math.floor(draw() * (most - 1));
  const bands: PlannedBand[] = [];
  const crowded = new Set<number>();
  for (const { room, cells, seen } of inTurn(rooms, draw)) {
    if (bands.length >= most) break;
    const where = { room, seen, cells: cells.filter((cell) => !crowded.has(cell)) };
    if (where.cells.length < FEWEST_CELLS) continue;
    const boss = room.role === DungeonRoomRole.Boss;
    const grade = boss ? grades.boss : bands.length === hard ? grades.hard : grades.usual;
    const stands = standsBySpan(wanted.ground, where.cells, roomCells(wanted.layout, room));
    const band = pickEncounter(
      wanted.monsters,
      {
        budget: budgetOf(levels, grade),
        levels,
        types: wanted.zone.types,
        also: wanted.zone.also,
        span: Math.max(...stands.keys()),
        most: Math.min(MOST_FOES, Math.max(1, Math.floor(where.cells.length / CELLS_A_FOE))),
        boss,
      },
      draw
    );
    const foes = setOut(wanted.ground, where, stands, band, boss, draw);
    if (foes.length < 1) continue;
    const mood = moodOf(where, () => roundSees(wanted.ground, foes[0].at, wanted.start), draw);
    bands.push({ room: room.index, mood, boss, foes });
    const about = cellsTooNear(
      wanted.ground,
      foes.map(({ at }) => at)
    );
    for (const cell of about) crowded.add(cell);
  }
  return bands;
}

/**
 * The cells of a room somebody may be set out on, of those the party comes to: clear of the doorways where there
 * are enough of those, and for the one that keeps the floor, in sight of the way in where it has no others.
 */
function roomForFoes(
  { layout, ground, start }: BandsWanted,
  room: DungeonRoom,
  isCome: (cell: number) => boolean
): RoomForFoes {
  const { grid } = ground;
  const stairs = [layout.entrance, layout.exit].map(({ x, y }) => y * layout.width + x);
  const isSeen = (cell: number): boolean =>
    start.some((from) => {
      const there = { at: cell, span: 1 };
      const here = { at: from, span: 1 };
      return feetBetween(grid, here, there) <= SIGHT_FEET && hasLine(ground, here, there);
    });
  const isBesideDoor = (cell: number): boolean =>
    [cell - 1, cell + 1, cell - grid.cols, cell + grid.cols].some((beside) => groundIs(ground, beside, GROUND.door));
  const free = roomCells(layout, room).filter(
    (cell) => isCome(cell) && hasRoom(ground, { at: cell, span: 1 }) && !stairs.includes(cell)
  );
  const unseen = free.filter((cell) => !isSeen(cell));
  const clear = unseen.filter((cell) => !isBesideDoor(cell));
  if (clear.length >= FEWEST_CELLS) return { room, cells: clear, seen: false };
  if (unseen.length >= FEWEST_CELLS || room.role !== DungeonRoomRole.Boss) return { room, cells: unseen, seen: false };
  return { room, cells: free, seen: true };
}

/** The rooms in the turn somebody is set out in them: the one that keeps the floor, the treasure's, and the rest anyhow. */
function inTurn(rooms: readonly RoomForFoes[], draw: Draw): RoomForFoes[] {
  const rest = [...rooms];
  const turns: RoomForFoes[] = [];
  for (const role of [DungeonRoomRole.Boss, DungeonRoomRole.Treasure]) {
    const at = rest.findIndex(({ room }) => room.role === role);
    if (at >= 0) turns.push(...rest.splice(at, 1));
  }
  while (rest.length > 0) turns.push(...rest.splice(Math.floor(draw() * rest.length), 1));
  return turns;
}

/**
 * Where creatures of each size could have come to stand on some cells of a room by one of its ways in, by how many
 * cells across they are.
 */
function standsBySpan(
  ground: BattleGround,
  cells: readonly number[],
  room: readonly number[]
): ReadonlyMap<number, ReadonlySet<number>> {
  const within = new Set(cells);
  const inside = new Set(room);
  const stands = new Map<number, ReadonlySet<number>>([[1, within]]);
  for (const span of [2, 3]) {
    const fits = new Set(
      cells.filter(
        (at) =>
          hasRoom(ground, { at, span }) && footprintOf(ground.grid, { at, span }).every((cell) => within.has(cell))
      )
    );
    const open = new Set<number>();
    while (fits.size > 0) {
      const [at] = fits;
      const { feet } = reachOf(ground, { at, span, opens: true }, Infinity);
      const reached = [...fits].filter((cell) => feet[cell] < Infinity);
      let past = 0;
      for (let cell = 0; cell < feet.length && past < WAY_OUT_CELLS; cell++) {
        if (feet[cell] < Infinity && !inside.has(cell)) past++;
      }
      for (const cell of reached) {
        fits.delete(cell);
        if (past >= WAY_OUT_CELLS) open.add(cell);
      }
    }
    if (open.size < 1) break;
    stands.set(span, open);
  }
  return stands;
}

/** Stands a band about one spot of a room, the biggest first, each as near the spot as there is room for it. */
function setOut(
  ground: BattleGround,
  { room, cells }: RoomForFoes,
  stands: ReadonlyMap<number, ReadonlySet<number>>,
  band: readonly Creature[],
  boss: boolean,
  draw: Draw
): PlannedFoe[] {
  const { cols } = ground.grid;
  const free = new Set(cells);
  const middle = roomCenter(room);
  const spot = boss
    ? { col: middle.x, row: middle.y }
    : ((cell: number) => ({ col: cell % cols, row: Math.floor(cell / cols) }))(
        cells[Math.floor(draw() * cells.length)]
      );
  const foes: PlannedFoe[] = [];
  const bySize = [...band].sort((a, b) => CELLS_OF_SIZE[b.size] - CELLS_OF_SIZE[a.size]);
  for (const creature of bySize) {
    const span = CELLS_OF_SIZE[creature.size];
    let best = -1;
    let least = Infinity;
    for (const at of stands.get(span) ?? []) {
      if (!footprintOf(ground.grid, { at, span }).every((cell) => free.has(cell))) continue;
      const col = (at % cols) + (span - 1) / 2;
      const row = Math.floor(at / cols) + (span - 1) / 2;
      const crowded = foes.some((foe) => feetBetween(ground.grid, foe, { at, span }) <= 5) ? 1 : 0;
      const weight = Math.hypot(col - spot.col, row - spot.row) + crowded + draw() * 1.5;
      if (weight < least) [least, best] = [weight, at];
    }
    if (best < 0) continue;
    for (const cell of footprintOf(ground.grid, { at: best, span })) free.delete(cell);
    foes.push({ creature, at: best, span });
  }
  return foes;
}

function moodOf({ room, seen }: RoomForFoes, wouldSeeTheWayIn: () => boolean, draw: Draw): BandMood {
  const roll = draw();
  if (seen) return 'asleep';
  if (room.role === DungeonRoomRole.Boss || room.role === DungeonRoomRole.Treasure) return 'guard';
  if (roll < 0.35) return 'asleep';
  return roll < 0.6 && !wouldSeeTheWayIn() ? 'patrol' : 'guard';
}

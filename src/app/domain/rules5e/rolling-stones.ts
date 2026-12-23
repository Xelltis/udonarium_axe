import { initiativeAt } from '@axe/domain/rules5e/acting-twice';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isStillCreature } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  FEET_A_CELL,
  footprintOf,
  GROUND,
  groundIs,
  isEthereal,
} from '@axe/domain/rules5e/battle-ground';
import { askSaves } from '@axe/domain/rules5e/harm';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import {
  forceOf,
  isRolling,
  STONE_FEET,
  STONE_HIGH,
  STONE_INITIATIVE,
  STONE_SLOWED_FEET,
  STONE_SPAN,
} from '@axe/domain/rules5e/snare-rules';
import { calledSnare, isOffFloor, type Snare, standInFor, tierWithin } from '@axe/domain/rules5e/snares';

/** The great stone of a trap that rolls, once it is let go: it has a turn of its own in the order of the fight. */
export interface StoneRolling {
  /** The upper left of the cells it takes up. */
  readonly at: number;
  /** The way it rolls, in columns and rows a step. */
  readonly step: readonly [number, number];
  /** How far it still rolls on a turn, in feet: none any more, once it has come to rest. */
  readonly feet: number;
  /** What it rolled for whose turn it is. */
  readonly initiative: number;
  /** What was knocked off it, of the hit points the newer rules give it. */
  readonly lost?: number;
}

/** A trap with a stone out of it. */
type WithStone = Snare & { rolling: StoneRolling };

/** The stones rolling about, each with the trap it came out of. */
export function stonesRolling({ snares = [] }: Pick<Battle, 'snares'>): WithStone[] {
  return snares.filter((snare): snare is WithStone => isRolling(snare));
}

/** The cells a stone takes up, or none where a trap has let go of none. */
export function cellsOfStone({ grid }: BattleGround, { rolling }: Snare): number[] {
  return rolling ? footprintOf(grid, { at: rolling.at, span: STONE_SPAN }) : [];
}

/** The cells of the stones that roll, which one crosses slowly. */
export function cellsUnderStones(battle: Battle): number[] {
  return stonesRolling(battle).flatMap((snare) => cellsOfStone(battle.ground, snare));
}

/** The cells the stones that roll take up now and come over with their next turn. */
export function cellsAhead(battle: Battle): Set<number> {
  const { ground } = battle;
  return new Set(
    stonesRolling(battle).flatMap(({ rolling: { at, step, feet } }) => {
      const cells = footprintOf(ground.grid, { at, span: STONE_SPAN });
      for (let left = feet, next = nextOf(ground, at, step); left >= FEET_A_CELL && next !== undefined;) {
        cells.push(...footprintOf(ground.grid, { at: next, span: STONE_SPAN }));
        left -= FEET_A_CELL;
        next = nextOf(ground, next, step);
      }
      return cells;
    })
  );
}

/**
 * Lets the stone of a trap go: it drops out of the trapdoor on whoever is under that, and rolls for its place in the
 * order of the fight along with everybody about.
 */
export function releaseStone(battle: Battle, snare: Snare, draw: Draw): Beat[] {
  const { grid } = battle.ground;
  const plate = snare.cells[0];
  const at = withinGrid(battle.ground, snare.from ?? plate);
  const initiative = rollDie(20, draw) + STONE_INITIATIVE;
  snare.rolling = { at, step: wayFrom(battle.ground, at, plate), feet: STONE_FEET, initiative };
  return [
    { is: 'rolls', who: snare.id, name: calledSnare(snare.kind), way: [at], span: STONE_SPAN, initiative },
    ...runOver(battle, snare, caughtUnder(battle, footprintOf(grid, { at, span: STONE_SPAN })), draw),
  ];
}

/**
 * Has the stones roll whose turn comes between that of one and that of the next in an order of those who act, or as the
 * round is over between the two: each as far as it goes on a turn, or up to the wall or the shut door it stops at.
 * Whoever has the same number has its turn first.
 */
export function rollStonesBetween(
  battle: Battle,
  order: readonly string[],
  after: string,
  next: string,
  draw: Draw
): Beat[] {
  const [from, to] = [order.indexOf(after), order.indexOf(next)];
  return stonesRolling(battle).flatMap((snare) => {
    const place = placeOf(battle, order, snare.rolling.initiative);
    const isDue = to > from ? place === to : place === to || place === order.length;
    return isDue ? rollOn(battle, snare, draw) : [];
  });
}

/** How many in the order of a fight have their turn before what has some initiative. */
function placeOf(battle: Battle, order: readonly string[], initiative: number): number {
  const at = order.findIndex((place) => (initiativeAt(battle.fighters, place) ?? initiative) < initiative);
  return at < 0 ? order.length : at;
}

/** Rolls a stone on as far as it goes on a turn, over whoever is in its way. */
function rollOn(battle: Battle, snare: WithStone, draw: Draw): Beat[] {
  const { grid } = battle.ground;
  const name = calledSnare(snare.kind);
  const beats: Beat[] = [];
  let way = [snare.rolling.at];
  const tell = (stops?: true): void => {
    if (way.length > 1 || stops)
      beats.push({ is: 'rolls', who: snare.id, name, way, span: STONE_SPAN, ...(stops ? { stops } : {}) });
    way = [snare.rolling.at];
  };
  for (let feet = snare.rolling.feet; feet >= FEET_A_CELL; feet -= FEET_A_CELL) {
    const { at, step } = snare.rolling;
    const next = nextOf(battle.ground, at, step);
    if (next === undefined) {
      snare.rolling = { ...snare.rolling, feet: 0 };
      tell(true);
      return beats;
    }
    const was = caughtUnder(battle, footprintOf(grid, { at, span: STONE_SPAN }));
    const struck = caughtUnder(battle, footprintOf(grid, { at: next, span: STONE_SPAN })).filter(
      (one) => !was.includes(one)
    );
    snare.rolling = { ...snare.rolling, at: next };
    way.push(next);
    if (struck.length < 1) continue;
    tell();
    beats.push(...runOver(battle, snare, struck, draw));
  }
  tell();
  return beats;
}

/** What a stone that rolls asks of somebody that comes into the space of it from another. */
export function comeUnderStones(battle: Battle, who: Fighter, from: number, draw: Draw): Beat[] {
  const { grid } = battle.ground;
  if (!isInTheWay(who)) return [];
  const [was, now] = [from, who.at].map((at) => footprintOf(grid, { at, span: who.span }));
  return stonesRolling(battle).flatMap((snare) => {
    const under = cellsOfStone(battle.ground, snare);
    const comesIn = now.some((cell) => under.includes(cell)) && !was.some((cell) => under.includes(cell));
    return comesIn && isStillCreature(who) ? runOver(battle, snare, [who], draw) : [];
  });
}

/** Takes something off how far a stone rolls on a turn, and has it lie still once there is nothing left of that. */
export function slowStone(snare: Snare): void {
  if (!snare.rolling) return;
  snare.rolling = { ...snare.rolling, feet: Math.max(0, snare.rolling.feet - STONE_SLOWED_FEET) };
}

/** What a stone does to those it comes over: they get out of its way, or are crushed and knocked down. */
function runOver(battle: Battle, snare: Snare, struck: Fighter[], draw: Draw): Beat[] {
  if (struck.length < 1) return [];
  const source = standInFor({ ...snare, from: snare.rolling?.at }, struck[0]);
  const { dc, dice = '0' } = forceOf(battle.edition, snare, tierWithin(snare.tier));
  const asked = {
    save: 'dex' as const,
    dc,
    fail: { damage: [{ dice, type: 'bludgeoning' as const }], conditions: [{ is: 'prone' as const }] },
  };
  return askSaves(battle, source, struck, asked, { name: source.creature.id, origin: source }, draw);
}

/** Those a stone over some cells comes over. */
function caughtUnder(battle: Battle, cells: readonly number[]): Fighter[] {
  return battle.fighters.filter(
    (one) =>
      isStillCreature(one) &&
      isInTheWay(one) &&
      footprintOf(battle.ground.grid, one).some((cell) => cells.includes(cell))
  );
}

/** Whether somebody is where a stone rolls: on the floor, or no higher over it than that stone stands. */
function isInTheWay(one: Fighter): boolean {
  const { up = 0 } = one;
  return !isEthereal(one) && up >= 0 && (up < STONE_HIGH || !isOffFloor(one));
}

/** The cells a stone comes to with its next step, or nothing where a wall or something as good as one stops it. */
function nextOf(ground: BattleGround, at: number, [across, down]: readonly [number, number]): number | undefined {
  const { cols, rows } = ground.grid;
  const [col, row] = [(at % cols) + across, Math.floor(at / cols) + down];
  if (col < 0 || row < 0 || col + STONE_SPAN > cols || row + STONE_SPAN > rows) return undefined;
  const next = row * cols + col;
  const isShut = footprintOf(ground.grid, { at: next, span: STONE_SPAN }).some((cell) =>
    groundIs(ground, cell, GROUND.solid | GROUND.door | GROUND.gap)
  );
  return isShut ? undefined : next;
}

/** Whether there is room for a stone with its upper left on a cell, on a floor with nothing in the way of it. */
export function hasRoomForStone(ground: BattleGround, at: number): boolean {
  return nextOf(ground, at, [0, 0]) !== undefined;
}

/** The upper left of the space of a stone that comes down on a cell, as near it as there is room for on the board. */
function withinGrid({ grid: { cols, rows } }: BattleGround, at: number): number {
  const col = Math.min(at % cols, cols - STONE_SPAN);
  const row = Math.min(Math.floor(at / cols), rows - STONE_SPAN);
  return row * cols + col;
}

/**
 * The way a stone rolls: straight from where it comes down over the plate that let it go, or, coming down on that, the
 * way it gets furthest.
 */
function wayFrom(ground: BattleGround, at: number, plate: number): readonly [number, number] {
  const { cols } = ground.grid;
  const offBy = (to: number, from: number): number => (to < from ? to - from : Math.max(0, to - from - STONE_SPAN + 1));
  const across = offBy(plate % cols, at % cols);
  const down = offBy(Math.floor(plate / cols), Math.floor(at / cols));
  if (across !== 0 && Math.abs(across) >= Math.abs(down)) return [Math.sign(across), 0];
  if (down !== 0) return [0, Math.sign(down)];
  return [...WAYS].sort((a, b) => runOf(ground, at, b) - runOf(ground, at, a))[0];
}

/** The four ways a stone may roll. */
export const WAYS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** How many steps a stone would roll one way before it stops. */
export function runOf(ground: BattleGround, at: number, step: readonly [number, number]): number {
  let steps = 0;
  for (let next = nextOf(ground, at, step); next !== undefined; next = nextOf(ground, next, step)) steps++;
  return steps;
}

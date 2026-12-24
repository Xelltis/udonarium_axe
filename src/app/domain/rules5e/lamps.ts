import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf, hasSight, type Spot } from '@axe/domain/rules5e/battle-ground';
import { ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * What a party carries to see by that burns with a flame: how far each sheds its light, how long it burns, and what
 * becomes of it. It is counted where the battle has lights (see `Battle.lights`), and nobody has any in its hand
 * anywhere else.
 */

/** Everything there is to carry a light by, the brightest it holds in a hand all about it first. */
export const LAMPS = ['torch', 'hooded-lantern', 'lamp', 'bullseye-lantern', 'candle'] as const;
export type LampId = (typeof LAMPS)[number];

/** How a thing sheds its light, and what it burns. */
interface LampSheet {
  readonly bright: number;
  readonly dim: number;
  /** How many hours it burns: itself, or on a flask of oil. */
  readonly hours: number;
  readonly burnsOil?: true;
  /** Whether it has a hood to be lowered over its light, and whether that goes only one way, in a cone. */
  readonly hood?: true;
  readonly cone?: true;
  /** Whether its flame is out in the open, with nothing about it. */
  readonly open?: true;
}

const SHEETS: Readonly<Record<LampId, LampSheet>> = {
  torch: { bright: 20, dim: 20, hours: 1, open: true },
  'hooded-lantern': { bright: 30, dim: 30, hours: 6, burnsOil: true, hood: true },
  lamp: { bright: 15, dim: 30, hours: 6, burnsOil: true, open: true },
  'bullseye-lantern': { bright: 60, dim: 60, hours: 6, burnsOil: true, cone: true },
  candle: { bright: 5, dim: 5, hours: 1, open: true },
};

/** The light left of a lantern whose hood is down. */
const HOODED = { bright: 0, dim: 5 };

/** A light that burns: what it is, how many rounds it has left, and whether its hood is down. */
export interface Lamp {
  readonly id: LampId;
  readonly left: number;
  readonly low?: true;
  /** The way its light is thrown, across and down the board, for one that goes only one way. */
  readonly way?: Spot;
  /** The gust it has come through burning, as whoever raised it goes by. */
  readonly braved?: string;
}

/** A light that burns on the floor: the cell it is on, and who left it there. */
export interface LyingLamp extends Lamp {
  readonly at: number;
  readonly by: string;
  /** What stands for it on the table, once something does. */
  readonly seat?: string;
}

/** The lights of a party besides those in its hands. */
export interface Lights {
  readonly lying: readonly LyingLamp[];
  /** The rounds left in those put out before they were burnt down, one after another. */
  readonly begun: Readonly<Partial<Record<LampId, readonly number[]>>>;
  /** Whether nothing of what they burn is counted, so that they burn on for as long as they are wanted. */
  readonly endless?: true;
}

/** The lights of a party that has none burning on the floor, nor any begun. */
export const NO_LIGHTS: Lights = { lying: [], begun: {} };

/** Whether something goes by the name of a thing to carry a light by. */
export function isLampId(raw: unknown): raw is LampId {
  return (LAMPS as readonly unknown[]).includes(raw);
}

/** Whether a light has a hood to lower, whether it goes only one way, whether it burns oil, and is out in the open. */
export function hasHood(id: LampId): boolean {
  return SHEETS[id].hood === true;
}

export function isThrown(id: LampId): boolean {
  return SHEETS[id].cone === true;
}

export function burnsOil(id: LampId): boolean {
  return SHEETS[id].burnsOil === true;
}

export function isOpenFlame(id: LampId): boolean {
  return SHEETS[id].open === true;
}

/** How many rounds one of a kind burns that nothing has been burnt of yet. */
export function fullOf(id: LampId): number {
  return SHEETS[id].hours * ROUNDS_AN_HOUR;
}

/** How far a light goes as it burns now, in feet: brightly, and dimly beyond that. */
export function reachOf({ id, low }: Lamp): { readonly bright: number; readonly dim: number } {
  const { bright, dim } = SHEETS[id];
  return low ? HOODED : { bright, dim };
}

/** One light that burns on the board, and where it does. */
export interface Burning {
  readonly lamp: Lamp;
  readonly spot: Footing;
}

/**
 * The light somebody holds, where that comes to anybody else: none of one who is gone, or inside of whatever swallowed
 * it.
 */
export function lampOf({ lamp, gone, within }: Fighter): Lamp | undefined {
  return gone || within !== undefined ? undefined : lamp;
}

/** Every light that burns on the board, in somebody's hand or on the floor. */
export function lampsBurning({ fighters, lights }: Battle): Burning[] {
  const held = fighters.flatMap((one) => {
    const lamp = lampOf(one);
    return lamp ? [{ lamp, spot: one }] : [];
  });
  return [...held, ...(lights?.lying ?? []).map((lamp) => ({ lamp, spot: { at: lamp.at, span: 1 } }))];
}

/** Whether a light shines on a cell from where it is, brightly alone where that is asked, walls keeping it out. */
export function lampShinesOn({ ground }: Battle, { lamp, spot }: Burning, cell: number, bright = false): boolean {
  const reach = reachOf(lamp);
  const feet = bright ? reach.bright : reach.bright + reach.dim;
  const to = { at: cell, span: 1 };
  if (feet <= 0 || feetBetween(ground.grid, spot, to) > feet) return false;
  return isBefore(ground.grid, lamp, spot, cell) && hasSight(ground, spot, to);
}

/**
 * Whether a cell is where a light goes at all: anywhere about it, but for one thrown in a cone, which is as wide at any
 * point as that is far from where it comes from.
 */
function isBefore(grid: CellGrid, { id, way }: Lamp, spot: Footing, cell: number): boolean {
  if (!isThrown(id) || !way || footprintOf(grid, spot).includes(cell)) return true;
  const { x, y } = wayBetween(grid, spot, cell);
  const along = x * way.x + y * way.y;
  return along > 0 && Math.abs(x * way.y - y * way.x) <= along / 2 + 1e-6;
}

/** How far one cell is from the middle of a space, in cells across and down the board. */
function wayBetween({ cols }: CellGrid, { at, span }: Footing, cell: number): Spot {
  const middle = (span - 1) / 2;
  return {
    x: (cell % cols) - (at % cols) - middle,
    y: Math.floor(cell / cols) - Math.floor(at / cols) - middle,
  };
}

/** Has the light in somebody's hand be thrown toward a cell, where it goes only one way and is not there already. */
export function turnLamp({ ground }: Battle, fighter: Fighter, toward: number): void {
  const { lamp } = fighter;
  if (!lamp || !isThrown(lamp.id)) return;
  const { x, y } = wayBetween(ground.grid, fighter, toward);
  const long = Math.hypot(x, y);
  if (long > 0) fighter.lamp = { ...lamp, way: { x: x / long, y: y / long } };
}

/** What becomes of a light somebody has to do with, as it is told. */
export function toldOf(who: string, { id }: Lamp, does: LampDone): Beat {
  return { is: 'lamp', who, lamp: id, does };
}

/** What can come of a light: whoever holds it does it, a wind or water, or the time it has burnt. */
export type LampDone =
  'lit' | 'out' | 'lowered' | 'raised' | 'laid' | 'taken' | 'turned' | 'falls' | 'doused' | 'burnt' | 'next';

/** Has a light somebody holds be on the floor where it stands, where that is any place for it, burning on. */
export function letLampGo(battle: Battle, fighter: Fighter, does: 'laid' | 'falls'): Beat[] {
  const { lamp, id: by, at } = fighter;
  if (!lamp) return [];
  fighter.lamp = undefined;
  const lights = battle.lights ?? NO_LIGHTS;
  battle.lights = { ...lights, lying: [...lights.lying, { ...lamp, at, by }] };
  return [toldOf(by, lamp, does)];
}

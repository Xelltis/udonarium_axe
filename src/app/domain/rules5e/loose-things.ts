import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type DroppedWeapon, type Fighter, isHere } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
} from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { everybody } from '@axe/domain/rules5e/floor-facts';
import { cellsWithin } from '@axe/domain/rules5e/light-sources';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import { isSet } from '@axe/domain/rules5e/snares';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What of the furniture of a floor stands on it with nothing to hold it there. */
const LOOSE = [
  'treasureChest',
  'coffin',
  'mineCart',
  'bookshelf',
  'wardrobe',
  'barrel',
  'crate',
  'storageJars',
] as const;
/** What may be pushed about of what stands on a floor, as a spell that looks for it names it. */
export type LooseKind = (typeof LOOSE)[number] | 'keg';

/** Something that stands loose on a floor, and where. */
interface LooseThing {
  readonly id: string;
  readonly kind: LooseKind;
  readonly cells: readonly number[];
}

/**
 * Something that lay or stood loose and was pushed: from what cell, the one at its top left corner, and to what one. It
 * is of the furniture of the floor or a keg of powder, by its id and its kind, or a weapon somebody has dropped, by the
 * name of the blow struck with that.
 */
export type Shoved = { readonly from: number; readonly to: number } & (
  { readonly id: string; readonly kind: LooseKind } | { readonly arm: string }
);

/**
 * Pushes everything loose that is wholly in some cells straight away from somebody so many feet, or as far as nothing
 * is in the way of it: a wall, a creature, another thing, or the edge of a hole.
 */
export function shoveLoose(battle: Battle, by: Footing, cells: ReadonlySet<number>, feet: number): Shoved[] {
  const { snares = [], dropped = [] } = battle;
  const isTaken = (all: readonly number[]): boolean => all.length > 0 && all.every((cell) => cells.has(cell));
  const things = looseThings(battle);
  const taken = new Set([
    ...things.flatMap((one) => one.cells),
    ...everybody(battle).flatMap((one) => (isHere(one) ? footprintOf(battle.ground.grid, one) : [])),
  ]);
  const shoved: Shoved[] = [];
  for (const { id, kind, cells: own } of things.filter((one) => isTaken(one.cells))) {
    const to = shovedTo(battle, by, own, feet, taken);
    if (to.every((cell) => own.includes(cell))) continue;
    for (const cell of own) taken.delete(cell);
    for (const cell of to) taken.add(cell);
    shoved.push({ id, kind, from: Math.min(...own), to: Math.min(...to) });
  }
  battle.snares = snares.map((snare) => {
    const gone = snare.kind === 'keg' ? shoved.find((one) => 'id' in one && one.id === snare.id) : undefined;
    return gone ? { ...snare, from: gone.to } : snare;
  });
  battle.dropped = dropped.map((one) => {
    if (one.on !== undefined || !cells.has(one.at)) return one;
    const [at] = shovedTo(battle, by, [one.at], feet, new Set());
    if (at !== one.at) shoved.push({ arm: one.name, from: one.at, to: at });
    return { ...one, at };
  });
  return shoved;
}

/** What there is loose in a cell that is no larger than that: a thing standing there, and the weapons lying there. */
function looseAt(battle: Battle, at: number): { readonly standing?: LooseThing; readonly lying: DroppedWeapon[] } {
  const standing = looseThings(battle).find(({ cells }) => cells.length === 1 && cells[0] === at);
  const lying = (battle.dropped ?? []).filter((one) => one.on === undefined && one.at === at);
  return { ...(standing ? { standing } : {}), lying };
}

/** The free cells near enough somebody, which it sees, that what it fetches may come to stand or lie in. */
function placesToFetchTo(battle: Battle, fighter: Fighter, { near = 0 }: SmallAction): number[] {
  const { ground } = battle;
  const taken = new Set([
    ...looseThings(battle).flatMap((one) => one.cells),
    ...everybody(battle).flatMap((one) => (isHere(one) ? footprintOf(ground.grid, one) : [])),
  ]);
  return cellsWithin(ground.grid, fighter, near).filter((at) => {
    const spot = { at, span: 1 };
    const isFree = !taken.has(at) && !groundIs(ground, at, GROUND.solid | GROUND.gap);
    return isFree && feetBetween(ground.grid, fighter, spot) <= near && canSeeAt(battle, fighter, spot);
  });
}

/**
 * Whether somebody may have something loose in a cell come to it at once by what it does (see `SmallAction.near`): near
 * enough and seen, with a place for it to come to.
 */
export function mayFetch(battle: Battle, fighter: Fighter, action: SmallAction, at: number): boolean {
  const { standing, lying } = looseAt(battle, at);
  const spot = { at, span: 1 };
  if (!standing && lying.length < 1) return false;
  if (feetBetween(battle.ground.grid, fighter, spot) > (action.range ?? 0) || !canSeeAt(battle, fighter, spot)) {
    return false;
  }
  return placesToFetchTo(battle, fighter, action).length > 0;
}

/**
 * Has something loose in a cell come at once to a place near somebody by what it does, where it may (see `mayFetch`):
 * of several there, the one it picks, and at the place it picks; by itself the first of them, as near it as there is.
 */
export function fetchThing(battle: Battle, fighter: Fighter, action: SmallAction, at: number, as: Use['as']): Beat[] {
  if (!mayFetch(battle, fighter, action, at)) return [];
  const { name } = action;
  const { standing, lying } = looseAt(battle, at);
  const about = { who: fighter.id, name };
  const things: AskOption[] = [
    ...(standing ? [{ id: standing.id, name, stands: standing.kind }] : []),
    ...[...new Set(lying.map((one) => one.name))].map((one) => ({ id: one, name: one, thing: 'weapon' as const })),
  ];
  const isAsked = things.length > 1;
  const picked = isAsked
    ? decide(battle, fighter, { ...about, is: 'fetches' }, things, () => things[0].id)
    : things[0].id;
  const { grid } = battle.ground;
  const feetTo = (cell: number): number => feetBetween(grid, fighter, { at: cell, span: 1 });
  const places = placesToFetchTo(battle, fighter, action).sort((a, b) => feetTo(a) - feetTo(b) || a - b);
  const options = places.map((cell): AskOption => ({ id: `${cell}`, name, cell }));
  const put = decide(battle, fighter, { ...about, is: 'fetchesTo', cells: [at] }, options, () => options[0].id);
  const to = places.find((cell) => `${cell}` === put) ?? places[0];
  const told: Beat = { is: 'use', who: fighter.id, name, as, targets: [], aim: at };
  if (standing && picked === standing.id) {
    battle.snares = battle.snares?.map((one) =>
      one.kind === 'keg' && one.id === standing.id ? { ...one, from: to } : one
    );
    const moved: Shoved = { id: standing.id, kind: standing.kind, from: at, to };
    return [told, { is: 'shoves', who: fighter.id, name, things: [moved] }];
  }
  const weapon = lying.find((one) => one.name === picked) ?? lying[0];
  battle.dropped = battle.dropped?.map((one) => (one === weapon ? { ...one, at: to } : one));
  return [told, { is: 'shoves', who: fighter.id, name, things: [{ arm: weapon.name, from: at, to }] }];
}

/** What stands on a floor with nothing to hold it there, those kegs of powder that have not gone up with the rest. */
function looseThings({ floor, snares = [], edition }: Battle): LooseThing[] {
  const furniture = (floor?.things() ?? []).flatMap(({ id, kind, cells }) => {
    const loose = LOOSE.find((one) => one === kind);
    return loose ? [{ id, kind: loose, cells }] : [];
  });
  const kegs = snares.flatMap((snare) =>
    snare.kind === 'keg' && snare.from !== undefined && isSet(edition, snare)
      ? [{ id: snare.id, kind: 'keg' as const, cells: [snare.from] }]
      : []
  );
  return [...furniture, ...kegs];
}

/** The cells something ends up on that is pushed straight away from somebody, those of its own that it keeps to. */
function shovedTo(
  { ground }: Battle,
  by: Footing,
  own: readonly number[],
  feet: number,
  taken: ReadonlySet<number>
): readonly number[] {
  const { grid } = ground;
  const colOf = (cell: number): number => cell % grid.cols;
  const rowOf = (cell: number): number => Math.floor(cell / grid.cols);
  const middle = (all: readonly number[], of: (cell: number) => number): number =>
    (Math.min(...all.map(of)) + Math.max(...all.map(of)) + 1) / 2;
  const isFree = (cell: number): boolean =>
    own.includes(cell) || (!taken.has(cell) && !groundIs(ground, cell, GROUND.solid | GROUND.gap));
  let cells = own;
  for (let left = feet; left >= FEET_A_CELL; left -= FEET_A_CELL) {
    const x = middle(cells, colOf) - (colOf(by.at) + by.span / 2);
    const y = middle(cells, rowOf) - (rowOf(by.at) + by.span / 2);
    const far = Math.max(Math.abs(x), Math.abs(y)) || 1;
    const [dx, dy] = [stepOf(x / far), stepOf(y / far)];
    const next = cells.map((cell) => cellIndexOf(grid, colOf(cell) + dx, rowOf(cell) + dy));
    if ((dx === 0 && dy === 0) || next.some((cell) => cell < 0 || !isFree(cell))) break;
    cells = next;
  }
  return cells;
}

/** Whether going so much of the way along a line of the board is a step along that, the same whichever way it goes. */
function stepOf(share: number): number {
  return Math.sign(share) * Math.round(Math.abs(share));
}

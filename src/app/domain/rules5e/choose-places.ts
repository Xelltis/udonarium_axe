import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { areBeside, areOver, coversOf, placeFits, sideOf } from '@axe/domain/rules5e/places';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** What a caster reckons the places of a spell by, as it chooses where to put it (see {@link placesChosen}). */
export interface PlacesReckoned {
  /** The cells to begin from. */
  readonly aims: readonly number[];
  /** What those caught at a place are worth together with those caught at the others, foes for it and friends against. */
  readonly worthOf: (points: readonly number[]) => number;
  /** Whether it is to be put nowhere near a cell, as it would come on somebody it is to leave alone. */
  readonly isBarred: (at: number) => boolean;
}

/**
 * Where a caster puts a spell that comes in several places by itself (see `Spell.places`): the best place there is
 * first, and then, as long as one more is worth anything, the best of the rest with those there are. Those that have to
 * lie against one another reach out from where they lie to whoever is the nearest, round whom they would rather leave
 * alone; those there have to be more of than are worth anything are put beside the others, where they do the least harm.
 * Nowhere, where they do no good, or there is no room for as many as there have to be.
 */
export function placesChosen(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  level: number,
  reckoned: PlacesReckoned
): number[] {
  const { most, least = 1, joined } = spell.places ?? { most: 0 };
  const { grid } = battle.ground;
  const fits = new Map<number, boolean>();
  const isOpen = (at: number): boolean => {
    const known = fits.get(at) ?? (placeFits(battle, caster, spell, level, at) && !reckoned.isBarred(at));
    fits.set(at, known);
    return known;
  };
  const side = sideOf(spell, level);
  const around = (at: number, far: number): number[] =>
    cellsWithin(grid, at, far).filter((other) => other !== at && isOpen(other));
  const points: number[] = [];
  let worth = 0;
  const bestOf = (cells: readonly number[], floor: number): number | undefined => {
    let best: { at: number; gain: number } | undefined;
    for (const at of cells) {
      if (points.some((one) => areOver(grid, spell, level, one, at))) continue;
      const gain = reckoned.worthOf([...points, at]) - worth;
      if (gain > floor && (!best || gain > best.gain)) best = { at, gain };
    }
    return best?.at;
  };
  const add = (cells: readonly number[]): void => {
    points.push(...cells);
    worth = reckoned.worthOf(points);
  };
  const first = bestOf(reckoned.aims.filter(isOpen), 0);
  if (first === undefined) return [];
  add([first]);
  const next = (): number[] => {
    if (joined) return wayOn({ battle, spell, level, points, left: most - points.length, around, side, reckoned });
    const more = bestOf(reckoned.aims.filter(isOpen), 0);
    if (more !== undefined) return [more];
    const spare =
      points.length < least ? bestOf([...new Set(points.flatMap((at) => around(at, 1)))], -Infinity) : undefined;
    return spare === undefined ? [] : [spare];
  };
  while (points.length < most) {
    const more = next();
    if (more.length < 1) break;
    add(more);
  }
  return points.length < least || worth <= 0 ? [] : points;
}

/**
 * The places that take a spell of which each has to lie against another on to the nearest there is any good in being
 * at, from those there are, no more of them than are left and none that does more harm than good; none where there is
 * nobody more to reach.
 */
function wayOn({
  battle,
  spell,
  level,
  points,
  left,
  around,
  side,
  reckoned,
}: {
  battle: Battle;
  spell: Spell;
  level: number;
  points: readonly number[];
  left: number;
  around: (at: number, far: number) => number[];
  side: number;
  reckoned: PlacesReckoned;
}): number[] {
  const { grid } = battle.ground;
  const worth = reckoned.worthOf(points);
  const peopled = new Set(battle.fighters.flatMap((one) => footprintOf(grid, one)));
  const from = new Map<number, number | undefined>(points.map((at) => [at, undefined]));
  let edge = [...points];
  for (let step = 0; step < left && edge.length > 0; step++) {
    const reached: { way: number[]; gain: number }[] = [];
    const further: number[] = [];
    for (const at of edge) {
      for (const other of around(at, side)) {
        if (from.has(other) || !areBeside(grid, spell, level, at, other)) continue;
        if (points.some((one) => areOver(grid, spell, level, one, other))) continue;
        const isPeopled = coversOf(grid, spell, level, other).some((cell) => peopled.has(cell));
        const gain = isPeopled ? reckoned.worthOf([...points, other]) - worth : 0;
        if (gain < 0) continue;
        from.set(other, at);
        if (gain > 0) reached.push({ way: wayBack(from, other, points), gain });
        else further.push(other);
      }
    }
    const isClear = (way: readonly number[]): boolean =>
      way.every((at, nth) => way.slice(nth + 1).every((other) => !areOver(grid, spell, level, at, other)));
    const [best] = reached.filter(({ way }) => isClear(way)).sort((a, b) => b.gain - a.gain);
    if (best) return best.way;
    edge = further;
  }
  return [];
}

function wayBack(from: ReadonlyMap<number, number | undefined>, to: number, points: readonly number[]): number[] {
  const way: number[] = [];
  for (let at: number | undefined = to; at !== undefined && !points.includes(at); at = from.get(at)) way.unshift(at);
  return way;
}

/** The cells so many columns and rows from one at the most, on the board. */
function cellsWithin({ cols, rows }: Battle['ground']['grid'], at: number, far: number): number[] {
  const found: number[] = [];
  const [col, row] = [at % cols, Math.floor(at / cols)];
  for (let y = Math.max(0, row - far); y <= Math.min(rows - 1, row + far); y++) {
    for (let x = Math.max(0, col - far); x <= Math.min(cols - 1, col + far); x++) found.push(y * cols + x);
  }
  return found;
}

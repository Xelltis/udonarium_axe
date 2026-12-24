import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { spellLeft } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { countsAsOneOf, type OfKind } from '@axe/domain/rules5e/kin';
import type { Sheet } from '@axe/domain/rules5e/wall-heights';
import { openCells } from '@axe/domain/rules5e/wards';

/** A circle left that is drawn against a kind of creature, and whether it holds those in it (see `Spell.circle`). */
export interface CircleLeft {
  readonly standing: StandingSpell;
  readonly holds: boolean;
  /** Whether none of them comes into it by any way (see `CircleAsked.hallowed`). */
  readonly hallowed: boolean;
}

/** The circles left that are drawn against a kind of creature (see `Spell.circle`). */
export function circlesAgainst(battle: Battle, one: OfKind): CircleLeft[] {
  return battle.standing.flatMap((standing) => {
    const circle = spellLeft(battle.spellOf, standing)?.circle;
    return circle && countsAsOneOf(one, circle.of)
      ? [{ standing, holds: circle.holds === true, hallowed: circle.hallowed === true }]
      : [];
  });
}

/** How many of the cells of a space are in a circle left, as high as it stands and on the plane it was drawn on. */
export function cellsInCircle(battle: Battle, standing: StandingSpell, spot: Footing): number {
  const high = battle.spellOf(standing.spell)?.area?.high ?? Infinity;
  if (spot.within !== standing.within || (spot.up ?? 0) >= high) return 0;
  const cells = footprintOf(battle.ground.grid, spot);
  const covered = new Set(standing.cells);
  return openCells(
    battle,
    standing,
    cells.filter((cell) => covered.has(cell))
  ).length;
}

/**
 * Whether a circle left keeps somebody from the attacks of another and from being charmed, frightened and possessed by
 * it: one drawn against the kind of the other with that somebody in it, or with the other held in it and them out of it.
 * Hallowed ground makes it no harder to strike at those on it (`isStruck`).
 */
export function isCircledFrom(battle: Battle, target: Fighter, by: Fighter | undefined, isStruck = false): boolean {
  if (!by || battle.standing.length < 1) return false;
  return circlesAgainst(battle, by.creature).some(({ standing, holds, hallowed }) => {
    if (isStruck && hallowed) return false;
    const isIn = cellsInCircle(battle, standing, target) > 0;
    return holds ? !isIn && cellsInCircle(battle, standing, by) > 0 : isIn;
  });
}

/**
 * Whether one with so many of its cells in a circle before and after goes over the edge the way that is shut to it:
 * farther into it, or farther out of it where it holds. One half over the edge may go along it, or back.
 */
export function isOverEdge(holds: boolean, before: number, after: number): boolean {
  return holds ? after < before : after > before;
}

/**
 * Whether a step of a creature's is over the edge of a circle that keeps it out, or in, of its own going (see
 * `Spell.circle`), as those lie now, to one that goes so high `up`; none is to one on another plane.
 */
export function circledOff(battle: Battle, fighter: Fighter, up = fighter.up): (from: number, to: number) => boolean {
  if (battle.standing.length < 1) return () => false;
  const circles = circlesAgainst(battle, fighter.creature);
  if (circles.length < 1) return () => false;
  const { span, within } = fighter;
  const inside = ({ standing }: CircleLeft, at: number): number =>
    cellsInCircle(battle, standing, { at, span, up, within });
  return (from, to) => circles.some((one) => isOverEdge(one.holds, inside(one, from), inside(one, to)));
}

/** The tops of the circles that keep a creature out, which it does not come down through, or in, nor up through those. */
export function circledOver(battle: Battle, fighter: Fighter): Sheet[] {
  return circlesAgainst(battle, fighter.creature).flatMap(({ standing, holds }): Sheet[] => {
    const up = battle.spellOf(standing.spell)?.area?.high;
    const isIn = cellsInCircle(battle, standing, fighter) > 0;
    if (up === undefined || isIn !== holds || fighter.within !== standing.within) return [];
    return [{ up, cells: new Set(openCells(battle, standing)) }];
  });
}

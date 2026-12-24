import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { othersAbout, settleBack } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, groundIs, mayBeCarried } from '@axe/domain/rules5e/battle-ground';
import { bringAlong } from '@axe/domain/rules5e/clinging';
import { canSeeAt, dropEffects } from '@axe/domain/rules5e/conditions';
import { mayShare } from '@axe/domain/rules5e/gait';
import { letGoAll } from '@axe/domain/rules5e/harm';

/** Where one that is thrown comes down, and who is in the space it is thrown into. */
export interface ThrownInto {
  readonly at: number;
  readonly under: readonly Fighter[];
}

/**
 * Whether a creature may throw one it holds into a space (see `SaveAction.throws`): one it sees, on the board and no
 * further from it than so many feet, with nothing solid in it or on the way there. Somebody may be in it, but not the
 * one who throws.
 */
export function mayThrowInto(battle: Battle, thrower: Fighter, target: Fighter, feet: number, at: number): boolean {
  const { ground } = battle;
  const { grid } = ground;
  const space = { at, span: target.span };
  const cells = footprintOf(grid, space);
  const own = footprintOf(grid, thrower);
  if (at === target.at || cells.length < target.span ** 2) return false;
  if (cells.some((cell) => own.includes(cell) || groundIs(ground, cell, GROUND.solid))) return false;
  return mayBeCarried(ground, thrower, target, space, Infinity, feet) && canSeeAt(battle, thrower, space);
}

/** Every space a creature may throw one it holds into (see {@link mayThrowInto}). */
export function spacesToThrowInto(battle: Battle, thrower: Fighter, target: Fighter, feet: number): number[] {
  return [...battle.ground.cells.keys()].filter((at) => mayThrowInto(battle, thrower, target, feet, at));
}

/** Those down on the ground in a space somebody else is thrown into. */
function underAt(battle: Battle, thrower: Fighter, target: Fighter, at: number): Fighter[] {
  const { grid } = battle.ground;
  const space = { at, span: target.span };
  const cells = footprintOf(grid, space);
  return othersAbout(battle, target).filter(
    (one) =>
      one !== thrower &&
      feetBetween(grid, space, one) === 0 &&
      footprintOf(grid, one).some((cell) => cells.includes(cell))
  );
}

/**
 * Where a creature throws one it holds, at the cell it chose, or else as far off as it can; nothing where there is no
 * space for that.
 */
export function throwOf(
  battle: Battle,
  thrower: Fighter,
  target: Fighter,
  feet: number,
  chosen?: number
): ThrownInto | undefined {
  const { grid } = battle.ground;
  const into = (at: number): ThrownInto => ({ at, under: underAt(battle, thrower, target, at) });
  if (chosen !== undefined && mayThrowInto(battle, thrower, target, feet, chosen)) return into(chosen);
  const offOf = (at: number): number => feetBetween(grid, thrower, { at, span: target.span });
  const [best] = spacesToThrowInto(battle, thrower, target, feet)
    .map(into)
    .filter(({ under }) => under.length < 1)
    .sort((a, b) => offOf(b.at) - offOf(a.at));
  return best;
}

/**
 * Throws one a creature holds into a space, out of its grip: it comes down there, or where others are whose space it may
 * not share, on the nearest ground there is room for it on. Over a drop it falls, as soon as all of it is over.
 */
export function throwInto(battle: Battle, thrower: Fighter, target: Fighter, { at, under }: ThrownInto): Beat[] {
  const from = target.at;
  const beats = dropEffects(target, (one) => one.condition === 'grappled' && one.from === thrower.id);
  target.at = at;
  if ((target.up ?? 0) < 0) target.up = undefined;
  target.climbing = undefined;
  if (!under.every((one) => mayShare(target, one))) settleBack(battle, target);
  return [
    ...beats,
    { is: 'walk', who: target.id, way: [from, target.at], feet: 0, how: 'pushed' },
    ...bringAlong(battle, target),
    ...letGoAll(battle),
  ];
}

/**
 * Where a creature left to itself throws one it holds: into the space where what comes of it is worth the most to it, by
 * what it reckons of those there, or as far off as it can where that is all the same.
 */
export function bestThrow(
  battle: Battle,
  thrower: Fighter,
  target: Fighter,
  feet: number,
  worthOn: (under: readonly Fighter[], at: number) => number
): { readonly at: number; readonly worth: number } | undefined {
  const { grid } = battle.ground;
  let best: { at: number; worth: number; off: number } | undefined;
  for (const at of spacesToThrowInto(battle, thrower, target, feet)) {
    const worth = worthOn(underAt(battle, thrower, target, at), at);
    const off = feetBetween(grid, thrower, { at, span: target.span });
    if (!best || worth > best.worth || (worth === best.worth && off > best.off)) best = { at, worth, off };
  }
  return best;
}

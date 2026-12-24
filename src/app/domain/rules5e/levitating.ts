import { floorUnder } from '@axe/domain/rules5e/aloft';
import type { AskOption } from '@axe/domain/rules5e/asking';
import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { isChained } from '@axe/domain/rules5e/conditions';
import { tallestUnder } from '@axe/domain/rules5e/wall-heights';

/** What holds a creature up in the air, to be moved up and down there (see `BoonGiven.lofted`), if anything. */
export function loftedBy({ effects }: Fighter): (EffectOn & { boon: { lofted: number } }) | undefined {
  return effects.find((one): one is EffectOn & { boon: { lofted: number } } => one.boon?.lofted !== undefined);
}

/** Whom a spell of a caster's holds up in the air. */
export function heldAloft(battle: Battle, caster: Fighter, spell: string): Fighter | undefined {
  return battle.fighters.find((one) => {
    const by = loftedBy(one);
    return by !== undefined && by.name === spell && by.from === caster.id;
  });
}

/**
 * The heights a creature held up in the air may be put at straight over where it is, the lowest first: no more feet up
 * or down from where it is than are left of what it may be moved in a turn, no higher than the ceiling lets it, no
 * lower than what stands under it or a wall hung flat there, and within the range of the spell from whoever cast it on
 * another. One in chains nothing moves (see `isChained`).
 */
export function heightsOf(battle: Battle, caster: Fighter, target: Fighter, feet: number, range: number): number[] {
  if (isChained(target)) return [];
  const { grid } = battle.ground;
  const now = target.up ?? 0;
  const lowest = Math.max(0, floorUnder(battle, target), tallestUnder(battle.ground, target));
  const highest = headroomOf(battle.ground, target);
  const isInRange = (up: number): boolean =>
    caster === target || feetBetween(grid, caster, { at: target.at, span: target.span, up }) <= range;
  const steps = Math.floor(feet / FEET_A_CELL);
  return Array.from({ length: 2 * steps + 1 }, (_, step) => now + (step - steps) * FEET_A_CELL).filter(
    (up) => up >= lowest && up <= highest && up !== now && isInRange(up)
  );
}

/**
 * Moves a creature a spell holds up in the air up or down there, as whoever cast it likes: by itself as high as that
 * may be.
 */
export function loft(battle: Battle, caster: Fighter, target: Fighter, name: string, feet: number): Beat[] {
  const heights = heightsOf(battle, caster, target, feet, battle.spellOf(name)?.range ?? 0);
  if (heights.length < 1) return [];
  const options = heights.map((up): AskOption => ({ id: `${up}`, name: '', feet: up }));
  const highest = `${heights[heights.length - 1]}`;
  const about = { is: 'heights', who: caster.id, at: target.id, name } as const;
  const pick = decide(battle, caster, about, options, () => highest);
  const up = heights.find((one) => `${one}` === pick);
  if (up === undefined) return [];
  if (caster === target) caster.spent.lofted = (caster.spent.lofted ?? 0) + Math.abs(up - (target.up ?? 0));
  target.up = up > 0 ? up : undefined;
  return [{ is: 'rise', who: target.id, up }];
}

/** How many feet a creature a spell of its own holds up in the air may still go up or down this turn. */
export function loftLeft(fighter: Fighter): number {
  const by = loftedBy(fighter);
  return by?.from === fighter.id ? by.boon.lofted - (fighter.spent.lofted ?? 0) : 0;
}

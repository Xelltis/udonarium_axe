import type { Battle, Beat, DroppedWeapon, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { armsOfOwn, gripOf } from '@axe/domain/rules5e/grips';
import { hasHandFree } from '@axe/domain/rules5e/hands';
import type { StaysAsked } from '@axe/domain/rules5e/rules-data';
import { barredReach } from '@axe/domain/rules5e/standing-spells';

/** A sword that hovers out of the hand of whoever tossed it, and what it does there. */
interface Dancing {
  readonly left: StandingSpell;
  readonly stays: StaysAsked;
  readonly owner: Fighter;
  readonly name: string;
  readonly space: Footing;
}

function dancingIn(battle: Battle): Dancing[] {
  return battle.standing.flatMap((left) => {
    const { releases, stays } = battle.spellOf(left.spell) ?? {};
    const owner = fighterOf(battle, left.from);
    if (!releases || stays?.leash === undefined || !owner) return [];
    const space = { at: left.at ?? owner.at, span: 1, ...(left.up ? { up: left.up } : {}) };
    return [{ left, stays, owner, name: releases, space }];
  });
}

/**
 * Has the swords that hover come down: one too far from whoever tossed it falls where it is, and one that has struck as
 * often as it does goes back to their hand (see {@link comeBack}). All of them are at hand again once the fight is over.
 */
export function settleDancers(battle: Battle): Beat[] {
  return dancingIn(battle).flatMap((one) => {
    const { left, stays, owner, space } = one;
    if (battle.leisure) return comesDown(battle, one, null);
    if (feetBetween(battle.ground.grid, owner, space) > (stays.leash ?? Infinity)) {
      return comesDown(battle, one, space.at);
    }
    return (left.struck ?? 0) < (stays.strikes ?? Infinity) ? [] : comeBack(battle, one);
  });
}

/**
 * Has a sword that has struck its last fly back to the hand it left: into it where there is one free, and to the floor at
 * their feet where there is none. With no way open to them it comes as near as it can, and falls there.
 */
function comeBack(battle: Battle, one: Dancing): Beat[] {
  const { grid } = battle.ground;
  const { owner, space, stays } = one;
  const off = (at: number): number => feetBetween(grid, owner, { at, span: 1 });
  const cells = [space.at, ...barredReach(battle, space.at, stays.speed ?? 0).cells];
  const nearest = cells.reduce((best, at) => (off(at) < off(best) ? at : best));
  if (off(nearest) > FEET_A_CELL) return comesDown(battle, one, nearest);
  return comesDown(battle, one, hasHandFree(battle, owner) ? null : owner.at);
}

/** Has a sword hover no more, and be in the hand of whoever tossed it, or lie on the cell told. */
function comesDown(battle: Battle, { left, owner, name }: Dancing, at: number | null): Beat[] {
  const grip = gripOf(battle, owner);
  const beats = dropStanding(battle, (one) => one !== left);
  if (armsOfOwn(owner)) owner.grip = at === null ? [name, ...grip] : grip;
  if (at !== null) battle.dropped = [...(battle.dropped ?? []), { who: owner.id, name, at }];
  return [...beats, { is: 'comesToHand', who: owner.id, name, ...(at === null ? {} : { falls: true }) }];
}

/** The swords that hover near enough to whoever tossed them for them to grasp, which has them hover no more. */
export function graspable(battle: Battle, fighter: Fighter): DroppedWeapon[] {
  return dancingIn(battle)
    .filter(({ owner, space }) => owner === fighter && feetBetween(battle.ground.grid, fighter, space) <= FEET_A_CELL)
    .map(({ name, space }) => ({ who: fighter.id, name, at: space.at }));
}

/** Has a sword that hovers beside whoever tossed it hover no more as they grasp it. */
export function letDance(battle: Battle, fighter: Fighter, name: string): Beat[] {
  const own = dancingIn(battle).find((one) => one.owner === fighter && one.name === name);
  return own ? dropStanding(battle, (one) => one !== own.left) : [];
}

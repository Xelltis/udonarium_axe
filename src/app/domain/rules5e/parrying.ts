import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, foesOf } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { rangeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { canSee, hasCondition } from '@axe/domain/rules5e/conditions';
import { isLostWith, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { inflict } from '@axe/domain/rules5e/harm';
import type { AttackAction, SmallAction, Whisking } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { mayStepTo, stepTo } from '@axe/domain/rules5e/walking';

/**
 * Whether somebody hit by an attack may turn it aside with something of its: one from near alone, but where that says
 * otherwise, with a weapon in its hands where it takes one, and seeing who struck where it takes that.
 */
export function mayParry(
  battle: Battle,
  target: Fighter,
  attacker: Fighter,
  action: SmallAction,
  isFar: boolean
): boolean {
  const { armed, range, sighted } = action;
  if (isFar && range === undefined && !action.anyBlow) return false;
  if (armed && !isArmed(battle, target, armed)) return false;
  return !(sighted || range !== undefined) || canSee(battle, target, attacker);
}

/** Whether a fighter has a weapon in its hands: any, or one it strikes from near with. */
export function isArmed(battle: Battle, fighter: Fighter, armed: 'any' | 'melee'): boolean {
  const held = weaponsHeldBy(battle, fighter);
  if (armed === 'any') return held.length > 0;
  return (fighter.creature.actions ?? []).some(
    (one) => one.kind === 'attack' && one.to !== 'ranged' && held.includes(one.name)
  );
}

/**
 * What somebody goes on to do once an attack it turned aside, or tried to, is over: striking back at whoever missed it
 * with that, or going elsewhere at once with what that brings on those it comes among (see `Whisking`).
 */
export function goOnFrom(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  beats: readonly Beat[],
  draw: Draw
): Beat[] {
  const names = beats.flatMap((beat) =>
    beat.is === 'use' && beat.as === 'reaction' && beat.who === target.id && beat.targets[0] === attacker.id
      ? [beat.name]
      : []
  );
  const parried = (target.creature.reactions ?? []).find(
    (one): one is SmallAction => one.kind === 'parry' && names.includes(one.name)
  );
  if (!parried || !canAct(target)) return [];
  if (parried.whisks) return whisk(battle, target, parried.name, parried.whisks, draw);
  const isMissed = beats.some(
    (beat) => beat.is === 'attack' && beat.who === attacker.id && beat.target === target.id && !beat.hit
  );
  const blow = isMissed ? blowBack(battle, target, attacker, parried) : undefined;
  return blow ? strike(battle, target, blow, attacker, draw) : [];
}

/** The first blow of those a parry is answered with that gets to whoever is struck back at from where one stands. */
function blowBack(
  battle: Battle,
  fighter: Fighter,
  other: Fighter,
  { steps = [] }: SmallAction
): AttackAction | undefined {
  const feet = feetBetween(battle.ground.grid, fighter, other);
  const names = steps.flatMap(({ of }) => of);
  return (fighter.creature.actions ?? []).find(
    (one): one is AttackAction =>
      one.kind === 'attack' &&
      names.includes(one.name) &&
      !isLostWith(battle, fighter, one) &&
      rangeOfBlow(one, feet) !== null &&
      hasLine(battle.ground, fighter, other)
  );
}

/** Has one teleport to where it brings what comes with that on the most enemies it sees, or the farthest off for none. */
function whisk(battle: Battle, fighter: Fighter, name: string, { feet, size, fail }: Whisking, draw: Draw): Beat[] {
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter).filter((foe) => canSee(battle, fighter, foe));
  const around = (at: number): Fighter[] =>
    foes.filter((foe) => feetBetween(grid, { at, span: fighter.span }, foe) <= size);
  const fresh = (at: number): number => around(at).filter((foe) => !hasCondition(foe, 'blinded')).length;
  let best: number | undefined;
  let most = -1;
  for (const at of battle.ground.cells.keys()) {
    if (!mayStepTo(battle, fighter, at, feet)) continue;
    const off = feetBetween(grid, fighter, { at, span: fighter.span }) / FEET_A_CELL;
    const worth = fresh(at) * 100 + off;
    if (worth <= most) continue;
    most = worth;
    best = at;
  }
  if (best === undefined) return [];
  const beats = stepTo(battle, fighter, best, draw);
  const caught = around(best).filter((foe) => canSee(battle, fighter, foe));
  return [
    ...beats,
    ...caught.flatMap((foe) =>
      inflict(battle, fighter, foe, fail, { name, by: fighter.id }, { magical: true, asked: true }, draw)
    ),
  ];
}

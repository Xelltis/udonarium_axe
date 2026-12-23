import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, fighterOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { blowRangeTo, isUnarmed, isWeaponBlow, strike } from '@axe/domain/rules5e/blows';
import { canSee, traitOf } from '@axe/domain/rules5e/conditions';
import { isLostWith } from '@axe/domain/rules5e/dropped-weapons';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { isBlowFromNear } from '@axe/domain/rules5e/knocking-out';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What the armour class of one who has learnt to fend off blow after blow grows by, by the older rules. */
const FENDED = 4;

/** Whether an attack may be made with something at somebody from where one is, whoever that is. */
function gets(battle: Battle, attacker: Fighter, action: AttackAction, one: Fighter): boolean {
  return isUp(one) && !isLostWith(battle, attacker, action) && blowRangeTo(battle, attacker, action, one) !== null;
}

/**
 * Has an attack with a weapon, whether it hit or not, go on with another by the same weapon against a second creature,
 * once in each of the turns of whoever has learnt to break a horde: one within five feet of the first and in range of
 * the weapon, which by the newer rules it has made no attack against this turn. One left to itself goes on to whoever
 * is the nearest to falling.
 */
export function breakHorde(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  first: Fighter,
  draw: Draw
): Beat[] {
  const { spent } = attacker;
  const trait = traitOf(attacker, 'breaksHordes');
  if (!trait || battle.turn !== attacker.id || spent.hordeBroken || !isUp(attacker)) return [];
  if (!isWeaponBlow(action) || isUnarmed(action) || !spent.attacked?.includes(first.id)) return [];
  const isFresh = (one: Fighter): boolean => battle.edition === '5.1' || !spent.attacked?.includes(one.id);
  const seconds = battle.fighters.filter(
    (one) =>
      one !== first &&
      one.side !== attacker.side &&
      isFresh(one) &&
      feetBetween(battle.ground.grid, first, one) <= FEET_A_CELL &&
      gets(battle, attacker, action, one)
  );
  if (seconds.length < 1) return [];
  const options = seconds.map(({ id }): AskOption => ({ id, name: trait.name, who: id }));
  const about = { is: 'breaks', who: attacker.id, at: first.id, name: action.name } as const;
  const weakest = seconds.reduce((least, one) => (one.hp < least.hp ? one : least));
  const pick = decide(battle, attacker, about, options, () => weakest.id);
  const second = seconds.find(({ id }) => id === pick);
  if (!second) return [];
  const { hit } = spent;
  spent.hordeBroken = true;
  const told: Beat = { is: 'use', who: attacker.id, name: trait.name, as: 'trait', targets: [second.id] };
  const beats = [told, ...strike(battle, attacker, action, second, draw)];
  spent.hit ??= hit;
  return beats;
}

/**
 * Has whoever an attack roll has just hit fend off what comes after it from the same creature, till the turn it was
 * made in ends, where it has learnt to: its rolls against that one are at a disadvantage by the newer rules, and by
 * the older ones that one is the harder for it to hit.
 */
export function fendOff({ edition }: Battle, attacker: Fighter, target: Fighter): Beat[] {
  const trait = traitOf(target, 'fendsOff');
  if (!trait || attacker.effects.some(({ name, from }) => name === trait.name && from === target.id)) return [];
  const boon = edition === '5.1' ? { foiled: FENDED } : { attacksBadly: 'source' as const };
  attacker.effects.push({ name: trait.name, from: target.id, until: 'turnEnd', boon: { ...boon, until: 'turnEnd' } });
  return [{ is: 'boon', who: attacker.id, name: trait.name, on: true }];
}

/**
 * Has somebody who has learnt to slay giants attack a large creature or a larger one with its reaction right after that
 * one's attack at it from within five feet, hit or miss, where it sees it. One left to itself always does, with what
 * comes first of all it may attack with.
 */
export function turnOnGiant(battle: Battle, made: Extract<Beat, { is: 'attack' }>, draw: Draw): Beat[] {
  const { who, target } = made;
  const self = fighterOf(battle, target);
  const giant = fighterOf(battle, who);
  const trait = self && traitOf(self, 'slaysGiants');
  if (!self || !giant || !trait || !canReact(self) || !isUp(giant) || !canSee(battle, self, giant)) return [];
  if (isNoLarger(giant, 'medium') || feetBetween(battle.ground.grid, self, giant) > FEET_A_CELL) return [];
  const blows = (self.creature.actions ?? []).filter(
    (one): one is AttackAction => one.kind === 'attack' && gets(battle, self, one, giant)
  );
  if (blows.length < 1) return [];
  const near = blows.find(({ to }) => to !== 'ranged') ?? blows[0];
  const options = blows.map(({ name }): AskOption => ({ id: name, name, reaction: true }));
  const pick = decide(battle, self, { is: 'attacked', who: giant.id, at: self.id, name: made.name }, options, () =>
    giant.side === self.side ? PASS : near.name
  );
  const blow = blows.find(({ name }) => name === pick);
  if (!blow) return [];
  takeReaction(self);
  const told: Beat = { is: 'use', who: self.id, name: trait.name, as: 'reaction', targets: [giant.id] };
  return [told, ...strike(battle, self, blow, giant, draw)];
}

/** An attack made from near, what was told of it, and how it is made again at somebody else. */
interface Repeatable {
  readonly action: AttackAction;
  readonly target: Fighter;
  readonly beats: readonly Beat[];
  /** Where it comes at its target from, where that is not where the one striking stands. */
  readonly origin?: Footing;
  again(one: Fighter): Beat[];
}

/** Whether an attack missed the one it was made at, rather than a likeness of that one. */
function missedOne({ beats, target }: Repeatable): boolean {
  if (beats.some((beat) => beat.is === 'mirrored' && beat.isImage)) return false;
  return beats.some((beat) => beat.is === 'attack' && beat.target === target.id && !beat.hit);
}

/**
 * Has somebody who has learnt to stand against the tide use its reaction, as a creature of the other side misses it
 * with an attack made from near, to have that creature make the same attack again at another it can get at, whichever
 * is chosen. One left to itself picks the weakest of its foes, and lets the attack be where only friends are about.
 */
export function turnTide(battle: Battle, attacker: Fighter, made: Repeatable): Beat[] {
  const { action, target: self, origin } = made;
  const trait = traitOf(self, 'turnsTide');
  if (!trait || self.side === attacker.side || !isUp(attacker) || !canReact(self) || !missedOne(made)) return [];
  const isNear = (one: Fighter): boolean =>
    origin
      ? isUp(one) && feetBetween(battle.ground.grid, origin, one) <= FEET_A_CELL
      : isBlowFromNear(battle, attacker, one, action) && gets(battle, attacker, action, one);
  const others = battle.fighters.filter((one) => one !== attacker && one !== self && isNear(one));
  if (others.length < 1) return [];
  const options = others.map(({ id }): AskOption => ({ id, name: trait.name, who: id, reaction: true }));
  const about = { is: 'missed', who: attacker.id, at: self.id, name: action.name } as const;
  const pick = decide(battle, self, about, options, () => {
    const foes = others.filter(({ side }) => side !== self.side);
    return foes.length > 0 ? foes.reduce((least, one) => (one.hp < least.hp ? one : least)).id : PASS;
  });
  const other = others.find(({ id }) => id === pick);
  if (!other) return [];
  takeReaction(self);
  const told: Beat = { is: 'use', who: self.id, name: trait.name, as: 'reaction', targets: [other.id] };
  return [told, ...made.again(other)];
}

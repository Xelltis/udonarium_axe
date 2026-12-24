import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { footprintOf, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { cannotChangeAt, changeInto } from '@axe/domain/rules5e/changing';
import { dropEffects, letGo } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { bring, die, heal } from '@axe/domain/rules5e/harm';
import { trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { Creature, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

type Escaping = CreatureTrait & Required<Pick<CreatureTrait, 'escapes'>>;

/** How many failures one that lies helpless at no hit points is dead with. */
const FAILURES = 3;

/** What a creature has that has it get away as it is brought down, if anything (see `CreatureTrait.escapes`). */
function escapeOf(fighter: Fighter): Escaping | undefined {
  return trulyOf(fighter).traits?.find((one): one is Escaping => one.escapes !== undefined);
}

/** Whether it matters to a creature where its resting place is, as it does to a vampire. */
export function hasRestingPlace({ traits = [] }: Pick<Creature, 'traits'>): boolean {
  return traits.some(({ escapes, staked }) => escapes !== undefined || staked?.atRest === true);
}

/** Has where a creature stands be its resting place, where that matters to it and it has none yet. */
export function settleRest(fighter: Fighter): void {
  if (fighter.rests === undefined && hasRestingPlace(trulyOf(fighter))) fighter.rests = fighter.at;
}

/** Whether a creature is in its resting place, or lies helpless there with no hit points left. */
export function isAtRest({ ground }: Battle, fighter: Fighter): boolean {
  if (liesAtRest(fighter)) return true;
  return fighter.rests !== undefined && footprintOf(ground.grid, fighter).includes(fighter.rests);
}

/** Whether one that got away with no hit points left has come to its resting place, and lies helpless there. */
export function liesAtRest({ escaped }: Pick<Fighter, 'escaped'>): boolean {
  return escaped?.lain !== undefined;
}

/**
 * Has one brought down outside its resting place get away as mist in place of falling, where it has what does that: it
 * is destroyed where it cannot change into that. Nothing for any other, and for one brought down in its resting place.
 */
export function escapeAsMist(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | undefined {
  const trait = escapeOf(fighter);
  if (!trait || isAtRest(battle, fighter)) return undefined;
  const { into, within } = trait.escapes;
  if (cannotChangeAt(battle, fighter) || fighter.effects.some(({ keepsShape }) => keepsShape)) {
    return die(battle, fighter, draw);
  }
  fighter.escaped = { left: within };
  const changed = fighter.shift === into ? [] : changeInto(battle, fighter, into);
  return [{ is: 'escapes', who: fighter.id, name: trait.name, as: 'away' }, ...changed];
}

/**
 * Has some rounds go by for one that got away with no hit points left: it makes for its resting place, is destroyed
 * where it does not come to that in time, and lies helpless there in its true shape, till it regains a hit point by
 * itself. Answers how many of the rounds are left once it has.
 */
export function bideEscaped(
  battle: Battle,
  fighter: Fighter,
  rounds: number,
  draw: Draw
): { beats: Beat[]; left: number } {
  const trait = escapeOf(fighter);
  const { escaped } = fighter;
  if (!trait || !escaped || fighter.dead || fighter.hp > 0) return { beats: [], left: 0 };
  const beats: Beat[] = [];
  let left = rounds;
  if (escaped.left !== undefined) {
    const time = Math.min(rounds, escaped.left);
    const gone = makeForRest(battle, fighter, time);
    beats.push(...gone.beats);
    if (!isAtRest(battle, fighter)) {
      fighter.escaped = { left: escaped.left - time };
      if (escaped.left > time) return { beats, left: 0 };
      beats.push({ is: 'escapes', who: fighter.id, name: trait.name, as: 'late' });
      return { beats: [...beats, ...die(battle, fighter, draw)], left: 0 };
    }
    left -= gone.rounds;
    beats.push(...lieDown(battle, fighter, trait));
  }
  const lain = (fighter.escaped?.lain ?? 0) + left;
  fighter.escaped = { lain };
  if (lain < trait.escapes.mends) return { beats, left: 0 };
  beats.push(...heal(battle, fighter, 1, trait.name, fighter.id));
  return { beats, left: lain - trait.escapes.mends };
}

/** Has one that is mist go as far as it gets in so many rounds toward its resting place, through any crack there is. */
function makeForRest(battle: Battle, fighter: Fighter, rounds: number): { beats: Beat[]; rounds: number } {
  const { rests, at } = fighter;
  if (rests === undefined || at === rests) return { beats: [], rounds: 0 };
  const { walk, fly = 0 } = fighter.creature.speed;
  const speed = Math.max(walk, fly);
  const reach = reachOf(battle.ground, { ...moverOf(fighter), opens: true }, Infinity);
  const way = wayTo(reach, rests).filter((cell) => reach.feet[cell] <= speed * rounds);
  if (way.length < 2) return { beats: [], rounds };
  fighter.at = way[way.length - 1];
  const feet = reach.feet[fighter.at];
  const beats: Beat[] = [{ is: 'walk', who: fighter.id, way, feet, how: 'fly' }];
  for (const one of battle.fighters) if (isUp(one)) beats.push(...letGo(battle, one));
  return { beats, rounds: Math.ceil(feet / speed) };
}

/** Has one that has come to its resting place take its true shape again, and lie there with no power over its limbs. */
function lieDown(battle: Battle, fighter: Fighter, { name }: Escaping): Beat[] {
  fighter.escaped = { lain: 0 };
  return [
    { is: 'escapes', who: fighter.id, name, as: 'home' },
    ...changeInto(battle, fighter, TRUE_SHAPE),
    ...bring(battle, fighter, { is: 'paralyzed' }, { name, by: fighter.id }),
  ];
}

/** Has one that got away be over that, as it has hit points again. */
export function recoverFromEscape(fighter: Fighter): Beat[] {
  if (!fighter.escaped) return [];
  fighter.escaped = undefined;
  const name = escapeOf(fighter)?.name;
  return dropEffects(fighter, (one) => one.name === name && one.from === fighter.id && one.condition === 'paralyzed');
}

/**
 * What more damage does to one that got away with no hit points left: nothing while it is mist, and where it lies
 * helpless in its resting place what it does to anybody who has none, each a failure, or two where it strikes home.
 */
export function harmEscaped(
  battle: Battle,
  fighter: Fighter,
  { crit, loss, amount }: { crit?: boolean; loss?: boolean; amount: number },
  draw: Draw
): Beat[] {
  if (!liesAtRest(fighter) || loss || amount <= 0) return [];
  const failed = Math.min(FAILURES, (fighter.failed ?? 0) + (crit ? 2 : 1));
  fighter.failed = failed;
  const beats: Beat[] = [{ is: 'deathSave', who: fighter.id, saved: 0, failed, made: false }];
  return failed < FAILURES && amount < fighter.maxHp ? beats : [...beats, ...die(battle, fighter, draw)];
}

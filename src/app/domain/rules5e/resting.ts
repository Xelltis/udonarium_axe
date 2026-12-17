import { HEALING_POTION } from '@axe/domain/rules5e/adventurers';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeBackLent } from '@axe/domain/rules5e/conditions';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import { Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

const ARCANE_RECOVERY = 'Arcane Recovery';
const HIT_DICE = 'hitDice';

/** How many hit dice one who goes by levels has left to spend at a rest. */
export function hitDiceLeft(fighter: Fighter): number {
  return hitDiceAt(fighter.creature.cr, fighter.used);
}

/** How many hit dice one of a level has left, by what they have used. */
export function hitDiceAt(level: number, used: Readonly<Record<string, number>> = {}): number {
  return Math.max(0, Math.floor(level) - (used[HIT_DICE] ?? 0));
}

/**
 * A short rest: hit dice are spent while at least half of what one is worth is missing, and what comes back with
 * an hour's rest comes back, all of it or one use. A wizard regains some slots by it, once a day.
 */
export function restShort(fighter: Fighter, draw: Draw): number {
  const before = fighter.hp;
  if (fighter.dead) return 0;
  const die = Number(/d(\d+)/.exec(fighter.creature.hitDice)?.[1] ?? 8);
  const con = modifierOf(fighter.creature.scores[2]);
  if (fighter.hp <= 0) fighter.hp = 1;
  while (hitDiceLeft(fighter) > 0 && fighter.maxHp - fighter.hp >= ((die + 1) / 2 + con) / 2) {
    fighter.used[HIT_DICE] = (fighter.used[HIT_DICE] ?? 0) + 1;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + Math.max(1, rollDie(die, draw) + con));
  }
  const { actions, bonus, traits } = fighter.creature;
  const back = new Map<string, number>();
  for (const { name, pool, shortRest, recharge } of [...(actions ?? []), ...(bonus ?? [])]) {
    if (shortRest) back.set(pool ?? name, shortRest === 'one' ? 1 : Infinity);
    if (recharge) back.set(name, Infinity);
  }
  for (const [name, count] of back) {
    const used = (fighter.used[name] ?? 0) - count;
    if (used > 0) fighter.used[name] = used;
    else delete fighter.used[name];
  }
  if (traits?.some(({ name }) => name === ARCANE_RECOVERY) && !fighter.used[ARCANE_RECOVERY]) {
    recoverSlots(fighter);
  }
  clearAfterFight(fighter);
  return fighter.hp - before;
}

/** Gives back slots whose levels come to half the level of one who goes by levels, the highest first. */
function recoverSlots(fighter: Fighter): void {
  let left = Math.ceil(fighter.creature.cr / 2);
  for (let level = Math.min(5, left); level >= 1 && left > 0; level--) {
    while (left >= level && (fighter.used[`slot:${level}`] ?? 0) > 0) {
      fighter.used[`slot:${level}`]--;
      left -= level;
      fighter.used[ARCANE_RECOVERY] = 1;
    }
  }
}

/** A long rest, after which nothing is spent and nothing is missing. */
export function restLong(fighter: Fighter): void {
  if (fighter.dead) return;
  clearAfterFight(fighter);
  const potions = fighter.used[HEALING_POTION];
  fighter.maxHp += fighter.maxHpLost ?? 0;
  fighter.maxHpLost = undefined;
  fighter.hp = fighter.maxHp;
  fighter.tempHp = 0;
  fighter.used = potions ? { [HEALING_POTION]: potions } : {};
}

/** Takes off a fighter what does not outlast the fight it came in. */
export function clearAfterFight(fighter: Fighter): void {
  takeBackLent(fighter, fighter.effects);
  fighter.effects = [];
  fighter.holding = undefined;
  fighter.spent = freshTurn();
  fighter.reacted = undefined;
  fighter.dodging = undefined;
  fighter.hidden = undefined;
  fighter.crept = undefined;
  fighter.saved = undefined;
  fighter.failed = undefined;
  fighter.steady = undefined;
  fighter.gone = undefined;
}

import type { Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeBackLent } from '@axe/domain/rules5e/conditions';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import { type DiceThrown, type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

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
 * an hour's rest comes back, all of it or one use. A wizard regains some slots by it, once a day. It answers the
 * hit dice rolled, or null for one who spends none.
 */
export function restShort(fighter: Fighter, draw: Draw): DiceThrown | null {
  if (fighter.dead) return null;
  const die = Number(/d(\d+)/.exec(fighter.creature.hitDice)?.[1] ?? 8);
  const con = modifierOf(fighter.creature.scores[2]);
  if (fighter.hp <= 0) fighter.hp = 1;
  const faces: number[] = [];
  let back = 0;
  while (hitDiceLeft(fighter) > 0 && fighter.maxHp - fighter.hp >= ((die + 1) / 2 + con) / 2) {
    fighter.used[HIT_DICE] = (fighter.used[HIT_DICE] ?? 0) + 1;
    const face = rollDie(die, draw);
    const healed = Math.max(1, face + con);
    faces.push(face);
    back += healed;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + healed);
  }
  const { actions, bonus, traits } = fighter.creature;
  const restored = new Map<string, number>();
  for (const { name, pool, shortRest, recharge } of [...(actions ?? []), ...(bonus ?? [])]) {
    if (shortRest) restored.set(pool ?? name, shortRest === 'one' ? 1 : Infinity);
    if (recharge) restored.set(name, Infinity);
  }
  for (const [name, count] of restored) {
    const used = (fighter.used[name] ?? 0) - count;
    if (used > 0) fighter.used[name] = used;
    else delete fighter.used[name];
  }
  if (traits?.some(({ name }) => name === ARCANE_RECOVERY) && !fighter.used[ARCANE_RECOVERY]) {
    recoverSlots(fighter);
  }
  clearAfterFight(fighter);
  return faces.length > 0 ? { sides: die, faces, plus: back - faces.reduce((sum, face) => sum + face, 0) } : null;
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
  fighter.maxHp += fighter.maxHpLost ?? 0;
  fighter.maxHpLost = undefined;
  fighter.hp = fighter.maxHp;
  fighter.tempHp = 0;
  fighter.used = {};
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

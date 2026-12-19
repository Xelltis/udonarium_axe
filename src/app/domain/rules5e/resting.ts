import type { Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeBackLent } from '@axe/domain/rules5e/conditions';
import { modifierOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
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
 *
 * One who lies fallen has nothing of it: by SRD 5.2.1 a rest is begun with a hit point at least, and by 5.1,
 * which says nothing of it, one who is unconscious has no die to roll.
 */
export function restShort(fighter: Fighter, draw: Draw): DiceThrown | null {
  if (fighter.dead || fighter.hp <= 0) return null;
  const die = Number(/d(\d+)/.exec(fighter.creature.hitDice)?.[1] ?? 8);
  const con = modifierOf(fighter.creature.scores[2]);
  const closes = fighter.creature.traits?.some(({ does }) => does === 'woundCloser') === true;
  const faces: number[] = [];
  let back = 0;
  while (hitDiceLeft(fighter) > 0 && fighter.maxHp - fighter.hp >= ((die + 1) / 2 + con) / 2) {
    fighter.used[HIT_DICE] = (fighter.used[HIT_DICE] ?? 0) + 1;
    const face = rollDie(die, draw);
    const healed = Math.max(1, face + con) * (closes ? 2 : 1);
    faces.push(face);
    back += healed;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + healed);
  }
  const { actions, bonus, reactions, traits } = fighter.creature;
  const restored = new Map<string, number>();
  for (const { name, pool, shortRest, recharge } of [...(actions ?? []), ...(bonus ?? []), ...(reactions ?? [])]) {
    if (shortRest) restored.set(pool ?? name, shortRest === 'one' ? 1 : Infinity);
    if (recharge) restored.set(name, Infinity);
  }
  for (const [name, count] of restored) {
    const used = (fighter.used[name] ?? 0) - count;
    if (used > 0) fighter.used[name] = used;
    else delete fighter.used[name];
  }
  for (const { name } of traits?.filter((one) => one.name === ARCANE_RECOVERY || one.does === 'slotsRecovered') ?? []) {
    if (!fighter.used[name]) recoverSlots(fighter, name);
  }
  if (traits?.some(({ does }) => does === 'pactMagic')) {
    for (const key of Object.keys(fighter.used)) if (key.startsWith('slot:')) delete fighter.used[key];
  }
  for (const { name } of traits?.filter(({ does }) => does === 'slotBack') ?? []) {
    if (!fighter.used[name] && giveSlotBack(fighter, 3)) fighter.used[name] = 1;
  }
  clearAfterFight(fighter);
  return faces.length > 0 ? { sides: die, faces, plus: back - faces.reduce((sum, face) => sum + face, 0) } : null;
}

/** Gives back one spent slot of a level at most, the highest there is, and answers whether there was one. */
function giveSlotBack(fighter: Fighter, most: number): boolean {
  for (let level = most; level >= 1; level--) {
    if ((fighter.used[`slot:${level}`] ?? 0) < 1) continue;
    fighter.used[`slot:${level}`]--;
    return true;
  }
  return false;
}

/**
 * Gives back slots whose levels come to half the level of one who goes by levels, the highest first, and
 * counts it against what gives them back, by its name.
 */
function recoverSlots(fighter: Fighter, by: string): void {
  let left = Math.ceil(fighter.creature.cr / 2);
  for (let level = Math.min(5, left); level >= 1 && left > 0; level--) {
    while (left >= level && (fighter.used[`slot:${level}`] ?? 0) > 0) {
      fighter.used[`slot:${level}`]--;
      left -= level;
      fighter.used[by] = 1;
    }
  }
}

/**
 * A long rest, after which nothing is missing and nothing is spent, but by SRD 5.1 the hit dice: half of
 * them come back, one at least. It answers whether it did anything, which it does not for one who lies
 * fallen as it begins, as a long rest is had with a hit point at least by both editions.
 */
export function restLong(fighter: Fighter, edition: RulesEdition): boolean {
  if (fighter.dead || fighter.hp <= 0) return false;
  clearAfterFight(fighter);
  fighter.maxHp += fighter.maxHpLost ?? 0;
  fighter.maxHpLost = undefined;
  fighter.hp = fighter.maxHp;
  fighter.tempHp = 0;
  const level = Math.floor(fighter.creature.cr);
  const spent = edition === '5.1' ? Math.max(0, (fighter.used[HIT_DICE] ?? 0) - Math.max(1, Math.floor(level / 2))) : 0;
  fighter.used = spent > 0 ? { [HIT_DICE]: spent } : {};
  return true;
}

/**
 * Takes off a fighter what does not outlast the fight it came in. What binds one called up to its spell and
 * what keeps one in another shape do, and so does their caster's hold on them, found among those it is
 * cleared with.
 */
export function clearAfterFight(fighter: Fighter, others: readonly Fighter[] = [fighter]): void {
  const outlasting = fighter.effects.filter((one) => one.binds || one.shapes);
  takeBackLent(
    fighter,
    fighter.effects.filter((one) => !outlasting.includes(one))
  );
  fighter.effects = outlasting;
  const stillHeld = others.some((other) => other.effects.some((one) => one.held && one.from === fighter.id));
  if (!stillHeld) fighter.holding = undefined;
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

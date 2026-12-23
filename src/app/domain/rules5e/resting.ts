import { isMostGivenBack, restLostBy } from '@axe/domain/rules5e/ailing';
import type { Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { freshTurn, hasBoon } from '@axe/domain/rules5e/battle';
import {
  dropEffects,
  dropFought,
  dropMended,
  easeExhaustion,
  giveBackMost,
  GONE,
  loosenHold,
  scoreOf,
} from '@axe/domain/rules5e/conditions';
import { restingAsCopy } from '@axe/domain/rules5e/copy-rests';
import { isGateOf } from '@axe/domain/rules5e/gates';
import { countRest, usedForDays } from '@axe/domain/rules5e/interventions';
import { outlastingRest } from '@axe/domain/rules5e/item-charges';
import { unseal } from '@axe/domain/rules5e/kept-wounds';
import { easeOrdeal } from '@axe/domain/rules5e/raising';
import { readyAsBefore } from '@axe/domain/rules5e/readying';
import { type Creature, modifierOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type DiceThrown, type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { mendedByDie, restlessBy } from '@axe/domain/rules5e/sick-with';
import { giveUsesBack, mostUsesOf, usesLeftOf } from '@axe/domain/rules5e/stores';
import { dress } from '@axe/domain/rules5e/worn-in-shape';

const ARCANE_RECOVERY = 'Arcane Recovery';
/** What the hit dice one has spent are counted under. */
export const HIT_DICE = 'hitDice';

/** How many hit dice a creature has in all: as many as its hit points are thrown with, which one of a level has one a level of. */
export function hitDiceOf({ hitDiceMany, hitDice, cr }: Creature): number {
  return hitDiceMany ?? Number(/^(\d+)d/.exec(hitDice)?.[1] ?? cr);
}

/** How many hit dice a creature has left to spend at a rest, of its own where it is in a shape with some of that. */
export function hitDiceLeft(fighter: Fighter): number {
  return hitDiceAt(hitDiceOf(ownBody(fighter)), fighter.used);
}

/** What somebody is as to its hit points and its hit dice: itself, though it is in a shape that has its own of both. */
function ownBody({ creature, form, unshaped }: Fighter): Creature {
  return form?.hp === undefined ? creature : (unshaped ?? creature);
}

/** How many hit dice the shape somebody is in has left to spend at a rest, where it has any of its own. */
function shapeDiceLeft({ creature, form }: Fighter): number {
  return form?.hp === undefined ? 0 : Math.max(0, hitDiceOf(creature) - (form.spent ?? 0));
}

/** How many hit dice one of a level has left, by what they have used. */
export function hitDiceAt(level: number, used: Readonly<Record<string, number>> = {}): number {
  return Math.max(0, Math.floor(level) - (used[HIT_DICE] ?? 0));
}

/** What somebody has to know to settle on whether to roll one more of its hit dice at a rest. */
export interface HitDieAhead {
  readonly sides: number;
  readonly left: number;
  /** The hit points it has, the most it has, and those a die is good for as a rule. */
  readonly hp: number;
  readonly maxHp: number;
  readonly worth: number;
  /** The faces rolled so far. */
  readonly faces: readonly number[];
}

/** What one who has a short rest settles on in it. */
export interface RestChoices {
  /** Whether it rolls one more of its hit dice, as it stands after the last. */
  rollsOn(fighter: Fighter, ahead: HitDieAhead): boolean;
  /** The face a hit die of so many sides comes up with. */
  throwDie(fighter: Fighter, sides: number): number;
  /** The hit points the lowest a die may come to gives. */
  readonly least: number;
  /** Which of the levels it has back a spent slot of by something, so many levels being left of it; null for no more. */
  takesSlot(fighter: Fighter, by: string, levels: readonly number[], left: number): number | null;
  /** Whether it has back so many uses of something now by what does that so many times a day alone. */
  takesBack(fighter: Fighter, by: string, back: number, worth: boolean): boolean;
}

/** What one who is not asked settles on at a short rest: a die where half of what it is worth is missing. */
export function restingByItself(draw: Draw): RestChoices {
  return {
    rollsOn: (_, { hp, maxHp, worth }) => maxHp - hp >= worth / 2,
    throwDie: (_, sides) => rollDie(sides, draw),
    least: 1,
    takesSlot: (_, __, levels) => levels[0] ?? null,
    takesBack: (_, __, ___, worth) => worth,
  };
}

/**
 * A short rest: hit dice are spent one after another as long as whoever rests would (see `RestChoices`), and what comes
 * back with an hour's rest comes back, all of it or one use. A wizard regains some slots by it, once a day. It answers
 * the hit dice rolled, or null for one who spends none. One in a shape that has hit points of its own spends the hit
 * dice of that on them.
 *
 * One who lies fallen has nothing of it: by SRD 5.2.1 a rest is begun with a hit point at least, and by 5.1,
 * which says nothing of it, one who is unconscious has no die to roll. Nor has one whom something keeps from having any
 * good of it (see `restLostBy`); and one who regains no hit points spends no dice. A copy of somebody has none of its
 * spell slots back by any rest (see `restingAsCopy`).
 */
export function restShort(
  fighter: Fighter,
  draw: Draw,
  choices: RestChoices = restingByItself(draw)
): DiceThrown | null {
  return restingAsCopy(fighter, () => restAnHour(fighter, choices));
}

/**
 * Has somebody come to so many hit points by a rest, no more than the most it has: all of its own that a rest gives back
 * comes back by this alone, hit dice, a song and a night’s rest alike, those first that nothing but a rest does (see
 * `seal`).
 */
export function mendByRest(fighter: Fighter, hp: number): void {
  const before = fighter.hp;
  fighter.hp = Math.min(fighter.maxHp, hp);
  if (fighter.hp > before) dropMended(fighter);
  unseal(fighter, fighter.hp < fighter.maxHp ? fighter.hp - before : Infinity);
}

/** Has somebody roll its hit dice, or those of the shape it is in where that has some, one after another. */
function rollHitDice(fighter: Fighter, { rollsOn, throwDie, least }: RestChoices): DiceThrown | null {
  if (hasBoon(fighter, 'unhealed')) return null;
  const { creature, form } = fighter;
  const isOfShape = form?.hp !== undefined;
  const sides = Number(/d(\d+)/.exec(creature.hitDice)?.[1] ?? 8);
  const con = modifierOf(scoreOf(fighter, 'con'));
  const closes = creature.traits?.some(({ does }) => does === 'woundCloser') === true;
  const faces: number[] = [];
  let back = 0;
  for (;;) {
    const left = isOfShape ? shapeDiceLeft(fighter) : hitDiceLeft(fighter);
    const { hp, maxHp } = isOfShape ? { hp: form.hp ?? 0, maxHp: form.maxHp ?? form.hp ?? 0 } : fighter;
    const ahead = { sides, left, hp, maxHp, worth: (sides + 1) / 2 + con, faces };
    if (left < 1 || hp >= maxHp || !rollsOn(fighter, ahead)) break;
    const face = throwDie(fighter, sides);
    const given = hasBoon(fighter, 'diceMost') ? sides : face;
    const healed = mendedByDie(fighter, Math.max(least, given + con) * (closes ? 2 : 1));
    faces.push(face);
    back += healed;
    if (isOfShape) {
      Object.assign(form, { hp: Math.min(maxHp, hp + healed), spent: (form.spent ?? 0) + 1 });
      if (healed > 0) dropMended(fighter);
    } else {
      fighter.used[HIT_DICE] = (fighter.used[HIT_DICE] ?? 0) + 1;
      mendByRest(fighter, hp + healed);
    }
  }
  return faces.length > 0 ? { sides, faces, plus: back - faces.reduce((sum, face) => sum + face, 0) } : null;
}

function restAnHour(fighter: Fighter, choices: RestChoices): DiceThrown | null {
  if (fighter.dead || fighter.hp <= 0) return null;
  dress(fighter);
  if (restLostBy(fighter, 'shortRest')) return null;
  const thrown = rollHitDice(fighter, choices);
  const { actions, bonus, reactions, traits } = fighter.creature;
  const restored = new Map<string, number>();
  for (const { name, pool, shortRest, recharge } of [...(actions ?? []), ...(bonus ?? []), ...(reactions ?? [])]) {
    if (shortRest) restored.set(pool ?? name, shortRest === 'one' ? 1 : Infinity);
    if (recharge) restored.set(pool ?? name, Infinity);
  }
  for (const { name, shortRest } of traits ?? []) if (shortRest) restored.set(name, Infinity);
  for (const { spell, shortRest } of (actions ?? []).flatMap((one) => (one.kind === 'spells' ? one.spells : [])))
    if (shortRest) restored.set(`spell:${spell}`, Infinity);
  for (const [name, count] of restored) {
    const used = (fighter.used[name] ?? 0) - count;
    if (used > 0) fighter.used[name] = used;
    else delete fighter.used[name];
  }
  for (const { name } of traits?.filter((one) => one.name === ARCANE_RECOVERY || one.does === 'slotsRecovered') ?? []) {
    if (!fighter.used[name]) recoverSlots(fighter, name, choices);
  }
  if (traits?.some(({ does }) => does === 'pactMagic')) {
    for (const key of Object.keys(fighter.used)) if (key.startsWith('slot:')) delete fighter.used[key];
  }
  dropEffects(fighter, (one) => one.until === 'shortRest');
  gainByRest(fighter, choices);
  fighter.afresh = { after: 'shortRest' };
  return thrown;
}

/** The share of what a feature may give back once a day somebody has to have spent for that to be worth it. */
const WORTH_TAKING = 0.5;

/**
 * What the features of one who has had a short rest do for it besides (see `CreatureTrait.atShortRest`). One that does
 * it so many times a day alone does it as whoever has it would, which by itself is once half of the most it gives back
 * is spent.
 */
function gainByRest(fighter: Fighter, { takesBack }: RestChoices): void {
  for (const { name, perDay, atShortRest } of fighter.creature.traits ?? []) {
    if (!atShortRest) continue;
    const { pool, upTo = Infinity, eases } = atShortRest;
    if (eases) easeExhaustion(fighter);
    if (pool === undefined || (fighter.used[name] ?? 0) >= (perDay ?? Infinity)) continue;
    const left = usesLeftOf(fighter, pool);
    const most = mostUsesOf(fighter.creature, pool) ?? 0;
    const isWorthIt = most - left >= Math.min(upTo, most) * WORTH_TAKING;
    const back = Math.min(upTo, most - left);
    if (perDay !== undefined && (back < 1 || !takesBack(fighter, name, back, isWorthIt))) continue;
    if (giveUsesBack(fighter, pool, left + upTo) > 0 && perDay !== undefined) {
      fighter.used[name] = (fighter.used[name] ?? 0) + 1;
    }
  }
}

/**
 * Gives back as many of the spent slots of a fighter as a share of all of them comes to, rounded up, the highest first;
 * answers how many of each level.
 */
export function giveSlotsBack(fighter: Fighter, share: number): { level: number; count: number }[] {
  const slots = (fighter.creature.actions ?? []).flatMap((one) =>
    one.kind === 'spells' && !one.apart
      ? Object.entries(one.slots ?? {}).map(([level, most]) => ({ level: Number(level), most }))
      : []
  );
  let left = Math.ceil(slots.reduce((sum, { most }) => sum + most, 0) * share);
  return slots
    .sort((a, b) => b.level - a.level)
    .flatMap(({ level }) => {
      const key = `slot:${level}`;
      const count = Math.min(left, Math.max(0, fighter.used[key] ?? 0));
      if (count < 1) return [];
      left -= count;
      fighter.used[key] -= count;
      return [{ level, count }];
    });
}

/** Whether a fighter has any slot spent. */
export function hasSpentSlots({ used }: Fighter): boolean {
  return Object.entries(used).some(([key, count]) => key.startsWith('slot:') && count > 0);
}

/** The highest level of a slot that is given back at a short rest once a day. */
const HIGHEST_RECOVERED = 5;

/**
 * Gives back slots whose levels come to half the level of one who goes by levels, one after another as whoever has them
 * back would have it, and counts it against what gives them back, by its name.
 */
function recoverSlots(fighter: Fighter, by: string, { takesSlot }: RestChoices): void {
  let left = Math.ceil(fighter.creature.cr / 2);
  for (;;) {
    const levels = Array.from({ length: Math.min(HIGHEST_RECOVERED, left) }, (_, at) => at + 1)
      .filter((level) => (fighter.used[`slot:${level}`] ?? 0) > 0)
      .reverse();
    const level = levels.length > 0 ? takesSlot(fighter, by, levels, left) : null;
    if (level === null) return;
    fighter.used[`slot:${level}`]--;
    fighter.used[by] = 1;
    left -= level;
  }
}

/** Whether so many hours of a long rest are the whole of one to somebody (see `CreatureTrait.restsIn`). */
export function hasRestedLong({ creature }: Fighter, hours: number): boolean {
  return (creature.traits ?? []).some(({ restsIn }) => restsIn !== undefined && hours >= restsIn);
}

/**
 * A long rest, after which nothing is missing and nothing is spent, but by SRD 5.1 the hit dice: half of
 * them come back, one at least; and which takes one level of exhaustion off. It answers whether it did anything, which
 * it does not for one who lies fallen as it begins, as a long rest is had with a hit point at least by both editions,
 * nor for one whom something keeps from having any good of it (see `restLostBy`). One who regains no hit points has as
 * many after it as before, as one worn out by a plague has (see `restlessBy`), whose exhaustion may not be eased by it
 * either; and one something keeps from having back the most it had, no more at the most. The spells
 * somebody readied in place of others for the day before, it has ready no more; and it is under what its features have
 * it be after such a rest (see `CreatureTrait.afterLongRest`). Its exhaustion is eased by none that does not `ease` it.
 */
export function restLong(
  fighter: Fighter,
  edition: RulesEdition,
  { eases = true }: { readonly eases?: boolean } = {}
): boolean {
  return restingAsCopy(fighter, () => restANight(fighter, edition, eases));
}

function restANight(fighter: Fighter, edition: RulesEdition, eases: boolean): boolean {
  if (fighter.dead || fighter.hp <= 0) return false;
  dress(fighter);
  if (restLostBy(fighter, 'longRest')) return false;
  dropEffects(
    fighter,
    ({ until, boon }) => until === 'shortRest' || until === 'longRest' || boon?.arms?.whileHeld === true
  );
  const restless = restlessBy(fighter);
  if (isMostGivenBack(fighter)) giveBackMost(fighter, ({ till }) => till === 'rest');
  if (eases && restless !== 'unrested') easeExhaustion(fighter);
  easeOrdeal(fighter);
  readyAsBefore(fighter);
  if (!hasBoon(fighter, 'unhealed') && !restless) {
    mendByRest(fighter, fighter.maxHp);
    if (fighter.form?.maxHp !== undefined) fighter.form = { ...fighter.form, hp: fighter.form.maxHp, spent: undefined };
  }
  fighter.tempHp = 0;
  const back = Math.max(1, Math.floor(hitDiceOf(ownBody(fighter)) / 2));
  const spent = edition === '5.1' ? Math.max(0, (fighter.used[HIT_DICE] ?? 0) - back) : 0;
  fighter.used = {
    ...outlastingRest(fighter.used, edition),
    ...usedForDays(fighter),
    ...(spent > 0 ? { [HIT_DICE]: spent } : {}),
  };
  countRest(fighter);
  fighter.afresh = { after: 'longRest' };
  for (const { afterLongRest } of fighter.creature.traits ?? []) {
    if (!afterLongRest) continue;
    const { spell, dc, gives } = afterLongRest;
    fighter.effects.push({ name: spell, from: fighter.id, until: 'longRest', boon: gives, dc, magic: true, level: 1 });
  }
  return true;
}

/**
 * Takes off some what does not outlast the fight they were in, and makes them ready for what comes after it. What has
 * time left lasts on, and one who concentrates on a spell that lies on any of them yet, or is among those left
 * `standing`, goes on doing so. One out of the world comes back, through a gate that stands open yet too; but not one
 * sent off to another plane for good. One who lies fallen goes on as it was, dying or steady.
 */
export function clearAfterFight(party: readonly Fighter[], standing: readonly StandingSpell[] = []): void {
  for (const fighter of party) {
    dropEffects(fighter, (one) => standing.some((spell) => isGateOf(spell, one)));
    dropFought(fighter);
  }
  for (const fighter of party) {
    fighter.chant = undefined;
    loosenHold(fighter, party, standing);
    fighter.spent = freshTurn();
    fighter.reacted = undefined;
    fighter.stopsTime = undefined;
    fighter.frozen = undefined;
    fighter.snapped = undefined;
    fighter.begun = undefined;
    fighter.poised = undefined;
    fighter.up = undefined;
    fighter.dodging = undefined;
    fighter.yields = undefined;
    fighter.unsparing = undefined;
    fighter.words = undefined;
    fighter.hidden = undefined;
    fighter.crept = undefined;
    if (fighter.hp > 0) for (const key of ['saved', 'failed', 'steady'] as const) fighter[key] = undefined;
    fighter.gone = fighter.effects.some(({ name }) => name === GONE) || undefined;
    fighter.grip = undefined;
  }
}

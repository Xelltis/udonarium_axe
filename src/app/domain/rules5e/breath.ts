import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon, isImprisoned } from '@axe/domain/rules5e/battle';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { bearWorn, bring, die, hurt } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { IMMERSED, isInWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import { ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sphereAbout } from '@axe/domain/rules5e/shutting';

/** How many turns of a creature go by in a minute. */
const TURNS_A_MINUTE = 10;

/** The names of the traits of those that breathe water as well as air, or in place of it. */
const BREATHES_WATER: readonly string[] = ['Amphibious', 'Limited Amphibiousness', 'Water Breathing'];

/** How many rounds one that is dying, and can be neither healed nor made stable, lives at the most. */
const ROUNDS_TO_DIE = 5;

/** The names of the traits of those that breathe under water alone. */
const BREATHES_WATER_ALONE: readonly string[] = ['Water Breathing'];

/** The names of the traits of those that breathe air as well as water, but have to be under that every so often. */
const DRIES_OUT: readonly string[] = ['Limited Amphibiousness'];
/** How many rounds one of those goes without being under water before it suffocates out of that: four hours. */
const DRY_FOR = 4 * ROUNDS_AN_HOUR;

/** What being out of the water is told as on one that breathes nothing else, as no book has a name for it. */
export const ASHORE: HouseName = 'ashore';

/** An effect that keeps the one it is on from breathing (see `BoonGiven.airless`). */
type Stifling = EffectOn & { boon: NonNullable<EffectOn['boon']> };

/** Whether a creature breathes water, by its nature or by something on it. */
export function breathesWater(fighter: Fighter): boolean {
  const { effects, creature } = fighter;
  return (
    effects.some(({ boon }) => boon?.airless === 'air') ||
    (creature.traits ?? []).some(({ name }) => BREATHES_WATER.includes(name)) ||
    hasBoon(fighter, 'breathesWater')
  );
}

function stiflingOn(battle: Battle, fighter: Fighter): Stifling[] {
  if (isImprisoned(fighter)) return [];
  if (hasBoon(fighter, 'breathesAnything')) return [];
  const isAtHome = breathesWater(fighter);
  return fighter.effects.filter(
    (one): one is Stifling =>
      one.boon?.airless === true ||
      (one.boon?.airless === 'water' && !isAtHome && !sphereAbout(battle, fighter)) ||
      (one.boon?.airless === 'air' && !isInWater(battle, fighter))
  );
}

/**
 * For how many turns of its own a creature holds its breath: a minute and one more for each point of its modifier of
 * constitution, half a minute at the least, or as long as its own words say.
 */
export function breathHeld(fighter: Fighter): number {
  const own = (fighter.creature.traits ?? []).map(({ text }) => /hold its breath for (\d+) (minute|hour)/.exec(text));
  const [, much, unit] = own.find((one) => one !== null) ?? [];
  if (much) return Number(much) * TURNS_A_MINUTE * (unit === 'hour' ? 60 : 1);
  return Math.max(TURNS_A_MINUTE / 2, TURNS_A_MINUTE * (1 + modifierOf(scoreOf(fighter, 'con'))));
}

/**
 * What going without air does to a fighter as its turn begins or ends.
 *
 * By the older rules it holds its breath (see `breathHeld`), lasts as many rounds more as its modifier of constitution,
 * one at the least, and drops to 0 hit points as the next begins, not to be healed or made stable till it breathes
 * again. By the newer it gains a level of exhaustion as each of its turns ends, lying down or not, and is rid of them
 * once it breathes; but it holds its breath first where it has gone under water, or is out of the water it breathes
 * alone.
 */
export function goBreathless(battle: Battle, fighter: Fighter, at: 'start' | 'end', draw: Draw): Beat[] {
  const older = battle.edition === '5.1';
  if (fighter.dead || fighter.gone || at !== (older ? 'start' : 'end')) return [];
  const beats: Beat[] = [];
  for (const one of stiflingOn(battle, fighter)) {
    const from = { name: one.name, by: one.from };
    if (!older && (one.name === IMMERSED || one.boon.airless === 'air')) {
      one.stifled = (one.stifled ?? 0) + 1;
      if (one.stifled <= breathHeld(fighter)) continue;
    }
    if (!older) {
      beats.push(...bring(battle, fighter, { is: 'exhaustion', ...(one.while ? { while: one.while } : {}) }, from));
      continue;
    }
    one.stifled = (one.stifled ?? 0) + 1;
    if (one.stifled <= breathHeld(fighter) + Math.max(1, modifierOf(scoreOf(fighter, 'con')))) continue;
    one.boon = { ...one.boon, unhealed: true };
    const all = [{ type: 'bludgeoning' as const, amount: fighter.hp }];
    beats.push(...hurt(battle, fighter, all, { ...from, loss: true, drops: true }, draw));
    break;
  }
  return [...beats, ...bearWorn(battle, fighter, draw)];
}

function hasOneOf({ creature }: Fighter, names: readonly string[]): boolean {
  return (creature.traits ?? []).some(({ name }) => names.includes(name));
}

/**
 * Lays what being out of the water does on those that breathe nothing else as they are, and on those that have been
 * out of it for too long (see `dryOut`), and takes it off those in it again.
 */
export function settleAshore(battle: Battle): void {
  const isIt = ({ name }: EffectOn): boolean => name === ASHORE;
  for (const one of battle.fighters) {
    const isDry = hasOneOf(one, BREATHES_WATER_ALONE) || (one.dry ?? 0) >= DRY_FOR;
    const isOut = isDry && !one.dead && !one.gone && one.within === undefined && !isInWater(battle, one);
    if (isOut === one.effects.some(isIt)) continue;
    one.effects = isOut
      ? [...one.effects, { name: ASHORE, from: one.id, boon: { airless: 'air' }, ...choking(one) }]
      : one.effects.filter((effect) => !isIt(effect));
  }
}

/** One that has breathed till now without the water it has to be in every so often has no breath left to hold. */
function choking(fighter: Fighter): Pick<EffectOn, 'stifled'> {
  return hasOneOf(fighter, BREATHES_WATER_ALONE) ? {} : { stifled: breathHeld(fighter) };
}

/** Counts how long one that has to be under water every so often has not been, and lays what comes of that on it. */
export function dryOut(battle: Battle, fighter: Fighter, rounds: number): void {
  const isAbout = hasOneOf(fighter, DRIES_OUT) && !isUnderwater(battle, fighter);
  fighter.dry = isAbout ? Math.min(DRY_FOR, (fighter.dry ?? 0) + rounds) : undefined;
  settleAshore(battle);
}

/**
 * Has one that is out of the water it alone can breathe in go without air for so many rounds with no fight on, as it
 * does turn by turn in one (see `goBreathless`). One brought down so dies of it, as nothing makes it stable. Nobody is
 * taken to be under water all the while, where there is air above.
 */
export function stifleMeanwhile(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const isOut = (): boolean => stiflingOn(battle, fighter).some(({ boon }) => boon.airless === 'air');
  const beats: Beat[] = [];
  let left = rounds;
  for (; left > 0 && !fighter.dead && fighter.hp > 0 && isOut(); left--) {
    beats.push(...goBreathless(battle, fighter, battle.edition === '5.1' ? 'start' : 'end', draw));
  }
  const isDone = left >= ROUNDS_TO_DIE && !fighter.dead && fighter.hp <= 0 && isOut();
  return isDone ? [...beats, ...die(battle, fighter, draw)] : beats;
}

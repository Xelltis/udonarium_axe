import { chanceOfCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, isDown, isUnbeaten, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { againstWhatLies, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { bring, type EffectFrom, hurt, partsOf, takesAs, tellOf } from '@axe/domain/rules5e/harm';
import { inspiring } from '@axe/domain/rules5e/inspired-dice';
import { seal } from '@axe/domain/rules5e/kept-wounds';
import type { Festering, Tending } from '@axe/domain/rules5e/rules-data';
import { diceOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';

/** An effect on somebody that goes on harming it (see `Festering`). */
type Fester = EffectOn & { festers: NonNullable<EffectOn['festers']> };

function festersOn({ effects }: Fighter): Fester[] {
  return effects.filter((one): one is Fester => one.festers !== undefined);
}

/**
 * Deals each fighter what goes on harming it (see `Festering`) as a turn of somebody's begins or ends: on the one whose
 * turn it is, what is dealt as its own turns do; as one begins, what is dealt as those of whoever left it on another
 * do. One who has fallen is dealt it as well, and what has taken as much as it takes in all is over.
 */
export function festerOn(battle: Battle, whose: Fighter, at: 'start' | 'end', draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const isDue = (fighter: Fighter, { from, festers }: Fester): boolean =>
    festers.at === 'sourceStart'
      ? at === 'start' && from === whose.id
      : fighter === whose && (festers.at ?? 'start') === at;
  for (const fighter of battle.fighters) {
    const due = festersOn(fighter).filter((each) => isDue(fighter, each));
    for (const one of due) {
      if (!isUp(fighter) && !isDown(fighter)) break;
      if (fighter.effects.includes(one)) beats.push(...festerOnce(battle, fighter, one, draw));
    }
    beats.push(...closeAfter(battle, fighter, due, draw));
    if (fighter === whose && at === 'end') beats.push(...waneAtEnd(battle, fighter, draw));
  }
  return beats;
}

/** Has somebody save against each thing that goes on harming it the less for each such save (see `Festering.wanes`). */
function waneAtEnd(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of festersOn(fighter)) {
    const { wanes, damage } = one.festers;
    if (!wanes || !fighter.effects.includes(one) || (!isUp(fighter) && !isDown(fighter))) continue;
    const { beat, made } = rollSave(battle, fighter, wanes.save, wanes.dc, againstWhatLies(battle, one), draw);
    beats.push(beat);
    if (!made) continue;
    const less = damage.flatMap((roll) => {
      const { count, sides } = diceOf(roll.dice) ?? { count: 0, sides: 6 };
      return count > 1 ? [{ ...roll, dice: `${count - 1}d${sides}` }] : [];
    });
    if (less.length > 0) one.festers = { ...one.festers, damage: less };
    else beats.push(...dropEffects(fighter, ({ name, from }) => name === one.name && from === one.from));
  }
  return beats;
}

/** Has somebody make the save that ends what it was just dealt by, once for all of it (see `Festering.closes`). */
function closeAfter(battle: Battle, fighter: Fighter, due: readonly Fester[], draw: Draw): Beat[] {
  const one = due.find((each) => each.festers.closes);
  if (!one?.festers.closes || (!isUp(fighter) && !isDown(fighter))) return [];
  const { save, dc } = one.festers.closes;
  const { beat, made } = rollSave(battle, fighter, save, dc, againstWhatLies(battle, one), draw);
  return [beat, ...(made ? endFester(fighter, one) : [])];
}

/** What goes on harming one, put an end to by a check as hard as the spell that leaves it, where it says no other. */
export function asHardAs(given: Festering, dc: number | undefined): Festering {
  const { tended } = given;
  if (!tended?.check || tended.check.dc !== undefined) return given;
  return { ...given, tended: { ...tended, check: { ...tended.check, dc } } };
}

/** Deals somebody what has only now been left on it to go on harming it. */
export function festerNow(battle: Battle, fighter: Fighter, { name, by }: EffectFrom, draw: Draw): Beat[] {
  const one = festersOn(fighter).find((each) => each.name === name && each.from === by);
  return one ? festerOnce(battle, fighter, one, draw) : [];
}

/** Whether a space is near enough to what stays where it was left to be harmed by it there. */
function isWithin({ ground }: Battle, spot: Footing, { stands, place }: Fester['festers']): boolean {
  return !stands || !place || feetBetween(ground.grid, spot, place) <= stands.within;
}

/** Whether a space is one where something that stays where it was left goes on harming a fighter. */
export function isHaunted(battle: Battle, fighter: Fighter, spot: Footing): boolean {
  return festersOn(fighter).some(({ festers }) => festers.stands && isWithin(battle, spot, festers));
}

function festerOnce(battle: Battle, fighter: Fighter, one: Fester, draw: Draw): Beat[] {
  const { festers } = one;
  if (festers.damage.length === 0 || !isWithin(battle, fighter, festers)) return [];
  const source = fighterOf(battle, one.from) ?? fighter;
  const { asks } = festers;
  const save = asks && rollSave(battle, fighter, asks.save, asks.dc, againstWhatLies(battle, one), draw);
  if (save?.made) {
    festers.made = (festers.made ?? 0) + 1;
    return [save.beat, ...(festers.made === asks?.made ? endFester(fighter, one) : [])];
  }
  const told: Beat[] = [];
  const about = { name: one.name, at: fighter.id };
  const rethrows = source === fighter ? undefined : inspiring(battle, source, about, draw, tellOf(told));
  const when = { magical: true, ...(rethrows ? { rethrows } : {}) };
  const parts = partsOf(battle, { damage: festers.damage }, source, fighter, when, draw, (type, first) =>
    type === 'same' ? first : Array.isArray(type) ? type[0] : type
  );
  const from = { name: one.name, by: one.from, magical: true, ...(festers.loss ? { loss: true } : {}) };
  const had = fighter.hp;
  const beats = [...(save ? [save.beat] : []), ...told, ...hurt(battle, fighter, parts, from, draw)];
  if (festers.seals) seal(fighter, had - fighter.hp, from);
  const dealt = beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.who === fighter.id ? beat.amount : 0), 0);
  festers.dealt = (festers.dealt ?? 0) + dealt;
  const isOver = festers.most !== undefined && festers.dealt >= festers.most;
  return isOver || fighter.dead ? [...beats, ...endFester(fighter, one)] : beats;
}

/**
 * Has the wound a fighter's blow left on somebody deal so much more, as each hit more with that blow has it, and
 * answers whether there was one (see `Festering.grows`).
 */
export function deepen(target: Fighter, by: Fighter, blow: string, given: Festering | undefined): boolean {
  const wound = festersOn(target).find(({ name, from, festers }) => festers.grows && name === blow && from === by.id);
  if (!wound || !given) return false;
  wound.festers.damage = [...wound.festers.damage, ...given.damage];
  return true;
}

/** Ends what goes on harming somebody, and all like it with it (see `Festering.closes`). */
function endFester(fighter: Fighter, one: EffectOn): Beat[] {
  const isSuch = ({ festers }: EffectOn): boolean => one.festers?.closes !== undefined && festers?.closes !== undefined;
  return dropEffects(fighter, (each) => each === one || isSuch(each));
}

/** What a fighter putting an end to what goes on harming somebody comes to: what it ends, how, and how likely it is to. */
export interface Tended {
  one: EffectOn & { festers: Festering };
  how: Tending;
  chance: number;
}

/**
 * What of all that goes on harming somebody a fighter may put an end to with its action from where it stands, the worst
 * of it (see `Tending`): on itself, or on another within 5 feet of it where any may do it; nothing where there is none.
 */
export function tendingOf(battle: Battle, by: Fighter, target: Fighter): Tended | undefined {
  if (!isUp(target) && !isUnbeaten(target) && !isDown(target)) return undefined;
  if (feetBetween(battle.ground.grid, by, target) > FEET_A_CELL) return undefined;
  const harmOf = ({ festers }: Fester): number =>
    festers.damage.reduce(
      (sum, { type }) => sum + (Array.isArray(type) || type === 'same' ? 1 : takesAs(target, type, true)),
      0
    );
  const [one] = festersOn(target)
    .filter(({ festers: { tended } }) => tended && (by === target || tended.others === true))
    .sort((a, b) => harmOf(b) - harmOf(a));
  const how = one?.festers.tended;
  if (!one || !how) return undefined;
  const { check } = how;
  const chance = check ? chanceOfCheck(battle, by, check, check.dc ?? 10) : 1;
  return { one, how, chance };
}

/** Whether a fighter may spend its action putting an end to what goes on harming somebody (see `tendingOf`). */
export function mayTend(battle: Battle, by: Fighter, target: Fighter): boolean {
  return tendingOf(battle, by, target) !== undefined;
}

/**
 * Has a fighter put an end to what goes on harming somebody (see `tendingOf`), by the check that takes, where it takes
 * one; one that puts out a fire on it by rolling on the ground lies down for it.
 */
export function tend(battle: Battle, by: Fighter, target: Fighter, draw: Draw): Beat[] {
  const tending = tendingOf(battle, by, target);
  if (!tending) return [];
  const { one, how } = tending;
  const beats = how.rolls ? bring(battle, by, { is: 'prone' }, { name: one.name, by: by.id }) : [];
  if (!how.check) return [...beats, ...endFester(target, one)];
  const { ability, dc = 10 } = how.check;
  const roll = rollCheck(battle, by, { ...how.check, dc, name: one.name }, draw);
  const made = roll.total >= dc;
  beats.push({ is: 'save', who: by.id, name: one.name, ability, dc, roll, made, check: true });
  if (!made) return beats;
  return [...beats, ...(how.ends ? endSpell(battle, one.from, one.name) : endFester(target, one))];
}

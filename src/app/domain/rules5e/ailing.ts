import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { againstWhatLies, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hurt, sap } from '@axe/domain/rules5e/harm';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { RestLost } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/** Something on somebody that wastes it away (see `Wasting`). */
type WastingOn = EffectOn & { wastes: NonNullable<EffectOn['wastes']> };

function wastingOn({ effects }: Fighter, at: WastingOn['wastes']['at']): WastingOn[] {
  return effects.filter((one): one is WastingOn => one.wastes?.at === at);
}

/** Has so many rounds go by for what wastes somebody away day by day, which it does as each day of it is over. */
export function wasteBy(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of wastingOn(fighter, 'day')) {
    one.wastes = { ...one.wastes, left: (one.wastes.left ?? ROUNDS_A_DAY) - rounds };
    while (one.wastes.left! <= 0 && !fighter.dead && fighter.effects.includes(one)) {
      one.wastes.left! += ROUNDS_A_DAY;
      beats.push(...waste(battle, fighter, one, draw));
    }
  }
  return beats;
}

/** What wastes somebody away as it finishes a long rest does to it as it does. */
export function wasteAtRest(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return wastingOn(fighter, 'longRest').flatMap((one) => waste(battle, fighter, one, draw));
}

/** Has something waste somebody away once: the save that may spare it that, and end it, and what is taken of it. */
function waste(battle: Battle, fighter: Fighter, one: WastingOn, draw: Draw): Beat[] {
  if (fighter.dead) return [];
  const { name, from: by, condition, wastes } = one;
  const { dice, against, ends, tillOver, dusts, harms } = wastes;
  const beats: Beat[] = [];
  if (against) {
    const brings = condition ? [condition] : [];
    const rolled = rollSave(
      battle,
      fighter,
      against.ability,
      against.dc,
      againstWhatLies(battle, one, { brings }),
      draw
    );
    beats.push(rolled.beat);
    if (rolled.made) {
      wastes.made = (wastes.made ?? 0) + 1;
      const isOver = ends === true || (ends && wastes.made >= ends);
      return isOver ? [...beats, ...dropEffects(fighter, (each) => each === one)] : beats;
    }
  }
  const from = { name, by, till: tillOver ? ('over' as const) : ('rest' as const) };
  const thrown = rollDice(dice, draw);
  const harm = harms ? hurt(battle, fighter, [{ type: harms, amount: thrown.total, thrown }], { name, by }, draw) : [];
  beats.push(...harm, ...sap(battle, fighter, harms ? harmIn(harm, fighter) : thrown.total, from, draw));
  if (!dusts || !fighter.dead) return beats;
  fighter.dust = true;
  return [...beats, { is: 'dusts', who: fighter.id }];
}

/** How many hit points somebody was dealt among what was told. */
function harmIn(beats: readonly Beat[], { id }: Fighter): number {
  return beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.who === id ? beat.amount : 0), 0);
}

/** What keeps somebody from having any good of a rest, by its name; nothing where nothing does (see `Ailing.noRest`). */
export function restLostBy({ effects }: Fighter, rest: Exclude<RestLost, 'any'>): string | undefined {
  return effects.find(({ noRest }) => noRest === 'any' || noRest === rest)?.name;
}

/** Whether a long rest gives somebody back what was taken of its most hit points that one does. */
export function isMostGivenBack({ effects }: Fighter): boolean {
  return !effects.some(({ keepsMost }) => keepsMost);
}

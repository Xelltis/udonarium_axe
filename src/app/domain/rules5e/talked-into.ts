import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { hasSight } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, GONE, inure } from '@axe/domain/rules5e/conditions';
import { hurt, partFrom } from '@axe/domain/rules5e/harm';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/** Keeps on those a spell has just taken hold of what its caster said they are to do, and tells of it. */
export function say(battle: Battle, caster: Fighter, spell: Spell, words: string | undefined): Beat[] {
  if (!words) return [];
  return battle.fighters.flatMap((one): Beat[] => {
    const on = one.effects.find(({ name, from, boon, words: said }) => {
      return name === spell.id && from === caster.id && boon?.worded && said === undefined;
    });
    if (!on) return [];
    on.words = words.trim();
    return [{ is: 'said', who: caster.id, to: one.id, name: spell.id, words: on.words }];
  });
}

/** What has a creature do what it was told in words, where anything does. */
export function saidTo({ effects }: Pick<Fighter, 'effects'>): EffectOn | undefined {
  return effects.find(({ boon }) => boon?.worded);
}

/** Whether a creature does what it was told in words, and that is a thing it may be done with (see `BoonGiven.strays`). */
export function isDoneAsSaid(fighter: Pick<Fighter, 'effects'>): boolean {
  const boon = saidTo(fighter)?.boon;
  return boon !== undefined && boon.strays === undefined;
}

/** Whether a creature would be dealt anything for going against what it was told: not twice in one day. */
export function mayGoAgainst(fighter: Pick<Fighter, 'effects' | 'inured'>): boolean {
  return strayed(fighter) !== undefined;
}

/** Has a creature go against what it was told in words, which deals it what it is dealt for that once in a day. */
export function goAgainst(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = strayed(fighter);
  if (!on?.boon?.strays) return [];
  const { dice, type } = on.boon.strays;
  inure(fighter, on.name, [on.from]);
  const thrown = rollDice(dice, draw);
  return hurt(
    battle,
    fighter,
    [{ type, amount: thrown.total, thrown }],
    { name: on.name, by: on.from, magical: true },
    draw
  );
}

function strayed({ effects, inured = [] }: Pick<Fighter, 'effects' | 'inured'>): EffectOn | undefined {
  const isPaid = (one: EffectOn): boolean => inured.some(({ name, by }) => name === one.name && by === one.from);
  return effects.find((one) => one.boon?.strays !== undefined && !isPaid(one));
}

/** Ends what has a creature do what it was told in words, as it has done all of that. */
export function finishSaid(fighter: Fighter): Beat[] {
  const on = saidTo(fighter);
  return on ? dropEffects(fighter, ({ name, from }) => name === on.name && from === on.from) : [];
}

/** Whether nobody a creature is against has it in sight any more. */
function isOutOfSight(battle: Battle, fighter: Fighter): boolean {
  return foesOf(battle, fighter).every((foe) => !hasSight(battle.ground, foe, fighter));
}

/**
 * Has a creature that was talked into leaving be gone, for as long as what has it leave lasts, once nobody it is
 * against has it in sight any more; nothing while anybody has.
 */
export function goOffTalked(battle: Battle, fighter: Fighter, on: EffectOn): Beat[] {
  return fighter.effects.includes(on) && isOutOfSight(battle, fighter) ? goOff(battle, fighter, on) : [];
}

/**
 * Has those of the foes who were talked into leaving, and are on their way out of a fight that is over, be gone from
 * there, with nobody left to keep them, and answers who they are.
 */
export function leaveWithFight(battle: Battle): Fighter[] {
  const leaving = battle.fighters.filter(({ side, dead, gone }) => side === 'foes' && !dead && !gone);
  return leaving.filter((one) => {
    const on = one.effects.find(({ boon }) => boon?.obeys === 'leave');
    return on !== undefined && goOff(battle, one, on).length > 0;
  });
}

/** Has a creature be gone for as long as what has it leave lasts. */
function goOff(battle: Battle, fighter: Fighter, on: EffectOn): Beat[] {
  const isWith = ({ name, from, turns }: EffectOn): boolean =>
    name === on.name && from === on.from && turns !== undefined;
  const turns = on.turns ?? fighter.effects.find(isWith)?.turns;
  fighter.gone = true;
  fighter.effects.push({
    name: GONE,
    from: on.from,
    until: 'spell',
    ...(turns === undefined ? {} : { turns }),
    ...(on.held ? { held: true } : {}),
  });
  return [{ is: 'gone', who: fighter.id }, ...partFrom(battle, fighter)];
}

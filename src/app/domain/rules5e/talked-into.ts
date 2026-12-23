import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { hasSight } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, GONE } from '@axe/domain/rules5e/conditions';
import { partFrom } from '@axe/domain/rules5e/harm';
import type { Spell } from '@axe/domain/rules5e/rules-data';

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

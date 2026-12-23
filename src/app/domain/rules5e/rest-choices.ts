import { decide, decides, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { isInWildShape } from '@axe/domain/rules5e/kept-in-change';
import { type RestChoices, restingByItself } from '@axe/domain/rules5e/resting';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What a hit die is called as somebody is asked about one. */
export const HIT_DIE: HouseName = 'hit-die';

/** What staying in the shape one is in as it rests is called. */
const STAYS: HouseName = 'stay-in-shape';

/** What slots a feature gives back are answered by: the level of each. */
const SLOT = 'slot:';

/**
 * What those who have a short rest settle on in it, whoever plays them being asked: one more hit die after each, how it
 * throws that with the inspiration of its book, which slots a feature gives back, and whether one that gives something
 * back so many times a day alone does so now. Those `sated` have said already that they roll no more, and whoever says
 * so now is put among them.
 */
export function askedAtRest(
  battle: Battle,
  draw: Draw,
  tell: (beat: Beat) => void,
  sated: Set<string> = new Set()
): RestChoices {
  const itself = restingByItself(draw);
  return {
    rollsOn: (fighter, ahead) => {
      if (sated.has(fighter.id)) return false;
      const { sides, left, hp, maxHp, faces } = ahead;
      const about = { is: 'mends', who: fighter.id, faces, total: hp, dc: maxHp } as const;
      const option = { id: HIT_DIE, name: HIT_DIE, dice: `d${sides}`, left };
      const rolls = decides(battle, fighter, about, option, () => itself.rollsOn(fighter, ahead));
      if (!rolls && !battle.asking?.byItself(fighter)) sated.add(fighter.id);
      return rolls;
    },
    throwDie: (fighter, sides) => throwFor(battle, fighter, `1d${sides}`, HIT_DIE, draw, tell).total,
    least: battle.edition === '5.1' ? 0 : 1,
    takesSlot: (fighter, by, levels, left) => {
      const about = { is: 'regains', who: fighter.id, name: by, left } as const;
      const options = levels.map((level) => ({ id: `${SLOT}${level}`, name: by, slot: level }));
      const pick = decide(battle, fighter, about, options, () => options[0].id);
      return pick === PASS ? null : Number(pick.slice(SLOT.length));
    },
    takesBack: (fighter, by, count, worth) => {
      const about = { is: 'regains', who: fighter.id, name: by } as const;
      return decides(battle, fighter, about, { id: by, name: by, count }, () => worth);
    },
  };
}

/**
 * Has those in the shape of a beast they took as a druid does have their own back before they rest, but for those whose
 * player has them stay in it: what a rest gives back is for the shape one is its own in, and by the older rules a beast
 * has hit points and hit dice of its own.
 */
export function leaveShapesToRest(battle: Battle, fighters: readonly Fighter[]): Beat[] {
  return fighters.flatMap((one) => {
    if (!isInWildShape(one)) return [];
    const { name } = one.effects.find(({ shapes }) => shapes === true) ?? {};
    const about = { is: 'staysIn', who: one.id, name } as const;
    const stays = decides(battle, one, about, { id: STAYS, name: STAYS }, () => false);
    return stays ? [] : dropEffects(one, ({ shapes }) => shapes === true);
  });
}

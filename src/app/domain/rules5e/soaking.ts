import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { cellsOfArea } from '@axe/domain/rules5e/battle-ground';
import { inflict } from '@axe/domain/rules5e/harm';
import { hasWater, isInRunningWater, isInWater } from '@axe/domain/rules5e/immersion';
import type { CreatureTrait, DamageRoll, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { cellCount } from '@axe/domain/tabletop/fog/cell-grid';

type Soaked = NonNullable<CreatureTrait['soaked']>;

/**
 * What water does to a creature it harms (see `CreatureTrait.soaked`): as it has gone five feet in any, or as a turn of
 * its ends in water that runs.
 */
export function soak(battle: Battle, fighter: Fighter, when: Soaked['when'], draw: Draw): Beat[] {
  if (!hasWater(battle.ground)) return [];
  if (!(when === 'moves' ? isInWater(battle, fighter) : isInRunningWater(battle, fighter))) return [];
  return harmedBy(battle, fighter, when, draw);
}

function harmedBy(battle: Battle, fighter: Fighter, when: Soaked['when'], draw: Draw): Beat[] {
  if (fighter.dead || fighter.gone) return [];
  return (fighter.creature.traits ?? []).flatMap(({ name, soaked }) =>
    soaked?.when === when
      ? inflict(battle, fighter, fighter, { damage: soaked.damage }, { name, by: fighter.id }, {}, draw)
      : []
  );
}

/** What each gallon of water splashed on a creature deals it, as each five feet it goes in water does. */
export function harmOfGallon({ creature }: Fighter): readonly DamageRoll[] {
  return (creature.traits ?? []).flatMap(({ soaked }) => (soaked?.when === 'moves' ? soaked.damage : []));
}

/** Splashes so many whole gallons of water on a creature, each of which harms one that water does (see `harmOfGallon`). */
export function splash(battle: Battle, fighter: Fighter, gallons: number, draw: Draw): Beat[] {
  if (harmOfGallon(fighter).length < 1) return [];
  return Array.from({ length: Math.floor(gallons) }).flatMap(() => harmedBy(battle, fighter, 'moves', draw));
}

/** Whether any of some cells lies in a current. */
export function runsThrough(battle: Battle, cells: ReadonlySet<number>): boolean {
  const end = cellCount(battle.ground.grid);
  return [...cells].some((at) => at < end && isInRunningWater(battle, { at, span: 1 }));
}

/** Whether what a creature would let out about itself would be dispersed at once where it is (see {@link washAway}). */
export function wouldWashAway(battle: Battle, fighter: Fighter, { washes, area }: Spell): boolean {
  if (!washes || !area) return false;
  return runsThrough(battle, new Set(cellsOfArea(battle.ground, area, fighter, fighter.at)));
}

/**
 * Has water that runs disperse whatever was left in it that it does (see `Spell.washes`), as ink a creature let out: at
 * once, wherever any of that lies in a current.
 */
export function washAway(battle: Battle): Beat[] {
  return battle.standing
    .filter((one) => battle.spellOf(one.spell)?.washes && runsThrough(battle, cellsOfStanding(battle, one)))
    .flatMap((one): Beat[] => [
      { is: 'washed', who: one.from, spell: one.spell },
      ...endSpell(battle, one.from, one.spell, one),
    ]);
}

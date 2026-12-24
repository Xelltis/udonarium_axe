import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf, isHere } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { gearOn, stripOf } from '@axe/domain/rules5e/item-charges';
import { wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { isCurse } from '@axe/domain/rules5e/magic-items';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** How far off somebody whose things are touched may be, in feet. */
const TOUCH_FEET = 5;

/** The things somebody has whose curse has hold of them, by what each goes by. */
export function cursedThingsOn(fighter: Fighter): string[] {
  return gearOn(fighter)
    .filter(isCurse)
    .map((id) => wholeOfPart(id).id);
}

/**
 * Has the curse of something let go of somebody, and with that ends their attunement to it, which is all that it was to
 * them: it may be taken off and put away, as cursed as it was. What has hold of nobody is left as it is.
 */
export function looseCurse(battle: Battle, fighter: Fighter, id: string): Beat[] {
  if (!cursedThingsOn(fighter).includes(id)) return [];
  battle.gearCame = [...(battle.gearCame ?? []), { who: fighter.id, id, as: 'uncursed' }];
  stripOf(fighter, id);
  return [{ is: 'uncursed', who: fighter.id, name: id }];
}

/** Those within touch of a caster, itself among them, who may be reached for what they have on: those of its own. */
function withinTouch(battle: Battle, caster: Fighter): Fighter[] {
  const { grid } = battle.ground;
  return battle.fighters.filter(
    (one) =>
      one === caster || (isHere(one) && homeOf(one) === homeOf(caster) && feetBetween(grid, caster, one) <= TOUCH_FEET)
  );
}

/** The cursed things that have hold of those within touch of a caster, each once. */
export function cursedThingsBeside(battle: Battle, caster: Fighter): string[] {
  return [...new Set(withinTouch(battle, caster).flatMap(cursedThingsOn))];
}

/** Whether a spell ends every curse on what is touched, a thing as well as a creature. */
export function uncursesThings({ kind, lifts, endsOne }: Pick<Spell, 'kind' | 'lifts' | 'endsOne'>): boolean {
  return kind === 'cure' && !endsOne && lifts?.includes('curse') === true;
}

/** Has a spell cast on a cursed thing break the attunement of whoever within touch it has hold of. */
export function uncurseThing(battle: Battle, caster: Fighter, id: string): Beat[] {
  return withinTouch(battle, caster).flatMap((one) => looseCurse(battle, one, id));
}

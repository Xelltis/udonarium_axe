import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { attackOfSpell, scaled, type SpellCast } from '@axe/domain/rules5e/blows';
import { gearBehind } from '@axe/domain/rules5e/gear-names';
import { type HandUse, useBehind } from '@axe/domain/rules5e/hand';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';
import { itemOfBlow } from '@axe/domain/rules5e/weapons';

/**
 * What something a turn offers does, in one line with the numbers of whoever would do it, or nothing for
 * what the rules tell only in words.
 */
export function lineOfUse(
  { board: { words }, battle, current }: HandTurn,
  { key, sort, name, scroll }: HandUse
): string {
  const { fighter } = current;
  const isMagic = (sort === 'item' && !scroll && !gearBehind(name)) || (sort === 'spell' && magicItemOf(name));
  if (isMagic) return words.itemDoes(name);
  const use = useBehind(battle, fighter, key);
  if (!use) return '';
  return use.cast ? lineOfCast(words, fighter, use.cast) : words.line(use.action);
}

/**
 * What the magic weapon does that a turn offers to strike with, or nothing for any other, and for one that only adds to
 * the blows with it, which their line tells already.
 */
export function lineOfWeapon({ board: { words } }: HandTurn, { sort, name }: HandUse): string {
  const weapon = sort === 'blow' ? itemOfBlow(name) : undefined;
  return weapon === undefined || magicItemOf(weapon)?.base === 'weapon' ? '' : words.itemDoes(weapon);
}

function lineOfCast(words: RulesWords, fighter: Fighter, cast: SpellCast): string {
  return words.casting(cast, scaled(fighter, cast), withPlus(attackOfSpell(fighter, cast), cast));
}

/** A blow of a spell with what its caster adds to the harm, which is otherwise only added as it lands. */
function withPlus(blow: AttackAction, { spell, plus }: SpellCast): AttackAction {
  const [first, ...rest] = blow.hit?.damage ?? [];
  if (!spell.plusAbility || !first) return blow;
  return { ...blow, hit: { ...blow.hit, damage: [{ ...first, dice: moreDice(first.dice, `${plus}`) }, ...rest] } };
}

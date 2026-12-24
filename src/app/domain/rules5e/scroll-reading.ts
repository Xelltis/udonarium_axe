import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import { scrollCastBy } from '@axe/domain/rules5e/device-lore';
import { checkToRead } from '@axe/domain/rules5e/magic-devices';
import { magicItemOf, mayRead } from '@axe/domain/rules5e/magic-items';
import type { Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isFastOfHand } from '@axe/domain/rules5e/thieving';

/** How hard the spell of a scroll is to resist, by its level; what it adds to hit is eight less. */
const SCROLL_DCS = [13, 13, 13, 15, 15, 17, 17, 18, 18, 19] as const;

/**
 * The scrolls out of the pouch its side shares that somebody can make out, as what casts the spell of each: whatever
 * its spell is and however long that takes to cast, and as strong as its level has it. One somebody else is in the
 * midst of reading is not there for anybody besides. By the newer rules one with fast hands reads with a bonus action
 * in a fight what takes an action to cast.
 */
export function scrollsFor(battle: Battle, fighter: Fighter, as: Use['as']): SpellsAction[] {
  const { pouch = {}, edition, spellOf, leisure } = battle;
  if (fighter.side !== 'party') return [];
  const isQuick = as === 'bonus' && edition !== '5.1' && !leisure && isFastOfHand(fighter);
  return Object.entries(pouch).flatMap(([id, count]) => {
    const item = count > readBesides(battle, fighter, id) ? magicItemOf(id) : null;
    const spell = item?.sort === 'scroll' ? spellOf(item.of) : undefined;
    if (!spell || !mayRead(fighter.creature, spell)) return [];
    const read = scrollAction(id, spell);
    const quickly = isQuick && spell.cast === 'action' ? { as: { cast: 'bonus' as const } } : {};
    return [{ ...read, spells: [{ spell: spell.id, ...quickly }], ...scrollCastBy(fighter.creature, edition) }];
  });
}

/** How many scrolls of a name others are in the midst of reading, for a spell that takes longer than a turn to cast. */
function readBesides({ fighters }: Battle, fighter: Fighter, id: string): number {
  return fighters.filter((one) => one !== fighter && !one.dead && one.chant?.scroll === id).length;
}

function scrollAction(name: string, { id, level }: Spell): SpellsAction {
  const dc = SCROLL_DCS[level];
  return { kind: 'spells', name, text: '', pouch: true, dc, bonus: dc - 8, spells: [{ spell: id }] };
}

/**
 * Whether the spell of a scroll comes off for who reads it, as they make the check it takes against how high it is,
 * where it takes one (see `checkToRead`). The scroll is gone either way.
 */
export function readsScroll(
  battle: Battle,
  fighter: Fighter,
  { action: { name }, cast }: Use,
  draw: Draw
): { beats: Beat[]; comesOff: boolean } {
  const level = cast?.spell.level ?? 0;
  const asked = cast?.scroll ? checkToRead(battle, fighter, level, cast.plus) : null;
  if (!asked) return { beats: [], comesOff: true };
  const { ability } = asked;
  const dc = 10 + level;
  const roll = rollCheck(battle, fighter, { ...asked, dc, name }, draw);
  const made = roll.total >= dc;
  return { beats: [{ is: 'save', who: fighter.id, name, ability, dc, roll, made }], comesOff: made };
}

/** Has a scroll whose spell was broken off as it was cast be there as before, which is not lost so. */
export function keepScroll(battle: Battle, { scroll }: Pick<SpellCast, 'scroll'>): void {
  if (scroll) battle.pouch = { ...battle.pouch, [scroll]: (battle.pouch?.[scroll] ?? 0) + 1 };
}

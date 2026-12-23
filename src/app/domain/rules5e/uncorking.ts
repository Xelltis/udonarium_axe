import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Aim, SpellCast, Use } from '@axe/domain/rules5e/blows';
import { EFREETI_BOTTLE, NATURE, NATURE_DIE, OPENINGS } from '@axe/domain/rules5e/captives';
import { breakItem } from '@axe/domain/rules5e/item-charges';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { usesLeftOf } from '@axe/domain/rules5e/stores';

/** What comes of the first opening of it, which is what comes of each: by the die of an edition, up to each face. */
const COMES = {
  '5.1': [
    [10, 'attacks'],
    [90, 'serves'],
    [100, 'wishes'],
  ],
  '5.2.1': [
    [1, 'attacks'],
    [9, 'serves'],
    [10, 'wishes'],
  ],
} as const;

/**
 * Has whoever takes the stopper out of the bottle have the efreeti in it come out: to attack, to serve for an hour, or to
 * grant wishes, as the die thrown as the bottle was found has it every time. It is but a bottle after a fight or the
 * wishes, and after the fourth time it is opened to be served, as the efreeti gets away then.
 */
export function uncork(
  battle: Battle,
  who: Fighter,
  use: Use & { readonly cast: SpellCast },
  castIt: (use: Use, aim: Aim) => Beat[]
): Beat[] {
  const { edition } = battle;
  const face = Math.max(1, usesLeftOf(who, NATURE));
  const came = COMES[edition].find(([upTo]) => face <= upTo)?.[1] ?? 'serves';
  const isLast = usesLeftOf(who, OPENINGS) <= 1;
  who.used[OPENINGS] = (who.used[OPENINGS] ?? 0) + 1;
  const told = (what: string): Beat => ({
    is: 'wonder',
    who: who.id,
    name: EFREETI_BOTTLE,
    sides: NATURE_DIE[edition],
    face,
    came: what,
  });
  const gone = (): Beat[] => breakItem(battle, who, EFREETI_BOTTLE, 'gone');
  if (came === 'serves' && isLast) return [told('escapes'), ...gone()];
  const spell = battle.spellOf(partOf(EFREETI_BOTTLE, came));
  const beats = spell ? castIt({ ...use, cast: { ...use.cast, spell } }, { at: who.at, targets: [] }) : [];
  if (came === 'wishes') {
    const boon = { casts: { dc: 17, spells: [{ spell: 'wish' }], wishes: edition === '5.1' ? 3 : 1 } };
    who.effects.push({ name: 'wish', from: who.id, turns: 600, boon });
  }
  return [told(came), ...beats, ...(came === 'serves' ? [] : gone())];
}

import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { coinsIn, readRunPouch } from '@axe/domain/adventure/run-pouch';
import { type Battle, isUp } from '@axe/domain/rules5e/battle';
import { type Burden, burdenOf } from '@axe/domain/rules5e/burdens';
import { hasBack } from '@axe/domain/rules5e/riding';

/** Whether somebody bears some of what the party has: a hero, or an animal of the party’s own with a back to load. */
function bearsLoad({ band, ally, fighter }: Pick<RunCast, 'band' | 'ally' | 'fighter'>): boolean {
  return !band && isUp(fighter) && (!ally || (!fighter.called && hasBack(fighter.creature)));
}

/**
 * What the heroes of a party and its animals who are on their feet have on them and between them, against what they can
 * carry.
 */
export function partyLoad(
  { pouch }: Pick<DungeonRun, 'pouch'>,
  cast: readonly Pick<RunCast, 'band' | 'ally' | 'fighter'>[],
  { edition, spellOf, goods }: Pick<Battle, 'edition' | 'spellOf' | 'goods'>
): Burden {
  const read = readRunPouch(pouch);
  const carriers = cast.filter(bearsLoad).map(({ fighter }) => fighter);
  return burdenOf(carriers, { copper: coinsIn(read), goods, items: read.items }, edition, spellOf);
}

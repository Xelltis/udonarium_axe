import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heroOf } from '@axe/testing/rules5e-adventurers';

/** The first seed that draws an adventurer of a calling and a level a spell it casts from a slot of its own. */
export function seedKnowing(
  spell: string,
  role: AdventurerRole,
  level: number,
  edition: RulesEdition = '5.2.1'
): string {
  for (let nth = 0; nth < 400; nth++) {
    const seed = `w${nth}`;
    const { actions = [] } = heroOf(role, level, edition, {}, seed);
    if (actions.some((one) => one.kind === 'spells' && one.spells.some((known) => known.spell === spell))) return seed;
  }
  throw new Error(`no ${role} of level ${level} knows ${spell}`);
}

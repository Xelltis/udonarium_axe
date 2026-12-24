import type { HeroKey, RulesKey } from '@axe/domain/adventure/rules-key';
import { allOf, type Goods } from '@axe/domain/rules5e/gear-goods';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { isLooseStuff, materialId, needsOf } from '@axe/domain/rules5e/spell-materials';
import { goldAtFirst, setsOutAnyhow, setsOutWith } from '@axe/domain/rules5e/starting-packs';

/** One who goes on an adventure: what they are by the rules, and what the rules make of that. */
export interface GoesOn {
  readonly key: RulesKey;
  readonly creature?: Creature;
}

const isReadyMade = (key: RulesKey): key is HeroKey => 'role' in key;

/** What some set out on an adventure with that is neither a weapon, armour nor magic, all of it together. */
export function goodsSetOutWith(party: readonly GoesOn[], edition: RulesEdition): Goods {
  return allOf(
    ...party.map(({ key, creature }) =>
      isReadyMade(key) ? setsOutWith(edition, { ...key, creature }) : setsOutAnyhow(edition)
    )
  );
}

/** The gold some set out on an adventure with, beside what those who begin above the first level have. */
export function goldSetOutWith(party: readonly GoesOn[], edition: RulesEdition): number {
  return party.reduce(
    (sum, { key, creature }) => sum + (isReadyMade(key) ? goldAtFirst(edition, { ...key, creature }) : 0),
    0
  );
}

/**
 * What an adventure begun before anybody wrote down what the party has is taken to have: what they set out with, and
 * what the spells they have take and do not use up, which nobody asked them for till then.
 */
export function goodsOfOldSeat(
  party: readonly GoesOn[],
  edition: RulesEdition,
  spellOf: (id: string) => Spell | undefined
): Goods {
  const owned: Record<string, number> = {};
  for (const { creature } of party) {
    const known = (creature?.actions ?? []).flatMap((one) => (one.kind === 'spells' ? one.spells : []));
    for (const { spell: id } of known) {
      const spell = spellOf(id);
      for (const { stuff, gp, count = 1, used } of spell ? needsOf(edition, spell) : []) {
        if (used || stuff === 'coins' || stuff === 'holy-symbol' || stuff === 'holy-water' || stuff === 'ink') continue;
        const at = materialId(stuff, gp);
        owned[at] = Math.max(owned[at] ?? 0, isLooseStuff(stuff) ? gp * count : count);
      }
    }
  }
  return allOf(goodsSetOutWith(party, edition), owned);
}

import { AFTER_HIT } from '@axe/domain/rules5e/after-hit-spells';
import { lookedUp } from '@axe/domain/rules5e/looked-up';
import { spellOfItem } from '@axe/domain/rules5e/magic-called';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/** The spectral head a ring of the ram sends out, and what a staff of striking adds to a hit. */
export const RAM = 'ring-of-the-ram';
export const STRIKING = 'staff-of-striking';

/** What takes whoever wears a robe of stars off to the Astral Plane, and back. */
export const AMONG_STARS = 'robe-of-stars';

/**
 * What something magic does that whoever does it puts one or more of its charges into, or that follows a hit struck
 * with it, told of as spells are so that it is offered, chosen and done as those are. Each is written at the first
 * level, and each charge beyond the first has it done a level higher (see `SpellKnown.upTo`). None of these is a spell.
 */
const DEEDS: Readonly<Record<string, (edition: RulesEdition) => Spell>> = {
  [RAM]: (edition) => ({
    id: RAM,
    name: 'Ring of the Ram',
    level: 1,
    school: 'evocation',
    cast: 'action',
    range: 60,
    lasts: 0,
    kind: 'attack',
    to: 'ranged',
    hit: { damage: [{ dice: '2d10', type: 'force' }], push: 5 },
    slot: { dice: '2d10', push: 5 },
    rams: edition === '5.1' ? 'any' : 'plain',
    notSpell: true,
    text: '',
  }),
  [STRIKING]: () => ({
    ...AFTER_HIT,
    id: STRIKING,
    name: 'Staff of Striking',
    level: 1,
    school: 'evocation',
    kind: 'gives',
    on: 'self',
    afterHit: { by: 'melee', with: [STRIKING] },
    gives: { hits: [{ dice: '1d6', type: 'force' }], hitsBy: 'melee', once: true },
    slot: { dice: '1d6' },
  }),
  [AMONG_STARS]: () => ({
    id: AMONG_STARS,
    name: 'Robe of Stars',
    level: 1,
    school: 'conjuration',
    cast: 'action',
    range: 0,
    lasts: 0,
    kind: 'text',
    on: 'self',
    ways: [
      { id: 'astral', kind: 'works', works: { does: 'leaves' } },
      { id: 'from-astral', kind: 'works', works: { does: 'returns' } },
    ],
    notSpell: true,
    text: '',
  }),
};

/** What something magic does that is told of as a spell is, by its id: calls a creature up, or one of the deeds of its own. */
export function itemSpellOf(id: string, edition: RulesEdition): Spell | undefined {
  return spellOfItem(id, edition) ?? (Object.hasOwn(DEEDS, id) ? DEEDS[id](edition) : undefined);
}

/** The spells a fight looks up, with those among them that only a thing casts. */
export function withItemSpells(
  spellOf: (id: string) => Spell | undefined,
  edition: RulesEdition
): (id: string) => Spell | undefined {
  const own = lookedUp((id) => itemSpellOf(id, edition));
  return (id) => spellOf(id) ?? own(id);
}

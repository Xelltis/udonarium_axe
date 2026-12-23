import { withAction } from '@axe/domain/rules5e/gear-kit';
import { partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import type { Creature, RulesEdition, SaveAsked, Spell } from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';

/** What the poison of a dagger of venom is called by, as a part of what that does. */
const VENOM = 'venom';

/** What the poison does to the creature the dagger hits next. */
const POISON: SaveAsked = {
  save: 'con',
  dc: 15,
  byMagic: true,
  fail: { damage: [{ dice: '2d10', type: 'poison' }], conditions: [{ is: 'poisoned', until: 'minute' }] },
};

/** A creature that may have poison coat a dagger of its, as often as that holds any. */
export function coating(creature: Creature, id: string): Creature {
  const venom = partOf(id, VENOM);
  return withAction(creature, { kind: 'spells', name: venom, pool: id, text: '', spells: [{ spell: venom }] });
}

/**
 * What a dagger of venom coated with its poison is cast as, by what that goes by (see `coating`), an action by the older
 * rules and a bonus action by the newer: the poison stays on the blade for a minute, or till a creature is hit with it.
 */
export function venomousDaggerOf(name: string, edition: RulesEdition): Spell | undefined {
  const { id, part } = wholeOfPart(name);
  if (part !== VENOM) return undefined;
  return {
    id: name,
    name,
    level: 0,
    school: 'necromancy',
    cast: edition === '5.1' ? 'action' : 'bonus',
    range: 0,
    lasts: 10,
    kind: 'gives',
    on: 'self',
    imbues: { with: [blowOfItem(id)], asks: POISON, once: true, stays: true },
    notSpell: true,
    item: true,
    text: '',
  };
}

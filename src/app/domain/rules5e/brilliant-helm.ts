import { type GearBook, withAction } from '@axe/domain/rules5e/gear-kit';
import { type ItemStore, partOf } from '@axe/domain/rules5e/item-stores';
import {
  type Creature,
  type CreatureTrait,
  RULES_EDITIONS,
  type Spell,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';

/** The helm that is set with gems, each kind of which does something. */
export const BRILLIANT_HELM = 'helm-of-brilliance';

export const DIAMONDS = partOf(BRILLIANT_HELM, 'diamonds');
const RUBIES = partOf(BRILLIANT_HELM, 'rubies');
const FIRE_OPALS = partOf(BRILLIANT_HELM, 'fire-opals');
const OPALS = partOf(BRILLIANT_HELM, 'opals');
const FLAMES = partOf(BRILLIANT_HELM, 'flames');
export const GEMS = [DIAMONDS, RUBIES, FIRE_OPALS, OPALS];

/** How hard the spells it casts are to resist. */
const DC = 18;
/** How far the light of its diamonds reaches, in feet. */
export const HELM_LIGHT = 30;

/** The rounds of a day, which is how long a weapon it sets alight burns that nobody puts out. */
const DAY = 14400;

function gems(most: number, found: string): ItemStore {
  return { most, back: 'never', charges: true, found };
}

/** What setting a weapon in hand alight by its fire opals is cast as; nothing for anything else. */
export function flamesOfHelm(name: string): Spell | undefined {
  if (name !== FLAMES) return undefined;
  return {
    id: FLAMES,
    name: FLAMES,
    level: 0,
    school: 'evocation',
    cast: 'action',
    range: 0,
    lasts: DAY,
    kind: 'gives',
    on: 'self',
    gives: { sheds: { bright: 10, dim: 10 }, shed: 'douse-the-flames', shedAs: 'bonus' },
    imbues: { whileHeld: true, adds: [{ dice: '1d6', type: 'fire' }] },
    single: true,
    notSpell: true,
    item: true,
    text: '',
  };
}

/** What casts one spell as hard to resist as the helm makes it, taking a gem of the kind it is counted by. */
function casts(pool: string, spell: string, more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name: pool, text: '', dc: DC, bonus: DC - 8, spells: [{ spell }], ...more };
}

/**
 * The helm: as long as it has any of a kind of gem in it, that kind does something for whoever wears it, and each spell
 * cast by it takes one of a kind.
 */
export const HELM_OF_BRILLIANCE: GearBook = {
  name: 'Helm of Brilliance',
  rarity: ['veryRare'],
  where: 'head',
  attuned: RULES_EDITIONS,
  suits: () => true,
  holds: {
    diamonds: gems(10, '1d10'),
    rubies: gems(20, '2d10'),
    'fire-opals': gems(30, '3d10'),
    opals: gems(40, '4d10'),
  },
  does: (creature) => {
    const glows: CreatureTrait = {
      name: partOf(BRILLIANT_HELM, 'light'),
      text: '',
      does: 'aura',
      save: 'con',
      sure: true,
      whileLeft: DIAMONDS,
      only: ['undead'],
      area: { shape: 'emanation', size: HELM_LIGHT },
      fail: { damage: [{ dice: '1d6', type: 'radiant' }] },
    };
    const wards: CreatureTrait = {
      name: partOf(BRILLIANT_HELM, 'warmth'),
      text: '',
      whileLeft: RUBIES,
      boon: { resists: ['fire'] },
    };
    const spells = [
      casts(OPALS, 'daylight'),
      casts(FIRE_OPALS, 'fireball'),
      casts(DIAMONDS, 'prismatic-spray'),
      casts(RUBIES, 'wall-of-fire'),
      casts(FLAMES, FLAMES, { whileLeft: FIRE_OPALS }),
    ];
    const worn: Creature = { ...creature, traits: [...(creature.traits ?? []), glows, wards] };
    return spells.reduce((all, one) => withAction(all, one), worn);
  },
};

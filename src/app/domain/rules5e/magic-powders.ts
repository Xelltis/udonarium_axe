import { LESSON_BOOKS } from '@axe/domain/rules5e/lesson-books';
import type { PotionBook } from '@axe/domain/rules5e/potion-kit';
import type { RulesEdition, SaveAction, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** What has one thing do what it does as a spell only it casts, numbers and all where it asks for any. */
function deed(name: string, spell = name, more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name, text: '', spells: [{ spell }], ...more };
}

/** The kinds of creature a powder that has one sneeze does nothing to by the newer rules, and by the older. */
const UNBREATHING: Readonly<Record<RulesEdition, readonly string[]>> = {
  '5.1': ['construct', 'undead'],
  '5.2.1': ['construct', 'elemental', 'ooze', 'plant', 'undead'],
};

/** What makes everybody about whoever throws it out of sight, them among those, for as long as it takes. */
const vanishing = (name: string, edition: RulesEdition): SaveAction => ({
  kind: 'save',
  name,
  text: '',
  save: 'con',
  dc: 0,
  sure: true,
  area: { shape: 'emanation', size: 10, itself: true },
  goesOn: { rounds: 10, times: '2d4' },
  fail: {
    gives: {
      conditions: ['invisible'],
      endsOnAct: edition === '5.1' ? ['attacks', 'casts'] : ['attacks', 'casts', 'harms'],
      until: 'spell',
    },
  },
});

/** What has everybody about whoever throws it sneeze, so that they can do nothing and get no breath. */
const sneezing = (name: string, edition: RulesEdition): SaveAction => ({
  kind: 'save',
  name,
  text: '',
  save: 'con',
  dc: 15,
  area: { shape: 'emanation', size: 30, itself: true },
  madeBy: [...UNBREATHING[edition]] as SaveAction['madeBy'],
  fail: {
    gives: {
      conditions: ['incapacitated'],
      airless: true,
      until: 'cured',
      saveEnds: true,
      curedBy: ['lesser-restoration'],
    },
  },
});

/** What dries up a creature of water. */
const drying = (name: string): SaveAction => ({
  kind: 'save',
  name,
  text: '',
  save: 'con',
  dc: 13,
  range: 5,
  targets: 1,
  onlyIds: ['water-elemental'],
  byMagic: true,
  half: true,
  fail: { damage: [{ dice: '10d6', type: 'necrotic' }] },
});

/** The minutes of six days, which is how long whoever reads one of those books is at it. */
const SIX_DAYS = '8640';

/** The feathers that turn into something once, by what each turns into, and how hard each is to come by. */
const FEATHERS = {
  anchor: ['Anchor', 'uncommon'],
  bird: ['Bird', 'rare'],
  fan: ['Fan', 'uncommon'],
  'swan-boat': ['Swan Boat', 'rare'],
  tree: ['Tree', 'uncommon'],
  whip: ['Whip', 'rare'],
} as const;

/** The things out of the pouch that are thrown, scattered or let go of once, and gone with that. */
export const POWDERS: Readonly<Record<string, PotionBook>> = {
  'dust-of-disappearance': { name: 'Dust of Disappearance', rarity: ['uncommon'], thrown: vanishing },
  'dust-of-sneezing-and-choking': {
    name: 'Dust of Sneezing and Choking',
    rarity: ['uncommon'],
    guise: 'dust-of-disappearance',
    foolsSpells: true,
    thrown: sneezing,
  },
  'dust-of-dryness': { name: 'Dust of Dryness', rarity: ['uncommon'], found: '1d6+4', thrown: drying },
  ...Object.fromEntries(
    Object.entries(FEATHERS).map(([what, [name, rarity]]): [string, PotionBook] => [
      `feather-token-${what}`,
      {
        name: `Feather Token (${name})`,
        rarity: [rarity],
        older: ['rare'],
        thrown: (id) => deed(id, id, what === 'whip' ? { bonus: 9 } : {}),
      },
    ])
  ),
  ...Object.fromEntries(
    LESSON_BOOKS.map(([id, name]): [string, PotionBook] => [
      id,
      { name, rarity: ['veryRare'], thrown: () => ({ ...deed(id), minutes: SIX_DAYS }) },
    ])
  ),
  'bead-of-nourishment': {
    name: 'Bead of Nourishment',
    rarity: ['common'],
    older: [],
    thrown: (id) => deed(id),
  },
};

import type { Rarity } from '@axe/domain/rules5e/gear-kit';
import type { PotionBook } from '@axe/domain/rules5e/potion-kit';

const HOUR = 600;
const MINUTE = 10;

/** The giants a potion of giant strength may be made of the nail of, by the strength it gives and how rare it is. */
const GIANTS: Readonly<Record<string, readonly [strength: number, rarity: Rarity]>> = {
  hill: [21, 'uncommon'],
  frost: [23, 'rare'],
  stone: [23, 'rare'],
  fire: [25, 'rare'],
  cloud: [27, 'veryRare'],
  storm: [29, 'legendary'],
};

/** A spell cast without anybody keeping their mind on it. */
const UNHELD = { concentration: undefined } as const;

/** What is drunk or rubbed in that does more than heal, by what it goes by. */
export const DRINKS: Readonly<Record<string, PotionBook>> = {
  ...Object.fromEntries(
    Object.entries(GIANTS).map(([giant, [str, rarity]]): [string, PotionBook] => [
      `potion-of-${giant}-giant-strength`,
      {
        name: `Potion of Giant Strength (${giant})`,
        rarity: [rarity],
        gives: () => ({ scores: { str }, onlyRaises: true }),
        lasts: HOUR,
      },
    ])
  ),
  'potion-of-growth': {
    name: 'Potion of Growth',
    rarity: ['uncommon'],
    gives: () => ({
      grows: 'larger',
      checksWell: ['str'],
      savesWell: ['str'],
      hits: [{ dice: '1d4', type: 'same' }],
      hitsBy: 'sized',
    }),
    lasts: { '5.1': HOUR, '5.2.1': 10 * MINUTE },
    lastsTimes: { '5.1': '1d4' },
  },
  'potion-of-diminution': {
    name: 'Potion of Diminution',
    rarity: ['rare'],
    gives: () => ({ grows: 'smaller', checksBadly: ['str'], savesBadly: ['str'], blowsLess: '1d4' }),
    lasts: HOUR,
    lastsTimes: { '5.1': '1d4', '5.2.1': '1d4' },
  },
  'potion-of-gaseous-form': {
    name: 'Potion of Gaseous Form',
    rarity: ['rare'],
    gives: () => ({
      drifts: 10,
      bodiless: true,
      flows: true,
      enters: 'any',
      savesWell: ['str', 'dex', 'con'],
      tillDown: true,
      resists: ['bludgeoning', 'piercing', 'slashing'],
      proofAgainst: ['prone'],
      shed: 'regain-form',
      shedAs: 'bonus',
    }),
    lasts: HOUR,
  },
  'potion-of-animal-friendship': {
    name: 'Potion of Animal Friendship',
    rarity: ['uncommon'],
    gives: () => ({ casts: { dc: 13, spells: [{ spell: 'animal-friendship' }] } }),
    casts: (edition) => (edition === '5.1' ? undefined : { spell: { spell: 'animal-friendship', level: 3 }, dc: 13 }),
    lasts: HOUR,
  },
  'potion-of-poison': {
    name: 'Potion of Poison',
    rarity: ['uncommon'],
    guise: 'potion-of-healing',
    harms: (edition) => ({
      save: 'con',
      dc: 13,
      both: { damage: [{ dice: edition === '5.1' ? '3d6' : '4d6', type: 'poison' }] },
      fail:
        edition === '5.1'
          ? {
              conditions: [{ is: 'poisoned', until: 'cured' }],
              festers: { damage: [{ dice: '3d6', type: 'poison' }], venom: true, wanes: { save: 'con', dc: 13 } },
            }
          : { conditions: [{ is: 'poisoned', until: 'hour' }] },
    }),
  },
  'potion-of-vitality': {
    name: 'Potion of Vitality',
    rarity: ['veryRare'],
    older: [],
    cures: { conditions: ['poisoned'], lifts: ['exhaustion'], liftsAll: true },
    gives: () => ({ diceMost: true }),
    lasts: 24 * HOUR,
  },
  'potion-of-water-breathing': {
    name: 'Potion of Water Breathing',
    rarity: ['uncommon'],
    gives: () => ({ breathesWater: true }),
    lasts: { '5.1': HOUR, '5.2.1': 24 * HOUR },
  },
  'potion-of-clairvoyance': {
    name: 'Potion of Clairvoyance',
    rarity: ['rare'],
    casts: (edition) => ({ spell: { spell: 'clairvoyance', ...(edition === '5.1' ? {} : { as: UNHELD }) } }),
  },
  'potion-of-mind-reading': {
    name: 'Potion of Mind Reading',
    rarity: ['rare'],
    casts: (edition) => ({
      spell: { spell: 'detect-thoughts', ...(edition === '5.1' ? {} : { as: { ...UNHELD, lasts: 10 * MINUTE } }) },
      dc: 13,
    }),
  },
  'philter-of-love': {
    name: 'Philter of Love',
    rarity: ['uncommon'],
    gives: () => ({ smitten: true }),
    lasts: 10 * MINUTE,
  },
  'elixir-of-health': {
    name: 'Elixir of Health',
    rarity: ['rare'],
    older: [],
    heals: '0',
    cures: { conditions: ['blinded', 'deafened', 'paralyzed', 'poisoned'], lifts: ['disease'] },
  },
  'oil-of-etherealness': {
    name: 'Oil of Etherealness',
    rarity: ['rare'],
    gives: () => ({ ethereal: { shunted: true } }),
    lasts: HOUR,
    minutes: '10',
  },
  'oil-of-slipperiness': {
    name: 'Oil of Slipperiness',
    rarity: ['uncommon'],
    gives: (_, edition) => ({ unbound: 'all', ...(edition === '5.1' ? {} : { swims: true }) }),
    lasts: 8 * HOUR,
    minutes: '10',
    poured: { spell: 'grease', as: { lasts: 8 * HOUR } },
  },
  'potion-of-longevity': {
    name: 'Potion of Longevity',
    rarity: ['veryRare'],
    older: [],
    heals: '0',
    cures: { lifts: ['age'] },
  },
};

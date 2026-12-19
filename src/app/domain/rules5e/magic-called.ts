import {
  ARMOURED,
  type GearBook,
  type GearPlace,
  isOwn,
  type ItemBook,
  type Rarity,
  withAction,
} from '@axe/domain/rules5e/gear-kit';
import type { Creature, RulesEdition, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';

const HOUR = 600;

/** How many something calls, in the newer edition and in the older, which rolls for it: so many on the average. */
type Count = readonly [newer: number, older: number];

/** What something calls up, and how. */
interface Calling {
  readonly name: string;
  readonly rarity: readonly Rarity[];
  /** The creature of the books it calls, by its id. */
  readonly calls: string;
  readonly count?: Count;
  /** The hours what it calls stays, or nothing for as long as it stands. */
  readonly hours?: number;
  /** Whether whoever called has to keep their mind on it. */
  readonly held?: boolean;
  /** Whether the older edition calls with it as the spell that conjures an elemental does. */
  readonly olderAsSpell?: boolean;
  /** How far from whoever uses it what it calls may come to stand, in feet. */
  readonly range: number;
}

/** The same of a thing that is kept and used once a day. */
interface CallingGear extends Calling {
  readonly where: GearPlace;
  readonly attuned?: boolean;
  readonly suits?: (creature: Creature, edition: RulesEdition) => boolean;
}

/** The callings that are practised with every simple weapon, with medium armour, and with every martial weapon. */
const SIMPLE_ARMED = ['barbarian', 'bard', 'cleric', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'warlock'];
const MARTIAL_ARMED = ['barbarian', 'fighter', 'paladin', 'ranger'];

function isOneOf(callings: readonly string[]): (creature: Creature) => boolean {
  return (creature) => isOwn(creature) || callings.includes(creature.id);
}

const elemental = (of: string): Pick<Calling, 'calls' | 'hours' | 'olderAsSpell' | 'range'> => ({
  calls: `${of}-elemental`,
  hours: 1,
  olderAsSpell: true,
  range: 5,
});

/** The gems that are broken to call an elemental up, and are gone with that. */
const GEMS: Readonly<Record<string, Calling>> = {
  'elemental-gem-of-air': { name: 'Elemental Gem (Blue Sapphire)', rarity: ['uncommon'], ...elemental('air') },
  'elemental-gem-of-earth': { name: 'Elemental Gem (Yellow Diamond)', rarity: ['uncommon'], ...elemental('earth') },
  'elemental-gem-of-fire': { name: 'Elemental Gem (Red Corundum)', rarity: ['uncommon'], ...elemental('fire') },
  'elemental-gem-of-water': { name: 'Elemental Gem (Emerald)', rarity: ['uncommon'], ...elemental('water') },
};

const figurine = (name: string, rarity: Rarity, calls: string, hours: number, count?: Count): CallingGear => ({
  name: `Figurine of Wondrous Power (${name})`,
  rarity: [rarity],
  where: 'bag',
  calls,
  hours,
  range: 60,
  ...(count ? { count } : {}),
});

const horn = (name: string, rarity: Rarity, count: Count, suits?: CallingGear['suits']): CallingGear => ({
  name: `Horn of Valhalla (${name})`,
  rarity: [rarity],
  where: 'bag',
  calls: 'berserker',
  count,
  hours: 1,
  range: 60,
  ...(suits ? { suits } : {}),
});

/** The things that are kept and call a creature up once a day. */
const KEPT: Readonly<Record<string, CallingGear>> = {
  'bowl-of-commanding-water-elementals': {
    name: 'Bowl of Commanding Water Elementals',
    rarity: ['rare'],
    where: 'bag',
    ...elemental('water'),
  },
  'brazier-of-commanding-fire-elementals': {
    name: 'Brazier of Commanding Fire Elementals',
    rarity: ['rare'],
    where: 'bag',
    ...elemental('fire'),
  },
  'censer-of-controlling-air-elementals': {
    name: 'Censer of Controlling Air Elementals',
    rarity: ['rare'],
    where: 'bag',
    ...elemental('air'),
  },
  'stone-of-controlling-earth-elementals': {
    name: 'Stone of Controlling Earth Elementals',
    rarity: ['rare'],
    where: 'bag',
    ...elemental('earth'),
  },
  'staff-of-the-python': {
    name: 'Staff of the Python',
    rarity: ['uncommon'],
    where: 'hand',
    attuned: true,
    calls: 'giant-constrictor-snake',
    range: 10,
    suits: (creature, edition) => edition !== '5.1' || isOneOf(['cleric', 'druid', 'warlock'])(creature),
  },
  'ring-of-djinni-summoning': {
    name: 'Ring of Djinni Summoning',
    rarity: ['legendary'],
    where: 'ring',
    attuned: true,
    calls: 'djinni',
    hours: 1,
    held: true,
    range: 120,
  },
  'figurine-of-the-bronze-griffon': figurine('Bronze Griffon', 'rare', 'griffon', 6),
  'figurine-of-the-golden-lions': figurine('Golden Lions', 'rare', 'lion', 1, [2, 2]),
  'figurine-of-the-marble-elephant': figurine('Marble Elephant', 'rare', 'elephant', 24),
  'figurine-of-the-obsidian-steed': figurine('Obsidian Steed', 'veryRare', 'nightmare', 24),
  'figurine-of-the-onyx-dog': figurine('Onyx Dog', 'rare', 'mastiff', 6),
  'figurine-of-the-serpentine-owl': figurine('Serpentine Owl', 'rare', 'giant-owl', 8),
  'silver-horn-of-valhalla': horn('Silver', 'rare', [2, 7]),
  'brass-horn-of-valhalla': horn('Brass', 'rare', [3, 10], isOneOf(SIMPLE_ARMED)),
  'bronze-horn-of-valhalla': horn(
    'Bronze',
    'veryRare',
    [4, 14],
    (creature) => isOwn(creature) || creature.tags?.includes(ARMOURED) === true
  ),
  'iron-horn-of-valhalla': horn('Iron', 'legendary', [5, 17], isOneOf(MARTIAL_ARMED)),
};

const CALLINGS: Readonly<Record<string, Calling>> = { ...GEMS, ...KEPT };

/** Everything there is that calls a creature up, by what it goes by. */
export const CALLING_THINGS: readonly string[] = Object.keys(CALLINGS);

/**
 * What a thing that calls a creature up does, as a spell only it casts and that goes by the name of the
 * thing: so it is cast, shown and ended as any spell that calls one up is.
 */
export function spellOfItem(id: string, edition: RulesEdition): Spell | undefined {
  if (!Object.hasOwn(CALLINGS, id)) return undefined;
  const { name, calls, count = [1, 1], hours, held, olderAsSpell, range } = CALLINGS[id];
  const asSpell = olderAsSpell === true && edition === '5.1';
  return {
    id,
    name,
    level: 0,
    school: 'conjuration',
    cast: 'action',
    range,
    lasts: hours === undefined ? 0 : hours * HOUR,
    ...(held || asSpell ? { concentration: true } : {}),
    kind: 'summon',
    summon: {
      ways: [{ count: count[edition === '5.1' ? 1 : 0], ids: [calls] }],
      ...(asSpell ? { turnsOn: true } : { after: true }),
    },
    text: '',
  };
}

/** The spells a fight looks up, with those among them that only a thing casts. */
export function withItemSpells(
  spellOf: (id: string) => Spell | undefined,
  edition: RulesEdition
): (id: string) => Spell | undefined {
  return (id) => spellOf(id) ?? spellOfItem(id, edition);
}

function castOf(name: string, perDay?: number): SpellsAction {
  return { kind: 'spells', name, text: '', ...(perDay ? { perDay } : {}), spells: [{ spell: name }] };
}

/** The things that are kept and call a creature up, as things to wear and to hold. */
export const CALLING_GEAR: Readonly<Record<string, GearBook>> = Object.fromEntries(
  Object.entries(KEPT).map(([base, { name, rarity, where, attuned, suits }]): [string, GearBook] => [
    base,
    {
      name,
      rarity,
      where,
      ...(attuned ? { attuned: ['5.2.1', '5.1'] } : {}),
      suits: (creature, _, edition) => suits?.(creature, edition) ?? true,
      does: (creature) => withAction(creature, castOf(base, 1)),
    },
  ])
);

/** The gems that call an elemental up, as things out of the pouch that are used in a fight and gone with it. */
export const CALLING_GEMS: Readonly<Record<string, ItemBook & { thrown: (id: string) => SpellsAction }>> =
  Object.fromEntries(
    Object.entries(GEMS).map(([base, { name, rarity }]) => [base, { name, rarity, thrown: (id) => castOf(id) }])
  );

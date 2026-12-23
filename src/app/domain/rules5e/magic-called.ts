import { isTrainedIn } from '@axe/domain/rules5e/clothing';
import { wearsAnyones } from '@axe/domain/rules5e/device-lore';
import {
  type GearBook,
  type GearPlace,
  isOwn,
  type ItemBook,
  type Rarity,
  withAction,
} from '@axe/domain/rules5e/gear-kit';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import type {
  CalledMade,
  Creature,
  RulesEdition,
  Spell,
  SpellKnown,
  SpellsAction,
  SummonAsked,
  SummonCommands,
} from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';

const HOUR = 600;

/** How many something calls, in the newer edition, and in the older, which rolls for it. */
type Count = readonly [newer: number, older: string];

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
  /** Whether what it calls takes its turns right after whoever called it, by the newer book. */
  readonly follows?: true;
  /** What whoever called it takes to send it away before its time, where the book has it. */
  readonly sent?: (edition: RulesEdition) => SummonAsked['dismissed'];
  /** What it calls is otherwise than the book has it, how often in a hundred it heeds nobody, and how it is commanded. */
  readonly made?: (edition: RulesEdition) => CalledMade;
  readonly unruly?: number;
  readonly commands?: SummonCommands;
  /** What becomes of it as what it called dies: nothing where it says none (see `LastCharge.breaks`). */
  readonly breaks?: 'gone' | 'plain';
  /** How many there are of it, any of which may be used at once, each calling one. */
  readonly several?: number;
}

/** The same of a thing that is kept and may be used again. */
interface CallingGear extends Calling {
  readonly where: GearPlace;
  /** How often it may be, and when again. */
  readonly holds?: GearBook['holds'];
  readonly attuned?: boolean;
  readonly suits?: (creature: Creature, edition: RulesEdition) => boolean;
  /** Who has to use it for what it calls not to come against them. */
  readonly meets?: (creature: Creature) => boolean;
}

/** The callings that are practised with every simple weapon, with medium armour, and with every martial weapon. */
const SIMPLE_ARMED = ['barbarian', 'bard', 'cleric', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'warlock'];
const MARTIAL_ARMED = ['barbarian', 'fighter', 'paladin', 'ranger'];

function isOneOf(callings: readonly string[]): (creature: Creature) => boolean {
  return (creature) => isOwn(creature) || callings.includes(creature.id);
}

const elemental = (of: string): Pick<Calling, 'calls' | 'hours' | 'olderAsSpell' | 'range' | 'follows' | 'sent'> => ({
  calls: `${of}-elemental`,
  hours: 1,
  olderAsSpell: true,
  range: 5,
  follows: true,
  sent: (edition) => (edition === '5.1' ? undefined : { takes: 'bonus' }),
});

/** The gems that are broken to call an elemental up, and are gone with that. */
const GEMS: Readonly<Record<string, Calling>> = {
  'elemental-gem-of-air': { name: 'Elemental Gem (Blue Sapphire)', rarity: ['uncommon'], ...elemental('air') },
  'elemental-gem-of-earth': { name: 'Elemental Gem (Yellow Diamond)', rarity: ['uncommon'], ...elemental('earth') },
  'elemental-gem-of-fire': { name: 'Elemental Gem (Red Corundum)', rarity: ['uncommon'], ...elemental('fire') },
  'elemental-gem-of-water': { name: 'Elemental Gem (Emerald)', rarity: ['uncommon'], ...elemental('water') },
};

/** What is used once, and again from the next dawn on. */
const AT_DAWN: ItemStore = { most: 1, back: 'dawn' };

/** The hours of so many days, for what is not to be used again before they have gone by. */
const days = (many: number): string => `${many * 24}`;

/** A figurine, by the hours what it becomes stays and the days it is a figurine again before it can become it anew. */
const figurine = (
  name: string,
  rarity: Rarity,
  calls: string,
  [hours, wait]: readonly [hours: number, days: number],
  { several = 1, ...more }: Partial<Pick<Calling, 'several' | 'made' | 'unruly' | 'commands'>> = {}
): CallingGear => ({
  name: `Figurine of Wondrous Power (${name})`,
  rarity: [rarity],
  where: 'bag',
  calls,
  hours,
  range: 60,
  holds: { most: several, back: 'hours', hours: days(wait), from: 'end' },
  follows: true,
  sent: () => ({ takes: 'action', beside: true }),
  ...(several > 1 ? { several } : {}),
  ...more,
});

const horn = (name: string, rarity: Rarity, count: Count, meets?: CallingGear['meets']): CallingGear => ({
  name: `Horn of Valhalla (${name})`,
  rarity: [rarity],
  where: 'bag',
  calls: 'berserker',
  count,
  hours: 1,
  range: 60,
  holds: { most: 1, back: 'hours', hours: days(7) },
  made: (edition) => (edition === '5.1' ? {} : { unmoved: ['charmed', 'frightened'] }),
  ...(meets ? { meets } : {}),
});

/** The things that are kept and call a creature up time and again. */
const KEPT: Readonly<Record<string, CallingGear>> = {
  'bowl-of-commanding-water-elementals': {
    name: 'Bowl of Commanding Water Elementals',
    rarity: ['rare'],
    where: 'bag',
    holds: AT_DAWN,
    ...elemental('water'),
  },
  'brazier-of-commanding-fire-elementals': {
    name: 'Brazier of Commanding Fire Elementals',
    rarity: ['rare'],
    where: 'bag',
    holds: AT_DAWN,
    ...elemental('fire'),
  },
  'censer-of-controlling-air-elementals': {
    name: 'Censer of Controlling Air Elementals',
    rarity: ['rare'],
    where: 'bag',
    holds: AT_DAWN,
    ...elemental('air'),
  },
  'stone-of-controlling-earth-elementals': {
    name: 'Stone of Controlling Earth Elementals',
    rarity: ['rare'],
    where: 'bag',
    holds: AT_DAWN,
    ...elemental('earth'),
  },
  'staff-of-the-python': {
    name: 'Staff of the Python',
    rarity: ['uncommon'],
    where: 'hand',
    attuned: true,
    calls: 'giant-constrictor-snake',
    range: 10,
    follows: true,
    sent: () => ({ takes: 'bonus' }),
    holds: (edition) => (edition === '5.1' ? undefined : { most: 1, back: 'hours', hours: '1', from: 'end' }),
    breaks: 'gone',
    suits: (creature, edition) =>
      edition !== '5.1' || wearsAnyones(creature, edition) || isOneOf(['cleric', 'druid', 'warlock'])(creature),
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
    holds: { most: 1, back: 'hours', hours: '24', from: 'end' },
    breaks: 'plain',
  },
  'figurine-of-the-bronze-griffon': figurine('Bronze Griffon', 'rare', 'griffon', [6, 5]),
  'figurine-of-the-golden-lions': figurine('Golden Lions', 'rare', 'lion', [1, 7], { several: 2 }),
  'figurine-of-the-marble-elephant': figurine('Marble Elephant', 'rare', 'elephant', [24, 7]),
  'figurine-of-the-obsidian-steed': figurine('Obsidian Steed', 'veryRare', 'nightmare', [24, 5], {
    unruly: 10,
    commands: { within: 0, unbidden: 'defends' },
  }),
  'figurine-of-the-onyx-dog': figurine('Onyx Dog', 'rare', 'mastiff', [6, 7], {
    made: (edition) => ({
      wits: 8,
      tongues: ['Common'],
      ...(edition === '5.1' ? { senses: { darkvision: 60 }, seesInvisible: 60 } : { senses: { blindsight: 60 } }),
    }),
  }),
  'figurine-of-the-serpentine-owl': figurine('Serpentine Owl', 'rare', 'giant-owl', [8, 2]),
  'silver-horn-of-valhalla': horn('Silver', 'rare', [2, '2d4+2']),
  'brass-horn-of-valhalla': horn('Brass', 'rare', [3, '3d4+3'], isOneOf(SIMPLE_ARMED)),
  'bronze-horn-of-valhalla': horn(
    'Bronze',
    'veryRare',
    [4, '4d4+4'],
    (creature) => isOwn(creature) || isTrainedIn(creature, 'half-plate')
  ),
  'iron-horn-of-valhalla': horn('Iron', 'legendary', [5, '5d4+5'], isOneOf(MARTIAL_ARMED)),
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
  const { name, calls, count, hours, held, olderAsSpell, range, several, follows, sent, made, unruly, commands } =
    CALLINGS[id];
  const isOlder = edition === '5.1';
  const asSpell = olderAsSpell === true && isOlder;
  const dismissed = sent?.(edition);
  const as = made?.(edition);
  const dice = isOlder && count ? { dice: count[1], count: averageOf(count[1]) } : { count: count?.[0] ?? 1 };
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
      ways: [{ ...dice, ids: [calls] }],
      ...(asSpell ? { turnsOn: true } : {}),
      ...(follows && !isOlder ? { after: true } : {}),
      ...(dismissed ? { dismissed } : {}),
      ...(as && Object.keys(as).length > 0 ? { made: as } : {}),
      ...(unruly === undefined ? {} : { unruly }),
      ...(commands ? { commands } : {}),
      ...(several ? { more: { count: 1 } } : {}),
    },
    notSpell: true,
    text: '',
  };
}

/** The things that take no word of command: what is blown, or broken, or thrown. */
const WORDLESS = /horn-of-valhalla$|^elemental-gem-/;

/**
 * What a thing calls by, as many at a time as whoever calls chooses where there are several, `against` them where they
 * are not who it is made for.
 */
function castOf(name: string, several?: number, against?: SummonAsked): SpellsAction {
  const spell: SpellKnown = {
    spell: name,
    ...(several ? { upTo: several } : {}),
    ...(against ? { as: { summon: { ...against, hostile: true } } } : {}),
  };
  return { kind: 'spells', name, text: '', spells: [spell], ...(WORDLESS.test(name) ? {} : { spoken: true }) };
}

/** The things that are kept and call a creature up, as things to wear and to hold. */
export const CALLING_GEAR: Readonly<Record<string, GearBook>> = Object.fromEntries(
  Object.entries(KEPT).map(
    ([base, { name, rarity, where, attuned, suits, meets, holds, several }]): [string, GearBook] => [
      base,
      {
        name,
        rarity,
        where,
        ...(where === 'hand' ? { strikes: { '5.2.1': 'plain' as const } } : {}),
        ...(attuned ? { attuned: ['5.2.1', '5.1'] } : {}),
        ...(attuned && suits ? { attunes: (creature, _, edition) => suits(creature, edition) } : {}),
        ...(holds ? { holds } : {}),
        suits: (creature, _, edition) => suits?.(creature, edition) ?? true,
        does: (creature, _, __, edition) => {
          const isTheirs = !meets || meets(creature);
          return withAction(creature, castOf(base, several, isTheirs ? undefined : spellOfItem(base, edition)?.summon));
        },
      },
    ]
  )
);

/** What becomes of a thing as the creature it called dies, or nothing where nothing does. */
export function brokenByDeath(id: string): 'gone' | 'plain' | undefined {
  return Object.hasOwn(CALLINGS, id) ? CALLINGS[id].breaks : undefined;
}

/** The gems that call an elemental up, as things out of the pouch that are used in a fight and gone with it. */
export const CALLING_GEMS: Readonly<Record<string, ItemBook & { thrown: (id: string) => SpellsAction }>> =
  Object.fromEntries(
    Object.entries(GEMS).map(([base, { name, rarity }]) => [base, { name, rarity, thrown: (id) => castOf(id) }])
  );

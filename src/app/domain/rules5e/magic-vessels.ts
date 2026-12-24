import { EFREETI_BOTTLE, IRON_FLASK, LOCKED_AWAY, NATURE, NATURE_DIE, OPENINGS } from '@axe/domain/rules5e/captives';
import { type GearBook, isCaster, isOwn, type Rarity, withAction, withBoon } from '@axe/domain/rules5e/gear-kit';
import { type ItemStore, partOf } from '@axe/domain/rules5e/item-stores';
import {
  type Creature,
  type CreatureAction,
  ROUNDS_WITHOUT_END,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';

const BOTH = RULES_EDITIONS;
const HOUR = 600;

const WAND: ItemStore = { most: 7, back: 'dawn', dice: '1d6+1', charges: true, last: { breaks: 'gone' } };

const always = (): boolean => true;

/** What casts spells, or does what is told of as those are, by a thing. */
function casting(name: string, spells: readonly SpellKnown[], more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name, text: '', spells: [...spells], ...more };
}

/** How hard what a thing casts is to resist, and what it adds to hit by that. */
const fixed = (dc: number): Pick<SpellsAction, 'dc' | 'bonus'> => ({ dc, bonus: dc - 8 });

/** Something kept that lets whoever has it do some things, with an action each but for those done with a bonus action. */
interface Vessel {
  readonly name: string;
  readonly rarity: readonly Rarity[];
  readonly older?: readonly Rarity[];
  readonly where?: GearBook['where'];
  readonly attuned?: readonly RulesEdition[];
  readonly suits?: GearBook['suits'];
  readonly attunes?: GearBook['attunes'];
  readonly holds?: GearBook['holds'];
  readonly acts?: (edition: RulesEdition, id: string) => readonly CreatureAction[];
  readonly bonus?: (edition: RulesEdition, id: string) => readonly CreatureAction[];
  readonly also?: (creature: Creature, edition: RulesEdition, id: string) => Creature;
}

function vessel(book: Vessel): GearBook {
  const { name, rarity, older, where = 'bag', attuned = [], suits = always, attunes, holds, acts, bonus, also } = book;
  return {
    name,
    rarity,
    ...(older ? { older } : {}),
    where,
    ...(attuned.length > 0 ? { attuned } : {}),
    ...(attunes ? { attunes } : {}),
    ...(holds ? { holds } : {}),
    suits,
    does: (creature, _, __, edition, ___, id) => {
      const able = (acts?.(edition, id) ?? []).reduce((all, one) => withAction(all, one), creature);
      const quick = (bonus?.(edition, id) ?? []).reduce((all, one) => withAction(all, one, 'bonus'), able);
      return also ? also(quick, edition, id) : quick;
    },
  };
}

/** The jet of water a decanter gushes with at somebody: a save, or a blow of water and a fall. */
const geyser = (name: string): SaveAction => ({
  kind: 'save',
  name,
  text: '',
  save: 'str',
  dc: 13,
  range: 30,
  targets: 1,
  sighted: true,
  byMagic: true,
  fail: { damage: [{ dice: '1d4', type: 'bludgeoning' }], conditions: [{ is: 'prone' }] },
});

/** The blast of a horn, which may be the end of it and hurt whoever blew it. */
const blast = (name: string, edition: RulesEdition): SaveAction => ({
  kind: 'save',
  name,
  text: '',
  save: 'con',
  dc: 15,
  area: { shape: 'cone', size: 30 },
  half: true,
  byMagic: true,
  heard: 600,
  risks: { chance: 20, harm: { dice: '10d6', type: edition === '5.1' ? 'fire' : 'force' } },
  fail: {
    damage: [{ dice: edition === '5.1' ? '5d6' : '5d8', type: 'thunder' }],
    conditions: [{ is: 'deafened', until: 'minute' }],
  },
});

/** The light of a gem that blinds: one creature by a beam of it, or all in a cone by a flare. */
const glare = (id: string, part: 'beam' | 'flare'): SaveAction => ({
  kind: 'save',
  name: partOf(id, part),
  text: '',
  pool: id,
  holding: id,
  save: 'con',
  dc: 15,
  byMagic: true,
  ...(part === 'beam' ? { range: 60, targets: 1, sighted: true } : { area: { shape: 'cone', size: 30 }, takes: 5 }),
  fail: { conditions: [{ is: 'blinded', until: 'minute', saveEnds: true }] },
});

const lights = (
  name: string,
  gives: SmallAction['gives'],
  lasts: number,
  more: Partial<SmallAction> = {}
): SmallAction => ({
  kind: 'gives',
  name,
  text: '',
  on: 'self',
  gives,
  lasts,
  ...more,
});

/** The four sizes of a flying carpet: how much each bears, and how fast it is with no more than that. */
const CARPETS = {
  'three-by-five': ['3 ft. × 5 ft.', 200, 80],
  'four-by-six': ['4 ft. × 6 ft.', 400, 60],
  'five-by-seven': ['5 ft. × 7 ft.', 600, 40],
  'six-by-nine': ['6 ft. × 9 ft.', 800, 30],
} as const;

/** Whether somebody is a cleric or a paladin of an alignment, for what the older book asks that of. */
const isHoly = ({ id }: Creature): boolean => ['cleric', 'paladin'].includes(id);
const isOf = (creature: Creature, side: 'good' | 'evil'): boolean =>
  isOwn(creature) || new RegExp(`\\b${side}\\b|\\bany\\b`, 'i').test(creature.alignment ?? 'any');

/** A talisman that opens the ground under whoever is against what it stands for, each charge once. */
const talisman = (side: 'good' | 'evil', charges: number, name: string): GearBook => {
  const against = side === 'good' ? 'evil' : 'good';
  return vessel({
    name,
    rarity: ['legendary'],
    where: 'neck',
    attuned: BOTH,
    attunes: (creature, _, edition) =>
      edition === '5.1' ? isOf(creature, side) : side === 'evil' || isOwn(creature) || isHoly(creature),
    suits: (creature, _, edition) =>
      edition === '5.1' ? isOf(creature, side) : side === 'evil' || isOwn(creature) || isHoly(creature),
    holds: { most: charges, back: 'never', charges: true, last: { breaks: 'gone', always: true } },
    acts: (edition, id): readonly SaveAction[] => [
      {
        kind: 'save',
        name: id,
        text: '',
        save: 'dex',
        dc: 20,
        range: 120,
        targets: 1,
        sighted: true,
        grounded: true,
        byMagic: true,
        ...(edition === '5.1'
          ? { alignedTo: against }
          : {
              harderOn: side === 'good' ? ['fiend', 'undead'] : ['celestial'],
              made: { damage: [{ dice: '4d6', type: 'psychic' }] },
            }),
        fail: { dies: true, dusts: true },
      },
    ],
    also: (creature, edition, id) =>
      edition !== '5.1' || isOwn(creature) || isHoly(creature) ? withBoon(creature, id, { spellsHit: 2 }) : creature,
  });
};

/** The things kept that are opened, blown, struck, played or held up for what they do. */
export const VESSELS: Readonly<Record<string, GearBook>> = {
  'eversmoking-bottle': vessel({
    name: 'Eversmoking Bottle',
    rarity: ['uncommon'],
    acts: (_, id) => [casting(partOf(id, 'smoke'), [{ spell: partOf(id, 'smoke') }])],
  }),
  'decanter-of-endless-water': vessel({
    name: 'Decanter of Endless Water',
    rarity: ['uncommon'],
    acts: (edition, id) => [
      casting(partOf(id, 'stream'), [{ spell: partOf(id, 'stream') }]),
      casting(partOf(id, 'fountain'), [{ spell: partOf(id, 'fountain') }]),
      edition === '5.1' ? lights(partOf(id, 'geyser'), {}, 1) : { ...geyser(partOf(id, 'geyser')), magic: true },
    ],
    bonus: (edition, id) =>
      edition === '5.1' ? [{ ...geyser(partOf(id, 'aimed')), whileOn: partOf(id, 'geyser') }] : [],
  }),
  'horn-of-blasting': vessel({
    name: 'Horn of Blasting',
    rarity: ['rare'],
    acts: (edition, id) => [blast(id, edition)],
  }),
  'gem-of-brightness': vessel({
    name: 'Gem of Brightness',
    rarity: ['uncommon'],
    where: 'hand',
    holds: { most: 50, back: 'never', charges: true, last: { breaks: 'gone', always: true } },
    acts: (_, id) => [
      lights(partOf(id, 'light'), { sheds: { bright: 30, dim: 30 }, whileHeld: id }, ROUNDS_WITHOUT_END, {
        holding: id,
        quits: { takes: 'bonus' },
      }),
      glare(id, 'beam'),
      glare(id, 'flare'),
    ],
  }),
  'lantern-of-revealing': vessel({
    name: 'Lantern of Revealing',
    rarity: ['uncommon'],
    where: 'hand',
    acts: (_, id) => [
      lights(id, { sheds: { bright: 30, dim: 30, reveals: true }, whileHeld: id }, 6 * HOUR, {
        holding: id,
        gear: 'oil',
        quits: { takes: 'nothing' },
      }),
      lights(partOf(id, 'hood'), { hooded: true }, ROUNDS_WITHOUT_END, { whileOn: id, quits: { takes: 'nothing' } }),
    ],
  }),
  'wind-fan': vessel({
    name: 'Wind Fan',
    rarity: ['uncommon'],
    where: 'hand',
    holds: { most: 6, back: 'dawn' },
    acts: (_, id) => [casting(id, [{ spell: 'gust-of-wind' }], { ...fixed(13), risks: { chance: 20, each: true } })],
  }),
  'chime-of-opening': vessel({
    name: 'Chime of Opening',
    rarity: ['rare'],
    holds: { most: 10, back: 'never', last: { breaks: 'gone', always: true } },
    acts: (edition, id) => [
      casting(id, [{ spell: 'knock', as: edition === '5.1' ? { range: 120, heard: undefined } : {} }]),
    ],
  }),
  'candle-of-invocation': vessel({
    name: 'Candle of Invocation',
    rarity: ['veryRare'],
    attuned: BOTH,
    holds: {
      '': { most: 240, back: 'never', minutes: true, last: { breaks: 'gone', always: true } },
      gate: { most: 1, back: 'never', last: { breaks: 'gone', always: true } },
    },
    acts: (edition, id) => [
      lights(
        id,
        {
          sheds: { bright: 0, dim: 30 },
          attacksWell: true,
          savesWell: true,
          checksWell: ['str', 'dex', 'con', 'int', 'wis', 'cha'],
          freeSlots: { level: 1, of: ['cleric', 'druid'] },
          ...(edition === '5.1' ? { lends: { feet: 30 } } : {}),
        },
        4 * HOUR,
        { byMinutes: true, quits: { takes: 'action' } }
      ),
      casting(partOf(id, 'gate'), [{ spell: 'gate' }], { whileWhole: id }),
    ],
  }),
  ...Object.fromEntries(
    Object.entries(CARPETS).map(([size, [told, bears, fly]]): [string, GearBook] => [
      `carpet-of-flying-${size}`,
      vessel({
        name: `Carpet of Flying (${told})`,
        rarity: ['veryRare'],
        acts: (_, id) => [
          {
            ...lights(id, { fly, flyLaden: { over: bears, fly: fly / 2 }, hovers: true, tillLanded: true }, 4 * HOUR),
            on: undefined,
            range: 5,
            spoken: true,
            quits: { takes: 'nothing', landed: true },
          },
        ],
      }),
    ])
  ),
  'pipes-of-the-sewers': vessel({
    name: 'Pipes of the Sewers',
    rarity: ['uncommon'],
    attuned: BOTH,
    holds: { most: 3, back: 'dawn', dice: '1d3', charges: true },
    acts: (edition, id): readonly CreatureAction[] => [
      {
        kind: 'save',
        name: partOf(id, 'play'),
        text: '',
        save: 'wis',
        dc: 15,
        area: { shape: 'emanation', size: 30 },
        onlyIds: ['swarm-of-rats'],
        byMagic: true,
        inures: { after: 'saved' },
        ...(edition === '5.1' ? { contested: true, ability: 'cha' } : {}),
        fail: { conditions: [{ is: 'charmed', despite: true, until: 'sourceEnd', sways: true, commanded: 'anyTime' }] },
      },
    ],
    bonus: (_, id) => [casting(id, [{ spell: partOf(id, 'rats'), upTo: 3 }], { afterDoing: partOf(id, 'play') })],
    also: (creature, _, id) => withBoon(creature, id, { befriends: ['rat', 'giant-rat'] }),
  }),
  'wand-of-wonder': vessel({
    name: 'Wand of Wonder',
    rarity: ['rare'],
    where: 'hand',
    attuned: BOTH,
    attunes: (creature, _, edition) => edition !== '5.1' || isOwn(creature) || isCaster(creature),
    holds: WAND,
    acts: (_, id) => [casting(id, [{ spell: id }], fixed(15))],
  }),
  [IRON_FLASK]: vessel({
    name: 'Iron Flask',
    rarity: ['legendary'],
    holds: { most: 1, back: 'never', captive: true },
    acts: (_, id): readonly SaveAction[] => [
      {
        kind: 'save',
        name: partOf(id, 'traps'),
        text: '',
        whileLeft: id,
        save: 'wis',
        dc: 17,
        range: 60,
        targets: 1,
        sighted: true,
        only: ['celestial', 'elemental', 'fey', 'fiend'],
        byMagic: true,
        fail: { captures: id },
      },
    ],
    also: (creature, _, id) => ({
      ...creature,
      traits: [...(creature.traits ?? []), { name: id, text: '', keepsSpells: { levels: 0, most: 0 } }],
    }),
  }),
  [EFREETI_BOTTLE]: vessel({
    name: 'Efreeti Bottle',
    rarity: ['veryRare'],
    holds: (edition) => ({
      '': { most: 1, back: 'hours', hours: '24', from: 'end' },
      openings: { most: 4, back: 'never' },
      nature: { most: NATURE_DIE[edition], back: 'never', found: `1d${NATURE_DIE[edition]}` },
    }),
    acts: (_, id) => [casting(id, [{ spell: id }])],
    also: (creature) => ({
      ...creature,
      traits: [...(creature.traits ?? []), { name: NATURE, text: '' }, { name: OPENINGS, text: '' }],
    }),
  }),
  'mirror-of-life-trapping': vessel({
    name: 'Mirror of Life Trapping',
    rarity: ['veryRare'],
    acts: (_, id) => [
      casting(id, [{ spell: id }], fixed(15)),
      {
        kind: 'ends',
        name: partOf(id, 'frees'),
        text: '',
        letsGo: LOCKED_AWAY,
        letsGoOne: 'oldest',
        magic: true,
        spoken: true,
      },
    ],
  }),
  'talisman-of-pure-good': talisman('good', 7, 'Talisman of Pure Good'),
  'talisman-of-ultimate-evil': talisman('evil', 6, 'Talisman of Ultimate Evil'),
};

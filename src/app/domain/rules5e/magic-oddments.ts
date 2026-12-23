import { DECK_OF, goneFrom, kindOf, LEAVING } from '@axe/domain/rules5e/fateful-cards';
import { type GearBook, type Rarity, withAction, withBoon, withScore } from '@axe/domain/rules5e/gear-kit';
import { type ItemStore, partOf } from '@axe/domain/rules5e/item-stores';
import {
  type Ability,
  type Creature,
  type CreatureAction,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';

const BOTH = RULES_EDITIONS;
const ONCE: ItemStore = { most: 1, back: 'dawn' };

function casting(name: string, spells: readonly SpellKnown[], more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name, text: '', spells: [...spells], ...more };
}

/** What does what goes by its own name, or by a part of that, as though a spell were cast. */
const deed = (name: string, more: Partial<SpellsAction> = {}): SpellsAction => casting(name, [{ spell: name }], more);

const fixed = (dc: number): Pick<SpellsAction, 'dc' | 'bonus'> => ({ dc, bonus: dc - 8 });

interface Oddment {
  readonly name: string;
  readonly rarity: readonly Rarity[];
  readonly older?: readonly Rarity[];
  readonly where?: GearBook['where'];
  readonly attuned?: readonly RulesEdition[];
  readonly suits?: GearBook['suits'];
  readonly holds?: GearBook['holds'];
  readonly acts?: (edition: RulesEdition, id: string, creature: Creature) => readonly CreatureAction[];
  readonly also?: (creature: Creature, edition: RulesEdition, id: string) => Creature;
}

function oddment(book: Oddment): GearBook {
  const { name, rarity, older, where = 'bag', attuned = [], suits, holds, acts, also } = book;
  return {
    name,
    rarity,
    ...(older ? { older } : {}),
    where,
    ...(attuned.length > 0 ? { attuned } : {}),
    ...(attuned.length > 0 && suits ? { attunes: suits } : {}),
    ...(holds ? { holds } : {}),
    suits: suits ?? ((): boolean => true),
    does: (creature, _, __, edition, ___, id) => {
      const able = (acts?.(edition, id, creature) ?? []).reduce((all, one) => withAction(all, one), creature);
      return also ? also(able, edition, id) : able;
    },
  };
}

/** A creature with things that are only counted by the names of theirs, for what those come to (see `stamped`). */
function counting(creature: Creature, ...names: readonly string[]): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), ...names.map((name) => ({ name, text: '' }))] };
}

/** The deck of an edition, whose cards have something befall whoever draws them. */
const deck = (edition: RulesEdition, name: string): GearBook =>
  oddment({
    name,
    rarity: edition === '5.1' ? [] : ['legendary'],
    older: edition === '5.1' ? ['legendary'] : [],
    holds: {
      cards: { most: 100, back: 'never', found: '1d100' },
      fool: { most: 1, back: 'never' },
      jester: { most: 1, back: 'never' },
    },
    acts: (_, id) => [deed(id)],
    also: (creature, _, id) => counting(creature, kindOf(id), ...LEAVING.map((card) => goneFrom(id, card))),
  });

/** The patches every robe of useful items has two of, and the one that stands for all the others on it. */
export const PATCHES = ['dagger', 'lantern', 'mirror', 'pole', 'rope', 'sack'] as const;
const OTHER_PATCH = 'patch';

/** What somebody has for good by a book read or a card drawn: two points of an ability more, up to so many. */
const gift = (name: string, most: number): GearBook => ({
  name,
  rarity: [],
  where: 'bag',
  of: 'ability',
  puts: 'last',
  suits: () => true,
  does: (creature, _, of) => withScore(creature, of as Ability, (score) => Math.max(score, Math.min(most, score + 2))),
});

/** The things nobody but whoever runs the adventure can say what comes of, and how hard each is to come by. */
const JUDGED: Readonly<Record<string, readonly [name: string, rarity: Rarity, where?: GearBook['where']]>> = {
  'apparatus-of-the-crab': ['Apparatus of the Crab', 'legendary'],
  'bag-of-devouring': ['Bag of Devouring', 'veryRare'],
  'folding-boat': ['Folding Boat', 'rare'],
  'manual-of-golems': ['Manual of Golems', 'veryRare'],
  'sovereign-glue': ['Sovereign Glue', 'legendary'],
  'universal-solvent': ['Universal Solvent', 'legendary'],
  'well-of-many-worlds': ['Well of Many Worlds', 'legendary'],
  'immovable-rod': ['Immovable Rod', 'uncommon', 'hand'],
  'marvelous-pigments': ['Marvelous Pigments', 'veryRare'],
};

/** What those are counted by that are used up a bit at a time, as dice. */
const JUDGED_HOLD: Readonly<Record<string, ItemStore>> = {
  'marvelous-pigments': { most: 4, back: 'never', found: '1d4', last: { breaks: 'gone', always: true } },
  'sovereign-glue': { most: 7, back: 'never', found: '1d6+1', last: { breaks: 'gone', always: true } },
};

/** What holds more than it seems to, by how many pounds of what its party carries weigh nothing in it. */
const STOWING: Readonly<Record<string, readonly [name: string, rarity: Rarity, pounds: number]>> = {
  'bag-of-holding': ['Bag of Holding', 'uncommon', 500],
  'handy-haversack': ['Handy Haversack', 'rare', 120],
  'portable-hole': ['Portable Hole', 'rare', Infinity],
  'efficient-quiver': ['Efficient Quiver', 'uncommon', 60],
};

/** A ball one looks far off by, and what else each kind of it does. */
const ball = (
  name: string,
  rarity: Rarity,
  more: (id: string) => readonly CreatureAction[] = () => [],
  holds?: GearBook['holds']
): GearBook =>
  oddment({
    name,
    rarity: [rarity],
    attuned: BOTH,
    ...(holds ? { holds } : {}),
    acts: (_, id) => [casting(id, [{ spell: 'scrying' }], fixed(17)), ...more(id)],
  });

const shackling = (id: string, edition: RulesEdition): SaveAction => ({
  kind: 'save',
  name: id,
  text: '',
  save: 'str',
  dc: 30,
  sure: true,
  range: 5,
  targets: 1,
  needs: ['incapacitated'],
  maxSize: 'large',
  notTwice: true,
  fail: {
    gives: {
      planebound: true,
      ...(edition === '5.1' ? { attacksBadly: true } : {}),
      until: 'escape',
      escapes: {
        by: 'str',
        skilled: true,
        dc: 30,
        onceADay: true,
        ways: [{ ability: 'str', skill: 'athletics', dc: 30, bursts: true }],
      },
    },
  },
});

/** The things with a table, a place or a tale of their own, and those that are for the table alone. */
export const ODDMENTS: Readonly<Record<string, GearBook>> = {
  [DECK_OF['5.1']]: deck('5.1', 'Deck of Many Things'),
  [DECK_OF['5.2.1']]: deck('5.2.1', 'Mysterious Deck'),
  'deck-of-illusions': oddment({
    name: 'Deck of Illusions',
    rarity: ['uncommon'],
    holds: { most: 34, back: 'never', found: '1d20+14', last: { breaks: 'gone', always: true } },
    acts: (_, id) => [deed(id, fixed(15))],
  }),
  'bag-of-beans': oddment({
    name: 'Bag of Beans',
    rarity: ['rare'],
    holds: { most: 12, back: 'never', found: '3d4', last: { breaks: 'gone', always: true } },
    acts: (edition, id): readonly CreatureAction[] => [
      {
        kind: 'save',
        name: partOf(id, 'dump'),
        text: '',
        pool: id,
        save: 'dex',
        dc: 15,
        half: true,
        area: { shape: 'sphere', size: 10, range: 5 },
        ...(edition === '5.1' ? { ignites: true, risks: { chance: 100 } } : {}),
        fail: { damage: [{ dice: '5d4', type: edition === '5.1' ? 'fire' : 'force' }] },
      },
      deed(partOf(id, 'plant'), { pool: id }),
    ],
  }),
  'hat-of-many-spells': oddment({
    name: 'Hat of Many Spells',
    rarity: ['veryRare'],
    older: [],
    where: 'hand',
    attuned: ['5.2.1'],
    suits: ({ id }) => id === 'wizard' || id === 'own',
    holds: { most: 1, back: 'shortRest' },
    acts: (_, id, { actions = [] }) => {
      const own = actions.find(
        (one): one is SpellsAction => one.kind === 'spells' && one.slots !== undefined && one.ability === 'int'
      );
      if (!own) return [];
      const { ability, dc, bonus, slots } = own;
      return [casting(id, [], { ability, dc, bonus, slots, holding: id, asked: true, pulls: true })];
    },
  }),
  'dimensional-shackles': oddment({
    name: 'Dimensional Shackles',
    rarity: ['rare'],
    holds: { most: 1, back: 'never' },
    acts: (edition, id): readonly CreatureAction[] => [
      shackling(id, edition),
      { kind: 'ends', name: partOf(id, 'takes-off'), text: '', letsGo: id, restores: id },
    ],
  }),
  'instant-fortress': oddment({
    name: 'Instant Fortress',
    rarity: ['rare'],
    attuned: ['5.2.1'],
    acts: (_, id) => [deed(id, fixed(15))],
  }),
  'dragon-orb': oddment({
    name: 'Dragon Orb',
    rarity: [],
    attuned: BOTH,
    holds: {
      '': { most: 7, back: 'dawn', dice: '1d4+3', charges: true },
      calls: { most: 1, back: 'hours', hours: '1' },
    },
    acts: (edition, id) => {
      const cures = edition === '5.1' ? { level: 5, cost: 3 } : { level: 9, cost: 4 };
      return [
        deed(partOf(id, 'peer')),
        casting(
          id,
          [
            { spell: 'cure-wounds', ...cures },
            { spell: 'daylight' },
            { spell: 'death-ward', cost: 2 },
            { spell: 'scrying', cost: 3 },
          ],
          { ...fixed(18), whileOn: partOf(id, 'peer') }
        ),
        casting(partOf(id, 'free'), [{ spell: 'detect-magic' }], { whileOn: partOf(id, 'peer') }),
        deed(partOf(id, 'calls'), { whileOn: partOf(id, 'peer') }),
      ];
    },
  }),
  'sphere-of-annihilation': oddment({
    name: 'Sphere of Annihilation',
    rarity: ['legendary'],
    acts: (_, id) => [deed(id), deed(partOf(id, 'moves'))],
  }),
  'talisman-of-the-sphere': oddment({
    name: 'Talisman of the Sphere',
    rarity: ['legendary'],
    where: 'neck',
    attuned: BOTH,
    also: (creature, _, id) => withBoon(creature, id, { mastersSphere: true }),
  }),
  'robe-of-useful-items': oddment({
    name: 'Robe of Useful Items',
    rarity: ['uncommon'],
    where: 'body',
    holds: Object.fromEntries([
      ...PATCHES.map((patch) => [patch, { most: 2, back: 'never' }] as const),
      [OTHER_PATCH, { most: 16, back: 'never', found: '4d4' }] as const,
    ]),
    acts: (_, id) => [...PATCHES, OTHER_PATCH].map((patch) => deed(partOf(id, patch))),
  }),
  'rod-of-security': oddment({
    name: 'Rod of Security',
    rarity: ['veryRare'],
    where: 'hand',
    holds: { most: 1, back: 'hours', hours: '240', from: 'end' },
    acts: (_, id) => [deed(id)],
  }),
  ...Object.fromEntries(
    Object.entries(JUDGED).map(([id, [name, rarity, where]]): [string, GearBook] => [
      id,
      oddment({
        name,
        rarity: [rarity],
        ...(where ? { where } : {}),
        ...(JUDGED_HOLD[id] ? { holds: JUDGED_HOLD[id] } : {}),
        acts: () => [deed(id)],
      }),
    ])
  ),
  ...Object.fromEntries(
    Object.entries(STOWING).map(([id, [name, rarity, stows]]): [string, GearBook] => [
      id,
      oddment({ name, rarity: [rarity], also: (creature) => withBoon(creature, id, { stows }) }),
    ])
  ),
  'amulet-of-the-planes': oddment({
    name: 'Amulet of the Planes',
    rarity: ['veryRare'],
    where: 'neck',
    attuned: BOTH,
    acts: (_, id) => [casting(id, [{ spell: 'plane-shift' }], { ...fixed(15), asksWits: 15 })],
  }),
  'crystal-ball': ball('Crystal Ball', 'veryRare'),
  'crystal-ball-of-mind-reading': ball('Crystal Ball of Mind Reading', 'legendary', (id) => [
    casting(partOf(id, 'reads'), [{ spell: 'detect-thoughts' }], fixed(17)),
  ]),
  'crystal-ball-of-telepathy': ball(
    'Crystal Ball of Telepathy',
    'legendary',
    (id) => [casting(partOf(id, 'suggests'), [{ spell: 'suggestion' }], fixed(17))],
    { suggests: ONCE }
  ),
  'crystal-ball-of-true-seeing': ball('Crystal Ball of True Seeing', 'legendary'),
  'cubic-gate': oddment({
    name: 'Cubic Gate',
    rarity: ['legendary'],
    holds: { most: 3, back: 'dawn', dice: '1d3', charges: true },
    acts: (_, id) => [casting(id, [{ spell: 'gate' }, { spell: 'plane-shift' }], fixed(17))],
  }),
  'eyes-of-minute-seeing': oddment({
    name: 'Eyes of Minute Seeing',
    rarity: ['uncommon'],
    where: 'eyes',
    also: (creature, _, id) => withBoon(creature, id, { checksWellAt: ['investigation'] }),
  }),
  'helm-of-comprehending-languages': oddment({
    name: 'Helm of Comprehending Languages',
    rarity: ['uncommon'],
    where: 'head',
    acts: (_, id) => [casting(id, [{ spell: 'comprehend-languages' }])],
  }),
  'sending-stones': oddment({
    name: 'Sending Stones',
    rarity: ['uncommon'],
    older: [],
    holds: ONCE,
    acts: (_, id) => [casting(id, [{ spell: 'sending' }])],
  }),
  'gift-of-the-star': gift('Gift of the Star', 24),
  'gift-of-a-book': gift('Gift of a Book', 30),
};

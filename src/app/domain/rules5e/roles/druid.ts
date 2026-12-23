import {
  byProficiency,
  CHA,
  CON,
  DEX,
  type Feature,
  has,
  ifPicked,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  STR,
  until,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { familiarBent, FIND_FAMILIAR } from '@axe/domain/rules5e/familiar-forms';
import { castOfFeature } from '@axe/domain/rules5e/feature-spells';
import { ARMOURED, IN_SCALE, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { groveNamed } from '@axe/domain/rules5e/groves';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type {
  CreatureAction,
  DamageKind,
  DamageRoll,
  RulesEdition,
  SaveAction,
  SmallAction,
  Spell,
  SpellKnown,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { CLANKING, METAL_CLAD } from '@axe/domain/rules5e/rules-data';
import { KNOWN_FORMS, knownFormsOf, wildShapeAsked, wildShapeOf } from '@axe/domain/rules5e/wild-shapes';

const WILD_SHAPE = 'Wild Shape';
const SHAPES: Readonly<Record<RulesEdition, (most: string, not: string) => string>> = {
  '5.2.1': (most, not) =>
    `As a bonus action it can take the form of a beast it knows, of challenge ${most} or less${not}, for half its level in hours, until it takes another, or is incapacitated or dies. It gains as many temporary hit points as its level, and keeps its hit points, its mind, its features and what it is practised at. It casts no spells meanwhile, and can leave the form as a bonus action. What it goes about with falls, goes into the form, or is worn where that can wear it, and it handles things only in a form with hands.`,
  '5.1': (most, not) =>
    `As an action it can take the shape of a beast of challenge ${most} or less${not}, for half its level in hours, or until it is unconscious or dies. It has the hit points of the beast, and as they are gone goes back to its own shape and takes what damage is left. It keeps its mind, its features and what it is practised at, casts no spells meanwhile, and can leave the shape as a bonus action. What it goes about with falls, goes into the shape, or is worn where that can wear it. It speaks, and does what takes hands, only as far as the beast can.`,
};
const SHAPES_AT: readonly (readonly [from: number, to: number, most: string, not: Record<RulesEdition, string>])[] = [
  [2, 3, '1/4', { '5.2.1': ' that cannot fly', '5.1': ' that can neither fly nor swim' }],
  [4, 7, '1/2', { '5.2.1': ' that cannot fly', '5.1': ' that cannot fly' }],
  [8, 20, '1', { '5.2.1': '', '5.1': '' }],
];

function shapingIn(edition: RulesEdition): Feature[] {
  return SHAPES_AT.map(([from, to, most, not]) =>
    until(has(WILD_SHAPE, SHAPES[edition](most, not[edition]), undefined, from), to)
  );
}

/**
 * The choices of a druid by the newer rules: its place in its order, what the elements lend it, and the land of its
 * circle.
 */
const ORDER = 'primal-order';
const FURY = 'elemental-fury';
const LAND = 'circle-of-the-land';

type Land = 'temperate' | 'arid' | 'polar' | 'tropical';

/** What each land gives a druid of a circle by the newer rules: its spells, from a level on, and what it resists. */
const LANDS: Readonly<
  Record<Land, { resists: DamageKind; spells: readonly (readonly [spell: string, from: number])[] }>
> = {
  temperate: {
    resists: 'lightning',
    spells: [
      ['misty-step', 3],
      ['shocking-grasp', 3],
      ['sleep', 3],
      ['lightning-bolt', 5],
      ['freedom-of-movement', 7],
      ['tree-stride', 9],
    ],
  },
  arid: {
    resists: 'fire',
    spells: [
      ['blur', 3],
      ['burning-hands', 3],
      ['fire-bolt', 3],
      ['fireball', 5],
      ['blight', 7],
      ['wall-of-stone', 9],
    ],
  },
  polar: {
    resists: 'cold',
    spells: [
      ['fog-cloud', 3],
      ['hold-person', 3],
      ['ray-of-frost', 3],
      ['sleet-storm', 5],
      ['ice-storm', 7],
      ['cone-of-cold', 9],
    ],
  },
  tropical: {
    resists: 'poison',
    spells: [
      ['acid-splash', 3],
      ['ray-of-sickness', 3],
      ['web', 3],
      ['stinking-cloud', 5],
      ['polymorph', 7],
      ['insect-plague', 9],
    ],
  },
};
const LAND_NAMES = Object.keys(LANDS) as Land[];

function landOf(picks: Readonly<Record<string, string>>): (typeof LANDS)[Land] {
  return LANDS[LAND_NAMES.find((one) => one === picks[LAND]) ?? 'temperate'];
}

/** What a blow of a druid deals more by the elements: of their kinds the one worst for whom it hits. */
function fury(dice: string): { hit: { damage: DamageRoll[] } } {
  return { hit: { damage: [{ dice, type: ['cold', 'fire', 'lightning', 'thunder'] }] } };
}

/** The choice of the land a druid became one in by the older rules, forest where nothing is said. */
const HOME_LAND = 'home-land';
/** The spells of each of those, always ready, two at a time from the third, fifth, seventh and ninth levels. */
const LANDS_OLDER: Readonly<Record<string, readonly string[]>> = {
  forest: [
    'barkskin',
    'spider-climb',
    'call-lightning',
    'plant-growth',
    'divination',
    'freedom-of-movement',
    'commune-with-nature',
    'tree-stride',
  ],
  arctic: [
    'hold-person',
    'spike-growth',
    'sleet-storm',
    'slow',
    'freedom-of-movement',
    'ice-storm',
    'commune-with-nature',
    'cone-of-cold',
  ],
  coast: [
    'mirror-image',
    'misty-step',
    'water-breathing',
    'water-walk',
    'control-water',
    'freedom-of-movement',
    'conjure-elemental',
    'scrying',
  ],
  desert: [
    'blur',
    'silence',
    'create-food-and-water',
    'protection-from-energy',
    'blight',
    'hallucinatory-terrain',
    'insect-plague',
    'wall-of-stone',
  ],
  grassland: [
    'invisibility',
    'pass-without-trace',
    'daylight',
    'haste',
    'divination',
    'freedom-of-movement',
    'dream',
    'insect-plague',
  ],
  mountain: [
    'spider-climb',
    'spike-growth',
    'lightning-bolt',
    'meld-into-stone',
    'stone-shape',
    'stoneskin',
    'passwall',
    'wall-of-stone',
  ],
  swamp: [
    'acid-arrow',
    'darkness',
    'water-walk',
    'stinking-cloud',
    'freedom-of-movement',
    'locate-creature',
    'insect-plague',
    'scrying',
  ],
};

/** The spells of the land a druid of the older rules chose, each with the level it has it from. */
function spellsOfHome(picks: Readonly<Record<string, string>>): [spell: string, from: number][] {
  return (LANDS_OLDER[picks[HOME_LAND]] ?? LANDS_OLDER['forest']).map((spell, at) => [spell, 3 + 2 * (at >> 1)]);
}

/** The level at which what the elements lend a druid grows by the newer rules. */
const FAR_REACHING = 15;

export const DRUID: RoleSheet = {
  name: 'Druid',
  die: 8,
  saves: [INT, WIS],
  main: [WIS, CON, DEX, INT],
  born: {
    '5.2.1': {
      people: 'forest-gnome',
      past: 'sage',
      spread: [WIS, CON, DEX, INT, CHA, STR],
    },
    '5.1': {
      people: 'rock-gnome',
      past: 'own',
      spread: [WIS, CON, DEX, INT, CHA, STR],
      firsts: { 'past-skills': ['animal-handling', 'nature'] },
    },
  },
  choices: [
    { id: ORDER, from: 1, edition: '5.2.1', of: ['warden', 'magician'] },
    { id: FURY, from: 7, edition: '5.2.1', of: ['potent-spellcasting', 'primal-strike'] },
    { id: LAND, from: 3, edition: '5.2.1', of: LAND_NAMES, again: 'longRest' },
    { id: HOME_LAND, from: 3, edition: '5.1', of: Object.keys(LANDS_OLDER) },
    ...KNOWN_FORMS,
    ...armsChoices('Druid'),
  ],
  features: {
    '5.2.1': [
      has('Druidic', 'It knows the secret language of druids, and always has Speak with Animals ready.'),
      ifPicked(
        ORDER,
        'warden',
        has('Primal Order: Warden', 'Trained with martial weapons and medium armor. Already counted in.')
      ),
      ifPicked(
        ORDER,
        'magician',
        has(
          'Primal Order: Magician',
          'Knows one druid cantrip more, and adds its wisdom modifier, at least 1, to its arcana and nature checks. Already counted in.'
        )
      ),
      ...shapingIn('5.2.1'),
      has(
        'Wild Companion',
        'As an action it can cast Find Familiar with a spell slot or a use of Wild Shape, without what the spell needs. The familiar is a fey, and goes as it finishes a long rest.',
        undefined,
        2
      ),
      has(
        "Land's Aid",
        'As an action it can spend a use of Wild Shape to fill a sphere of 10 feet with thorns and flowers, which harm those there it chooses and give hit points back to one creature it chooses.',
        undefined,
        3
      ),
      has(
        'Wild Resurgence',
        'Once on each of its turns, with no use of Wild Shape left, it can spend a spell slot for one. Once between two long rests it can spend a use of Wild Shape for a level 1 slot. Neither takes an action.',
        undefined,
        5
      ),
      has(
        'Natural Recovery',
        'Once between two long rests, as it finishes a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up, none of them of level 6 or higher. Once between two long rests it can cast one spell of its circle without a slot.',
        'slotsRecovered',
        6
      ),
      ifPicked(
        FURY,
        'potent-spellcasting',
        has(
          'Elemental Fury: Potent Spellcasting',
          'Adds its wisdom modifier to the damage of its druid cantrips.',
          'potentSpellcasting',
          7,
          { with: 'druid' }
        )
      ),
      ifPicked(
        FURY,
        'primal-strike',
        until(
          has(
            'Elemental Fury: Primal Strike',
            'Once on each of its turns, a creature it hits with a weapon, or with an attack of a beast it is in the shape of, takes 1d8 cold, fire, lightning or thunder damage more, whichever is worst for it.',
            'divineStrike',
            7,
            fury('1d8')
          ),
          14
        )
      ),
      ...LAND_NAMES.map((land) =>
        ifPicked(
          LAND,
          land,
          has(
            "Nature's Ward",
            `It cannot be poisoned, and has resistance to ${LANDS[land].resists} damage. Already counted in.`,
            undefined,
            10
          )
        )
      ),
      has(
        "Nature's Sanctuary",
        'As an action it can spend a use of Wild Shape to raise trees and vines in a cube of 15 feet on the ground within 120 feet, for a minute or until it is incapacitated or dies. It and its allies have half cover in it, and its allies what it resists by its land. It can move the cube 60 feet as a bonus action, to ground within 120 feet of it.',
        undefined,
        14
      ),
      ifPicked(
        FURY,
        'potent-spellcasting',
        has(
          'Improved Elemental Fury',
          'Its druid cantrips with a range of 10 feet or more reach 300 feet further. Already counted in.',
          undefined,
          FAR_REACHING
        )
      ),
      ifPicked(
        FURY,
        'primal-strike',
        has(
          'Improved Elemental Fury',
          'Once on each of its turns, a creature it hits with a weapon, or with an attack of a beast it is in the shape of, takes 2d8 cold, fire, lightning or thunder damage more, whichever is worst for it.',
          'divineStrike',
          FAR_REACHING,
          fury('2d8')
        )
      ),
      has(
        'Beast Spells',
        'It can cast its spells in the shape of a beast, but for those whose material components have a cost or are consumed.',
        'beastSpells',
        18
      ),
      has(
        'Archdruid',
        'When it rolls initiative with no use of Wild Shape left it gets one back. Once between two long rests it can turn uses of Wild Shape into one spell slot, of 2 levels for each. It ages a year for every ten that pass.',
        undefined,
        20,
        { onInitiative: { pool: WILD_SHAPE, upTo: 1 } }
      ),
    ],
    '5.1': [
      has('Druidic', 'It knows the secret language of druids.'),
      ...shapingIn('5.1').map((one) => (one.to === 20 ? until(one, 19) : one)),
      has('Bonus Cantrip', 'It knows one druid cantrip more. Already counted in.', undefined, 2),
      has(
        'Natural Recovery',
        'Once between two long rests, during a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up, none of them of level 6 or higher.',
        'slotsRecovered',
        2
      ),
      has(
        "Land's Stride",
        'Rough ground that is not magic costs it no more movement, plants that are not magic neither slow it nor harm it with thorns and the like, and it has advantage on saving throws against plants made to hinder by magic.',
        'landsStride',
        6,
        { boon: { savesWellAgainst: ['plants'] } }
      ),
      has(
        "Nature's Ward",
        'It cannot be charmed or frightened by elementals or fey, and is immune to poison and disease.',
        'noDisease',
        10,
        { boon: { unswayedBy: ['elemental', 'fey'] } }
      ),
      has(
        "Nature's Sanctuary",
        'A beast or plant that attacks it must make a wisdom saving throw against its spells first. One that fails chooses another target or misses, and one that succeeds is immune to this for 24 hours.',
        'shunned',
        14,
        { only: ['beast', 'plant'], scale: (level, mod) => ({ dc: 8 + byProficiency(level) + mod[WIS] }) }
      ),
      has('Timeless Body', 'It ages a year for every ten that pass.', undefined, 18),
      has(
        'Beast Spells',
        'It can cast its druid spells in the shape of a beast, words and gestures and all, but for those that take material components.',
        'beastSpells',
        18
      ),
      has(
        'Archdruid',
        'It can turn itself into a beast of challenge 1 or less as often as it likes, and needs no words or gestures for its spells, nor material components but those that have a cost or are consumed.',
        undefined,
        20
      ),
    ],
  },
  casting: {
    role: 'druid',
    ability: WIS,
    given: (level, edition, picks) =>
      (edition === '5.2.1' ? landOf(picks).spells : spellsOfHome(picks))
        .filter(([, from]) => level >= from)
        .map(([spell]) => ({ spell, level: 0, isExtra: true })),
    extraAt: (edition, picks) => {
      const at = edition === '5.1' ? 2 : 1;
      if (edition === '5.2.1' && picks[ORDER] !== 'magician') return undefined;
      return { [at]: { sort: 'cantrip-more', count: 1, lists: ['druid'], isCantrip: true } };
    },
    after: (ready, { level, spells, picks }) => {
      if (picks[FURY] !== 'potent-spellcasting' || level < FAR_REACHING) return [...ready];
      return ready.map((one) => {
        const range = one.of === 'druid' && one.level < 1 ? (spells.find(({ id }) => id === one.spell)?.range ?? 0) : 0;
        return range >= 10 ? { ...one, as: { ...one.as, range: range + 300 } } : one;
      });
    },
  },
  make: druid,
};

/**
 * What a druid by the newer rules trades spell slots and uses of its wild shape for, one for the other, by its level.
 */
function tradesOfDruid(level: number, uses: number): SmallAction[] {
  const back: SmallAction = {
    kind: 'trade',
    name: 'Wild Resurgence (Wild Shape)',
    text: 'With no use of Wild Shape left, it spends a spell slot for one, once on each of its turns. It takes no action.',
    free: true,
    trades: [{ pay: 'slot', gain: { pool: WILD_SHAPE }, ifNone: true, oncePerTurn: true }],
  };
  const slot: SmallAction = {
    kind: 'trade',
    name: 'Wild Resurgence (Spell Slot)',
    text: 'It spends a use of Wild Shape for a level 1 spell slot, once between two long rests. It takes no action.',
    free: true,
    perDay: 1,
    trades: [{ pay: { pool: WILD_SHAPE, uses: 1 }, gain: { slot: 1 } }],
  };
  const magician: SmallAction = {
    kind: 'trade',
    name: 'Nature Magician',
    text: 'It turns uses of Wild Shape into one spell slot, of 2 levels for each, once between two long rests. It takes no action.',
    free: true,
    perDay: 1,
    trades: Array.from({ length: uses }, (_, at) => ({
      pay: { pool: WILD_SHAPE, uses: at + 1 },
      gain: { slot: 2 * (at + 1) },
    })),
  };
  return [...(level >= 5 ? [back, slot] : []), ...(level >= 20 ? [magician] : [])];
}

/**
 * The spells a druid by the newer rules casts out of something else than its slots: a familiar, and one of its circle.
 */
function castsApart({ level, mod, skill, picks, book }: Numbers, uses: number): SpellsAction[] {
  const bonus = skill + mod[WIS];
  const casting = { kind: 'spells' as const, text: '', ability: 'wis' as const, dc: 8 + bonus, bonus };
  const levels = new Map(book.map((one) => [one.id, one.level]));
  const circle = landOf(picks).spells.filter(([spell, from]) => level >= from && (levels.get(spell) ?? 0) > 0);
  return [
    ...(level >= 2
      ? [
          {
            ...casting,
            name: 'Wild Companion',
            magic: true,
            pool: WILD_SHAPE,
            perDay: uses,
            shortRest: 'one' as const,
            spells: [{ ...companionOf(book), level: 1 }],
          },
        ]
      : []),
    ...(level >= 6 && circle.length > 0
      ? [
          {
            ...casting,
            name: 'Natural Recovery',
            pool: 'Natural Recovery (Circle Spell)',
            perDay: 1,
            spells: circle.map(([spell]) => ({ spell })),
          },
        ]
      : []),
  ];
}

/** The trees a druid by the newer rules raises out of a use of its wild shape, which ward off what its land does. */
function groveOfDruid({ picks }: Numbers, uses: number): SpellsAction {
  return castOfFeature("Nature's Sanctuary", groveNamed(landOf(picks).resists), {
    pool: WILD_SHAPE,
    perDay: uses,
    shortRest: 'one',
  });
}

/** What puts an end to the shape of a beast a druid is in. */
const LEAVING: SmallAction = {
  kind: 'ends',
  name: 'Leave Wild Shape',
  text: 'It goes back to its own shape.',
  leavesShape: true,
};

/** A familiar as a druid calls it up: with its action and no material, a fey, and for no longer than till it rests. */
function companionOf(book: readonly Spell[]): SpellKnown {
  const as = familiarBent(book, { quickly: true, bare: true, asOne: ['fey'], tied: { rest: true } });
  return { spell: FIND_FAMILIAR, as };
}

function druid(numbers: Numbers): Made {
  const { level, edition, mod, skill, picks } = numbers;
  const newer = edition === '5.2.1';
  const uses = newer ? 2 + stepsAt(level, [6, 17]) : 2;
  const shape = castOfFeature(WILD_SHAPE, wildShapeOf(level), {
    ...(newer || level < 20 ? { perDay: uses } : {}),
    shortRest: newer ? 'one' : 'all',
    ...(newer ? { as: { shape: { ...wildShapeAsked(level, edition), only: knownFormsOf(level, picks) } } } : {}),
  });
  const aided = `${2 + stepsAt(level, [10, 14])}d6`;
  const aid: SaveAction = {
    kind: 'save',
    name: "Land's Aid",
    text: 'It spends a use of Wild Shape to fill a sphere of 10 feet within 60 feet with thorns and flowers: those in it that it chooses take necrotic damage, half as much on a constitution saving throw made, and one creature it chooses there regains as many dice of hit points.',
    save: 'con',
    dc: 8 + skill + mod[WIS],
    half: true,
    choosy: true,
    area: { shape: 'sphere', size: 10, range: 60 },
    fail: { damage: [{ dice: aided, type: 'necrotic' }] },
    mends: aided,
    pool: WILD_SHAPE,
    perDay: uses,
    shortRest: 'one',
    magic: true,
  };
  const shaping: CreatureAction[] = level >= 2 ? [shape] : [];
  const prepared = castingOf(numbers, WIS);
  const casting: SpellsAction =
    newer && level >= 2
      ? { ...prepared, spells: [...prepared.spells, { ...companionOf(numbers.book), slot: 1 }] }
      : prepared;
  const isWarden = picks[ORDER] === 'warden';
  const armed = armedWith(numbers, {
    trained: trainedOf('Druid', numbers, isWarden),
    ...(newer ? { focus: { held: ['Quarterstaff'] } } : {}),
    pack: kitOf('Druid', numbers),
  });
  const wise = newer && !isWarden ? Math.max(1, mod[WIS]) : 0;
  const { shield } = armed.arms.pack;
  const shifting = newer ? [...shaping, LEAVING, ...tradesOfDruid(level, uses)] : [LEAVING];
  const bonus = [...(shaping.length > 0 ? shifting : []), ...armed.other];
  return {
    ac: (isWarden ? 14 + Math.min(2, mod[DEX]) : 11 + mod[DEX]) + (shield ? 2 : 0),
    tags: [
      ...(shield ? ['shield'] : []),
      SHIELD_TRAINED,
      ARMOURED,
      ...(isWarden ? [IN_SCALE, CLANKING, METAL_CLAD] : []),
    ],
    skills: skillsOf(numbers, wise > 0 ? { arcana: wise, nature: wise } : {}),
    ...(level >= 10
      ? { conditionImmune: ['poisoned'], ...(newer ? { resists: [landOf(picks).resists] } : { immune: ['poison'] }) }
      : {}),
    arms: armed.arms,
    actions: [
      ...armed.blows,
      !newer && level >= 20 ? { ...casting, without: ['verbal', 'somatic', 'material'] } : casting,
      ...(newer ? [] : shaping),
      ...(newer && level >= 3 ? [aid] : []),
      ...(newer && level >= 14 ? [groveOfDruid(numbers, uses)] : []),
      ...(newer ? castsApart(numbers, uses) : []),
    ],
    ...(bonus.length > 0 ? { bonus } : {}),
  };
}

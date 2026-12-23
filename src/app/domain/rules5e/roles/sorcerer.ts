import {
  CHA,
  CON,
  DEX,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  STR,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { castOfFeature, DRACONIC_PRESENCE } from '@axe/domain/rules5e/feature-spells';
import { BARE_AC } from '@axe/domain/rules5e/gear-armour';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { dragonChoice, dragonOf } from '@axe/domain/rules5e/origins/dragons';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type {
  BendWay,
  CreatureTrait,
  DamageKind,
  RulesEdition,
  SmallAction,
  SpellWay,
  Unarmoured,
} from '@axe/domain/rules5e/rules-data';

/**
 * A way a sorcerer bends a spell as it casts it, and the sorcery points it costs, by the edition that has it. One
 * that does something else by each edition is there twice, once for each.
 */
interface Metamagic {
  way: BendWay;
  name: string;
  text: string;
  cost: Partial<Record<RulesEdition, string>>;
}

const BOTH = (older: string, newer = older): Metamagic['cost'] => ({ '5.1': older, '5.2.1': newer });

const METAMAGIC: readonly Metamagic[] = [
  {
    way: 'careful',
    name: 'Careful Spell',
    text: 'As many creatures as its charisma modifier make their saving throw against a spell it casts without rolling.',
    cost: { '5.1': '1 sorcery point' },
  },
  {
    way: 'careful',
    name: 'Careful Spell',
    text: 'As many creatures as its charisma modifier make their saving throw against a spell it casts without rolling, and take no damage from it where they would take half.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  {
    way: 'distant',
    name: 'Distant Spell',
    text: 'A spell it casts reaches twice as far, or 30 feet where it is cast by touch.',
    cost: BOTH('1 sorcery point'),
  },
  {
    way: 'empowered',
    name: 'Empowered Spell',
    text: 'It rolls as many of the damage dice of a spell again as its charisma modifier, and uses the new rolls.',
    cost: BOTH('1 sorcery point'),
  },
  {
    way: 'extended',
    name: 'Extended Spell',
    text: 'A spell it casts that lasts a minute or longer lasts twice as long, up to a day.',
    cost: { '5.1': '1 sorcery point' },
  },
  {
    way: 'extended',
    name: 'Extended Spell',
    text: 'A spell it casts that lasts a minute or longer lasts twice as long, up to a day, and it has advantage on the saving throws to keep concentrating on it.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  {
    way: 'heightened',
    name: 'Heightened Spell',
    text: 'One target of a spell it casts has disadvantage on its first saving throw against it.',
    cost: { '5.1': '3 sorcery points' },
  },
  {
    way: 'heightened',
    name: 'Heightened Spell',
    text: 'One target of a spell it casts has disadvantage on its saving throws against it.',
    cost: { '5.2.1': '2 sorcery points' },
  },
  {
    way: 'quickened',
    name: 'Quickened Spell',
    text: 'It casts a spell that takes an action as a bonus action.',
    cost: { '5.1': '2 sorcery points' },
  },
  {
    way: 'quickened',
    name: 'Quickened Spell',
    text: 'It casts a spell that takes an action as a bonus action, on a turn it casts no other spell of level 1 or higher.',
    cost: { '5.2.1': '2 sorcery points' },
  },
  {
    way: 'seeking',
    name: 'Seeking Spell',
    text: 'When the attack roll of a spell misses, it rolls the d20 again and uses the new roll.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  {
    way: 'subtle',
    name: 'Subtle Spell',
    text: 'It casts a spell without words or gestures.',
    cost: { '5.1': '1 sorcery point' },
  },
  {
    way: 'subtle',
    name: 'Subtle Spell',
    text: 'It casts a spell without words, gestures or materials, but for those that have a cost or are used up.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  {
    way: 'transmuted',
    name: 'Transmuted Spell',
    text: 'It changes the acid, cold, fire, lightning, poison or thunder damage of a spell into another of those kinds.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  {
    way: 'twinned',
    name: 'Twinned Spell',
    text: 'It turns a spell that can be turned on one creature only, and not on itself alone, on a second one in range as well.',
    cost: { '5.1': 'as many sorcery points as the level of the spell, and 1 for a cantrip' },
  },
  {
    way: 'twinned',
    name: 'Twinned Spell',
    text: 'It casts a spell that a higher slot turns on one creature more as if with a slot one level higher.',
    cost: { '5.2.1': '1 sorcery point' },
  },
];

const POINTS = 'Sorcery Points';
const INNATE = 'Innate Sorcery';
/** What it does about the attack roll of a spell that misses, for a sorcery point. */
const SEEKS: CreatureTrait['mends'] = [{ tests: ['attack'], how: 'again', oneDie: true, spells: true }];

/** What bending a spell a way costs by an edition: as many points as it says, or as the level of the spell. */
function usesOf(cost: string): number | 'level' {
  return cost.startsWith('as many') ? 'level' : Number.parseInt(cost, 10);
}

/** The ways of bending spells an edition has, by their names. */
function waysOf(edition: RulesEdition): string[] {
  return METAMAGIC.filter(({ cost }) => cost[edition]).map(({ name }) => name);
}

/** What a way of bending spells is told as, at its cost by an edition. */
function metamagicOf(name: string, edition: RulesEdition): CreatureTrait[] {
  const found = METAMAGIC.find((one) => one.name === name && one.cost[edition]);
  const cost = found?.cost[edition];
  if (!found || !cost) return [];
  const { way, text } = found;
  const bends = { way, pool: POINTS, uses: usesOf(cost) };
  return [
    { name, text: `${text} It costs ${cost}.`, bends, ...(way === 'seeking' ? { pool: POINTS, mends: SEEKS } : {}) },
  ];
}

const WINGS = 'Dragon Wings';
/** How long what lasts until it is dismissed does, in rounds: ten days, longer than anybody is down there. */
const TILL_DISMISSED = 144_000;
/**
 * What a slot of each level costs in sorcery points, from the first, and the level it is made from by the newer rules.
 */
const SLOT_COSTS: readonly (readonly [points: number, from: number])[] = [
  [2, 2],
  [3, 3],
  [5, 5],
  [6, 7],
  [7, 9],
];
const FONT = (text: string) =>
  has('Font of Magic', text, undefined, 2, { pool: POINTS, scale: (level) => ({ perDay: level }) });
const METAMAGIC_TOLD = (from: number) =>
  has(
    'Metamagic',
    'It bends its spells as it casts them in the ways it has learnt, each told of below.',
    undefined,
    from
  );
/** The choice of the dragons a sorcerer of their blood comes of by the older rules, and of what they give by the newer. */
const FOREBEAR = 'dragon-ancestor';
const ELEMENT = 'elemental-affinity';
const ELEMENTS: readonly DamageKind[] = ['fire', 'acid', 'cold', 'lightning', 'poison'];
/** The level the blood of its dragons lets it hurt the more by what they breathe. */
const AFFINITY_FROM = 6;

/** The kind of damage the blood of a sorcerer of an edition has to do with. */
function elementOf(picks: ClassPicks, edition: RulesEdition): DamageKind {
  if (edition === '5.1') return dragonOf(picks, FOREBEAR).breathes;
  return ELEMENTS.find((one) => one === picks[ELEMENT]) ?? ELEMENTS[0];
}

const ANCESTOR = has(
  'Dragon Ancestor',
  'Of the dragons it chose: twice its proficiency bonus for charisma checks made with dragons that it adds it to.',
  undefined,
  1,
  {
    versed: [{ about: 'dragons', abilities: ['cha'], doubled: true }],
    chosen: (picks) => ({ deals: elementOf(picks, '5.1') }),
  }
);
const AFFINITY = has(
  'Elemental Affinity',
  'It has resistance to the kind of damage it chose, and adds its charisma modifier to one damage roll of a spell that deals that kind.',
  'elementalAffinity',
  AFFINITY_FROM,
  { chosen: (picks) => ({ deals: elementOf(picks, '5.2.1') }) }
);
const AFFINITY_OLDER = has(
  'Elemental Affinity',
  'Adds its charisma modifier to one damage roll of a spell that deals the damage its dragons breathe, and as it casts one can spend 1 sorcery point for resistance to that kind for an hour.',
  'elementalAffinity',
  AFFINITY_FROM,
  {
    chosen: (picks) => {
      const kind = elementOf(picks, '5.1');
      return { deals: kind, onCast: { by: 'deals', kind, pool: POINTS, gives: { resists: [kind], until: 'hour' } } };
    },
  }
);

/** The spells of the blood of dragons, always ready from a level on by the newer rules. */
const DRACONIC: readonly (readonly [spell: string, from: number])[] = [
  ['alter-self', 3],
  ['chromatic-orb', 3],
  ['command', 3],
  ['dragons-breath', 3],
  ['fear', 5],
  ['fly', 5],
  ['arcane-eye', 7],
  ['charm-monster', 7],
  ['legend-lore', 9],
  ['summon-dragon', 9],
];

/** The dragon it calls up, and the way one with a companion in it does besides: for a minute without concentrating on it. */
const SUMMONED = 'summon-dragon';
const COMPANION: SpellWay[] = [{ id: 'unfocused', concentration: undefined, lasts: 10 }];

export const SORCERER: RoleSheet = {
  name: 'Sorcerer',
  die: 6,
  saves: [CON, CHA],
  main: [CHA, CON, DEX, WIS],
  born: {
    '5.2.1': {
      people: 'human',
      past: 'acolyte',
      spread: [CHA, CON, DEX, WIS, INT, STR],
      feat: 'alert',
      firsts: { skillful: ['perception'] },
    },
    '5.1': {
      people: 'human',
      past: 'own',
      spread: [CHA, CON, DEX, WIS, INT, STR],
      firsts: { 'past-skills': ['insight', 'intimidation'] },
    },
  },
  toughFrom: { '5.2.1': 3, '5.1': 1 },
  choices: [
    dragonChoice(FOREBEAR, '5.1'),
    { id: ELEMENT, from: AFFINITY_FROM, edition: '5.2.1', of: ELEMENTS },
    ...armsChoices('Sorcerer'),
  ],
  features: {
    '5.2.1': [
      has(
        'Innate Sorcery',
        'Twice between two long rests, as a bonus action, it has advantage on the attack rolls of its sorcerer spells for a minute, and they are 1 harder to resist.'
      ),
      FONT(
        'It has as many sorcery points as its level, back after a long rest. It can turn a spell slot into as many of them as its level, which takes no action, and as a bonus action turn them into a slot of level 5 at most.'
      ),
      METAMAGIC_TOLD(2),
      has(
        'Draconic Resilience',
        'Its hit point maximum is 1 higher for each level, and while it wears no armor its armor class is 10 + its dexterity modifier + its charisma modifier. Already counted in.',
        undefined,
        3
      ),
      has(
        'Sorcerous Restoration',
        'Once between two long rests, at a short rest, it gets back sorcery points up to half its level.',
        undefined,
        5,
        { perDay: 1, scale: (level) => ({ atShortRest: { pool: POINTS, upTo: Math.floor(level / 2) } }) }
      ),
      AFFINITY,
      has(
        'Sorcery Incarnate',
        'It can spend 2 sorcery points to use Innate Sorcery with no use left, and bends a spell in up to two ways at once while that is active.',
        undefined,
        7,
        { bendsWell: { while: INNATE, most: 2 } }
      ),
      has(
        'Dragon Companion',
        'It casts Summon Dragon once between two long rests without a slot, and can cast it so that it takes no concentration, but lasts a minute.',
        undefined,
        18
      ),
      has(
        'Arcane Apotheosis',
        'While its Innate Sorcery is active it bends one spell on each of its turns without spending sorcery points.',
        undefined,
        20,
        { bendsWell: { while: INNATE, free: true } }
      ),
    ],
    '5.1': [
      ANCESTOR,
      has(
        'Draconic Resilience',
        'Its hit point maximum is 1 higher for each level, and while it wears no armor its armor class is 13 + its dexterity modifier. Already counted in.'
      ),
      FONT(
        'It has as many sorcery points as its level, back after a long rest. As a bonus action it can turn a spell slot into as many of them as its level, or turn them into a slot of level 5 at most.'
      ),
      METAMAGIC_TOLD(3),
      AFFINITY_OLDER,
      has(
        WINGS,
        'As a bonus action it sprouts wings that let it fly as fast as it goes, until it dismisses them as a bonus action.',
        undefined,
        14
      ),
      has(
        'Draconic Presence',
        'As an action it can spend 5 sorcery points to exude awe or fear for a minute, as long as it concentrates: each foe that starts its turn within 60 feet of it makes a wisdom saving throw, or is charmed by the awe or frightened by the fear until that ends. One that makes it is immune for a day.',
        undefined,
        18
      ),
      has('Sorcerous Restoration', 'It gets back 4 sorcery points at a short rest.', undefined, 20, {
        atShortRest: { pool: POINTS, upTo: 4 },
      }),
    ],
  },
  casting: {
    role: 'sorcerer',
    ability: CHA,
    given: (level, edition) =>
      edition === '5.2.1'
        ? DRACONIC.filter(([, from]) => level >= from).map(([spell]) => ({
            spell,
            level: 0,
            isExtra: true,
            ...(spell === SUMMONED && level >= 18
              ? { isFree: true, as: { besides: COMPANION, material: undefined } }
              : {}),
          }))
        : [],
  },
  arts: {
    id: 'metamagic',
    names: waysOf,
    trades: { '5.2.1': 'alike' },
    countAt: (level, edition) =>
      edition === '5.2.1'
        ? level >= 2
          ? 2 + 2 * stepsAt(level, [10, 17])
          : 0
        : level >= 3
          ? 2 + stepsAt(level, [10, 17])
          : 0,
    open: ({ edition }) => waysOf(edition).map((name) => ({ name })),
  },
  make: sorcerer,
};

/** The magic it was born with let loose, and what it spends to do that once more with no use of it left. */
function innateOf(level: number): SmallAction[] {
  const loosens: SmallAction = {
    kind: 'gives',
    name: INNATE,
    text: 'Twice between two long rests, as a bonus action, it has advantage on the attack rolls of its sorcerer spells for a minute, and they are 1 harder to resist.',
    gives: { spellsWell: { of: 'sorcerer', harder: 1 } },
    lasts: 10,
    perDay: 2,
  };
  const incarnate: SmallAction = {
    kind: 'trade',
    name: 'Sorcery Incarnate',
    text: 'With no use of Innate Sorcery left, it spends 2 sorcery points for one. It takes no action.',
    free: true,
    trades: [{ pay: { pool: POINTS, uses: 2 }, gain: { pool: INNATE }, ifNone: true }],
  };
  return level >= 7 ? [loosens, incarnate] : [loosens];
}

/** The levels of slot it can make of its sorcery points, each with what that costs. */
function madeAt(level: number, newer: boolean): { slot: number; uses: number }[] {
  return SLOT_COSTS.flatMap(([uses, from], at) =>
    (newer ? level >= from : level >= uses) ? [{ slot: at + 1, uses }] : []
  );
}

/** The levels of slot it can make by the older rules though it has none of them by its own level: none of each. */
function madeBeyond(level: number, slots: Record<string, number> = {}): Record<string, number> {
  const beyond = madeAt(level, false).filter(({ slot }) => slots[slot] === undefined);
  return Object.fromEntries(beyond.map(({ slot }) => [slot, 0]));
}

/** Turning spell slots into sorcery points, and these into spell slots. */
function fontOf(level: number, newer: boolean): SmallAction[] {
  return [
    {
      kind: 'trade',
      name: 'Font of Magic (Points)',
      text: 'It turns a spell slot into as many sorcery points as its level.',
      ...(newer ? { free: true } : {}),
      trades: [{ pay: 'slot', gain: { pool: POINTS, uses: 'slotLevel' } }],
    },
    {
      kind: 'trade',
      name: 'Font of Magic (Spell Slot)',
      text: 'As a bonus action it turns sorcery points into a spell slot, which is gone after its next long rest.',
      trades: madeAt(level, newer).map(({ slot, uses }) => ({ pay: { pool: POINTS, uses }, gain: { slot } })),
    },
  ];
}

/** Its wings, and what puts them away; and by the newer rules, where they come once a day, what brings them back. */
function wingsOf(newer: boolean): SmallAction[] {
  const folds: SmallAction = {
    kind: 'ends',
    name: 'Dismiss Dragon Wings',
    text: newer ? 'It dismisses its wings, which takes no action.' : 'It dismisses its wings as a bonus action.',
    ends: [WINGS],
    ...(newer ? { free: true } : {}),
  };
  if (!newer) {
    const sprouts: SmallAction = {
      kind: 'gives',
      name: WINGS,
      text: 'As a bonus action it sprouts wings and flies as fast as it goes, until it dismisses them.',
      gives: { fly: 'speed' },
      lasts: TILL_DISMISSED,
    };
    return [sprouts, folds];
  }
  return [
    {
      kind: 'gives',
      name: WINGS,
      text: 'Once between two long rests, as a bonus action, it grows wings and flies 60 feet a turn for an hour.',
      gives: { fly: 60 },
      lasts: 600,
      perDay: 1,
    },
    folds,
    {
      kind: 'trade',
      name: 'Dragon Wings (Sorcery Points)',
      text: 'It spends 3 sorcery points to have Dragon Wings back. It takes no action.',
      free: true,
      trades: [{ pay: { pool: POINTS, uses: 3 }, gain: { pool: WINGS }, ifNone: true }],
    },
  ];
}

/** The armour class of one with the skin of a dragon, by the older rules, before its dexterity. */
const DRAGON_SCALES = 13;

function sorcerer(numbers: Numbers): Made {
  const { level, edition, mod, skill, arts, picks } = numbers;
  const newer = edition === '5.2.1';
  const armed = armedWith(numbers, { trained: trainedOf('Sorcerer', numbers), pack: kitOf('Sorcerer', numbers) });
  const guard: Unarmoured = newer ? { base: BARE_AC, by: level >= 3 ? ['cha'] : [] } : { base: DRAGON_SCALES, by: [] };
  const casting = castingOf(numbers, CHA);
  const presence = castOfFeature('Draconic Presence', DRACONIC_PRESENCE, {
    pool: POINTS,
    perDay: level,
    cost: 5,
    ability: 'cha',
    dc: 8 + skill + mod[CHA],
  });
  const bonus = [
    ...(newer ? innateOf(level) : []),
    ...(level >= 2 ? fontOf(level, newer) : []),
    ...(level >= 14 ? wingsOf(newer) : []),
    ...armed.other,
  ];
  return {
    guard,
    trainedIn: armourTrainingOf('Sorcerer', numbers),
    ...(newer && level >= AFFINITY_FROM ? { resists: [elementOf(picks, edition)] } : {}),
    skills: skillsOf(numbers),
    arms: armed.arms,
    actions: [
      ...armed.blows,
      newer ? casting : { ...casting, slots: { ...madeBeyond(level, casting.slots), ...casting.slots } },
      ...(!newer && level >= 18 ? [presence] : []),
    ],
    ...(bonus.length > 0 ? { bonus } : {}),
    traits: arts.flatMap(({ name }) => metamagicOf(name, edition)),
  };
}

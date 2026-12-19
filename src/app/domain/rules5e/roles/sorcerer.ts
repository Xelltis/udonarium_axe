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
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ACTS_EARLY, HEROIC } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureTrait, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';

/** A way a sorcerer bends a spell as it casts it, and the sorcery points it costs, by the edition that has it. */
interface Metamagic {
  name: string;
  text: string;
  cost: Partial<Record<RulesEdition, string>>;
}

const BOTH = (older: string, newer = older): Metamagic['cost'] => ({ '5.1': older, '5.2.1': newer });

const METAMAGIC: readonly Metamagic[] = [
  {
    name: 'Careful Spell',
    text: 'As many creatures as its charisma modifier make their saving throw against a spell it casts without rolling.',
    cost: BOTH('1 sorcery point'),
  },
  {
    name: 'Distant Spell',
    text: 'A spell it casts reaches twice as far, or 30 feet where it is cast by touch.',
    cost: BOTH('1 sorcery point'),
  },
  {
    name: 'Empowered Spell',
    text: 'It rolls as many of the damage dice of a spell again as its charisma modifier, and uses the new rolls.',
    cost: BOTH('1 sorcery point'),
  },
  {
    name: 'Extended Spell',
    text: 'A spell it casts that lasts a minute or longer lasts twice as long, up to a day.',
    cost: BOTH('1 sorcery point'),
  },
  {
    name: 'Heightened Spell',
    text: 'One target of a spell it casts has disadvantage on its first saving throw against it.',
    cost: BOTH('3 sorcery points', '2 sorcery points'),
  },
  {
    name: 'Quickened Spell',
    text: 'It casts a spell that takes an action as a bonus action.',
    cost: BOTH('2 sorcery points'),
  },
  {
    name: 'Seeking Spell',
    text: 'When the attack roll of a spell misses, it rolls the d20 again and uses the new roll.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  { name: 'Subtle Spell', text: 'It casts a spell without words or gestures.', cost: BOTH('1 sorcery point') },
  {
    name: 'Transmuted Spell',
    text: 'It changes the acid, cold, fire, lightning, poison or thunder damage of a spell into another of those kinds.',
    cost: { '5.2.1': '1 sorcery point' },
  },
  {
    name: 'Twinned Spell',
    text: 'It turns a spell that can be turned on one creature only on a second one as well, by the older rules; by the newer it casts a spell that a higher slot turns on one creature more as if with a slot one level higher.',
    cost: BOTH('as many sorcery points as the level of the spell', '1 sorcery point'),
  },
];

/** What a way of bending spells is told as, at its cost by an edition. */
function metamagicOf(name: string, edition: RulesEdition): CreatureTrait[] {
  const found = METAMAGIC.find((one) => one.name === name);
  const cost = found?.cost[edition];
  return found && cost ? [{ name, text: `${found.text} It costs ${cost}. Ruled by hand.` }] : [];
}

const FONT = (from: number) =>
  has(
    'Font of Magic',
    'It has as many sorcery points as its level, back after a long rest, and can turn them into spell slots and spell slots into them as a bonus action. Ruled by hand.',
    undefined,
    from
  );
const METAMAGIC_TOLD = (from: number) =>
  has(
    'Metamagic',
    'It bends its spells as it casts them in the ways it has learnt, each told of below.',
    undefined,
    from
  );
const ANCESTOR = has(
  'Dragon Ancestor',
  'Of the red dragons: twice its proficiency bonus for charisma checks made with dragons. Ruled by hand.'
);
const AFFINITY = has(
  'Elemental Affinity',
  'It has resistance to fire damage, and adds its charisma modifier to one damage roll of a spell that deals fire damage.',
  'elementalAffinity',
  6,
  { deals: 'fire' }
);
const AFFINITY_OLDER = has(
  'Elemental Affinity',
  'Adds its charisma modifier to one damage roll of a spell that deals fire damage. Resistance to fire damage for an hour for 1 sorcery point is ruled by hand.',
  'elementalAffinity',
  6,
  { deals: 'fire' }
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

export const SORCERER: RoleSheet = {
  name: 'Sorcerer',
  die: 6,
  saves: [CON, CHA],
  main: [CHA, CON, DEX, WIS],
  born: {
    '5.2.1': {
      origin: 'Human Acolyte',
      scores: [8, 13, 14, 10, 13, 17],
      grows: [0, 1, 0, 0, 0, 1],
      isAlert: true,
      initiate: 'cleric',
      tough: 1,
      toughFrom: 3,
    },
    '5.1': { origin: 'Human', scores: [9, 14, 15, 11, 13, 16], grows: [0, 0, 0, 0, 0, 2], tough: 1 },
  },
  features: {
    '5.2.1': [
      HEROIC,
      ACTS_EARLY,
      has(
        'Magic Initiate',
        'Knows two cleric cantrips more, and casts one level 1 cleric spell once between two long rests without a slot.'
      ),
      has(
        'Innate Sorcery',
        'Twice between two long rests, as a bonus action, it has advantage on the attack rolls of its sorcerer spells for a minute, and they are 1 harder to resist. Ruled by hand.'
      ),
      FONT(2),
      METAMAGIC_TOLD(2),
      has(
        'Draconic Resilience',
        'Its hit point maximum is 1 higher for each level, and while it wears no armor its armor class is 10 + its dexterity modifier + its charisma modifier. Already counted in.',
        undefined,
        3
      ),
      has(
        'Sorcerous Restoration',
        'Once between two long rests, at a short rest, it gets back sorcery points up to half its level. Ruled by hand.',
        undefined,
        5
      ),
      AFFINITY,
      has(
        'Sorcery Incarnate',
        'It can spend 2 sorcery points to use Innate Sorcery with no use left, and bends a spell two ways at once while it is active. Ruled by hand.',
        undefined,
        7
      ),
      has(
        'Dragon Companion',
        'It casts Summon Dragon once between two long rests without a slot. Ruled by hand.',
        undefined,
        18
      ),
      has(
        'Arcane Apotheosis',
        'While its Innate Sorcery is active it bends one spell on each of its turns without spending sorcery points. Ruled by hand.',
        undefined,
        20
      ),
    ],
    '5.1': [
      ANCESTOR,
      has(
        'Draconic Resilience',
        'Its hit point maximum is 1 higher for each level, and while it wears no armor its armor class is 13 + its dexterity modifier. Already counted in.'
      ),
      FONT(2),
      METAMAGIC_TOLD(3),
      AFFINITY_OLDER,
      has('Dragon Wings', 'It has wings, and flies at its speed. Already counted in.', undefined, 14),
      has(
        'Draconic Presence',
        'As an action it can spend 5 sorcery points to charm or frighten those within 60 feet that fail a wisdom saving throw, for a minute while it concentrates. Ruled by hand.',
        undefined,
        18
      ),
      has('Sorcerous Restoration', 'It gets back 4 sorcery points at a short rest. Ruled by hand.', undefined, 20),
    ],
  },
  casting: {
    role: 'sorcerer',
    ability: CHA,
    given: (level, edition) =>
      edition === '5.2.1'
        ? DRACONIC.filter(([, from]) => level >= from).map(([spell]) => ({ spell, level: 0, isExtra: true }))
        : [],
  },
  options: {
    countAt: (level, edition) =>
      edition === '5.2.1'
        ? level >= 2
          ? 2 + 2 * stepsAt(level, [10, 17])
          : 0
        : level >= 3
          ? 2 + stepsAt(level, [10, 17])
          : 0,
    from: (_, edition) => METAMAGIC.filter(({ cost }) => cost[edition]).map(({ name }) => name),
  },
  make: sorcerer,
};

function sorcerer(numbers: Numbers): Made {
  const { level, edition, mod, skill, options } = numbers;
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const scaled = newer ? (level >= 3 ? 10 + mod[CHA] : 10) : 13;
  const wings: SmallAction = {
    kind: 'gives',
    name: 'Dragon Wings',
    text: 'Once between two long rests, as a bonus action, it grows wings and flies 60 feet a turn for an hour.',
    lasts: 600,
    gives: { fly: 60 },
    perDay: 1,
  };
  return {
    ac: scaled + mod[DEX],
    ...(newer && level >= 6 ? { resists: ['fire'] } : {}),
    ...(!newer && level >= 14 ? { speed: { walk: 30, fly: 30 } } : {}),
    skills: {
      arcana: mod[INT] + skill,
      insight: mod[WIS] + skill,
      persuasion: mod[CHA] + skill,
      ...(newer ? { religion: mod[INT] + skill } : { intimidation: mod[CHA] + skill }),
    },
    actions: [
      weapon('Dagger', ['1d4', 'piercing'], deft, { reach: 5, range: [20, 60] }),
      weapon('Light Crossbow', ['1d8', 'piercing'], deft, { range: [80, 320] }),
      castingOf(numbers, CHA),
    ],
    ...(newer && level >= 14 ? { bonus: [wings] } : {}),
    traits: options.flatMap((name) => metamagicOf(name, edition)),
  };
}

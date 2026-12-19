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
import { ARMOURED, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import { EXTRA_ATTACK_TEXT } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureAction, CreatureTrait, RulesEdition, SpellKnown } from '@axe/domain/rules5e/rules-data';
import { firstRanked } from '@axe/domain/rules5e/spell-learning';

const BLAST = 'eldritch-blast';
const BLADE = 'Pact of the Blade';
const CHAIN = 'Pact of the Chain';
const TOME = 'Pact of the Tome';
const THIRSTING = 'Thirsting Blade';

/** Something a warlock is taught by its patron, with what it has to be or to know first. */
interface Invocation {
  name: string;
  text: string;
  /** The level it is to be had from. */
  from?: number;
  /** Another it has to have first, or the cantrip it has to know. */
  needs?: string;
  /** The spell it lets its warlock cast. */
  casts?: SpellKnown;
  trait?: Partial<CreatureTrait>;
}

const BY_HAND = 'Ruled by hand.';
const atWill = (spell: string, name: string, on = ''): Pick<Invocation, 'text' | 'casts'> => ({
  text: `It casts ${name}${on} without a slot, as often as it likes.`,
  casts: { spell },
});
const onceWith = (spell: string, name: string, slot: number): Pick<Invocation, 'text' | 'casts'> => ({
  text: `It casts ${name} with one of its slots, once between two long rests.`,
  casts: { spell, slot, perDay: 1 },
});
const ahead = (spell: string, name: string): Pick<Invocation, 'text' | 'casts'> => ({
  text: `It casts ${name} on itself without a slot, and has done so before a fight.`,
  casts: { spell, ahead: true },
});

const AGONIZING: Invocation = {
  name: 'Agonizing Blast',
  text: 'Adds its charisma modifier to the damage of each beam of Eldritch Blast.',
  needs: BLAST,
  trait: { does: 'agonizing', with: BLAST },
};
const SPEAR = (text: string): Invocation => ({ name: 'Eldritch Spear', text: `${text} ${BY_HAND}`, needs: BLAST });
const REPELLING: Invocation = {
  name: 'Repelling Blast',
  text: `A creature it hits with Eldritch Blast is pushed up to 10 feet straight away from it. ${BY_HAND}`,
  needs: BLAST,
};
const SIGHT: Invocation = {
  name: "Devil's Sight",
  text: `It sees in darkness, magical or not, out to 120 feet. ${BY_HAND}`,
};
const GAZE: Invocation = {
  name: 'Gaze of Two Minds',
  text: `It can touch a willing creature and perceive through its senses, for as long as it keeps at it. ${BY_HAND}`,
};
const WITCH: Invocation = {
  name: 'Witch Sight',
  text: `It sees the true form of shapechangers and of creatures hidden by magic within 30 feet. ${BY_HAND}`,
  from: 15,
};

const OLDER: readonly Invocation[] = [
  AGONIZING,
  { name: 'Armor of Shadows', ...ahead('mage-armor', 'Mage Armor') },
  { name: 'Ascendant Step', from: 9, ...atWill('levitate', 'Levitate', ' on itself') },
  { name: 'Beast Speech', ...atWill('speak-with-animals', 'Speak with Animals') },
  { name: 'Beguiling Influence', text: `Proficient in deception and persuasion. ${BY_HAND}` },
  { name: 'Bewitching Whispers', from: 7, ...onceWith('compulsion', 'Compulsion', 4) },
  {
    name: 'Book of Ancient Secrets',
    text: `Its book holds two rituals of the first level of any list, and those it finds and writes into it. ${BY_HAND}`,
  },
  SIGHT,
  { name: 'Dreadful Word', from: 7, ...onceWith('confusion', 'Confusion', 4) },
  { name: 'Eldritch Sight', ...atWill('detect-magic', 'Detect Magic') },
  SPEAR('Its Eldritch Blast reaches 300 feet.'),
  { name: 'Eyes of the Rune Keeper', text: `It reads all writing. ${BY_HAND}` },
  { name: 'Fiendish Vigor', ...ahead('false-life', 'False Life') },
  GAZE,
  { name: 'Mask of Many Faces', ...atWill('disguise-self', 'Disguise Self') },
  { name: 'Master of Myriad Forms', from: 15, ...atWill('alter-self', 'Alter Self') },
  { name: 'Minions of Chaos', from: 9, ...onceWith('conjure-elemental', 'Conjure Elemental', 5) },
  { name: 'Mire the Mind', from: 5, ...onceWith('slow', 'Slow', 3) },
  { name: 'Misty Visions', ...atWill('silent-image', 'Silent Image') },
  {
    name: 'One with Shadows',
    from: 5,
    text: `In dim light or darkness it can use its action to be invisible until it moves or acts. ${BY_HAND}`,
  },
  { name: 'Otherworldly Leap', from: 9, ...atWill('jump', 'Jump', ' on itself') },
  REPELLING,
  { name: 'Sculptor of Flesh', from: 7, ...onceWith('polymorph', 'Polymorph', 4) },
  { name: 'Sign of Ill Omen', from: 5, ...onceWith('bestow-curse', 'Bestow Curse', 3) },
  { name: 'Thief of Five Fates', ...onceWith('bane', 'Bane', 1) },
  { name: 'Visions of Distant Realms', from: 15, ...atWill('arcane-eye', 'Arcane Eye') },
  { name: 'Whispers of the Grave', from: 9, ...atWill('speak-with-dead', 'Speak with Dead') },
  WITCH,
];

const NEWER: readonly Invocation[] = [
  { ...AGONIZING, from: 2 },
  { name: 'Armor of Shadows', ...ahead('mage-armor', 'Mage Armor') },
  { name: 'Ascendant Step', from: 5, ...atWill('levitate', 'Levitate', ' on itself') },
  { ...SIGHT, from: 2 },
  {
    name: 'Devouring Blade',
    from: 12,
    needs: THIRSTING,
    text: 'It attacks three times with its pact weapon with one action.',
  },
  {
    name: 'Eldritch Mind',
    text: `Advantage on constitution saving throws to keep concentrating. ${BY_HAND}`,
  },
  {
    name: 'Eldritch Smite',
    from: 5,
    needs: BLADE,
    text: `Once a turn, as it hits with its pact weapon, it can spend a slot to deal 1d8 force damage more, 1d8 more for each level of the slot, and knock the creature prone. ${BY_HAND}`,
  },
  { ...SPEAR('Its Eldritch Blast reaches 30 feet further for each of its levels.'), from: 2 },
  { name: 'Fiendish Vigor', from: 2, ...ahead('false-life', 'False Life') },
  { ...GAZE, from: 5 },
  {
    name: 'Gift of the Depths',
    from: 5,
    text: `It breathes water, swims as fast as it walks, and casts Water Breathing once between two long rests without a slot. ${BY_HAND}`,
  },
  {
    name: 'Gift of the Protectors',
    from: 9,
    needs: TOME,
    text: `Once between two long rests, one of those whose names are in its book drops to 1 hit point rather than 0. ${BY_HAND}`,
  },
  {
    name: 'Investment of the Chain Master',
    from: 5,
    needs: CHAIN,
    text: `Its familiar flies or swims, attacks at its bidding as a bonus action, and uses its spell save difficulty. ${BY_HAND}`,
  },
  { name: 'Lessons of the First Ones', from: 2, text: `It has one more feat of those a past gives. ${BY_HAND}` },
  {
    name: 'Lifedrinker',
    from: 9,
    needs: BLADE,
    text: 'Once on each of its turns, a creature it hits with a weapon takes 1d6 necrotic damage more. Spending a hit die to regain hit points with it is ruled by hand.',
    trait: { does: 'oncePerTurnBlow', hit: { damage: [{ dice: '1d6', type: 'necrotic' }] } },
  },
  { name: 'Mask of Many Faces', from: 2, ...atWill('disguise-self', 'Disguise Self') },
  { name: 'Master of Myriad Forms', from: 5, ...atWill('alter-self', 'Alter Self') },
  { name: 'Misty Visions', from: 2, ...atWill('silent-image', 'Silent Image') },
  { name: 'One with Shadows', from: 5, ...atWill('invisibility', 'Invisibility', ' on itself') },
  { name: 'Otherworldly Leap', from: 2, ...atWill('jump', 'Jump', ' on itself') },
  {
    name: BLADE,
    text: 'It conjures a pact weapon, which it strikes with by its charisma. Already counted in.',
  },
  {
    name: CHAIN,
    text: `It casts Find Familiar as an action without a slot, and can have its familiar attack in place of one of its own attacks. ${BY_HAND}`,
  },
  {
    name: TOME,
    text: `Its book of shadows holds three cantrips and two rituals of the first level of any list. ${BY_HAND}`,
  },
  { ...REPELLING, from: 2 },
  { name: THIRSTING, from: 5, needs: BLADE, text: 'It attacks twice with its pact weapon with one action.' },
  { name: 'Visions of Distant Realms', from: 9, ...atWill('arcane-eye', 'Arcane Eye') },
  { name: 'Whispers of the Grave', from: 7, ...atWill('speak-with-dead', 'Speak with Dead') },
  WITCH,
];

const INVOCATIONS: Readonly<Record<RulesEdition, readonly Invocation[]>> = { '5.1': OLDER, '5.2.1': NEWER };

/** How many invocations a warlock knows by a level. */
function invocationsAt(level: number, edition: RulesEdition): number {
  if (edition === '5.2.1') return level >= 2 ? 3 + stepsAt(level, [5, 5, 7, 9, 12, 15, 18]) : 1;
  return level >= 2 ? 2 + stepsAt(level, [5, 7, 9, 12, 15, 18]) : 0;
}

const PACT_MAGIC = has(
  'Pact Magic',
  'Its spell slots are all of one level, and all come back at a short rest.',
  'pactMagic'
);
const INVOKES = (from: number) =>
  has('Eldritch Invocations', 'It has been taught what its patron knows, each told of below.', undefined, from);
const BLESSING = "Dark One's Blessing";
const BLESSING_TEXT: Readonly<Record<RulesEdition, string>> = {
  '5.2.1':
    'When it brings a foe down to 0 hit points it gains as many temporary hit points as its charisma modifier + its level. One brought down by somebody else within 10 feet is ruled by hand.',
  '5.1':
    'When it brings a foe down to 0 hit points it gains as many temporary hit points as its charisma modifier + its level.',
};
const LUCK = has(
  "Dark One's Own Luck",
  'When it makes an ability check or a saving throw it can add 1d10 to it, once between two rests by the older rules and as often between two long rests as its charisma modifier by the newer. Ruled by hand.',
  undefined,
  6
);
const RESILIENCE = has(
  'Fiendish Resilience',
  'At the end of a rest it chooses one kind of damage but force to have resistance to, until it chooses another. Ruled by hand.',
  undefined,
  10
);
const ARCANUM = has(
  'Mystic Arcanum',
  'It casts one spell each of levels 6, 7, 8 and 9, learnt at levels 11, 13, 15 and 17, once between two long rests without a slot.',
  undefined,
  11
);
const HELLISH = has('Hellish Resistance', 'Resistance to fire damage. Already counted in.');

/** The spells of a fiend for a patron: always ready from a level on by the newer rules, added to its list by the older. */
const FIEND: readonly (readonly [spell: string, from: number])[] = [
  ['burning-hands', 3],
  ['command', 3],
  ['scorching-ray', 3],
  ['suggestion', 3],
  ['fireball', 5],
  ['stinking-cloud', 5],
  ['fire-shield', 7],
  ['wall-of-fire', 7],
  ['geas', 9],
  ['insect-plague', 9],
];
const FIEND_OLDER: readonly string[] = [
  'burning-hands',
  'command',
  'blindness-deafness',
  'scorching-ray',
  'fireball',
  'stinking-cloud',
  'fire-shield',
  'wall-of-fire',
  'flame-strike',
  'hallow',
];

export const WARLOCK: RoleSheet = {
  name: 'Warlock',
  die: 8,
  saves: [WIS, CHA],
  main: [CHA, CON, DEX, WIS],
  born: {
    '5.2.1': {
      origin: 'Tiefling Acolyte',
      scores: [8, 13, 14, 10, 13, 17],
      grows: [0, 1, 0, 0, 0, 1],
      shape: { senses: { darkvision: 60 }, resists: ['fire'] },
      initiate: 'cleric',
      spells: (level) => [
        { spell: 'fire-bolt' },
        { spell: 'thaumaturgy' },
        ...(level >= 3 ? [{ spell: 'hellish-rebuke', isFree: true }] : []),
        ...(level >= 5 ? [{ spell: 'darkness', isFree: true }] : []),
      ],
    },
    '5.1': {
      origin: 'Tiefling',
      scores: [8, 13, 14, 11, 12, 17],
      grows: [0, 1, 0, 0, 0, 1],
      shape: { senses: { darkvision: 60 }, resists: ['fire'] },
      spells: (level) => [
        { spell: 'thaumaturgy' },
        ...(level >= 3 ? [{ spell: 'hellish-rebuke', isFree: true }] : []),
        ...(level >= 5 ? [{ spell: 'darkness', isFree: true }] : []),
      ],
    },
  },
  features: {
    '5.2.1': [
      HELLISH,
      has(
        'Fiendish Legacy',
        'Of the infernal: it knows Fire Bolt, and from levels 3 and 5 it casts Hellish Rebuke and Darkness once between two long rests without a slot.'
      ),
      has('Otherworldly Presence', 'It knows Thaumaturgy.'),
      has(
        'Magic Initiate',
        'Knows two cleric cantrips more, and casts one level 1 cleric spell once between two long rests without a slot.'
      ),
      INVOKES(1),
      PACT_MAGIC,
      has(
        'Magical Cunning',
        'Once between two long rests it can spend a minute to get back half its spell slots, rounded up, and all of them from level 20. Ruled by hand.',
        undefined,
        2
      ),
      LUCK,
      has(
        'Contact Patron',
        'It always has Contact Other Plane ready, and casts it once between two long rests without a slot and without fail. Ruled by hand.',
        undefined,
        9
      ),
      RESILIENCE,
      ARCANUM,
      has(
        'Hurl Through Hell',
        'Once on each of its turns, as it hits with an attack, it can hurl the creature through the lower planes, once between two long rests: it takes 8d10 psychic damage on a charisma saving throw failed, and is incapacitated until the end of the next turn of the warlock. Ruled by hand.',
        undefined,
        14
      ),
    ],
    '5.1': [
      HELLISH,
      has(
        'Infernal Legacy',
        'It knows Thaumaturgy, and from levels 3 and 5 it casts Hellish Rebuke and Darkness once between two long rests without a slot.'
      ),
      PACT_MAGIC,
      INVOKES(2),
      has(
        TOME,
        'Its book of shadows holds three cantrips of any list, which it knows. Already counted in.',
        undefined,
        3
      ),
      LUCK,
      RESILIENCE,
      ARCANUM,
      has(
        'Hurl Through Hell',
        'As it hits with an attack it can hurl the creature through the lower planes, once between two long rests: it is gone until the end of the next turn of the warlock, and takes 10d10 psychic damage unless it is a fiend. Ruled by hand.',
        undefined,
        14
      ),
      has(
        'Eldritch Master',
        'Once between two long rests it can spend a minute to get back all its spell slots. Ruled by hand.',
        undefined,
        20
      ),
    ],
  },
  casting: {
    role: 'warlock',
    ability: CHA,
    given: (level, edition) =>
      edition === '5.2.1'
        ? FIEND.filter(([, from]) => level >= from).map(([spell]) => ({ spell, level: 0, isExtra: true }))
        : [],
    wider: (edition) => (edition === '5.1' ? FIEND_OLDER : []),
    after: (ready, level, rank, spells, edition) => {
      if (edition !== '5.1' || level < 3) return [...ready];
      const more = [...ready];
      for (let at = 0; at < 3; at++) {
        const known = new Set(more.map(({ spell }) => spell));
        const one = firstRanked(
          spells.filter((spell) => spell.level === 0 && !known.has(spell.id)),
          rank,
          ({ id }) => id
        );
        if (one) more.push({ spell: one.id, level: 0, isExtra: true });
      }
      return more;
    },
  },
  options: {
    countAt: invocationsAt,
    from: (level, edition, chosen, ready) =>
      INVOCATIONS[edition]
        .filter(({ from = 1 }) => level >= from)
        .filter(({ needs }) => !needs || chosen.includes(needs) || ready.some(({ spell }) => spell === needs))
        .map(({ name }) => name),
  },
  make: warlock,
};

function warlock(numbers: Numbers): Made {
  const { level, edition, mod, skill, options } = numbers;
  const newer = edition === '5.2.1';
  const taught = INVOCATIONS[edition].filter(({ name }) => options.includes(name));
  const cast = castingOf(numbers, CHA);
  const spells = {
    ...cast,
    spells: [...cast.spells, ...taught.flatMap(({ casts }) => (casts ? [casts] : []))],
  };
  const dagger = weapon(
    'Dagger',
    ['1d4', 'piercing'],
    { mod: mod[DEX], skill, by: 'dex' },
    { reach: 5, range: [20, 60] }
  );
  const blade = weapon(
    'Pact Blade',
    ['1d8', 'slashing'],
    { mod: mod[CHA], skill, by: 'cha' },
    { reach: 5 },
    { magical: true }
  );
  const blessing: CreatureTrait = {
    name: BLESSING,
    text: BLESSING_TEXT[edition],
    does: 'feedsOnKill',
    heals: Math.max(1, mod[CHA] + level),
  };
  const bladed = options.includes(BLADE);
  const times = options.includes('Devouring Blade') ? 3 : options.includes(THIRSTING) ? 2 : 1;
  const many: CreatureAction = {
    kind: 'multi',
    name: times === 3 ? 'Two Extra Attacks' : 'Extra Attack',
    text: times === 3 ? 'It attacks three times with one action.' : EXTRA_ATTACK_TEXT,
    steps: [{ times, of: [blade.name] }],
  };
  return {
    ac: (level >= 3 ? 12 : 11) + mod[DEX],
    tags: [ARMOURED, ...(level >= 3 ? [IN_STUDDED] : [])],
    skills: {
      arcana: mod[INT] + skill,
      deception: mod[CHA] + skill,
      insight: mod[WIS] + skill,
      ...(newer ? { religion: mod[INT] + skill } : { intimidation: mod[CHA] + skill }),
    },
    actions: [...(bladed && times > 1 ? [many] : []), ...(bladed ? [blade] : []), dagger, spells],
    traits: [
      ...(level >= (newer ? 3 : 1) ? [blessing] : []),
      ...taught.map(({ name, text, trait }) => ({ name, text, ...trait })),
    ],
  };
}

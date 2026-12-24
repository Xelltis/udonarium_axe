import {
  CHA,
  CON,
  DEX,
  has,
  ifPicked,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  STR,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ELDRITCH_SMITE, HURL_THROUGH_HELL, LIFEDRINKER } from '@axe/domain/rules5e/after-hit-spells';
import { armedWith } from '@axe/domain/rules5e/arming';
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import type { Art, ArtAsked } from '@axe/domain/rules5e/arts';
import { familiarBent, FIND_FAMILIAR, PACT_FORMS } from '@axe/domain/rules5e/familiar-forms';
import { castOfFeature } from '@axe/domain/rules5e/feature-spells';
import { HIT_DICE } from '@axe/domain/rules5e/hit-dice';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { PACT_BLADE, withPactOf } from '@axe/domain/rules5e/pact-arms';
import { pactDeeds } from '@axe/domain/rules5e/pact-deeds';
import { type Practised, skillsOf } from '@axe/domain/rules5e/proficiencies';
import { FEATS } from '@axe/domain/rules5e/roles/feats';
import { EXTRA_ATTACK_TEXT } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type {
  Creature,
  CreatureAction,
  CreatureTrait,
  DamageKind,
  RulesEdition,
  SmallAction,
  Spell,
  SpellBent,
  SpellKnown,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';

const BLAST = 'eldritch-blast';
const BLADE = 'Pact of the Blade';
const CHAIN = 'Pact of the Chain';
const TOME = 'Pact of the Tome';
const INVESTMENT = 'Investment of the Chain Master';
const SECRETS = 'Book of Ancient Secrets';
const LIFE = 'Lifedrinker';
const PROTECTORS = 'Gift of the Protectors';
const THIRSTING = 'Thirsting Blade';
const BEGUILING = 'Beguiling Influence';
const DEPTHS = 'Gift of the Depths';
const LESSONS = 'Lessons of the First Ones';
/** The choice of the boon of its pact by the older rules, the book of shadows where nothing is said. */
const PACT = 'pact-boon';
/** What the rituals its book of ancient secrets holds from the first are chosen as. */
const SECRET_RITUALS = 'secret-ritual';
const PACT_NAMES: Readonly<Record<string, string>> = { tome: TOME, chain: CHAIN, blade: BLADE };
/** The rounds of a day, for what lasts till something ends it. */
const A_DAY = 14_400;

/** Something a warlock is taught by its patron, with what it has to be or to know first. */
interface Invocation {
  name: string;
  text: string;
  /** The level it is to be had from. */
  from?: number;
  /** Another it has to have first, or the cantrip it has to know. */
  needs?: string;
  /** Which cantrips of its own it is taken for one of, each time for another. */
  asks?: (cantrip: Spell) => boolean;
  /** The spell it lets its warlock cast. */
  casts?: SpellKnown;
  /** What it lets its warlock do with an action besides, and with a bonus action. */
  does?: readonly SmallAction[];
  quickly?: readonly SmallAction[];
  trait?: Partial<CreatureTrait>;
  /** The senses it gives. */
  senses?: Creature['senses'];
}

const ITSELF = ' on itself';
const atWill = (spell: string, name: string, on = ''): Pick<Invocation, 'text' | 'casts'> => ({
  text: `It casts ${name}${on} without a slot, as often as it likes.`,
  casts: { spell, ...(on === ITSELF ? { as: { on: 'self' } } : {}) },
});
const onceWith = (spell: string, name: string, slot: number): Pick<Invocation, 'text' | 'casts'> => ({
  text: `It casts ${name} with one of its slots, once between two long rests.`,
  casts: { spell, slot, perDay: 1 },
});
const ahead = (spell: string, name: string): Pick<Invocation, 'text' | 'casts'> => ({
  text: `It casts ${name} on itself without a slot, and has done so before a fight.`,
  casts: { spell, ahead: true },
});

const AGONIZING = 'Agonizing Blast';
const SPEAR = 'Eldritch Spear';
const REPELLING = 'Repelling Blast';
/** What the cantrips are like that each of those is taken for one of by the newer rules. */
const strikes = ({ kind }: Spell): boolean => kind === 'attack';
const harms = (spell: Spell): boolean => strikes(spell) || spell.fail?.damage !== undefined;
const carries = (spell: Spell): boolean => harms(spell) && (spell.range ?? 0) >= 10;
const SIGHT: Invocation = {
  name: "Devil's Sight",
  text: 'It sees in darkness, magical or not, out to 120 feet.',
  senses: { darkSight: 120 },
};
const GAZE = 'Gaze of Two Minds';
const GAZING: SmallAction = {
  kind: 'gives',
  name: GAZE,
  text: 'It touches a willing humanoid and perceives through its senses until the end of its next turn, blinded and deafened to its own surroundings.',
  on: 'others',
  only: ['humanoid'],
  range: 5,
  through: 'senses',
  gives: { conditions: ['blinded', 'deafened'], until: 'sourceEnd' },
};
const GAZING_WELL: SmallAction = {
  kind: 'gives',
  name: GAZE,
  text: 'It touches a willing creature and perceives through its senses until the end of its next turn.',
  on: 'others',
  range: 5,
  through: 'spells',
  gives: { until: 'sourceEnd' },
};
const GAZING_ON: SmallAction = {
  kind: 'keeps',
  name: `${GAZE} (Extend)`,
  text: 'It goes on perceiving through the senses of the creature it touched until the end of its next turn, while both are on the same plane.',
  of: GAZE,
};

const OLDER: readonly Invocation[] = [
  {
    name: AGONIZING,
    text: 'Adds its charisma modifier to the damage of each beam of Eldritch Blast.',
    needs: BLAST,
    trait: { does: 'agonizing' },
  },
  { name: 'Armor of Shadows', ...ahead('mage-armor', 'Mage Armor') },
  { name: 'Ascendant Step', from: 9, ...atWill('levitate', 'Levitate', ITSELF) },
  { name: 'Beast Speech', ...atWill('speak-with-animals', 'Speak with Animals') },
  { name: BEGUILING, text: 'Proficient in deception and persuasion. Already counted in.' },
  { name: 'Bewitching Whispers', from: 7, ...onceWith('compulsion', 'Compulsion', 4) },
  {
    name: 'Chains of Carceri',
    from: 15,
    needs: CHAIN,
    text: 'It casts Hold Monster at a celestial, a fiend or an elemental without a slot or any material, as often as it likes, but at the same creature once between two long rests.',
    casts: {
      spell: 'hold-monster',
      as: { only: ['celestial', 'fiend', 'elemental'], inures: { after: 'over' }, material: undefined },
    },
  },
  {
    name: SECRETS,
    from: 3,
    needs: TOME,
    text: 'Its book holds two rituals of the first level of any list, which it casts as rituals alone, and those it copies into it off scrolls, of up to half its level. It casts those of its own spells so that may be.',
  },
  SIGHT,
  { name: 'Dreadful Word', from: 7, ...onceWith('confusion', 'Confusion', 4) },
  { name: 'Eldritch Sight', ...atWill('detect-magic', 'Detect Magic') },
  { name: SPEAR, text: 'Its Eldritch Blast reaches 300 feet.', needs: BLAST },
  { name: 'Eyes of the Rune Keeper', text: 'It reads all writing.' },
  { name: 'Fiendish Vigor', ...ahead('false-life', 'False Life') },
  {
    name: GAZE,
    text: 'With an action it can touch a willing humanoid and perceive through its senses until the end of its next turn, blinded and deafened to its own surroundings, and with its action go on doing so while both are on the same plane.',
    does: [GAZING, GAZING_ON],
  },
  {
    name: LIFE,
    from: 12,
    needs: BLADE,
    text: 'A creature it hits with its pact weapon takes as much necrotic damage more as its charisma modifier, and at least 1.',
  },
  { name: 'Mask of Many Faces', ...atWill('disguise-self', 'Disguise Self') },
  { name: 'Master of Myriad Forms', from: 15, ...atWill('alter-self', 'Alter Self') },
  { name: 'Minions of Chaos', from: 9, ...onceWith('conjure-elemental', 'Conjure Elemental', 5) },
  { name: 'Mire the Mind', from: 5, ...onceWith('slow', 'Slow', 3) },
  { name: 'Misty Visions', ...atWill('silent-image', 'Silent Image') },
  {
    name: 'One with Shadows',
    from: 5,
    text: 'In dim light or darkness it can use its action to be invisible until it moves, or takes an action or a reaction.',
    does: [
      {
        kind: 'gives',
        name: 'One with Shadows',
        text: 'In dim light or darkness it becomes invisible until it moves, or takes an action or a reaction.',
        unlit: true,
        gives: { conditions: ['invisible'], endsOnAct: 'stirs' },
        lasts: A_DAY,
      },
    ],
  },
  { name: 'Otherworldly Leap', from: 9, ...atWill('jump', 'Jump', ITSELF) },
  {
    name: REPELLING,
    text: 'It can push a creature it hits with Eldritch Blast up to 10 feet straight away from it.',
    needs: BLAST,
  },
  { name: 'Sculptor of Flesh', from: 7, ...onceWith('polymorph', 'Polymorph', 4) },
  { name: 'Sign of Ill Omen', from: 5, ...onceWith('bestow-curse', 'Bestow Curse', 3) },
  { name: 'Thief of Five Fates', ...onceWith('bane', 'Bane', 1) },
  { name: THIRSTING, from: 5, needs: BLADE, text: 'It attacks twice with its pact weapon with one action.' },
  { name: 'Visions of Distant Realms', from: 15, ...atWill('arcane-eye', 'Arcane Eye') },
  {
    name: 'Voice of the Chain Master',
    from: 3,
    needs: CHAIN,
    text: 'It speaks with its familiar and perceives through its senses however far off that is, while both are on the same plane.',
    trait: { does: 'chainVoice' },
  },
  { name: 'Whispers of the Grave', from: 9, ...atWill('speak-with-dead', 'Speak with Dead') },
  {
    name: 'Witch Sight',
    from: 15,
    text: `It sees the true form of any shapechanger, or creature hidden by illusion or transmutation magic, within 30 feet and in its line of sight.`,
    senses: { trueForms: 30 },
  },
];

const NEWER: readonly Invocation[] = [
  {
    name: AGONIZING,
    from: 2,
    text: 'Adds its charisma modifier to the damage of a warlock cantrip it took this for. It can be taught this again for another.',
    asks: harms,
    trait: { does: 'agonizing' },
  },
  { name: 'Armor of Shadows', ...ahead('mage-armor', 'Mage Armor') },
  { name: 'Ascendant Step', from: 5, ...atWill('levitate', 'Levitate', ITSELF) },
  { ...SIGHT, from: 2 },
  {
    name: 'Devouring Blade',
    from: 12,
    needs: THIRSTING,
    text: 'It attacks three times with its pact weapon with one action.',
  },
  {
    name: 'Eldritch Mind',
    text: 'Advantage on constitution saving throws to keep concentrating.',
    trait: { does: 'holdsWell' },
  },
  {
    name: 'Eldritch Smite',
    from: 5,
    needs: BLADE,
    text: 'Once a turn, as it hits a creature with its pact weapon, it can spend a slot to deal 1d8 force damage more, 1d8 more for each level of the slot, and knock the creature prone if it is huge or smaller.',
    casts: { spell: ELDRITCH_SMITE, slot: 1, ofPact: true },
  },
  {
    name: SPEAR,
    from: 2,
    text: 'A warlock cantrip it took this for reaches 30 feet further for each of its levels. It can be taught this again for another.',
    asks: carries,
  },
  {
    name: 'Fiendish Vigor',
    from: 2,
    text: 'It casts False Life on itself without a slot, as often as it likes and before a fight, and gains 12 temporary hit points by it, the most the dice allow.',
    casts: { spell: 'false-life', ahead: true, as: { gives: { tempHp: '12' } } },
  },
  {
    name: GAZE,
    from: 5,
    text: 'As a bonus action it can touch a willing creature and perceive through its senses until the end of its next turn, and as a bonus action go on doing so while both are on the same plane. Within 60 feet of that creature it can cast its spells as if it were in that space.',
    quickly: [GAZING_WELL, GAZING_ON],
  },
  {
    name: DEPTHS,
    from: 5,
    text: 'It breathes water, swims as fast as it walks, and casts Water Breathing once between two long rests without a slot.',
    casts: { spell: 'water-breathing', perDay: 1 },
    trait: { does: 'amphibious' },
  },
  {
    name: PROTECTORS,
    from: 9,
    needs: TOME,
    text: 'Its book has room for as many names as its charisma modifier. Once between two long rests, one of those in it who would drop to 0 hit points without being killed outright drops to 1 instead.',
  },
  {
    name: INVESTMENT,
    from: 5,
    needs: CHAIN,
    text: 'Its familiar flies 40 feet, or swims 40 feet where it flies as fast already, asks saving throws of its spell save difficulty, and can deal necrotic or radiant damage in place of bludgeoning, piercing or slashing. It can have it attack as a bonus action, and grant it resistance against damage it takes with a reaction.',
    trait: { does: 'bidsQuickly' },
  },
  {
    name: LESSONS,
    from: 2,
    text: 'It has one more feat of those a past gives, told of besides. It can be taught this again for another.',
  },
  {
    name: LIFE,
    from: 9,
    needs: BLADE,
    text: 'Once a turn, in its own or in anybody else’s, a creature it hits with its pact weapon takes 1d6 necrotic, psychic or radiant damage more, and it can spend a hit die to regain what that rolls + its constitution modifier in hit points.',
    trait: {
      does: 'oncePerTurnBlow',
      hit: { damage: [{ dice: '1d6', type: ['necrotic', 'psychic', 'radiant'], creature: true }] },
      anyTurn: true,
      onlyIf: { with: [PACT_BLADE] },
    },
  },
  { name: 'Mask of Many Faces', from: 2, ...atWill('disguise-self', 'Disguise Self') },
  { name: 'Master of Myriad Forms', from: 5, ...atWill('alter-self', 'Alter Self') },
  { name: 'Misty Visions', from: 2, ...atWill('silent-image', 'Silent Image') },
  {
    name: 'One with Shadows',
    from: 5,
    text: 'It casts Invisibility on itself without a slot, as often as it likes, while it is in dim light or darkness.',
    casts: { spell: 'invisibility', as: { on: 'self' }, unlit: true },
  },
  { name: 'Otherworldly Leap', from: 2, ...atWill('jump', 'Jump', ITSELF) },
  {
    name: BLADE,
    text: 'It conjures a pact weapon, or bonds with a magic one, which it is proficient with, strikes with by its charisma where that is better, casts its spells by, and which can deal necrotic, psychic or radiant damage in place of its own. The bond ends once that is more than 5 feet away for a minute.',
  },
  {
    name: CHAIN,
    text: 'It casts Find Familiar as an action without a slot, and its familiar can take more forms than others. As it takes the Attack action, it can forgo one of its own attacks to have its familiar make one with its reaction.',
    trait: { does: 'bidsFamiliar' },
  },
  {
    name: TOME,
    text: 'Its book of shadows holds three cantrips and two rituals of the first level of any list, which it has ready as spells of its own. As it finishes a rest it can have others in it.',
  },
  {
    name: REPELLING,
    from: 2,
    text: 'It can push a creature that is large or smaller up to 10 feet straight away from it as it hits it with a warlock cantrip it took this for. It can be taught this again for another.',
    asks: strikes,
  },
  { name: THIRSTING, from: 5, needs: BLADE, text: 'It attacks twice with its pact weapon with one action.' },
  { name: 'Visions of Distant Realms', from: 9, ...atWill('arcane-eye', 'Arcane Eye') },
  { name: 'Whispers of the Grave', from: 7, ...atWill('speak-with-dead', 'Speak with Dead') },
  { name: 'Witch Sight', from: 15, text: 'It has truesight out to 30 feet.', senses: { truesight: 30 } },
];

const INVOCATIONS: Readonly<Record<RulesEdition, readonly Invocation[]>> = { '5.1': OLDER, '5.2.1': NEWER };

/** Those a warlock may be taught as it is, one for each cantrip or feat it may be for, its blast before the others. */
function invocationsOpen({ level, edition, chosen, known, feats, picks }: ArtAsked): Art[] {
  const knows = (id: string): boolean => known.some((spell) => spell.id === id);
  const isBound = (pact: string): boolean =>
    chosen.some(({ name }) => name === pact) || (edition === '5.1' && PACT_NAMES[picks[PACT] ?? ''] === pact);
  const cantrips = known
    .filter((spell) => spell.level === 0 && spell.classes?.includes('warlock'))
    .sort((a, b) => Number(b.id === BLAST) - Number(a.id === BLAST));
  const lessons = FEATS[edition].filter(
    ({ id, kind, repeats }) => kind === 'origin' && (repeats || !feats.includes(id))
  );
  return INVOCATIONS[edition].flatMap(({ name, from = 1, needs, asks }): Art[] => {
    if (level < from || (needs !== undefined && !isBound(needs) && !knows(needs))) return [];
    if (name === LESSONS) return lessons.map(({ id }) => ({ name, of: id }));
    return asks ? cantrips.filter(asks).map(({ id }) => ({ name, of: id })) : [{ name }];
  });
}

/** Whether another of those a warlock was taught rests on one of them, which it cannot be taught another for then. */
function bearsOthers({ name }: Art, chosen: readonly Art[], edition: RulesEdition): boolean {
  return chosen.some((other) =>
    INVOCATIONS[edition].some((one) => one.name === other.name && one.needs === name && other.name !== name)
  );
}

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
    'When it brings a foe down to 0 hit points it gains as many temporary hit points as its charisma modifier + its level, and as many when somebody else brings down one within 10 feet of it.',
  '5.1':
    'When it brings a foe down to 0 hit points it gains as many temporary hit points as its charisma modifier + its level.',
};
const LUCK = (text: string, uses: (charm: number) => Partial<CreatureTrait>) =>
  has("Dark One's Own Luck", text, undefined, 6, {
    scale: (_, mod) => ({ ...uses(mod[CHA]), mends: [{ tests: ['check', 'save'], how: 'add', dice: '1d10' }] }),
  });
const RESILIENCE = (text: string) => has('Fiendish Resilience', text, undefined, 10);
/** The choice of the kind of damage it resists by that, cold where nothing is said. */
const RESISTED = 'fiendish-resilience';
const RESISTIBLE: readonly DamageKind[] = ['cold', ...DAMAGE_KINDS.filter((kind) => kind !== 'cold')];
const ARCANUM = has(
  'Mystic Arcanum',
  'It casts one spell each of levels 6, 7, 8 and 9, learnt at levels 11, 13, 15 and 17, once between two long rests without a slot.',
  undefined,
  11
);
const CUNNING = 'Magical Cunning';
const CUNNING_TEXT =
  'Once between two long rests it can spend a minute to get back up to half its spell slots, rounded up.';
const MASTER = 'Eldritch Master';
const MASTER_TEXT = 'Once between two long rests it can spend a minute to get back all its spell slots.';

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
      people: 'tiefling-infernal',
      past: 'acolyte',
      spread: [CHA, CON, DEX, WIS, INT, STR],
    },
    '5.1': {
      people: 'tiefling',
      past: 'own',
      spread: [CHA, CON, DEX, WIS, INT, STR],
      firsts: { 'past-skills': ['insight', 'intimidation'] },
    },
  },
  features: {
    '5.2.1': [
      INVOKES(1),
      PACT_MAGIC,
      has(CUNNING, CUNNING_TEXT, undefined, 2),
      LUCK(
        'When it makes an ability check or a saving throw it can add 1d10 to it, after it sees the roll, once for each roll and as often between two long rests as its charisma modifier.',
        (charm) => ({ perDay: Math.max(1, charm) })
      ),
      has(
        'Contact Patron',
        'It always has Contact Other Plane ready, and casts it once between two long rests without a slot and without fail.',
        undefined,
        9
      ),
      RESILIENCE(
        'At the end of a rest it chooses one kind of damage but force to have resistance to, until it chooses another. Already counted in.'
      ),
      ARCANUM,
      has(
        'Hurl Through Hell',
        'Once a turn, as it hits with an attack, it can hurl the creature through the lower planes, once between two long rests: it takes 8d10 psychic damage on a charisma saving throw failed, and is gone and incapacitated until the end of the next turn of the warlock. A spell slot gives back its use.',
        undefined,
        14
      ),
      has(MASTER, 'Its Magical Cunning gives it back all its spell slots.', undefined, 20),
    ],
    '5.1': [
      PACT_MAGIC,
      INVOKES(2),
      ifPicked(
        PACT,
        'tome',
        has(
          TOME,
          'Its book of shadows holds three cantrips of any list, which it knows. Already counted in.',
          undefined,
          3
        )
      ),
      ifPicked(
        PACT,
        'chain',
        has(
          CHAIN,
          'It knows Find Familiar and can cast it as a ritual, and its familiar can take more forms than others. As it takes the Attack action, it can forgo one of its own attacks to have its familiar make one with its reaction.',
          'bidsFamiliar',
          3
        )
      ),
      ifPicked(
        PACT,
        'blade',
        has(
          BLADE,
          'It creates a magical pact weapon in the form of any melee weapon, which it is proficient with, or has a magic weapon be that by a ritual of an hour. It is gone once it is more than 5 feet away for a minute.',
          undefined,
          3
        )
      ),
      LUCK(
        'When it makes an ability check or a saving throw it can add 1d10 to it, after it sees the roll, once between two rests.',
        () => ({ perDay: 1, shortRest: true })
      ),
      RESILIENCE(
        'At the end of a rest it chooses one kind of damage to have resistance to, but for that of magical or silver weapons, until it chooses another. Already counted in.'
      ),
      ARCANUM,
      has(
        'Hurl Through Hell',
        'As it hits with an attack it can hurl the creature through the lower planes, once between two long rests: it is gone until the end of the next turn of the warlock, and takes 10d10 psychic damage as it comes back unless it is a fiend.',
        undefined,
        14
      ),
      has(MASTER, MASTER_TEXT, undefined, 20),
    ],
  },
  casting: {
    role: 'warlock',
    ability: CHA,
    given: (level, edition, picks) =>
      edition === '5.2.1'
        ? [
            ...FIEND.filter(([, from]) => level >= from).map(([spell]) => ({ spell, level: 0, isExtra: true })),
            ...(level >= 9
              ? [{ spell: 'contact-other-plane', level: 0, isExtra: true, isFree: true, isSure: true }]
              : []),
          ]
        : level >= 3 && picks[PACT] === 'chain'
          ? [{ spell: FIND_FAMILIAR, level: 1, isExtra: true }]
          : [],
    wider: (edition) => (edition === '5.1' ? FIEND_OLDER : []),
    extraAt: (edition, picks) =>
      edition === '5.1' && (picks[PACT] ?? 'tome') === 'tome'
        ? { 3: { sort: 'tome', count: 3, isCantrip: true } }
        : undefined,
  },
  choices: [
    { id: PACT, from: 3, edition: '5.1', of: Object.keys(PACT_NAMES) },
    {
      id: RESISTED,
      from: 10,
      edition: '5.2.1',
      of: RESISTIBLE.filter((kind) => kind !== 'force'),
      again: 'shortRest',
    },
    { id: RESISTED, from: 10, edition: '5.1', of: RESISTIBLE, again: 'shortRest' },
    ...armsChoices('Warlock'),
  ],
  arts: {
    id: 'invocation',
    names: (edition) => INVOCATIONS[edition].map(({ name }) => name),
    countAt: invocationsAt,
    open: invocationsOpen,
    trades: { '5.1': 'better', '5.2.1': 'better' },
    bears: bearsOthers,
    featOf: ({ name, of }) => (name === LESSONS ? of : undefined),
  },
  make: warlock,
};

/** The spell that calls a familiar as a warlock with one for its pact casts it, in one of the forms that lets it take. */
function asBound(one: SpellKnown, { edition, book }: Numbers): SpellKnown {
  return { ...one, asRitual: true, as: familiarBent(book, { forms: PACT_FORMS[edition] }) };
}

/** What a warlock by the newer rules casts to have a familiar for its pact: with an action, and no slot. */
function bindsFamiliar(numbers: Numbers, dc: number): SpellKnown {
  const { book, arts } = numbers;
  const made = arts.some(({ name }) => name === INVESTMENT) ? { made: { dc } } : {};
  return { spell: FIND_FAMILIAR, as: familiarBent(book, { forms: PACT_FORMS['5.2.1'], quickly: true, ...made }) };
}

/** A cantrip of a warlock as what it was taught makes it: reaching farther, and pushing those it hits. */
function cantripAs(one: SpellKnown, { arts, book, level, edition }: Numbers): SpellKnown {
  const newer = edition === '5.2.1';
  const isTaught = (name: string): boolean => arts.some((art) => art.name === name && (art.of ?? BLAST) === one.spell);
  const spell = book.find(({ id }) => id === one.spell);
  if (!spell) return one;
  const pushes = { feet: 10, ...(newer ? { noLarger: 'large' as const } : {}) };
  const as: SpellBent = {
    ...(isTaught(SPEAR) ? { range: newer ? (spell.range ?? 0) + 30 * level : 300 } : {}),
    ...(isTaught(REPELLING) ? { hit: { ...spell.hit, pushes } } : {}),
  };
  return Object.keys(as).length > 0 ? { ...one, as } : one;
}

/** The rituals the book of shadows of a warlock holds before any others, by the newer rules. */
const RITUALS_FIRST: readonly string[] = ['detect-magic', 'find-familiar'];

/** The first of the spells of any list its book may hold that a warlock does not know already, as a seed puts them. */
function drawnInto({ rank }: Numbers, open: readonly Spell[], known: readonly SpellKnown[], count: number): string[] {
  return open
    .map(({ id }) => id)
    .filter((id) => !known.some(({ spell }) => spell === id))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, count);
}

/** The rituals of the first level a book may hold. */
function ritualsIn({ book }: Numbers): Spell[] {
  return book.filter(({ level, ritual }) => level === 1 && ritual);
}

/** What the book of shadows of a warlock of the newer rules has ready for it, and how it may have others in it. */
function shadowsOf(numbers: Numbers, known: readonly SpellKnown[]): Pick<SpellsAction, 'spells' | 'changes'> {
  const all = numbers.book.filter(({ level }) => level === 0);
  const rituals = ritualsIn(numbers);
  const cantrips = drawnInto(numbers, all, known, 3);
  const first = rituals.filter(({ id }) => RITUALS_FIRST.includes(id));
  const drawn = [...drawnInto(numbers, first, known, 2), ...drawnInto(numbers, rituals, known, 4)];
  const held = [...new Set(drawn)].slice(0, 2);
  const after = 'rest' as const;
  const idsOf = (spells: readonly Spell[]): string[] => spells.map(({ id }) => id);
  return {
    spells: [
      ...cantrips.map((spell) => ({ spell, of: 'warlock' })),
      ...held.map((spell) => ({ spell, slot: 1, of: 'warlock' })),
    ],
    changes: [
      { by: 'bookCantrips' as const, gone: cantrips, come: idsOf(all), after },
      { by: 'bookRituals' as const, gone: held, come: idsOf(rituals), after },
    ],
  };
}

/** The minute's rite that gives a warlock of a level its slots back, half of them or all, where it has one. */
function ritesAt(level: number, edition: RulesEdition): SmallAction[] {
  const rite = { kind: 'regains' as const, seconds: 60, perDay: 1 };
  if (edition === '5.1') return level >= 20 ? [{ ...rite, name: MASTER, text: MASTER_TEXT }] : [];
  return level >= 2 ? [{ ...rite, name: CUNNING, text: CUNNING_TEXT, ...(level >= 20 ? {} : { slotsBack: 0.5 }) }] : [];
}

/** What a warlock of the invocation that beguiles is proficient with. */
function beguiling({ practised }: Numbers): Practised {
  return { deception: 1, persuasion: 1, ...practised };
}

/** What a warlock is armed with, for its other callings to make something of before the weapon of its pact is among that. */
const asIs = <T>(armed: T): T => armed;

function warlock(numbers: Numbers): Made {
  const { level, edition, mod, skill, arts, made, walk } = numbers;
  const newer = edition === '5.2.1';
  const options = arts.map(({ name }) => name);
  const taught = INVOCATIONS[edition].filter(({ name }) => options.includes(name));
  const senses = Object.assign({}, ...taught.map((one) => one.senses ?? {})) as NonNullable<Creature['senses']>;
  const cast = castingOf(numbers, CHA);
  const isBound = !newer && level >= 3 && numbers.picks[PACT] === 'chain';
  const own = cast.spells.map((one) => {
    return isBound && one.spell === FIND_FAMILIAR ? asBound(one, numbers) : cantripAs(one, numbers);
  });
  const bound = newer && options.includes(CHAIN) ? [bindsFamiliar(numbers, 8 + skill + mod[CHA])] : [];
  const shadows = newer && options.includes(TOME) ? shadowsOf(numbers, own) : undefined;
  const bookOfSecrets = arts.find(({ name }) => name === SECRETS);
  const rituals = ritualsIn(numbers);
  const secrets =
    bookOfSecrets &&
    made.makeSome(
      { id: SECRET_RITUALS, from: bookOfSecrets.at, of: rituals.map(({ id }) => id), are: 'spells' },
      2,
      drawnInto(numbers, rituals, own, rituals.length)
    );
  const spells: SpellsAction = {
    ...cast,
    spells: [...own, ...(shadows?.spells ?? []), ...taught.flatMap(({ casts }) => (casts ? [casts] : [])), ...bound],
    ...(shadows ? { changes: shadows.changes } : {}),
    ...(secrets
      ? {
          rituals: { own: true, book: secrets },
          inscribes: { of: 'rituals', top: Math.ceil(level / 2), holds: secrets },
        }
      : {}),
  };
  const meantFor = ({ name, needs }: Invocation): string[] => {
    if (needs === BLAST) return [BLAST];
    return name === LESSONS ? [] : arts.flatMap((art) => (art.name === name && art.of !== undefined ? [art.of] : []));
  };
  const does = taught.flatMap((one) => one.does ?? []);
  const quickly = taught.flatMap((one) => one.quickly ?? []);
  const resisted = numbers.picks[RESISTED] as DamageKind | undefined;
  const bladed = newer ? options.includes(BLADE) : level >= 3 && numbers.picks[PACT] === 'blade';
  const armed = armedWith(numbers, {
    trained: trainedOf('Warlock', numbers),
    pack: kitOf('Warlock', numbers),
    ...(bladed ? { pact: { edition } } : {}),
  });
  const pactOnes = bladed ? pactDeeds(edition) : { actions: [], bonus: [] };
  const blessing: CreatureTrait = {
    name: BLESSING,
    text: BLESSING_TEXT[edition],
    does: 'feedsOnKill',
    heals: Math.max(1, mod[CHA] + level),
    ...(newer ? { feedsNear: 10 } : {}),
  };
  const pact = Math.max(1, ...Object.keys(numbers.slots).map(Number));
  const hurls = castOfFeature('Hurl Through Hell', HURL_THROUGH_HELL, {
    perDay: 1,
    ...(newer ? { restoredBySlot: pact } : {}),
  });
  const feeds = castOfFeature(LIFE, LIFEDRINKER, { pool: HIT_DICE, perDay: numbers.whole ?? level, ability: 'con' });
  const times = options.includes('Devouring Blade') ? 3 : options.includes(THIRSTING) ? 2 : 1;
  const many: CreatureAction = {
    kind: 'multi',
    name: times === 3 ? 'Two Extra Attacks' : 'Extra Attack',
    text: times === 3 ? 'It attacks three times with one action.' : EXTRA_ATTACK_TEXT,
    steps: [{ times, of: [PACT_BLADE] }],
    attackAction: true,
  };
  const drains: Partial<CreatureTrait> = {
    does: 'everyBlow',
    hit: { damage: [{ dice: `${Math.max(1, mod[CHA])}`, type: 'necrotic', creature: true }] },
    onlyIf: { with: [PACT_BLADE] },
  };
  const { arms, actions, bonus } = (numbers.isMixed ? asIs : withPactOf)({
    arms: armed.arms,
    actions: [
      ...(bladed && times > 1 ? [many] : []),
      ...armed.blows,
      spells,
      ...does,
      ...pactOnes.actions,
      ...ritesAt(level, edition),
    ],
    bonus: [
      ...(newer && options.includes(LIFE) ? [feeds] : []),
      ...pactOnes.bonus,
      ...quickly,
      ...(level >= 14 ? [hurls] : []),
      ...armed.other,
    ],
  });
  return {
    trainedIn: armourTrainingOf('Warlock', numbers),
    ...(options.includes(DEPTHS) ? { speed: { walk, swim: walk } } : {}),
    ...(resisted && newer ? { resists: [resisted] } : resisted ? { withstands: [resisted] } : {}),
    skills: skillsOf(options.includes(BEGUILING) ? { ...numbers, practised: beguiling(numbers) } : numbers),
    arms,
    actions,
    bonus,
    traits: [
      ...(level >= (newer ? 3 : 1) ? [blessing] : []),
      ...taught.map((one) => {
        const { name, text, trait } = one;
        const cantrips = meantFor(one);
        return {
          name,
          text,
          ...trait,
          ...(!newer && name === LIFE ? drains : {}),
          ...(cantrips.length > 0 ? { cantrips } : {}),
          ...(name === PROTECTORS ? { keepsNamed: Math.max(1, mod[CHA]) } : {}),
        };
      }),
    ],
    ...(Object.keys(senses).length > 0 ? { senses } : {}),
  };
}

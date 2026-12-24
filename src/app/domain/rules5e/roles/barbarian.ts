import {
  CHA,
  CON,
  DEX,
  type Feature,
  has,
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
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import { BARE_AC, isHeavy } from '@axe/domain/rules5e/gear-armour';
import { armsChoices, kitOf, masteredBy, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { FORCEFUL_BLOW } from '@axe/domain/rules5e/reckless';
import { EXTRA_ATTACK_TEXT, MASTERS_WEAPONS } from '@axe/domain/rules5e/roles/shared-features';
import type {
  BoonGiven,
  BrutalBlow,
  CreatureAction,
  Raging,
  RulesEdition,
  SaveAction,
  SmallAction,
} from '@axe/domain/rules5e/rules-data';

const RAGE = 'Rage';
const FRENZY = 'Frenzy';
const POUNCE = 'Instinctive Pounce';
const UNARMOURED = has(
  'Unarmored Defense',
  'While it wears no armor, its armor class is 10 + its dexterity modifier + its constitution modifier. Already counted in.'
);
const RECKLESS: Record<RulesEdition, Feature> = {
  '5.2.1': has(
    'Reckless Attack',
    'As it makes the first attack roll of its turn it can attack recklessly: its attacks with strength have advantage until the start of its next turn, and attacks against it have advantage as long.',
    'reckless',
    2,
    { onlyIf: { by: 'str' } }
  ),
  '5.1': has(
    'Reckless Attack',
    'As it makes the first attack of its turn it can attack recklessly: its attacks with strength from near have advantage that turn, and attacks against it have advantage until its next turn.',
    'reckless',
    2,
    { onlyIf: { by: 'str' } }
  ),
};
/** What a brutal strike does from a level on: the dice it deals more, how many things besides, and which. */
const brutally = (from: number, text: string, brutal: BrutalBlow): Feature =>
  has('Brutal Strike', text, undefined, from, { brutal });
const SENSES_DANGER: Record<RulesEdition, Feature> = {
  '5.2.1': has('Danger Sense', 'Advantage on dexterity saving throws while it can act.', 'dangerSense', 2),
  '5.1': has(
    'Danger Sense',
    'Advantage on dexterity saving throws against what it can see, while it can act and is neither blinded nor deafened.',
    'dangerSense',
    2
  ),
};
const FAST = has(
  'Fast Movement',
  'Its speed is 10 feet more while it wears no heavy armor. Already counted in.',
  undefined,
  5
);
const FERAL: Record<RulesEdition, Feature> = {
  '5.2.1': has('Feral Instinct', 'Advantage on initiative.', 'quickToAct', 7),
  '5.1': has(
    'Feral Instinct',
    'Advantage on initiative. Taken by surprise while not incapacitated, it acts as usual on its first turn if it enters its rage before anything else on it.',
    'quickToAct',
    7,
    { boon: { ragesFirst: true } }
  ),
};
/** What a rage may leave it of its hit points at the last, which the editions put apart. */
const relentless = (left: string, leaves: (level: number) => number): Feature =>
  has(
    'Relentless Rage',
    `If it drops to 0 hit points while raging and is not killed outright, it makes a constitution saving throw of difficulty 10, 5 more each time after the first until it rests, to have ${left} instead.`,
    undefined,
    11,
    {
      shortRest: true,
      scale: (level) => ({
        endures: { leaves: leaves(level), save: { ability: 'con', dc: 10, more: 5 }, raging: true },
      }),
    }
  );
const MINDLESS = has(
  'Mindless Rage',
  'It cannot be charmed or frightened while raging, and what of that it is under as its rage begins ends. Already counted in.',
  undefined,
  6
);
const MINDLESS_FOR_A_WHILE = has(
  'Mindless Rage',
  'It cannot be charmed or frightened while raging, and what of that it is under as its rage begins is suspended till the rage ends. Already counted in.',
  undefined,
  6
);
/** The dice a berserker of the newer rules adds to the first blow of a turn that hits while it rages. */
function frenzied(level: number): string {
  return `${2 + stepsAt(level, [9, 16])}d6`;
}

export const BARBARIAN: RoleSheet = {
  name: 'Barbarian',
  die: 12,
  saves: [STR, CON],
  main: [STR, CON, DEX, WIS],
  born: {
    '5.2.1': {
      people: 'orc',
      past: 'soldier',
      spread: [STR, CON, DEX, WIS, CHA, INT],
    },
    '5.1': {
      people: 'half-orc',
      past: 'own',
      spread: [STR, CON, DEX, WIS, CHA, INT],
      firsts: { 'past-skills': ['athletics', 'animal-handling'] },
    },
  },
  choices: armsChoices('Barbarian'),
  champion: {
    '5.2.1': { scores: [4, 0, 4, 0, 0, 0], most: 25 },
    '5.1': { scores: [4, 0, 4, 0, 0, 0], most: 24 },
  },
  features: {
    '5.2.1': [
      UNARMOURED,
      MASTERS_WEAPONS,
      RECKLESS['5.2.1'],
      SENSES_DANGER['5.2.1'],
      has(
        'Primal Knowledge',
        'Proficient in one skill more, already counted in. While raging it makes acrobatics, intimidation, perception, stealth and survival checks with strength where that serves it better.',
        undefined,
        3,
        {
          bySkill: {
            skills: ['acrobatics', 'intimidation', 'perception', 'stealth', 'survival'],
            ability: 'str',
            raging: true,
          },
        }
      ),
      has(
        'Frenzy',
        'Striking recklessly while raging, it deals the first creature it hits with a strength attack on each of its turns as many d6 more as its rage adds to its damage.',
        'oncePerTurnBlow',
        3,
        {
          with: RAGE,
          onlyIf: { by: 'str', reckless: true },
          compels: true,
          scale: (level) => ({ hit: { damage: [{ dice: frenzied(level), type: 'same' }] } }),
        }
      ),
      FAST,
      MINDLESS,
      FERAL['5.2.1'],
      has(POUNCE, 'As it enters its rage it can move up to half its speed.', undefined, 7),
      until(
        brutally(
          9,
          'Striking recklessly, once on each of its turns it can give up the advantage on a strength attack that has no disadvantage to deal 1d10 more with it and do one of these: push its target 15 feet and move up to half its speed straight after it, or slow it by 15 feet until its next turn.',
          { dice: '1d10', most: 1, effects: ['forceful', 'hamstring'] }
        ),
        12
      ),
      until(
        brutally(
          13,
          'Striking recklessly, once on each of its turns it can give up the advantage on a strength attack that has no disadvantage to deal 1d10 more with it and do one of these: push its target 15 feet and move up to half its speed straight after it; slow it by 15 feet until its next turn; give it disadvantage on its next saving throw and keep it from opportunity attacks until its next turn; or have the next attack against it by somebody else before its next turn add 5.',
          { dice: '1d10', most: 1, effects: ['forceful', 'hamstring', 'staggering', 'sundering'] }
        ),
        16
      ),
      brutally(
        17,
        'Striking recklessly, once on each of its turns it can give up the advantage on a strength attack that has no disadvantage to deal 2d10 more with it and do two of these: push its target 15 feet and move up to half its speed straight after it; slow it by 15 feet until its next turn; give it disadvantage on its next saving throw and keep it from opportunity attacks until its next turn; or have the next attack against it by somebody else before its next turn add 5.',
        { dice: '2d10', most: 2, effects: ['forceful', 'hamstring', 'staggering', 'sundering'] }
      ),
      has(
        'Retaliation',
        'When a creature within 5 feet damages it, it can use its reaction to make a melee attack against that creature.',
        'retaliates',
        10
      ),
      relentless('twice its level in hit points', (level) => 2 * level),
      has(
        'Intimidating Presence',
        'It can spend a use of its rage to have its action of this name back before a long rest.',
        undefined,
        14
      ),
      has(
        'Persistent Rage',
        'Its rage lasts for 10 minutes with nothing done to keep it up, and ends early only if it falls unconscious or puts on heavy armor. Already counted in. Once between two long rests it can get back all the uses of it as it rolls initiative.',
        undefined,
        15,
        { perDay: 1, onInitiative: { pool: RAGE } }
      ),
      has(
        'Indomitable Might',
        'If its total for a strength check or a strength saving throw is less than its strength score, it uses that score in place of the total.',
        undefined,
        18,
        { least: { tests: ['check', 'save'], score: 'str' } }
      ),
      has(
        'Primal Champion',
        'Its strength and constitution are 4 higher, up to 25. Already counted in.',
        undefined,
        20
      ),
    ],
    '5.1': [
      UNARMOURED,
      RECKLESS['5.1'],
      SENSES_DANGER['5.1'],
      FAST,
      MINDLESS_FOR_A_WHILE,
      FERAL['5.1'],
      ...[1, 2, 3].map((dice, at) =>
        until(
          has(
            'Brutal Critical',
            `On a critical hit with a melee attack it rolls ${dice} more of the damage dice of the weapon.`,
            undefined,
            [9, 13, 17][at],
            { critDice: dice }
          ),
          [12, 16, 20][at]
        )
      ),
      has(
        'Intimidating Presence',
        'As an action it frightens one creature within 30 feet, and as an action on a later turn it has that go on.',
        undefined,
        10
      ),
      relentless('1 hit point', () => 1),
      has(
        'Retaliation',
        'When a creature within 5 feet damages it, it can use its reaction to make a melee weapon attack against that creature.',
        'retaliates',
        14
      ),
      has(
        'Persistent Rage',
        'Its rage ends early only if it falls unconscious or chooses to end it. Already counted in.',
        undefined,
        15
      ),
      has(
        'Indomitable Might',
        'If its total for a strength check is less than its strength score, it uses that score in place of the total.',
        undefined,
        18,
        { least: { tests: ['check'], score: 'str' } }
      ),
      has(
        'Primal Champion',
        'Its strength and constitution are 4 higher, up to 24. Already counted in.',
        undefined,
        20
      ),
    ],
  },
  make: barbarian,
};

function barbarian(numbers: Numbers): Made {
  const { level, edition, mod, skill, picks, walk } = numbers;
  const newer = edition === '5.2.1';
  const times = level >= 5 ? 2 : 1;
  const armed = armedWith(numbers, {
    trained: trainedOf('Barbarian', numbers),
    masters: masteredBy('Barbarian', picks),
    pack: kitOf('Barbarian', numbers),
    times,
  });
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: armed.blows.map(({ name }) => name) }],
    attackAction: true,
  };
  const endless = !newer && level >= 20;
  const isWeighed = isHeavy(armed.arms.pack.armour);
  const furious: BoonGiven = {
    ...(isWeighed
      ? {}
      : {
          savesWell: ['str'],
          checksWell: ['str'],
          resists: ['bludgeoning', 'piercing', 'slashing'],
          hits: [{ dice: `${2 + stepsAt(level, [9, 16])}`, type: 'same' }],
          hitsBy: newer ? 'anyStrength' : 'strength',
        }),
    noSpells: true,
    ...(level >= 6 ? { proofAgainst: ['charmed', 'frightened'], ...(newer ? {} : { suspends: true }) } : {}),
  };
  const fury: Raging = {
    ...(level >= 15 ? {} : { kept: newer ? 'attackOrAsk' : 'attackOrHurt' }),
    endsUnder: newer && level < 15 ? 'incapacitated' : 'unconscious',
  };
  const rage: SmallAction = {
    kind: 'gives',
    name: RAGE,
    text: newer
      ? 'As a bonus action it rages for as long as it keeps fighting: it has advantage on strength checks and strength saving throws and resistance to bludgeoning, piercing and slashing damage, its melee attacks with strength deal more, and it can cast no spells.'
      : 'As a bonus action it rages for a minute: it has advantage on strength checks and strength saving throws and resistance to bludgeoning, piercing and slashing damage, its melee attacks with strength deal more, and it can cast no spells.',
    ...(endless ? {} : { perDay: 2 + stepsAt(level, [3, 6, 12, 17]) }),
    ...(newer ? { shortRest: 'one' as const } : {}),
    lasts: newer ? 100 : 10,
    gives: { ...furious, rage: fury },
    ...(newer && level >= 7 ? { opens: POUNCE } : {}),
  };
  const pounce: SmallAction = {
    kind: 'goes',
    name: POUNCE,
    text: 'As it enters its rage it moves up to half its speed.',
    goes: { move: 0.5 },
    free: true,
    opened: true,
  };
  const after: SmallAction = {
    kind: 'goes',
    name: FORCEFUL_BLOW,
    text: 'It moves up to half its speed straight toward the creature it knocked back, and nobody strikes at it for that.',
    goes: { move: 0.5, slips: true, toward: 'struck' },
    free: true,
    opened: true,
  };
  const frenzy: SmallAction = {
    ...rage,
    name: FRENZY,
    text: 'It rages in a frenzy: besides all that its rage does, it can make one melee weapon attack as a bonus action on each of its turns after this one, and is a level more exhausted once the rage ends.',
    pool: RAGE,
    gives: { ...furious, rage: { ...fury, frenzied: true } },
  };
  const goOn: SmallAction = {
    kind: 'keeps',
    name: 'Extend Rage',
    text: 'As a bonus action it has its rage go on till the end of its next turn.',
  };
  const stop: SmallAction = {
    kind: 'ends',
    name: 'End Rage',
    text: 'It ends its rage as a bonus action.',
    ends: [RAGE, FRENZY],
  };
  const looms: SaveAction = {
    kind: 'save',
    name: 'Intimidating Presence',
    text: 'As a bonus action it strikes terror into the creatures it chooses within 30 feet of it: those that fail a wisdom saving throw are frightened for a minute, and make it again at the end of each of their turns.',
    save: 'wis',
    dc: 8 + skill + mod[STR],
    area: { shape: 'emanation', size: 30 },
    choosy: true,
    fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true }] },
    perDay: 1,
  };
  const loomsAgain: SmallAction = {
    kind: 'trade',
    name: 'Intimidating Presence (Rage)',
    text: 'It spends a use of its rage to have Intimidating Presence back. It takes no action.',
    free: true,
    trades: [{ pay: { pool: RAGE, uses: 1 }, gain: { pool: looms.name }, ifNone: true }],
  };
  const menaces: SaveAction = {
    kind: 'save',
    name: 'Intimidating Presence',
    text: 'It frightens one creature within 30 feet that it can see, and that can see or hear it, until the end of its next turn, unless that makes a wisdom saving throw. It ends as the creature ends its turn out of line of sight or more than 60 feet away, and one that saved is safe from it for a day.',
    save: 'wis',
    dc: 8 + skill + mod[CHA],
    range: 30,
    targets: 1,
    sighted: true,
    heeds: 'seeOrHear',
    inures: { after: 'made' },
    fail: { conditions: [{ is: 'frightened', until: 'sourceEnd', endsUnseen: true, endsBeyond: 60 }] },
  };
  const menacesOn: SmallAction = {
    kind: 'keeps',
    name: 'Intimidating Presence (Extend)',
    text: 'It has the creature it frightened with Intimidating Presence stay frightened until the end of its next turn.',
    of: menaces.name,
  };
  return {
    guard: { base: BARE_AC, by: ['con'] },
    trainedIn: armourTrainingOf('Barbarian', numbers),
    speed: { walk: walk + (level >= 5 && !isWeighed ? 10 : 0) },
    skills: skillsOf(numbers),
    arms: armed.arms,
    actions: [
      ...(times > 1 ? [twice] : []),
      ...armed.both,
      ...armed.blows,
      ...(!newer && level >= 10 ? [menaces, menacesOn] : []),
    ],
    bonus: newer
      ? [
          ...armed.other,
          ...(isWeighed ? [] : [rage, ...(level >= 7 ? [pounce] : [])]),
          ...(level >= 9 ? [after] : []),
          ...(level < 15 ? [goOn] : []),
          ...(level >= 14 ? [looms, loomsAgain] : []),
        ]
      : [...armed.other, rage, ...(level >= 3 ? [frenzy] : []), stop],
  };
}

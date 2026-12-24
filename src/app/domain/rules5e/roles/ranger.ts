import {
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
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import { favoredFrom, foesOfChoice } from '@axe/domain/rules5e/favored-foes';
import { isHeavy } from '@axe/domain/rules5e/gear-armour';
import { armsChoices, kitOf, masteredBy, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { madeByStyles, styleChoice, STYLES, stylesOf, styleTraits } from '@axe/domain/rules5e/roles/fighting-styles';
import {
  DODGES,
  EVADES,
  expertFrom,
  EXTRA_ATTACK_TEXT,
  MASTERS_WEAPONS,
} from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { BoonGiven, CreatureAction, SaveAction, SmallAction, TraitName } from '@axe/domain/rules5e/rules-data';

const SLAYER = has(
  'Colossus Slayer',
  'Once a turn, in its own or in anybody else’s, a creature it hits with a weapon that is below its hit point maximum takes 1d8 damage more.',
  'oncePerTurnBlow',
  3,
  { hit: { damage: [{ dice: '1d8', type: 'same', when: 'hurt', creature: true }] }, anyTurn: true }
);
const HORDE = has('Escape the Horde', 'Opportunity attacks against it are made with disadvantage.', 'escapesHorde', 7);
const BREAKER = (text: string) => has('Horde Breaker', text, 'breaksHordes', 3);
const FENDS = (text: string) => has('Multiattack Defense', text, 'fendsOff', 7);

/** What a ranger has learnt to hunt by, and to keep itself safe by, and what there is of either to learn. */
const PREY = 'hunters-prey';
const TACTICS = 'defensive-tactics';
const TACTICS_NEWER = ['escape-the-horde', 'multiattack-defense'] as const;
const prey = (option: 'colossus-slayer' | 'giant-killer' | 'horde-breaker', feature: Feature): Feature =>
  ifPicked(PREY, option, feature);
const tactics = (option: (typeof TACTICS_NEWER)[number] | 'steel-will', feature: Feature): Feature =>
  ifPicked(TACTICS, option, feature);
const FERAL = (text: string, does?: TraitName) => has('Feral Senses', text, does, 18);
const FOE_SLAYER = (text: string, more?: Parameters<typeof has>[4]) => has('Foe Slayer', text, undefined, 20, more);
/** The choices of the kinds of creature it hunts before all others, by the older rules. */
const FAVORED = ['favored-enemy', 'favored-enemy-6', 'favored-enemy-14'] as const;
/** The choices of the kinds of land it knows well, by the older book, and the lands there are. */
const ROAMED = ['favored-terrain', 'favored-terrain-6', 'favored-terrain-10'] as const;
const LANDS = ['arctic', 'coast', 'desert', 'forest', 'grassland', 'mountain', 'swamp'] as const;

/** All of those lands with one put first, which one who has said nothing has. */
function landsFrom(first: (typeof LANDS)[number]): readonly string[] {
  return [first, ...LANDS.filter((one) => one !== first)];
}

/** What it learns to do to many at once, by the older rules. */
const MULTIATTACK = 'multiattack';
const VOLLEY = 'Volley';
/** What it stands its ground by, by the older rules, and the level it learns that at. */
const STAND = 'superior-defense';
const STANDS_FROM = 15;
/** The level it takes a style of fighting at, and the style that is two cantrips of a druid instead. */
const STYLED_FROM = 2;
const DRUIDIC = 'druidic-warrior';
const WHIRLWIND = 'Whirlwind Attack';

/** What the mark of a ranger that hunts precisely lays on its quarry. */
function markAt(level: number): BoonGiven {
  return { marked: [{ dice: level >= 20 ? '1d10' : '1d6', type: 'force' }], easyToHit: true, ownOnly: true };
}

export const RANGER: RoleSheet = {
  name: 'Ranger',
  die: 10,
  saves: [STR, DEX],
  main: [DEX, WIS, CON, STR],
  born: {
    '5.2.1': {
      people: 'wood-elf',
      past: 'criminal',
      spread: [DEX, WIS, CON, STR, INT, CHA],
    },
    '5.1': {
      people: 'high-elf',
      past: 'own',
      spread: [DEX, WIS, CON, STR, INT, CHA],
      firsts: { 'past-skills': ['stealth', 'insight'] },
    },
  },
  choices: [
    styleChoice(STYLED_FROM, '5.2.1', ['archery', ...STYLES['5.2.1'].filter((one) => one !== 'archery'), DRUIDIC]),
    styleChoice(STYLED_FROM, '5.1', ['archery', 'defense', 'dueling', 'two-weapon']),
    { id: FAVORED[0], from: 1, edition: '5.1', of: favoredFrom('undead') },
    { id: FAVORED[1], from: 6, edition: '5.1', of: favoredFrom('monstrosity') },
    { id: FAVORED[2], from: 14, edition: '5.1', of: favoredFrom('fiend') },
    { id: ROAMED[0], from: 1, edition: '5.1', of: landsFrom('forest') },
    { id: ROAMED[1], from: 6, edition: '5.1', of: landsFrom('mountain') },
    { id: ROAMED[2], from: 10, edition: '5.1', of: landsFrom('swamp') },
    { id: MULTIATTACK, from: 11, edition: '5.1', of: ['volley', 'whirlwind-attack'] },
    { id: PREY, from: 3, edition: '5.1', of: ['colossus-slayer', 'giant-killer', 'horde-breaker'] },
    { id: TACTICS, from: 7, edition: '5.1', of: [...TACTICS_NEWER, 'steel-will'] },
    { id: STAND, from: STANDS_FROM, edition: '5.1', of: ['uncanny-dodge', 'evasion', 'stand-against-the-tide'] },
    { id: PREY, from: 3, edition: '5.2.1', of: ['colossus-slayer', 'horde-breaker'], again: 'shortRest' },
    { id: TACTICS, from: 7, edition: '5.2.1', of: TACTICS_NEWER, again: 'shortRest' },
    ...armsChoices('Ranger'),
  ],
  features: {
    '5.2.1': [
      has(
        'Favored Enemy',
        "It always has Hunter's Mark ready, and casts it without a slot twice between two long rests, and once more from each of levels 5, 9, 13 and 17."
      ),
      MASTERS_WEAPONS,
      has(
        'Deft Explorer',
        'Twice its proficiency bonus for a skill it chose, already counted in, and two languages more.',
        undefined,
        2
      ),
      has(
        "Hunter's Lore",
        "It knows what the creature under its Hunter's Mark is immune, resistant and vulnerable to.",
        'knowsMarked',
        3
      ),
      prey('colossus-slayer', SLAYER),
      prey(
        'horde-breaker',
        BREAKER(
          'Once on each of its turns, when it attacks with a weapon, it can make another attack with it against a different creature within 5 feet of the first and in range, which it has not attacked this turn.'
        )
      ),
      has(
        'Roving',
        'Its speed is 10 feet more while it wears no heavy armor, and it climbs and swims as fast. Already counted in.',
        undefined,
        6
      ),
      tactics('escape-the-horde', HORDE),
      tactics(
        'multiattack-defense',
        FENDS(
          'A creature that hits it with an attack roll has disadvantage on its other attack rolls against it until the end of the turn.'
        )
      ),
      expertFrom(9),
      has(
        'Tireless',
        'Besides the temporary hit points of its action of this name, a short rest leaves it a level less exhausted.',
        undefined,
        10,
        { atShortRest: { eases: 'exhaustion' } }
      ),
      has(
        "Superior Hunter's Prey",
        "Once a turn, as it hits the creature under its Hunter's Mark, it can deal the damage of the mark to another creature it sees within 30 feet of the first as well.",
        'spreadsMark',
        11
      ),
      has('Relentless Hunter', "Taking damage does not break its concentration on Hunter's Mark.", undefined, 13),
      has(
        "Superior Hunter's Defense",
        'When it takes damage it can use its reaction to have resistance to that kind of damage until the end of the turn.',
        'wardsItself',
        15
      ),
      has('Precise Hunter', "Advantage on attack rolls against the creature under its Hunter's Mark.", undefined, 17),
      FERAL('It has blindsight out to 30 feet. Already counted in.'),
      FOE_SLAYER("The die of its Hunter's Mark is a d10."),
    ],
    '5.1': [
      has(
        'Favored Enemy',
        'Advantage on survival checks to track the kinds of creature it has chosen, one more at levels 6 and 14, and on intelligence checks to recall what is known of them.',
        undefined,
        1,
        {
          versed: [{ about: 'favoredEnemy', skills: ['survival'], abilities: ['int'], better: true }],
          chosen: (picks) => ({ favors: FAVORED.flatMap((id) => (picks[id] ? foesOfChoice(picks[id]) : [])) }),
        }
      ),
      has(
        'Natural Explorer',
        'Twice its proficiency bonus for intelligence and wisdom checks about a kind of land it has chosen, one more at levels 6 and 10, that use a skill it is proficient in. As it travels there, hard ground does not slow its party, which never loses its way, and it finds twice the food.',
        undefined,
        1,
        {
          versed: [{ about: 'favoredTerrain', abilities: ['int', 'wis'], doubled: true }],
          chosen: (picks) => ({ roams: ROAMED.flatMap((id) => picks[id] ?? []) }),
        }
      ),
      prey('colossus-slayer', SLAYER),
      prey(
        'giant-killer',
        has(
          'Giant Killer',
          'When a creature within 5 feet of it that is large or larger hits or misses it with an attack, it can use its reaction to attack that creature right after, if it sees it.',
          'slaysGiants',
          3
        )
      ),
      prey(
        'horde-breaker',
        BREAKER(
          'Once on each of its turns, when it attacks with a weapon, it can make another attack with it against a different creature within 5 feet of the first and in range.'
        )
      ),
      has(
        'Primeval Awareness',
        'It can spend a spell slot to know whether aberrations, celestials, dragons, elementals, fey, fiends or undead are within a mile, for a minute for each level of the slot.',
        undefined,
        3
      ),
      tactics('escape-the-horde', HORDE),
      tactics(
        'multiattack-defense',
        FENDS(
          'After a creature hits it with an attack, its armor class is 4 higher against the other attacks of that creature until the end of the turn.'
        )
      ),
      tactics('steel-will', has('Steel Will', 'Advantage on saving throws against being frightened.', 'brave', 7)),
      has(
        "Land's Stride",
        'Rough ground that is not magic costs it no more movement, plants that are not magic neither slow it nor harm it with thorns and the like, and it has advantage on saving throws against plants made to hinder by magic.',
        'landsStride',
        8,
        { boon: { savesWellAgainst: ['plants'] } }
      ),
      has(
        'Hide in Plain Sight',
        'Beside a wall it can spend a minute making camouflage and hide, seen or not, with +10 to stealth checks until it moves, or takes an action or a reaction.',
        undefined,
        10
      ),
      ifPicked(
        MULTIATTACK,
        'volley',
        has(VOLLEY, 'It can loose arrows at any number of creatures close together.', undefined, 11)
      ),
      ifPicked(
        MULTIATTACK,
        'whirlwind-attack',
        has(WHIRLWIND, 'It can strike at any number of creatures around it.', undefined, 11)
      ),
      has(
        'Vanish',
        'It can hide as a bonus action, and nothing but magic tracks it unless it chooses to leave a trail.',
        undefined,
        14,
        { boon: { trackless: 'magic' } }
      ),
      ifPicked(STAND, 'uncanny-dodge', { ...DODGES, from: STANDS_FROM }),
      ifPicked(STAND, 'evasion', { ...EVADES, from: STANDS_FROM }),
      ifPicked(
        STAND,
        'stand-against-the-tide',
        has(
          'Stand Against the Tide',
          'When a foe misses it with a melee attack, it can use its reaction to have that attack made again at another creature it chooses.',
          'turnsTide',
          STANDS_FROM
        )
      ),
      FERAL(
        'It has no disadvantage on attacks against creatures for not seeing them, unless it is blinded, and knows where invisible creatures within 30 feet are that do not hide.',
        'strikesUnseen'
      ),
      FOE_SLAYER(
        'Once on each of its turns it can add its wisdom modifier to the attack roll or the damage roll of an attack against one of its favored enemies, after the roll.',
        {
          perDay: 1,
          renews: 'turn',
          scale: (_, mod) => ({ mends: [{ tests: ['attack'], how: 'add', dice: `${mod[WIS]}`, favored: true }] }),
        }
      ),
    ],
  },
  casting: {
    role: 'ranger',
    ability: WIS,
    given: (level, edition) =>
      edition === '5.2.1'
        ? [
            {
              spell: 'hunters-mark',
              level: 0,
              isExtra: true,
              isFree: true,
              freeTimes: 2 + stepsAt(level, [5, 9, 13, 17]),
              ...(level >= 13 ? { isSteady: true } : {}),
              ...(level >= 17 ? { as: { gives: markAt(level) } } : {}),
            },
          ]
        : [],
    extraAt: (edition, picks) =>
      stylesOf({ picks, edition }).includes(DRUIDIC)
        ? {
            [STYLED_FROM]: {
              sort: 'style-cantrip',
              count: 2,
              lists: ['druid'],
              isCantrip: true,
              isTraded: true,
            },
          }
        : undefined,
  },
  make: ranger,
};

/** The kinds of creature a ranger may feel for all about it. */
const FELT = ['aberration', 'celestial', 'dragon', 'elemental', 'fey', 'fiend', 'undead'] as const;

function ranger(numbers: Numbers): Made {
  const { level, edition, mod, slots, picks, walk } = numbers;
  const newer = edition === '5.2.1';
  const times = level >= 5 ? 2 : 1;
  const armed = armedWith(numbers, {
    trained: trainedOf('Ranger', numbers),
    masters: masteredBy('Ranger', picks),
    ...madeByStyles(numbers),
    pack: kitOf('Ranger', numbers),
    times,
  });
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: armed.blows.map(({ name }) => name) }],
    attackAction: true,
  };
  const often = { perDay: Math.max(1, mod[WIS]) };
  const tireless: SmallAction = {
    kind: 'gives',
    name: 'Tireless',
    text: 'As an action it gains 1d8 + its wisdom modifier temporary hit points, as often between two long rests as its wisdom modifier.',
    gives: { tempHp: `1d8+${Math.max(1, mod[WIS])}` },
    lasts: 600,
    magic: true,
    ...often,
  };
  const veil: SmallAction = {
    kind: 'gives',
    name: "Nature's Veil",
    text: 'As a bonus action it is invisible until the end of its next turn, as often between two long rests as its wisdom modifier.',
    gives: { conditions: ['invisible'], until: 'sourceEnd' },
    ...often,
  };
  const aware: SmallAction = {
    kind: 'trade',
    name: 'Primeval Awareness',
    text: 'As an action it spends a spell slot to know whether there are aberrations, celestials, dragons, elementals, fey, fiends or undead about.',
    trades: [{ pay: 'slot', gain: { senses: FELT } }],
  };
  const camouflaged: SmallAction = {
    kind: 'gives',
    name: 'Hide in Plain Sight',
    text: 'It spends a minute making camouflage of what lies about, and hides beside a wall.',
    seconds: 60,
    besideWall: true,
    thenHides: true,
    gives: { checks: { stealth: 10 }, endsOnAct: 'stirs' },
    lasts: 14_400,
  };
  const volley: SaveAction = {
    kind: 'save',
    name: VOLLEY,
    text: 'As an action it shoots at each of the creatures it chooses within 10 feet of a point it can see in range of its weapon, with a piece of ammunition and an attack roll for each.',
    save: 'dex',
    dc: 0,
    area: { shape: 'near', size: 10, range: 600 },
    choosy: true,
    strikesWith: 'shot',
  };
  const whirlwind: SaveAction = {
    kind: 'save',
    name: WHIRLWIND,
    text: 'As an action it strikes at each of the creatures it chooses within 5 feet of it, with an attack roll for each.',
    save: 'dex',
    dc: 0,
    area: { shape: 'emanation', size: 5 },
    choosy: true,
    strikesWith: 'melee',
  };
  const atMany = picks[MULTIATTACK] === 'whirlwind-attack' ? whirlwind : volley;
  const vanish: SmallAction = { kind: 'hide', name: 'Vanish', text: 'It hides as a bonus action.' };
  const bonus = [...armed.other, ...(newer && level >= 14 ? [veil] : []), ...(!newer && level >= 14 ? [vanish] : [])];
  const roams = walk + (isHeavy(armed.arms.pack.armour) ? 0 : 10);
  return {
    trainedIn: armourTrainingOf('Ranger', numbers),
    ...(newer && level >= 6 ? { speed: { walk: roams, climb: roams, swim: roams } } : {}),
    ...(newer && level >= 18 ? { senses: { blindsight: 30 } } : {}),
    skills: skillsOf(numbers),
    arms: armed.arms,
    actions: [
      ...(times > 1 ? [twice] : []),
      ...armed.both,
      ...armed.blows,
      ...(!newer && level >= 11 ? [atMany] : []),
      ...(Object.keys(slots).length > 0 ? [castingOf(numbers, WIS)] : []),
      ...(newer && level >= 10 ? [tireless] : []),
      ...(!newer && level >= 3 ? [aware] : []),
      ...(!newer && level >= 10 ? [camouflaged] : []),
    ],
    ...(bonus.length > 0 ? { bonus } : {}),
    traits: styleTraits(numbers),
  };
}

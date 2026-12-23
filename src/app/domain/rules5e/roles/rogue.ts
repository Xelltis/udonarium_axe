import {
  byProficiency,
  CHA,
  CON,
  DEX,
  type Feature,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  STR,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { WITHDRAW, WITHDRAWS } from '@axe/domain/rules5e/cunning-strikes';
import { ARMOURED, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import { armsChoices, kitOf, masteredBy, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { DODGES, EVADES, expertFrom, MASTERS_WEAPONS } from '@axe/domain/rules5e/roles/shared-features';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';

const TOOLS = has(
  'Thieves’ Tools',
  'It carries thieves’ tools and is proficient with them, for picking locks and disarming traps.',
  'thievesTools'
);
/** How surely it does what it is good at, from a level on. */
const reliable = (from: number): Feature =>
  has(
    'Reliable Talent',
    'When it makes an ability check it is proficient in, it treats a roll of 9 or lower on the d20 as a 10.',
    undefined,
    from,
    { least: { tests: ['check'], die: 10 } }
  );
/** How hard what it does with a sneak attack besides is to resist. */
const difficultyOf = (level: number, mod: readonly number[]): number => 8 + byProficiency(level) + mod[DEX];
const ELUSIVE = 'No attack roll against it has advantage while it is not incapacitated.';

export const ROGUE: RoleSheet = {
  name: 'Rogue',
  die: 8,
  saves: [DEX, INT],
  savesAt: (level, edition) => (level >= 15 ? [DEX, INT, WIS, ...(edition === '5.2.1' ? [CHA] : [])] : [DEX, INT]),
  main: [DEX, CON, WIS, CHA],
  moreGrowth: [10],
  born: {
    '5.2.1': {
      people: 'halfling',
      past: 'criminal',
      spread: [DEX, CON, WIS, INT, CHA, STR],
      grows: [0, 1, 1, 0, 0, 0],
    },
    '5.1': {
      people: 'lightfoot-halfling',
      past: 'own',
      spread: [DEX, CON, WIS, INT, CHA, STR],
      firsts: { 'past-skills': ['stealth', 'sleight-of-hand'] },
      grows: [0, 1, 0, 0, 1, 0],
    },
  },
  choices: armsChoices('Rogue'),
  features: {
    '5.2.1': [
      expertFrom(1),
      has('Thieves’ Cant', 'It knows the secret language of thieves, and one language more.'),
      TOOLS,
      MASTERS_WEAPONS,
      has(
        'Fast Hands',
        'As a bonus action it can disarm a trap, pick a lock, put a light to a keg of powder, or use a magic item that takes an action.',
        'fastHands',
        3
      ),
      has('Second-Story Work', 'Climbs at its full speed, and measures its jumps by dexterity.', undefined, 3, {
        boon: { climbs: true },
        leaps: { by: 'dex' },
      }),
      has(
        'Cunning Strike',
        'It can give up 1d6 of a sneak attack to poison the target (constitution save) out of the poisoner’s kit it carries, to trip it if it is large or smaller (dexterity save), or to move half its speed without opportunity attacks. The difficulty is 8 + its proficiency bonus + its dexterity modifier.',
        undefined,
        5,
        {
          scale: (level, mod) => ({
            cunning: { strikes: ['poison', 'trip', 'withdraw'], dc: difficultyOf(level, mod) },
          }),
        }
      ),
      DODGES,
      EVADES,
      reliable(7),
      has(
        'Supreme Sneak',
        'Its Cunning Strike can also keep it hidden, for 1d6 of the sneak attack, as long as it is behind three-quarters or total cover when the turn ends.',
        undefined,
        9,
        { cunning: { strikes: ['stealth'] } }
      ),
      has(
        'Improved Cunning Strike',
        'It can use up to two of its Cunning Strike effects on one sneak attack, paying for each.',
        undefined,
        11,
        { cunning: { most: 2 } }
      ),
      has(
        'Use Magic Device',
        'It can attune to four magic items at once. When it uses a property of one that spends charges it rolls 1d6, and spends none on a 6. It can cast from any spell scroll with intelligence: a cantrip or a level 1 spell without fail, and a higher one on an arcana check of 10 + the level of the spell, which destroys the scroll where it fails.',
        'usesDevices',
        13
      ),
      has(
        'Devious Strikes',
        'Its Cunning Strike can also daze the target for 2d6 of the sneak attack or knock it out for 6d6 (constitution save), or blind it for 3d6 (dexterity save).',
        undefined,
        14,
        { cunning: { strikes: ['daze', 'knockOut', 'obscure'] } }
      ),
      has('Slippery Mind', 'Proficient in wisdom and charisma saving throws. Already counted in.', undefined, 15),
      has(
        'Thief’s Reflexes',
        'In the first round of a fight it takes two turns, the second at its initiative less 10.',
        'actsTwice',
        17
      ),
      has('Elusive', ELUSIVE, 'elusive', 18),
      has('Stroke of Luck', 'Once between two rests, it can turn a d20 that failed a test into a 20.', undefined, 20, {
        perDay: 1,
        shortRest: true,
        mends: [{ tests: ['attack', 'check', 'save'], how: 'twenty' }],
      }),
    ],
    '5.1': [
      expertFrom(1),
      has('Thieves’ Cant', 'It knows the secret language of thieves.'),
      TOOLS,
      has(
        'Fast Hands',
        'As a bonus action it can disarm a trap, pick a lock, or put a light to a keg of powder.',
        'fastHands',
        3
      ),
      has(
        'Second-Story Work',
        'Climbing costs it no extra movement, and it jumps as many feet further as its dexterity modifier with a run up.',
        undefined,
        3,
        { boon: { climbs: true }, leaps: { plus: 'dex' } }
      ),
      DODGES,
      EVADES,
      has(
        'Supreme Sneak',
        'Advantage on stealth checks while it moves no more than half its speed in a turn.',
        'sneaksSlowly',
        9
      ),
      reliable(11),
      has('Use Magic Device', 'It can use any magic item, whatever its class, people or level.', 'usesDevices', 13),
      has(
        'Blindsense',
        'Knows where any hidden or invisible creature within 10 feet of it is, while it can hear.',
        undefined,
        14,
        { boon: { knows: { feet: 10, through: true, heard: true } } }
      ),
      has('Slippery Mind', 'Proficient in wisdom saving throws. Already counted in.', undefined, 15),
      has(
        'Thief’s Reflexes',
        'In the first round of a fight it takes two turns, the second at its initiative less 10, unless it is surprised.',
        'actsTwice',
        17
      ),
      has('Elusive', ELUSIVE, 'elusive', 18),
      has(
        'Stroke of Luck',
        'Once between two rests, it can turn an attack that missed into a hit, or the d20 of an ability check it failed into a 20.',
        undefined,
        20,
        {
          perDay: 1,
          shortRest: true,
          mends: [
            { tests: ['attack'], how: 'comes' },
            { tests: ['check'], how: 'twenty' },
          ],
        }
      ),
    ],
  },
  make: rogue,
};

const CUNNING: readonly CreatureAction[] = [
  { kind: 'move', name: 'Cunning Action: Dash', text: 'It dashes as a bonus action.', move: 1 },
  { kind: 'slip', name: 'Cunning Action: Disengage', text: 'It disengages as a bonus action.' },
  { kind: 'hide', name: 'Cunning Action: Hide', text: 'It hides as a bonus action.' },
];

const FAST: readonly CreatureAction[] = [
  {
    kind: 'handles',
    name: 'Fast Hands: Disarm a Trap',
    text: 'It disarms a trap as a bonus action.',
    handles: 'snare',
  },
  { kind: 'handles', name: 'Fast Hands: Pick a Lock', text: 'It picks a lock as a bonus action.', handles: 'lock' },
];

const OFF: CreatureAction = {
  kind: 'goes',
  name: WITHDRAW,
  text: 'Right after a sneak attack it gave up 1d6 of for it, it moves up to half its speed, and nobody strikes at it for that.',
  goes: WITHDRAWS,
  free: true,
  opened: true,
};

const AIM: CreatureAction = {
  kind: 'gives',
  name: 'Steady Aim',
  text: 'Where it has not moved in its turn, it gets advantage on its next attack of that turn, and moves no more in it.',
  on: 'self',
  still: true,
  gives: { attacksWell: true, once: true, until: 'turnEnd' },
};

function rogue(numbers: Numbers): Made {
  const { level, edition, mod, picks } = numbers;
  const newer = edition === '5.2.1';
  const armed = armedWith(numbers, {
    trained: trainedOf('Rogue', numbers),
    masters: masteredBy('Rogue', picks),
    pack: kitOf('Rogue', numbers),
  });
  const bonus = [
    ...armed.other,
    ...(level >= 2 ? CUNNING : []),
    ...(level >= 3 ? FAST : []),
    ...(newer && level >= 3 ? [AIM] : []),
    ...(newer && level >= 5 ? [OFF] : []),
  ];
  return {
    ac: (level >= 3 ? 12 : 11) + mod[DEX],
    tags: [ARMOURED, ...(level >= 3 ? [IN_STUDDED] : [])],
    skills: skillsOf(numbers),
    arms: armed.arms,
    actions: [...armed.both, ...armed.blows],
    ...(bonus.length > 0 ? { bonus } : {}),
  };
}

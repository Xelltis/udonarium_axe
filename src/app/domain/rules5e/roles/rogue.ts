import {
  CHA,
  CON,
  DEX,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  until,
  VEX,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ARMOURED, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import { ACTS_EARLY, BRAVE, DODGES, EVADES, LUCK } from '@axe/domain/rules5e/roles/shared-features';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';

const NIMBLE = has(
  'Halfling Nimbleness',
  'Can move through the space of any creature that is larger than it, but not stop there.',
  'halflingNimbleness'
);
const QUIET = has(
  'Naturally Stealthy',
  'Can hide behind nothing more than a creature larger than it.',
  'naturallyStealthy'
);
const EXPERT = has('Expertise', 'Twice its proficiency bonus for stealth and sleight of hand. Already counted in.');
const QUICK_HANDS = has(
  'Fast Hands',
  'As a bonus action it can pick a lock, disarm a trap, pick a pocket or use an object. Ruled by hand.',
  undefined,
  3
);
const RELIABLE =
  'When it makes an ability check it is proficient in, it treats a roll of 9 or lower on the d20 as a 10. Ruled by hand.';
const MAGIC_DEVICE = 'It can use any magic item, whatever its class, people or level. Ruled by hand.';
const REFLEXES =
  'In the first round of a fight it takes two turns, the second at its initiative less 10. Ruled by hand.';
const ELUSIVE = 'No attack roll against it has advantage while it is not incapacitated.';
const LUCKY_STROKE = 'Once between two rests, it can turn a d20 that failed a test into a 20. Ruled by hand.';

export const ROGUE: RoleSheet = {
  name: 'Rogue',
  die: 8,
  saves: [DEX, INT],
  savesAt: (level, edition) => (level >= 15 ? [DEX, INT, WIS, ...(edition === '5.2.1' ? [CHA] : [])] : [DEX, INT]),
  main: [DEX, CON, WIS, CHA],
  moreGrowth: [10],
  born: {
    '5.2.1': {
      origin: 'Halfling Criminal',
      scores: [8, 17, 15, 12, 13, 10],
      grows: [0, 1, 1, 0, 0, 0],
      shape: { size: 'small' },
      isAlert: true,
    },
    '5.1': {
      origin: 'Lightfoot Halfling',
      scores: [8, 17, 14, 12, 13, 11],
      grows: [0, 1, 0, 0, 1, 0],
      shape: { size: 'small', speed: { walk: 25 } },
    },
  },
  features: {
    '5.2.1': [
      BRAVE,
      NIMBLE,
      has('Luck', LUCK, 'luck'),
      QUIET,
      ACTS_EARLY,
      EXPERT,
      has(
        'Weapon Mastery',
        'A hit with its shortsword gives it advantage on its next attack on the same target before the end of its next turn. The dagger in its other hand strikes with the same action.'
      ),
      QUICK_HANDS,
      has(
        'Second-Story Work',
        'Climbs at its full speed, and measures its jumps by dexterity. Ruled by hand.',
        undefined,
        3
      ),
      until(
        has(
          'Cunning Strike',
          'It can give up 1d6 of a sneak attack to poison the target (constitution save), to trip it if it is large or smaller (dexterity save), or to move half its speed without opportunity attacks. The difficulty is 8 + its proficiency bonus + its dexterity modifier. Ruled by hand.',
          undefined,
          5
        ),
        10
      ),
      DODGES,
      EVADES,
      has('Reliable Talent', RELIABLE, undefined, 7),
      has(
        'Supreme Sneak',
        'Its Cunning Strike can also keep it hidden, for 1d6 of the sneak attack. Ruled by hand.',
        undefined,
        9
      ),
      has(
        'Improved Cunning Strike',
        'It can use up to two of its Cunning Strike effects on one sneak attack, paying for each. Ruled by hand.',
        undefined,
        11
      ),
      has('Use Magic Device', MAGIC_DEVICE, undefined, 13),
      has(
        'Devious Strikes',
        'Its Cunning Strike can also daze, knock out or obscure the target. Ruled by hand.',
        undefined,
        14
      ),
      has('Slippery Mind', 'Proficient in wisdom and charisma saving throws. Already counted in.', undefined, 15),
      has('Thief’s Reflexes', REFLEXES, undefined, 17),
      has('Elusive', ELUSIVE, 'elusive', 18),
      has('Stroke of Luck', LUCKY_STROKE, undefined, 20),
    ],
    '5.1': [
      BRAVE,
      NIMBLE,
      has('Lucky', LUCK, 'luck'),
      QUIET,
      EXPERT,
      QUICK_HANDS,
      has(
        'Second-Story Work',
        'Climbing costs it no extra movement, and it jumps as many feet further as its dexterity modifier. Ruled by hand.',
        undefined,
        3
      ),
      DODGES,
      has(
        'Expertise',
        'Twice its proficiency bonus for two skills more, perception and investigation. Already counted in.',
        undefined,
        6
      ),
      EVADES,
      has(
        'Supreme Sneak',
        'Advantage on stealth checks while it moves no more than half its speed in a turn. Ruled by hand.',
        undefined,
        9
      ),
      has('Reliable Talent', RELIABLE, undefined, 11),
      has('Use Magic Device', MAGIC_DEVICE, undefined, 13),
      has(
        'Blindsense',
        'Knows where any hidden or invisible creature within 10 feet of it is, while it can hear. Ruled by hand.',
        undefined,
        14
      ),
      has('Slippery Mind', 'Proficient in wisdom saving throws. Already counted in.', undefined, 15),
      has('Thief’s Reflexes', REFLEXES, undefined, 17),
      has('Elusive', ELUSIVE, 'elusive', 18),
      has('Stroke of Luck', LUCKY_STROKE, undefined, 20),
    ],
  },
  make: rogue,
};

const CUNNING: readonly CreatureAction[] = [
  { kind: 'move', name: 'Cunning Action: Dash', text: 'It dashes as a bonus action.', move: 1 },
  { kind: 'slip', name: 'Cunning Action: Disengage', text: 'It disengages as a bonus action.' },
  { kind: 'hide', name: 'Cunning Action: Hide', text: 'It hides as a bonus action.' },
];

const AIM: CreatureAction = {
  kind: 'gives',
  name: 'Steady Aim',
  text: 'Where it has not moved in its turn, it gets advantage on its next attack, and moves no more in that turn.',
  on: 'self',
  gives: { attacksWell: true, once: true, until: 'sourceEnd' },
};

function rogue({ level, edition, mod, skill }: Numbers): Made {
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const sword = weapon(
    'Shortsword',
    ['1d6', 'piercing'],
    deft,
    { reach: 5 },
    { light: true, ...(newer ? { effect: VEX } : {}) }
  );
  const dagger = weapon(
    'Off-Hand Dagger',
    ['1d4', 'piercing'],
    deft,
    { reach: 5 },
    { offHand: true, text: 'Struck with the other hand, once it has attacked with its shortsword in the same turn.' }
  );
  const both: CreatureAction = {
    kind: 'multi',
    name: 'Two-Weapon Fighting',
    text: 'It attacks with its shortsword and then with the dagger in its other hand, with one action.',
    steps: [
      { times: 1, of: [sword.name] },
      { times: 1, of: [dagger.name] },
    ],
  };
  const bow = weapon('Shortbow', ['1d6', 'piercing'], deft, { range: [80, 320] });
  const bonus = [...(newer ? [] : [dagger]), ...(level >= 2 ? CUNNING : []), ...(newer && level >= 3 ? [AIM] : [])];
  const sharp = (more: boolean): number => skill * (more ? 2 : 1);
  return {
    ac: (level >= 3 ? 12 : 11) + mod[DEX],
    tags: [ARMOURED, ...(level >= 3 ? [IN_STUDDED] : [])],
    skills: {
      acrobatics: mod[DEX] + skill,
      insight: mod[WIS] + skill,
      investigation: mod[INT] + sharp(!newer && level >= 6),
      perception: mod[WIS] + sharp(!newer && level >= 6),
      'sleight-of-hand': mod[DEX] + skill * 2,
      stealth: mod[DEX] + skill * 2,
    },
    actions: [...(newer ? [both, sword, dagger] : [sword]), bow],
    ...(bonus.length > 0 ? { bonus } : {}),
  };
}

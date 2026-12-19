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
  VEX,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ACTS_EARLY, EVADES, EXTRA_ATTACK_TEXT, HEROIC, SAVAGE } from '@axe/domain/rules5e/roles/shared-features';
import type { AttackAction, CreatureAction, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';

const KI = 'Ki';
const UNARMED = 'Unarmed Strike';
const FLURRY_STRIKE = 'Flurry Unarmed Strike';
const UNARMOURED = has(
  'Unarmored Defense',
  'While it wears no armor and carries no shield, its armor class is 10 + its dexterity modifier + its wisdom modifier. Already counted in.'
);
const MARTIAL = has(
  'Martial Arts',
  'It strikes unarmed and with the weapons of a monk with dexterity, with a die that grows with its level, and can make one unarmed strike as a bonus action.'
);
const MOVES = has(
  'Unarmored Movement',
  'Its speed is 10 feet more while it wears no armor and carries no shield, and 5 feet more again at levels 6, 10, 14 and 18. Already counted in.',
  undefined,
  2
);
const FALLS = has(
  'Slow Fall',
  'It can use its reaction as it falls to take less damage from the fall by five times its level. Ruled by hand.',
  undefined,
  4
);
const EMPOWERED = (name: string, text: string) => has(name, text, undefined, 6);
const TECHNIQUE = has(
  'Open Hand Technique',
  'A creature it hits with one of the strikes of its Flurry of Blows makes a dexterity saving throw or falls prone. Pushing it 15 feet or taking its reactions from it instead is ruled by hand.',
  undefined,
  3
);
const PALM = (points: number, harm: string) =>
  has(
    'Quivering Palm',
    `When it hits with an unarmed strike it can spend ${points} points to set deadly tremors in the creature, which it can end later with an action: ${harm} Ruled by hand.`,
    undefined,
    17
  );

/** The die of a monk's unarmed strike, by its level. */
function martialDie(level: number, edition: RulesEdition): number {
  return (edition === '5.2.1' ? 6 : 4) + 2 * stepsAt(level, [5, 11, 17]);
}

export const MONK: RoleSheet = {
  name: 'Monk',
  die: 8,
  saves: [STR, DEX],
  savesAt: (level) => (level >= 14 ? [STR, DEX, CON, INT, WIS, CHA] : [STR, DEX]),
  main: [DEX, WIS, CON, STR],
  born: {
    '5.2.1': {
      origin: 'Human Soldier',
      scores: [12, 17, 14, 10, 14, 8],
      grows: [0, 1, 0, 0, 1, 0],
      isAlert: true,
    },
    '5.1': { origin: 'Human', scores: [13, 16, 14, 11, 15, 9], grows: [0, 1, 0, 0, 1, 0] },
  },
  champion: { '5.2.1': { scores: [0, 4, 0, 0, 4, 0], most: 25 } },
  features: {
    '5.2.1': [
      HEROIC,
      SAVAGE,
      ACTS_EARLY,
      MARTIAL,
      UNARMOURED,
      has(
        "Monk's Focus",
        'It has as many focus points as its level, back after a short rest, for Flurry of Blows, Patient Defense and Stunning Strike. Disengaging with Patient Defense or Step of the Wind is ruled by hand.',
        undefined,
        2
      ),
      MOVES,
      has(
        'Uncanny Metabolism',
        'Once between two long rests, as it rolls initiative, it gets back all its focus points and regains its level + a roll of its martial arts die in hit points. Ruled by hand.',
        undefined,
        2
      ),
      has(
        'Deflect Attacks',
        'When an attack that deals bludgeoning, piercing or slashing damage hits it, it can use its reaction to take 1d10 + its dexterity modifier + its level less, and from level 13 it does so for any kind of damage. Ruled by hand.',
        undefined,
        3
      ),
      TECHNIQUE,
      FALLS,
      EMPOWERED(
        'Empowered Strikes',
        'Its unarmed strikes count as magical, and can deal force damage. The force is ruled by hand.'
      ),
      EVADES,
      has(
        'Acrobatic Movement',
        'While it wears no armor and carries no shield it can move along walls and across water on its turn. Ruled by hand.',
        undefined,
        9
      ),
      has(
        'Heightened Focus',
        'Its Flurry of Blows is three strikes. The temporary hit points of Patient Defense and taking somebody along with Step of the Wind are ruled by hand.',
        undefined,
        10
      ),
      has(
        'Self-Restoration',
        'At the end of each of its turns it can end being charmed, frightened or poisoned, and going without food and drink does not exhaust it. Ruled by hand.',
        undefined,
        10
      ),
      has(
        'Fleet Step',
        'When it takes a bonus action other than Step of the Wind, it can use Step of the Wind right after it. Ruled by hand.',
        undefined,
        11
      ),
      has(
        'Disciplined Survivor',
        'Proficient in all saving throws, already counted in. Rolling a failed one again for a focus point is ruled by hand.',
        undefined,
        14
      ),
      has(
        'Perfect Focus',
        'When it rolls initiative with 3 focus points or fewer, it has 4. Ruled by hand.',
        undefined,
        15
      ),
      PALM(4, 'it takes 10d12 force damage, half as much on a constitution saving throw made.'),
      has(
        'Superior Defense',
        'At the start of its turn it can spend 3 focus points for resistance to all damage but force for a minute. Ruled by hand.',
        undefined,
        18
      ),
      has('Body and Mind', 'Its dexterity and wisdom are 4 higher, up to 25. Already counted in.', undefined, 20),
    ],
    '5.1': [
      MARTIAL,
      UNARMOURED,
      has(
        'Ki',
        'It has as many ki points as its level, back after a short rest, for Flurry of Blows, Patient Defense, Step of the Wind and Stunning Strike. Disengaging with Step of the Wind is ruled by hand.',
        undefined,
        2
      ),
      MOVES,
      has(
        'Deflect Missiles',
        'When a ranged weapon attack hits it, it can use its reaction to take 1d10 + its dexterity modifier + its level less. Ruled by hand.',
        undefined,
        3
      ),
      TECHNIQUE,
      FALLS,
      EMPOWERED('Ki-Empowered Strikes', 'Its unarmed strikes count as magical. Already counted in.'),
      EVADES,
      has(
        'Stillness of Mind',
        'It can use its action to end one effect on itself that has it charmed or frightened. Ruled by hand.',
        undefined,
        7
      ),
      has('Purity of Body', 'Immune to disease and poison. Already counted in.', undefined, 10),
      has(
        'Tranquility',
        'At the end of a long rest it is under a Sanctuary spell until the next one or until it attacks or casts. Ruled by hand.',
        undefined,
        11
      ),
      has(
        'Tongue of the Sun and Moon',
        'It understands all spoken languages, and all that understand a language understand it. Ruled by hand.',
        undefined,
        13
      ),
      has(
        'Diamond Soul',
        'Proficient in all saving throws, already counted in. Rolling a failed one again for a ki point is ruled by hand.',
        undefined,
        14
      ),
      has(
        'Timeless Body',
        'It does not grow frail with age, and needs neither food nor water. Ruled by hand.',
        undefined,
        15
      ),
      PALM(3, 'it drops to 0 hit points, or takes 10d10 necrotic damage on a constitution saving throw made.'),
      has(
        'Empty Body',
        'It can spend 4 ki points as an action to be invisible for a minute, with resistance to all damage but force. Ruled by hand.',
        undefined,
        18
      ),
      has('Perfect Self', 'When it rolls initiative with no ki points left, it has 4. Ruled by hand.', undefined, 20),
    ],
  },
  make: monk,
};

function monk({ level, edition, mod, skill }: Numbers): Made {
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const die = martialDie(level, edition);
  const dc = 8 + skill + mod[WIS];
  const magical = level >= 6 ? { magical: true } : {};
  const fist = weapon(UNARMED, [`1d${die}`, 'bludgeoning'], deft, { reach: 5 }, magical);
  const staff = weapon('Quarterstaff', [`1d${Math.max(8, die)}`, 'bludgeoning'], deft, { reach: 5 });
  const dart = weapon('Dart', ['1d4', 'piercing'], deft, { range: [20, 60] }, newer ? { effect: VEX } : {});
  const store = { pool: KI, perDay: level, shortRest: 'all' as const };
  const stun: AttackAction = {
    ...fist,
    name: 'Stunning Strike',
    text: newer
      ? 'An unarmed strike that costs a focus point as it hits: the creature makes a constitution saving throw or is stunned until the start of the next turn of the monk.'
      : 'An unarmed strike that costs a ki point as it hits: the creature makes a constitution saving throw or is stunned until the end of the next turn of the monk.',
    then: { save: 'con', dc, fail: { conditions: [{ is: 'stunned', until: newer ? 'sourceStart' : 'sourceEnd' }] } },
    paidOnHit: true,
    ...store,
  };
  const blows = [fist.name, staff.name, dart.name, ...(level >= 5 ? [stun.name] : [])];
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: blows }],
  };
  const flurryStrike: AttackAction = {
    ...fist,
    name: FLURRY_STRIKE,
    text: 'One of the strikes of its Flurry of Blows.',
    stepOnly: true,
    ...(level >= 3 ? { then: { save: 'dex', dc, fail: { conditions: [{ is: 'prone' }] } } } : {}),
  };
  const strikes = newer && level >= 10 ? 3 : 2;
  const flurry: CreatureAction = {
    kind: 'multi',
    name: 'Flurry of Blows',
    text:
      strikes === 3
        ? 'It spends a point to make three unarmed strikes as a bonus action.'
        : 'It spends a point to make two unarmed strikes as a bonus action.',
    steps: [{ times: strikes, of: [FLURRY_STRIKE] }],
    ...store,
  };
  const patient: SmallAction = {
    kind: 'gives',
    name: 'Patient Defense',
    text: 'It spends a point to dodge as a bonus action: attacks against it have disadvantage until the start of its next turn.',
    gives: { hardToHit: true, until: 'sourceStart' },
    ...store,
  };
  const step: SmallAction = {
    kind: 'move',
    name: 'Step of the Wind',
    text: newer ? 'It dashes as a bonus action.' : 'It spends a point to dash as a bonus action.',
    move: 1,
    ...(newer ? {} : store),
  };
  const whole: SmallAction = newer
    ? {
        kind: 'heal',
        name: 'Wholeness of Body',
        text: 'As a bonus action it regains a roll of its martial arts die + its wisdom modifier in hit points, as often between two long rests as its wisdom modifier.',
        dice: `1d${die}+${Math.max(0, mod[WIS])}`,
        on: 'self',
        perDay: Math.max(1, mod[WIS]),
      }
    : {
        kind: 'heal',
        name: 'Wholeness of Body',
        text: 'As an action, once between two long rests, it regains three times its level in hit points.',
        dice: `${level * 3}`,
        on: 'self',
        perDay: 1,
      };
  const bonusFist: AttackAction = {
    ...fist,
    name: 'Bonus Unarmed Strike',
    text: 'One unarmed strike as a bonus action.',
  };
  return {
    ac: 10 + mod[DEX] + mod[WIS],
    speed: { walk: 30 + (level >= 2 ? 10 + 5 * stepsAt(level, [6, 10, 14, 18]) : 0) },
    skills: {
      acrobatics: mod[DEX] + skill,
      athletics: mod[STR] + skill,
      insight: mod[WIS] + skill,
      stealth: mod[DEX] + skill,
      ...(newer ? { intimidation: mod[CHA] + skill } : {}),
    },
    ...(!newer && level >= 10 ? { immune: ['poison'], conditionImmune: ['poisoned'] } : {}),
    actions: [
      ...(level >= 5 ? [twice] : []),
      fist,
      staff,
      dart,
      ...(level >= 5 ? [stun] : []),
      ...(!newer && level >= 6 ? [whole] : []),
    ],
    bonus: [
      bonusFist,
      ...(level >= 2 ? [flurry, flurryStrike, patient, step] : []),
      ...(newer && level >= 6 ? [whole] : []),
    ],
  };
}

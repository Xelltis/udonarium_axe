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
  until,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { FLURRY_STRIKE, OPEN_HAND, QUIVERING_PALM, STUNNING_STRIKE } from '@axe/domain/rules5e/after-hit-spells';
import { armedWith } from '@axe/domain/rules5e/arming';
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import { castOfFeature } from '@axe/domain/rules5e/feature-spells';
import { BARE_AC } from '@axe/domain/rules5e/gear-armour';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { EVADES, EXTRA_ATTACK_TEXT } from '@axe/domain/rules5e/roles/shared-features';
import {
  type AttackAction,
  type CreatureAction,
  type CreatureTrait,
  DAMAGE_KINDS,
  type DamageRoll,
  type RulesEdition,
  type SmallAction,
} from '@axe/domain/rules5e/rules-data';

const KI = 'Ki';
/** What rolls a failed save again for one point. */
const SAVES_AGAIN: Partial<CreatureTrait> = { pool: KI, cost: 1, mends: [{ tests: ['save'], how: 'again' }] };
const UNARMED = 'Unarmed Strike';
/** What it dashes by as a bonus action, and right after any other, for nothing and for a point. */
const WIND = 'Step of the Wind';
const WIND_FOCUS = 'Step of the Wind (Focus)';
const FLEET = 'Fleet Step';
const FLEET_FOCUS = 'Fleet Step (Focus)';
/** What it takes half of, guarding itself with its ki. */
const ALL_BUT_FORCE = DAMAGE_KINDS.filter((kind) => kind !== 'force');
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
  'It can use its reaction as it falls to take less damage from the fall by five times its level.',
  'slowsFall',
  4,
  { scale: (level) => ({ heals: 5 * level }) }
);
/** What it takes off the damage of an attack: 1d10, its dexterity modifier and its level. */
const deflects = (level: number, mod: readonly number[]): string => `1d10+${mod[DEX] + level}`;
const skillAt = (level: number): number => 2 + Math.floor((level - 1) / 4);
const EMPOWERED = (name: string, text: string) => has(name, text, undefined, 6);
const TECHNIQUE = (text: string) => has('Open Hand Technique', text, undefined, 3);
const STUNS = (text: string) => has('Stunning Strike', text, undefined, 5);
const PALM = (text: string) => has('Quivering Palm', text, undefined, 17);
/** What brings the tremors a monk set in somebody to an end, with the harm of that and with none. */
const ENDS_TREMORS = 'End the Vibrations';
const STILLS_TREMORS = 'Still the Vibrations';
/** The rounds of a day. */
const DAY = 14400;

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
      people: 'human',
      past: 'soldier',
      spread: [DEX, WIS, CON, STR, INT, CHA],
      feat: 'alert',
      firsts: { skillful: ['insight'] },
    },
    '5.1': {
      people: 'human',
      past: 'own',
      spread: [DEX, WIS, CON, STR, INT, CHA],
      firsts: { 'past-skills': ['athletics', 'insight'] },
    },
  },
  champion: { '5.2.1': { scores: [0, 4, 0, 0, 4, 0], most: 25 } },
  choices: armsChoices('Monk'),
  features: {
    '5.2.1': [
      MARTIAL,
      UNARMOURED,
      has(
        "Monk's Focus",
        'It has as many focus points as its level, back after a short rest, for Flurry of Blows, Patient Defense, Step of the Wind and Stunning Strike.',
        undefined,
        2
      ),
      MOVES,
      has(
        'Uncanny Metabolism',
        'Once between two long rests, as it rolls initiative, it can get back all its focus points and regain its level + a roll of its martial arts die in hit points.',
        undefined,
        2,
        {
          perDay: 1,
          scale: (level) => ({ onInitiative: { pool: KI, heals: `1d${martialDie(level, '5.2.1')}+${level}` } }),
        }
      ),
      has(
        'Deflect Attacks',
        'When an attack that deals bludgeoning, piercing or slashing damage hits it, it can use its reaction to take 1d10 + its dexterity modifier + its level less, and from level 13 it does so for any kind of damage. Where that leaves none, it can spend a focus point to turn the force on a creature it sees within 5 feet, or within 60 feet for a ranged attack, which takes two rolls of its martial arts die + its dexterity modifier on a dexterity saving throw failed.',
        undefined,
        3,
        {
          pool: KI,
          scale: (level, mod) => ({
            lessens: {
              dice: deflects(level, mod),
              ...(level >= 13 ? { of: 'any' } : {}),
              back: {
                save: 'dex',
                dc: 8 + skillAt(level) + mod[WIS],
                dice: `2d${martialDie(level, '5.2.1')}+${mod[DEX]}`,
              },
            },
          }),
        }
      ),
      TECHNIQUE(
        'To a creature it hits with a strike of its Flurry of Blows it can do one of three things: keep it from making opportunity attacks until the start of its next turn, push it up to 15 feet on a strength saving throw failed, or knock it prone on a dexterity saving throw failed.'
      ),
      FALLS,
      STUNS(
        'Once a turn, as it hits with a monk weapon or an unarmed strike, it can spend a focus point: the creature makes a constitution saving throw or is stunned until the start of the next turn of the monk. One that makes it is slowed to half its speed until then, and the next attack against it has advantage.'
      ),
      EMPOWERED(
        'Empowered Strikes',
        'Its unarmed strikes can deal force damage in place of bludgeoning damage. Already counted in.'
      ),
      EVADES,
      has(
        'Acrobatic Movement',
        'While it wears no armor and carries no shield it can move along walls and across water on its turn, without falling as it moves.',
        undefined,
        9,
        { unclad: { crosses: ['liquid', 'wall'] } }
      ),
      has(
        'Heightened Focus',
        'Its Flurry of Blows is three strikes, and Patient Defense for a focus point gives it two rolls of its martial arts die in temporary hit points. With Step of the Wind for a focus point it can take a willing creature beside it along, large at the most, until the end of its turn, and nobody strikes at that one for it.',
        undefined,
        10
      ),
      has(
        'Self-Restoration',
        'At the end of each of its turns it ends one of these conditions on itself: charmed, frightened or poisoned. Going without food and drink does not exhaust it.',
        undefined,
        10,
        { rids: ['frightened', 'poisoned', 'charmed'], fasts: true }
      ),
      has(
        'Fleet Step',
        'When it takes a bonus action other than Step of the Wind, it can use Step of the Wind right after it.',
        undefined,
        11,
        { afterBonus: { opens: [FLEET, FLEET_FOCUS], but: [WIND, WIND_FOCUS] } }
      ),
      has(
        'Disciplined Survivor',
        'Proficient in all saving throws, already counted in. When it fails one, it can spend a focus point to roll it again, and uses the new roll.',
        undefined,
        14,
        SAVES_AGAIN
      ),
      has(
        'Perfect Focus',
        'When it rolls initiative with 3 focus points or fewer and does not use Uncanny Metabolism, it has 4.',
        undefined,
        15,
        { onInitiative: { pool: KI, upTo: 4, unless: 'Uncanny Metabolism' } }
      ),
      PALM(
        'When it hits with an unarmed strike it can spend 4 points to set vibrations in the creature, which last for as many days as its level. It can end them with an action, or in place of one of the attacks of its Attack action: the creature takes 10d12 force damage, half as much on a constitution saving throw made. It can have but one creature under them at a time, and end them harmlessly whenever it likes.'
      ),
      has(
        'Superior Defense',
        'At the start of its turn it can spend 3 focus points for resistance to all damage but force, for a minute or until it is incapacitated.',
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
        'It has as many ki points as its level, back after a short rest, for Flurry of Blows, Patient Defense, Step of the Wind and Stunning Strike.',
        undefined,
        2
      ),
      until(MOVES, 8),
      has(
        'Unarmored Movement',
        'Its speed is 15 feet more while it wears no armor and carries no shield, and 5 feet more again at levels 10, 14 and 18. Already counted in. It can also move along walls and across water on its turn, without falling as it moves.',
        undefined,
        9,
        { unclad: { crosses: ['liquid', 'wall'] } }
      ),
      has(
        'Deflect Missiles',
        'When a ranged weapon attack hits it, it can use its reaction to take 1d10 + its dexterity modifier + its level less. Where that leaves none, it catches the missile if that is small enough for one hand and it has a hand free, and can spend a ki point to throw it at a creature, 20 feet or at the worst 60 feet far.',
        undefined,
        3,
        {
          pool: KI,
          scale: (level, mod) => ({
            lessens: {
              dice: deflects(level, mod),
              of: 'missile',
              back: {
                missile: true,
                bonus: mod[DEX] + skillAt(level),
                dice: `1d${martialDie(level, '5.1')}`,
                plus: mod[DEX],
              },
            },
          }),
        }
      ),
      TECHNIQUE(
        'To a creature it hits with a strike of its Flurry of Blows it can do one of three things: knock it prone on a dexterity saving throw failed, push it up to 15 feet on a strength saving throw failed, or keep it from taking reactions until the end of the next turn of the monk.'
      ),
      FALLS,
      STUNS(
        'As it hits a creature with a melee weapon attack it can spend a ki point: the creature makes a constitution saving throw or is stunned until the end of the next turn of the monk.'
      ),
      EMPOWERED('Ki-Empowered Strikes', 'Its unarmed strikes count as magical. Already counted in.'),
      EVADES,
      has(
        'Stillness of Mind',
        'It can use its action to end one effect on itself that has it charmed or frightened.',
        undefined,
        7
      ),
      has('Purity of Body', 'Immune to disease and poison. Already counted in.', 'noDisease', 10),
      has(
        'Tranquility',
        'At the end of a long rest it is under a Sanctuary spell until the next one, or until it attacks or casts a spell that affects an enemy.',
        undefined,
        11,
        {
          scale: (level, mod) => ({
            afterLongRest: {
              spell: 'sanctuary',
              dc: 8 + skillAt(level) + mod[WIS],
              gives: { sanctuary: true, endsOnAct: ['attacks', 'castsAtFoe'] },
            },
          }),
        }
      ),
      has(
        'Tongue of the Sun and Moon',
        'It understands all spoken languages, and all that understand a language understand it.',
        undefined,
        13
      ),
      has(
        'Diamond Soul',
        'Proficient in all saving throws, already counted in. When it fails one, it can spend a ki point to roll it again, and uses the new roll.',
        undefined,
        14,
        SAVES_AGAIN
      ),
      has(
        'Timeless Body',
        'It does not grow frail with age, no magic ages it, and it needs neither food nor water.',
        undefined,
        15,
        { ageless: true, sustained: true }
      ),
      PALM(
        'When it hits with an unarmed strike it can spend 3 points to set vibrations in the creature, which last for as many days as its level. It can end them with an action: the creature drops to 0 hit points, or takes 10d10 necrotic damage on a constitution saving throw made. It can have but one creature under them at a time, and end them harmlessly whenever it likes.'
      ),
      has(
        'Empty Body',
        'It can spend 4 ki points as an action to be invisible for a minute, with resistance to all damage but force, and 8 to cast Astral Projection on itself alone, with no material components.',
        undefined,
        18
      ),
      has('Perfect Self', 'When it rolls initiative with no ki points left, it has 4.', undefined, 20, {
        onInitiative: { pool: KI, upTo: 4, ifNone: true },
      }),
    ],
  },
  make: monk,
};

function monk(numbers: Numbers): Made {
  const { level, edition, mod, skill, walk } = numbers;
  const newer = edition === '5.2.1';
  const deft = { mod: mod[DEX], skill, by: 'dex' as const };
  const die = martialDie(level, edition);
  const dc = 8 + skill + mod[WIS];
  const magical = !newer && level >= 6 ? { magical: true } : {};
  const kinds: DamageRoll['type'] = newer && level >= 6 ? ['bludgeoning', 'force'] : 'bludgeoning';
  const pack = kitOf('Monk', numbers);
  const isFree = !pack.armour && !pack.shield;
  const fist = isFree
    ? weapon(UNARMED, [`1d${die}`, kinds], deft, { reach: 5 }, magical)
    : weapon(UNARMED, ['1', kinds], { mod: mod[STR], skill, by: 'str' }, { reach: 5 }, magical);
  const times = level >= 5 ? 2 : 1;
  const armed = armedWith(numbers, {
    trained: trainedOf('Monk', numbers),
    ...(isFree ? { monk: die } : {}),
    pack,
    times,
  });
  const store = { pool: KI, perDay: level, shortRest: 'all' as const };
  const asked = { ability: 'wis' as const, dc };
  const stun = castOfFeature('Stunning Strike', STUNNING_STRIKE, { ...store, ...asked });
  const technique = castOfFeature('Open Hand Technique', OPEN_HAND, asked);
  const tremors = castOfFeature('Quivering Palm', QUIVERING_PALM, {
    ...store,
    ...asked,
    cost: newer ? 4 : 3,
    as: { lasts: level * DAY },
  });
  const endsTremors: CreatureAction = {
    kind: 'save',
    name: ENDS_TREMORS,
    text: newer
      ? 'With an action, or in place of one of the attacks of its Attack action, it ends the vibrations it set in a creature, wherever that is.'
      : 'As an action it ends the vibrations it set in a creature, wherever that is.',
    save: 'con',
    dc,
    endsLaid: QUIVERING_PALM,
    byMagic: true,
    ...(newer
      ? { fail: { damage: [{ dice: '10d12', type: 'force' }] }, half: true }
      : { fail: { drops: true }, made: { damage: [{ dice: '10d10', type: 'necrotic' }] } }),
  };
  const stillsTremors: SmallAction = {
    kind: 'ends',
    name: STILLS_TREMORS,
    text: 'It ends the vibrations it set in a creature with no harm to that one, at no action.',
    letsGo: QUIVERING_PALM,
    free: true,
  };
  const blows = [fist, ...armed.blows].map(({ name }) => name);
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: blows }],
    attackAction: true,
    ...(newer && level >= 17 ? { swap: { of: [ENDS_TREMORS] } } : {}),
  };
  const flurryStrike: AttackAction = {
    ...fist,
    name: FLURRY_STRIKE,
    text: 'One of the strikes of its Flurry of Blows.',
    stepOnly: true,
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
    ...(newer ? {} : { after: 'attackAction' as const }),
    ...store,
  };
  const patient: SmallAction[] = newer
    ? [
        { kind: 'slip', name: 'Patient Defense', text: 'It disengages as a bonus action.' },
        {
          kind: 'dodge',
          name: 'Patient Defense (Focus)',
          text:
            level >= 10
              ? 'It spends a point to take both the Disengage and the Dodge action as a bonus action. It gains two rolls of its martial arts die in temporary hit points.'
              : 'It spends a point to take both the Disengage and the Dodge action as a bonus action.',
          slips: true,
          ...(level >= 10 ? { gives: { tempHp: `2d${die}`, until: 'sourceStart' as const } } : {}),
          ...store,
        },
      ]
    : [
        {
          kind: 'dodge',
          name: 'Patient Defense',
          text: 'It spends a point to take the Dodge action as a bonus action.',
          ...store,
        },
      ];
  const farther = { leapTimes: 2, until: 'turnEnd' } as const;
  const along = newer && level >= 10 ? { brings: 1 } : {};
  const steps: SmallAction[] = newer
    ? [
        { kind: 'move', name: WIND, text: 'It dashes as a bonus action.', move: 1 },
        {
          kind: 'move',
          name: WIND_FOCUS,
          text: 'It spends a point to disengage and dash as a bonus action, and jumps twice as far for the turn.',
          move: 1,
          slips: true,
          gives: farther,
          ...along,
          ...store,
        },
      ]
    : [
        {
          kind: 'move',
          name: WIND,
          text: 'It spends a point to dash as a bonus action, and jumps twice as far for the turn.',
          move: 1,
          gives: farther,
          ...store,
        },
        {
          kind: 'slip',
          name: 'Step of the Wind (Disengage)',
          text: 'It spends a point to disengage as a bonus action, and jumps twice as far for the turn.',
          gives: farther,
          ...store,
        },
      ];
  const rightAfter = { free: true, opened: true } as const;
  const fleet: SmallAction[] = [
    { kind: 'move', name: FLEET, text: 'Right after another bonus action it dashes.', move: 1, ...rightAfter },
    {
      kind: 'move',
      name: FLEET_FOCUS,
      text: 'Right after another bonus action it spends a point to disengage and dash, and jumps twice as far for the turn.',
      move: 1,
      slips: true,
      gives: farther,
      ...along,
      ...rightAfter,
      ...store,
    },
  ];
  const guards: SmallAction = {
    kind: 'gives',
    name: 'Superior Defense',
    text: 'At the start of its turn it spends 3 points for resistance to all damage but force, for a minute or until it is incapacitated.',
    free: true,
    atStart: true,
    gives: { resists: ALL_BUT_FORCE, whileUp: true },
    lasts: 10,
    ...store,
    takes: 3,
  };
  const fades: SmallAction = {
    kind: 'gives',
    name: 'Empty Body',
    text: 'It spends 4 points as an action to be invisible for a minute, with resistance to all damage but force.',
    gives: { conditions: ['invisible'], resists: ALL_BUT_FORCE },
    lasts: 10,
    ...store,
    takes: 4,
  };
  const projects = castOfFeature('Empty Body (Astral Projection)', 'astral-projection', {
    ...store,
    text: 'It spends 8 points to cast Astral Projection on itself alone, with no material components.',
    cost: 8,
    ability: 'wis',
    without: ['material'],
    as: { on: 'self' },
  });
  const calms: SmallAction = {
    kind: 'heal',
    name: 'Stillness of Mind',
    text: 'As an action it ends one effect on itself that has it charmed or frightened.',
    dice: '0',
    on: 'self',
    conditions: ['charmed', 'frightened'],
    endsOne: true,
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
    ...(newer ? {} : { after: 'meleeAttack' as const }),
  };
  return {
    guard: { base: BARE_AC, by: ['wis'], noShield: true },
    trainedIn: armourTrainingOf('Monk', numbers),
    speed: { walk: walk + (isFree && level >= 2 ? 10 + 5 * stepsAt(level, [6, 10, 14, 18]) : 0) },
    skills: skillsOf(numbers),
    ...(!newer && level >= 10 ? { immune: ['poison'], conditionImmune: ['poisoned'] } : {}),
    arms: armed.arms,
    actions: [
      ...(times > 1 ? [twice] : []),
      fist,
      ...armed.blows,
      ...(!newer && level >= 6 ? [whole] : []),
      ...(!newer && level >= 7 ? [calms] : []),
      ...(level >= 17 ? [endsTremors] : []),
      ...(!newer && level >= 18 ? [fades, projects] : []),
    ],
    bonus: [
      ...armed.other,
      ...(isFree ? [bonusFist] : []),
      ...(level >= 2 ? [flurry, flurryStrike, ...patient, ...steps] : []),
      ...(level >= 3 ? [technique] : []),
      ...(level >= 5 ? [stun] : []),
      ...(level >= 17 ? [tremors, stillsTremors] : []),
      ...(newer && level >= 6 ? [whole] : []),
      ...(newer && level >= 11 ? fleet : []),
      ...(newer && level >= 18 ? [guards] : []),
    ],
  };
}

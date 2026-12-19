import {
  CHA,
  CON,
  DEX,
  has,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  STR,
  until,
  VEX,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { EXTRA_ATTACK_TEXT, SAVAGE } from '@axe/domain/rules5e/roles/shared-features';
import type { CreatureAction, SmallAction } from '@axe/domain/rules5e/rules-data';

const RAGE = 'Rage';
const UNARMOURED = has(
  'Unarmored Defense',
  'While it wears no armor, its armor class is 10 + its dexterity modifier + its constitution modifier. Already counted in.'
);
const RECKLESS = has(
  'Reckless Attack',
  'It strikes recklessly with its first melee attack of each turn: its melee attacks have advantage that turn, and attacks against it have advantage until its next turn.',
  'reckless',
  2
);
const SENSES_DANGER = has('Danger Sense', 'Advantage on dexterity saving throws while it can act.', 'dangerSense', 2);
const FAST = has(
  'Fast Movement',
  'Its speed is 10 feet more while it wears no heavy armor. Already counted in.',
  undefined,
  5
);
const FERAL = has('Feral Instinct', 'Advantage on initiative.', 'quickToAct', 7);
const RELENTLESS_RAGE = has(
  'Relentless Rage',
  'If it drops to 0 hit points while raging, it can make a constitution saving throw of difficulty 10, 5 more each time after the first, to drop to 1 instead, or to twice its level by the newer rules. Ruled by hand.',
  undefined,
  11
);
const PERSISTENT = has(
  'Persistent Rage',
  'Its rage ends early only if it falls unconscious or chooses to end it. Already counted in.',
  undefined,
  15
);
const MIGHT = has(
  'Indomitable Might',
  'If its total for a strength check is less than its strength score, it can use that score in place of the total. Ruled by hand.',
  undefined,
  18
);
const MINDLESS = has('Mindless Rage', 'It cannot be charmed or frightened while raging. Ruled by hand.', undefined, 6);
const ENDURES = has(
  'Relentless Endurance',
  'Once between two long rests, when it is reduced to 0 hit points but not killed outright, it drops to 1 hit point instead. Ruled by hand.'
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
      origin: 'Orc Soldier',
      scores: [17, 13, 15, 8, 12, 10],
      grows: [1, 0, 1, 0, 0, 0],
      shape: { senses: { darkvision: 120 } },
    },
    '5.1': {
      origin: 'Half-Orc',
      scores: [17, 13, 15, 8, 12, 10],
      grows: [1, 0, 1, 0, 0, 0],
      shape: { senses: { darkvision: 60 } },
    },
  },
  champion: {
    '5.2.1': { scores: [4, 0, 4, 0, 0, 0], most: 25 },
    '5.1': { scores: [4, 0, 4, 0, 0, 0], most: 24 },
  },
  features: {
    '5.2.1': [
      ENDURES,
      SAVAGE,
      UNARMOURED,
      has(
        'Weapon Mastery',
        'One hit with its handaxe gives it advantage on its next attack against that creature before the end of its next turn. Cleaving with its greataxe into a second creature is ruled by hand.'
      ),
      RECKLESS,
      SENSES_DANGER,
      has(
        'Primal Knowledge',
        'While raging it can make acrobatics, intimidation, perception, stealth and survival checks with strength. Ruled by hand.',
        undefined,
        3
      ),
      has(
        'Frenzy',
        'While raging, the first creature it hits on each of its turns takes as many d6 more as its rage adds to its damage.',
        'oncePerTurnBlow',
        3,
        { with: RAGE, scale: (level) => ({ hit: { damage: [{ dice: frenzied(level), type: 'same' }] } }) }
      ),
      FAST,
      MINDLESS,
      FERAL,
      has('Instinctive Pounce', 'As it enters its rage it can move up to half its speed. Ruled by hand.', undefined, 7),
      has(
        'Brutal Strike',
        'Striking recklessly, it can give up advantage on one strength attack to deal 1d10 more, 2d10 from level 17, and to push its target 15 feet or slow it by 15 feet, and from level 13 to stagger or sunder it. Ruled by hand.',
        undefined,
        9
      ),
      has(
        'Retaliation',
        'When a creature within 5 feet damages it, it can use its reaction to make a melee attack against that creature. Ruled by hand.',
        undefined,
        10
      ),
      RELENTLESS_RAGE,
      has(
        'Intimidating Presence',
        'As a bonus action, once between two long rests, creatures of its choice within 30 feet make a wisdom saving throw or are frightened for a minute. Ruled by hand.',
        undefined,
        14
      ),
      PERSISTENT,
      MIGHT,
      has(
        'Primal Champion',
        'Its strength and constitution are 4 higher, up to 25. Already counted in.',
        undefined,
        20
      ),
    ],
    '5.1': [
      ENDURES,
      has(
        'Savage Attacks',
        'On a critical hit with a melee weapon it rolls one of the damage dice of the weapon once more. Ruled by hand.'
      ),
      UNARMOURED,
      RECKLESS,
      SENSES_DANGER,
      has(
        'Frenzy',
        'While raging it can make one melee weapon attack as a bonus action on each of its turns, and is exhausted by a level once the rage ends. Ruled by hand.',
        undefined,
        3
      ),
      FAST,
      MINDLESS,
      FERAL,
      ...[1, 2, 3].map((dice, at) =>
        until(
          has(
            'Brutal Critical',
            `On a critical hit with a melee attack it rolls ${dice} more of the damage dice of the weapon. Ruled by hand.`,
            undefined,
            [9, 13, 17][at]
          ),
          [12, 16, 20][at]
        )
      ),
      has(
        'Intimidating Presence',
        'As an action it frightens one creature within 30 feet that fails a wisdom saving throw, until the end of its next turn. Ruled by hand.',
        undefined,
        10
      ),
      RELENTLESS_RAGE,
      has(
        'Retaliation',
        'When a creature within 5 feet damages it, it can use its reaction to make a melee weapon attack against that creature. Ruled by hand.',
        undefined,
        14
      ),
      PERSISTENT,
      MIGHT,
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

function barbarian({ level, edition, mod, skill }: Numbers): Made {
  const newer = edition === '5.2.1';
  const strong = { mod: mod[STR], skill, by: 'str' as const };
  const axe = weapon('Greataxe', ['1d12', 'slashing'], strong, { reach: 5 });
  const handaxe = weapon(
    'Handaxe',
    ['1d6', 'slashing'],
    strong,
    { reach: 5, range: [20, 60] },
    newer ? { effect: VEX } : {}
  );
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: EXTRA_ATTACK_TEXT,
    steps: [{ times: 2, of: [axe.name, handaxe.name] }],
  };
  const endless = !newer && level >= 20;
  const rage: SmallAction = {
    kind: 'gives',
    name: RAGE,
    text: newer
      ? 'As a bonus action it rages for as long as it keeps fighting: it has resistance to bludgeoning, piercing and slashing damage, and its melee attacks with strength deal more. Advantage on strength checks and saving throws is ruled by hand.'
      : 'As a bonus action it rages for a minute: it has resistance to bludgeoning, piercing and slashing damage, and its melee attacks with strength deal more. Advantage on strength checks and saving throws is ruled by hand.',
    ...(endless ? {} : { perDay: 2 + stepsAt(level, [3, 6, 12, 17]) }),
    ...(newer ? { shortRest: 'one' as const } : {}),
    lasts: newer ? 100 : 10,
    gives: {
      resists: ['bludgeoning', 'piercing', 'slashing'],
      hits: [{ dice: `${2 + stepsAt(level, [9, 16])}`, type: 'same' }],
      hitsBy: 'strength',
    },
  };
  const rush: SmallAction = {
    kind: 'move',
    name: 'Adrenaline Rush',
    text: 'It dashes as a bonus action, as often between two rests as its proficiency bonus. The temporary hit points it gains with it are ruled by hand.',
    move: 1,
    perDay: skill,
    shortRest: 'all',
  };
  return {
    ac: 10 + mod[DEX] + mod[CON],
    speed: { walk: level >= 5 ? 40 : 30 },
    skills: {
      athletics: mod[STR] + skill,
      perception: mod[WIS] + skill,
      survival: mod[WIS] + skill,
      intimidation: mod[CHA] + skill,
    },
    actions: [...(level >= 5 ? [twice] : []), axe, handaxe],
    bonus: [rage, ...(newer ? [rush] : [])],
  };
}

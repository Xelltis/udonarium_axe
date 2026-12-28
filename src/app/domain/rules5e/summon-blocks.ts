import { animatedThingOf, isAnimatedThing } from '@axe/domain/rules5e/animated-things';
import type { Bestiary, CalledBlock } from '@axe/domain/rules5e/battle';
import { calledRemade } from '@axe/domain/rules5e/called-remade';
import { helperNamed, isHelper } from '@axe/domain/rules5e/conjured-helpers';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { looseMade } from '@axe/domain/rules5e/loose-objects';
import { inVariant } from '@axe/domain/rules5e/monster-variants';
import type {
  AttackAction,
  Creature,
  CreatureAction,
  CreatureSize,
  DamageKind,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { turnedThingOf } from '@axe/domain/rules5e/turned-things';
import { wondrousCreatureOf } from '@axe/domain/rules5e/wondrous-creatures';

/** The stat blocks spells call up of their own, which no monster of the books is. */
export const SUMMON_BLOCKS = ['draconic-spirit', 'giant-insect', 'animated-object', 'otherworldly-steed'] as const;
export type SummonBlock = (typeof SUMMON_BLOCKS)[number];

/** The kinds of damage a draconic spirit may breathe, of those it resists. */
export const SPIRIT_BREATHS = ['acid', 'cold', 'fire', 'lightning', 'poison'] as const satisfies readonly DamageKind[];

/** The forms a giant insect may take. */
export const INSECT_FORMS = ['centipede', 'spider', 'wasp'] as const;

/** The kinds a steed of the other planes may be of, and what its slam deals for each. */
export const STEED_FORMS = { celestial: 'radiant', fey: 'psychic', fiend: 'necrotic' } as const satisfies Readonly<
  Partial<Record<CreatureType, DamageKind>>
>;

/** Whether an id is that of a stat block of a spell's own. */
export function isSummonBlock(id: string): id is SummonBlock {
  return (SUMMON_BLOCKS as readonly string[]).includes(id);
}

/**
 * The stat block of a spell's own, as a spell cast at a level by a caster of some numbers calls it up, or
 * undefined for one the edition has no such block for or that is asked of a form it has not.
 */
export function summonBlockOf(id: string, block: CalledBlock, edition: RulesEdition): Creature | undefined {
  if (isHelper(id)) return helperNamed(id);
  if (id === 'animated-object') return edition === '5.1' ? objectOf51(block) : objectOf521(block);
  if (edition !== '5.2.1') return undefined;
  switch (id) {
    case 'draconic-spirit':
      return spiritOf(block);
    case 'giant-insect':
      return insectOf(block);
    case 'otherworldly-steed':
      return steedOf(block);
    default:
      return undefined;
  }
}

function base(
  id: string,
  name: string,
  size: CreatureSize,
  type: CreatureType,
  scores: number[],
  rest: Partial<Creature> & Pick<Creature, 'ac' | 'hp' | 'speed'>
): Creature {
  const saves = scores.map((score) => Math.floor((score - 10) / 2));
  return {
    id,
    name,
    size,
    type,
    alignment: 'neutral',
    initiative: saves[1],
    hitDice: '',
    scores,
    saves,
    passivePerception: 10 + saves[4],
    cr: 0,
    xp: 0,
    ...rest,
  };
}

function melee(name: string, bonus: number, reach: number, damage: AttackAction['hit'], text: string): AttackAction {
  return { name, text, kind: 'attack', to: 'melee', bonus, reach, hit: damage };
}

function spiritOf({ level, bonus, dc, form }: CalledBlock): Creature | undefined {
  const breath = SPIRIT_BREATHS.find((one) => one === form) ?? 'fire';
  const actions: CreatureAction[] = [
    {
      name: 'Multiattack',
      text: "The spirit makes a number of Rend attacks equal to half the spell's level (round down), and it uses Breath Weapon.",
      kind: 'multi',
      steps: [
        { times: Math.floor(level / 2), of: ['Rend'] },
        { times: 1, of: ['Breath Weapon'] },
      ],
    },
    melee(
      'Rend',
      bonus,
      10,
      { damage: [{ dice: `1d6+${4 + level}`, type: 'piercing' }] },
      "Melee Attack Roll: Bonus equals your spell attack modifier, reach 10 feet. Hit: 1d6 + 4 + the spell's level Piercing damage."
    ),
    {
      name: 'Breath Weapon',
      text: 'Dexterity Saving Throw: DC equals your spell save DC, each creature in a 30-foot Cone. Failure: 2d6 damage of a type this spirit has Resistance to (your choice when you cast the spell). Success: Half damage.',
      kind: 'save',
      save: 'dex',
      dc,
      area: { shape: 'cone', size: 30 },
      fail: { damage: [{ dice: '2d6', type: breath }] },
      half: true,
    },
  ];
  return base('draconic-spirit', 'Draconic Spirit', 'large', 'dragon', [19, 14, 17, 10, 14, 14], {
    ac: 14 + level,
    hp: 50 + 10 * Math.max(0, level - 5),
    speed: { walk: 30, fly: 60, swim: 30 },
    resists: [...SPIRIT_BREATHS],
    conditionImmune: ['charmed', 'frightened', 'poisoned'],
    senses: { blindsight: 30, darkvision: 60 },
    passivePerception: 12,
    traits: [
      {
        name: 'Shared Resistances',
        text: 'When you summon the spirit, choose one of its Resistances. You have Resistance to the chosen damage type until the spell ends.',
      },
    ],
    actions,
  });
}

function insectOf({ level, bonus, dc, form }: CalledBlock): Creature | undefined {
  const shape = INSECT_FORMS.find((one) => one === form) ?? 'spider';
  const blows = shape === 'spider' ? ['Poison Jab', 'Web Bolt'] : ['Poison Jab'];
  const actions: CreatureAction[] = [
    {
      name: 'Multiattack',
      text: "The insect makes a number of attacks equal to half this spell's level (round down).",
      kind: 'multi',
      steps: [{ times: Math.floor(level / 2), of: blows }],
    },
    melee(
      'Poison Jab',
      bonus,
      10,
      {
        damage: [
          { dice: `1d6+${3 + level}`, type: 'piercing' },
          { dice: '1d4', type: 'poison' },
        ],
      },
      "Melee Attack Roll: Bonus equals your spell attack modifier, reach 10 ft. Hit: 1d6 + 3 plus the spell's level Piercing damage plus 1d4 Poison damage."
    ),
  ];
  if (shape === 'spider') {
    actions.push({
      name: 'Web Bolt',
      text: "Ranged Attack Roll: Bonus equals your spell attack modifier, range 60 ft. Hit: 1d10 + 3 plus the spell's level Bludgeoning damage, and the target's Speed is reduced to 0 until the start of the insect's next turn.",
      kind: 'attack',
      to: 'ranged',
      bonus,
      range: [60, 60],
      hit: {
        damage: [{ dice: `1d10+${3 + level}`, type: 'bludgeoning' }],
        gives: { speedTimes: 0, until: 'sourceStart' },
      },
    });
  }
  return base('giant-insect', 'Giant Insect', 'large', 'beast', [17, 13, 15, 4, 14, 3], {
    ac: 11 + level,
    hp: 30 + 10 * Math.max(0, level - 4),
    speed: { walk: 40, climb: 40, ...(shape === 'wasp' ? { fly: 40 } : {}) },
    senses: { darkvision: 60 },
    passivePerception: 12,
    traits: [
      {
        name: 'Spider Climb',
        text: 'The insect can climb difficult surfaces, including along ceilings, without needing to make an ability check.',
        does: 'spiderClimb',
      },
    ],
    actions,
    ...(shape === 'centipede'
      ? {
          bonus: [
            {
              name: 'Venomous Spew',
              text: "Constitution Saving Throw: Your spell save DC, one creature the insect can see within 10 feet. Failure: The target has the Poisoned condition until the start of the insect's next turn.",
              kind: 'save',
              save: 'con',
              dc,
              range: 10,
              targets: 1,
              fail: { conditions: [{ is: 'poisoned', until: 'sourceStart' }] },
            },
          ],
        }
      : {}),
  });
}

function steedOf({ level, bonus, dc, form }: CalledBlock): Creature | undefined {
  const kind = (Object.keys(STEED_FORMS) as (keyof typeof STEED_FORMS)[]).find((one) => one === form) ?? 'fiend';
  const bonusActions: CreatureAction[] = [];
  if (kind === 'fiend') {
    bonusActions.push({
      name: 'Fell Glare',
      text: 'Wisdom Saving Throw: DC equals your spell save DC, one creature within 60 feet the steed can see. Failure: The target has the Frightened condition until the end of your next turn.',
      kind: 'save',
      save: 'wis',
      dc,
      range: 60,
      targets: 1,
      perDay: 1,
      fail: { conditions: [{ is: 'frightened', until: 'sourceEnd' }] },
    });
  }
  if (kind === 'fey') {
    bonusActions.push({
      name: 'Fey Step',
      text: 'The steed teleports, along with its rider, to an unoccupied space of your choice up to 60 feet away from itself.',
      kind: 'step',
      distance: 60,
      perDay: 1,
      withRiders: true,
    });
  }
  return base('otherworldly-steed', 'Otherworldly Steed', 'large', kind, [18, 12, 14, 6, 12, 8], {
    ac: 10 + level,
    hp: 5 + 10 * level,
    hitDice: `${level}d10`,
    speed: { walk: 60, ...(level >= 4 ? { fly: 60 } : {}) },
    passivePerception: 11,
    traits: [
      {
        name: 'Life Bond',
        text: "When you regain Hit Points from a level 1+ spell, the steed regains the same number of Hit Points if you're within 5 feet of it.",
      },
    ],
    actions: [
      melee(
        'Otherworldly Slam',
        bonus,
        5,
        { damage: [{ dice: `1d8+${level}`, type: STEED_FORMS[kind] }] },
        "Melee Attack Roll: Bonus equals your spell attack modifier, reach 5 ft. Hit: 1d8 plus the spell's level of Radiant (Celestial), Psychic (Fey), or Necrotic (Fiend) damage."
      ),
    ],
    ...(bonusActions.length > 0 ? { bonus: bonusActions } : {}),
  });
}

/** The numbers of an object of each size the older animation makes: hit points, armour, attack and damage, Strength and Dexterity. */
const OBJECTS_51: Readonly<Record<string, readonly [number, number, number, string, number, number]>> = {
  tiny: [20, 18, 8, '1d4+4', 4, 18],
  small: [25, 16, 6, '1d8+2', 6, 14],
  medium: [40, 13, 5, '2d6+1', 10, 12],
  large: [50, 10, 6, '2d10+2', 14, 10],
  huge: [80, 10, 8, '2d12+4', 18, 6],
};

/** How a thing life was put into goes about by the older rules: on its legs, or in the air for want of any, unless it is fast to something. */
function goingOf51(thing: string | undefined): Creature['speed'] {
  const { hasLegs, isFixed } = looseMade(thing ?? '') ?? {};
  if (isFixed) return { walk: 0 };
  return hasLegs ? { walk: 30 } : { walk: 0, fly: 30, hover: true };
}

function objectOf51({ form, thing }: CalledBlock): Creature | undefined {
  const numbers = OBJECTS_51[form ?? 'tiny'];
  if (!numbers) return undefined;
  const [hp, ac, attack, dice, str, dex] = numbers;
  return base('animated-object', 'Animated Object', form as CreatureSize, 'construct', [str, dex, 10, 3, 3, 1], {
    ac,
    hp,
    speed: goingOf51(thing),
    senses: { blindsight: 30, blindBeyond: true },
    passivePerception: 6,
    actions: [
      melee(
        'Slam',
        attack,
        5,
        { damage: [{ dice, type: looseMade(thing ?? '')?.deals ?? 'bludgeoning' }] },
        'An animated object is a construct with AC, hit points, attacks, Strength, and Dexterity determined by its size.'
      ),
    ],
  });
}

/** The newer animation's numbers by size: hit points, the dice of a slam, and those each level of slot above the fifth adds. */
const OBJECTS_521: Readonly<Record<string, readonly [number, string, string, boolean]>> = {
  tiny: [10, '1d4', '1d4', false],
  small: [10, '1d4', '1d4', false],
  medium: [10, '1d4', '1d4', false],
  large: [20, '2d6', '1d6', true],
  huge: [40, '2d12', '1d12', true],
};

function objectOf521({ level, bonus, plus, form }: CalledBlock): Creature | undefined {
  const numbers = OBJECTS_521[form ?? 'medium'];
  if (!numbers) return undefined;
  const [hp, dice, more, addsPlus] = numbers;
  const above = Math.max(0, level - 5);
  const count = Number(dice.split('d')[0]) + above * Number(more.split('d')[0]);
  const face = dice.split('d')[1];
  const thrown = above > 0 && more.split('d')[1] !== face ? `${dice}+${above}${more.slice(1)}` : `${count}d${face}`;
  const flat = 3 + (addsPlus ? plus : 0);
  return base('animated-object', 'Animated Object', form as CreatureSize, 'construct', [16, 10, 10, 3, 3, 1], {
    ac: 15,
    hp,
    speed: { walk: 30 },
    actions: [
      melee(
        'Slam',
        bonus,
        5,
        { damage: [{ dice: `${thrown}+${flat}`, type: 'force' }] },
        'Melee Attack Roll: Bonus equals your spell attack modifier, reach 5 ft. Hit: Force damage equal to 1d4 + 3 (Medium or smaller), 2d6 + 3 + your spellcasting ability modifier (Large), or 2d12 + 3 + your spellcasting ability modifier (Huge).'
      ),
    ],
  });
}

/** The bestiary made of the monsters of each book, by the edition it is for: a board asks for it each time it is read. */
const MADE = new WeakMap<readonly Creature[], Map<RulesEdition, Bestiary>>();

/**
 * The creatures a fight by an edition may call up or turn somebody into: those of its books, the stat blocks of its
 * spells, and the things somebody may be turned into (see `turnedThingOf`). A stat block is one and the same creature
 * each time it is asked for of the same level and numbers, so that what is worked out of a creature once holds for it.
 */
export function bestiaryOf(all: readonly Creature[], edition: RulesEdition): Bestiary {
  const known = MADE.get(all) ?? new Map<RulesEdition, Bestiary>();
  MADE.set(all, known);
  const bestiary = known.get(edition) ?? madeOf(all, edition);
  known.set(edition, bestiary);
  return bestiary;
}

function madeOf(all: readonly Creature[], edition: RulesEdition): Bestiary {
  const written = new Map(all.map((one) => [one.id, one]));
  const byId = new Map(all.map((one) => [one.id, inVariant(one)]));
  const settledAs = (id: string, settled: string): Creature | undefined => {
    const creature = written.get(id);
    return creature && inVariant(creature, settled);
  };
  const blocks = new Map<string, Creature | undefined>();
  const blockOf = (id: string, block: CalledBlock): Creature | undefined => {
    const key = JSON.stringify([id, block]);
    if (!blocks.has(key)) blocks.set(key, summonBlockOf(id, block, edition));
    return blocks.get(key);
  };
  return {
    all,
    of: ({ id, block, type, countsAs, made, settled, copy }) => {
      if (copy) return copy;
      if (isAnimatedThing(id)) return animatedThingOf(id, byId, edition);
      const ofBook = settled === undefined ? byId.get(id) : settledAs(id, settled);
      const creature = block ? blockOf(id, block) : (ofBook ?? wondrousCreatureOf(id, edition) ?? turnedThingOf(id));
      return creature && calledRemade(creature, { type, countsAs, made });
    },
  };
}

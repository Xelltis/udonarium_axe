import { type AdventurerRole, featuresOf } from '@axe/domain/rules5e/adventurer-features';
import { castingOfRole } from '@axe/domain/rules5e/adventurer-spells';
import type {
  AttackAction,
  Creature,
  CreatureAction,
  DamageKind,
  HitEffect,
  RulesEdition,
  SaveAction,
  SmallAction,
} from '@axe/domain/rules5e/rules-data';
import { CLANKING, modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';

export { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';

/** The highest level an adventurer here grows to. */
export const MOST_LEVEL = 5;

/** The experience each level begins at, from the first. */
const LEVEL_XP: readonly number[] = [0, 300, 900, 2700, 6500];

/** The level so much experience comes to, up to the highest here. */
export function levelOf(xp: number): number {
  let level = 1;
  for (let at = 1; at < LEVEL_XP.length; at++) if (xp >= LEVEL_XP[at]) level = at + 1;
  return level;
}

/** The experience a level begins at, that of the highest here for one past it. */
export function xpAtLevel(level: number): number {
  return LEVEL_XP[Math.min(LEVEL_XP.length, Math.max(1, Math.floor(level))) - 1];
}

/** The experience the next level begins at, or null for one who grows no further. */
export function nextLevelXp(level: number): number | null {
  return LEVEL_XP[level] ?? null;
}

/** What an adventurer is by the people it is of and by its past, as an edition of the rules has them. */
interface Birth {
  /** What it goes by: its people, and its past where the edition has one of that name. */
  origin: string;
  /** The scores at the first level: an array spread out, and what its people or its past adds to it. */
  scores: readonly number[];
  /** What the fourth level adds to which scores. */
  grows: readonly number[];
  shape?: Partial<Creature>;
  /** Hit points more for each level. */
  tough?: number;
  /** Whether its proficiency counts for who acts first. */
  isAlert?: boolean;
}

interface RoleSheet {
  name: string;
  die: number;
  saves: readonly number[];
  born: Record<RulesEdition, Birth>;
  make: (numbers: Numbers) => Made;
}

const SHEETS: Readonly<Record<AdventurerRole, RoleSheet>> = {
  fighter: {
    name: 'Fighter',
    die: 10,
    saves: [0, 2],
    born: {
      '5.2.1': { origin: 'Human Soldier', scores: [17, 13, 15, 8, 12, 10], grows: [1, 0, 1, 0, 0, 0], isAlert: true },
      '5.1': { origin: 'Human', scores: [16, 14, 15, 9, 13, 11], grows: [2, 0, 0, 0, 0, 0] },
    },
    make: fighter,
  },
  cleric: {
    name: 'Cleric',
    die: 8,
    saves: [4, 5],
    born: {
      '5.2.1': {
        origin: 'Dwarf Acolyte',
        scores: [13, 12, 14, 8, 17, 11],
        grows: [0, 0, 0, 0, 1, 1],
        shape: { senses: { darkvision: 120 }, resists: ['poison'] },
        tough: 1,
      },
      '5.1': {
        origin: 'Hill Dwarf Acolyte',
        scores: [14, 10, 15, 8, 16, 12],
        grows: [0, 0, 0, 0, 2, 0],
        shape: { speed: { walk: 25 }, senses: { darkvision: 60 }, resists: ['poison'] },
        tough: 1,
      },
    },
    make: cleric,
  },
  rogue: {
    name: 'Rogue',
    die: 8,
    saves: [1, 3],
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
    make: rogue,
  },
  wizard: {
    name: 'Wizard',
    die: 6,
    saves: [3, 4],
    born: {
      '5.2.1': {
        origin: 'High Elf Sage',
        scores: [8, 14, 14, 17, 12, 10],
        grows: [0, 0, 1, 1, 0, 0],
        shape: { senses: { darkvision: 60 } },
      },
      '5.1': {
        origin: 'High Elf',
        scores: [8, 16, 13, 16, 12, 10],
        grows: [0, 0, 0, 2, 0, 0],
        shape: { senses: { darkvision: 60 } },
      },
    },
    make: wizard,
  },
};

interface Numbers {
  level: number;
  edition: RulesEdition;
  mod: readonly number[];
  skill: number;
}

type Made = Pick<Creature, 'ac' | 'actions' | 'skills'> & Partial<Creature>;

/**
 * An adventurer of a role and a level, made to the same shape as a monster so that it fights the same way:
 * somebody built step by step as an edition of the rules tells it, with the array of scores spread out, a
 * people and a past, and all that its calling brings it up to its level.
 */
export function adventurerOf(role: AdventurerRole, level: number, edition: RulesEdition): Creature {
  const lv = Math.min(MOST_LEVEL, Math.max(1, Math.floor(level)));
  const { name, die, saves, born, make } = SHEETS[role];
  const { origin, scores: first, grows, shape, tough = 0, isAlert } = born[edition];
  const scores = first.map((score, at) => score + (lv >= 4 ? grows[at] : 0));
  const mod = scores.map(modifierOf);
  const skill = proficiencyOf(lv);
  const more = lv * (mod[2] + tough);
  const made = make({ level: lv, edition, mod, skill });
  return {
    id: role,
    name,
    origin,
    size: 'medium',
    type: 'humanoid',
    alignment: 'neutral good',
    initiative: mod[1] + (isAlert ? skill : 0),
    hp: die + (lv - 1) * (die / 2 + 1) + more,
    hitDice: `${lv}d${die}${plus(more)}`,
    speed: { walk: 30 },
    scores,
    saves: mod.map((one, at) => one + (saves.includes(at) ? skill : 0)),
    passivePerception: 10 + (made.skills?.['perception'] ?? mod[4]),
    cr: lv,
    xp: 0,
    traits: featuresOf(role, lv, edition),
    ...shape,
    ...made,
  };
}

function plus(bonus: number): string {
  return bonus === 0 ? '' : bonus > 0 ? `+${bonus}` : `${bonus}`;
}

/** A blow with a weapon that adds an ability to the roll, and to its damage unless it is the other hand's. */
function weapon(
  name: string,
  [dice, type]: readonly [dice: string, type: DamageKind],
  { mod, skill }: { mod: number; skill: number },
  reach: Partial<Pick<AttackAction, 'reach' | 'range'>>,
  { effect = {}, ...more }: Partial<AttackAction> & { effect?: HitEffect } = {}
): AttackAction {
  return {
    kind: 'attack',
    name,
    text: '',
    to: reach.reach && reach.range ? 'either' : reach.range ? 'ranged' : 'melee',
    bonus: mod + skill,
    ...reach,
    hit: { damage: [{ dice: `${dice}${plus(more.offHand ? Math.min(0, mod) : mod)}`, type }], ...effect },
    ...more,
  };
}

/** What the mastery of a weapon adds, which only the newer edition has. */
const SAP: HitEffect = { gives: { attacksBadly: true, once: true, until: 'sourceStart' } };
const VEX: HitEffect = { gives: { easyToHit: true, once: true, ownOnly: true, until: 'sourceEnd' } };
const DRAG: HitEffect = { gives: { speed: -10, until: 'sourceStart' } };

function fighter({ level, edition, mod, skill }: Numbers): Made {
  const newer = edition === '5.2.1';
  const strong = { mod: mod[0], skill };
  const longsword = weapon('Longsword', ['1d8', 'slashing'], strong, { reach: 5 }, newer ? { effect: SAP } : {});
  const javelin = weapon(
    'Javelin',
    ['1d6', 'piercing'],
    strong,
    { reach: 5, range: [30, 120] },
    newer ? { effect: DRAG } : {}
  );
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: 'It attacks twice with one action.',
    steps: [{ times: 2, of: [longsword.name, javelin.name] }],
  };
  const wind: SmallAction = {
    kind: 'heal',
    name: 'Second Wind',
    text: 'It gets back some of its own hit points as a bonus action.',
    dice: `1d10+${level}`,
    on: 'self',
    perDay: !newer ? 1 : level >= 4 ? 3 : 2,
    shortRest: newer ? 'one' : 'all',
  };
  const surge: SmallAction = {
    kind: 'surge',
    name: 'Action Surge',
    text: newer
      ? 'It takes one more action in its turn, other than to cast a spell.'
      : 'It takes one more action in its turn.',
    perDay: 1,
    shortRest: 'all',
    free: true,
  };
  return {
    ac: level >= 5 ? 20 : 19,
    tags: ['shield', CLANKING],
    skills: {
      athletics: mod[0] + skill,
      intimidation: mod[5] + skill,
      perception: mod[4] + skill,
      survival: mod[4] + skill,
      ...(newer ? { acrobatics: mod[1] + skill } : {}),
    },
    actions: [...(level >= 5 ? [twice] : []), longsword, javelin],
    bonus: [wind, ...(level >= 2 ? [surge] : [])],
  };
}

function cleric(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  return {
    ac: 18,
    tags: ['shield', CLANKING],
    skills: {
      insight: mod[4] + skill,
      medicine: mod[4] + skill,
      persuasion: mod[5] + skill,
      religion: mod[3] + skill,
    },
    actions: [
      weapon('Warhammer', ['1d8', 'bludgeoning'], { mod: mod[0], skill }, { reach: 5 }),
      castingOfRole('cleric', numbers),
      ...(level >= 2 ? channelled(numbers, edition === '5.2.1') : []),
    ],
  };
}

/** What a cleric channels the power of its god into, all of it out of one store. */
function channelled({ level, mod, skill }: Numbers, newer: boolean): CreatureAction[] {
  const store = {
    pool: 'Channel Divinity',
    perDay: newer ? 2 : 1,
    shortRest: newer ? ('one' as const) : ('all' as const),
  };
  const dc = 8 + skill + mod[4];
  const spark = `1d8${plus(mod[4])}`;
  const turn: SaveAction = {
    kind: 'save',
    name: 'Turn Undead',
    text: 'Undead that fail their saving throw do nothing but flee for a minute, or until they are hurt.',
    save: 'wis',
    dc,
    area: { shape: 'emanation', size: 30 },
    only: ['undead'],
    fail: {
      ...(level >= 5 && newer ? { damage: [{ dice: `${Math.max(1, mod[4])}d8`, type: 'radiant' }] } : {}),
      ...(level >= 5 && !newer ? { killsOfChallenge: 0.5 } : {}),
      conditions: [
        { is: 'frightened', until: 'hurt' },
        { is: 'incapacitated', until: 'hurt' },
      ],
    },
    ...store,
  };
  const sparks: CreatureAction[] = [
    {
      kind: 'heal',
      name: 'Divine Spark (Healing)',
      text: 'It gives back hit points to somebody else within 30 feet.',
      dice: spark,
      range: 30,
      on: 'others',
      ...store,
    },
    {
      kind: 'save',
      name: 'Divine Spark (Harm)',
      text: 'It hurts somebody within 30 feet, by half as much on a saving throw made.',
      save: 'con',
      dc,
      range: 30,
      half: true,
      fail: { damage: [{ dice: spark, type: ['radiant', 'necrotic'] }] },
      ...store,
    },
  ];
  const preserve: SmallAction = {
    kind: 'heal',
    name: 'Preserve Life',
    text: 'It shares out so many hit points among those within 30 feet, and brings nobody past half of all they have.',
    dice: `${5 * level}`,
    range: 30,
    upToHalf: true,
    shared: true,
    ...store,
  };
  return [turn, ...(newer ? sparks : []), ...(level >= (newer ? 3 : 2) ? [preserve] : [])];
}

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
  const deft = { mod: mod[1], skill };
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
  return {
    ac: (level >= 3 ? 12 : 11) + mod[1],
    skills: {
      acrobatics: mod[1] + skill,
      insight: mod[4] + skill,
      investigation: mod[3] + skill,
      perception: mod[4] + skill,
      'sleight-of-hand': mod[1] + skill * 2,
      stealth: mod[1] + skill * 2,
    },
    actions: [...(newer ? [both, sword, dagger] : [sword]), bow],
    ...(bonus.length > 0 ? { bonus } : {}),
  };
}

function wizard(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  const isScholar = edition === '5.2.1' && level >= 2;
  return {
    ac: 13 + mod[1],
    tags: ['elf'],
    skills: {
      arcana: mod[3] + skill * (isScholar ? 2 : 1),
      history: mod[3] + skill,
      insight: mod[4] + skill,
      investigation: mod[3] + skill,
      perception: mod[4] + skill,
    },
    actions: [
      weapon('Dagger', ['1d4', 'piercing'], { mod: mod[1], skill }, { reach: 5, range: [20, 60] }),
      castingOfRole('wizard', numbers),
    ],
  };
}

/** A potion anybody may drink or pour into somebody else. */
export const HEALING_POTION = 'Potion of Healing';

/** The same creature with so many healing potions in its pack. */
export function withPotions(creature: Creature, count: number, edition: RulesEdition): Creature {
  if (count <= 0) return creature;
  const potion: CreatureAction = {
    kind: 'heal',
    name: HEALING_POTION,
    text: 'Drunk, or given to somebody within 5 feet.',
    dice: '2d4+2',
    range: 5,
    perDay: count,
  };
  const list = edition === '5.2.1' ? 'bonus' : 'actions';
  return { ...creature, [list]: [...(creature[list] ?? []), potion] };
}

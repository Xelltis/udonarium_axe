import type { Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeBackLent } from '@axe/domain/rules5e/conditions';
import type {
  AttackAction,
  Creature,
  CreatureAction,
  CreatureTrait,
  DamageKind,
  HitEffect,
  RulesEdition,
  SpellKnown,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { CLANKING, modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** The four who go down into a dungeon when nobody brings a character of their own. */
export const ADVENTURER_ROLES = ['fighter', 'cleric', 'rogue', 'wizard'] as const;
export type AdventurerRole = (typeof ADVENTURER_ROLES)[number];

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

interface RoleSheet {
  die: number;
  /** The scores at the first level, by edition: an array spread out, and what background or birth adds. */
  scores: Record<RulesEdition, number[]>;
  /** What the fourth level adds to which scores. */
  grows: Record<RulesEdition, number[]>;
  saves: number[];
}

const SHEETS: Readonly<Record<AdventurerRole, RoleSheet>> = {
  fighter: {
    die: 10,
    scores: { '5.2.1': [17, 13, 15, 8, 12, 10], '5.1': [16, 14, 15, 9, 13, 11] },
    grows: { '5.2.1': [1, 0, 1, 0, 0, 0], '5.1': [2, 0, 0, 0, 0, 0] },
    saves: [0, 2],
  },
  cleric: {
    die: 8,
    scores: { '5.2.1': [13, 12, 14, 8, 17, 11], '5.1': [14, 13, 15, 9, 16, 11] },
    grows: { '5.2.1': [0, 0, 0, 0, 1, 1], '5.1': [0, 0, 0, 0, 2, 0] },
    saves: [4, 5],
  },
  rogue: {
    die: 8,
    scores: { '5.2.1': [8, 17, 15, 12, 13, 10], '5.1': [9, 16, 15, 13, 14, 11] },
    grows: { '5.2.1': [0, 1, 1, 0, 0, 0], '5.1': [0, 2, 0, 0, 0, 0] },
    saves: [1, 3],
  },
  wizard: {
    die: 6,
    scores: { '5.2.1': [8, 14, 14, 17, 12, 10], '5.1': [9, 14, 15, 16, 13, 11] },
    grows: { '5.2.1': [0, 0, 1, 1, 0, 0], '5.1': [0, 0, 0, 2, 0, 0] },
    saves: [3, 4],
  },
};

/** Spell slots of one who casts for a living, by level and then by level of slot. */
const SLOTS: readonly Record<string, number>[] = [
  { '1': 2 },
  { '1': 3 },
  { '1': 4, '2': 2 },
  { '1': 4, '2': 3 },
  { '1': 4, '2': 3, '3': 2 },
];

interface Numbers {
  level: number;
  edition: RulesEdition;
  mod: number[];
  skill: number;
}

/** An adventurer of a role and a level, made to the same shape as a monster so that it fights the same way. */
export function adventurerOf(role: AdventurerRole, level: number, edition: RulesEdition): Creature {
  const lv = Math.min(MOST_LEVEL, Math.max(1, Math.floor(level)));
  const sheet = SHEETS[role];
  const scores = sheet.scores[edition].map((score, at) => score + (lv >= 4 ? sheet.grows[edition][at] : 0));
  const mod = scores.map(modifierOf);
  const skill = proficiencyOf(lv);
  const saves = mod.map((one, at) => one + (sheet.saves.includes(at) ? skill : 0));
  const each = Math.ceil((sheet.die + 1) / 2) + mod[2];
  const hp = sheet.die + mod[2] + each * (lv - 1);
  const make = { fighter, cleric, rogue, wizard }[role];
  return {
    id: role,
    name: NAMES[role],
    size: 'medium',
    type: 'humanoid',
    alignment: 'neutral good',
    initiative: mod[1],
    hp,
    hitDice: `${lv}d${sheet.die}${mod[2] >= 0 ? '+' : ''}${mod[2] * lv}`,
    speed: { walk: 30 },
    scores,
    saves,
    passivePerception: 10 + mod[4] + (role === 'rogue' || role === 'cleric' ? skill : 0),
    cr: lv,
    xp: 0,
    ...make({ level: lv, edition, mod, skill }),
  };
}

const NAMES: Readonly<Record<AdventurerRole, string>> = {
  fighter: 'Fighter',
  cleric: 'Cleric',
  rogue: 'Rogue',
  wizard: 'Wizard',
};

type Made = Pick<Creature, 'ac' | 'actions'> & Partial<Creature>;

function plus(bonus: number): string {
  return bonus === 0 ? '' : bonus > 0 ? `+${bonus}` : `${bonus}`;
}

function weapon(
  name: string,
  { dice, type, bonus, mod }: { dice: string; type: DamageKind; bonus: number; mod: number },
  reach: Partial<Pick<AttackAction, 'reach' | 'range'>>,
  more: HitEffect = {}
): AttackAction {
  const to = reach.reach && reach.range ? 'either' : reach.range ? 'ranged' : 'melee';
  return {
    kind: 'attack',
    name,
    text: '',
    to,
    bonus,
    ...reach,
    hit: { damage: [{ dice: `${dice}${plus(mod)}`, type }], ...more },
  };
}

/** What the mastery of a weapon adds, which only the newer edition has. */
const SAP: HitEffect = { gives: { attacksBadly: true, once: true, until: 'sourceStart' } };
const VEX: HitEffect = { gives: { easyToHit: true, once: true, ownOnly: true, until: 'sourceEnd' } };
const DRAG: HitEffect = { gives: { speed: -10, until: 'sourceStart' } };

function fighter({ level, edition, mod, skill }: Numbers): Made {
  const bonus = mod[0] + skill;
  const newer = edition === '5.2.1';
  const blows = [
    weapon('Longsword', { dice: '1d8', type: 'slashing', bonus, mod: mod[0] }, { reach: 5 }, newer ? SAP : {}),
    weapon(
      'Javelin',
      { dice: '1d6', type: 'piercing', bonus, mod: mod[0] },
      { reach: 5, range: [30, 120] },
      newer ? DRAG : {}
    ),
  ];
  const twice: CreatureAction = {
    kind: 'multi',
    name: 'Extra Attack',
    text: '',
    steps: [{ times: 2, of: blows.map((one) => one.name) }],
  };
  return {
    ac: 19,
    tags: ['shield', CLANKING],
    skills: { athletics: mod[0] + skill, perception: mod[4] + skill },
    actions: [...(level >= 5 ? [twice] : []), ...blows],
    bonus: [
      {
        kind: 'heal',
        name: 'Second Wind',
        text: '',
        dice: `1d10+${level}`,
        on: 'self',
        perDay: newer ? (level >= 4 ? 3 : 2) : 1,
        shortRest: 'all',
      },
      ...(level >= 2
        ? [{ kind: 'surge' as const, name: 'Action Surge', text: '', perDay: 1, shortRest: 'all' as const, free: true }]
        : []),
    ],
    ...(level >= 3 ? { traits: [{ name: 'Improved Critical', text: '', does: 'sharpCrit' as const }] } : {}),
  };
}

function casting(
  { level, mod, skill }: Numbers,
  at: 3 | 4,
  spells: { cantrips: string[]; byLevel: string[][] },
  taken = 0
): SpellsAction {
  const slots = { ...SLOTS[level - 1] };
  slots['1'] -= taken;
  const known: SpellKnown[] = spells.cantrips.map((spell) => ({ spell }));
  spells.byLevel.forEach((list, index) => {
    if (slots[`${index + 1}`]) known.push(...list.map((spell) => ({ spell, slot: index + 1 })));
  });
  return {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: at === 3 ? 'int' : 'wis',
    dc: 8 + skill + mod[at],
    bonus: skill + mod[at],
    spells: known,
    slots,
  };
}

function cleric(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  const newer = edition === '5.2.1';
  const uses = newer ? 2 : 1;
  const dc = 8 + skill + mod[4];
  const divine: CreatureAction[] = [];
  if (level >= 2) {
    divine.push({
      kind: 'save',
      name: 'Turn Undead',
      text: '',
      save: 'wis',
      dc,
      area: { shape: 'emanation', size: 30 },
      only: ['undead'],
      fail: {
        conditions: [
          { is: 'frightened', until: 'hurt' },
          ...(newer ? [{ is: 'incapacitated' as const, until: 'hurt' as const }] : []),
        ],
      },
      pool: 'Channel Divinity',
      perDay: uses,
      shortRest: 'all',
    });
  }
  if (level >= (newer ? 3 : 2)) {
    divine.push({
      kind: 'heal',
      name: 'Preserve Life',
      text: '',
      dice: `${5 * level}`,
      range: 30,
      upToHalf: true,
      pool: 'Channel Divinity',
      perDay: uses,
      shortRest: 'all',
    });
  }
  const life: CreatureTrait[] =
    level >= (newer ? 3 : 1) ? [{ name: 'Disciple of Life', text: '', does: 'discipleOfLife' }] : [];
  return {
    ac: 18,
    tags: ['shield', CLANKING],
    skills: { religion: mod[3] + skill, insight: mod[4] + skill, perception: mod[4] + skill },
    actions: [
      weapon(
        'Mace',
        { dice: '1d6', type: 'bludgeoning', bonus: mod[0] + skill, mod: mod[0] },
        { reach: 5 },
        newer ? SAP : {}
      ),
      casting(numbers, 4, {
        cantrips: ['sacred-flame', 'spare-the-dying'],
        byLevel: [
          ['bless', 'cure-wounds', 'healing-word', 'guiding-bolt'],
          ['spiritual-weapon', 'aid', 'lesser-restoration', 'hold-person'],
          ['spirit-guardians', 'mass-healing-word', 'revivify'],
        ],
      }),
      ...divine,
    ],
    ...(life.length > 0 ? { traits: life } : {}),
  };
}

function rogue({ level, edition, mod, skill }: Numbers): Made {
  const newer = edition === '5.2.1';
  const bonus = mod[1] + skill;
  const blade = newer ? { name: 'Shortsword', dice: '1d6' } : { name: 'Rapier', dice: '1d8' };
  const numbers = { type: 'piercing' as const, bonus, mod: mod[1] };
  const traits: CreatureTrait[] = [
    { name: 'Sneak Attack', text: '', does: 'sneakAttack', dice: `${Math.ceil(level / 2)}d6` },
    ...(level >= 5 ? [{ name: 'Uncanny Dodge', text: '', does: 'uncannyDodge' as const }] : []),
  ];
  const cunning: CreatureAction[] = [
    { kind: 'move', name: 'Cunning Action: Dash', text: '', move: 1 },
    { kind: 'slip', name: 'Cunning Action: Disengage', text: '' },
    { kind: 'hide', name: 'Cunning Action: Hide', text: '' },
  ];
  const aim: CreatureAction = {
    kind: 'gives',
    name: 'Steady Aim',
    text: '',
    on: 'self',
    gives: { attacksWell: true, once: true, until: 'sourceEnd' },
  };
  return {
    ac: (level >= 3 ? 12 : 11) + mod[1],
    skills: {
      stealth: mod[1] + skill * 2,
      acrobatics: mod[1] + skill,
      perception: mod[4] + skill,
      'sleight-of-hand': mod[1] + skill * 2,
    },
    actions: [
      weapon(blade.name, { ...numbers, dice: blade.dice }, { reach: 5 }, newer ? VEX : {}),
      weapon('Shortbow', { ...numbers, dice: '1d6' }, { range: [80, 320] }, newer ? VEX : {}),
    ],
    ...(level >= 2 ? { bonus: [...cunning, ...(newer && level >= 3 ? [aim] : [])] } : {}),
    traits,
  };
}

function wizard(numbers: Numbers): Made {
  const { level, edition, mod, skill } = numbers;
  const sculpts = edition === '5.1' && level >= 2;
  return {
    ac: 13 + mod[1],
    skills: { arcana: mod[3] + skill, investigation: mod[3] + skill },
    actions: [
      weapon(
        'Dagger',
        { dice: '1d4', type: 'piercing', bonus: mod[1] + skill, mod: mod[1] },
        { reach: 5, range: [20, 60] }
      ),
      casting(
        numbers,
        3,
        {
          cantrips: ['fire-bolt', 'ray-of-frost'],
          byLevel: [
            ['magic-missile', 'burning-hands', 'sleep', 'shield'],
            ['scorching-ray', 'misty-step', 'shatter'],
            ['fireball', 'counterspell'],
          ],
        },
        1
      ),
    ],
    traits: [
      { name: 'Mage Armor', text: '' },
      ...(sculpts ? [{ name: 'Sculpt Spells', text: '', does: 'sculptSpells' as const }] : []),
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
    text: '',
    dice: '2d4+2',
    range: 5,
    perDay: count,
  };
  const list = edition === '5.2.1' ? 'bonus' : 'actions';
  return { ...creature, [list]: [...(creature[list] ?? []), potion] };
}

const HIT_DICE = 'hitDice';

/** How many hit dice one who goes by levels has left to spend at a rest. */
export function hitDiceLeft(fighter: Fighter): number {
  return hitDiceAt(fighter.creature.cr, fighter.used);
}

/** How many hit dice one of a level has left, by what they have used. */
export function hitDiceAt(level: number, used: Readonly<Record<string, number>> = {}): number {
  return Math.max(0, Math.floor(level) - (used[HIT_DICE] ?? 0));
}

/**
 * A short rest: hit dice are spent while at least half of what one is worth is missing, and what comes back with
 * an hour's rest comes back. A wizard regains some slots by it, once a day.
 */
export function restShort(fighter: Fighter, draw: Draw): number {
  const before = fighter.hp;
  if (fighter.dead) return 0;
  const die = Number(/d(\d+)/.exec(fighter.creature.hitDice)?.[1] ?? 8);
  const con = modifierOf(fighter.creature.scores[2]);
  if (fighter.hp <= 0) fighter.hp = 1;
  while (hitDiceLeft(fighter) > 0 && fighter.maxHp - fighter.hp >= ((die + 1) / 2 + con) / 2) {
    fighter.used[HIT_DICE] = (fighter.used[HIT_DICE] ?? 0) + 1;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + Math.max(1, rollDie(die, draw) + con));
  }
  const { actions, bonus, id } = fighter.creature;
  for (const action of [...(actions ?? []), ...(bonus ?? [])]) {
    if (action.shortRest) delete fighter.used[action.pool ?? action.name];
    if (action.recharge) delete fighter.used[action.name];
  }
  if (id === 'wizard' && !fighter.used['Arcane Recovery']) {
    let back = Math.ceil(fighter.creature.cr / 2);
    for (let level = Math.min(5, back); level >= 1 && back > 0; level--) {
      while (back >= level && (fighter.used[`slot:${level}`] ?? 0) > 0) {
        fighter.used[`slot:${level}`]--;
        back -= level;
        fighter.used['Arcane Recovery'] = 1;
      }
    }
  }
  clearAfterFight(fighter);
  return fighter.hp - before;
}

/** A long rest, after which nothing is spent and nothing is missing. */
export function restLong(fighter: Fighter): void {
  if (fighter.dead) return;
  clearAfterFight(fighter);
  const potions = fighter.used[HEALING_POTION];
  fighter.maxHp += fighter.maxHpLost ?? 0;
  fighter.maxHpLost = undefined;
  fighter.hp = fighter.maxHp;
  fighter.tempHp = 0;
  fighter.used = potions ? { [HEALING_POTION]: potions } : {};
}

/** Takes off a fighter what does not outlast the fight it came in. */
export function clearAfterFight(fighter: Fighter): void {
  takeBackLent(fighter, fighter.effects);
  fighter.effects = [];
  fighter.holding = undefined;
  fighter.spent = freshTurn();
  fighter.reacted = undefined;
  fighter.dodging = undefined;
  fighter.hidden = undefined;
  fighter.crept = undefined;
  fighter.saved = undefined;
  fighter.failed = undefined;
  fighter.steady = undefined;
  fighter.gone = undefined;
}

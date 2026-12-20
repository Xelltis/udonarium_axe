import type {
  Ability,
  AttackAction,
  Creature,
  CreatureTrait,
  DamageKind,
  HitEffect,
  RulesEdition,
  Spell,
  TraitName,
} from '@axe/domain/rules5e/rules-data';
import type { CasterRole, LearningAsked, Ranking, SpellReady } from '@axe/domain/rules5e/spell-learning';

/** The abilities by where they stand among the scores. */
export const STR = 0;
export const DEX = 1;
export const CON = 2;
export const INT = 3;
export const WIS = 4;
export const CHA = 5;

/** What an adventurer comes to at a level, which its calling makes its sheet out of. */
export interface Numbers {
  level: number;
  edition: RulesEdition;
  scores: readonly number[];
  mod: readonly number[];
  skill: number;
  /** The spells it has at hand, chosen and given. */
  ready: readonly SpellReady[];
  /** Its spell slots, by the level of slot. */
  slots: Record<string, number>;
  /** The feats it has taken. */
  feats: readonly string[];
  /** The options of its calling it has chosen, such as invocations or metamagic. */
  options: readonly string[];
  /** What puts whatever else is left to choose in order, the same for the same adventurer. */
  rank: Ranking;
}

export type Made = Pick<Creature, 'ac' | 'actions' | 'skills'> & Partial<Creature>;

/** What an adventurer is by the people it is of and by its past, as an edition of the rules has them. */
export interface Birth {
  /** What it goes by: its people, and its past where the edition has one of that name. */
  origin: string;
  /** The scores at the first level: an array spread out, and what its people or its past adds to it. */
  scores: readonly number[];
  /** What the fourth level adds to which scores, for an adventurer who chooses nothing by chance. */
  grows: readonly number[];
  shape?: Partial<Creature>;
  /** Hit points more for each level. */
  tough?: number;
  /** The level from which it has them, for all its levels, where that is not the first. */
  toughFrom?: number;
  /** Whether its proficiency counts for who acts first. */
  isAlert?: boolean;
  /** The list it chose two cantrips and one level 1 spell of, for the feat of its past. */
  initiate?: string;
  /** The list its people let it choose one cantrip of. */
  cantripOf?: string;
  /** The spells its people give it, at a level. */
  spells?: (level: number) => readonly Omit<SpellReady, 'level'>[];
}

/** Something an adventurer has about it from a level on, and up to one, where it gives way to another. */
export interface Feature {
  from: number;
  to?: number;
  trait: CreatureTrait;
  /** What of it grows with the level, such as how often it may be used. */
  scale?: (level: number) => Partial<CreatureTrait>;
}

/** How a calling casts its spells. */
export interface CastingSheet {
  role: CasterRole;
  /** The ability it casts with. */
  ability: number;
  /** The spells it has without choosing them, at a level. */
  given?: (level: number, edition: RulesEdition) => SpellReady[];
  listsAt?: (level: number, edition: RulesEdition) => readonly string[];
  wider?: (edition: RulesEdition) => readonly string[];
  secretsAt?: (edition: RulesEdition) => LearningAsked['secretsAt'];
  extraAt?: (edition: RulesEdition) => LearningAsked['extraAt'];
  /** What becomes of the spells it has, once chosen, at a level: some cast without a slot, some more. */
  after?: (
    ready: readonly SpellReady[],
    level: number,
    rank: Ranking,
    spells: readonly Spell[],
    edition: RulesEdition
  ) => SpellReady[];
}

/** A choice of its calling it makes at levels, out of a list, such as an invocation of a warlock. */
export interface OptionsSheet {
  /** How many it has chosen by a level. */
  countAt: (level: number, edition: RulesEdition) => number;
  /** What it may choose from, at a level, with what it has chosen so far. */
  from: (
    level: number,
    edition: RulesEdition,
    chosen: readonly string[],
    ready: readonly SpellReady[]
  ) => readonly string[];
}

/** All an edition of the rules tells of a calling, for the adventurer who follows it. */
export interface RoleSheet {
  name: string;
  die: number;
  saves: readonly number[];
  /** The saving throws it is proficient in at a level, where they grow. */
  savesAt?: (level: number, edition: RulesEdition) => readonly number[];
  /** Whether it goes without armour, so that Mage Armor, where it has it, is cast before a fight. */
  unarmoured?: boolean;
  /** The abilities it raises when its level lets it, the first of them first. */
  main: readonly number[];
  born: Record<RulesEdition, Birth>;
  features: Record<RulesEdition, readonly Feature[]>;
  /** The levels beyond the fourth, eighth, twelfth, sixteenth and nineteenth that let it raise an ability. */
  moreGrowth?: readonly number[];
  /** What the twentieth level adds to which scores, and up to what. */
  champion?: Partial<Record<RulesEdition, { scores: readonly number[]; most: number }>>;
  casting?: CastingSheet;
  options?: OptionsSheet;
  make: (numbers: Numbers) => Made;
}

export function plus(bonus: number): string {
  return bonus === 0 ? '' : bonus > 0 ? `+${bonus}` : `${bonus}`;
}

/** Something it has about it from a level on, and what the rules here do for it, where they do anything. */
export function has(
  name: string,
  text: string,
  does?: TraitName,
  from = 1,
  { scale, ...more }: Partial<CreatureTrait> & Pick<Feature, 'scale'> = {}
): Feature {
  return { from, trait: { name, text, ...(does ? { does } : {}), ...more }, ...(scale ? { scale } : {}) };
}

/** The same, up to a level, where something of the same name takes its place after it. */
export function until(feature: Feature, to: number): Feature {
  return { ...feature, to };
}

/** A blow with a weapon that adds an ability to the roll, and to its damage unless it is the other hand's. */
export function weapon(
  name: string,
  [dice, type]: readonly [dice: string, type: DamageKind],
  { mod, skill, by }: { mod: number; skill: number; by?: Ability },
  reach: Partial<Pick<AttackAction, 'reach' | 'range'>>,
  { effect = {}, ...more }: Partial<AttackAction> & { effect?: HitEffect } = {}
): AttackAction {
  return {
    kind: 'attack',
    name,
    text: '',
    to: reach.reach && reach.range ? 'either' : reach.range ? 'ranged' : 'melee',
    bonus: mod + skill,
    plus: mod,
    ...(by ? { by } : {}),
    ...reach,
    hit: { damage: [{ dice: `${dice}${plus(more.offHand ? Math.min(0, mod) : mod)}`, type }], ...effect },
    ...more,
  };
}

/** What the mastery of a weapon adds, which only the newer edition has. */
export const SAP: HitEffect = { gives: { attacksBadly: true, once: true, until: 'sourceStart' } };
export const VEX: HitEffect = { gives: { easyToHit: true, once: true, ownOnly: true, until: 'sourceEnd' } };
export const SLOW: HitEffect = { gives: { speed: -10, until: 'sourceStart' } };
export const PUSH: HitEffect = { push: 10 };

/** The level of an adventurer of the newer edition at which a count of its calling grows, by the proficiency bonus. */
export function byProficiency(level: number): number {
  return 2 + Math.floor((level - 1) / 4);
}

/** How many times something grows by the levels it grows at: one more at each of them reached. */
export function stepsAt(level: number, at: readonly number[]): number {
  return at.filter((one) => level >= one).length;
}

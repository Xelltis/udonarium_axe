import type { Pack } from '@axe/domain/rules5e/arming';
import type { ArtsSheet, ArtTaken } from '@axe/domain/rules5e/arts';
import type { ChoiceSheet, ChoicesMade, ClassPicks } from '@axe/domain/rules5e/class-choices';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import type { LearningAsked } from '@axe/domain/rules5e/learning-spells';
import { addsNone } from '@axe/domain/rules5e/off-hand';
import type { BornAs } from '@axe/domain/rules5e/origins/origin-kit';
import type { Practised } from '@axe/domain/rules5e/proficiencies';
import type {
  Ability,
  AttackAction,
  Creature,
  CreatureTrait,
  DamageRoll,
  HitEffect,
  Readying,
  RulesEdition,
  Spell,
  SpellChange,
  TraitName,
} from '@axe/domain/rules5e/rules-data';
import type { CasterRole, Ranking, SpellReady } from '@axe/domain/rules5e/spell-learning';
import type { WeaponId } from '@axe/domain/rules5e/weapons';

/** The abilities by where they stand among the scores. */
export const STR = 0;
export const DEX = 1;
export const CON = 2;
export const INT = 3;
export const WIS = 4;
export const CHA = 5;

/** What an adventurer comes to at a level, which its calling makes its sheet out of. */
export interface Numbers {
  /** The level it has in the calling its sheet is made by, and of all it follows together where that is told. */
  level: number;
  whole?: number;
  /** Whether that calling is one it took up beside the one it set out in, which trains it in less. */
  isTakenUp?: true;
  /** Whether what its callings make of it is put together after (see `mixed`). */
  isMixed?: true;
  edition: RulesEdition;
  scores: readonly number[];
  mod: readonly number[];
  skill: number;
  /** What it walks in a turn by its people, in feet, before its calling adds to that. */
  walk: number;
  /** The kinds of weapon its people have it trained with, whatever its calling. */
  trained: readonly WeaponId[];
  /** The spells it has at hand, chosen and given. */
  ready: readonly SpellReady[];
  /** How it may change those as it finishes a long rest, where it may. */
  readies?: Readying;
  /** How else it may change them, at its own choosing. */
  changes?: readonly SpellChange[];
  /** Its spell slots, by the level of slot. */
  slots: Record<string, number>;
  /** What it is proficient with, and what of that it is an expert in. */
  practised: Practised;
  /** The feats it has taken. */
  feats: readonly string[];
  /** What its calling has taught it a few of, such as invocations or ways of bending its spells. */
  arts: readonly ArtTaken[];
  /** What it has chosen by its calling, by the names of the choices, and what asks for whatever is left to choose. */
  picks: ClassPicks;
  made: ChoicesMade;
  /** All it carries to fight with, where that is no longer what it set out with (see `kitOf`). */
  pack?: Pack;
  /** What it has on against blows, where that is not what is in its pack. */
  clothes?: ClothesOver;
  /** All the spells of the edition. */
  book: readonly Spell[];
  /** What puts whatever else is left to choose in order, the same for the same adventurer. */
  rank: Ranking;
}

/** What a calling makes of its sheet; what it wears, and what that gives it, comes of its pack (see `clothed`). */
export type Made = Pick<Creature, 'actions' | 'skills' | 'trainedIn'> & Partial<Omit<Creature, 'ac' | 'wears'>>;

/** Something an adventurer has about it from a level on, and up to one, where it gives way to another. */
export interface Feature {
  from: number;
  to?: number;
  trait: CreatureTrait;
  /** The choice of its calling it is there by, and what has to have been chosen. */
  picked?: readonly [choice: string, option: string];
  /** What of it goes by the level, the ability modifiers and the proficiency bonus, such as how often it may be used. */
  scale?: (level: number, mod: readonly number[], skill: number) => Partial<CreatureTrait>;
  /** What of it goes by what was chosen by its calling, so far as its level has it choose. */
  chosen?: (picks: ClassPicks) => Partial<CreatureTrait>;
  /** What of it is there only while it wears no armour and carries no shield. */
  unclad?: Partial<CreatureTrait>;
}

/** How a calling casts its spells. */
export interface CastingSheet {
  role: CasterRole;
  /** The ability it casts with. */
  ability: number;
  /** The spells it has without choosing them, at a level. */
  given?: (level: number, edition: RulesEdition, picks: ClassPicks) => SpellReady[];
  listsAt?: (level: number, edition: RulesEdition) => readonly string[];
  wider?: (edition: RulesEdition) => readonly string[];
  secretsAt?: (edition: RulesEdition) => LearningAsked['secretsAt'];
  extraAt?: (edition: RulesEdition, picks: ClassPicks) => LearningAsked['extraAt'];
  /** What becomes of the spells it has, once chosen, at a level, such as some that reach farther. */
  after?: (
    ready: readonly SpellReady[],
    asked: { readonly level: number; readonly spells: readonly Spell[]; readonly picks: ClassPicks }
  ) => SpellReady[];
}

/** All an edition of the rules tells of a calling, for the adventurer who follows it. */
export interface RoleSheet {
  name: string;
  die: number;
  saves: readonly number[];
  /** The saving throws it is proficient in at a level, where they grow. */
  savesAt?: (level: number, edition: RulesEdition) => readonly number[];
  /** The abilities it raises when its level lets it, the first of them first. */
  main: readonly number[];
  /** What one of it is by its birth where nobody chose. */
  born: Record<RulesEdition, BornAs>;
  /** The level from which it has a hit point more for each of its levels, where it ever does. */
  toughFrom?: Record<RulesEdition, number>;
  features: Record<RulesEdition, readonly Feature[]>;
  /** The levels beyond the fourth, eighth, twelfth, sixteenth and nineteenth that let it raise an ability. */
  moreGrowth?: readonly number[];
  /** What the twentieth level adds to which scores, and up to what. */
  champion?: Partial<Record<RulesEdition, { scores: readonly number[]; most: number }>>;
  casting?: CastingSheet;
  arts?: ArtsSheet;
  /** What else it chooses by its calling, each added after the others (see `writePicks`). */
  choices?: readonly ChoiceSheet[];
  /** What it may put in place of something it chose as it gains a level, asked at each past the first. */
  trades?: (made: ChoicesMade, edition: RulesEdition, level: number) => void;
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
  { scale, chosen, unclad, ...more }: Partial<CreatureTrait> & Pick<Feature, 'scale' | 'chosen' | 'unclad'> = {}
): Feature {
  const trait = { name, text, ...(does ? { does } : {}), ...more };
  return {
    from,
    trait,
    ...(scale ? { scale } : {}),
    ...(chosen ? { chosen } : {}),
    ...(unclad ? { unclad } : {}),
  };
}

/** The same, only for one who has chosen that. */
export function ifPicked(choice: string, option: string, feature: Feature): Feature {
  return { ...feature, picked: [choice, option] };
}

/** The same, up to a level, where something of the same name takes its place after it. */
export function until(feature: Feature, to: number): Feature {
  return { ...feature, to };
}

/**
 * A blow with a weapon that adds an ability to the roll, and to its damage, with some `harm` more, unless it is the
 * other hand's and adds none to that. Of several kinds of damage it deals the one the target takes worst, the first of
 * them where that is all one.
 */
export function weapon(
  name: string,
  [dice, type]: readonly [dice: string, type: DamageRoll['type']],
  { mod, skill, by, harm = 0 }: { mod: number; skill: number; by?: Ability; harm?: number },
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
    hit: { damage: [{ dice: `${dice}${plus((addsNone(more) ? Math.min(0, mod) : mod) + harm)}`, type }], ...effect },
    ...more,
  };
}

/** What the mastery of a weapon adds, which only the newer edition has. */
export const SAP: HitEffect = { gives: { attacksBadly: true, once: true, until: 'sourceStart' } };
export const VEX: HitEffect & Required<Pick<HitEffect, 'gives'>> = {
  gives: { easyToHit: true, once: true, ownOnly: true, until: 'sourceEnd' },
  ifHarmed: true,
};
export const SLOW: HitEffect = { gives: { slows: 10, until: 'sourceStart' }, ifHarmed: true };
/** The mastery that pushes as far as its wielder likes, or not at all, whoever is no larger than large. */
export const PUSH: HitEffect = { pushes: { feet: 10, noLarger: 'large' } };
/** What the save the mastery that topples may ask goes by. */
export const TOPPLE_NAME = 'Topple';

/** The level of an adventurer of the newer edition at which a count of its calling grows, by the proficiency bonus. */
export function byProficiency(level: number): number {
  return 2 + Math.floor((level - 1) / 4);
}

/** How many times something grows by the levels it grows at: one more at each of them reached. */
export function stepsAt(level: number, at: readonly number[]): number {
  return at.filter((one) => level >= one).length;
}

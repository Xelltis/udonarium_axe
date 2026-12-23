import type { Feature, Numbers } from '@axe/domain/rules5e/adventurer-kit';
import type { ChoiceSheet, ClassPicks } from '@axe/domain/rules5e/class-choices';
import type { BornPractice } from '@axe/domain/rules5e/proficiencies';
import type {
  Ability,
  Creature,
  CreatureAction,
  CreatureSize,
  DamageKind,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import type { CantripTraded } from '@axe/domain/rules5e/spell-changes';
import type { CasterRole, SpellReady } from '@axe/domain/rules5e/spell-learning';
import type { Tongue } from '@axe/domain/rules5e/tongues';
import type { WeaponId } from '@axe/domain/rules5e/weapons';

/** The choice of the people an adventurer is of, and of its past. */
export const PEOPLE = 'people';
export const PAST = 'past';

/** The languages somebody comes with, and how many more it chooses. */
export interface TonguesGiven {
  readonly knows?: readonly Tongue[];
  readonly chooses?: number;
}

/** What somebody may do for being of its people, beside what its calling lets it. */
export interface PeopleDeeds {
  readonly actions?: readonly CreatureAction[];
  readonly bonus?: readonly CreatureAction[];
  readonly reactions?: readonly CreatureAction[];
  /** Those of the actions it may do in place of one of the attacks of its Attack action, by their names. */
  readonly swaps?: readonly string[];
}

/** One of the peoples adventurers are of, as an edition of the rules tells of it. */
export interface People {
  /** The sizes one of it may be, medium where nothing is told. */
  readonly sizes?: readonly CreatureSize[];
  /** What one of it walks in a turn, in feet, 30 where nothing is told. */
  readonly walk?: number;
  readonly senses?: Creature['senses'];
  readonly resists?: (picks: ClassPicks) => readonly DamageKind[];
  /** What it adds to each score, which the newer rules leave to the past. */
  readonly raises?: readonly number[];
  /** To how many abilities it adds none to one adds a point to besides. */
  readonly raisesMore?: number;
  readonly practice?: BornPractice;
  /** The kinds of weapon one of it is trained with, whatever its calling. */
  readonly trained?: readonly WeaponId[];
  readonly tongues?: TonguesGiven;
  readonly features: readonly Feature[];
  /** Hit points more for each level. */
  readonly tough?: number;
  /** The spells it gives, at a level. */
  readonly spells?: (level: number) => readonly Omit<SpellReady, 'level'>[];
  /** What it casts those by, or whether it chooses that. */
  readonly castsBy?: Ability | 'chosen';
  /** The list it lets one choose a cantrip of. */
  readonly cantripOf?: CasterRole;
  /** The cantrips of those it gives that may be changed for others of a list as one finishes a long rest. */
  readonly traded?: readonly CantripTraded[];
  /** What else one of it chooses, such as the dragons it comes of. */
  readonly choices?: readonly ChoiceSheet[];
  /** Whether one of it has a feat of a past besides that of its own. */
  readonly isVersatile?: true;
  /** What kind of humanoid one of it is, for whatever goes by that. */
  readonly tags?: readonly string[];
  readonly deeds?: (numbers: Numbers) => PeopleDeeds;
}

/** What somebody was before it set out, as an edition of the rules tells of it. */
export interface Past {
  /** The abilities the newer rules have it raise some of, by where they stand among the scores. */
  readonly raises?: readonly number[];
  /** The feat it comes with, and the list of that where it settles one. */
  readonly feat?: FeatOfBirth;
  readonly practice?: BornPractice;
  readonly tongues?: TonguesGiven;
  /** How many tools and languages one of it chooses, of whichever of the two it likes. */
  readonly trades?: number;
  readonly features?: readonly Feature[];
}

/** A feat somebody has by its birth. */
export interface FeatOfBirth {
  readonly id: string;
  /** The calling whose list it learns its spells out of, where the feat is one that gives any and its past settles that. */
  readonly list?: CasterRole;
  /** What tells what it chooses by that feat from what it does by another of the same name. */
  readonly tag?: string;
}

/** What one of a calling is by its birth where nobody chose, as an edition of the rules lays it out. */
export interface BornAs {
  readonly people: string;
  readonly past: string;
  /** The abilities in the order its scores are laid out over, the highest first. */
  readonly spread: readonly number[];
  /** The feat it has for being human by the newer rules. */
  readonly feat?: string;
  /** What it is proficient with where its birth has it choose, by the names of the choices. */
  readonly firsts?: Readonly<Record<string, readonly string[]>>;
  /** What the fourth level adds to which scores, for one who chooses nothing by chance. */
  readonly grows?: readonly number[];
}

/** The peoples of an edition, or its pasts, by their ids. */
export type ByEdition<T> = Readonly<Record<RulesEdition, Readonly<Record<string, T>>>>;

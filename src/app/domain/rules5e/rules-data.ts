import type { Arming } from '@axe/domain/rules5e/arming';
import type { Land } from '@axe/domain/rules5e/battle-ground';
import type { CompassWay } from '@axe/domain/rules5e/compelled';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { Element } from '@axe/domain/rules5e/elements';
import type { Finds } from '@axe/domain/rules5e/finding';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import type { GearDeed } from '@axe/domain/rules5e/gear-names';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import type { LampDeed } from '@axe/domain/rules5e/lamp-deeds';
import type { Working } from '@axe/domain/rules5e/outside-spells';
import type { RemainsKind } from '@axe/domain/rules5e/remains';
import { type LowsAs, moreDice } from '@axe/domain/rules5e/rules-dice';
import type { MaterialNeeded } from '@axe/domain/rules5e/spell-materials';
import type { Handled } from '@axe/domain/rules5e/thieving';
import type { AmmoKind, WeaponId } from '@axe/domain/rules5e/weapons';

/** The editions of the rules a room may be played by, the newer first. */
export const RULES_EDITIONS = ['5.2.1', '5.1'] as const;
export type RulesEdition = (typeof RULES_EDITIONS)[number];
export const DEFAULT_RULES_EDITION: RulesEdition = '5.2.1';

/** The value as an edition of the rules, or the newer one where it names none. */
export function asRulesEdition(value: unknown): RulesEdition {
  return RULES_EDITIONS.find((edition) => edition === value) ?? DEFAULT_RULES_EDITION;
}

/** The six abilities, in the order scores and saves are written in. */
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

/** Whether a name is that of an ability. */
export function isAbility(name: string): name is Ability {
  return (ABILITIES as readonly string[]).includes(name);
}

export const DAMAGE_KINDS = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const;

/** The kinds of damage weapons deal of themselves. */
export const STEEL: readonly DamageKind[] = ['bludgeoning', 'piercing', 'slashing'];
export type DamageKind = (typeof DAMAGE_KINDS)[number];

/** Whether something is the name of a kind of damage. */
export function isDamageKind(name: string): name is DamageKind {
  return DAMAGE_KINDS.some((kind) => kind === name);
}

export const CONDITION_NAMES = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const;
export type ConditionName = (typeof CONDITION_NAMES)[number];

/** Whether a name is that of a condition. */
export function isConditionName(name: string): name is ConditionName {
  return (CONDITION_NAMES as readonly string[]).includes(name);
}

export const CREATURE_SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const;
export type CreatureSize = (typeof CREATURE_SIZES)[number];

/** How many cells a creature of a size takes up along a side. */
export const CELLS_OF_SIZE: Readonly<Record<CreatureSize, number>> = {
  tiny: 1,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
};

/**
 * What something may lie on one under alone: a condition, a creature fastened on it (see `Festering.clings`), or a
 * curse or a disease (see `Ailing.ails`).
 */
export type Under = ConditionName | 'clung' | 'ailing';

/** What anybody may do as an action that some may do as a bonus action. */
export type QuickAction = 'dash' | 'slip' | 'hide';

/** Which of those one may do so, and whether only while in dim light or in darkness. */
export interface DoneQuickly {
  takes: readonly QuickAction[];
  inDim?: boolean;
}

/**
 * What somebody does that may end what lies on it: striking at anything, dealing damage by whatever it does, casting a
 * spell, casting one that affects a foe, or using something of its own that goes by a name.
 */
export type EndingDeed = 'attacks' | 'harms' | 'casts' | 'castsAtFoe' | `uses ${string}`;

/** How long what a blow or a spell brings lasts, when nothing else ends it. */
export type EffectEnd =
  | 'sourceStart'
  | 'sourceEnd'
  | 'targetStart'
  | 'targetEnd'
  /** As the turn of the one it is on that it is laid in ends, and not that one's next. */
  | 'turnEnd'
  | 'minute'
  | 'hour'
  | 'spell'
  | 'escape'
  | 'hurt'
  /** As it is hurt by the one it is from, or by one of that one's side. */
  | 'harmed'
  /** As the one it is from, or one of that one's side, does anything harmful to it, struck and hurt or not. */
  | 'wronged'
  /** As it is in the area of the spell it is from no more: it leaves that, or that moves off it or ends. */
  | 'leaves'
  /**
   * As it is cured, which nothing but what ends it does: a spell that says so (see `BoonGiven.curedBy`), the save made
   * again a month on never coming in an adventure, or what lifts a curse or a disease (see `Lifted`).
   */
  | 'cured'
  /** As the one it is on ends a rest, long or short; or a long one alone. */
  | 'shortRest'
  | 'longRest';

/**
 * What one has to be for something to be done to it: `held` in the grip of the one who does it, or not in it
 * (`unheld`); `bound`, restrained by it, or `charmed` by it; grappled, restrained, frightened, incapacitated or prone,
 * by whomever; `down`, alive at 0 hit points; or `charged`, hit by the one who does it at the end of a run in the same
 * turn that its charge goes by, and prone.
 */
export type Need =
  | 'held'
  | 'unheld'
  | 'bound'
  | 'charmed'
  | 'grappled'
  | 'restrained'
  | 'frightened'
  | 'incapacitated'
  | 'prone'
  | 'down'
  | 'charged'
  /** One whose body is made of flesh (see `isOfFlesh`). */
  | 'flesh'
  /** One a stake may be driven through the heart of as things stand (see `CreatureTrait.staked`). */
  | 'staked'
  /** One whose body keeps a form, which what is thrown over it holds (see `isFormed`). */
  | 'formed';

/** Whom of those within its reach something may be done to (see `isFitFor`). */
export interface Fitting {
  /** What one has to be, any one of them; anybody where nothing. */
  needs?: Need[];
  /**
   * Whom it may be done to while the one who does it holds as many by it as it may at one time (see
   * `ConditionGiven.most`): those it holds alone, or nobody; anybody where nothing.
   */
  whileHolding?: 'held' | 'nobody';
  /**
   * The one alone it may be done to, by the id of that one; for what is left of a turn, which no book says of a use.
   */
  onlyAt?: string;
}

export interface DamageRoll {
  dice: string;
  /** One kind, a choice of several, or the kind of the blow it is added to. */
  type: DamageKind | DamageKind[] | 'same';
  /**
   * What has to hold for it to be rolled: `abetted` is that a friend of whoever deals it that can act is within 5 feet
   * of whom it is dealt to, and `surprised` that the latter was taken by surprise and the fight is in its first round;
   * `bloodied` is that the one who deals it is down to half its hit points, and `foeBloodied` that whom it is dealt to
   * is; `duels` is that its weapon is held in one hand with no other weapon in the other, and `smallForm` that it is in a
   * shape of its own of medium size or smaller. What a 20 on the die adds, and what a critical hit does (`crit`), is not
   * doubled as the rest of a critical hit is.
   */
  when?:
    | 'abetted'
    | 'advantage'
    | 'bloodied'
    | 'foeBloodied'
    | 'crit'
    | 'hurt'
    | 'charge'
    | 'duels'
    | 'grappled'
    | 'range'
    | 'surprised'
    | 'twenty';
  /** The kinds of creature it is rolled against, where it is not against all. */
  vs?: CreatureType[];
  /** The kinds of creature it is not rolled against. */
  not?: CreatureType[];
  /** What it takes the place of the first roll for, rather than being added to it. */
  instead?: 'twoHands' | 'range' | 'bloodied' | 'foeBloodied' | 'grappled' | 'charge' | 'advantage' | 'smallForm';
  /** Whether it is rolled against a creature alone, and not against a thing struck, as a section of a wall. */
  creature?: boolean;
  /** Whether it is rolled against a thing alone, that nobody wears or carries, and against no creature. */
  thing?: true;
  /**
   * Whether each of its dice that comes up its highest face has another rolled and added, as many more at most as
   * what it is dealt by lets (see `EffectWhen.bursts`).
   */
  burst?: boolean;
  /**
   * Whether it is dealt in full where only a share of what it goes with is, as to one who saved for half of that, and
   * only where that does any harm.
   */
  whole?: boolean;
  /** Whether being under water has nobody take the less of it, as of scalding steam. */
  scalds?: true;
  /**
   * Whether whoever deals it gains as many temporary hit points as it did harm (`'itself'`), or as all the damage of its
   * kind did that it is dealt with (`'kind'`).
   */
  feeds?: 'itself' | 'kind';
}

/**
 * How one flees the one who brought something on it, on each of its turns, as that has it: by the safest way, taking
 * the Dash action where it can act, as fear has it (`true`); as far from that one as it can get (`'far'`); or as one
 * the older book calls turned (`'turned'`), as far as it can get with the Dash action, never coming nearer that one
 * within 30 feet of it, breaking loose first of what holds it where it can, taking the Dodge action where it has
 * nowhere farther to go, and taking no reactions; so, but that it may come near that one again and only strikes at
 * nobody in passing (`'driven'`); or at least 30 feet farther off on its own feet, the rest of its turn being its own
 * (`'off'`). One with nowhere farther to go does none of that but what it says.
 */
export type Flight = true | 'far' | 'turned' | 'driven' | 'off';

/**
 * What one told a word by a spell does with its next turn: moves toward whoever told it by the shortest way there is,
 * its turn ending where that brings it within 5 feet of them; drops whatever it holds, or falls prone, its turn ending
 * so; spends its turn moving away from them by the fastest means it has; or neither moves nor takes an action or a
 * bonus action. One talked into something does so on each of its turns: it leaves, going away on its own feet till it
 * is out of sight, or it desists from fighting and does no more than look after itself.
 */
export type Command = 'approach' | 'drop' | 'flee' | 'grovel' | 'halt' | 'leave' | 'desist';

/**
 * When one in the power of another may be told by that one what to do: at any time, or on that one's own turns alone,
 * where it takes a reaction only with that one's own as well (see `ConditionGiven.commanded`).
 */
export type Orders = 'anyTime' | 'inTurn';

/**
 * What one in the power of another may be told to do, or `control`: that one deciding all it does (see `ordersOf`); and
 * what one that does as whoever made it commands it may be told besides (see `commandsOf`).
 */
export type OrderSort = 'strike' | 'go' | 'guard' | 'control' | 'fight' | 'hold' | 'heed';

/**
 * What one in the power of another was told to do: to strike somebody, to go to a cell, or to look after itself; to
 * fight whoever is against that other, or to guard the place about a cell, till it is told otherwise; or, on its next
 * turn alone, whatever that other decides then (`heed`).
 */
export type Order =
  | { readonly does: 'strike'; readonly whom: string }
  | { readonly does: 'go'; readonly to: number }
  | { readonly does: 'hold'; readonly at: number }
  | { readonly does: 'guard' | 'fight' | 'heed' };

/**
 * Whom something is asked of by how they take in the one who does it: those that can see that one, those that can hear
 * that one, those that can do either, or those that can do both. One that is deafened hears nobody.
 */
export type Heeding = 'see' | 'hear' | 'seeOrHear' | 'seeAndHear';

/**
 * What alone one may do on each of its turns of what it otherwise would: its action or its bonus action, not both
 * (`'actionOrBonus'`); only one of moving, its action and its bonus action (`'moveActionOrBonus'`); or moving, with
 * neither its action nor its bonus action (`'moveOnly'`); or moving or its action, not both, with no bonus action
 * (`'moveOrAction'`); or `'nothing'` of them at all.
 */
export type OneOf = 'actionOrBonus' | 'moveActionOrBonus' | 'moveOnly' | 'moveOrAction' | 'nothing';

/** A d20 test by what it is made for: an attack roll, an ability check, or a save. */
export type TestKind = 'attack' | 'check' | 'save';

/**
 * What one an attack hit takes off what that deals with a reaction: of an attack of any kind of damage, of one with a
 * weapon from afar alone, of one from afar that deals bludgeoning, piercing or slashing damage (`'ranged'`), or, where
 * nothing is said, of one that does from anywhere; or off
 * any damage it is dealt, by whatever there is (`'harm'`). What it may go on to do where that leaves nothing is done for
 * a point of the trait's pool.
 */
export interface Lessening {
  dice: string;
  of?: 'any' | 'missile' | 'ranged' | 'harm';
  back?: ForceTurned | MissileThrown;
}

/**
 * The save one that the force of an attack is turned on makes, and what it is dealt where that fails: of the same kind,
 * or of the `type` told, as far off as is told, or else as the attack came from near or from afar.
 */
export interface ForceTurned {
  save: Ability;
  dc: number;
  dice: string;
  type?: DamageKind;
  feet?: number;
}

/** How a missile that was caught is thrown back: what is added to hit, and its least die with what is added to it. */
export interface MissileThrown {
  missile: true;
  bonus: number;
  dice: string;
  plus: number;
}

/**
 * What may be done about a d20 test once the die has come up, by whoever rolled it or by somebody near them (see
 * `afterTest`). Where nothing else is said it is one's own test, and one that failed.
 */
export interface Mending {
  tests: readonly TestKind[];
  /** Whether it may be done about a roll of damage just as well (see `cutDamage`). */
  harm?: true;
  /**
   * Whether the test is rolled `again`, dice are added to it or it `takes` them off, `either` of those as it helps the
   * side of whoever does it, the die becomes a `twenty`, or the test `comes` off whatever it came to.
   */
  how: 'again' | 'add' | 'takes' | 'either' | 'twenty' | 'comes';
  /** What a save has to be against, any one of them: a spell of one of some schools, or what creatures of some kinds do. */
  against?: {
    readonly schools?: readonly string[];
    readonly kinds?: readonly CreatureType[];
    /** Whether a spell has to be aimed at whoever saves alone. */
    readonly alone?: true;
  };
  dice?: string;
  /** Whether only the die that counts is rolled again, and not the whole test. */
  oneDie?: boolean;
  /** What is added to the test rolled again, and whether that has a reason more to be the better. */
  plus?: number;
  better?: boolean;
  /** Whose test it is: that of somebody else of its side or its own, of somebody against it, or of anybody. */
  whose?: 'friends' | 'foes' | 'any';
  /** How near they have to be, in feet, and whether it has to see them. */
  feet?: number;
  sees?: boolean;
  /** Whether it does nothing about one who cannot hear it, or whom nothing charms. */
  heard?: boolean;
  /** Whether it takes its reaction. */
  reaction?: boolean;
  /** Whether nobody does it who is incapacitated. */
  able?: true;
  /** Whether it is settled on before anybody is told whether the test comes off. */
  untold?: boolean;
  /** Whether it may be done where nobody knows yet what the test has to come to, as well as told that. */
  anyTime?: true;
  /** Whether nothing is spent where the test fails all the same. */
  keeps?: boolean;
  /** Whether the test is to be the attack roll of a spell, once for each of those. */
  spells?: true;
  /** What a save has to be of, and which conditions what it is against has to bring, any one of them. */
  save?: Ability;
  brings?: readonly ConditionName[];
  /** Whether it is done in a turn of its own alone, about a roll at one it hunts before all others (see `slaying`). */
  favored?: true;
}

/** Who stands for anybody at all among those one is inured to the doing of (see `SaveAsked.inures`). */
export const WHOEVER = '*';

/**
 * What breaking a staff deals those about it: so many times the charges it holds, to those within ten feet of it, within
 * twenty and within thirty.
 */
export type StaffBroken = readonly [near: number, further: number, far: number];

/**
 * How many attacks one may make while something is on it: one melee or ranged attack in each of its turns, by whatever
 * means (`'turn'`), or one alone of the several the Attack action would give it (`'attackAction'`).
 */
export type OneAttack = 'turn' | 'attackAction';

/**
 * How something slows the casting of the one it is on: a spell of one action it casts takes effect only on its next
 * turn where a d20 comes up 11 or more, its action then spent to finish it (`'delayed'`); or a spell with gestures to
 * it fails one time in four (`'somatic'`).
 */
export type SlowCasting = 'delayed' | 'somatic';

/**
 * The hit a spell cast as a bonus action immediately after its caster hits is cast after, or what a calling lets one do
 * then (see `Spell.afterHit`): once for a hit, whatever else follows the same one.
 */
export interface AfterHit {
  /**
   * What the hit is struck with: a melee weapon or an unarmed strike (`'melee'`), any weapon (`'weapon'`), an unarmed
   * strike alone (`'unarmed'`), that or one of the weapons of monks (`'monks'`, see `isOfMonks`), or anything there is,
   * a spell among it (`'any'`).
   */
  by: 'melee' | 'weapon' | 'unarmed' | 'monks' | 'any';
  /** Whether what was hit is to be a creature, and not any target. */
  creature?: true;
  /** The attacks alone it may follow, any one of them, by their names. */
  with?: readonly string[];
  /** Whether it is done but once in a turn, whoever's turn that is. */
  once?: true;
  /** What of the one who struck has to lie on the one hit, by its name. */
  marked?: string;
  /** Whether the hit is to have dealt damage. */
  harming?: true;
  /** The largest whoever was hit may be. */
  noLarger?: CreatureSize;
}

/** The ways a caster may learn to bend its spells, in the order they are told of. */
export const BEND_WAYS = [
  'quickened',
  'subtle',
  'careful',
  'distant',
  'empowered',
  'extended',
  'heightened',
  'seeking',
  'transmuted',
  'twinned',
] as const;

/** One of the ways of {@link BEND_WAYS}. */
export type BendWay = (typeof BEND_WAYS)[number];

/**
 * A way of bending spells, and the uses of what is counted by a name that takes: as many as the level where it says so.
 */
export interface SpellBending {
  way: BendWay;
  pool: string;
  uses: number | 'level';
}

/**
 * How one bends its spells the better while an effect of its own of a name lies on it: as many ways at once, or one on
 * each of its turns that takes no uses of anything.
 */
export interface BendsWell {
  while: string;
  most?: number;
  free?: true;
}

/**
 * How one meets the saves of a spell: it makes the first with no roll, which harms it not at all where it is
 * `unharmed`, and all of them so where it is `spared`, or rolls them at a disadvantage, the first alone where that is
 * said.
 */
export interface SpellMet {
  spell: string;
  how: 'sure' | 'unharmed' | 'worse' | 'worseOnce' | 'spared';
}

/** What a spell deals the one it lies on as each turn of that one begins, while the spell lasts. */
export interface Burns {
  damage: DamageRoll[];
  /** The save then made against the spell, which ends the spell where it is made. */
  save?: Ability;
  /** The condition the spell brings that the one it lies on is dealt it under, and only under. */
  while?: Under;
}

/**
 * How what goes on harming one is put an end to with an action: a fire put out, a wound stanched, a thing pulled off.
 * It is done to oneself, or by whoever is within 5 feet as well where `others` may; it takes a check where one is said,
 * and it is done lying down where it is done by rolling on the ground (`rolls`).
 */
export interface Tending {
  how: 'douse' | 'stanch' | 'detach' | 'pull' | 'study';
  others?: boolean;
  /** Its difficulty is that of the spell that left it, where none is told. */
  check?: { ability: Ability; skill?: string; dc?: number };
  /** Whether the whole spell that left it ends with it. */
  ends?: 'spell';
  rolls?: boolean;
}

/** What a blow, or a save failed, leaves on one that goes on harming it turn after turn, till it is put an end to. */
export interface Festering {
  damage: DamageRoll[];
  /**
   * When it is dealt, as each turn of the one it is on begins where nothing is said: as each ends (`'end'`), or as each
   * turn of the one it is from begins (`'sourceStart'`).
   */
  at?: 'end' | 'sourceStart';
  /** Whether it is hit points lost, and no damage: nothing resists it, and temporary hit points take none of it. */
  loss?: boolean;
  /**
   * Whether each hit more of the one it is from with the blow that left it has it deal that much more, no save asked.
   */
  grows?: boolean;
  /** What it is, where one who has such a one already, whoever left it, is given no other: a fire, a wound of hell. */
  kind?: 'fire' | 'wound';
  /**
   * How large a cube it fills where the one it is on stands as it is left, in feet, for what stays there: it deals
   * nothing to one farther off than so many feet, and is dealt the turn it is left as well (see `placeOf`).
   */
  stands?: { feet: number; within: number };
  /** How many hit points it takes in all at the most, after which it is over. */
  most?: number;
  /** How it is put an end to with an action. */
  tended?: Tending;
  /**
   * The save made each time it would be dealt, which spares one of it that time where it is made, and puts an end to it
   * once that has been so often, where it says how often.
   */
  asks?: { save: Ability; dc: number; made?: number };
  /**
   * The save the one it is on may make each time once it has been dealt, which puts an end to it and to all like it: to
   * whatever goes on harming that one and has such a save.
   */
  closes?: { save: Ability; dc: number };
  /**
   * The save made as each turn of the one it is on ends, which takes one of its dice off what it deals from then on,
   * where it is made: with none of them left it is over, and whatever came with it.
   */
  wanes?: { save: Ability; dc: number };
  /** Whether the hit points lost to it come back by rest alone (see `kept-wounds`). */
  seals?: true;
  /** Whether it is poison at work, which whatever ends the poisoned condition ends as well. */
  venom?: true;
  /**
   * Whether it is the one it is from itself, fastened on the one it is on: it goes where that one goes, and is off it
   * as it moves by itself, for five feet of its movement, or as either is dead or gone.
   */
  clings?: boolean;
  /** Whether the one it is on takes half of what the one it is from is dealt (see `EffectOn.shares`). */
  shares?: boolean;
  /** Whether magical healing ends it, or that of a spell alone (`'spell'`). */
  healed?: boolean | 'spell';
  while?: Under;
  until?: EffectEnd;
  /** Whether it ends as the one it is from dies. */
  whileAlive?: true;
}

/**
 * How one a spell holds breaks loose with its action, as the words of the spell say: by a check of Strength, or of
 * Strength or Dexterity as it chooses (`by`), with athletics added to the one of Strength where `skilled`.
 */
export interface Escapes {
  by: 'str' | 'either';
  skilled: boolean;
  /**
   * The checks that free the one held, each against a difficulty of its own, one of which is chosen, in place of the
   * one told by the rest: by what ability and skill, and whether it breaks what holds that one apart.
   */
  ways?: readonly EscapeWay[];
  /**
   * Whether a creature within reach of the one held may spend its own action on the check, to free that one; where it
   * is `'pull'`, it is the check of those alone, and the one held breaks loose as of any grapple.
   */
  others?: 'reach' | 'pull';
  /** Whether breaking loose ends the spell, and not the condition alone. */
  ends?: 'spell';
  /** Whether one broken loose is out of the area that held it, at the nearest space outside it. */
  putsOut?: boolean;
  /** What another who tries to free the one held is dealt for it, or who does free it alone, where that is told. */
  stings?: { damage: DamageRoll[]; ifFreed?: true };
  /** How much piercing damage the one held is dealt for each try that fails, whoever makes it. */
  bites?: number;
  /** Whether nobody who has failed the check once tries it again within the day. */
  onceADay?: true;
}

/** Where somebody anchored itself: at which cell, and how many feet up from the ground, less than nothing in a pit. */
export interface Anchor {
  readonly at: number;
  readonly up: number;
}

/**
 * A poison by what it goes by, and what that is on: a weapon by the name of the blow struck with it, so many pieces of
 * a kind of ammunition that are `left` to shoot, or the next of what is `laid` down, a trap or caltrops, that the one it
 * is on lays (see `envenom`).
 */
export interface Venomed {
  readonly of: string;
  readonly weapon?: string;
  readonly ammo?: AmmoKind;
  readonly left?: number;
  readonly laid?: GearId;
}

/** One check that frees somebody of what holds it (see `Escapes.ways`). */
export interface EscapeWay {
  readonly ability: Ability;
  readonly skill?: string;
  readonly dc: number;
  readonly bursts?: true;
}

/**
 * What a thing that may be struck and broken takes: how hard it is to hit, its hit points, the kinds of damage it takes
 * none of, besides those no thing takes any of, the kinds it takes twice, and whether it takes but half of any.
 */
export interface ThingAsked {
  ac: number;
  hp: number;
  immune?: DamageKind[];
  vulnerable?: DamageKind[];
  halves?: true;
  /** What less than so much damage dealt at once does nothing to. */
  threshold?: number;
  /**
   * How much of a kind of damage parts it where it holds somebody, so that it holds that one no more, though the rest of
   * it may hold others still.
   */
  parts?: { type: DamageKind; hp: number };
  /** What it goes by where it holds several at once: what is done to it at one of them is done to all of it. */
  whole?: string;
  /** Whether it is flammable, and burns once it is set alight. */
  flammable?: true;
}

/**
 * Something a creature has that may be struck and broken with no harm to the creature, one or several of it, by its
 * English name: how one broken comes back, as the next turn of the creature begins, as it finishes any rest, or so many
 * days later; whether it is part of the creature, rather than something it carries; and whether magic is in it.
 */
export interface ThingHad extends ThingAsked {
  name: string;
  count?: number;
  back: 'turn' | 'rest' | { days: number } | { store: string };
  part?: true;
  magic?: true;
}

/** An ill that lasts till something lifts it. */
export type Ailment = 'curse' | 'disease';

/** The rests that do one no good: short ones, long ones, or any. */
export type RestLost = 'shortRest' | 'longRest' | 'any';

/**
 * How something wastes the one it is on away, taking of the most hit points of that one, who dies of it with none left.
 */
export interface Wasting {
  /** When it does: as each day under it has gone by, or as the one it is on finishes a long rest. */
  at: 'day' | 'longRest';
  /** The dice of how many it takes. */
  dice: string;
  /** The save made then, which spares one of it that time where it is made. */
  against?: { ability: Ability; dc: number };
  /** Whether making that save ends it, or how often it has to be made for that. */
  ends?: boolean | number;
  /** The kind of damage what it takes is dealt as, which nothing heals while it lasts. */
  harms?: DamageKind;
  /** Whether what it took is given back as it ends, and by no rest. */
  tillOver?: boolean;
  /** Whether one that dies of it is dust, that little raises (see `HitEffect.dusts`). */
  dusts?: true;
  /** Whether failing once more what laid it does so too, at once, to one it is on already. */
  anew?: true;
}

/**
 * What a skin that has turned to slime does to the one it is on out of the water: so much harm at the end of every so
 * many minutes that it was neither in any nor moistened (see `parchBy`).
 */
export interface Parching {
  dice: string;
  type: DamageKind;
  minutes: number;
}

/** What something laid on one does to it from day to day and as it rests, and what ends it. */
export interface Ailing {
  ails?: Ailment;
  wastes?: Wasting;
  parches?: Parching;
  /** Whether no rest gives back what was taken of the most hit points of the one it is on while it lasts. */
  keepsMost?: boolean;
  /** The rests that do the one it is on no good while it lasts. */
  noRest?: RestLost;
  /** The least level of a spell that lifts it, which nothing that is no spell does then. */
  curedFrom?: number;
}

export interface ConditionGiven extends Ailing {
  is: ConditionName;
  /** What going without has brought it, for a level of exhaustion nothing takes off till that is had (see `EffectOn.owed`). */
  owed?: 'food' | 'water';
  /** Whether it takes hold of one that is proof against the condition as well, being brought on it otherwise. */
  despite?: true;
  until?: EffectEnd;
  /**
   * The condition of the same blow, spell or save it lies on one under alone: it is not brought on one that was not
   * brought under that, and ends as that does, whatever ends that.
   */
  while?: Under;
  /** Whether it ends as the one who brought it dies: `'here'`, as either of the two goes to another plane as well. */
  whileAlive?: true | 'here';
  /**
   * How many the one who brings it may have under it by the same blow at one time: it takes hold of no other while it
   * has. Where it is `bulky`, a large creature counts as two.
   */
  most?: number;
  bulky?: boolean;
  /** Whether the one who brings it, as it moves, has the one under it come along at no cost. */
  carried?: boolean;
  /** Whether the one under it takes half of what the one who brings it is dealt (see `EffectOn.shares`). */
  shares?: boolean;
  /**
   * Whether the save is rolled again at the end of each turn: of every turn, or, being `'unseen'`, of those alone that
   * the one under it ends where it has no line of sight to the one who brought it, or being `'outside'`, out of the area
   * of the spell that did (see `StandingSpell`); being `'worseSeen'`, of every turn,
   * but with disadvantage where it has that; being `'next'`, of its next turn, and of those after it, but not of the
   * one going on as it is brought.
   */
  saveEnds?: boolean | 'next' | 'unseen' | 'outside' | 'worseSeen';
  /** How the one under it flees the one who brought it on each of its turns. */
  flees?: Flight;
  /** Whether it ends as the one who brought it is incapacitated or dies. */
  whileUp?: boolean;
  /** Whether another ends it by spending its action on shaking the one under it out of it. */
  shaken?: boolean;
  /** Whether webs bring it on, which bind nobody at home in them (see `CreatureTrait.webs`). */
  webbing?: true;
  /**
   * What holds the one under it, which may be struck, and ends it as that is broken: a thing of its own, or one of
   * those of a name the one who brings it has (see `Creature.things`), which holds nobody else meanwhile.
   */
  thing?: ThingAsked | string;
  /**
   * Whether the save is rolled again each time the one under it is hurt, too, which ends it where it is made: at an
   * advantage then (`'eased'`), or by somebody else alone than the one who brought it (`'others'`).
   */
  onHurt?: true | 'eased' | 'others';
  /**
   * Whether the save is rolled again, which ends it where it is made, each time the one under it has been a mile or more
   * from the one who brought it for a day (`'dayLater'`), or as soon as it is that far off and no more than once a day
   * from then on (`'atOnce'`); or once a day wherever it is (`'anywhere'`).
   */
  onAfar?: 'atOnce' | 'dayLater' | 'anywhere';
  /** Whether holy water emptied on the one it is on ends it (see `washWithHolyWater`). */
  washes?: true;
  /**
   * Whether the save is rolled again each time the one who brought it, or one of that one's side, does anything harmful
   * to the one under it, which ends it where it is made: once for each blow struck and each save asked.
   */
  onWronged?: true;
  /** What of the one who brought it does it no end by the harm it deals, by the name of each. */
  unless?: string[];
  /**
   * Whether the one under it does as the one who brought it would have it, fighting for that one's side: wherever it
   * is, or only while it is within so many feet of that one (see `takeSide`).
   */
  sways?: true | { within: number };
  /**
   * When the one who brought it may tell the one under it what to do, which does its best to do that and looks after
   * itself otherwise (see `Order`); where this is not given, it does whatever is best for that one's side.
   */
  commanded?: Orders;
  /** Whether bringing it on one ends it on anybody else the same one had brought it on. */
  oneAtATime?: true;
  /** How many of each kind the one who brings it may have under it at one time; none of the kinds left out. */
  mostOf?: Partial<Record<CreatureType, number>>;
  /**
   * Whether the one under it comes to the one who brought it on each of its turns, by the shortest way, till it is
   * within five feet of that one: whatever blows it draws, but rolling its save again before it goes into harm (see
   * `beDrawn`).
   */
  draws?: true;
  /** Whether it lasts only while the one who brought it goes on with it, by a bonus action on each of its turns. */
  sung?: true;
  /**
   * Whether it ends as the one under it comes so many feet or more from the one who brought it, and sees it no more.
   */
  endsOff?: number;
  /** Whether it ends as the one under it ends a turn with no line of sight to the one who brought it. */
  endsUnseen?: boolean;
  /** Whether it ends as the one it is on ends a turn more than so many feet from the one who brought it. */
  endsBeyond?: number;
  /** What alone the one under it may do on each of its turns. */
  oneOf?: OneOf;
  /**
   * Whether whatever would end it but the save against it, or its time, ends it only where the one under it makes that
   * save (see `endCured`).
   */
  lingers?: boolean;
  /** The difficulty of breaking loose. */
  escape?: number;
  /** How one breaks loose of it with an action, where the spell that brings it says so (see `Escapes`). */
  escapes?: Escapes;
  /** Whether the checks made to break loose of it are rolled with disadvantage. */
  sticks?: boolean;
  /** Whether breaking loose of it is a contest with the strength (athletics) of whoever holds on, as of a grapple. */
  wrestled?: boolean;
  /**
   * Whether it is a hand its spell made that holds the one under it, and not whoever cast that (see `HandMade`), and
   * holds it up where it is off the ground.
   */
  byHand?: true;
  /** How many minutes one that lasts for minutes lasts, where it is more than one, or the dice that say how many. */
  minutes?: number | string;
  /** The dice of how many hours it lasts, for one that lasts for minutes and is told so. */
  hours?: string;
  /** The shapes of its own whoever brings it brings it in alone, by their ids (see `OwnShapes`). */
  forms?: readonly string[];
  /** Whether the one under it teleports nowhere. */
  rooted?: true;
}

/** How a rage goes on, and what ends it. */
export interface Raging {
  /**
   * What the one in it has to do, or suffer, for it not to end as its turn does; nothing for one that goes on by
   * itself. By the older rules that is an attack on a foe, or harm taken, since its last turn; by the newer an attack
   * on a foe, or a save forced on one, in the turn itself, or a bonus action spent on it (see `SmallAction`).
   */
  kept?: 'attackOrHurt' | 'attackOrAsk';
  /** What being brought under ends it. */
  endsUnder: 'incapacitated' | 'unconscious';
  /**
   * Whether it is a frenzy: a melee weapon attack as a bonus action on each of its turns after the one it began in, and
   * a level of exhaustion as it ends.
   */
  frenzied?: boolean;
}

/**
 * What a save may be against, for what has a creature make some of its saves the better: a condition it may bring,
 * poison, a spell, one aimed at it alone and at no area, any magic at all, what turns creatures away, or plants that
 * magic has get in the way.
 */
export type SaveTopic = ConditionName | 'poison' | 'vapours' | 'spell' | 'aimedSpell' | 'magic' | 'turning' | 'plants';

/** What looking away from somebody comes to: not seeing that one, or striking the worse at it alone. */
export type LooksAway = 'unseen' | 'worse';

/**
 * Whom a creature strikes the better, where it does not strike everybody so: those that do not have all their hit
 * points, those it has hold of, those taken by surprise in the first round of a fight, or, in its own first turn, those
 * that have not had theirs.
 */
export type StruckWell = 'hurt' | 'held' | 'surprised' | 'waiting';

/** The form a weapon that changes its form is in: its own, that of a pole ten feet long, or of a rod of six inches. */
export type WeaponForm = 'own' | 'pole' | 'rod' | 'axe' | 'spear' | 'blade' | 'shortBlade' | 'ram';

/** What fills a weapon for a while, or what a creature strikes unarmed with. */
export interface Imbued {
  /** What it adds to the attack rolls made with it, and to the damage of those that hit. */
  toHit?: number;
  toHarm?: number;
  /** Whether it is magical by it. */
  magical?: true;
  /** Whether it is the weapon's own for as long as it lasts, whoever lets go of that. */
  stays?: true;
  /** The kind of damage that what the weapon itself deals may be instead. */
  or?: DamageKind;
  /** The kinds of damage that may be instead, whichever of them whoever strikes with it likes. */
  orAny?: readonly DamageKind[];
  /** The kind of damage that is instead, whatever it was. */
  type?: DamageKind;
  /** The dice the weapon deals in place of its own, where those are no better. */
  dice?: string;
  /** What it deals besides. */
  adds?: readonly DamageRoll[];
  /** The form the weapon is in for as long as it lasts (see `formIn`). */
  form?: WeaponForm;
  /** Whether it ends as the weapon is put away, as it does anyway for one let go of. */
  whileHeld?: true;
  /** The save it asks of whoever is hit with it. */
  asks?: SaveAsked;
  /** Whether it ends with the first creature hit with it. */
  once?: true;
  /** The ability blows with it may be struck by in place of their own, and what that adds to them. */
  by?: Ability;
  plus?: number;
}

/** What a spell fills a weapon with that its caster holds, or whoever it is cast on. */
export interface WeaponFilled extends Omit<Imbued, 'plus' | 'by'> {
  /** What the names of those it may fill end in, one of these, where it is not to be any weapon. */
  of?: readonly string[];
  /** The weapons it may fill, by the names of the blows with them, where it is to be one of these alone. */
  with?: readonly string[];
  /** Whether it fills only one that has no magic in it. */
  mundane?: true;
  /** Whether that may be struck with by the ability its caster casts by. */
  casts?: true;
  /** The dice from the first, fifth, eleventh and seventeenth level of its caster on, where they grow with that. */
  grows?: readonly string[];
}

/**
 * How one on the ethereal plane comes back: `shunted` for harm out of a space it finds taken, two hit points for each
 * foot it is moved; or to a space of its own picking within so many feet of the one it left (`returns`), rather than
 * where it has gone since.
 */
export interface Ethereal {
  shunted?: true;
  returns?: number;
}

/** What magic would find out about a creature: what it thinks or feels, where it is, how it looks, or of what sort it is. */
export type Veiled = 'thoughts' | 'feelings' | 'place' | 'sight' | 'kind' | 'alignment';

/** Some of what a creature keeps from whoever would find it out by magic (see `BoonGiven.veils`). */
export interface Veil {
  of?: Veiled[];
  /** Whether it keeps off any spell of divination besides, whatever that would find out. */
  divination?: true;
  /** Whether it is kept from those alone it gives no leave to, rather than from everybody. */
  unlet?: true;
  /** Whether spells alone are kept off. */
  spells?: true;
}

/** What a face of a cube of force has nothing of go through its barrier: air and mist, what lives or does not, or spells. */
export type CubeFace = 'gas' | 'matter' | 'life' | 'spells' | 'all';

/** Whom somebody has sworn to bring down, and on what weapon, by what the blows with it go by. */
export interface Sworn {
  readonly to: string;
  readonly blow: string;
}

/**
 * What a spell lays on a creature for a while, or a trait gives its own for good (see `CreatureTrait.boon`), good or
 * bad.
 */
export interface BoonGiven extends Ailing {
  /** The dice it adds to the d20 tests of whoever has it, or takes off them, being below nothing. */
  rolls?: string;
  /** The tests those dice bear on, where they are not the attack rolls and the saves. */
  rollsFor?: readonly TestKind[];
  /** The one skill those dice bear on the checks of, where they bear on no other. */
  rollsAt?: string;
  /** The dice whoever has it may add once to a d20 test of its own, seeing how that came up (see `afterTest`). */
  aid?: string;
  /** Whether it is the inspiration the game master gives, till that is spent (see `isInspired`). */
  inspires?: true;
  /** The tests alone it may add those to, told whether they come off or not; adding them ends what gave them. */
  aidFor?: readonly TestKind[];
  /** What it adds to the checks it makes with some skills, by the names of those. */
  checks?: Readonly<Record<string, number>>;
  /** What it adds to those besides where whoever has it is in no bright light. */
  checksInDim?: Readonly<Record<string, number>>;
  ac?: number;
  /** Whether a shield of its own hovers about it and guards it by itself, which leaves it the hand that held it. */
  shieldAloft?: true;
  /** What cover it has at the least against whatever comes at it, wherever that comes from: half, or three quarters. */
  cover?: 2 | 5;
  /** Whether it rolls for who acts first at an advantage. */
  readier?: true;
  /** Whether it is woken as a fight begins from the sleep it lay down to of itself. */
  roused?: true;
  /** Whether it is never taken by surprise. */
  unsurprised?: true;
  /**
   * Whether, taken by surprise, it acts on its first turn as on any other where it goes into its rage before all else.
   */
  ragesFirst?: true;
  /** Whom it gives as much besides the one it is on. */
  lends?: Lent;
  /** Whether whoever has it leaves no tracks behind, or is not to be tracked at all but by magic: what is told of it. */
  trackless?: true | 'magic';
  acBase?: number;
  acLeast?: number;
  hp?: number;
  /** The dice of the hit points it is given more, thrown for each creature as it is given them (see `hp`). */
  hpRolled?: string;
  tempHp?: string;
  speed?: number;
  /** The feet a blow takes off its speed, of which but the most counts however many such blows it took. */
  slows?: number;
  speedTimes?: number;
  /** How many times as fast it walks, but neither flies nor swims. */
  walkTimes?: number;
  /** Whether what is hard going for being ice or snow is not so for it. */
  overIce?: true;
  /** How many times as far it leaps. */
  leapTimes?: number;
  /** How far it may leap at one bound, once on each of its turns, and the feet of moving that takes. */
  leap?: { feet: number; costs: number };
  /** What of that anybody may do as an action it does as a bonus action. */
  quickly?: DoneQuickly;
  /** The land it is hard to tell from as it hides there, or whether it is so under water. */
  blendsIn?: Land | 'water';
  /** Whether it climbs as fast as it walks. */
  climbs?: boolean;
  /** Whether it goes through any opening there is, however narrow, as easily as over open ground. */
  flows?: boolean;
  /**
   * How little harm does it that is not of sunlight, being but mist: half of any (`'half'`), or none that no magic does
   * (`'mundane'`).
   */
  wisp?: 'half' | 'mundane';
  /** Whose space it may come into and stop in: that of a foe, or of anybody. */
  enters?: 'foes' | 'any';
  /** Whether anybody may come into its own space and stop there. */
  entered?: boolean;
  /** How fast it flies in feet, or as fast as it walks (`'speed'`). */
  fly?: number | 'speed';
  /** How fast it flies instead where whoever it bears weighs more than so many pounds with all they carry. */
  flyLaden?: { readonly over: number; readonly fly: number };
  /** Whether it is over once the one it is on has flown and is down on the ground again (see `settleLanded`). */
  tillLanded?: true;
  /** Whether the one it is on heeds nobody, and whoever gets on it is taken off to another plane, itself gone. */
  unruly?: true;
  /** Whether it hovers as it flies, staying up where it cannot move or lies prone (see `letFall`). */
  hovers?: true;
  /** The calling whose spells it casts the better: its attack rolls with advantage, and so much harder to resist. */
  spellsWell?: { of: string; harder: number };
  dash?: boolean;
  /**
   * Whether it has one action more on each of its turns, for a single attack or what else it may hurry to (see
   * `spendsHaste`).
   */
  extraAttack?: boolean;
  /**
   * What it leaves whoever has it under till the end of their next turn as it ends, by whatever ends it: able neither to
   * move nor to act (`'still'`), or incapacitated with a speed of 0 (`'limp'`); or, for one up in the air, coming down
   * slowly over a minute (`'sinks'`), or slower yet till it lands (`'settles'`); see `windDown`.
   */
  leaves?: 'still' | 'limp' | 'sinks' | 'settles';
  /** The attacks of its own, by their names, that it may make as a bonus action. */
  quickBlows?: string[];
  /** What it adds to its attack rolls and to nothing else. */
  toHit?: number;
  /** What it adds to the attack rolls of its spells, and to no other. */
  spellsHit?: number;
  /** Whether half cover is nothing to the attacks of its spells. */
  spellsPastCover?: true;
  /** What fills one weapon it holds alone, by the name of the blow struck with that (see `asImbued`). */
  arms?: Imbued & { weapon: string };
  /** What its own blows with a weapon deal more as they hit: all of them, or those of {@link BoonGiven.hitsBy}. */
  hits?: DamageRoll[];
  /**
   * The blows that deal it: those struck from near, those struck from near with strength, any with strength, those
   * struck with what is as much larger as whoever strikes them is (see `isSizedBlow`), or those with a weapon in hand,
   * a spell's as well.
   */
  hitsBy?: 'melee' | 'strength' | 'anyStrength' | 'sized' | 'weapon';
  /**
   * The dice its blows struck with what is as much smaller as it is deal less, though no less than 1 (see
   * `isSizedBlow`).
   */
  blowsLess?: string;
  /** How far off at the most those are whom its blows deal it more, of any kind and with a spell too, where it says. */
  hitsWithin?: number;
  /** Whom each hit it has is a critical hit against. */
  critsOn?: StruckWell;
  /** What makes a rage of it: how that goes on and what ends it. */
  rage?: Raging;
  /** What the blows of the one who brought it deal more to the one it is on. */
  marked?: DamageRoll[];
  /** The blows that deal it, where not any attack does: those of attacks with a weapon, and no spell's. */
  markedBy?: 'weapon';
  /** Whether the one who brought it is the better at finding the one it is on. */
  soughtWell?: true;
  images?: number;
  /** Whether it ends as the one it is on starts or ends its turn in bright light. */
  endsLit?: true;
  /**
   * How many likenesses of itself, moving as it does, whoever turns an attack or a spell that harms on it may turn that
   * on instead, not telling them from it by sight (see `goesAtPhantasm`); bright light puts an end to them.
   */
  phantasms?: number;
  /**
   * Whether it is a size larger, the dice of the blows it strikes with weapons by strength thrown twice; or being
   * `'cramped'`, as large as it was for want of room, and striking so all the same (see `growUp`); or being `'large'`,
   * as large as the word says and its blows as they were; or, by the spell for it, a size `'larger'` or `'smaller'` than
   * it is otherwise.
   */
  grows?: true | 'cramped' | 'large' | 'larger' | 'smaller';
  sanctuary?: boolean;
  /**
   * How many feet up or down in a turn whoever has it is moved, held up in the air where it is: it goes nowhere by
   * itself but along a wall within its reach, as it would climb, and floats down as that ends (see `loft`).
   */
  lofted?: number;
  /** What of what it wears or holds glows with heat: a weapon by the name of the blow struck with it (see `heat`). */
  heated?: { what: 'armour' | 'shield' | 'weapon'; item?: string };
  /**
   * Those whoever has it bears no ill will and does not turn on, by id, for all that it fights them, till what the
   * other tells of stirs it up (see `stirUp`).
   */
  indifferentTo?: readonly string[];
  stirredBy?: StirredBy;
  /**
   * Whether blows at whoever has it are at disadvantage: from anybody, from `others` than those that have it too, or
   * from those that go by what they see of it, which none does that perceives it past any illusion (`'seen'`).
   */
  hardToHit?: boolean | 'others' | 'seen';
  /** Whether attack rolls against the one it is on have advantage: any, or those of who sees it (`'seen'`). */
  easyToHit?: boolean | 'seen';
  /** What it adds to an attack roll at the one it is on by anybody but the one it is from. */
  struckBetter?: number;
  /** How the one it is on meets the saves a spell asks of it that was cast by the one it is from (see `SpellMet`). */
  meets?: SpellMet;
  /** The light the one it is on sheds about it, or fills its own space with. */
  sheds?: Shed;
  /** The light, with no magic in it, that the one it is on sheds about it (see `gleamOf`). */
  gleams?: { bright: number; dim: number };
  /** The senses whoever has it has besides its own, or farther than its own reach, each so many feet. */
  senses?: Creature['senses'];
  /**
   * The kinds of creature whoever has it knows where they are as near as so many feet, any where none are told,
   * whatever they do to go unnoticed: past what is total cover too where that is said (`through`), or past the wood of
   * a door alone (`'doors'`), though it sees them no better for it; and only as long as it can hear, where it is by that
   * (`heard`). Those alone that are invisible, where it says so (`unseen`), or that it fights (`foes`), or that are in
   * the area something left as well, by the spell that is of (`within`).
   */
  knows?: {
    kinds?: CreatureType[];
    bears?: 'iron';
    feet: number;
    through?: boolean | 'doors';
    heard?: true;
    unseen?: true;
    foes?: true;
    within?: string;
  };
  /** What whoever has it finds about it (see `findingsOf`). */
  finds?: readonly Finds[];
  /** The senses by which whoever has it notices things the better, each a check of perception, or all of them. */
  noticesWell?: true | readonly Sensed[];
  /**
   * Whether whoever has it is taken up with the words of the one it is from, noticing any other creature by the worse
   * of two dice, till it hears that one no more (see `settleEngrossed`).
   */
  engrossed?: true;
  /** Whether a spell has set on it a shape of what it dreads most, seen by it alone, whether that makes it afraid or not. */
  haunted?: true;
  /** Whether the one it is on gains nothing from being invisible, as one outlined in light. */
  outlined?: boolean;
  /** Whether whoever has it sees what is invisible as though it were not, as far as it sees at all or so many feet. */
  seesInvisible?: true | number;
  /**
   * The spells of light, by how hard each is to get over, that blind whoever has it: cast on what it wears, or shining
   * out from within 5 feet of it.
   */
  dazzledBy?: Readonly<Record<string, number>>;
  /** Whether whoever has it never looks away from anything (see `CreatureTrait.averts`), whatever its own eyes do. */
  stares?: true;
  /** Whether the light of a lantern about it is covered but for a little that is dim (see `lightOfLantern`). */
  hooded?: true;
  /** Whether it goes nowhere by teleporting, nor to another plane, whatever else it does. */
  planebound?: true;
  /** The slots of a level it casts out of at no cost, being of one of some callings (see `slotsLent`). */
  freeSlots?: { readonly level: number; readonly of: readonly string[] };
  /** Whether whoever has it has the sphere of annihilation do as it likes the better (see `controlSphere`). */
  mastersSphere?: true;
  /** How many pounds of what those of its side carry weigh nothing (see `burdenOf`). */
  stows?: number;
  /** Whether whoever has it holds a mirror up, in which a creature may see itself (see `SaveAsked.mirrored`). */
  mirrors?: true;
  /**
   * The one, by its id, through whose senses whoever has it perceives besides its own; and whether it casts its spells
   * from the space of that one too, as it chooses (see `castThrough`).
   */
  through?: { who: string; casts?: true };
  /** Whether the one it is on is on the ethereal plane, and how it comes back from there (see `settlePlanes`). */
  ethereal?: true | Ethereal;
  /**
   * What it rolls as each of its turns ends: `least` or more on a die of so many sides, and it is out on the ethereal
   * plane till its next turn begins, to come back as {@link Ethereal.returns} has it.
   */
  flickers?: { die: number; least: number; returns: number };
  /** Whether it sees onto the ethereal plane off that, as far as it sees at all or so many feet. */
  seesEthereal?: true | number;
  /** Whether it is seen off the ethereal plane while it is on that, by anybody there. */
  seenOffEthereal?: true;
  /** What a blow it adds to lays on whom it hits, for as long as the spell lasts. */
  onHit?: BoonGiven;
  /** Whether its own blows are struck with disadvantage: all of them, or those at the one it is from (`'source'`). */
  attacksBadly?: boolean | 'source';
  /** How much harder to hit the one it is from is for its own blows. */
  foiled?: number;
  /**
   * Whether the one it is on regains no hit points while it lasts, or none but under water (`'ashore'`) or by magic
   * (`'mundane'`).
   */
  unhealed?: boolean | 'ashore' | 'mundane';
  /** How many of the hit points whoever has it lost come back to them by rest alone (see `kept-wounds`). */
  sealed?: number;
  /** Whether that one gains no temporary hit points. */
  unshielded?: boolean;
  /**
   * Whether it keeps one from breathing (see `goBreathless`): any, or, being of water, one that does not breathe that,
   * or one that is not under water (`'air'`).
   */
  airless?: true | 'water' | 'air';
  /** Whether the one it is on breathes water as well as air. */
  breathesWater?: true;
  /** Whether it goes about on top of any water as on solid ground, without going under (see `isInWater`). */
  overWater?: true;
  /**
   * Whether it goes a hand’s breadth above whatever it stands on, for which no ground is hard going and nothing that
   * lies there troubles it; it goes so over water and fire as well, and leaves no tracks.
   */
  floats?: true;
  /** How many hours a day it goes on its way before that tires it, where that is more than anybody else does. */
  hoursADay?: number;
  /** What the die of its checks with an ability counts as at the least (see `leastOf`). */
  leastFace?: { ability: Ability; face: number };
  /** Whether it regains as many hit points as healing may give at the most, whatever the dice of that come up. */
  healsMost?: true;
  /** Whether it rolls its death saves with advantage. */
  deathWell?: true;
  /** What coming back from the dead takes off its d20 tests, one less after each long rest (see `easeOrdeal`). */
  ordeal?: number;
  /**
   * Whether, laid on one who is dead, it keeps the body as it was: the time that goes by does not count towards how long
   * it has been dead, and nothing undead comes of it (see `deadSeconds`).
   */
  reposes?: true;
  /**
   * The dice taken off all it is dealt at once where that is damage of one kind, no more than once in a turn, or each
   * time it is dealt any (`each`).
   */
  dulls?: { kind: DamageKind; dice: string; each?: true };
  /** Whether no cold of the weather or of water does anything to it. */
  warmed?: true;
  /** The feet it falls and takes no damage of it, or fewer, while it is not incapacitated. */
  fallsWell?: number;
  /**
   * How many feet a round it comes down where it falls, taking no harm of that and landing on its feet, which ends it.
   */
  sinks?: number;
  /** Whether what is left of the temporary hit points it gave is lost as it ends. */
  tempHpLent?: true;
  /** The feet it flies, hovering, which is the only way it gets about. */
  drifts?: number;
  /** Whether it has no body to do anything with: it strikes nobody and handles nothing, nor says a word. */
  bodiless?: true;
  /** Whether it takes half of whatever damage no magic deals it. */
  resistsPlain?: true;
  /** Whether no damage does it any harm that no magic deals it. */
  immunePlain?: true;
  /** Whether it takes half of whatever bludgeoning, piercing or slashing damage no magic deals it. */
  resistsSteel?: true;
  /** Whether it ends as the one it is on drops to 0 hit points. */
  tillDown?: true;
  /** The name of the Magic action by which the one it is on may end it. */
  shed?: string;
  /** Whether putting an end to it so takes a bonus action, and no action. */
  shedAs?: 'bonus' | 'step';
  /** Whether the one it is on is in the stone it stands on or beside, where nothing comes at it (see `UNDERGROUND`). */
  melded?: true;
  /** Whether each spell it casts costs it hit points, being worn out by a wish (see `painOfCasting`). */
  worn?: true;
  /** Whether a day spent at rest takes two off how long it lasts (see `recoverFromWish`). */
  recovers?: true;
  /** The spells, by their ids, that the one it is on can never cast again. */
  forgets?: readonly string[];
  /** The thing it holds that comes to its hand whenever it calls that (see `callThing`). */
  recalls?: string;
  /**
   * Whether the one it is on is a wisp of cloud, which may do nothing with an action but dash and turn back, or is itself
   * again for now and may turn into one once more: either takes a minute (see `beginTurning`).
   */
  cloud?: 'in' | 'out';
  /**
   * How many feet off the one who gave it may be at the most, who takes as much damage as the one it is on does: beyond
   * them, or as that one is down or either is given it again, it ends (see `settleBonds`).
   */
  bond?: number;
  /**
   * What the one it is on may do while it lasts: with its action, against the difficulty of the spell that gave it; or
   * as it moves, where that is `free`.
   */
  lets?: LentSave | SmallAction;
  /** What it strikes unarmed with, by the ability of the spell that gave it where that is told to be. */
  unarmed?: Imbued & { casts?: true };
  /** Whether it swims as fast as it walks, or only swims with no trouble, though it has no speed for it (`'easily'`). */
  swims?: true | 'easily';
  /** The hit points the one it is on regains at the start of each of its turns, though it lies fallen. */
  mends?: number;
  /** The rounds it has to be on one yet for whatever was cut off them to be whole again (see `regrow`). */
  regrows?: number;
  /** How many parts of its body one has lost, by what losing them does to it as whoever runs the adventure says. */
  maimed?: number;
  /** Whether the one it is on carries twice as much (see `carriedAtMost`). */
  carriesTwice?: true;
  /**
   * How many berries it leaves in the hand of the one it is on, each worth a hit point to who eats it, and how many
   * more than that for whoever made them (see `gentleOf`).
   */
  berries?: number;
  gentle?: number;
  /**
   * Whether the one it is on casts no spells, or none that takes words (`'verbal'`, see `Spell.wordless`); what is no
   * spell (see `Spell.notSpell`) it still does.
   */
  noSpells?: true | 'verbal';
  /**
   * What else of magic the one it is on does without: activating a magic item, by the older rules (`'items'`), or
   * taking the Magic action, by the newer (`'actions'`).
   */
  noMagic?: 'items' | 'actions';
  /** The ability scores the one it is on has instead of its own while it lasts. */
  scores?: Partial<Record<Ability, number>>;
  /** Whether those are no worse than its own: one that has a higher one keeps it. */
  onlyRaises?: true;
  /**
   * The spells the one it is on casts at will by it, with an action, and how hard they are to resist; or how many
   * wishes there are in it.
   */
  casts?: { readonly dc: number; readonly spells: readonly SpellKnown[]; readonly wishes?: number };
  /** Whether each hit die it spends gives back all that die may (see `rollHitDice`). */
  diceMost?: true;
  /** The one it has sworn to bring down, by its id, and the weapon it swore that on (see `oaths.ts`). */
  sworn?: Sworn;
  /**
   * The weapon it will strike with and no other, all others being struck with disadvantage: at all times, or only with
   * a foe it sees or hears no farther off than so many feet.
   */
  clingsTo?: { readonly blow: string; readonly within?: number };
  /** The creatures it strikes, and saves against the spells and deeds of, with disadvantage: by their kinds or tags. */
  cowedBy?: readonly string[];
  /** Whether it takes half of what weapons deal it from afar: any of them, or those made for that alone. */
  resistsShots?: 'afar' | 'shot';
  /** Whether the next creature the one it is on sees charms it for an hour (see `settleSmitten`). */
  smitten?: true;
  /** The creatures it strikes with advantage, by their kinds or their own ids, and that strike it with disadvantage. */
  baneOf?: readonly string[];
  /** Whether rubble, rocks and dirt are no hard going for it. */
  overRubble?: true;
  /** Whether it breathes in any place at all, in what air there is or in none. */
  breathesAnything?: true;
  /** The thing it lasts only for as long as is in a hand of the one it is on. */
  whileHeld?: string;
  /** The spells that end it, cast on the one it is on. */
  curedBy?: string[];
  /** Whether its ability checks are rolled with disadvantage: all of them, or those of the abilities it names. */
  checksBadly?: boolean | Ability[];
  /** Whether its own blows are struck with advantage: all of them, or those struck from near. */
  attacksWell?: boolean | 'melee';
  /** Whom alone it strikes so, where that is not everybody (see `StruckWell`). */
  attacksWellOn?: StruckWell;
  /** Whether the blows it strikes with a weapon and strength deal but half their damage. */
  weak?: boolean;
  burnsToucher?: string;
  resists?: DamageKind[];
  resistsOneOf?: DamageKind[];
  /** The kinds of damage it takes twice as much of. */
  vulnerableTo?: DamageKind[];
  /** Whether it takes twice as much of any damage. */
  vulnerable?: boolean;
  /** Whether it is stunned till the end of its next turn each time it takes damage. */
  reels?: boolean;
  /** The kinds of damage it takes nothing from. */
  immune?: DamageKind[];
  /** The conditions it cannot be brought under, which end as it comes where it is under them. */
  proofAgainst?: ConditionName[];
  /**
   * Whether nothing reads its thoughts, feels what it feels or finds out where it is by magic, and which spells do
   * nothing to it for that (see `isShutToSpell`).
   */
  closedMind?: true;
  /** What it keeps to itself, from everybody or from whoever it gives no leave (see `isVeiled`). */
  veils?: readonly Veil[];
  /** Whether whoever would tell by insight what it means, or whether it means it, checks that badly. */
  unreadable?: true;
  /**
   * Whether what it is under of those as it comes is laid aside rather than ended: its time goes by, but it does
   * nothing, and what has time left is back as nothing keeps it off any more. What would bring it under one of those
   * later is kept off for good, or laid aside as it comes as well (`'later'`).
   */
  suspends?: true | 'later';
  /**
   * Whether no ground is hard going for it, and magic neither slows it nor has it paralyzed or restrained; it may slip
   * out of whoever's grasp it is in and of what binds it by no magic besides (`'all'`), for five feet of its movement.
   */
  unbound?: 'magic' | 'all';
  /** The temporary hit points it has again at the start of each of its turns. */
  heartens?: number;
  /**
   * Whether its wits are scattered: it takes no reactions, and a d10 says what it does with each of its turns; or, by
   * the babbling of a mouther, a d8, which leaves it none to do as it likes with. One `'insane'` does nothing on any of
   * them but wander off as a d8 has it.
   */
  addled?: boolean | 'babble' | 'insane';
  /** The creatures of the books, by their ids, that are indifferent to it. */
  befriends?: readonly string[];
  /** The feet from the one it is from beyond which it rolls every d20 test with disadvantage (see `isFarFromDear`). */
  dear?: number;
  /** Whether it lays aside whatever madness is on it for as long, as what `suspends` conditions does those. */
  stillsMad?: true;
  /** Whether the diseases on it do nothing to it for as long as it has this (see `settleHale`). */
  stillsIll?: true;
  /** What it adds to its saves of each ability, a penalty being below nothing. */
  saves?: Partial<Record<Ability, number>>;
  /** What it adds to every save alike, a death save among them. */
  everySave?: number;
  /** Whether it takes no reactions while it lasts. */
  noReactions?: boolean;
  /** Whether whoever strikes at the one it is on for leaving its reach does so at disadvantage. */
  leavesWell?: true;
  /** Whether it makes no opportunity attacks while it lasts. */
  noOpportunity?: boolean;
  /** Whether it neither attacks nor does anything harmful to anybody by what it can do or cast (see `isHarmful`). */
  harmless?: true;
  /** Whether it does nothing by itself till the one it is from brings it to an end (see `SaveAsked.endsLaid`). */
  trembles?: true;
  /** Whether the one it is on goes along with the one it is from, wherever that one goes. */
  carried?: true;
  /**
   * Whether the one it is from always knows where the one it is on is, while it lasts: the one it is on cannot hide
   * from that one, and its being invisible does it no good against that one.
   */
  tracked?: boolean;
  /** What alone the one it is on may do on each of its turns. */
  oneOf?: OneOf;
  /** How many attacks the one it is on may make. */
  oneAttack?: OneAttack;
  /** How it slows the casting of the one it is on. */
  castsSlowly?: SlowCasting;
  /** How the one it is on flees the one who gave it on each of its turns. */
  flees?: Flight;
  /**
   * Whether the one it is on is made to move on its next turn as far as it can the way the one who gave it points
   * with a bonus action, saving again once it has (see `EffectOn.heading`).
   */
  compelled?: boolean;
  /** What the one it is on does with its next turn, at the word of the one who gave it (see `Command`). */
  obeys?: Command;
  /** Whether the one it is on does nothing but what the one who gave it has it do, taking its turns for it. */
  gripped?: true;
  /**
   * Whether the one it is on does what it was told in words (see `EffectOn.words`), which whoever runs the adventure
   * rules on: its turns are taken by hand.
   */
  worded?: true;
  /** What the one it is on is dealt for going against what it was told in words, no more than once in a day (see `goAgainst`). */
  strays?: { dice: string; type: DamageKind };
  /**
   * Whether the one it is on makes the save again as each of its turns starts, and what it does with its action where
   * it fails that: nothing at all, or the Dodge action and no other.
   */
  wavers?: 'nothing' | 'dodge';
  /** What the one it is on is dealt more whenever the attacks or the spells of the one who gave it harm it. */
  harmedMore?: DamageRoll[];
  /** Whether another ends it by spending its action on shaking the one it is on out of it. */
  shaken?: boolean;
  /** Whether the one it is on understands no language. */
  noTongue?: boolean;
  /**
   * Whom the one it is on speaks with besides those it shares a language with (see `sharesTongue`): anybody that has a
   * language, or creatures of some kinds; or understanding whatever is said without being understood (`heard`).
   */
  tongues?: 'all' | 'heard' | readonly CreatureType[];
  /** Whether it is linked by mind to all others who have the same from the same one, whatever languages they have. */
  linked?: true;
  /** Whether the one it is on cannot tell a lie it means as one. */
  truthful?: true;
  /** The kind of creature magic takes the one it is on for, whatever kind it is of. */
  seems?: CreatureType;
  /**
   * Whether nothing moves the one it is on from where it is, and it teleports nowhere (see `isChained`); or nothing but
   * its teleporting (`'steps'`).
   */
  chained?: boolean | 'steps';
  /**
   * How the one it is on breaks loose of it with its action, against what difficulty, where it is no condition that
   * holds it (see `ConditionGiven.escapes`).
   */
  escapes?: Escapes & { dc: number };
  /** Whether it ends as the one it is on regains any hit points. */
  tillMended?: true;
  /** Whether the one it is on wears perfume, which bears on whom it urges to anything from beside them. */
  scented?: true;
  /** Where the one it is on has anchored itself with a kit for climbing, to go and to fall only so far from there. */
  anchored?: Anchor;
  /** What of its own the one it is on has put poison on. */
  venomed?: Venomed;
  /**
   * Whether the one it is on is covered in oil, which burns it once more as anything deals it fire, and is gone then.
   */
  oiled?: true;
  /** The spells that do nothing to the one it is on, whoever casts them, by their ids. */
  proofToSpells?: readonly string[];
  /** The saves it rolls with disadvantage. */
  savesBadly?: Ability[];
  /** Whether it rolls the saves it makes to go on concentrating with disadvantage. */
  holdsBadly?: boolean;
  /**
   * The abilities whose d20 tests it rolls with disadvantage: its checks and saves of them, and the attack rolls it
   * makes with them (see `abilityOfBlow`).
   */
  testsBadly?: Ability[];
  /** The dice it takes off each roll of damage it makes, which leaves it no less than nothing. */
  harmLess?: string;
  /** The saves it rolls with advantage: all of them, or those of the abilities named. */
  savesWell?: true | Ability[];
  /** The abilities whose checks it makes with advantage. */
  checksWell?: Ability[];
  /** Whether it helps those of the side of whoever gave it alone, and not that one itself. */
  forFriends?: true;
  /** The skills whose checks alone it makes with advantage, or the tools (see `CheckAsked.tool`). */
  checksWellAt?: readonly string[];
  /** What it adds to the checks of strength (athletics) it makes to climb or to swim, and whether it rolls them the better. */
  checksTo?: { readonly to: readonly ('climb' | 'swim')[]; readonly plus?: number; readonly better?: true };
  /**
   * What it saves with advantage against, being brought under a condition and being rid of it alike (see `SaveTopic`).
   */
  savesWellAgainst?: SaveTopic[];
  /** The abilities whose saves alone it makes so against those, where they are not all of them. */
  savesWellBy?: Ability[];
  /**
   * What flashes at a creature of the kinds it is `on` that hits whoever has it with a blow from near: the save it
   * makes, against the difficulty the spell was cast at, and what failing it lays as from the one who cast it.
   */
  flashes?: { on: CreatureType[]; save: Ability; fail: HitEffect };
  /** Whether the one it is on may spend its action on the save again, which ends it where it is made. */
  actionEnds?: boolean;
  /** Whether it is left with one hit point the first time it would have none, which ends it. */
  wardsDeath?: boolean;
  /** Whether nothing makes the most hit points of the one it is on any fewer (see `sap`). */
  wholeHp?: true;
  /** The hit points the one it is on regains as it starts its turn with none, but for the one it is from. */
  revives?: number;
  /**
   * What the one it is on becomes in place of dropping to 0 hit points, a creature of the books by its id, fighting for
   * the foes from then on with the hit points told.
   */
  turnsInto?: { creature: string; hp: number };
  /**
   * The kinds of creature it wards from: their blows at the one it is on are at disadvantage, they do not charm or
   * frighten it, and it saves with advantage against what of theirs charms or frightens it already.
   */
  wardedFrom?: CreatureType[];
  /** The kinds of creature that cannot charm or frighten it. */
  unswayedBy?: CreatureType[];
  /** The kinds of creature whose blows at the one it is on are at disadvantage, whatever else they do to it. */
  foils?: CreatureType[];
  /**
   * The kinds of creature whose saves it rolls with advantage: any they force on it, those against their spells alone,
   * or those against what they breathe or their frightful presence alone.
   */
  savesWellFrom?: { kinds: CreatureType[]; spells?: boolean; deeds?: ('breath' | 'presence')[] };
  /**
   * Whether spells of the seventh level or lower do nothing to it that it saves against: a spell aimed at it alone, where
   * the die of that save stands at a 20, which goes at whoever cast it instead (`'twenty'`); or any, where it makes that
   * save, and one aimed at it alone it may turn back with its reaction besides (`'made'`).
   */
  turnsSpells?: 'twenty' | 'made';
  conditions?: ConditionName[];
  /**
   * What the one who has it does that ends it: any of some deeds, or any action, bonus action or reaction (`'any'`),
   * right after that, or moving by itself, and an action or a reaction, right after that (`'stirs'`).
   */
  endsOnAct?: 'any' | 'stirs' | EndingDeed[];
  /** Whether it is used up by the first roll it bears on. */
  once?: boolean;
  /** Whether it only bears on blows struck by the one who brought it. */
  ownOnly?: boolean;
  /** Whether it counts only in the turns of the one it is from that come after the turn it was given in. */
  laterTurns?: boolean;
  saveEnds?: boolean;
  until?: EffectEnd;
  /** The condition of the same blow, spell or save it lies on one under alone (see `ConditionGiven.while`). */
  while?: Under;
  /** Whether it ends as the one who brought it dies. */
  whileAlive?: true;
  /** Whether it ends as the one who brought it is incapacitated or dies. */
  whileUp?: true;
  /** Whether it ends as the one who has it falls unconscious. */
  whileAwake?: true;
  /**
   * The die others of its side as near as so many feet add to their attack rolls and saves, for a word of whoever has
   * this that they hear and understand (see `ledBy`).
   */
  leads?: { dice: string; feet: number };
  /**
   * The thoughts of whoever has this lie open to the one who brought it, as long as it is no farther off than so many
   * feet, which that one makes some checks against it well by (see `readsThoughts`).
   */
  bared?: number;
  /**
   * Whether the one who brought it probes the mind of whoever has it, who may spend an action on shutting that one out
   * (see `shutOut`).
   */
  probed?: true;
  /**
   * Whether whoever has this looks like another, so that nobody sees its true form (see `SaveAsked.trueForm`): so hard
   * to see through, by a check of investigation, or as hard as the save of the `spell` that lays it (see `toStudy`);
   * or truly so (`real`).
   */
  disguised?: { dc: number | 'spell' } | { real: true };
  /** Whether it ends as something keeps the one it is on from speaking (see `BoonGiven.noSpells`). */
  voiced?: true;
  /** How many minutes one that lasts for minutes lasts, where it is more than one. */
  minutes?: number;
  /** The dice that say how many hours one that lasts for minutes lasts, in place of those. */
  hours?: string;
}

/**
 * The check one taken out of the fight spends its action on, turn by turn, to find its way back: the
 * ability, how hard it is, the skill that helps where the rules name one, and the creatures that find
 * the way without rolling.
 */
export interface WayOut {
  ability: Ability;
  dc: number;
  skill?: string;
  knows?: string[];
}

/**
 * What it is to be inside of a creature that swallows one, or that is all jelly and takes one in: nothing outside of it
 * comes at one there, nor one at anything outside (see `Footing.within`).
 */
export interface Swallowing {
  /** Whether it is done to one in the grip of whoever does it alone. */
  ifHeld?: true;
  /** The largest it is done to; any where none is told. */
  noLarger?: CreatureSize;
  /** How many whoever does it has room for at a time, and of how many of those one that is large takes up the room. */
  most?: number;
  large?: number;
  /** What those inside are under, and what else is given them there. */
  conditions?: ConditionName[];
  gives?: BoonGiven;
  /**
   * What those inside are dealt, as each turn of the one they are in starts, or ends, or as each of their own starts.
   */
  damage?: DamageRoll[];
  at?: 'start' | 'end' | 'own';
  /**
   * Whether it is over with that damage, dealt once as the next turn of the one they are in ends: it throws them up.
   */
  once?: true;
  /**
   * How much dealt by those inside in one turn has the one they are in throw them all up, but for a constitution save.
   */
  upset?: { least: number; dc: number };
  /**
   * The feet of moving it takes to get out of the one they are in once that is dead; none for one that lets go then.
   */
  exit?: number;
  /** What the one they are in does not do while it has anybody inside, by the names of it. */
  bars?: string[];
  /** Whether nobody inside teleports. */
  rooted?: true;
  /** Whether those inside are seen from outside, and see out. */
  clear?: true;
  /** The difficulty of breaking loose with an action, and how that is done (see `Escapes`). */
  escape?: number;
  escapes?: Escapes;
}

/** What something has to be made of to corrode. */
export type MadeOf = 'metal' | 'metalOrWood';

/**
 * What corrodes of what somebody wears and holds that no magic is in: one thing of those told, being made of something
 * where that is told, by one for each time.
 */
export interface Corroding {
  things: readonly ('armour' | 'shield' | 'weapon')[];
  made?: MadeOf;
}

/**
 * What stirs up one that was made indifferent to its foes: any attack on it as well as harm to it or to a friend it
 * sees harmed, or that harm alone.
 */
export type StirredBy = 'attack' | 'harm';

export interface HitEffect {
  damage?: DamageRoll[];
  /** The dice taken off all of its damage, which leaves it no less than 1 (see `BoonGiven.blowsLess`). */
  lessBy?: string;
  conditions?: ConditionGiven[];
  /** Feet pushed away, or pulled nearer where it is less than zero. */
  push?: number;
  /**
   * Pushed away as far as that, or pulled nearer where that is below nothing, or less far, or not at all, as whoever
   * does it likes, where it is no larger than so.
   */
  pushes?: { feet: number; noLarger?: CreatureSize };
  /** Pulled into the space of the one it comes from, as far in as there is room for it. */
  pulledIn?: true;
  /** Pushed five feet to a space of its own choosing that nobody is in, or prone where it is with none about. */
  ousted?: boolean;
  /**
   * Moved up to so many feet any way the one it comes from has it go, up off the ground too (see `EffectWhen.to`),
   * and held up there till the time given.
   */
  flung?: { feet: number; until: EffectEnd };
  /**
   * Pushed up to so many feet, and so many more for each point of the modifier its caster casts by (`plus`), straight
   * any way the one it comes from has it go (see `EffectWhen.to`): over the ground, or `up` off it as well.
   */
  thrust?: { feet: number; plus?: number; up?: true };
  /**
   * Whether whoever does it goes into the body of the one it takes hold of, and has the use of that (see `possess`).
   */
  possesses?: true;
  /**
   * Whether the soul of whoever does it goes out of the container it is in into the body of the one it takes hold of,
   * whose own goes into that (see `takeBody`).
   */
  jars?: true;
  /** Whether it drives a stake through the heart of whoever it is done to (see `driveStake`). */
  stakes?: true;
  /**
   * Thrown so many feet a way a die has it, or till something is in the way: harmed by a d6 for each ten feet of it,
   * and whoever it is thrown at by as much, laid prone as well, where that one fails a save of dexterity.
   */
  hurled?: { feet: number; dc: number };
  /**
   * What whoever does it learns of the one it takes hold of: how that one feels, or its alignment as well (see
   * `reads` among the beats).
   */
  reads?: 'feelings' | 'alignment';
  /**
   * A weapon pulled out of the hands of the one it takes hold of, and put down on a cell up to so many feet off where
   * the one the effect comes from has it go (see `EffectWhen.to`), for its owner to pick up again there.
   */
  disarms?: { feet: number };
  /** Holds it up in the air, up to so many feet higher, to be moved up and down there again later (see `loft`). */
  lofts?: number;
  /**
   * Whether a thing of metal the one it takes hold of wears or holds glows, as whoever does it picks: one it harms drops a
   * weapon on a failed save, and does worse while it does not (see `smart`).
   */
  heats?: true;
  /**
   * Has feelings calmed, as whoever does it likes for each it takes hold of, and by what they are stirred again (see
   * `calmed`).
   */
  calms?: StirredBy;
  /** Whether the one it takes hold of lets go of everything in its hands, there where it stands (see `dropHeld`). */
  dropsHeld?: true;
  /**
   * Whether the one who does it is restrained by it as well, both of them till neither has hold of the other (see
   * `PIN`).
   */
  pins?: true;
  /** What of what the one it is dealt to wears or holds is the worse for it, till that is mended (see `Corroding`). */
  corrodes?: Corroding;
  /** Whether the one who dealt it regains what was taken: all of it, half, or the damage of one kind of what it dealt. */
  drain?: true | 'half' | DamageKind;
  /**
   * Whether the most hit points of the one it is dealt to are fewer by the damage it took, or by the damage of one kind
   * of that, till a long rest: the damage of the blow it follows, where it deals none itself. One left with none dies.
   */
  maxHpDown?: true | DamageKind;
  /** How many years the one it is dealt to ages, so many times a roll of dice (see `EffectOn.aged`). */
  ages?: { dice: string; times: number };
  /**
   * Whether no rest gives those hit points back, but magic that gives back what was taken of them alone, or nothing but
   * the end of what took them (`'over'`).
   */
  maxHpKept?: boolean | 'over';
  /** Whether they are fewer as a disease has them be: for an hour, or till what lifts one does (see `sicken`). */
  maxHpAs?: 'disease';
  /**
   * What of the one it is dealt to it takes no lower than 1: the hit points left to it, and the most it has with them,
   * or the most it has alone.
   */
  sparing?: 'hitPoints' | 'most';
  /** What it leaves on one that goes on harming it (see `Festering`). */
  festers?: Festering;
  /** The save it asks at the next midnight, doing nothing till then: a poison, which what ends one ends as well. */
  midnight?: SaveAsked;
  /** Whether it shuts the one it is dealt to in the thing it is done with, to be let out again (see `captives.ts`). */
  captures?: string;
  /** Whether it has whom it comes over serve whoever did it for as long as it lasts (see `bindToServe`). */
  serves?: true;
  /** What it gives the one who deals it. */
  self?: BoonGiven;
  /** What it does in place of all the rest to one with so many hit points or fewer. */
  atMost?: { hp: number; effect: HitEffect };
  /** Whether it dies outright, or drops to 0 hit points, taking no damage. */
  dies?: boolean;
  drops?: boolean;
  /** The dice of what the one who did it regains where it dies of it. */
  feeds?: string;
  /** Whether one its damage brings down is dead, and lies dying no more than a monster does. */
  slays?: boolean;
  /**
   * Whether one its damage leaves with no hit points dies, and is dust, that little raises (see `Spell.raisesDust`).
   */
  dusts?: true;
  /** Whether one its damage kills stands there as a statue of ice until it thaws (see `Fighter.statue`). */
  freezes?: true;
  /**
   * Whether the body of one its damage kills is taken up into whoever did it, with nothing left but what that one had
   * (see `Fighter.dust`).
   */
  absorbs?: true;
  /** What it brings on one its damage brings down, who is stable. */
  fells?: ConditionGiven[];
  /** What it takes off a score of the one it is dealt to, who dies of it with none left, and till when. */
  lowers?: { ability: Ability; dice: string; until?: EffectEnd };
  /** What one killed by it rises as (see `noteWaking`). */
  slainRise?: SlainRise;
  /** Dies outright where it is this hard to beat or less. */
  killsOfChallenge?: number;
  /** What is added after a run straight at the target. */
  charged?: {
    moved: number;
    damage?: DamageRoll[];
    conditions?: ConditionGiven[];
    push?: number;
    /** What whoever ran may do then to the one it hit, at no cost. */
    then?: ActionStep;
  };
  gives?: BoonGiven;
  /** Whether it gives that only to one it has done any harm. */
  ifHarmed?: true;
  later?: { damage: DamageRoll[]; until: EffectEnd };
  /**
   * What of a turn it costs: the whole of the target's next one, or the action of the turn it falls on, as one
   * failing a save its turn starts with loses it then.
   */
  loses?: 'turn' | 'action';
  /** Whether whoever does it takes it inside of itself (see `Swallowing`). */
  swallows?: Swallowing;
  /** Whether it is taken out of the fight: while the spell lasts, or till the time given. */
  gone?: true | EffectEnd;
  /** How near whoever took it out of the fight it comes back, where that one chooses the place of it, in feet. */
  backWithin?: number;
  /**
   * Whether it is sent off to another plane for good: taken out of the fight, and not brought back as a spell ends. One
   * `'shut'` away is so held somewhere, till what holds it there is over with.
   */
  away?: boolean | 'shut';
  /** How one taken out of the fight finds its way back, which ends the spell. */
  wayOut?: WayOut;
  /** Whether a creature holding a spell lets it go. */
  unholds?: boolean;
  /** Whether a creature it is done to goes no farther in the turn it is done in, its own or that of another. */
  stops?: true;
  /** Whether it washes off what holy water ends (see `ConditionGiven.washes`). */
  washes?: true;
  /** Whether it has the one it is done to use its reaction, where it may, to go as far off from its source as it can. */
  drives?: true;
  /** What it lays on a creature of these kinds besides. */
  kindsMore?: { kinds: CreatureType[]; effect: HitEffect };
  /** What it does besides to a creature no larger than a size. */
  sizedMore?: { noLarger: CreatureSize; effect: HitEffect };
  /** What it does besides where its blow was struck at an advantage, at one no larger than a size where one is said. */
  keenMore?: { noLarger?: CreatureSize; effect: HitEffect };
}

/**
 * The shape an effect covers. One `near` a point takes in everything within so many feet of it, a step across
 * a corner counting as one along a side, as the feet between two creatures are counted.
 */
export interface EffectArea {
  shape: 'cone' | 'line' | 'emanation' | 'sphere' | 'cube' | 'near' | 'wave';
  /**
   * Feet long, for a cone or a line, and for a wave, which runs so far straight across the way it goes; feet across a
   * side, for a cube; feet around, for the rest.
   */
  size: number;
  /** Feet across, for a line; feet thick, for a wave. */
  width?: number;
  /** Whether it spreads around corners, reaching wherever within it is open to its middle, seen from there or not. */
  spreads?: boolean;
  /** Feet away its middle may be put, or for a cube the side of it that is nearest (see `areaReachOf`). */
  range?: number;
  /**
   * Feet high, for a cylinder: how far up from the ground it stands, as far up as it reaches across where none is said.
   */
  high?: number;
  /** Whether its middle is a thing that takes up a space on the ground, put only on open ground where nobody stands. */
  unoccupied?: boolean;
  /**
   * How many cells across the thing at its middle is, where that is more than one: its cell is that of the
   * thing's top left corner, and the area is measured from every side of it.
   */
  span?: number;
  /** Whether it is the area of a spell, which goes nowhere a spell is not cast through (see `LineGoing`). */
  spell?: boolean;
  /** Whether its middle is put only where whoever puts it sees. */
  seen?: boolean;
  /** Whether it goes through walls and all, about whoever makes it. */
  pervades?: true;
  /** Whether whoever it starts from is in it too, for what goes out all about somebody. */
  itself?: true;
}

/** How whoever turns something on somebody has to perceive that one: by sight, or by sight or hearing. */
export type Sighted = true | 'orHeard';

/** A save somebody is made to roll, and what becomes of them. */
export interface SaveAsked extends Fitting {
  save: Ability;
  /** The ability whoever is asked may roll it with instead, as it chooses. */
  saveOr?: Ability;
  dc?: number;
  /** Whether nobody rolls the save: what failing it does is done. */
  sure?: boolean;
  /** Whether those of the side of whoever does it let it take hold of them, with no save against it. */
  welcome?: true;
  /** Whether those whoever does it is fighting make the save with no roll. */
  heededByNoFoe?: true;
  /**
   * What whoever asks it attacks each it is asked of with, in place of any save, as it chooses: a weapon that shoots
   * ammunition, one piece for each, or whatever it strikes with from near.
   */
  strikesWith?: 'shot' | 'melee';
  /**
   * What of its own laid on somebody whoever asks it brings to an end by it, by the name of that: it is asked of those
   * alone who are under that, however far off they are.
   */
  endsLaid?: string;
  fail?: HitEffect;
  /** What becomes of somebody who fails by a lot, or fails again. */
  worse?: HitEffect;
  worseBy?: number;
  /** How much failing by does at once what failing again does otherwise. */
  skipsBy?: number;
  half?: boolean;
  both?: HitEffect;
  /** What becomes of whoever makes the save. */
  made?: HitEffect;
  /** What it goes by, where whoever strikes the blow it comes with may have it made or not, as it likes. */
  may?: string;
  /** Whether it is made only where the blow it comes with has harmed whoever is to make it. */
  ifHarmed?: true;
  /** Whether whoever strikes the blow it comes with has it made but once in any turn. */
  onceATurn?: true;
  /** The kinds of creature, or the words of the tags, of those that make it without rolling it. */
  madeBy?: string[];
  /** The kinds of creature that fail it without rolling it. */
  failedBy?: CreatureType[];
  /** The kinds of creature dealt all its dice can come to, whatever they come up. */
  mostOn?: CreatureType[];
  /** The save made again later of what failing it laid. */
  hold?: SaveHold;
  /** What becomes of one still under what failing it laid as the spell runs out its whole time, held all along. */
  full?: HitEffect;
  /**
   * The rays that strike each it is asked of in place of what failing it does, so many as a die rolled for each picks
   * (see `raysFor`): one save for all of those that strike one.
   */
  rayTable?: SpellRay[];
  area?: EffectArea;
  range?: number;
  targets?: number;
  maxSize?: CreatureSize;
  spares?: string[];
  /** Whether it takes no hold of the one who asks it, though that one is in its area. */
  sparesSelf?: boolean;
  /** Whether the one who asks it is asked it as well where it sees itself in a mirror (see `seesItself`). */
  mirrored?: true;
  only?: CreatureType[];
  /** The creatures alone it is asked of, by their own ids. */
  onlyIds?: readonly string[];
  /** Whether it takes hold of those alone that swim, having a speed for it. */
  swimmers?: true;
  /** Whether it takes hold of those alone that stand on the ground, and those of one alignment. */
  grounded?: true;
  alignedTo?: 'good' | 'evil';
  /**
   * Whether one who makes it is asked it no more, inured to it for the day; as well one who ends what failing it laid
   * by making it again (`saved`), or one whom that is `over` for by whatever. Inured to it of the one who asks it
   * alone, or of all creatures of some (`kin`), by their ids, or of whoever does it ({@link WHOEVER}); and `forGood`, or
   * for so many `rounds`, rather than for the day.
   */
  inures?: { after: 'made' | 'saved' | 'over'; kin?: string[]; forGood?: true; rounds?: number };
  /** Whether it is not asked of one what it laid lies on already: laid by the same one, or by anybody (`'any'`). */
  notTwice?: boolean | 'any';
  /** The most hit points somebody may have left for it to be asked of them. */
  atMostHp?: number;
  /** The least Intelligence somebody has for it to take hold of them: it does nothing to one duller. */
  leastInt?: number;
  /** The most Intelligence somebody has for it to take hold of them: it does nothing to one cleverer. */
  mostInt?: number;
  /** Whether whoever does it chooses whom of those in its area it is asked of, and leaves its friends out. */
  choosy?: boolean;
  /**
   * How many feet about whoever a blow hits it is asked of everybody, and not of that one alone; but of the one who
   * struck it where it says so (`sparesSelf`).
   */
  around?: number;
  /** Whether it is no save but a contest of the ability (see `Spell.contested`): of a blow, of the striker's own. */
  contested?: boolean;
  /** Whether each rolls that check with what they are practised at: strength as athletics, dexterity as acrobatics. */
  skilled?: boolean;
  /** Who of those it reaches it is asked of, by how they take in the one who does it; all of them where nothing. */
  heeds?: Heeding;
  /** Whether it is magic that asks it, though it is no spell: for those who resist magic. */
  byMagic?: boolean;
  /** Whether it is asked only of those the one who does it sees, or sees or hears. */
  sighted?: Sighted;
  /** Whether it is asked only of those who understand a language of the one who does it. */
  sharesTongue?: boolean;
  /** Whether it is asked only of those who see the one who does it as it truly looks (see `BoonGiven.disguised`). */
  trueForm?: boolean;
  /** Whether it goes through a door and whatever else is thin, though not through a wall (see `reachesMind`). */
  pierces?: boolean;
  /** Whether it is asked only of those who see what appears where they are. */
  seen?: boolean;
  /** The kinds of creature, or the words of the tags, of those who make the save at a disadvantage, as they are now. */
  harderOn?: string[];
  /** The least size of creature that makes it at an advantage, and the least that makes it with no roll. */
  easedFor?: CreatureSize;
  sureFor?: CreatureSize;
  /** Whether no cover helps whoever makes it. */
  uncovered?: boolean;
  /**
   * Whom failing it turns back into their own shape and keeps in that while they are in its area: shapechangers
   * as they are now, or any who are in another shape.
   */
  keepsShape?: 'shapechanger' | 'shifted';
}

/** So many uses of any one of the actions named. */
export interface ActionStep {
  times: number;
  of: string[];
  /** Whether it is taken once for each head the creature has left, and not so many `times`. */
  perHead?: boolean;
  /** The dice its times are thrown by as it is begun, where it is not so many each time. */
  dice?: string;
  /** Whether it comes before the other steps or not at all. */
  first?: boolean;
  /** The one way its blows are struck, where they might be struck from near and from afar. */
  to?: 'melee' | 'ranged';
  /** Whether no two of its uses are of the same action. */
  differs?: boolean;
  /** The spells alone it may be to cast, where it is a use of what casts more. */
  spells?: string[];
  /** The one alone it may be done to, by the id of that one, while it is left of a turn (see `Fitting.onlyAt`). */
  onlyAt?: string;
  /** Whether its blows are struck with both hands on the weapon, none being drawn for the other. */
  twoHanded?: true;
}

/** What some of the steps of something made of several may be given up for. */
export interface StepSwap {
  /** The actions, any one of them. */
  of: string[];
  /** The actions a use of which is given up for it, where that is not any blow. */
  from?: string[];
  /** How many of them it takes the place of, where that is not one. */
  takes?: number;
  /** Whether as many of them may be given up for it as there are, and not once alone. */
  often?: boolean;
  /** Whether each of the actions may be done so once, those that draw on one store counting as one of them. */
  each?: boolean;
  /** The spells alone it may be to cast, where it is a use of what casts more. */
  spells?: string[];
  /** Whether it may be done only by one that flies. */
  aloft?: boolean;
}

/** What follows as the blows of something made of several hit. */
export interface StepsFollowed {
  /** The blows that count. */
  of: string[];
  /** How many of them have to hit the same one, where that is not one alone. */
  hits?: number;
  /** The largest creature it follows for. */
  maxSize?: CreatureSize;
  /** What is laid on the one hit first. */
  lays?: HitEffect;
  /** What may then be done to that one and nobody else. */
  step: ActionStep;
}

export interface SpellKnown {
  spell: string;
  /** The level it is cast at, where that is not its own. */
  level?: number;
  perDay?: number;
  /** The level of slot it is prepared under. */
  slot?: number;
  /**
   * Whether its book has it cast on oneself before a fight; or lets one do so as the fight begins, which is `asked` of
   * it where its light would show it anything (see `castAhead`).
   */
  ahead?: boolean | 'asked';
  /** How many of the uses of what casts it one cast takes, where that is more than one. */
  cost?: number;
  /**
   * The most of those uses its caster may put into one cast, where they choose how many: each beyond the first has it
   * cast a level higher (see `SpellCast.charges`).
   */
  upTo?: number;
  /** What of the spell is otherwise than its book has it, as this one casts it. */
  as?: SpellBent;
  /** The one way of it it is cast, where that was settled as it was stored (see `storeSpell`). */
  way?: string;
  /** How far along whoever cast it is, where another casts it now that they stored it in. */
  cr?: number;
  /** Whether a short rest gives its uses back as well as a long one. */
  shortRest?: true;
  /** Whether no damage breaks the concentration of this one on it. */
  steady?: true;
  /** Whether the save casting it asks of its caster is made without a roll (see `Spell.strains`). */
  sure?: true;
  /** Whether it is cast only out of bright light, where the one who casts it is. */
  unlit?: true;
  /** The thing it was cast into that it is cast out of, and which of the spells in that it is (see `listsKept`). */
  keptIn?: { readonly name: string; readonly nth: number };
  /** Whether it may be cast as a ritual whether or not what casts it lets the others be. */
  asRitual?: true;
  /**
   * The calling it is a spell of, where it is there by that, or out of its list: not by its people, nor out of the list
   * of another.
   */
  of?: string;
  /** The ability it is cast with, where that is another than that of what casts it. */
  by?: Ability;
  /** Whether it takes a slot of the pact of a warlock, and no other. */
  ofPact?: true;
}

/**
 * How a creature troubles the sleep of somebody, who has no good of that rest either (see `hauntSleepers`): with no save
 * against it, having so many fewer hit points at the most, till magic gives them back; or by a save, dealing it harm as
 * it wakes, which is taken off the most it has as well.
 */
export interface Haunting {
  readonly saps?: string;
  readonly save?: Ability;
  readonly dc?: number;
  readonly harms?: DamageRoll;
  /** The kinds of creature it is done to alone. */
  readonly only?: readonly CreatureType[];
  /** What keeps the soul of one that dies of it (see `Fighter.soulKept`), or of an evil one alone. */
  readonly keepsSoul?: { readonly in: string; readonly evil?: true };
}

/** What of a spell a feature of whoever casts it puts in place of what its book has. */
export type SpellBent = Partial<Omit<Spell, 'id' | 'name' | 'level' | 'text'>>;

/** So many allies of a kind of creature that are up, told by a word of their names, as near as so many feet. */
export interface Company {
  readonly of: string;
  readonly count: number;
  readonly feet: number;
}

interface ActionBase {
  name: string;
  /** The words of the rules, in English. */
  text: string;
  /** The least roll of a d6 that brings it back, once used. */
  recharge?: number;
  perDay?: number;
  /** The seconds it takes with no fight on, where that is longer than an action; in a fight nobody has the time. */
  seconds?: number;
  /** The minutes it takes with no fight on, as dice, where those are rolled for. */
  minutes?: string;
  /** Whether it takes a word of command, which has to be spoken aloud by the older rules and may be signed by the newer. */
  spoken?: true;
  /** Whether it is done to whoever drinks what it goes by, the one who has it or another they give it to. */
  drunk?: true;
  /** How hard the constitution save is that its doer makes to do it again before a long rest, not to be the more exhausted. */
  strains?: number;
  /** How many legendary actions it takes. */
  cost?: number;
  /** What it shares its uses with, where several things are drawn from one store. */
  pool?: string;
  /** What else doing it takes one use of, and is not done without: something counted by another name. */
  drains?: string;
  /** What has to have something left in it for this to be done, by what that is counted under, though it takes none. */
  whileLeft?: string;
  /** What has to have nothing taken out of it yet for this to be done, by what that is counted under. */
  whileWhole?: string;
  /**
   * How often in a hundred it breaks what it is done with: as it is done, harming whoever does it (`harm`); or so many
   * times more often each time since that filled again (`each`), in which case nothing comes of it (see `risking.ts`).
   */
  risks?: { readonly chance: number; readonly each?: true; readonly harm?: DamageRoll };
  /** What has to have been done already in the same turn for this to be done, by the name of that. */
  afterDoing?: string;
  /** What has to have been called up by a thing or a spell, and be there yet, for this to be done, by the name of that. */
  whileCalled?: string;
  /** How many of its uses doing it once takes, where that is more than one. */
  takes?: number;
  /**
   * Which of the uses of that store it is, where each use of it does something else: the first, the second, and so on.
   */
  nth?: number;
  /** Whether a short rest brings its uses back, all of them or one; a long one always brings them all. */
  shortRest?: 'all' | 'one';
  /** Whether it is done only by one that has nobody in its grip. */
  emptyHanded?: boolean;
  /** Whether it is done only by one that is under water. */
  underwater?: true;
  /**
   * What of its own whoever does it does it with, by the name of that, so that it cannot once that is broken (see
   * `ThingHad`).
   */
  withThing?: string;
  /** Whether doing it again puts an end to what it last laid on anybody, whatever comes of it now. */
  anew?: true;
  /** The company whoever does it has to be in to do it: so many of its own kind, near enough (see `isInCompany`). */
  amid?: Company;
  /** Whether it sets alight what it comes over or strikes that is flammable and that nobody wears or carries. */
  ignites?: true;
  /** Whether it is only ever done as one of the steps of something made of several. */
  stepOnly?: boolean;
  /** Whether it takes neither an action nor a bonus action. */
  free?: boolean;
  /** Whether it is done only right after what opens it, before anything else (see `TurnSpent.opened`). */
  opened?: true;
  /** What doing it lets whoever does it do right after it, by the name of that. */
  opens?: string;
  /**
   * Whether it is done only once granted in the same turn, whatever else is done before it (see `TurnSpent.granted`).
   */
  granted?: true;
  /** The dice of how many long rests it takes to come back, once done. */
  restsFor?: string;
  /** How many days its uses take to come back, once the last of them is spent, no rest giving any back till then. */
  daysFor?: number;
  /** Whether the spells it casts are asked for through it alone, and told apart from those at hand. */
  asked?: true;
  /** What is there again as it is done, by what that is counted under. */
  restores?: string;
  /** Whether it is done only as the turn of whoever does it starts, before anything else. */
  atStart?: true;
  /**
   * What it may be done after in its own turn alone: dealing damage to a creature that was down to half its hit points
   * already, bringing one down to none with an attack from near, the Attack action being all taken, or an attack of
   * that action struck with a weapon to strike with from near or with nothing (`'meleeAttack'`).
   */
  after?: 'bloodiedHit' | 'felled' | 'attackAction' | 'meleeAttack';
  /**
   * What it may be done during alone: the Attack action, which its doer has to take with its action then, where it has
   * not begun it yet.
   */
  during?: 'attackAction';
  /** Whether it is what anybody may do, written in no stat block (see `bareHanded`). */
  anybodys?: boolean;
  /** Whether it takes the Magic action, by the newer rules, as a cleric or a paladin channelling divinity does. */
  magic?: boolean;
  /** What it draws on, where that is the store of something magic, its `perDay` being the most there is in that. */
  store?: ItemStore;
  /** Whether it is something out of the pouch a side shares, which holds one fewer for it. */
  pouch?: boolean;
  /** Whether nobody of that side knows what it is, for one of those (see `asUnknown`). */
  unknown?: true;
  /** What of the goods a side shares it is done with (see `gear-goods`), of which there is one fewer for it. */
  gear?: string;
  /** Whether that is there again after it all the same, as what is not used up by being used is. */
  keepsGear?: true;
  /** Whether it may be done in place of one of the attacks the Attack action comes to, as that action by itself. */
  replacesAttack?: true;
  /** The shapes of its own whoever does it does it in alone, by their ids (see `OwnShapes`). */
  forms?: readonly string[];
  /**
   * What has to be on whoever has it for it to be there at all, by its name: the blade of a sun blade, while it is out.
   */
  whileOn?: string;
  /** What whoever has it has to have in hand for it to be there: a weapon by its blows, another magic thing by its id. */
  holding?: string;
  /** The forms that weapon, or the one it is struck with, has to be in for it to be there, where not any will do. */
  inForms?: readonly WeaponForm[];
}

/** A mastery of a weapon that may take the place of that of another for an attack. */
export type Mastery = 'cleave' | 'graze' | 'nick' | 'push' | 'sap' | 'slow' | 'topple' | 'vex';

export interface AttackAction extends ActionBase, Fitting {
  kind: 'attack';
  to: 'melee' | 'ranged' | 'either';
  bonus: number;
  reach?: number;
  /** Feet it carries without trouble, and the furthest it goes at all. */
  range?: [number, number];
  /** How much of what it adds its bearer may have guard them instead, as they first attack with it in a turn of theirs. */
  guards?: number;
  /** Whether magic has what it is struck with be thrown, and fly back to the hand it was thrown with, hit or miss. */
  returns?: true;
  /**
   * What it asks, as it is hurled, of every creature in a line 5 feet wide to whoever or whatever it is made at, but for
   * whoever hurls it and the one at the end of that; or of that one too, in place of any attack roll (`forgoes`).
   */
  bolts?: SaveAsked & { forgoes?: true };
  /** Whether magic has what it is struck with be thrown, though it is not made for that. */
  hurled?: true;
  /** What whoever strikes with it may swear on it, by what that is counted under (see `oaths.ts`). */
  swears?: string;
  /** Whether magic has what it is struck with make what it shoots, so that it takes no ammunition. */
  makesShots?: true;
  /** Whether it deals no damage at all, whatever else would add any to it. */
  harmless?: true;
  hit?: HitEffect;
  then?: SaveAsked;
  /** What the magic of what it is struck with asks of whoever it hits, besides what the blow does by itself. */
  asks?: readonly SaveAsked[];
  /** The kind of damage it deals that no resistance makes less of. */
  through?: DamageKind;
  /** Whether the hit points lost to it come back by rest alone (see `kept-wounds`). */
  seals?: true;
  /** How much the surer it is to hit creatures of some kinds. */
  surerOn?: { readonly kinds: readonly CreatureType[]; readonly toHit: number };
  /** The largest creature the rest of what it does is done to: a larger one it deals its damage alone. */
  maxSize?: CreatureSize;
  /** The largest creature it may be struck at. */
  noLarger?: CreatureSize;
  /** Whether the book has it struck at a creature, and at no thing. */
  creaturesOnly?: true;
  /** Whom it hits with no roll: one held in the grip of it, or anybody. */
  sureOn?: 'held' | 'any';
  /** The weapon of the table it is struck with, for one who keeps track of its weapons (see `Creature.arms`). */
  arm?: WeaponId;
  /** Whether whoever strikes it with the other hand may do so as part of the Attack action (see `Mastery`: `nick`). */
  nicks?: true;
  /** Whether it is struck with a light weapon, which leaves the other hand a blow. */
  light?: boolean;
  /** Whether it is that blow, there to be struck only once one with a light weapon has been. */
  offHand?: boolean;
  /** Whether that one adds the ability it is struck with to its damage all the same, by who has learnt to. */
  addsAbility?: true;
  /** What a 1 or 2 on one of its damage dice counts as, or whether that die is thrown `again`, once. */
  lows?: LowsAs;
  /** Whether it deals the ability it is struck with, and no more, where it misses. */
  grazes?: true;
  /** Whether a hit with it from near goes on into a second creature, once a turn (see `cleaveOn`). */
  cleaves?: true;
  /** Whether what it is struck with is magic. */
  magical?: boolean;
  /** The ability it is struck with, where its calling tells of it. */
  by?: Ability;
  /** What an ability adds to its roll and to its damage, where it is a blow with a weapon somebody holds. */
  plus?: number;
  /**
   * The masteries it may be struck with, one of them at each attack, where that is chosen: that of its weapon first.
   */
  masteries?: readonly Mastery[];
  /** What a 20 on the die does besides, with something magic. */
  onTwenty?: TwentyEffect;
  /** How many times over its dice are rolled as it strikes a telling blow, where that is not twice. */
  critTimes?: number;
  /** Whether each of its own dice deals the most it may where it hits a thing (see `StruckThing`), and no creature. */
  mostAtThings?: true;
  /** Whether a use of it is counted only as it hits. */
  paidOnHit?: boolean;
  /**
   * Whether it is struck with a weapon, where it may be shot or thrown: an attack of a monster's the book tells
   * of as one. What an adventurer strikes with what it holds is struck with a weapon all the same (see `plus`).
   */
  weapon?: boolean;
  /** What that is made of or plated with, where that counts for something (see `Creature.hide`). */
  metal?: Metal;
  /** The weapon a spell strikes it with, by the name of the blow with that. */
  struckWith?: string;
  /**
   * Whether it is the attack of a spell, struck with no weapon and by no ability of the body: one a spell makes, or
   * a monster's the older book tells of as one.
   */
  spell?: boolean;
  /** Whether its attack roll has advantage against one that wears armour made of metal. */
  betterOnMetal?: boolean;
  /**
   * Whom else its attack roll has advantage against: one in the grip of the one striking, or one that is hurt; or
   * anybody during the first round of a fight.
   */
  betterOn?: 'held' | 'hurt' | 'firstRound';
  /** Whether its attack roll has advantage against anybody, or disadvantage. */
  better?: true;
  worse?: true;
  /** Whether nobody strikes it as it is struck, so that nothing about whoever it is of helps or hinders it. */
  unhanded?: true;
  /**
   * Whether it is one of the attacks of the Attack action though something magic lets it be struck, for which it takes no
   * Magic action.
   */
  ofAttack?: true;
}

/** What a weapon does as the die of its attack comes up 20. */
export interface TwentyEffect {
  /** A save it asks of whoever it hit. */
  then?: SaveAsked;
  /** What it deals more to one who keeps all its heads, as it takes a head off anybody else (see `takeHead`). */
  beheads?: DamageRoll;
  /** What of what it holds is spent as whoever it hit dies of the save, and has to be left for that to be asked. */
  spends?: string;
  /** Whether the save is asked for any critical hit with it. */
  onCrit?: true;
  /** The most hit points whoever it hit had as it struck them, for the save to be asked. */
  mostHp?: number;
  /** Whether it cuts a limb off whoever it hit where another d20 comes up 20 as well (see `cutDeep`). */
  lops?: true;
  /** Whether whoever it hit is a level more exhausted. */
  wearies?: true;
}

/** How one leaps onto others to do something to all those in the space it comes down in. */
export interface LeapOnto {
  /** The feet across it leaps at the least, and at the most. */
  least?: number;
  most: number;
  /** The feet of moving that takes; as many as it leaps, as any leap does, where none are told. */
  costs?: number;
  /** The largest there has to be somebody no larger than where it comes down. */
  noLarger?: CreatureSize;
}

export interface SaveAction extends ActionBase, SaveAsked {
  /** How many rounds what it lays lasts, or that many times what some dice come to, thrown once for all. */
  goesOn?: { readonly rounds: number; readonly times?: string };
  kind: 'save';
  dc: number;
  /** The dice of hit points one creature in its area that whoever does it chooses regains. */
  mends?: string;
  /** Whether it is asked of everybody in the space of the one who does it, whoever's friends they are. */
  sharing?: true;
  /** Whether it harms the things in its area that nobody wears or carries as well (see `harmThings`). */
  objects?: true;
  /** How far off the sound is heard that it makes, in feet, where its words say so (see `soundOf`). */
  heard?: number;
  /** How it leaps onto those the save is asked of, who are all in the space it comes down in. */
  onto?: LeapOnto;
  /** Whether it is done to a keg of powder, and put at the cell of one alone. */
  keg?: boolean;
  /** Feet off the one who does it throws whom it takes hold of down, as far as it can see, before the save is asked. */
  throws?: { feet: number };
  /** Whether what it lays is held by concentrating on it, as a spell is. */
  holds?: boolean;
  /**
   * Whether it is a reaction to somebody starting a turn near the one who does it, in sight of it and within its range.
   */
  asReaction?: 'turnNear';
  /** Where the one who does it may go at once after it. */
  onward?: Going;
}

/** Something a rogue may do with a sneak attack by giving up dice of it (see `CUNNING_STRIKES`). */
export type CunningKey = 'poison' | 'trip' | 'withdraw' | 'stealth' | 'daze' | 'knockOut' | 'obscure';

/**
 * What of those one has learnt, how many of them it may do with one sneak attack, and the difficulty of their saves.
 */
export interface Cunning {
  strikes?: readonly CunningKey[];
  most?: number;
  dc?: number;
}

/**
 * What has a fighter go somewhere at once, which is none of the moving it does in its turn (see `goOff`): so many
 * times the speed it goes by, once over where nothing is told, or so many feet.
 */
export interface Going {
  move?: number;
  feet?: number;
  /** What it goes by, where that is not its feet or whatever is fastest: its wings, or water it stays in. */
  by?: 'fly' | 'swim';
  /**
   * Whether it goes nowhere but straight toward an enemy: one it sees, one it makes out by any sense, or the one hit.
   */
  toward?: 'seen' | 'sensed' | 'struck';
  /** Whether it may go there through the ground as well, by its burrowing (see `burrow`). */
  burrows?: true;
  /** Whether nobody it leaves the reach of strikes at it for that. */
  slips?: boolean;
  /** Whether it is there to get away by, which one left to itself goes as far from its enemies by as it may. */
  away?: true;
  /** Whether it may hide where it comes to. */
  hides?: boolean;
  /** Whether it goes only where all of it is under water. */
  under?: true;
  /** What it does to those whose spaces it goes through, being no larger than so: each is asked a save of it once. */
  tramples?: Trampling;
  /** Whether it goes only holding somebody, whom it lets fall from as high as what is left of the way takes it up. */
  drops?: true;
  /** What it has as long as it is on its way. */
  during?: BoonGiven;
}

/** Going through the spaces of others no larger than so, and the save each of those is asked for it. */
export interface Trampling {
  noLarger: CreatureSize;
  asks: SaveAsked;
  /** Whether it goes into those spaces to stay there, and into those alone of whom it has room for inside of it. */
  into?: true;
  /** Whether one that makes its save is out of the way, in a space beside it; one with no such space fails it. */
  aside?: true;
  /** Whether that save is asked again each time it comes into the space of the same one on the way. */
  again?: true;
}

/**
 * What a creature does with its reaction about what others do, but for turning aside a blow at itself: makes whoever
 * wears its amulet harder to hit, before an attack is rolled at them or `onHit`, once it hit (`'ward'`); has one of its
 * side of so many sizes take a blow in its place (`'swap'`); catches what is hurled at it by a save (`'catch'`);
 * teleports, as something else it does lets it, to within some feet of one that ends a move as near as `feet`
 * (`'pursue'`); cries out, to be heard `heard` feet away, as something comes within `feet`: for so many rounds, or for
 * as long as that is there and some turns `more` (`'cry'`); or does something else it does as an attack hits it
 * (`'lash'`).
 */
export type Reacting =
  | { is: 'ward'; ac: number; onHit?: true }
  | { is: 'swap'; sizes: CreatureSize[] }
  | { is: 'catch'; save: Ability; dc: number }
  | { is: 'pursue'; feet: number; within: number; by: string }
  | { is: 'cry'; feet: number; heard: number; rounds?: number; more?: string }
  | { is: 'lash'; by: string };

/** Going elsewhere at once, and what that brings on those within so many feet of there who see it. */
export interface Whisking {
  feet: number;
  size: number;
  fail: HitEffect;
}

/** The actions anybody may take. */
export type PlainAction =
  | 'dash'
  | 'dodge'
  | 'slip'
  | 'hide'
  | 'help'
  | 'escape'
  | 'free'
  | 'rouse'
  | 'tend'
  | 'aid'
  | 'assist'
  | 'influence'
  | 'rope'
  | 'search'
  | 'study'
  | 'disarm'
  | 'unlock'
  | 'burst'
  | 'don'
  | 'doff';

export interface MultiAction extends ActionBase {
  kind: 'multi';
  steps: ActionStep[];
  /** The other sets of steps any one of which may be taken in place of the first. */
  or?: ActionStep[][];
  /** Whether it is begun by itself alone and by none of its steps, for what else it takes to do it. */
  alone?: true;
  /** The steps it is made of instead in a turn something of a name was done in already. */
  once?: { did: string; steps: ActionStep[] };
  /** What some of the steps may be given up for. */
  swap?: StepSwap;
  /** What follows as its blows hit. */
  follows?: StepsFollowed;
  /** The share of its speed it may move first. */
  move?: number;
  /** Whether nobody gets a blow at it for leaving their reach as it does. */
  slips?: boolean;
  /** How many feet off it may teleport first. */
  teleport?: number;
  /** The dice of what whoever does it regains with it. */
  heals?: string;
  /** Whether no two of its attacks may be made against the same one. */
  apart?: boolean;
  /** Whether it is the Attack action, of the several attacks that Extra Attack and the like make it. */
  attackAction?: boolean;
}

/** How one who prepares its spells may change those it has ready as it finishes a long rest (see `readyingOf`). */
export interface Readying {
  /** The spells that cure others that it may have ready and has not, by their ids. */
  cures: string[];
  /** The spells it chose that may make room for others, by their ids, those it can best do without first. */
  spares: string[];
  /** How many it may change at a rest, where that is not as many as it likes. */
  most?: number;
}

/** What lets somebody have a spell in place of another it has: what it does for that, or what of its own it changes. */
export const SPELL_CHANGERS = [
  'prepares',
  'memorizes',
  'cantrip',
  'lineage',
  'masters',
  'bookCantrips',
  'bookRituals',
] as const;
export type SpellChanger = (typeof SPELL_CHANGERS)[number];

/** How somebody may change some of its spells for others at its own choosing. */
export interface SpellChange {
  readonly by: SpellChanger;
  /** Those it may change, by the ids of what it has by its calling before it changes any. */
  readonly gone: readonly string[];
  /** What it may have in their place where it does not have that already, by its ids. */
  readonly come: readonly string[];
  /** Whether that has to be of the level of what it stands in for. */
  readonly sameLevel?: true;
  /** As what it finishes it may: a rest of one kind, one of either, or a study it may begin at any time. */
  readonly after: 'longRest' | 'shortRest' | 'rest' | 'study';
  /** How many of them it may change then, where that is not all of them. */
  readonly most?: number;
  /** The seconds that study takes, for all it changes by it. */
  readonly seconds?: number;
  /** Whether it takes a minute for each level of each of them to have them ready, once a rest. */
  readonly studies?: true;
  /**
   * What of what is written into its book it may have as well: anything of a level it has a slot for, or what is low
   * enough to be mastered, by the newer rules only as it takes an action.
   */
  readonly fromBook?: 'any' | 'masterable' | 'masterableAction';
}

/** How somebody writes spells into a book of its own off scrolls (see `copyingOf`). */
export interface Inscribing {
  /** What it may write: the spells of the list of a calling, or the rituals of any. */
  readonly of: string;
  /** The highest level of spell it may write. */
  readonly top: number;
  /** What the book holds, by the ids of the spells. */
  readonly holds: readonly string[];
  /** The school the spells of which take but half the time and the gold. */
  readonly halves?: string;
}

/** What casting a spell takes: words, gestures, or a material component that has no cost told and is not consumed. */
export type SpellPart = 'verbal' | 'somatic' | 'material';

export interface SpellsAction extends ActionBase {
  /**
   * Whether it casts what whoever does it does not know, out of their own slots and by a check (see `pulledOf`); and how
   * hard a check of their wits is that it asks of them for the spell to come off (see `misfire`).
   */
  pulls?: true;
  asksWits?: number;
  kind: 'spells';
  /** What it casts them without, though the spells take it. */
  without?: SpellPart[];
  readies?: Readying;
  /** How else it may change its spells, and when. */
  changes?: readonly SpellChange[];
  /** The book it writes spells into, where it has one. */
  inscribes?: Inscribing;
  /** What it casts as rituals: those of its spells it has at hand (`own`), and those of its spell book, by id. */
  rituals?: { readonly own?: true; readonly book?: readonly string[] };
  ability?: Ability;
  /** The level it casts as, which its cantrips grow by, where the book tells one: else its challenge, or its own. */
  casterLevel?: number;
  dc?: number;
  bonus?: number;
  /** What it adds by an ability, where that is not whoever casts it who does. */
  plus?: number;
  spells: SpellKnown[];
  slots?: Record<string, number>;
  /** How many of its spells one use of it casts, where that is more than one. */
  casts?: number;
  /** The spells one of those casts may be given over to, once a use. */
  swap?: SpellKnown[];
  /** The level of the slot that, spent, gives back a use of it when none is left, with no action. */
  restoredBySlot?: number;
  /** What its slots are counted under apart from the others of whoever casts by it (see `slotKeyOf`). */
  apart?: string;
  /** The calling whose spells it casts, for one who follows several (see `mixed`). */
  calling?: string;
  /** Where the one who casts may go at once after it. */
  onward?: Going;
  /** Whether it casts them on behalf of another alone, who tells it what they wish for (see `isWishedOf`). */
  behalf?: true;
  /** Whether it casts Wish, and with it any spell that stands in for (see `wishedOf`). */
  wishes?: true;
}

/**
 * Healing drawn out of a store of hit points, as many of them as are wanted at a time: the store is the action's
 * `perDay`, counted in points. What it may end besides costs `cost` points of it each, which heal nothing.
 */
export interface PooledHealing {
  readonly cures: readonly Curable[];
  readonly cost: number;
  /** Whether each thing that laid one of those on somebody is paid for by itself, and not all of them at once. */
  readonly each?: boolean;
}

/**
 * Calling on a god: heard on so much or less on a d100, or without fail; what may then be done once in the same turn,
 * by its name; and for how many days nobody is heard again after that.
 */
export interface Calling {
  readonly opens: string;
  readonly chance?: number;
  readonly days: number;
}

/** What has a creature split into two new ones (see `splitApart`). */
export interface Splitting {
  /** The kinds of damage it is to be dealt, whether it takes any of that or not. */
  by: readonly DamageKind[];
  /** Whether it splits as it becomes bloodied too. */
  bloodied?: true;
  /** The hit points it is to have left at the least. */
  least: number;
  /** How large it is to be. */
  sizes: readonly CreatureSize[];
}

/**
 * What somebody does with something a spell left that goes off later (see {@link ChargeAsked}): touch it where it hangs,
 * throw it, hand it to another, set it down or take it up; by what spell it is, and whose.
 */
export interface ChargeDeed {
  spell: string;
  from: string;
  does: 'touch' | 'throw' | 'give' | 'down' | 'take';
}

/**
 * What is done with a thing a spell of light or darkness is on (see `litThingDeeds`), by the number it has among what
 * spells left: it is covered with something no light comes through, or bared again, taken up or put down.
 */
export interface LitThingDeed {
  nth: number;
  does: 'covers' | 'bares' | 'takes' | 'puts';
}

export interface SmallAction extends ActionBase {
  kind:
    | 'move'
    | 'slip'
    | 'dodge'
    | 'step'
    | 'leap'
    | 'heal'
    | 'gives'
    | 'parry'
    | 'surge'
    | 'hide'
    | 'shift'
    | 'resize'
    | 'steer'
    | 'orders'
    | 'keeps'
    | 'ends'
    | 'takes'
    | 'goes'
    | 'search'
    | 'ruins'
    | 'gnaws'
    | 'trade'
    | 'regains'
    | 'calls'
    | 'reacts'
    | 'crosses'
    | 'burrows'
    | 'evokes'
    | 'unreads'
    | 'flits'
    | 'rolls'
    | 'fetches'
    | 'lifts'
    | 'changes'
    | 'splits'
    | 'handles'
    | 'companion'
    | 'charge'
    | 'covers'
    | 'berries'
    | 'bonds'
    | 'steals'
    | 'recalls'
    | 'looses'
    | 'strays'
    | 'gear'
    | 'text';
  /** What it does with the weapon of a pact, for what does something with that (see `pactDeeds`). */
  bonds?: 'makes' | 'binds' | 'breaks' | 'dismisses';
  /** Whether it has whoever does it know of what is hallowed so near them as they feel for some kinds of creature. */
  feelsHallowed?: true;
  /** What is done with the goods it is done with, for what does what no other kind of action does (see `gearDeeds`). */
  gearDoes?: GearDeed;
  /** What it may make with that, by what those go by among the goods, one of them to be chosen (see `Use.makes`). */
  makes?: readonly string[];
  /**
   * Whether what it gives goes on for as many minutes as are left in the store it draws on, which it takes minute by
   * minute, one at the least, till whoever has it puts an end to it (see `ItemStore.minutes`).
   */
  byMinutes?: true;
  /**
   * What of a turn whoever has what it gives puts an end to that with before its time, as a thing worn or held lets
   * them, and whether they do so only with their feet on the ground (`landed`); it is not done anew while it lasts (see
   * `dismissable`).
   */
  quits?: { takes: 'action' | 'bonus' | 'nothing'; landed?: true };
  /** What is done with something a spell left that goes off later (see `chargeDeeds`). */
  charge?: ChargeDeed;
  /** What is done with a thing a spell of light or darkness is on (see `litThingDeeds`). */
  lit?: LitThingDeed;
  /** What is done with a light that burns with a flame (see `lampDeeds`). */
  lamp?: LampDeed;
  /**
   * What its doer has to do with the familiar it called: perceive through its senses, send it off for a while (`off`) or
   * for good (`gone`), or call it back (see `familiarDeeds`); or, for one that has made a copy of somebody, mean to have
   * it repaired or not (see `repairDeeds`); or move the servant it has called (see `servantDeeds`); or perceive through
   * the double it has made of itself, or for itself again (see `doubleDeeds`).
   */
  bids?: 'senses' | 'off' | 'gone' | 'back' | 'repairs' | 'moves' | 'double';
  /** What it orders whoever is in its doer's power to do (see `ordersOf`). */
  orders?: OrderSort;
  /** By what spell its doer made those it orders so instead, where it does (see `commandsOf`). */
  commands?: string;
  /**
   * Where a soul that is out of its body goes: home into its own `body`, or back into the container (`jar`) out of that
   * of another; or whether it has that body get out of its armour (`doffs`). See `flit`.
   */
  flits?: 'body' | 'jar' | 'doffs';
  /** What it has a hand put to: a trap, or a lock (see `handle`). */
  handles?: Handled;
  /** What has whoever does it split in two, for what is only ever done as a reaction to that. */
  splits?: Splitting;
  /** What it turns whoever does it into, for what changes it into a creature of the books. */
  becomes?: ShapeAsked;
  /** What calling on somebody comes to, for what does. */
  calls?: Calling;
  /** Whether it puts an end to the shape one is in that lets it keep what it has learnt (see `ShapeAsked.keeps`). */
  leavesShape?: true;
  /** What it does about something others do, for what is only ever done with a reaction. */
  reacts?: Reacting;
  /** What it does about a d20 test, for what is only ever done with a reaction to one. */
  mends?: readonly Mending[];
  /** What it takes off what an attack that hit its doer deals, for what is only ever done with a reaction to that. */
  lessens?: Lessening;
  move?: number;
  feet?: number;
  /** The feet of moving a leap takes, however far it goes, or what takes one elsewhere at once does. */
  costs?: number;
  /** Whether those on its back come along as it teleports, whom that otherwise leaves where they are. */
  withRiders?: true;
  /**
   * How one teleports where it does not go so far to where it sees: from beside a tree to beside another no farther
   * than so many feet from that; or anywhere it knows of. It takes so many willing ones beside it along, as something
   * may that has it go faster (see `takeAlong`).
   */
  byTrees?: number;
  anywhere?: true;
  brings?: number;
  /** Whether one that goes through the ground stays in it where it comes to (see `burrow`). */
  under?: true;
  /** Whether whoever moves so draws no blow from those it leaves the reach of, for the turn. */
  slips?: boolean;
  distance?: number;
  /** The cell so far about which one teleports to, where that is not the one it is at. */
  about?: number;
  /**
   * Within how many feet of whoever does it another comes out that it teleports, or a thing that it `fetches`, rather
   * than so far from where that was, and the largest creature it does that to.
   */
  near?: number;
  noLarger?: CreatureSize;
  dice?: string;
  /** Whether it is done for nobody else, or for anybody but oneself. */
  on?: 'self' | 'others';
  /** Whether it has whoever it is for eat one of the berries in hand a spell left there (see `BoonGiven.berries`). */
  eats?: true;
  /** What else is done with those: some are handed over, or those of one that is down are taken up (see `berryHandings`). */
  berries?: 'gives' | 'takes';
  /** Whether it brings nobody past half of all they have. */
  upToHalf?: boolean;
  /** Whether it heals out of a store of points rather than by its dice, and what else the store may end. */
  pooled?: PooledHealing;
  /** The conditions it ends on whoever it heals, and what else; or but one thing of all that (`endsOne`). */
  conditions?: ConditionName[];
  lifts?: Lifted[];
  /** Whether it takes off every level of exhaustion there is, and not one alone. */
  liftsAll?: true;
  endsOne?: true;
  /** The kinds of creature it does nothing for (see `isOfKind`). */
  spares?: string[];
  /** The kinds of creature alone it does anything for (see `isOfKind`). */
  only?: string[];
  /** Whether it restores so many hit points altogether, which whoever does it divides among those it is turned on. */
  shared?: boolean;
  range?: number;
  /** Whether it is given only to one that whoever gives it sees, and only to one that takes in that one so. */
  sighted?: Sighted;
  heeds?: Heeding;
  gives?: BoonGiven;
  /**
   * What it fills a weapon its doer holds with besides, of its picking: one to strike with from near where that is
   * said.
   */
  imbues?: Imbued & { melee?: true };
  /** Whether it is done only by one that has not moved in its turn, and moves no more in it. */
  still?: boolean;
  /** Whether what it gives lasts as long as whoever does it concentrates on it, as on a spell. */
  holds?: boolean;
  /** How many rounds what it gives lasts, or how many times over that, by dice thrown as it is done. */
  lasts?: number;
  lastsTimes?: string;
  /** What it puts an end to of what the one who does it gave itself, by the names of the actions that gave it. */
  ends?: string[];
  /** What it puts an end to of what the one who does it laid on others, by the name of the action that laid it. */
  letsGo?: string;
  /** Whether it lets go of one of those alone: that whoever does it picks, or the one it has had the longest. */
  letsGoOne?: true | 'oldest';
  /**
   * What it sends away of what its doer called up, by the id of what called that: every one of them, or `one` that is
   * pointed at; what hovers out of its hands comes back to them (see `Spell.releases`).
   */
  sendsAway?: { call: string; one?: boolean };
  /** Whether it pulls out of the ground what somebody planted there (see `uproot`). */
  uproots?: true;
  /** What breaking the staff it goes by deals all about (see `breakStaff`). */
  bursts?: StaffBroken;
  /** How it troubles somebody who sleeps through a long rest, for what is done out of a fight alone. */
  haunts?: Haunting;
  /**
   * What it has go on till the end of the next turn of the one who does it, by the name of the action that laid it on
   * others; the rage that one is in where nothing is said.
   */
  of?: string;
  ac?: number;
  /** Which of what anybody may do as an action it is. */
  quickly?: DoneQuickly;
  steps?: ActionStep[];
  /** Where whoever does it goes at once. */
  goes?: Going;
  /** What a weapon that lies about has to be made of for it to ruin that at a touch. */
  made?: MadeOf;
  /** What teleporting so deals everybody within so many feet of the space it leaves, those of its side among them. */
  wake?: { size: number; damage: DamageRoll[] };
  /** What turning a blow aside takes in hand: a weapon of any kind, or one struck with from near. */
  armed?: 'any' | 'melee';
  /** Whether it turns aside a blow from any distance, seen or not. */
  anyBlow?: boolean;
  /** Where whoever turns a blow aside, or tries to, goes at once. */
  whisks?: Whisking;
  /** Whether it cannot be done in bright light. */
  unlit?: true;
  /**
   * Whether what it gives is given whoever does it, to perceive by through the senses of the one it is turned on, or to
   * cast spells from the space of that one by as well (see `sharedWith`).
   */
  through?: 'senses' | 'spells';
  /** Whether it takes stone underfoot, worked or natural. */
  onStone?: true;
  /** Whether it takes something solid right beside whoever does it, as tall as that one is, such as a wall. */
  besideWall?: true;
  /** Whether whoever does it lies in wait by it at once, whoever is looking on. */
  thenHides?: true;
  /** The share of all the slots of whoever does it that it gives back at the most, of those spent, rounded up. */
  slotsBack?: number;
  /** What it gives up of what whoever does it has for something else, any one of them. */
  trades?: readonly SlotTrade[];
}

/**
 * What somebody gives up of what it has for something else: a slot of any level, or so many uses of what is counted by
 * a name, or nothing but doing it, for uses of something else, one of them where nothing is said and as many as the
 * level of the slot where that is, or for a slot of a level, which it has besides its own till its next long rest; or
 * for a slot it has spent, of no higher level than `back`, or by `lowered` one of a higher level as well, which comes
 * back at that level; or for knowing of which kinds, of some, there is anybody about, though neither where nor how
 * many. With `ifNone` it may only while it has no use left of what it gains, and with `oncePerTurn` once on each of its
 * turns.
 */
export interface SlotTrade {
  pay: 'slot' | 'nothing' | { pool: string; uses: number };
  gain:
    | { pool: string; uses?: number | 'slotLevel' }
    | { slot: number }
    | { back: number; lowered?: boolean }
    | { senses: readonly CreatureType[] };
  ifNone?: true;
  oncePerTurn?: true;
}

export type CreatureAction = AttackAction | SaveAction | MultiAction | SpellsAction | SmallAction;

export type TraitName =
  | 'aggressive'
  | 'agile'
  | 'agonizing'
  | 'wakeful'
  | 'amphibious'
  | 'aura'
  | 'auraOfProtection'
  | 'brave'
  | 'breaksFree'
  | 'breaksHordes'
  | 'bidsFamiliar'
  | 'bidsQuickly'
  | 'chainVoice'
  | 'charge'
  | 'critProof'
  | 'dangerSense'
  | 'dartProof'
  | 'deathBurst'
  | 'discipleOfLife'
  | 'displaced'
  | 'divineStrike'
  | 'dwarvenResilience'
  | 'elementalAffinity'
  | 'escapesHorde'
  | 'landsStride'
  | 'beastSpells'
  | 'strikesUnseen'
  | 'echolocation'
  | 'elusive'
  | 'empoweredEvocation'
  | 'evasion'
  | 'everyBlow'
  | 'feedsOnKill'
  | 'fendsOff'
  | 'feyAncestry'
  | 'tinkers'
  | 'abducts'
  | 'flyby'
  | 'gnomeCunning'
  | 'halflingNimbleness'
  | 'holdsWell'
  | 'sneaksSlowly'
  | 'spreadsMark'
  | 'knowsMarked'
  | 'actsTwice'
  | 'fastHands'
  | 'thievesTools'
  | 'usesDevices'
  | 'immutable'
  | 'incorporeal'
  | 'iceWalk'
  | 'indomitable'
  | 'inspired'
  | 'legendaryResistance'
  | 'luck'
  | 'lightSensitivity'
  | 'magicProof'
  | 'magicResistance'
  | 'magicWeapons'
  | 'missileWard'
  | 'naturallyStealthy'
  | 'noDisease'
  | 'oncePerTurnBlow'
  | 'packTactics'
  | 'pins'
  | 'pactMagic'
  | 'protects'
  | 'potentCantrip'
  | 'potentSpellcasting'
  | 'quickToAct'
  | 'reactive'
  | 'reactiveHeads'
  | 'reckless'
  | 'reflective'
  | 'regeneration'
  | 'relentless'
  | 'retaliates'
  | 'swapsInitiative'
  | 'savageAttacker'
  | 'savesAnyway'
  | 'raisesField'
  | 'sculptSpells'
  | 'sharpCrit'
  | 'shunned'
  | 'siege'
  | 'slaysGiants'
  | 'turnsTide'
  | 'slowsFall'
  | 'slotsRecovered'
  | 'sneakAttack'
  | 'spellProof'
  | 'spellWard'
  | 'spiderClimb'
  | 'sunlightHypersensitivity'
  | 'sunlightSensitivity'
  | 'sunlightWeakness'
  | 'undoneByDispel'
  | 'unresisted'
  | 'supremeHealing'
  | 'songOfRest'
  | 'survivor'
  | 'uncannyDodge'
  | 'undeadFortitude'
  | 'wardsItself'
  | 'woundCloser'
  | 'wrestles';

/** A sense a creature notices things by. */
export type Sensed = 'hearing' | 'sight' | 'smell';

/**
 * A sort of spell a creature's hide turns aside: magic missiles, one with a ranged attack roll, or one along a line.
 */
export type ReflectedSpell = 'darts' | 'ranged' | 'line';

/**
 * What a blow struck recklessly may do besides, its advantage given up for it: knock the one struck back, slow it,
 * shake it, or leave it open to the next.
 */
export type BrutalEffect = 'forceful' | 'hamstring' | 'staggering' | 'sundering';

/** The dice such a blow deals more, and how many of what it may do besides it does, each another. */
export interface BrutalBlow {
  dice: string;
  most: number;
  effects: readonly BrutalEffect[];
}

export interface CreatureTrait extends Partial<SaveAsked> {
  name: string;
  text: string;
  /** What the rules here do for it, where they do anything. */
  does?: TraitName;
  /** The level it casts as, where the trait tells of spells (see `SpellsAction.casterLevel`). */
  casterLevel?: number;
  perDay?: number;
  heals?: number;
  stoppedBy?: DamageKind[];
  /** Where being keeps it from working, as sunlight and water that runs keep a vampire from regenerating. */
  stoppedIn?: ('sunlight' | 'runningWater')[];
  /** What water harms it by: for each five feet it goes in any, or as a turn of its ends in water that runs. */
  soaked?: { when: 'moves' | 'endsInRunning'; damage: DamageRoll[] };
  /** Whether it is so only as long as the one who has it is under water (see `isUnderwater`). */
  whileUnder?: true;
  /** The shapes of its own it has it in alone, by their ids (see `OwnShapes`). */
  forms?: readonly string[];
  /**
   * What it is worth to whoever forces something open or breaks it by strength (see `burst`): so much `plus`, and the
   * better a roll where it gives a hold on that, as a crowbar does, or, of what two swing, where a friend helps.
   */
  forces?: { readonly plus?: number; readonly better?: true | 'helped' };
  /** Whether it sets alight what is flammable in its area and nobody wears or carries. */
  ignites?: true;
  moved?: number;
  with?: string;
  hit?: HitEffect;
  then?: SaveAsked;
  /**
   * Whether what is about one is harmed as its turn starts, and not as it ends; or asked the save of that as its turn
   * ends (`'ownEnd'`), and not as each of theirs starts.
   */
  at?: 'start' | 'ownEnd';
  /** Whom what is about one harms alone: whoever grapples it, or whoever it grapples as well. */
  grips?: 'holders' | 'either';
  /** Whether what is about one is about it only as long as it is not incapacitated. */
  whileAble?: boolean;
  /** Whether what is about one is about it only as long as it can see any creature. */
  whileSeeing?: boolean;
  /**
   * What it costs to look away from whoever has it and be asked no save, as anybody may who is not surprised: seeing
   * no more of that one till one's next turn, or striking the worse at it as long.
   */
  averts?: LooksAway;
  /** What whoever hits it from near is dealt, from within five feet of it unless it says `touchedAtReach`. */
  touched?: HitEffect;
  /** Whether whoever hits it from near is dealt that however far off it stands. */
  touchedAtReach?: boolean;
  /**
   * Whether whoever touches it otherwise takes that too, by taking hold of it or by a spell (`'also'`); or whoever
   * touches it alone, and not one that hits it with a weapon, which sticks to it (`'only'`).
   */
  atTouch?: 'also' | 'only';
  /**
   * What the weapon of whoever hits it has to be made of to corrode, where no magic is in it: anything at all, where
   * nothing is `made` of it told. Where it says so, only one that dealt it damage does.
   */
  corrodes?: { made?: MadeOf; dealing?: true };
  /** How far around one, in feet, the ground is difficult terrain. */
  roughens?: number;
  /**
   * How near somebody has to be for an attack from afar at them to go at the one who has it instead: with its reaction,
   * as it likes, or, being `forced`, whether it will or not; those with a weapon alone, where it is of those (`weapon`).
   */
  catches?: { readonly feet: number; readonly forced?: true; readonly weapon?: 'afar' | 'shot' };
  /**
   * What it does with its reaction about a spell another casts: cancels it (see `absorbedBy`), one `aimed` at it alone
   * and of a level no higher than `most` where either is said. A staff has as many charges more for that, and `bursts`
   * where they are more than it holds; anything else has so many levels less it can take in.
   */
  absorbsSpells?: { readonly aimed?: true; readonly most?: number; readonly bursts?: StaffBroken };
  /**
   * What it rolls with advantage where it settles to before it rolls (see `easedForRoll`): with its reaction a save it
   * makes against what brings any of these conditions, or any check it makes to escape a grapple.
   */
  eases?: { readonly saves?: readonly ConditionName[]; readonly grapples?: true };
  /**
   * The schools of the spells aimed at it alone that it turns back with its reaction once it has saved against one, as
   * though it had cast it itself (see `keptOff`).
   */
  castsBack?: readonly string[];
  /** How many levels of spells it keeps in all that are cast into it, and of what level each may be at the most (see `keeperFor`). */
  keepsSpells?: { readonly levels: number; readonly most: number };
  /** Up to what level it makes slots, for whoever holds it, out of the spells it took in (see `slotsLent`). */
  lendsSlots?: number;
  /** How many feet it flies in the dark with both hands free (see `settleHeldUp`). */
  gloomWings?: number;
  /** The hit points it gives back each so many minutes to one who has any left, as dice. */
  closes?: { readonly dice: string; readonly minutes: number };
  /** The days it takes for a part of the body that was cut off to grow back, as dice. */
  limbs?: string;
  /** Whether it is about whoever has it only as long as somebody rides that one. */
  whileRidden?: true;
  /** How many feet less it may be moved along the ground against its will, with its reaction (see `bracedBy`). */
  braces?: number;
  /**
   * How it burrows through rock, which others do not: through natural rock as through earth, leaving no trace
   * (`'glides'`), or at half the speed it has at it (`'tunnels'`).
   */
  digs?: 'glides' | 'tunnels';
  /** What webs are to it. */
  webs?: WebWay[];
  /** Whether it has it of its people, and not by its past, its calling or a feat. */
  of?: 'people';
  /** The senses it gives, which are among those of whoever has it already. */
  senses?: Creature['senses'];
  /** What it leaps besides, or by. */
  leaps?: LeapsMore;
  /** What it moves along in its own turn as over the ground, though it cannot stop there: water, and walls going up. */
  crosses?: readonly ('liquid' | 'wall')[];
  /**
   * Half its proficiency bonus, rounded down or up, on the ability checks it is not proficient in: those of some
   * abilities alone, or those alone that are made with a skill (`onlySkills`), where it is said.
   */
  halfSkill?: { round: 'down' | 'up'; abilities?: readonly Ability[]; onlySkills?: true };
  /** The skills it may make its checks with by another ability than theirs, only as it rages where that is said. */
  bySkill?: { skills: readonly string[]; ability: Ability; raging?: true };
  /** What it knows so much of that its ability checks about that are other than its others (see `versedChecksOf`). */
  versed?: readonly Versed[];
  /** What it does to a creature whose space it comes into, the first time it does in a turn, whoever's that is. */
  entering?: HitEffect;
  /**
   * What it takes to notice it, in plain sight as it may be, for as long as it has neither moved nor done anything: a
   * check of wisdom (perception) against so much, or nothing, where it cannot be told from a thing.
   */
  unnoticed?: number | 'always';
  /** Whether it takes whoever comes into its space unaware of it by surprise. */
  startles?: true;
  /** The beasts, by their ids, that do as it would have them within so many feet of it (see `commandKin`). */
  commandsKin?: { ids: readonly string[]; feet: number };
  /** What it may give whoever rides it, for as long as they are on it (see `giftsToRider`). */
  toRider?: BoonGiven;
  /**
   * What it does, by the name of it, to whoever comes into its own space, which others may: that one is asked the save
   * of it at a disadvantage (see `Going.tramples`).
   */
  takesIn?: string;
  kind?: 'spells';
  /** What it casts them without, where the trait tells of spells (see `SpellsAction.without`). */
  without?: SpellPart[];
  /** The company it takes for it to cast them (see `ActionBase.amid`). */
  amid?: Company;
  ability?: Ability;
  bonus?: number;
  spells?: SpellKnown[];
  slots?: Record<string, number>;
  /** What those are counted under apart from the others of whoever casts by it (see `slotKeyOf`). */
  apart?: string;
  /** The dice of a sneak attack. */
  dice?: string;
  /** Whether what it adds to one blow a turn may be added in anybody's turn, and not in its own alone. */
  anyTurn?: boolean;
  /**
   * The blows alone what it adds is added to: those struck by an ability (`by`), those of attacks of some names
   * (`with`), and those of one that struck recklessly since its turn began (`reckless`).
   */
  onlyIf?: { by?: Ability; with?: readonly string[]; reckless?: true; armed?: true };
  /** Whether what it adds to spells that harm by half goes for those an attack misses as well (see `halvesOnMiss`). */
  missesToo?: true;
  /** Whether what it adds once a turn goes with the first of those to hit, and is nothing to be kept for another. */
  compels?: true;
  /**
   * What it may have a blow of its do that gives up the advantage of being struck recklessly (see `strikesBrutally`).
   */
  brutal?: BrutalBlow;
  /** The kinds of creature, and the peoples, it hunts before all others (see `isFavoredFoe`). */
  favors?: readonly string[];
  /** The kinds of country it knows well, by the older book (see `isAtHomeIn`). */
  roams?: readonly string[];
  /** What it may do with a sneak attack besides, by giving up dice of it (see `strikesCunningly`). */
  cunning?: Cunning;
  /** A way it bends the spells it casts, and what that takes (see `mayBend`). */
  bends?: SpellBending;
  /** How it bends them the better while something of its own lies on it (see `mayBend`). */
  bendsWell?: BendsWell;
  /** Whether it may have a spell deal the most its dice can come to (see `overchannels`). */
  overchannels?: 'slot' | 'spell';
  /** The least roll of the d20 an attack is a critical hit on. */
  crit?: number;
  /** How many more of the dice of its weapon a critical hit it scores from near with one rolls. */
  critDice?: number;
  /** The kind of harm a spell has to deal for it to bear on the spell. */
  deals?: DamageKind;
  /** The cantrips it bears on, by their ids. */
  cantrips?: readonly string[];
  /** How much more an attack it rolls a 20 for deals, of the kind of the attack, thrown but once on a critical hit. */
  onTwenty?: number;
  /** What it may do right after it takes the Attack action or the Magic action, by the name of that. */
  onAction?: string;
  /** How many hours of a long rest are the whole of one to it, by the newer rules. */
  restsIn?: number;
  /** Whether no magic makes it any older. */
  ageless?: true;
  /** Whether it needs neither food nor water, and whether going without them does not exhaust it. */
  sustained?: true;
  fasts?: true;
  /** What it gives the one who has it, as what is laid on somebody gives them, for as long as it counts. */
  boon?: BoonGiven;
  /** When that counts, where it is not at all times. */
  counts?: TraitCounts;
  /** What has to have something left in it for it to do anything, by what that is counted under. */
  whileLeft?: string;
  /** What it has to have in its hands for that to count: a weapon by its blows, another magic thing by its id. */
  holding?: string;
  /** The forms that weapon has to be in for it to count, where not any will do. */
  inForms?: readonly WeaponForm[];
  /** How many feet about it all flames with no magic in them go out as it draws that, where it would (see `douseAsDrawn`). */
  douses?: number;
  /** The score it has to have to be of any use, whatever took some of that off it since it learnt this. */
  leastScore?: { ability: Ability; score: number };
  /** Whom it gives as much besides. */
  lends?: Lent;
  /** The kind of damage that does it none, and gives it as many hit points back instead. */
  absorbs?: DamageKind;
  /** What it is given by taking damage of a kind. */
  whenHurtBy?: { kind: DamageKind; gives: BoonGiven };
  /** How near somebody else has to bring a foe down for it to feed on that as well, in feet (`feedsOnKill`). */
  feedsNear?: number;
  /** Whether it dies only as a turn of it begins at no hit points and it regenerates none, and lies there till then. */
  undying?: boolean;
  /**
   * The shape of its own it gets away in as it is brought down outside its resting place, by the id of that; how many
   * rounds it has to come there in, being destroyed otherwise; and how many it lies there before it regains a hit point
   * (see `escapeAsMist`).
   */
  escapes?: { into: string; within: number; mends: number };
  /**
   * What a stake through its heart does to it while it is incapacitated, for as long as it is in there or for good:
   * one of wood alone where `wooden`, and in its resting place alone where `atRest` (see `driveStake`).
   */
  staked?: { does: 'paralyzed' | 'destroyed'; wooden?: true; atRest?: true };
  /**
   * How near whoever wears the amulet it is bound to is for half of what they are dealt to go to it (see `bearsWith`).
   */
  bound?: { within: number };
  /**
   * The highest level of a spell that whoever wears its amulet may cast into it for it to hold, and from how near, as
   * near as the spell reaches where that is not said; and whether it casts that at their word alone (see `storeSpell`).
   */
  stores?: { level: number; within?: number; ordered?: true };
  /** The most damage at once it keeps a hit point against that would leave it none; any, where none is said. */
  upTo?: number;
  /** What it has left where it would have no hit points and does not die outright. */
  endures?: Enduring;
  /**
   * How many names its book has room for: one of those in it that would have no hit points left has one after all,
   * once between two long rests, unless it dies outright.
   */
  keepsNamed?: number;
  /** Whether it may do it again after a short rest, or a long one. */
  shortRest?: boolean;
  /** Whether it may do it again as a turn of its own starts, or as it rolls for who acts first. */
  renews?: 'turn' | 'initiative';
  /** What it gives it back as it rolls for who acts first; one with a `perDay` may do it so often, and need not. */
  onInitiative?: InitiativeRenewal;
  /** What a short rest does for it besides; one with a `perDay` does it so often. */
  atShortRest?: RestGain;
  /** What it is under once a long rest of its is over, till the next: a spell, by its id. */
  afterLongRest?: { spell: string; dc: number; gives: BoonGiven };
  /** What a bonus action of its lets it do right after it, by the names of that; but none of those told (`but`). */
  afterBonus?: { opens: readonly string[]; but: readonly string[] };
  /** The conditions one of which it is rid of as each turn of its ends. */
  rids?: readonly ConditionName[];
  /** What casting a spell of its does besides (see `afterCast`). */
  onCast?: CastGain;
  /** What a critical hit it scores lets it do right after it, by the name of that (see `ActionBase.opened`). */
  onCrit?: string;
  /** What an attack roll it makes at a creature and misses with lays on that creature. */
  onMiss?: BoonGiven;
  /**
   * How it drives whoever has it to a frenzy: harmed by another, or by a foe alone, it saves against so much with
   * wisdom, and failing that goes for whoever is nearest with the weapon told (see `berserk.ts`).
   */
  crazes?: { readonly dc: number; readonly blow: string; readonly by: 'foes' | 'any' };
  /** What it may do about d20 tests once they have come up. */
  mends?: readonly Mending[];
  /** What some of its d20 tests come to at the least. */
  least?: LeastTotal;
  /** What it may do with its reaction about the damage of an attack that hit it. */
  lessens?: Lessening;
  /** What its uses are counted off, where it shares them with something else, and how many of them it takes. */
  pool?: string;
  cost?: number;
  /** The highest level of the spells that do nothing to it (see `isUnmoved`). */
  spellsUpTo?: number;
  /** The spells its hide turns aside, and sends back at their caster on a 6 of a d6. */
  reflects?: ReflectedSpell[];
  /** The heads it has, for one that dies with the last of them; its `stoppedBy` keeps them from growing back. */
  heads?: ManyHeads;
  /** What is cut off it. */
  sheds?: LimbShed;
  /**
   * When it goes berserk, on a 6 of a d6 as its turn starts: with no more hit points than so many, till it has all of
   * them back, or while it is bloodied (see `goBerserk`).
   */
  berserk?: 'bloodied' | { under: number };
}

/**
 * What some d20 tests of somebody come to at the least: those it is proficient in, as though the die had come up a
 * `die`; or those of an ability, its score of that (`score`).
 */
export type LeastTotal = { tests: readonly TestKind[] } & (
  { die: number; score?: never } | { score: Ability; die?: never }
);

/**
 * How somebody holds on that would have no hit points left: how many it has then (`leaves`); the save it takes, where
 * one does, harder by `more` for each time it was asked since the last rest that gives that back; and whether it does
 * so only while it rages.
 */
export interface Enduring {
  leaves: number;
  save?: { ability: Ability; dc: number; more: number };
  raging?: true;
}

/** What an ability check may be about that some are versed in. */
export type VersedAbout = 'stonework' | 'devices' | 'dragons' | 'favoredEnemy' | 'favoredTerrain';

/**
 * What somebody is versed in: what the checks are about, which are those with some skills, or by some abilities; and
 * whether it adds twice its proficiency bonus to them, by an ability only with the skills it is trained in, or rolls
 * them at an advantage.
 */
export interface Versed {
  about: VersedAbout;
  skills?: readonly string[];
  abilities?: readonly Ability[];
  doubled?: true;
  better?: true;
}

/**
 * What a short rest does for somebody besides: gives it back uses of what is counted by a name (`pool`), no more than
 * `upTo` of them; or takes a level of exhaustion off it.
 */
export interface RestGain {
  pool?: string;
  upTo?: number;
  eases?: 'exhaustion';
}

/**
 * What a feature does as its caster has cast a spell: gives it hit points back by a spell that healed somebody else,
 * as many as 2 and the level of the slot, or by the older rules of the spell; gives somebody within so many feet
 * temporary ones by a cantrip of a calling that dealt damage; gives it something by one spell; spares it the slot,
 * where that is no higher than so and a die comes up as its level; or lets it have something for a use of what is
 * counted by a name (`pool`) as it casts one that deals damage of a kind.
 */
export type CastGain =
  | { by: 'healing'; counts: 'slot' | 'spell' }
  | { by: 'cantrip'; of: string; tempHp: number; within: number }
  | { by: 'spell'; spell: string; gives: BoonGiven }
  | { by: 'slot'; upTo: number; die: number }
  | { by: 'deals'; kind: DamageKind; pool: string; gives: BoonGiven };

/**
 * What somebody has back as it rolls for who acts first: uses of what is counted by a name, all of them or until it has
 * `upTo` so many, and only with none left where that is said (`ifNone`), with the hit points of some dice besides
 * (`heals`), but not where what goes by another name gave it something back by the same roll (`unless`).
 */
export interface InitiativeRenewal {
  pool: string;
  upTo?: number;
  ifNone?: true;
  heals?: string;
  unless?: string;
}

/**
 * What webs are to a creature: whether it `walks` in them as on open ground, nothing of them binding it; `slips` out of
 * them, bound by none, though they are hard going for it; or `senses` where whoever is in contact with one is, while it
 * is in contact with the same one.
 */
export type WebWay = 'walks' | 'slips' | 'senses';

/**
 * What makes the jumps of a creature other than those of most: how `far` a long one goes with a run up to it or without,
 * or only with one (`running`), and how `high` a high one does with either; the ability it measures them `by`, in place
 * of strength; and the ability whose modifier a long one with a run up goes further by (`plus`).
 */
export interface LeapsMore {
  far?: number;
  high?: number;
  running?: boolean;
  by?: Ability;
  plus?: Ability;
}

/**
 * The heads of a creature of several: how many it has to begin with; how much damage in a single turn one dies of; how
 * many grow for each that has died since its last turn, as its turn ends; and how many hit points it regains by that,
 * for `each` head grown or in all.
 */
export interface ManyHeads {
  many: number;
  falls: number;
  grows: number;
  heals: number;
  each?: boolean;
}

/**
 * What of a creature is cut off by so much damage of a kind in a single turn, where it is bloodied as that turn ends:
 * each becomes a `creature` of its own, by its id, and leaves it a level more exhausted, `most` of them at once, till
 * it regains hit points.
 */
export interface LimbShed {
  kind: DamageKind;
  least: number;
  creature: string;
  most: number;
}

/**
 * Whom what somebody has is given as well: those of its side so many feet about it, or those of a creature alone, by
 * its id (`to`), or those alone that hear it (`hears`); or, where its caster has it take in whom it likes (`chosen`),
 * those alone it picked, of whichever side, by the names they go by in the fight (`only`).
 */
export interface Lent {
  feet: number;
  to?: string;
  hears?: true;
  chosen?: true;
  only?: readonly string[];
}

/**
 * When what a trait gives counts: while the one who has it has no more than half its hit points, while it is not
 * incapacitated, while it is conscious, while it has more than one head left, while no bright light shines on it
 * (`'dim'`), or while it sees somebody of its side so near by.
 */
export type TraitCounts = 'bloodied' | 'able' | 'conscious' | 'heads' | 'dim' | { sees: number };

/**
 * What its book leaves the game master to settle of each creature of a kind, besides which of its kinds it is (see
 * `inVariant`).
 */
export interface LeftOpen {
  /** The other size it may be of. */
  size?: CreatureSize;
  /**
   * How many languages it has that its book does not name, or that there may be any number of them, as of one that knows
   * those it knew in life; and whether Common, told among those it has, is only the usual one of them.
   */
  tongues?: { count: number | 'any'; usual?: true };
  /** Whether it is proficient in one skill, any, and makes its checks with that at an advantage. */
  skill?: true;
  /** The chance out of a hundred that it knows to cast Wish, for others alone. */
  wishes?: number;
}

/** One of the kinds of a creature its book leaves the game master to pick from, told as what it has otherwise. */
export interface CreatureVariant {
  id: string;
  /** The kind of damage its draconic origin is of: what it deals where any of several may be, and takes half of. */
  origin?: DamageKind;
  /** The speeds it has instead. */
  speed?: CreatureSpeed;
  /** The traits it has besides. */
  traits?: CreatureTrait[];
  /** What it does in place of what goes by the same name. */
  actions?: CreatureAction[];
}

export interface CreatureSpeed {
  walk: number;
  burrow?: number;
  climb?: number;
  fly?: number;
  swim?: number;
  hover?: boolean;
}

/** The armours of the books. */
export type ArmourName =
  | 'padded'
  | 'leather'
  | 'studded-leather'
  | 'hide'
  | 'chain-shirt'
  | 'scale-mail'
  | 'breastplate'
  | 'half-plate'
  | 'ring-mail'
  | 'chain-mail'
  | 'splint'
  | 'plate';

/** How heavy some armour is, which tells who wears it well, and how long it takes to put on and off. */
export type ArmourWeight = 'light' | 'medium' | 'heavy';

/** What the armour class of somebody without armour goes by, besides its dexterity. */
export interface Unarmoured {
  readonly base: number;
  readonly by: readonly Ability[];
  /** Whether it goes by that only while it holds no shield either. */
  readonly noShield?: true;
  /** What else it has to go by, by another of its callings: it goes by the best of all that hold as things stand. */
  readonly or?: readonly Unarmoured[];
}

/** What somebody has been trained to wear and to hold against blows. */
export interface ArmourTraining {
  /** The heaviest armour; none at all where that is not told. */
  readonly armour?: ArmourWeight;
  readonly shield?: true;
  /** Whether they will wear nothing made of metal, though they could. */
  readonly noMetal?: true;
}

/** The dice of a spell that gives back every hit point whoever it heals has lost, whatever they come to. */
export const ALL_HIT_POINTS = '9999';

/** A creature as the rules write it: a monster of the books, or an adventurer made to the same shape. */
export interface Creature {
  id: string;
  name: string;
  /** What people an adventurer is of, and what it was before. */
  origin?: { readonly people: string; readonly past: string };
  /** The level it has in each of its callings, for an adventurer who follows more than one (see `levelIn`). */
  callings?: Readonly<Partial<Record<string, number>>>;
  /** What it makes its blows out of, for an adventurer who keeps track of the weapons it carries (see `Arming`). */
  arms?: Arming;
  size: CreatureSize;
  type: CreatureType;
  /** The kinds it counts as besides, as a beast does that a spell has a spirit take the shape of (see `countsAsOneOf`). */
  countsAs?: CreatureType[];
  /** The kind magic takes it for as things stand, in place of its own (see `withSeeming`). */
  seems?: CreatureType;
  swarm?: boolean;
  tags?: string[];
  alignment: string;
  ac: number;
  /** Its armour class while it is prone, where that is another. */
  acProne?: number;
  initiative: number;
  hp: number;
  hitDice: string;
  /** The kinds of it its book leaves the game master to pick one of, the first where nobody does (see `inVariant`). */
  variants?: CreatureVariant[];
  /** What else its book leaves the game master to settle, where nobody has. */
  open?: LeftOpen;
  /** Which of those it is, by its id, and what else is settled of it, as `inVariant` reads it. */
  variant?: string;
  /** How many hit dice it has, where those are not as many as its level, as of one in the body of another. */
  hitDiceMany?: number;
  speed: CreatureSpeed;
  /**
   * The kind of creature its body is that of, where it is of another kind itself, as one that keeps its own in the shape
   * of a beast: what it can do with its limbs goes by that (see `isHanded`).
   */
  builtAs?: CreatureType;
  /** The scores, in the order of {@link ABILITIES}. */
  scores: number[];
  saves: number[];
  /**
   * What it adds to every save alike, counted in `saves` already: what it adds to a death save, which is of no ability.
   */
  everySave?: number;
  /** What it adds to every ability check alike, counted in `skills` already: to one those say nothing of. */
  everyCheck?: number;
  skills?: Record<string, number>;
  /** What it adds to a check with each tool it is proficient with, besides the modifier of an ability. */
  tools?: Record<string, number>;
  vulnerable?: DamageKind[];
  /**
   * Kinds it takes half of; `nonmagical` stands for the bludgeoning, piercing and slashing of attacks made without
   * magic (see `hide`), and not for what comes of a fall, of a trap that strikes at nobody, or of any other harm.
   */
  resists?: (DamageKind | 'nonmagical')[];
  /**
   * What is told besides of attacks without magic it is proof against, or takes half of (`'nonmagical'`): the metal its
   * hide is no use against, and the kinds of their damage where it is of some alone.
   */
  hide?: { but?: Metal; of?: readonly DamageKind[] };
  /**
   * A kind of damage it takes twice of from the weapons of some alone: magical ones wielded by the good, or any wielded
   * by one that is blessed.
   */
  weakTo?: { type: DamageKind; wielded: 'magicByGood' | 'byBlessed' };
  /** Kinds it takes half of as it does those it resists, but for what a magical weapon deals it. */
  withstands?: readonly DamageKind[];
  immune?: (DamageKind | 'nonmagical')[];
  conditionImmune?: ConditionName[];
  /** The kind of creature that is its master, by the id of that, which alone may charm it for all it is immune to it. */
  masteredBy?: string;
  senses?: {
    blindsight?: number;
    darkvision?: number;
    tremorsense?: number;
    truesight?: number;
    /**
     * How far it sees in darkness, magical darkness too, as a devil's darkvision that magical darkness does not
     * impede, or one who has the sight of devils.
     */
    darkSight?: number;
    /**
     * How far it sees the true form of one that changes its shape, and of one hidden by magic of illusion or of
     * transmutation, as a witch does (see `seesTrueForm`).
     */
    trueForms?: number;
    /** Whether it is blind beyond as far as its blindsight goes, by the older rules. */
    blindBeyond?: true;
    /** How far its blindsight goes while it is deafened, where it is partly by its ears that it has it. */
    deafBlindsight?: number;
  };
  passivePerception: number;
  /** The armour it wears, for one that wears any. */
  wears?: ArmourName;
  /** How it goes without armour, where that has another armour class than the 10 and the dexterity of anybody. */
  guard?: Unarmoured;
  /** What an adventurer has been trained to wear, by its calling; one it is not told of knows how to wear all it does. */
  trainedIn?: ArmourTraining;
  /** The languages it understands, `all` standing for every one there is; nothing for one that understands none. */
  tongues?: string[];
  /** Whether it speaks none of those it understands. */
  mute?: true;
  /**
   * What an adventurer has of its people and its past alone, which its calling adds to: how far it walks in a turn, and
   * the languages it speaks.
   */
  bornWith?: { readonly walk: number; readonly tongues: readonly string[] };
  cr: number;
  xp: number;
  traits?: CreatureTrait[];
  actions?: CreatureAction[];
  bonus?: CreatureAction[];
  reactions?: CreatureAction[];
  legendary?: CreatureAction[];
  legendaryUses?: number;
  /**
   * What it has more of in its lair, by the newer rules: how often a day a save of it comes off anyway, how many
   * legendary actions it takes between two turns of its own, and what beating it there is worth (see `isInLair`).
   */
  lair?: { resists?: number; uses?: number; xp?: number };
  /** How it comes back to life where it dies (see `noteReturn`). */
  returns?: Returning;
  /** What becomes of it as it stays about (see `sproutOver`). */
  sprouts?: Sprouting;
  /** The shapes of its own it changes into and out of; its numbers are those of its true one. */
  shifts?: OwnShapes;
  /** What it has that may be struck and broken apart from it. */
  things?: ThingHad[];
  /** What it is without the magic of what it wears and wields, for one that has any of that on it (see `withGear`). */
  bare?: Creature;
  /** The same with the magic weapons it goes about with as plain ones, told wherever `bare` is. */
  unenchanted?: Creature;
  /** The places it wears something magic in (see `GearPlace`), for one that has any of that on it. */
  magicOn?: readonly string[];
  /** The magic things that are on it, by what they go by, for one that has any. */
  gear?: readonly string[];
  /** How much of its armour class comes of the magic it wears but its armour, which goes with any other base of it. */
  acMore?: number;
  /** What it is with that, while it goes without where all magic is stilled (see `wearsPlainly`). */
  enchanted?: Creature;
}

/** The id of the true shape of a creature, among those it has (see `OwnShapes`). */
export const TRUE_SHAPE = 'true';

/** A shape of its own a creature changes into: what of it is otherwise there than in its true one. */
export interface OwnShape {
  id: string;
  /** The creature it is drawn as in it, by its id, where it does not look like itself. */
  looks?: string;
  size?: CreatureSize;
  ac?: number;
  speed?: CreatureSpeed;
  /** The senses it has in it besides. */
  senses?: Creature['senses'];
  /** What being in it gives it. */
  boon?: BoonGiven;
  /** Whether it takes no actions in it and handles nothing: all it may do is change again. */
  idle?: true;
}

/**
 * The shapes of its own a creature changes into and out of, as a lycanthrope or a vampire does: by an action of its
 * (kind `changes`) to any of them, its true one among them, which it is back in as it dies.
 */
export interface OwnShapes {
  into: OwnShape[];
  /** The creature its true shape is drawn as, by its id, where that is not what it is itself drawn as. */
  looks?: string;
  /** The one it is met in, by its id, where that is not its true one, and the one it fights in. */
  starts?: string;
  fights?: string;
  /** Where it cannot change, as a vampire in sunlight or in water that runs. */
  stoppedIn?: ('sunlight' | 'runningWater')[];
  /** Whether it is magic that has it look otherwise, so that it is in its true shape where all magic is stilled. */
  magic?: true;
}

export type SpellKind =
  | 'attack'
  | 'save'
  | 'darts'
  | 'heal'
  | 'gives'
  | 'mark'
  | 'step'
  | 'cure'
  | 'raise'
  | 'steady'
  | 'sleep'
  | 'word'
  | 'counter'
  | 'dispel'
  | 'summon'
  | 'shape'
  | 'wall'
  | 'passage'
  | 'unmake'
  | 'shell'
  | 'light'
  | 'zone'
  | 'guard'
  | 'crush'
  | 'haul'
  | 'works'
  | 'text';

/**
 * What something that cures ends besides conditions: the curses on somebody, or its diseases; what takes the place of
 * its ability scores, or was taken off them; what was taken of its most hit points; a level of its exhaustion; or the
 * years it has aged in the last day.
 */
export type Lifted = Ailment | 'scores' | 'maxHp' | 'exhaustion' | 'age';

/** What a store of healing may end on somebody (see `PooledHealing`). */
export type Curable = ConditionName | 'disease';

/**
 * How a wall a spell raises runs: straight, along any path, in panels, around a ring, as a dome closed over, or as a globe
 * closed over and under.
 */
export type WallForm = 'straight' | 'path' | 'panels' | 'ring' | 'dome' | 'globe';

/**
 * A wall a spell raises on the board, along a line of cells. It runs so many `feet` at most, straight or along a
 * path; or it is so many `panels` each running so many feet (`panel`), turning only where one meets another; or it
 * is a ring, a dome or a globe of a radius up to so many feet, or of just that radius where it is `exact`. It stands so
 * `high`.
 *
 * One that `blocks` lets nothing through it, a spell or a blow no more than a creature, and one that is `opaque`
 * stops sight, and what goes along a line as well but where it `veils`, being no obstacle, of fire or of light; one
 * that gives `cover` gives three-quarters cover to those behind it. One that `pushes` those whose
 * space it cuts moves each to a side of it, and one that `cuts` asks those its save as well. Its burning `side`, where
 * it has one, harms those who end a turn up to so many feet off it. It is put where it is wholly within range
 * (`all`), where the cell it starts at is (`start`), or where its middle is (`middle`), and comes to nothing where it
 * would stand on anybody, where it must be `clear`. Its `sections` are what of it may be struck and broken, so many
 * feet of it at a time, each of so much armour class and so many hit points; it takes no harm of the kinds it is
 * `immune` to and twice as much of those it is `vulnerable` to. One that is `plain` is no magic once it stands, as
 * stone is not, and is harmed by what harms only such things; the sections of one that `breaksToZone` leave their
 * cells to the area the spell left as they break, as ice leaves frigid air. Whoever one that `shutsIn` shuts in on
 * every side may make a dexterity save as it rises, and get out by its reaction. One of `layers` is gone through
 * one layer at a time, and broken one at a time from the outside in; one that `blinds` blinds those who see it
 * near it. One of `stone` may have a way opened through it, as a wall of the ground may, and stays for good where its
 * caster concentrates on it for its whole time.
 */
export interface WallAsked {
  form: WallForm;
  feet?: number;
  panels?: number;
  panel?: number;
  radius?: number;
  exact?: boolean;
  high: number;
  blocks?: boolean;
  opaque?: boolean;
  cover?: boolean;
  pushes?: boolean;
  /** Whether those it cuts choose which side of it they are pushed to, rather than its caster. */
  theirs?: boolean;
  cuts?: boolean;
  side?: number;
  within: 'all' | 'start' | 'middle';
  clear?: boolean;
  sections?: { feet: number; ac: number; hp: number };
  immune?: DamageKind[];
  vulnerable?: DamageKind[];
  plain?: boolean;
  breaksToZone?: boolean;
  shutsIn?: boolean;
  veils?: boolean;
  layers?: WallLayer[];
  /**
   * Whether it may be laid flat, where it is not of a ring: for a floor over whatever drop it is laid across, or, for an
   * opening to another plane, for whoever comes on to it from above to go through.
   */
  lies?: boolean;
  /**
   * Whether it hangs free where there is nothing under it: over a drop, and, for a globe, about somebody up off the
   * ground.
   */
  floats?: boolean;
  blinds?: WallGlare;
  /** The feet of bright light it sheds all round, and of dim light past that. */
  lights?: { bright: number; dim: number };
  stone?: boolean;
  /**
   * Whether it is an opening to another plane, which whoever goes into it from its `side` is on at once (see
   * `goThroughGate`), and whoever goes into it from any other goes by.
   */
  gate?: boolean;
}

/** The colours of the layers of a wall of several, from the outside in. */
export type LayerColour = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'indigo' | 'violet';

/**
 * One of the layers of a wall of several, each going through or reaching through it making a dexterity save on:
 * what it does on a failed one, and half its damage on one made where it is `half`. What it lays may be made
 * again later by a `hold`. While it stands it `stops` ranged attacks of no magic, ranged attacks of magic, or
 * spells, from passing through the wall; it `breaks` as that says, once every layer outside it is broken.
 */
export interface WallLayer {
  colour: LayerColour;
  fail: HitEffect;
  half?: boolean;
  hold?: SaveHold;
  stops?: 'shots' | 'magicShots' | 'spells';
  breaks: LayerBreak;
}

/**
 * One of the rays of a spell, a die rolled for each it strikes picking which: what it does to one who fails the save
 * the spell asks, half its damage to one who makes it where it is `half`, and the save made again later of what it
 * lays, as a layer of a wall does to one going through.
 */
export type SpellRay = Pick<WallLayer, 'colour' | 'fail' | 'half' | 'hold'>;

/**
 * The save made again of what a failed save laid on somebody, a layer of a wall or a spell: at the end of each of
 * its turns till it has made it or failed it `tally` times, the two kept count of apart, or once, at the start of
 * the caster's next turn. Made so, what the failed save laid ends, and the whole spell with it where that `ends`;
 * failed so, what the failed save laid ends and what it `fails` with is laid, or, where it fails with nothing, what the
 * failed save laid goes on for the time it has left, and is saved against no more. One made `again` at the end, or the
 * start, of each of its turns lays what it `fails` with each time it is failed, what the failed save laid kept on, till it is made
 * once, which keeps no count.
 */
export type SaveHold = {
  save: Ability;
  at: 'end' | 'start' | 'sourceStart';
  ends?: boolean;
  fails?: HitEffect;
} & ({ tally?: number; again?: never } | { again: true; tally?: never });

/**
 * How a layer of a wall is broken: by so much of a kind of `damage` dealt it at once (`amount`), by a strong
 * `wind` come to it, by one of some `spells` cast at it, or by the bright light of one of some spells (`light`),
 * of the level of daylight at least, reaching it.
 */
export interface LayerBreak {
  damage?: DamageKind;
  amount?: number;
  wind?: boolean;
  spells?: string[];
  light?: string[];
}

/**
 * How a wall blinds those near it who see it, the ones its caster spares left out: whoever comes within so many
 * `feet` of it, or starts a turn there, makes a `save`, and on a failed one is blinded `until` that says.
 */
export interface WallGlare {
  feet: number;
  save: Ability;
  until: EffectEnd;
}

/**
 * One way a spell calls creatures up: so many of them, either of some kinds the books have at most so strong,
 * or of the creatures it names.
 */
export interface SummonWay {
  count: number;
  /** The most challenge each may be of, where they are of kinds. */
  cr?: number;
  /** The creatures of the books it may be, by their ids, where it names them. */
  ids?: string[];
  /** The dice that say how many come, where they are thrown for, `count` being what those come to on the average. */
  dice?: string;
  /** Whether it is a way to call them out of doors alone. */
  outdoors?: boolean;
}

/** What a spell calls up to fight beside its caster. */
export interface SummonAsked {
  /** The pieces of gold those it calls up ask for what they do; they are gone again at once where they are not paid. */
  paid?: number;
  /** The ways it may call them; the caster takes the one that does most. */
  ways: SummonWay[];
  /** The kinds of the books' creatures it calls, for the ways that do not name them. */
  kinds?: CreatureType[];
  /** The largest those may be. */
  maxSize?: CreatureSize;
  /** The ways a higher slot calls instead, by its level, where they are not the ways at their own level. */
  at?: Record<string, SummonWay[]>;
  /**
   * What each level of slot above the spell's own adds: as many again of each way, a level of challenge more,
   * or so many more of each.
   */
  more?: { times?: Record<string, number>; cr?: number; count?: number };
  /** The stat block of the spell's own it calls, which the level it is cast at and its caster's numbers make. */
  block?: string;
  /** Whether what it calls takes its turns right after the caster's, rather than rolling for its own. */
  after?: boolean;
  /** Whether what it calls turns on the caster's side once the caster stops concentrating, rather than going. */
  turnsOn?: boolean;
  /** Whether a die picks which of the creatures its ways name comes, each as likely as another. */
  byDie?: true;
  /** Whether what it calls does nothing of its own, and only stands by. */
  idle?: boolean;
  /**
   * Whether what it calls is a familiar: it never attacks, but does all else, lends whoever called it its senses and
   * its touch, and may be sent off for a while (see `familiarOf`).
   */
  familiar?: true;
  /** Whether what it calls never attacks, and only goes where it is taken, as a steed to be ridden. */
  tame?: true;
  /** Whether what it calls comes against its caster and those of that one's side (see `turnAgainst`). */
  hostile?: true;
  /** The chance in a hundred that what it calls heeds nobody, and takes whoever gets on it off with it (see `BoonGiven.unruly`). */
  unruly?: number;
  /** Whether what it calls is a copy of the one it is turned on, as that one is then (see `copyOf`). */
  copies?: true;
  /**
   * Whether its caster chooses which of the creatures its ways name comes, each a way of its own to cast it (see
   * `callWaysOf`). A way that says a challenge too takes in every creature of its kinds up to that.
   */
  chosen?: true;
  /** Whether a hand alone is offered each of those (see `pickedWaysOf`), the strongest coming for anybody else. */
  picked?: true;
  /** The kinds one of which its caster chooses for a beast it calls to be of, with `chosen`; the first by itself. */
  asOne?: CreatureType[];
  /**
   * Whether its caster has no more than one of those it calls at a time: one still there turns into the next where it
   * stands (`turns`), or goes as that comes (`goes`).
   */
  alone?: 'turns' | 'goes';
  /** What those it calls are otherwise than the books have them. */
  made?: CalledMade;
  /** What kind of creature those it calls are, whatever kind the books have them of. */
  type?: CreatureType;
  /** What those it calls count as besides the kind they are of (see `Creature.countsAs`). */
  countsAs?: CreatureType[];
  /** What the area is of that one it calls comes out of, which is one of that (see `besideElement`). */
  element?: Element;
  /** Whether it calls as many times each way's count as the caster's spellcasting modifier, and one at the least. */
  perPlus?: boolean;
  /** What of its kinds the stat block it calls is: a spider, a fiend, a size. */
  form?: string;
  /** The rounds what it calls stays, where that is not as long as the spell lasts. */
  lasts?: number;
  /**
   * What each of those it calls rises out of and where, those its caster chooses or the nearest, and no more than there
   * are: the large trees its caster sees about it, the bodies of humanoids dead for no more than a minute, the bones and
   * the bodies of small and medium ones however long they are dead, or the bodies of these alone (see `remainsAbout`).
   */
  outOf?: 'trees' | 'bodies' | 'remains' | 'corpses';
  /**
   * Whether it puts life into things rather than calling anybody up: those of the place its caster chooses, each counting
   * for as much as its size does, and what little things lie about for all the rest (see `animate`).
   */
  objects?: true;
  /** Which creature rises out of bones and which out of a body, where that is not all the same. */
  rises?: Readonly<Record<RemainsKind, string>>;
  /** Whether it calls nobody but at night, where the time of the day is known. */
  atNight?: true;
  /**
   * Whether it makes nobody rise but takes hold again of those its caster has made rise by it, as many of each of its
   * ways as those say, for as long as if that were only now (see `holdAgain`).
   */
  renews?: true;
  /** The most of those it has called that its caster may have under it at a time. */
  mostAtOnce?: number;
  /** Whether it calls nobody while the sun shines on its caster. */
  notInSun?: boolean;
  /** The dice that say how many rounds after it those it calls come, where they do not at once. */
  comesIn?: string;
  /** What has those it calls go besides the end of the spell (see `SummonTie`). */
  tied?: SummonTie;
  /** How many turns those it calls are still there once the spell is over, which they fade in, before they are gone. */
  fades?: number;
  /** Whether its caller has resistance to one of the kinds of damage it resists as well (see `shareResistance`). */
  sharesResistance?: true;
  /** How those it calls are commanded, where they do nothing but what they are told (see `commandsOf`). */
  commands?: SummonCommands;
  /** Whether those it calls stay once its time is over, under nobody any more, rather than going. */
  loosens?: true;
  /**
   * What its caster may take to send away one of those it calls, before its time is over: an action, or a bonus action;
   * and whether it is one that caster touches alone (`beside`).
   */
  dismissed?: { readonly takes: 'action' | 'bonus'; readonly beside?: true };
  /**
   * Whether it calls nobody up but draws the one its caster names through the gate it opens, whom nobody has any power
   * over (see `drawThrough`).
   */
  drawn?: true;
}

/**
 * What one of the folk killed by something rises as: a creature of the books, as whoever killed it begins its next turn or
 * after so many hours, the dice for which are thrown; whether it is under that one, and the most of them that one has
 * under it at a time; and whether nobody evil rises by it.
 */
export interface SlainRise {
  readonly as: string;
  readonly hours?: string;
  readonly led?: true;
  readonly most?: number;
  readonly notEvil?: true;
  /** Whether it rises only once its body has been buried, as night falls after that (see `bury`). */
  readonly buried?: true;
  /** Whether it takes having been killed by the blow itself, and not only brought down by it. */
  readonly outright?: true;
}

/**
 * How a creature that dies comes back to life by itself, with all its hit points: by what of it, after so many days, the
 * dice for which are thrown; and the spell that keeps it from that, cast on what is left of it, where one does.
 */
export interface Returning {
  readonly name: string;
  readonly days: string;
  readonly unless?: string;
}

/**
 * What becomes of a creature that is still about after so many hours: a die is thrown, on whose highest face it turns
 * into another creature, and on any other it withers away.
 */
export interface Sprouting {
  readonly name: string;
  readonly hours: number;
  readonly sides: number;
  readonly as: string;
}

/**
 * How those a spell calls are commanded, by a bonus action of their caster that tells the same to as many of them as it
 * likes: from no farther off than so many feet; and what one that is told nothing does: it dodges and moves only to
 * keep out of harm, or does no more than defend itself against those who are at it.
 */
export interface SummonCommands {
  within: number;
  unbidden: 'dodges' | 'defends';
}

/**
 * What one called up is otherwise than the books have it: an intelligence of no less than some, a walking speed in feet,
 * and the difficulty of its caller for its own saving throws, for a familiar with a measure of that one's might, which
 * goes about in one more way, the one its caller chose.
 */
export interface CalledMade {
  /** How many hit points it has, and whether it is a terror to ride against (see `CreatureTrait.whileRidden`). */
  hp?: number;
  dreadful?: true;
  /** What has had it before, that it saves against with advantage for that. */
  wiseTo?: string;
  wits?: number;
  /** What it cannot be brought under besides, and what it perceives with so many feet off. */
  unmoved?: readonly ConditionName[];
  senses?: Pick<NonNullable<Creature['senses']>, 'darkvision' | 'blindsight'>;
  /** How far off it sees the invisible, in feet, and the tongues it speaks. */
  seesInvisible?: number;
  tongues?: string[];
  speed?: number;
  dc?: number;
  moves?: 'fly' | 'swim';
}

/**
 * What has one that was called up go again: its caller's death (`alive`), or that one being kept from acting as well
 * (`up`), and being farther than so many feet from its caller.
 */
export interface SummonTie {
  alive?: boolean;
  up?: boolean;
  within?: number;
  /** Whether its caller finishing a long rest does so too. */
  rest?: boolean;
  /** Whether the sun rising does. */
  dawn?: boolean;
  /** Whether any harm done to it does so. */
  unhurt?: boolean;
}

/** What a spell turns a creature into. */
export interface ShapeAsked {
  /** The kinds of creature it may turn one into; nothing for any there is. */
  kinds?: CreatureType[];
  /** The kinds it may not turn one into, where it may into any other. */
  never?: CreatureType[];
  /**
   * The most challenge the shape may be of: that of the one it turns, or its level where it has none; the
   * caster's level; or a number.
   */
  most: 'own' | 'caster' | number;
  /** The largest the shape may be. */
  maxSize?: CreatureSize;
  /**
   * Whether it turns one into a thing instead, no larger than that one is and of whatever its caster chooses, which can
   * do nothing at all (see `turnedThingOf`).
   */
  things?: true;
  /** Whom it may be laid on: the caster only, one creature it chooses, or any of its own side. */
  on: 'self' | 'one' | 'allies';
  /** Whether one with no hit points left is not turned by it at all. */
  living?: true;
  /**
   * Whether one turned keeps its mind and what it has learnt: its Intelligence, Wisdom and Charisma, and its spells.
   */
  mind?: boolean;
  /**
   * Whether the shape has as many hit points over its own as the caster's level, rather than those of the shape; or
   * none but those of whoever takes it (`'own'`).
   */
  hp?: 'level' | 'own';
  /**
   * Whether the shape has no hit points of its own, but whoever takes it as many temporary ones as its level, or as the
   * hit points of the first shape it takes by it (`'form'`): they may go and the shape stay, but where it `endsBare`.
   */
  temp?: 'level' | 'form';
  /** Whether the shape is left once whoever has it has no temporary hit points left. */
  endsBare?: true;
  /** Whether whoever is turned chooses the shape, each it may be a way of its own to do it (see `waysOf`). */
  chosen?: true;
  /**
   * Whether its caster chooses the shape of each it turns: a hand is offered every shape there is as a way of its own to
   * cast it (see `pickedWaysOf`), and one who sees to itself takes what serves it best (see `formFor`).
   */
  picked?: true;
  /** Whether its caster may turn those in a shape by it into others with its action, for as long as it lasts. */
  again?: true;
  /** Whether whoever is turned may end it for itself with its bonus action. */
  quits?: true;
  /** Whether the shape has the legendary actions of the creature it is of, as nothing by the older rules has. */
  legendary?: true;
  /** Whether nobody casts spells in the shape, whatever creature it is of. */
  mute?: true;
  /**
   * Whether whoever is turned chooses what becomes of what it goes about with (see `gearInShape`), where everybody
   * else's goes into the shape: `true` where that changes in size and shape to be worn in any; and `merged` where it
   * stays as it is, and may go into the shape instead.
   */
  wears?: true | 'merged';
  /** Whether it is one its caster has seen alone (see `hasSeenBeast`). */
  seen?: true;
  /** The only creatures it may turn one into, by their ids, where that is said. */
  only?: readonly string[];
  /**
   * The words among its tags that keep a creature from being turned at all, as a shapechanger is by the older rules.
   */
  spares?: readonly string[];
  /** Whether the shape may have no speed to fly or to swim. */
  noFly?: true;
  noSwim?: true;
  keeps?: ShapeKept;
  /** Whether the shape is left as whoever has it is incapacitated (`up`), or unconscious (`awake`), or dies. */
  while?: 'up' | 'awake';
}

/**
 * What somebody keeps of its own in a shape besides its mind: what its calling and its feats give it, and what it is
 * practised at (`calling`); or that and what it has of its people and its past (`people`), as a druid does (see
 * `keptInShape`). Or what a creature keeps that changes so itself: its spells and what it is practised at (`spells`),
 * or what the older rules let a dragon, a couatl or a deva keep; or, turned by a spell, its hit points alone
 * (`hitDice`), those and its kind (`kind`), or all its features and what it is practised at (`features`, see
 * `keptByChange`).
 */
export type ShapeKept =
  'calling' | 'people' | 'spells' | 'dragon' | 'couatl' | 'deva' | 'hitDice' | 'kind' | 'features';

/** What the edge of a warded place lets nothing of through: sound, sight, what divines, or what goes by magic. */
export type SanctumWard = 'sound' | 'sight' | 'divining' | 'going';

export interface Spell {
  id: string;
  name: string;
  level: number;
  school: string;
  /**
   * What casting it takes: an action, a bonus action, a reaction, longer than a fight allows, or nothing of the turn
   * (`free`), which a paladin's divine smite of the older rules takes, listed with what takes a bonus action.
   */
  cast: 'action' | 'bonus' | 'reaction' | 'long' | 'free';
  /** The seconds casting it takes, where that is longer than an action. */
  seconds?: number;
  /** Whether it may be cast as a ritual, ten minutes longer and without a slot. */
  ritual?: true;
  /** The pieces of gold the materials it uses up are worth. */
  consumes?: number;
  /** What it takes that has a price, where that is told otherwise than by its book (see `needsOf`). */
  priced?: readonly MaterialNeeded[];
  /** What it does that is no matter of harm, healing or boons, but of the place its caster is in (see `castOutside`). */
  works?: Working;
  /**
   * The eye its caster sees by from where it puts it, all around: with darkvision so many feet out; and not where it
   * has a line to and in range, but where its party has been or seen, or just past that (`known`).
   */
  eye?: { dark?: number; known?: true };
  /** Whether the area it leaves is hallowed, or defiled, by magic. */
  hallows?: true;
  /** The save its caster makes as it casts it, against a difficulty of its own, and what failing that does to it. */
  strains?: { save: Ability; dc: number; fail: HitEffect };
  /** Feet it reaches; nothing for one that starts from the caster, or goes further than a fight. */
  range?: number;
  /** Rounds it lasts; nothing for one that lasts until ended (see `roundsOf`). */
  lasts: number | null;
  classes?: string[];
  concentration?: boolean;
  kind: SpellKind;
  to?: 'melee' | 'ranged';
  hit?: HitEffect;
  half?: boolean;
  rays?: number;
  /**
   * How far from whom it strikes the orb of it leaps on to another, where two or more of the dice of its damage come
   * up alike: as many times as the level it is cast at, and at each creature once.
   */
  leaps?: number;
  /** Whether its attack roll has advantage against one that wears armour made of metal. */
  betterOnMetal?: boolean;
  /** Whether casting it takes gestures, a somatic component. */
  somatic?: boolean;
  /** Whether casting it takes no words, no verbal component. */
  wordless?: boolean;
  /** Whether casting it takes any material component, and whether that has a cost told or is consumed (`costly`). */
  material?: 'free' | 'costly';
  plusAbility?: boolean;
  drain?: boolean;
  save?: Ability;
  fail?: HitEffect;
  worse?: HitEffect;
  /** What becomes of whoever it is asked of, whether the save is made or not. */
  both?: HitEffect;
  /** What becomes of whoever makes the save. */
  made?: HitEffect;
  /** Whether no cover helps whoever makes its save. */
  uncovered?: boolean;
  /** The kinds of creature that make the save without rolling it. */
  madeBy?: CreatureType[];
  /** The kinds of creature that fail it without rolling it. */
  failedBy?: CreatureType[];
  /** The kinds of creature dealt all its dice can come to, whatever they come up. */
  mostOn?: CreatureType[];
  /** The save made again later of what failing the save laid. */
  hold?: SaveHold;
  /**
   * What becomes of one still under what failing the save laid as the spell runs out its whole time, held all along.
   */
  full?: HitEffect;
  /** The rays it strikes each in its area with, in place of what failing its save does (see `SaveAsked.rayTable`). */
  rayTable?: SpellRay[];
  area?: EffectArea;
  targets?: number;
  /** How many feet of one another all those it is cast on at once are within, where it says. */
  within?: number;
  /** Whether it is turned on as many as its caster chooses within its range, however many those are. */
  anyNumber?: boolean;
  /** Whether what it restores is that many hit points altogether, which its caster divides among those it is cast on. */
  divided?: boolean;
  /**
   * How many it takes along with its caster: so many at the most (`most`); or so many for each level it is cast at above
   * its own, its caster being one of them (`each`); and within how many feet of its caster they are.
   */
  along?: { each?: number; most?: number; within: number };
  /** Whether its caster may put an end to it before its time with an action, as it says itself (see `dismissable`). */
  dismissed?: true;
  only?: CreatureType[];
  /** The creatures alone it takes hold of, by their own ids. */
  onlyIds?: readonly string[];
  /** Whether it takes hold of those alone that swim, having a speed for it. */
  swimmers?: true;
  /** The largest it takes hold of. */
  maxSize?: CreatureSize;
  /** Who of those it reaches it takes hold of, by how they take in its caster; all of them where nothing. */
  heeds?: Heeding;
  /** Whether it takes hold only of those who understand a language its caster does. */
  sharesTongue?: boolean;
  /** Whether it takes hold only of those who see what appears in its area, as a pattern of colours. */
  seen?: boolean;
  /** Whether it takes hold only of those its caster sees, or sees or hears. */
  sighted?: Sighted;
  /**
   * The dice of hit points it gives back, with what its caster casts by, to each of those in its area its caster would
   * have it heal in place of asking them its save (see `lightOn`).
   */
  orHeals?: string;
  /** Whether it is cast only on those willing to have it, who are never of the other side. */
  willing?: boolean;
  /** Whether what it is put at, or the space what it brings comes into, has to be one its caster sees. */
  spotSeen?: boolean;
  /**
   * How many feet of the first it is cast at each of the rest is within, wherever its caster is: it goes to those from
   * that one, so that its caster need not see them.
   */
  branches?: number;
  spares?: string[];
  /** Whether it takes no hold of its caster, though that one is in its area. */
  sparesSelf?: boolean;
  /** The least Intelligence somebody has for it to take hold of them: it does nothing to one duller. */
  leastInt?: number;
  /** The most Intelligence somebody has for it to take hold of them: it does nothing to one cleverer. */
  mostInt?: number;
  /** Whether its caster chooses whom of those in its area it takes hold of, and leaves its friends out. */
  choosy?: boolean;
  /**
   * Whether it asks no save but a contest: its caster's check of the ability it casts by against the creature's
   * check of the ability of the save (see `rollContest`).
   */
  contested?: boolean;
  /** What else the creature may roll that check by, whichever it is the better at (see `SaveAsked.saveOr`). */
  saveOr?: Ability;
  /** Whether that check is rolled with what the creature is practised at (see `SaveAsked.skilled`). */
  skilled?: boolean;
  /** Whether it holds one at a time: turning it on another lets go of the one it held, as it ends on that one. */
  holdsOne?: boolean;
  /** What whoever it is cast on has to be for it to be cast on them, any one of these (see `Fitting.needs`). */
  needs?: SaveAsked['needs'];
  /** Whether one who makes its save is asked it no more for the day (see `SaveAsked.inures`). */
  inures?: SaveAsked['inures'];
  eased?: boolean;
  /** The least size of creature that makes its save at an advantage. */
  easedFor?: CreatureSize;
  /** The hit it is cast immediately after, as a bonus action, where it is: on whom that hit, and on nobody else. */
  afterHit?: AfterHit;
  /** Whether nobody rolls its save: what failing it does is done. */
  sure?: boolean;
  /** Whether it is cast back at whoever hurt its caster unseen and out of its sight as well, for what is cast so. */
  blindly?: true;
  /** Whether those of its caster's side let it take hold of them, with no save against it. */
  welcome?: true;
  /** Whether those its caster is fighting make its save with no roll. */
  heededByNoFoe?: true;
  /** What it deals the one it lies on as each turn of that one begins (see `Burns`). */
  burns?: Burns;
  /** Whether making its first save ends it, where none of those it is cast on is left under anything of it. */
  madeEnds?: boolean;
  burst?: SaveAsked;
  on?: 'self' | 'ally' | 'allies';
  gives?: BoonGiven;
  /**
   * What it fills a weapon with that whoever it is cast on holds, its caster or another, who has to hold one it may fill
   * (see `armsGiven`).
   */
  imbues?: WeaponFilled;
  darts?: number;
  damage?: DamageRoll[];
  dice?: string;
  distance?: number;
  /** Whether it reaches twice as far at each of the levels a cantrip grows at. */
  farther?: true;
  /** The spell it leaves in the space it takes its caster out of, or there and in the one it takes them into. */
  smokes?: { readonly of: string; readonly both?: true };
  /** Whether the place it takes its caster to need not be one it sees. */
  unsighted?: boolean;
  /**
   * Whether it takes a willing one beside its caster along, who comes out beside them: one of any size, or no larger
   * than they are.
   */
  brings?: 'anySize' | 'noLarger';
  /**
   * Whom of all about its caster has it leave alone as it is cast, for a spell about its caster that lasts (see
   * `designatedBy`): those the caster `seen` then, or `anybody`.
   */
  designates?: 'seen' | 'anybody';
  /** The kind of damage it deals in place of another where the one who casts it is evil. */
  ofEvil?: { from: DamageKind; to: DamageKind };
  /** The conditions a spell that cures or heals ends on those it is cast at. */
  conditions?: ConditionName[];
  /** What else a spell that cures ends on them (see `Lifted`). */
  lifts?: Lifted[];
  /**
   * Whether it ends but one thing of all those it might, the whole of what that did to them with it; or, as one
   * `'condition'`, all that has them under that.
   */
  endsOne?: true | 'condition';
  /** The kinds of creature that have to have laid what it ends, where it is not anybody's. */
  laidBy?: CreatureType[];
  /** Whether it puts whoever has possessed one it is cast on out of that one's body, being of those kinds. */
  expels?: true;
  hp?: number;
  hpAtMost?: number;
  kills?: boolean;
  /** What a word of power does to one with more hit points than it takes (see `hpAtMost`): nothing where it is not said. */
  above?: HitEffect;
  /** Whether one lying down that it heals may get up at once, by its reaction (see `riseAtWord`). */
  raisesUp?: true;
  /**
   * Whether those it heals have what a short rest gives as well, which such a spell does for a creature once till it has
   * rested long (see `resters`).
   */
  rests?: 'short';
  /** Whether those it is for eat and drink all they need for the day by it, as at a feast. */
  feasts?: true;
  /**
   * Whether one that takes so many hit points of creatures, the weakest first, has those it takes blinded till its
   * caster's next turn, being a dazzle to whoever sees it, and not asleep (see `takenByPool`).
   */
  dazzles?: true;
  /**
   * Whether its area is difficult terrain, the ground of it alone where it says so, which one going over the ground
   * goes free of; or halves the speed of those in it; or the feet each foot of moving through it costs.
   */
  slows?: true | 'ground' | 'half' | number;
  /** What makes its area what it is, for those at home in that (see `CreatureTrait.webs`, `iceWalk`). */
  madeOf?: 'webs' | 'ice';
  /** Whether whoever is in its area pays two feet for each foot it moves closer to its caster, as into a wind. */
  headwind?: boolean;
  /** Whether it is a strong wind, which disperses gas and vapour and breaks what that breaks. */
  wind?: boolean;
  /** Whether it puts out the flames in its area: those out in the open, or as a gust does, those of lanterns by chance. */
  douses?: 'open' | 'gust';
  /** The rounds a strong wind that comes over what it left takes to disperse it, ending it: none, at once. */
  blown?: number;
  /** Whether water that runs where it lies disperses it, ending it. */
  washes?: true;
  /** The light it sheds from what it lies on or what it left, or over all of its area. */
  sheds?: Shed;
  /**
   * Whether it is a magical darkness over its area: no light but that of a spell shines into it, and darkvision does
   * not see through it, as nothing but truesight and what feels rather than sees does.
   */
  dark?: boolean;
  /** Whether no light at all shines into its darkness, a spell's no more than any other. */
  unlit?: boolean;
  /**
   * The spells of light, and of darkness, that it ends where its area overlaps where they shed their light or
   * where they are dark: those cast at so high a level or lower.
   */
  quenches?: { light?: number; dark?: number };
  /** Whether it ends where its caster casts it again. */
  single?: boolean;
  /** Whether casting it while what it gives is on its caster puts that away instead, as the blade of a sun blade is. */
  toggles?: boolean;
  /**
   * Whether what it dispels is one spell of its caster's choosing, of any level and with no check, and none on a foe.
   */
  dispelsOne?: true;
  /**
   * How the light what it gives sheds is made wider or narrower, each time with an action: by so many feet of bright
   * light and of dim light at once, neither of them past the least nor the most.
   */
  resizes?: { by: number; least: number; most: number };
  /** The damage of the one kind it deals that is divided among all it catches: so many times what some dice come to. */
  parted?: { readonly dice: string; readonly times: number };
  /** By how much its save has to be failed for what is `worse` to come at once (see `SaveAsked.skipsBy`). */
  skipsBy?: number;
  /**
   * How it spreads about whoever it is about: so many feet more each so many rounds, up to so many; and how many rounds
   * it lies on where it is as its caster puts an end to it.
   */
  swells?: { readonly by: number; readonly every: number; readonly most: number };
  lingers?: number;
  /** What the barrier it puts up about its caster lets nothing of through (see `force-cubes.ts`). */
  barrier?: CubeFace;
  /** Whether the lights it puts up are spheres of lightning, that go off at whoever comes near (see `settleSpheres`). */
  sparks?: true;
  /** The several places it is put at one by one, where it comes in several (see {@link PlacesAsked}). */
  places?: PlacesAsked;
  /** What it puts there that goes off later, all it does coming then alone (see {@link ChargeAsked}). */
  charge?: ChargeAsked;
  /** The water it freezes where it strikes some (see {@link FreezingAsked}). */
  freezes?: FreezingAsked;
  /** What it has of the sky over it (see {@link SkyAsked}), and whether it is cast in a storm it has taken over. */
  sky?: SkyAsked;
  stormed?: true;
  stays?: StaysAsked;
  /**
   * Whether what it leaves is a thing in its caster's hand, that is gone as the caster lets go of it till it is evoked
   * again with a bonus action (see `StandingSpell.letGo`).
   */
  inHand?: true;
  /** The wall it raises. */
  wall?: WallAsked;
  /**
   * What things it harms besides creatures: one it is aimed at (`target`), all those in its area (`area`), or those
   * in its area that are no magic (`plain`).
   */
  objects?: 'target' | 'area' | 'plain';
  /**
   * Whether it may be turned on something that strength may break as well, any such thing or none that is magic: that
   * takes a check of its own, five better for each charge put into it, in place of an attack (see `ram`).
   */
  rams?: 'any' | 'plain';
  /** The light every thing in its area that nobody wears or carries sheds, outlined by it (see `outlineIn`). */
  outlines?: Shed;
  /** How many feet down through the floor it opens a way, for one its caster has do so (see `floorWaysOf`). */
  opensDown?: number;
  /** Whether it may be cast on a plant that is no creature, which withers and dies of it (see `witherAt`). */
  withers?: true;
  /** Whether it is a ladder up the wall of an open pit, for as long as it lasts (see `mayPutLadderAt`). */
  ladders?: true;
  /** How many feet it pushes whatever is loose and wholly in its area away from its caster (see `shoveLoose`). */
  shoves?: number;
  /** How far off the sound is heard that it makes as it is cast, in feet, where its words say so (see `soundOf`). */
  heard?: number;
  /** Whether it sets alight what it comes over or strikes that is flammable and that nobody wears or carries. */
  ignites?: true;
  /**
   * What it leaves no more than an illusion of. The image of something hides what is in it and behind it as that would,
   * and the sound of something is but heard, till one that perceives it makes out what it is (see `mere-images.ts`).
   */
  illusory?: 'image' | 'sound';
  /**
   * Whether it has an image of its caster appear in the caster's space, that goes about as its caster has it (see
   * `doubles.ts`), and how the caster perceives through the eyes and ears of that: along with its own (`both`), or in
   * their place as long as it has `switched` to them.
   */
  double?: 'both' | 'switched';
  /**
   * How much it hides what is in it and what is seen through it: 'heavy' blocks sight as darkness does, and 'light'
   * makes what is there harder to make out, as dim light does.
   */
  obscures?: 'heavy' | 'light';
  /** Whether what hides it hides nothing from its caster. */
  clearToCaster?: boolean;
  /** Whether it hides nothing from anybody of its caster's side. */
  clearToSide?: true;
  /** Whether it is done only under water. */
  underwater?: boolean;
  /**
   * What sets it off, for what is let out with a reaction to that: whoever lets it out being harmed, another ending a
   * turn beside them, or somebody of their side falling; and where they go at once then.
   */
  setOff?: 'harmed' | 'endsBeside' | 'falls';
  onward?: Going;
  /** Whether no sound is made in its area, nor goes through it (see `hears`). */
  hushes?: boolean;
  /** How near what it leaves barks at any creature of the other side but a tiny one that comes (see `isBarkedAt`). */
  barks?: number;
  /**
   * Whether what its area is does not show: whoever did not see it as it was cast does not know of it, till it finds
   * out (see `StandingSpell.knownTo`).
   */
  camouflaged?: boolean;
  /** What it does to the ground of its area as it shakes it, for a quake. */
  quakes?: Quake;
  /** What it has the water in its area do; it is cast only where there is any (see `tides.ts`). */
  tide?: Tide;
  /** Whether whatever is in its area falls up, to the top of it, while it lasts (see `settleUpended`). */
  upends?: true;
  /** Whether no attack with a weapon is shot or thrown in its area: by one in it, at one in it, or across it. */
  noShooting?: boolean;
  /** What it does as its caster's later turns start, on the turns of its own each comes on (see `SpellStage`). */
  stages?: SpellStage[];
  /** Whether what it makes cannot be ended by what ends spells by their level, as a wall of force cannot. */
  undispelled?: boolean;
  /** The lowest level what ends spells by their level has to be cast at to end it, where a lower does nothing to it. */
  dispelledFrom?: number;
  /**
   * Whether its caster says in words what is to end it, which whoever runs the adventure rules on: it `'must'` be said
   * for it to be cast, or it `'may'` (see `Imprisonment`).
   */
  endsWhen?: 'must' | 'may';
  /** What its caster says in words as it is cast: what it tells somebody, or how it has them remember something. */
  says?: 'message' | 'memory' | 'image' | 'place' | 'wish';
  /** Whom it tells of anybody that comes into its area: its caster in their mind, or all who hear it (see `warnedBy`). */
  alarms?: 'mental' | 'audible';
  /** What does not go over the edge of its area, in or out (see `sanctumBetween`). */
  sanctum?: readonly SanctumWard[];
  /** Whether no ground in its area is hard going, but for what else lies there. */
  smooths?: true;
  /** What there has to be about for it to be cast: plants, or a floor nature made or one under the open sky. */
  needsLand?: 'plants' | 'natural' | 'outdoors';
  /** Whether its caster names the kinds of creature it is for as it is cast, out of those it is for (see `only`). */
  namesKinds?: true;
  /** Whether casting it wears its caster out (see `wearByWish`). */
  wearies?: true;
  /**
   * The kinds of damage its caster names one of as it is cast, half of which, or twice as much, those in its area take
   * (see `drawHarm`).
   */
  namesHarm?: { readonly of: readonly DamageKind[]; readonly how: 'half' | 'twice' };
  /** Whether it frees whomever it held last the way it is cast, that taking the same component (see `freeTheLast`). */
  freesTheLast?: true;
  /** Whether it holds them nowhere in the world, so that nothing is turned on where that is (see `placesOfPrison`). */
  prisonElsewhere?: true;
  /** Whether what it leaves is a creation of magical force, which what unmakes such things puts an end to. */
  ofForce?: true;
  /** The hand it makes, which does what the way it is cast says (see `HandMade`). */
  hand?: HandMade;
  /**
   * Whom the hand it makes keeps its caster from, going between them: one creature its caster picks, or whoever is on
   * the other side of where it is put (see `HandMade`).
   */
  guards?: 'one' | 'space';
  /**
   * Whether it unmakes what is no creature that it is cast at, outright: a creation of force, or such a part of it, or
   * of what is no magic, as a cube of 10 feet holds (see `unmadeAt`); magic items it does nothing to.
   */
  unmakes?: true;
  /** Whom a spell that raises the dead raises, and how they come back (see `raises`). */
  raises?: RaiseAsked;
  /** Whether it raises one there is nothing left of but dust as well (see `HitEffect.dusts`). */
  raisesDust?: true;
  /**
   * Whether all magic is stilled in its area: none is made there or comes into it, and what is there does nothing for
   * as long as it is, its time going by (see `settleStilled`).
   */
  stills?: true;
  /** Whether what stills magic does nothing to it. */
  unstilled?: true;
  /**
   * The highest level of the spells that do nothing in its area where they are cast from outside of it, a level more
   * for each level of slot above its own: the level they are cast at, or that they are of where it goes `byItsOwn`.
   */
  shutsOut?: { upTo: number; byItsOwn?: true };
  /**
   * The kinds of creature that come and go over the edge of its area, which any other neither crosses nor reaches over
   * with anything but a spell, a shot or a weapon of a longer reach.
   */
  hedges?: string[];
  /**
   * Whether its area is a dome that nobody but those in it as it is put up goes or strikes into or out of, that no spell
   * it shuts out is cast through either way, that hides whoever is in it, and that is over as its caster leaves it.
   */
  dome?: true;
  /** The circle it draws about its area (see `CircleAsked`). */
  circle?: CircleAsked;
  /**
   * Whether nobody comes into its area by teleporting or from another plane (see `groundShutTo`), and what else it does
   * there is done to those alone of its caster's foes who are of the kinds it is for ({@link only}) that its caster
   * picks as it is cast.
   */
  forbids?: true;
  /** Whether its area is a wave of water, and how that goes on (see `WaveAsked`). */
  wave?: WaveAsked;
  /**
   * Whether it is no spell, but what a calling, a creature or a thing does as though one were cast: nothing that
   * stops a spell as it is cast stops it, and nothing that ends spells by their level ends it (see `endsByLevel`).
   */
  notSpell?: boolean;
  /** Whether it is no magic either, but gas, ink or the like. */
  mundane?: boolean;
  /**
   * Whether it is what a magic item does, as a sun blade's blade and its light are, so that doing it activates the
   * item.
   */
  item?: boolean;
  /**
   * Whether what it gives and what it leaves about its caster are the caster's aura, idle while the caster is
   * incapacitated: no light, and nothing dealt to those in it.
   */
  aura?: boolean;
  /** The kinds of creature, or the words of the tags, of those who make its save at a disadvantage. */
  harderOn?: string[];
  /**
   * The weapon that goes out of its caster's hands to hover where it is put, by the name of the blow struck with it.
   */
  releases?: string;
  /**
   * The thing of its caster's that stands planted in the ground by it, by what that goes by: out of their hands till
   * somebody pulls it out (see `uprootings`).
   */
  planted?: string;
  /**
   * Whether what is planted grows into a tree there: in earth alone and not on a floor of stone, and only whoever
   * planted it takes it up again.
   */
  rooted?: true;
  /** Whether what it leaves is gone as its caster is incapacitated or dies, though nobody concentrates on it. */
  whileUp?: true;
  keepsShape?: 'shapechanger' | 'shifted';
  summon?: SummonAsked;
  shape?: ShapeAsked;
  /**
   * Whether what it does lasts till it is dispelled once its caster has concentrated on it for its whole time (see
   * `lastTillDispelled`).
   */
  outlasts?: true;
  /** The force it shuts a space in with, for one that does. */
  shell?: ShellAsked;
  /** What a cantrip gains at the fifth, eleventh and seventeenth level. */
  cantrip?: string;
  /** How many more attacks a cantrip makes at each of those levels. */
  cantripRays?: number;
  /**
   * Whether, breaking off a spell as it is cast, it stops outright one of a level no higher than the slot it is cast
   * from, its caster making a check against 10 and the level of any higher; it is cast from the lowest slot that
   * stops the spell outright, or from the lowest of all where none does.
   */
  stopsUpToSlot?: boolean;
  /**
   * What each level of slot above its own adds, its dice but for every so many levels where it says `every`, and
   * those dice no more times than `most`; to what it deals later as well, where it says `later`.
   */
  slot?: {
    dice?: string;
    every?: number;
    most?: number;
    later?: true;
    /**
     * Which of what it deals at once those dice go to, by its place among them, or `'all'`; the first alone where none
     * is told.
     */
    grows?: 'all' | number;
    /** Whether those dice go to what it bursts with (see `Spell.burst`), and not to what its attack deals. */
    burst?: true;
    rays?: number;
    /** How many places more it is put at (see `Spell.places`). */
    places?: number;
    targets?: number;
    darts?: number;
    tempHp?: number;
    hp?: number;
    size?: number;
    /** How many feet farther what it hits is pushed. */
    push?: number;
    /** What it adds to hit and to harm with a weapon it fills out of a higher slot, from each level of slot told on. */
    enchants?: readonly { from: number; plus: number }[];
    /**
     * How much longer it lasts out of a higher slot: from each level of slot told of on, the rounds it lasts, as
     * {@link Spell.lasts} counts them, and whether it is then kept up without concentrating on it (`free`).
     */
    longer?: { from: number; lasts: number | null; free?: boolean }[];
  };
  /**
   * Makes its attack a blow with a weapon the caster holds, struck by the ability it casts with; `more` is
   * what the blow deals besides for each tier a cantrip has grown by.
   */
  blow?: { more?: DamageRoll };
  /** The kind of harm its blow deals in place of the weapon's own. */
  as?: DamageKind;
  /** The ways it may be cast, one of which whoever casts it chooses: each is the spell with what it says in place. */
  ways?: SpellWay[];
  /**
   * The ways each of those may be cast besides as it is, by a feature of whoever casts it (see `crossedWays`), told apart
   * by the id of either: the breath of the dragon it calls up, and that without having to concentrate.
   */
  besides?: SpellWay[];
  /** Whether that is chosen for each of those it is cast on, and not once for all of them. */
  eachWay?: true;
  /**
   * What its caster may do by it later, once cast, where that is something else than casting it did (see `StaysAsked`).
   */
  after?: SpellWay[];
  text: string;
}

/**
 * Whom a spell raises from the dead, and how they come back: those dead for so many seconds at the most; with all of
 * their hit points where it is said to be `whole`, and else with {@link Spell.hp}; with what is missing of their bodies
 * made anew where it `remakes` that; and with so much taken off their d20 tests by the `ordeal` of it. One dead for so
 * many seconds or longer `taxes` whoever casts it, till they finish a long rest (see `raiseUp`). One whose body is
 * made `anew` comes back in that of whatever people a die says: each up to what it shows, the last of them its sides,
 * and thrown again where nothing is told of it.
 */
export interface RaiseAsked {
  within: number;
  whole?: true;
  remakes?: true;
  anew?: readonly (readonly [upTo: number, people?: string])[];
  ordeal?: number;
  taxes?: number;
  /** Whether it brings back nobody who was undead as it died. */
  spareUndead?: true;
}

/**
 * The light a spell sheds: bright so many feet from where it shines from, which is its caster where it shines `from`
 * them, and dim so many feet further; or over all of its area, bright or dim, where it `fills` that. Sunlight, where it
 * is `sun`, and only where it is so cold as to freeze, where it is `freezing`.
 */
export type Shed = ({ bright: number; dim: number; from?: 'caster' } | { fills: 'bright' | 'dim' }) & {
  /** Whether what is invisible is seen in the bright light of it (see `isRevealed`). */
  reveals?: true;
  sun?: boolean;
  freezing?: true;
};

/**
 * What a quake does besides asking its save: fissures open in its area once, `when` a turn of its caster's starts or
 * ends, at which each of its turns shakes the structures there as well, as they are shaken as it is cast; or all of that
 * at once, the quake being over with it. One that comes down deals so much `rubble` to whoever is by it, where any is
 * told. It `loosens` the hold of those who concentrate on something as it is cast, where they make a constitution save
 * to keep it. The fissures are as many and as deep, in feet, as is told, or else as many as a d6 and a d10 say.
 */
export interface Quake {
  when: 'start' | 'end' | 'once';
  rubble?: string;
  loosens?: boolean;
  fissures?: { count: number; deep: number };
}

/**
 * A time a lasting area asks its save of a creature besides its appearing, as each book words it; `sourceEnd` is as a
 * turn of its caster's ends.
 */
export type ZoneTime = 'enter' | 'start' | 'end' | 'sourceEnd';

/**
 * What a spell leaves behind it: an area that stays where it was cast, or a weapon of force. An area asks
 * its save of whoever is in it as it appears, unless it is `quiet`, and then at the times it is `on`: as a
 * creature enters it, which asks but the first time on a turn unless it asks at `eachEntry`, and as a
 * creature in it starts or ends its turn. One asked `once` asks a creature but once a turn whatever brings
 * it on; one that asks `onlyAppearing` asks as it appears and never again. One that asks of the `whole`
 * asks only of those wholly in it, one that `drifts` rolls so many feet away from its caster as the
 * caster's turn starts, the way the caster chooses where it is `steered`, asking of those it comes over
 * where it `meets` them, and one with `holdSave`
 * makes those holding a spell in it roll a constitution save to keep it as they are asked. One that comes
 * `again` lets its caster do what it did when cast once more with its action on each later turn, at no slot,
 * where it is put within so many feet of where it was cast if it is called down from `under` something; one of
 * attack that is turned on its caster only arms it as it is cast, to strike with its action from then on, the
 * turn it was cast on too, and one that `spends` itself ends as it comes again.
 * One that `grants` lays what the spell gives on those of its caster's side in it, or on `all` in it, for as long as
 * they are. One that lies on the ground takes hold of nobody up off that where it is `grounded`, and one that `treads`
 * asks for each five feet somebody goes over the ground in it, and not of one that leaps over it or teleports into it.
 * One that `moves` may be moved by its caster as that says. One that asks of `enemies` asks only of the
 * caster's foes, and one that asks of those `moving` asks of a creature moving to a space in it though it
 * was in it already, as well as of one coming into it. What `fills` the space it was put in lets nobody pass
 * through that or stop there, and one that `deals` so much is gone once it has dealt that much in all.
 * An area may ask another `save` than the spell does as it appears, or none at all, and deal what that `fail`s
 * with, so many `dice` more for each level of slot above the spell's own, in place of what the spell deals.
 * One that comes `again` and `shuns` takes no hold of anybody who has saved against it since it was cast.
 * One that `holds` deals one starting its turn in it, already under a condition it laid, that and asks no save of it.
 * One that is `put` goes out from its caster as it is cast, and lies there with the space the caster was in, going
 * nowhere with the caster after. One that `carries` takes those along that are under a condition it laid as it moves,
 * and asks nothing of them as they come along; one that is to be `inSight` ends as its caster sees none of it any more.
 * What a spell done at once leaves lies there for so many `turns` of its caster's, the one it was cast on counted.
 * A weapon of force strikes again with its caster's bonus action, moved up to so many feet first (`speed`), from
 * the turn it was cast on, or from the turn after where it strikes so only `later`; it goes on `to` a space its caster
 * sees where the book says so, or teleports to one its caster sees that is free, which it is put in as well as it is
 * cast (see `sentPlaces`). One that comes `again` may come so
 * `with` the bonus action instead, and only `later` as well; one that has to be `inRange` comes on nobody who has gone
 * farther off than the spell reaches; and one that waits for whoever it is on to have `fallen` goes on to another then,
 * as a mark does, from the turn after where that one fell on its caster's own and it comes so only `later`. What is on
 * a `tether` ends as its caster is farther from its middle than so many feet. One that `holdsOne` asks nothing of
 * anybody while it has hold of a creature, and one that asks of those who go `intoSpace` asks it of one coming into the
 * space in the middle of its area, and not into what is about that. One that asks `atWill` asks only of those its
 * caster has it ask of, who has it do so of its foes by itself. What it `grants` to the `caster` alone it does while that
 * one is as near its middle as `grantsWithin`, where it says so.
 */
export interface StaysAsked {
  as: 'zone' | 'bonus' | 'again';
  with?: 'bonus';
  under?: number;
  moves?: StaysMoved;
  speed?: number;
  to?: 'seen' | 'free';
  later?: boolean;
  on?: ZoneTime[];
  quiet?: boolean;
  once?: boolean;
  eachEntry?: boolean;
  /** Whether it asks nothing of one that what it laid lies on already. */
  notTwice?: true;
  /** Whether entering it asks but of one that does so in its own turn, and of nobody shoved into it in another’s. */
  onOwnTurn?: true;
  whole?: boolean;
  drifts?: number;
  steered?: boolean;
  meets?: boolean;
  onlyAppearing?: boolean;
  holdSave?: boolean;
  spends?: boolean;
  grants?: true | 'all' | 'caster';
  grantsWithin?: number;
  grounded?: boolean;
  treads?: boolean | 'lands';
  enemies?: boolean;
  moving?: boolean;
  fills?: boolean;
  deals?: number;
  save?: Ability | 'none';
  fail?: HitEffect;
  dice?: string;
  shuns?: boolean;
  holds?: HitEffect;
  turns?: number;
  put?: boolean;
  carries?: boolean;
  inSight?: boolean;
  inRange?: boolean;
  fallen?: true;
  tether?: number;
  /** Whether what is sent out strikes nobody as it comes, but only once it is sent on; and how far it reaches from there. */
  waits?: true;
  reaches?: number;
  /**
   * How far from whoever sent it out it may be, in feet, being sent on no farther and falling where they are; and how
   * many times it strikes before it goes back to the hand it left (see `dancing-swords.ts`).
   */
  leash?: number;
  strikes?: number;
  holdsOne?: boolean;
  intoSpace?: boolean;
  atWill?: boolean;
  /**
   * Whether one that knows of it goes through it with care, at half its speed, and is asked nothing for that, unless it
   * hurries (see `TurnSpent.hasty`).
   */
  careful?: true;
  /** Whether it goes off as it first asks its save of somebody, and lies there doing nothing from then on. */
  springs?: true;
  /** What going over it counts for with whoever knows of it, in hit points, besides those it takes. */
  dreaded?: number;
}

/**
 * How a caster moves what its spell left: up to so many feet with one of its turn's actions, or with none of them as
 * its turn starts, before it does anything else (`'start'`), or once in its turn along with its own going, however far
 * it has gone (`'along'`); from its turn after the one it was cast on where that
 * waits till `later`. What `rolls` goes along the ground, over what stands but five feet high and across a drop ten
 * feet wide, and stops at the first creature it rolls into, which makes its save. What `turns` goes nowhere, but is
 * turned about its caster to run another way. What is moved `within` so many feet of its caster comes to lie no further
 * from it than that, and what has to be `near` goes nowhere while it lies further from it than that as it is. What is
 * `barred` by whatever is solid goes round it, so many feet of the way at most, and past whoever stands there. What is
 * `seen` comes to no space but one its caster sees; what takes up its space comes to none anybody stands in. What goes
 * so many `strides` goes as many times as far as its caster does in a turn, and no `feet` besides.
 */
export interface StaysMoved {
  feet: number;
  within?: number;
  near?: boolean;
  as: 'action' | 'bonus' | 'start' | 'along';
  later?: boolean;
  rolls?: boolean;
  turns?: boolean;
  barred?: true;
  seen?: true;
  strides?: number;
}

/**
 * What a spell left does as one of its caster's turns starts, by the turns of the spell's it comes on, the one it
 * was cast on being the first: from its `turn` to its `last`, or on that one alone. It deals what it `fail`s with
 * to every creature in its area, and to the things in it as well where it harms `objects`; or it strikes so many
 * of them as its caster `picks`, no one twice. Those it comes to make its `save`, where it asks one, half of it
 * dealt to one that makes that where it is `half`. From the turn of one that `settles` on, its area is all its
 * spell says it is besides: difficult, obscured, windy, or shut to shooting (see `spellLeft`). As one that
 * `distracts` comes, whoever in its area is holding a spell rolls a constitution save against so much to keep it.
 */
export interface SpellStage {
  turn: number;
  last?: number;
  fail: HitEffect;
  objects?: boolean;
  picks?: number;
  save?: Ability;
  half?: boolean;
  settles?: boolean;
  distracts?: number;
  /** The largest it does anything to. */
  maxSize?: CreatureSize;
  /** Whether it strikes at each as its caster's spells strike, rather than ask a save. */
  strikes?: boolean;
}

/**
 * The force a spell shuts a space in with on every side (see `Shell`): a cube of so many `feet` on a side, put where
 * its caster has it, with whoever is all inside of it, and those who are in part pushed out; or, where it says no size,
 * the space of whoever it is cast on, about whom it goes on as it is rolled or carried.
 */
export interface ShellAsked {
  feet?: number;
  /** Whether it is of bars, and stands on the ethereal plane as well (see `Shell`). */
  bars?: true;
  beyond?: true;
  /** The save one inside makes to get out by teleporting, which it does not where that fails. */
  holds?: Ability;
  /** Whether nothing at all goes in or out of it, by teleporting either (see `isSealedOff`). */
  sealed?: true;
  /** Whether those inside of it roll it along, and others pick it up, wide as it is (see `wideSpheres`). */
  rolls?: true;
}

/**
 * A large hand a spell makes, which goes up to so many feet each time before it does what its caster has it do: an
 * object to be struck, with as many hit points as its caster has at most, whose spell ends as it is broken. It wrestles
 * by a `strength` of its own where the book gives it one, its caster rolling for it, with an advantage against any
 * creature no larger than it is `eased` against. It strikes; it pushes; it takes hold of somebody; it goes between its
 * caster and others (`guard`, see `Spell.guards`); and it crushes one it holds (`crush`) or drags that one off
 * (`haul`).
 */
export interface HandMade {
  ac: number;
  speed: number;
  strength?: number;
  eased?: CreatureSize;
}

/**
 * What water does under a spell that rules it: it rises by so many feet, and `spills` over the dry land it touches in
 * the area where it says so; it parts, to leave the ground bare; it runs where it is told to; or it whirls about a
 * middle, where it is wide and deep enough, and draws whatever is in it near that toward it. How high it rises at the
 * most, and which way it runs, its caster settles, as it does how large its area is, no smaller than `least` feet a
 * side (see `ruledSpell`).
 */
export interface Tide {
  does: 'rises' | 'parts' | 'runs' | 'whirls';
  rise?: number;
  spills?: true;
  toward?: CompassWay;
  least?: number;
}

/**
 * How a wave of water as high as its area goes on after the turn it is cast on: so many feet away from its caster, with
 * whoever is in it, as each later turn of its caster's starts, its stages coming to all it has in it or comes over; and
 * so many feet lower as each of those ends, till it has no height left. One in it is under water, and only moves on its
 * own turn where a check of strength (athletics) against the spell has it.
 */
export interface WaveAsked {
  moves: number;
  ebbs: number;
}

/**
 * A circle drawn against the kinds of creature its caster picks out of these. None of them goes into it of its own
 * will, but by teleporting or from another plane, and then only on a save of charisma; it has a hard time attacking
 * those in it, and neither charms nor frightens nor possesses them. One that `holds` keeps them in it so instead, and
 * those out of it from them.
 */
export interface CircleAsked {
  of: CreatureType[];
  holds?: true;
  /** Whether none of them comes in at all, by whatever way, and has no harder a time striking at those in it. */
  hallowed?: true;
}

/**
 * The several places a spell is put at, each where its caster has it: lights that hover each by itself, spheres that
 * burst each at a point of its own, or cubes put side by side. There are `most` of them at the most, and one at the
 * least where no `least` is told. Where there are more than one, each is within so many feet of another of them
 * (`apart`), or lies against another (`joined`): with a face of it on a face of that one, or touching it anywhere.
 */
export interface PlacesAsked {
  most: number;
  /** Whether what it does at each place it does by itself, to one there is at two of them twice. */
  each?: true;
  least?: number;
  apart?: number;
  joined?: 'faces' | 'touching';
}

/**
 * What a spell puts down that goes off later, all at once where it is then, as a bead of fire does or a globe of cold:
 * it goes off as the spell ends, or its time is up, or as it is thrown against something.
 */
export interface ChargeAsked {
  /** The dice its harm has more of for each turn of its caster's that ends with it still there. */
  grows?: string;
  /** How far it is thrown, in feet. */
  throws: number;
  /** The save whoever touches it makes, which sets it off where that fails, and else has it be thrown. */
  touched?: Ability;
  /**
   * Whether it comes into its caster's hand, to be thrown from there, handed on, set down and taken up again: a thing
   * that no spell keeps up any more, and that goes off against whatever it is thrown at.
   */
  inHand?: true;
  /** Whether it goes off however its spell ends, and not as that is dispelled. */
  dispelled?: true;
}

/** The water a spell freezes where it strikes some: a square of it so many feet across, for so many rounds. */
export interface FreezingAsked {
  across: number;
  rounds: number;
  /** What holds those who swam on top of it, trapped in the ice, till they break free. */
  traps: { conditions?: ConditionGiven[]; gives?: BoonGiven; escapes: Escapes };
}

/** What a spell that brings on a storm has of the sky over it (see {@link inStorm}). */
export interface SkyAsked {
  /** Whether it is of no use where there is no sky for a cloud to come up in. */
  needed?: true;
  /** The dice its harm has more of where there is a storm already as it is cast, which it takes over. */
  storm: string;
}

/** A save somebody is lent to ask, whose difficulty is that of the spell that lends it (see `BoonGiven.lets`). */
export type LentSave = Omit<SaveAction, 'dc'> & { dc?: number };

/** One of the ways a spell may be cast: what tells it from the others, and what of the spell it puts in place. */
export type SpellWay = {
  id: string;
  /** Whether it is a way there is only out of a slot above the spell's own level. */
  raised?: true;
} & Partial<
  Pick<
    Spell,
    | 'kind'
    | 'toggles'
    | 'imbues'
    | 'concentration'
    | 'lasts'
    | 'to'
    | 'range'
    | 'sighted'
    | 'laidBy'
    | 'expels'
    | 'save'
    | 'on'
    | 'targets'
    | 'maxSize'
    | 'area'
    | 'only'
    | 'spares'
    | 'hit'
    | 'fail'
    | 'hold'
    | 'made'
    | 'gives'
    | 'eased'
    | 'as'
    | 'wall'
    | 'shell'
    | 'stays'
    | 'both'
    | 'half'
    | 'tide'
    | 'circle'
    | 'sheds'
    | 'conditions'
    | 'lifts'
    | 'illusory'
    | 'shape'
    | 'summon'
    | 'works'
    | 'slot'
    | 'charge'
    | 'contested'
    | 'saveOr'
    | 'skilled'
    | 'guards'
    | 'plusAbility'
    | 'brings'
    | 'prisonElsewhere'
    | 'endsOne'
    | 'objects'
    | 'ladders'
    | 'planted'
    | 'alarms'
    | 'cast'
    | 'seconds'
    | 'dark'
    | 'quenches'
    | 'sanctum'
    | 'says'
    | 'slows'
    | 'smooths'
    | 'namesHarm'
    | 'wearies'
    | 'needsLand'
    | 'anyNumber'
    | 'opensDown'
    | 'dice'
    | 'raisesUp'
    | 'within'
    | 'willing'
  >
>;

/**
 * Whether what ends spells by their level ends what a spell made: dispelling it, and light or darkness ending what
 * it overlaps. Not what says it cannot be (see `Spell.undispelled`), nor what is no spell (see `Spell.notSpell`).
 */
export function endsByLevel(spell: Spell): boolean {
  return spell.undispelled !== true && spell.notSpell !== true;
}

/**
 * What a save against something done as a spell is made against: a spell, magic that is none, or neither, for what is
 * no magic at all (see `Spell.mundane`).
 */
export function magicOf({ notSpell, mundane }: Pick<Spell, 'notSpell' | 'mundane'>): { spell?: true; magic?: true } {
  if (mundane) return {};
  return notSpell ? { magic: true } : { spell: true };
}

/**
 * A spell as it is cast one of its ways, or as its caster does one of the things it may be cast to do later (see
 * `Spell.after`), what the way puts in place put over its own; itself where it has no such way. What it gave as it was
 * cast, and having to see where it was put, are no part of what is done by it later.
 */
export function spellInWay(spell: Spell, way: string | undefined): Spell {
  if (way === undefined) return spell;
  let known = IN_WAYS.get(spell);
  if (!known) IN_WAYS.set(spell, (known = new Map()));
  let found = known.get(way);
  if (!found) known.set(way, (found = putInWay(spell, way)));
  return found;
}

/** The spells of the books as they are cast each of their ways, by those as they are written. */
const IN_WAYS = new WeakMap<Spell, Map<string, Spell>>();

function putInWay(spell: Spell, way: string): Spell {
  const { ways = [], after = [] } = spell;
  const found = [...ways, ...after].find(({ id }) => id === way);
  if (!found) return spell;
  const { id: _id, raised: _raised, ...put } = found;
  const later = { ...spell, on: undefined, gives: undefined, after: undefined, spotSeen: undefined };
  const cast = after.includes(found) ? later : spell;
  return { ...cast, ...put };
}

/** What stands between the two ways one is made of that a feature adds to those of a spell. */
const BESIDES = '+';

/** The ways a spell may be cast, each of them besides in every way a feature of its caster adds (see `Spell.besides`). */
export function crossedWays({ ways = [], besides = [] }: Pick<Spell, 'ways' | 'besides'>): SpellWay[] {
  return ways.flatMap((one) => [
    one,
    ...besides.map((more) => ({ ...one, ...more, id: `${one.id}${BESIDES}${more.id}` })),
  ]);
}

/** The ways one way of a spell is made of, which is itself for most (see `crossedWays`). */
export function waysCrossed(way: string): string[] {
  return way.split(BESIDES);
}

/** A spell as it is cast in a storm, where that has it do more harm (see {@link SkyAsked}); any other as it is. */
export function inStorm(spell: Spell): Spell {
  const { sky, fail } = spell;
  if (!sky || !fail?.damage) return spell;
  const [first, ...rest] = fail.damage;
  return {
    ...spell,
    stormed: true,
    fail: { ...fail, damage: [{ ...first, dice: moreDice(first.dice, sky.storm) }, ...rest] },
  };
}

/** A spell, or any part of one, that deals one kind of damage wherever it deals another. */
export function turnKind<T>(one: T, turned: { from: DamageKind; to: DamageKind }): T {
  if (Array.isArray(one)) return one.map((each) => turnKind(each, turned)) as T;
  if (typeof one !== 'object' || one === null) return one;
  const isRoll = 'dice' in one && 'type' in one && one.type === turned.from;
  const parts = Object.entries(one).map(([key, value]) => [key, turnKind(value, turned)]);
  return { ...Object.fromEntries(parts), ...(isRoll ? { type: turned.to } : {}) } as T;
}

/**
 * The names of the books in another language, by the id of a monster or a spell, or by the English name,
 * and what is told of the adventurers here, by the English of it.
 */
export interface RulesNames {
  monsters: Record<string, string>;
  actions: Record<string, string>;
  traits: Record<string, string>;
  spells: Record<string, string>;
  told: Record<string, string>;
  /** What is magic, by what it goes by without its bonus and without what tells it from others of the name. */
  items: Record<string, string>;
}

/** The modifier of a score. */
export function modifierOf(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** What a weapon is made of or plated with, which some of what shrugs off plain steel does not shrug off. */
export type Metal = 'silvered' | 'adamantine';

/** What an attack strikes with, as far as that counts for how it is taken (see `takesAs`). */
export interface Struck {
  /** A spell, a weapon somebody wields, or a part of its body. */
  by: 'spell' | 'weapon' | 'body';
  /** Whether it is struck from afar, and with a weapon made for that alone (`'shot'`) or with any other. */
  far?: 'afar' | 'shot';
  metal?: Metal;
  /** The kind of damage it deals that no resistance makes less of (see `AttackAction.through`). */
  through?: DamageKind;
}

/** How many tiers a cantrip has grown by, for the level or the challenge of who casts it. */
export function cantripTierOf(level: number): number {
  return level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0;
}

/** The bonus that comes with how hard a creature is to beat, or with a character's level. */
export function proficiencyOf(levelOrChallenge: number): number {
  return 2 + Math.floor(Math.max(0, Math.ceil(levelOrChallenge) - 1) / 4);
}

/**
 * The ability a blow is struck with: the one its calling tells of, or for a creature of the books the one of strength
 * and dexterity its attack bonus is made up of besides what it is practised at. Where it is neither, by the newer
 * rules, it is another the bonus is made up of, as a monster's blow of magic is struck; else strength for a blow
 * from near or thrown, and dexterity for one shot. The attack of a spell is struck with none of these.
 */
export function abilityOfBlow(
  { scores, cr }: Creature,
  action: AttackAction,
  edition: RulesEdition
): Ability | undefined {
  if (action.by) return action.by;
  if (action.spell) return undefined;
  const used = action.bonus - proficiencyOf(cr);
  const fits = ABILITIES.filter((_, at) => modifierOf(scores[at]) === used);
  const strength = fits.includes('str');
  if (strength !== fits.includes('dex')) return strength ? 'str' : 'dex';
  if (!strength && edition === '5.2.1' && fits.length > 0) return fits[0];
  return action.to === 'ranged' ? 'dex' : 'str';
}

/** More rounds than anything is ever counted down from, for what lasts until something ends it. */
export const ROUNDS_WITHOUT_END = Number.MAX_SAFE_INTEGER;

/** The rounds a spell lasts, one that lasts until ended never running out. */
export function roundsOf({ lasts }: Pick<Spell, 'lasts'>): number {
  return lasts ?? ROUNDS_WITHOUT_END;
}

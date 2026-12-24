import type { AddedOnce } from '@axe/domain/rules5e/added-once';
import type { Asking } from '@axe/domain/rules5e/asking';
import {
  areApart,
  type BattleGround,
  type Footing,
  footprintOf,
  GROUND,
  hasRoom,
  isEthereal,
  isInside,
  spaceOf,
  type Spot,
} from '@axe/domain/rules5e/battle-ground';
import type { Bent } from '@axe/domain/rules5e/bending';
import type { Aim, SpellCast, Use } from '@axe/domain/rules5e/blows';
import type { Clime } from '@axe/domain/rules5e/climate';
import type { CompassWay } from '@axe/domain/rules5e/compelled';
import type { SkyStages } from '@axe/domain/rules5e/controlled-sky';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { Carcass } from '@axe/domain/rules5e/drawing-venom';
import type { Drawn, DrawnDoes } from '@axe/domain/rules5e/drawn-through';
import type { Exposure } from '@axe/domain/rules5e/exposure';
import type { Fare, Larder } from '@axe/domain/rules5e/fare';
import type { FloorFacts } from '@axe/domain/rules5e/floor-facts';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { isAtHand } from '@axe/domain/rules5e/grips';
import type { Imprisonment } from '@axe/domain/rules5e/imprisoning';
import type { ItemState } from '@axe/domain/rules5e/item-charges';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';
import type { Lair } from '@axe/domain/rules5e/lairs';
import type { Lamp, LampDone, LampId, Lights } from '@axe/domain/rules5e/lamps';
import type { ObjectAbout } from '@axe/domain/rules5e/loose-objects';
import type { Shoved } from '@axe/domain/rules5e/loose-things';
import type { Mad, MadnessId, MadnessKind } from '@axe/domain/rules5e/madness-tables';
import type { Outside } from '@axe/domain/rules5e/magic-jar';
import type { Met } from '@axe/domain/rules5e/met';
import type { Wrought } from '@axe/domain/rules5e/outside-spells';
import { inOwnShape, shapeMetIn } from '@axe/domain/rules5e/own-shapes';
import type { MindsReached } from '@axe/domain/rules5e/reading-minds';
import type { Remains } from '@axe/domain/rules5e/remains';
import { ruledSpell, type WaterRuled } from '@axe/domain/rules5e/ruled-water';
import type {
  Ability,
  ActionStep,
  Ailment,
  ArmourName,
  BoonGiven,
  CalledMade,
  Command,
  ConditionName,
  Creature,
  CreatureSize,
  CreatureTrait,
  DamageKind,
  DamageRoll,
  EffectArea,
  EffectEnd,
  Escapes,
  Ethereal,
  Festering,
  Flight,
  HitEffect,
  LayerColour,
  LitThingDeed,
  LooksAway,
  OneOf,
  Order,
  Orders,
  OrderSort,
  Parching,
  PlainAction,
  RestLost,
  RulesEdition,
  SaveAsked,
  SaveHold,
  ShapeKept,
  ShellAsked,
  SmallAction,
  Spell,
  SpellKnown,
  StepsFollowed,
  StepSwap,
  SummonCommands,
  SummonTie,
  Swallowing,
  ThingAsked,
  Trampling,
  Under,
  WallAsked,
  WallForm,
  WallLayer,
  Wasting,
  WayOut,
} from '@axe/domain/rules5e/rules-data';
import { ABILITIES, CELLS_OF_SIZE, inStorm, spellInWay, TRUE_SHAPE, turnKind } from '@axe/domain/rules5e/rules-data';
import type { DiceThrown, RollMode } from '@axe/domain/rules5e/rules-dice';
import { isAllIn, type Shell } from '@axe/domain/rules5e/shells';
import type { Sick, SicknessId } from '@axe/domain/rules5e/sick-with';
import type { Waking } from '@axe/domain/rules5e/slain-rise';
import { isRolling, type SnareClueId, type SnareStopId } from '@axe/domain/rules5e/snare-rules';
import type { Pored, Snare } from '@axe/domain/rules5e/snares';
import type { TimeStopped } from '@axe/domain/rules5e/stopped-time';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import type { TakenAs } from '@axe/domain/rules5e/taken';
import type { Asked, Learnt } from '@axe/domain/rules5e/telling';
import type { Lock } from '@axe/domain/rules5e/thieving';
import type { TravelPace } from '@axe/domain/rules5e/travel-pace';
import { trenchesLeft } from '@axe/domain/rules5e/trenches';
import { closesOver, insideOfRound } from '@axe/domain/rules5e/wall-forms';
import type { RaisedWall } from '@axe/domain/rules5e/wall-heights';
import type { WallLaid } from '@axe/domain/rules5e/walls';
import type { WeaponId } from '@axe/domain/rules5e/weapons';
import { isTagRuined, type WornApart } from '@axe/domain/rules5e/wearing';

/** The two sides of a fight, and that of one gone `wild`, which is against everybody (see `goBerserk`). */
export type BattleSide = 'party' | 'foes' | 'wild';

/** Something a creature is under for a while: a condition, or what a spell does to it. */
export interface EffectOn {
  /** The English name of the action, the trait or the spell it comes from. */
  name: string;
  /** The level the spell it comes from was cast at, where it comes from one cast at some level. */
  level?: number;
  /** Who brought it. */
  from: string;
  condition?: ConditionName;
  boon?: BoonGiven;
  /** Whether it is but that somebody dead has spoken, and does so no more while it lasts (see `corpseToAsk`). */
  silent?: true;
  /** The kinds of creature it has the one it is on feel for, and those there were any of when last told (see `feelMore`). */
  feels?: { readonly for: readonly CreatureType[]; readonly found: readonly CreatureType[] };
  /** The spell it keeps for the one it is on, to take effect on them once what that waits for comes to pass. */
  keeps?: SpellKept;
  /** The round the one it is on came down in as far as it does in one last (see `BoonGiven.sinks`). */
  sunk?: number;
  /** Whether the one it is on is turning into a wisp of cloud or out of one now (see `BoonGiven.cloud`). */
  turning?: true;
  /** Whether it has the one it is on out on the ethereal plane for now (see `BoonGiven.flickers`). */
  out?: true;
  /** How many temporary hit points it gave that are lost as it ends (see `BoonGiven.tempHpLent`). */
  shielded?: number;
  /**
   * When it ends; `'grapple'`, in a fight kept as older rooms have it, is what lies on one while grappled (see
   * `while`).
   */
  until?: EffectEnd | 'grapple';
  /** What by the same name from the same one it lies on one under alone, and ends with (see `tieOf`). */
  while?: Under;
  /** Whether it ends as the one who brought it dies: `'here'`, as either of the two goes to another plane as well. */
  whileAlive?: true | 'here';
  /** Whether it was laid by magic that is no spell, for those who resist magic. */
  magic?: true;
  /** Whose doing of what it comes from the one it is on is inured to once it is over (see `Fighter.inured`). */
  inures?: readonly string[];
  /** Whose doing of what it comes from the one it is on is inured to once it ends it by a save rolled again. */
  inuresSaved?: readonly string[];
  /** For how many rounds it is so, where that is not for the day. */
  inuresFor?: number;
  /** How many years it has aged the one it is on, which magic may take back as long as this lasts, and nothing after. */
  aged?: number;
  /** How much it takes off scores of the one it is on (see `HitEffect.lowers`). */
  lowers?: Partial<Record<Ability, number>>;
  /** How many turns of the one who brought it are left to it; nothing for one that does not count. */
  turns?: number;
  /** Whether the turn it was brought in is still going on, whose end does not count. */
  fresh?: boolean;
  /**
   * The save rolled at the end of each turn, which ends it: being `unseen`, at the end of those turns alone that the
   * one it is on ends where it has no line of sight to the one who brought it; being `worseSeen`, at the end of every
   * turn, but with disadvantage where it has that; being `later`, not at the end of the turn it was brought in.
   */
  save?: { ability: Ability; dc: number; unseen?: boolean; outside?: true; worseSeen?: boolean; later?: true };
  /** The save the one it is on has to make for whatever would end it to do so (see `ConditionGiven.lingers`). */
  lingers?: { ability: Ability; dc: number };
  /** The difficulty of breaking loose, with an action. */
  escape?: number;
  /** How it is broken loose of, where the spell that laid it says (see `Escapes`); as of a grapple where nothing. */
  escapes?: Escapes;
  /** What it is to be inside of the one it is from, for what keeps one in there (see `swallow`). */
  swallowed?: Swallowing;
  /** The feet of moving one has made already of the way out of the dead creature it is inside of. */
  crawled?: number;
  /** Whether the checks made to break loose of it are rolled with disadvantage. */
  sticks?: boolean;
  /** Whether the one it is on teleports nowhere (see `ConditionGiven.rooted`). */
  rooted?: true;
  /** Whether breaking loose of it is a contest with whoever holds on (see `ConditionGiven.wrestled`). */
  wrestled?: boolean;
  /**
   * What of a thing holds the one it is on (see `ConditionGiven.thing`): what is left of one of its own, or which it
   * is.
   */
  thing?: ThingLeft | ThingTaken;
  /** What it deals the one it is on as each turn of that one begins (see `Burning`). */
  burns?: Burning;
  /** What it deals the one it is on turn after turn till it is put an end to, and how much it has (see `Festering`). */
  festers?: Festering & { dealt?: number; made?: number; place?: { at: number; span: number; up?: number } };
  /** The save it asks once so many rounds are over, doing nothing till then (see `HitEffect.midnight`). */
  due?: { asks: SaveAsked; left: number };
  /**
   * The difficulty of striking at one who is warded, of the save of one its light flashes at, of the save one made to
   * move makes once it has, or of the save one that wavers makes as each of its turns starts.
   */
  dc?: number;
  /**
   * The way the one who brought it last pointed the one it is on to move on its next turn, in degrees from east round
   * to south (see `BoonGiven.compelled`); nothing till it is pointed, and again once it has moved so.
   */
  heading?: number;
  /** What it does to the one it is on from day to day and as it rests, and what ends it (see `Ailing`). */
  ails?: Ailment;
  /** How it wastes that one away, and how many rounds are left till it next does where it goes by days. */
  wastes?: Wasting & { left?: number; made?: number };
  /** The level of exhaustion going without one of these has brought it, which nothing takes off it till it has had enough. */
  owed?: 'food' | 'water';
  /** The sickness it is, and how far that has come on that one (see `infect`). */
  sick?: Sick;
  /** The madness it is, or is of (see `goMad`). */
  mad?: Mad;
  /** The face of stone it has that one go to and crawl into, or that this one feels no pull of now, by that trap. */
  pulled?: string;
  unpulled?: string;
  /** How it parches the skin of that one, and for how many rounds that has been dry. */
  parches?: Parching & { dry?: number };
  keepsMost?: boolean;
  noRest?: RestLost;
  curedFrom?: number;
  /** The damage it deals as it comes due. */
  later?: DamageRoll[];
  /** Whether the one it is on has been up in the air since it was laid, for what ends as they land. */
  hasFlown?: true;
  /** Whether a spell laid it that was aimed at the one it is on alone, and at no area (see `SaveAgainst.alone`). */
  alone?: true;
  /** Whether it ends as the one who brought it stops concentrating. */
  held?: boolean;
  /** What becomes of one who fails the save a second time. */
  worse?: HitEffect;
  /** The save made again later of it, against the difficulty of the save that laid it, and how often it has been. */
  hold?: SaveHold & { dc: number; made?: number; failed?: number };
  /** What becomes of the one it is on as it runs out with the whole time of the spell, held all along. */
  full?: HitEffect;
  /** Whether the one it is on was called up by it, and goes once it ends. */
  binds?: boolean;
  /** What ends it as it binds one called up, besides the end of what called that one (see `SummonAsked.tied`). */
  tied?: SummonTie;
  /** Whether it keeps the one it is on in another shape, which it takes back once it ends. */
  shapes?: boolean;
  /** Whether it keeps the one it is on in its own shape, so that it takes no other while it lasts. */
  keepsShape?: boolean;
  /** Whether it is laid aside for where the one it is on is, all magic being stilled there (see `Fighter.stilled`). */
  stilled?: boolean;
  /** The shape it keeps the one it is on in, while it is laid aside so and that one is in its own. */
  shape?: FighterForm;
  /** Whether it ends once the one it is on has no temporary hit points left (see `ShapeAsked.endsBare`). */
  endsBare?: true;
  /** Whether the one who brought it may turn the one it is on into another shape by it (see `reshapingsOf`). */
  reshapes?: true;
  /** Whether the one it is on may end it with its bonus action. */
  quits?: true;
  /** Whether it lasts till it is dispelled once it was held for its whole time (see `lastTillDispelled`). */
  outlasts?: true;
  /**
   * Whether the one it called up turns on the one who brought it, rather than going, as its concentration is broken.
   */
  turnsOn?: boolean;
  /** The turns the one it binds is still there once it is over, before that goes (see `SummonAsked.fades`). */
  fades?: number;
  /** Whether what called up the one it binds is over already, so that it is only there till this runs out. */
  isFading?: true;
  /** Whether the one it binds is under nobody once it has run out, and stays, rather than going (see `turnAgainst`). */
  loosens?: true;
  /**
   * Whether it has the one it is on fight for the side of the one it is from, and within how many feet of that one it
   * does where that is not anywhere (see `takeSide`).
   */
  sways?: boolean;
  swaysWithin?: number;
  /** When the one it is from may tell the one it is on what to do, and what it was told (see `dominatedOn`). */
  commanded?: Orders;
  order?: Order;
  /** How the one it binds is commanded by whoever called it, where that is what it does alone (see `commandsOf`). */
  heeds?: SummonCommands;
  /** What the one it is on was told to do in words, where it does that (see `BoonGiven.worded`). */
  words?: string;
  /** What it comes to that the one it is on has its eyes off the one it is from (see `avertEyes`). */
  averts?: LooksAway;
  /** Whether the one it is on is gone berserk, and against everybody (see `goBerserk`). */
  wild?: boolean;
  /** The weapon alone one gone wild strikes with, by its blows, till it is by itself (see `CreatureTrait.crazes`). */
  wildWith?: string;
  /** Whether the one it is on comes along as the one who brought it moves (see `bringAlong`). */
  carried?: boolean;
  /** Whether the one who brought it takes but half of the damage it is dealt, and the one it is on as much. */
  shares?: boolean;
  /** How many turns the one it is on has begun with no air for it (see `goBreathless`). */
  stifled?: number;
  /** Whether the one it is from is in the body of the one it is on, and has the use of it (see `possess`). */
  rides?: true;
  /** Whether it keeps the one it is on out of the fight as one that is in the body of the one it is from. */
  riding?: true;
  /** Whether it keeps the one it is on out of the fight as one whose soul is in a container (see `putInJar`). */
  jarred?: true;
  /** How the one it is on flees the one who brought it on each of its turns (see `Flight`). */
  flees?: Flight;
  /** The cell what it comes from is at, where that is a place and not the one who brought it (see `comesFrom`). */
  spot?: number;
  /** Whether it ends as the one who brought it is incapacitated or dies. */
  whileUp?: boolean;
  /** Whether it ends as the one it is on is unconscious or dies. */
  whileAwake?: boolean;
  /** Who the cry the one it is on gives out went up at, or nobody where it was at a light (see `cryOut`). */
  criesAt?: string;
  /** Whether another ends it by spending its action on shaking the one it is on out of it (see `mayRouse`). */
  shaken?: boolean;
  /** Who has made out that the one it is on only looks like another by it (see `BoonGiven.disguised`). */
  madeOut?: string[];
  /** How far, in feet, from the one who brought it the one it is on must be, and see it no more, for it to end. */
  endsOff?: number;
  /** Whether it ends as the one it is on ends a turn with no line of sight to the one who brought it. */
  endsUnseen?: boolean;
  /** Whether it ends as the one it is on ends a turn more than so many feet from the one who brought it. */
  endsBeyond?: number;
  /** Whether it holds the one it is on up off the ground, which falls as nothing does any more (see `letFall`). */
  holdsUp?: boolean;
  /** Whether the one it is on holds on to something fixed, not to fall up with all else there (see `settleUpended`). */
  grips?: boolean;
  /** What alone the one it is on may do on each of its turns (see `OneOf`). */
  oneOf?: OneOf;
  /**
   * The save rolled again each time the one it is on is hurt, which ends it where it is made: `eased`, at an advantage;
   * by `others`, where somebody else than the one it is from hurts it.
   */
  onHurt?: { ability: Ability; dc: number; eased?: boolean; by?: 'others' };
  /**
   * The save rolled again far away from the one who brought it, and in how many rounds more it is next: of being that far
   * off, or, being `atOnce`, of any; or, being for `anywhere`, however near it is (see `ConditionGiven.onAfar`).
   */
  onAfar?: { ability: Ability; dc: number; left: number; atOnce?: true; anywhere?: true };
  /** Whether holy water ends it (see `ConditionGiven.washes`). */
  washes?: true;
  /** The save rolled again each time the one it is on is wronged, which ends it so (see `ConditionGiven.onWronged`). */
  onWronged?: { ability: Ability; dc: number };
  /** What of the one it is from does it no end by the harm it deals (see `ConditionGiven.unless`). */
  unless?: readonly string[];
  /**
   * The save the one it is on rolls again before it is drawn into harm, as it comes to the one it is from each turn.
   */
  draws?: { ability: Ability; dc: number };
  /** Whether it ends as the one it is from does not go on with it on its turn (see `singOn`). */
  sung?: boolean;
  /** The save the one it is on may spend its action on, which ends it where it is made. */
  shakes?: { ability: Ability; dc: number };
  /**
   * The check the one it keeps out of the fight spends its action on, which ends the spell where it is made,
   * and the name of that spell.
   */
  wayOut?: WayOut & { name: string };
  /** How near whoever took it out of the world has it come back, and what by (see `HitEffect.backWithin`). */
  back?: { within: number; name: string };
  /** What of a spell imprisons the one it is on (see `release`). */
  bound?: Imprisonment;
  /** What magic of its own the one it keeps on another plane went there by, which alone brings it back again. */
  ownWay?: string;
  /** The spell of whoever it is from that put up the gate the one it keeps out went through (see `goThroughGate`). */
  beyond?: string;
}

/**
 * A thing that holds somebody, with as many hit points as it has left, how far it was parted (see `ThingAsked.parts`),
 * and whether it is on fire.
 */
export interface ThingLeft extends ThingAsked {
  parted?: number;
  alight?: true;
}

/** Which of the things of a name a creature has it is that holds somebody (see `Creature.things`). */
export interface ThingTaken {
  of: string;
  nth: number;
}

/**
 * What a spell deals one it lies on as each turn of that one begins (see `Burns`): with the difficulty of the save
 * that then ends the spell, where there is one, and the condition only under which it is dealt, where there is one.
 */
export interface Burning {
  damage: DamageRoll[];
  save?: { ability: Ability; dc: number };
  while?: Under;
}

/**
 * A hit a fighter struck, the last thing it did, for what follows it immediately (see `Spell.afterHit`).
 */
export interface StruckHit {
  /** Who was hit. */
  target: string;
  crit: boolean;
  /** The English name of the attack it was struck with. */
  name: string;
  /** Whether it was struck from near: with a melee weapon, or an unarmed strike. */
  melee: boolean;
  unarmed?: boolean;
  /** Whether it was struck with a weapon, and which of those of the books, where it is one of them. */
  armed?: boolean;
  arm?: WeaponId;
  /** Whose turn it was struck in, which what follows it follows it in. */
  in?: string;
  /** What followed it already, each of which follows it but once, by the ids of the spells. */
  done?: readonly string[];
  /** Whether what was hit is a section of a wall, and no creature. */
  thing?: true;
  /** Whether the hit dealt any damage. */
  harmed?: true;
  /**
   * What it dealt the one hit, and the save that one rolled for it to keep holding a spell, so that what a spell cast
   * after it adds is held against with that save as one damage with it (see `HarmFrom.joins`).
   */
  held?: HeldAgainst;
}

/** Damage held against to keep holding a spell: how much, and the save rolled against it, where one was. */
export interface HeldAgainst {
  sum: number;
  roll?: RollShown;
}

/** A spell somebody has ready in place of another of its own, each as it stands among those it casts. */
export interface Readied {
  readonly spell: SpellKnown;
  readonly instead: SpellKnown;
  /** Whether it stays so past its next long rest, till it changes that one again (see `SpellChange`). */
  readonly stays?: true;
  /** The calling whose spells those are, for one who follows several. */
  readonly calling?: string;
}

/**
 * What somebody may still choose anew after a rest, or after hours of study: what each thing it has chosen anew since
 * was as that ended, by the ids of the choices and of the spells it first had; and what it has studied or prayed for
 * the time that takes already.
 */
export interface Afresh {
  readonly after: 'shortRest' | 'longRest' | 'study';
  readonly picks?: Readonly<Record<string, string>>;
  readonly spells?: Readonly<Record<string, string>>;
  readonly studied?: readonly string[];
}

/** A shape a creature has been turned into, as is kept of it. */
export interface FighterForm {
  /** The creature of the books it is turned into. */
  id: string;
  /** Hit points of the shape, which go before its own, and all it had; nothing where the shape has none of its own. */
  hp?: number;
  maxHp?: number;
  /** How many hit dice of the shape were spent at rests, where it has hit points of its own. */
  spent?: number;
  /** Whether it keeps its mind: its Intelligence, Wisdom and Charisma, and what it has learnt. */
  mind?: boolean;
  /** What else it keeps of its own, where it does (see `keptInShape`). */
  keeps?: ShapeKept;
  /** Whether it is a thing, that can do nothing, and whatever breaks it goes no further than that. */
  thing?: true;
  /** Whether it has the legendary actions of the shape, and casts nothing in it. */
  legendary?: true;
  mute?: true;
  /** What has become of what it goes about with, where it chose that (see `gearInShape`); merged where nothing says. */
  gear?: GearInShape;
}

/** What becomes of what somebody goes about with as they take a shape: they wear it, it is part of the shape, or it falls. */
export type GearInShape = 'worn' | 'merged' | 'fallen';

/**
 * What one called up is, as it is written down: a creature of the books, or the stat block of a spell, which
 * the level it was cast at and its caster's numbers make.
 */
export interface CalledUp {
  id: string;
  /** What kind of creature it is, where that is not what the books have it of, and what else is otherwise of it. */
  type?: CreatureType;
  countsAs?: CreatureType[];
  made?: CalledMade;
  block?: CalledBlock;
  /** What is settled of it that its book leaves open, as written (see `inVariant`). */
  settled?: string;
  /** What it is, for a copy of somebody made as that one was then, and the mark of whom it was made of. */
  copy?: Creature;
  of?: string;
}

/** The weapon somebody has by a pact: like one of the tables, made out of nothing, or something magic they have bound. */
export interface PactArm {
  readonly of?: WeaponId;
  readonly item?: string;
  /** Whether it is out of the world till it is made to come to hand again. */
  readonly gone?: true;
  /** How many rounds it has been too far from whoever has it. */
  readonly apart?: number;
}

/** A familiar sent off to a place of its own till it is called back: what it is, and how it was as it went. */
export interface Pocketed {
  readonly spell: string;
  readonly called: CalledUp;
  readonly hp: number;
  readonly used: Readonly<Record<string, number>>;
  readonly effects: readonly EffectOn[];
}

/** Some called up by a spell that come later: what they are, how many, and in how many of the caller's turns. */
export interface Coming {
  readonly spell: string;
  readonly called: CalledUp;
  readonly count: number;
  readonly left: number;
}

/**
 * What of the place one that magic put life into was: as `ObjectAbout` has it, but that its cells are told by how far each
 * is from its first, in columns and rows, as it goes about with them.
 */
export interface MadeOf extends Pick<ObjectAbout, 'id' | 'kind' | 'span' | 'bars' | 'struckAs'> {
  readonly cells: readonly (readonly [across: number, down: number])[];
  /** The hit points it has lost as a thing. */
  harm?: number;
}

/** The numbers a stat block of a spell is made by. */
export interface CalledBlock {
  level: number;
  /** The caster's spell attack bonus, save difficulty, spellcasting modifier and proficiency bonus. */
  bonus: number;
  dc: number;
  plus: number;
  prof: number;
  /** What of its kinds it is, where the block is of several: a spider or a wasp, a fiend or a fey. */
  form?: string;
  /** What kind of thing of the place it was before life was put into it (see `ObjectAbout.kind`). */
  thing?: string;
}

/** The creatures a fight may call up or turn somebody into. */
export interface Bestiary {
  /** All the creatures of the books, to choose from. */
  readonly all: readonly Creature[];
  /** One called up as it is written down, or undefined for one the books have no such creature for. */
  of(called: CalledUp): Creature | undefined;
}

/** How one that has gone over to the ethereal plane comes back (see `Ethereal`), by what took it there. */
export interface Crossed extends Ethereal {
  name: string;
  from: number;
  /** Whether it would be back, and there is nowhere there it may come to. */
  shut?: true;
}

/** A spell cast in a turn: the level of it, nought for a cantrip, and as what it was cast. */
export interface CastInTurn {
  level: number;
  as: 'action' | 'bonus' | 'reaction' | 'legendary';
  /** Whether a spell of an action was bent to be cast as a bonus action (see `Bent`). */
  quickened?: true;
}

/** What a creature has done so far in its turn. */
export interface TurnSpent {
  action?: boolean;
  bonus?: boolean;
  /** Feet moved, the cost of rough ground counted. */
  feet: number;
  /** Feet added by dashing. */
  dashed: number;
  /** Whether nobody gets a blow at it for leaving their reach. */
  slipped?: boolean;
  /** Whether it hurries over what it might go through with care (see `StaysAsked.careful`). */
  hasty?: true;
  /** In whose turn something had it go no farther in that (see `HitEffect.stops`). */
  halted?: string;
  /** Feet run in a straight line at the end of its last walk, and toward which cell. */
  run?: number;
  /** Whom it hit at the end of a run that its charge goes by (see `Need`). */
  charged?: string;
  /** Feet it has just gone on foot, with nothing done since, which count toward a leap. */
  onFoot?: number;
  /** Whether it has taken the one leap of the turn that something lets it take (see `BoonGiven.leap`). */
  leapt?: boolean;
  /** Whether it has moved what a spell of its left as its turn started (see `StaysMoved`). */
  shifted?: boolean;
  /** Whether it has gone any way of its own in it, on foot or otherwise. */
  went?: true;
  /** Whether it has got on the back of another, or off it (see `getOn`). */
  seated?: true;
  /** The spells whose leavings it has moved along with its own going, each once (see `StaysMoved`). */
  led?: string[];
  /** What it is going through others by, and whose spaces it has come into by that (see `Going.tramples`). */
  tramples?: Trampling & { name: string; caught: string[] };
  /** Whose spaces it has come into this turn, whoever's that is, for what that does to them once a turn. */
  entered?: string[];
  /** Whether it has had to keep its feet on ice this turn, whoever's that is (see `slipOn`). */
  slid?: boolean;
  /** What is left of an attack of several blows. */
  pending?: ActionStep[];
  /** Whom it has struck with that attack, where no two of its blows may be struck at the same one. */
  apart?: string[];
  /** What the blows left may be given up for. */
  swap?: StepSwap;
  /** What follows as those blows hit, and whom they have hit, once for each that did. */
  follows?: StepsFollowed & { landed: string[] };
  /** The chains it has brought to life that may each strike once yet, along with its own blows (see `lashersOf`). */
  lashes?: string[];
  /** What it has done with its action or its bonus action, by the names of it. */
  did?: string[];
  /**
   * What it may do right after what it has just done and before anything else, by the names of it, and whom it struck
   * where that is what opened it (see `ActionBase.opened`), or the action or bonus action of several that did
   * (`after`); or the space so near to which it may come `back` from the ethereal plane (see `Ethereal.returns`).
   */
  opened?: { name: string; toward?: string; after?: string; back?: { about: number; feet: number } }[];
  /**
   * What it may do yet in the turn, once and whatever else it does first, by the names of it (see
   * `ActionBase.granted`).
   */
  granted?: string[];
  /**
   * Whether the action it has yet to take is the Attack action, for what it did as part of that (see
   * `ActionBase.during`).
   */
  pledged?: true;
  /** The trades it has made that it may make but once on each of its turns, by their names (see `SlotTrade`). */
  traded?: string[];
  /** The spells by whose use a spell of its swap was cast, which allows no second. */
  spellSwapped?: string;
  /** Whether a spell slot was used, of which there is one a turn. */
  slot?: boolean;
  /** The spells cast in it, for what may be cast beside them (see `mayCastBeside`). */
  casts?: CastInTurn[];
  /** Whether a spell was bent in it with no uses of anything spent on that (see `BendsWell.free`). */
  bentFree?: true;
  /** Whether it struck recklessly, and is struck at as easily. */
  reckless?: boolean;
  /** Whether it has rolled an attack since its turn began, the first of which it may go at recklessly by. */
  swung?: true;
  /** Whether it has given up the advantage on a blow of its turn for more harm (see `strikesBrutally`). */
  brutal?: true;
  /** Whom it has made an attack at since its turn began, hit or miss. */
  attacked?: string[];
  /**
   * Whether an attack of its went on with another against a second creature, once in its own turn (see `breakHorde`).
   */
  hordeBroken?: true;
  /** Whether a weapon of its went on into a second creature, which it does once in anybody's turn (see `cleaveOn`). */
  cleaved?: true;
  /** Whether the dice of a sneak attack were dealt, which they may be once in anybody's turn. */
  sneaked?: boolean;
  /**
   * Whether it dealt what its mark adds to a second creature, which it does once in anybody's turn (see `spreadMark`).
   */
  spread?: true;
  /** Whether it struck and stayed hidden, as long as it is behind cover as the turn ends (see `endQuiet`). */
  hushed?: true;
  /** Whether the dice of a divine strike were dealt, which they may be once in its own turn. */
  blessed?: boolean;
  /** Whether what a trait of it adds to one blow a turn was dealt. */
  preyed?: boolean;
  /**
   * Whether something took dice off what it was dealt, which it does once in anybody's turn (see `BoonGiven.dulls`).
   */
  dulled?: boolean;
  /** In whose turn a blow of it last asked what one asks but once in any turn (see `SaveAsked.onceATurn`). */
  askedIn?: string;
  /** Whether the dice of a blow were thrown twice for the better, which they may be as often. */
  savaged?: boolean;
  /** Whether it has taken hold of somebody along with an unarmed strike this turn (see `grabToo`). */
  grabbed?: boolean;
  /** Whether it struck with a light weapon, for the other hand to strike after it. */
  light?: boolean;
  /** The weapon it struck so with, by the name of the blow, where that is with it yet: thrown, it is another's no more. */
  lightWith?: string;
  /** The weapons it has settled how much are to guard it for (see `guardWith`), by the names of the blows. */
  guarded?: string[];
  /** Whether it has struck with its other hand, which it does once in its turn whatever that is part of. */
  twinned?: boolean;
  /** How many attacks of its Attack action it has made, and how many weapons it took in hand or put away with those. */
  swings?: number;
  swapped?: number;
  /** The weapons shot with what it does now that take a while to load, by the names of the blows. */
  fired?: string[];
  /** Whether it struck the one blow more that being hastened gives. */
  hasted?: boolean;
  /** Whether it has gone on with the spell it is in the midst of casting (see `Fighter.chant`). */
  chanted?: boolean;
  /** How many attacks it has made in its own turn. */
  attacks?: number;
  /** Whether the action it has, or had, is the one Action Surge gave it: by the newer rules, no Magic action. */
  surged?: boolean;
  /** Whether it has nothing to do that it was told, being in the power of another that told it nothing when asked. */
  untold?: boolean;
  /** Whether it has come to where it was ordered to go, and stays there unless it is told anything else. */
  arrived?: boolean;
  /** Whether it hurt somebody who was already down to half. */
  blooded?: boolean;
  /** Whether it brought somebody down to no hit points with an attack from near. */
  felled?: boolean;
  /** Whether it has been hurt since its turn began. */
  struck?: boolean;
  /**
   * Whether it has handled something at no cost, as picking up a weapon of its own is, which it may once in its turn.
   */
  handled?: boolean;
  /** What of the gear it has thrown in place of an attack this turn (see `ActionBase.replacesAttack`). */
  tossed?: string[];
  /** Whether it goes on without those it holds, and does not drag them along (see `towedBy`). */
  leaves?: boolean;
  /**
   * Whether it is on its way over the top of water it would go under in were it to stop (see `CreatureTrait.crosses`).
   */
  skims?: boolean;
  /** How many feet it went up and down by a spell of its own that holds it up in the air (see `BoonGiven.lofted`). */
  lofted?: number;
  /** The hit it struck, where that was the last thing it did (see `StruckHit`). */
  hit?: StruckHit;
  /**
   * What it did after a hit in this turn that is done but once in one, by the ids of the spells (see `AfterHit.once`).
   */
  followed?: string[];
  /**
   * Whom alone it goes for, for as long as what it might do is looked at with those in mind; and gone berserk, whoever
   * it saw that was the nearest to it before what it does next.
   */
  goesFor?: readonly string[];
  /** How many walks it has taken, so that it does not walk for ever. */
  walks: number;
}

/** What something of a name from somebody took of the most hit points of a creature. */
export interface Sapped {
  name: string;
  from: string;
  amount: number;
  /**
   * What gives it back besides magic that gives back what was taken so: a long rest, the end of what took it (see
   * `Wasting.tillOver`), being less exhausted (see `halveWorn`), which no such magic does, or nothing.
   */
  till: 'rest' | 'over' | 'worn' | 'magic';
}

/** A spell begun by one slowed: what it is cast by, as it was cast, and at what it was aimed then. */
export interface SpellBegun {
  use: Use & { cast: SpellCast };
  aim: Aim;
}

/** A spell that takes longer than a turn to cast, in the midst of being cast, and for how many turns more. */
export interface LongCast {
  spell: string;
  slot?: number;
  way?: string;
  /** The scroll it is read off, by what that goes by. */
  scroll?: string;
  left: number;
}

/**
 * What somebody may be ready for: an enemy that comes near enough, makes an attack, or casts a spell; or a friend of its
 * that makes an attack, or goes down.
 */
export const POISED_FOR = ['near', 'attacks', 'casts', 'friend', 'falls'] as const;
export type PoisedFor = (typeof POISED_FOR)[number];

/**
 * What a guardian may have been told to cast the spell it holds at, once it comes to pass with whoever cast that into
 * it: their being hurt, their having half of their hit points left or fewer, or their going down (see `storeSpell`).
 */
export const STORED_WHEN = ['hurt', 'bloodied', 'down'] as const;
export type StoredWhen = (typeof STORED_WHEN)[number];

/** A spell a guardian holds, as whoever cast it into it cast it (see `storeSpell`). */
export interface SpellStored {
  readonly known: SpellKnown;
  /** Who cast it into the guardian. */
  readonly by: string;
  readonly dc: number;
  readonly bonus: number;
  readonly plus: number;
  readonly when?: StoredWhen;
  /** Whether the guardian has been told to cast it, or what it was to cast it at has come to pass. */
  readonly due?: true;
}

/**
 * What a spell cast on its caster to keep another for them waits for to come to pass with them: as a guardian does, or
 * being held fast by something, or a foe coming up to them; or whatever they said in words, which they tell has come (see
 * `keepOnItself`).
 */
export const KEPT_WHEN = [...STORED_WHEN, 'bound', 'near', 'said'] as const;
export type KeptWhen = (typeof KEPT_WHEN)[number];

/** A spell cast into another, that takes effect once what that waits for comes to pass. */
export interface SpellKept extends Omit<SpellStored, 'when' | 'due'> {
  /** What it waits for, where it is not somebody setting off what it is in. */
  readonly when?: KeptWhen;
}

/** What somebody is ready to do with its reaction once what it waits for comes to pass (see `poise`). */
export interface Poised {
  on: PoisedFor;
  /**
   * What it does then: one of its own, `released` where that is a spell it cast already; what anybody may; or a move.
   */
  use?: Use;
  plain?: PlainAction;
  /** The skill or the tool it is to do it by then, as it helps somebody or urges a creature (see `Found.at`). */
  skill?: string;
  /** Where what it does is put, chosen as it got ready, for a spell turned on nobody (see `isPutAhead`). */
  put?: { at?: number; wall?: WallLaid; points?: readonly number[] };
  /** The cell it moves toward, where that is what it does. */
  to?: number;
  /** The enemies near enough for it already, who come near no more till they have been away (see `comeNear`). */
  near?: string[];
  /** What is asked or said with it, where it is a spell that takes that (see `askingOf`). */
  asked?: Asked;
}

/** What one store of something magic waits for to fill again (see `ItemStore`), counted in seconds. */
export interface StoreWait {
  /** How long it is yet till each of the uses spent of it comes back, for one that fills after some hours. */
  readonly waits?: readonly number[];
  /** How long it has lain idle since it last filled by that, for one that does. */
  readonly unused?: number;
  /** The spells cast into it, for what those are cast into (see `CreatureTrait.keepsSpells`). */
  readonly spells?: readonly SpellStored[];
}

/**
 * What came of something magic in the doing: it is gone (`gone`), nothing magic any more (`plain`) or something else, by
 * what that goes by; its curse has let go of whoever has it (`uncursed`); or it is known for what it is (`known`). Of a
 * plain shield, that somebody has taken it up out of what the party has (`donned`), or put it down there (`doffed`).
 */
export interface GearCame {
  /** Whose it is, by the mark of their piece; nobody's for what the party carries. */
  readonly who: string;
  /** What it goes by. */
  readonly id: string;
  readonly as: string;
}

/** One creature in a fight. Everything but {@link Fighter.creature} is kept between its turns. */
export interface Fighter extends Footing {
  id: string;
  /** Where it really stands, while it casts a spell as though it stood where another does (see `castingFrom`). */
  body?: Footing;
  side: BattleSide;
  /** The side it is of where its will is its own, while another has it fight for theirs. */
  home?: BattleSide;
  /** Whoever has it in their power, and has it do as they tell it (see `dominatedOn`). It is not kept. */
  master?: Fighter;
  creature: Creature;
  hp: number;
  maxHp: number;
  /** What was taken of its most hit points, by what and what gives it back; nothing where nothing was. */
  sapped?: readonly Sapped[];
  tempHp: number;
  initiative: number;
  effects: EffectOn[];
  /** What lies on it and does nothing for now, being laid aside (see `BoonGiven.suspends`). */
  suspended?: EffectOn[];
  /** Whether it is where all magic is stilled, so that none on it or of its own works (see `settleStilled`). */
  stilled?: boolean;
  spent: TurnSpent;
  /** Whether it has fought on, as a rage of it goes on by, since its last turn ended (see `Raging.kept`). */
  fought?: boolean;
  /** Whether its reaction is gone until its turn comes round. */
  reacted?: boolean;
  /** Who has attacked it since its last turn ended, for one that defends itself alone (see `noteAssailed`). */
  assailed?: string[];
  /** How it stands with time stopped for everybody else, where it did that (see `stopTime`). */
  stopsTime?: TimeStopped;
  /** Whether no time goes by for it, somebody having stopped that: it does nothing, and nothing on it runs out. */
  frozen?: true;
  /**
   * How many of the reactions it has for opportunity attacks alone (see `canSnap`) are gone until its turn comes round.
   */
  snapped?: number;
  /** A spell it began to cast, slowed, that takes effect only as its next turn begins (see `SlowCasting`). */
  begun?: SpellBegun;
  /** The spell it spends the action of turn after turn on casting, which fails as it goes a turn without. */
  chant?: LongCast;
  /** What it is ready to do with its reaction till its next turn begins, once what it waits for is done. */
  poised?: Poised;
  /** Whether it spares nobody it brings down from near in this fight, and is asked no more (see `sparesLife`). */
  unsparing?: true;
  /** What it does every time in this fight, or never, of what it would be asked again and again (see `decidesEachTime`). */
  words?: Readonly<Record<string, 'always' | 'never'>>;
  /** Whether it is dodging until its turn comes round. */
  dodging?: boolean;
  /** Whether it lets every save it is asked for fail until its turn comes round (see `turnYielding`). */
  yields?: true;
  /** What it is to do with it as it comes back from the ethereal plane, by what took it there, and the cell it left. */
  crossed?: Crossed;
  /** What its hiding came to, while nobody has found it. */
  hidden?: number;
  /**
   * Whether it has moved or done something, being one that goes unnoticed till then (see `CreatureTrait.unnoticed`).
   */
  stirred?: boolean;
  /** Those who have noticed it for all its stillness, or have seen it stir, by the newer rules. */
  noticedBy?: string[];
  /** What it rolled to go quietly, which it goes by each time it does until there is a fight or a rest. */
  crept?: number;
  /** How often each thing that runs out was used. */
  used: Record<string, number>;
  /** What of that one long rest does not give back, by its name: how many more it takes, or how many seconds. */
  awaits?: Record<string, { readonly rests?: number; readonly seconds?: number }>;
  /** What the stores of what it wears wait for to fill again, by what each is counted under, where any does. */
  stores?: Readonly<Record<string, StoreWait>>;
  /** The spell it is holding by concentrating. */
  holding?: string;
  /** The spell it holds the better, having bent it to last (see `Bent`), whose saves to hold it have advantage. */
  holdsWell?: string;
  /** How much harder the spells of a calling are to resist by what lies on it, as it was last counted into them. */
  harder?: { of: string; harder: number };
  /** Legendary actions used since its last turn. */
  legendaryUsed?: number;
  /** Those of them taken since then that may be taken once till its next turn alone, by their names. */
  legendaryTaken?: string[];
  /** Death saves made and failed, by one of the party who is down. */
  saved?: number;
  failed?: number;
  /** Whether it is down and no longer dying. */
  steady?: boolean;
  dead?: boolean;
  /** Kinds of damage dealt to it since its last turn, for what stops its wounds closing. */
  hurtBy?: DamageKind[];
  /** How much damage of each kind was dealt to it in this turn, whoever's it is. */
  harmed?: Partial<Record<DamageKind, number>>;
  /** How much of that in this turn those inside of it dealt it (see `throwUp`). */
  churned?: number;
  /**
   * The heads it has left in the shape of a creature of several, by its id, how many have died since its last turn
   * ended, and whether what keeps them from growing back has been dealt to it since; nothing while it has them all.
   */
  heads?: { of: string; left: number; lost: number; stopped?: boolean };
  /** Whether it is taken out of the world by a spell. */
  gone?: boolean;
  /** Whether it holds on to the wall of a pit it is climbing out of, or to the brink of it. */
  climbing?: boolean;
  /** What it has had to eat and to drink of late, where that is seen to (see `fare`). */
  fare?: Fare;
  /** The light it holds that burns with a flame, which takes a hand of its (see `lamps`). */
  lamp?: Lamp;
  /** How long it has borne what is hard on it in the place it is in, of the party alone (see `bearPlace`). */
  bears?: Exposure;
  /** The beasts out of the ordinary it has met, by their ids, where it turns into those it has seen (see `meetBeasts`). */
  beastsMet?: string[];
  /**
   * How many seconds it takes to put on again what it wears, where that has fallen off it as it took a shape: it goes
   * without till then (see `shed`).
   */
  unclad?: number;
  /** What of it alone that is, where the rest is on it: nothing told, all of it (see `flit`). */
  unworn?: readonly WornApart[];
  /** The goods it has conjured up, each with how many rounds they stay (see `fadeConjured`). */
  conjured?: readonly { readonly goods: string; readonly left: number }[];
  /** What the weapon it has by a pact is now, where that is not the usual one (see `withPact`). */
  pact?: PactArm;
  /** Whether it has put a weapon away to have a hand free (see `freeAHand`). */
  stowed?: boolean;
  /** The weapons in its hands, for one who goes about with some of the tables (see `gripOf`). */
  grip?: readonly string[];
  /** Those it goes into a fight with in its hands, where it has said (see `readyOf`). */
  ready?: readonly string[];
  /**
   * How much ammunition of its own it has left, by what that is counted by (see `ownAmmoLeft`), and how often a monster
   * has thrown or shot a weapon it is taken to carry only so many of; nothing where none of that is gone.
   */
  quiver?: Readonly<Record<string, number>>;
  /** What it shot in the last fight that lies there yet, for half of it to be found again (see `gather`). */
  strewn?: Readonly<Record<string, number>>;
  /** Whether it wishes a spell of somebody's to affect it that would not otherwise, as it said (see `askIfLetIn`). */
  lets?: { name: string; by: string; is: boolean };
  /** The feet from where it is to a cell it is only thought of as standing on (see `standingAt`). */
  thoughtOff?: number;
  /** What it is eating a way through, a cell of it and by what, till its next turn starts (see `eatThrough`). */
  eating?: { at: number; by: SmallAction };
  /** Whether it has both hands on its weapon, having drawn none for the other (see `ActionStep.twoHanded`). */
  bothHands?: true;
  /** Whether it moves in the fight at all; one that only stands there is struck at and no more. */
  idle?: boolean;
  /** What it was called up as by a spell, and by whom; nothing for one that came of itself. */
  called?: CalledUp;
  calledBy?: string;
  /** Whether it is the familiar of whoever called it, which never attacks (see `SummonAsked.familiar`). */
  familiar?: true;
  /** Whether it was called up to be taken along, and never attacks (see `SummonAsked.tame`). */
  tame?: true;
  /** Whether it acts right after whoever called it, in every fight (see `SummonAsked.after`). */
  follows?: true;
  /** Whom it rides, where it is on the back of another (see `getOn`). */
  riding?: Riding;
  /** What it has on of the goods of the party that has no magic in it, by what each goes by, as a saddle. */
  clad?: readonly string[];
  /** The last turn it took within that of whoever leads it, for one that is ridden (see `goLed`). */
  ledIn?: LedTurn;
  /** The familiar it has sent off for a while, where it has. */
  pocketed?: Pocketed;
  /** Whether it means to repair the copy of somebody it has made as it next finishes a long rest (see `repairAtRest`). */
  repairs?: true;
  /** Those it has called that are still on their way, and how many of its turns begin before they come. */
  coming?: readonly Coming[];
  /** The round of the fight it died in. */
  diedOn?: number;
  /** What has risen out of what was left of it as it lay dead: its body, which is gone from there, or its spirit. */
  risen?: 'body' | 'spirit';
  /** What it will rise as, and when, where it dies of what has those it kills do so (see `noteWaking`). */
  waking?: Waking;
  /** The thing of the place it is, where a spell has put life into that (see `animate`). */
  madeOf?: MadeOf;
  /** Whether its poison was drawn out of it, or who tried that in vain (see `drawVenom`). */
  venomDrawn?: true | readonly string[];
  /** Who drew it through a gate by its name, and whether it has settled what it does about that (see `drawThrough`). */
  drawn?: Drawn;
  /** How many seconds it had been dead before the fight going on, or as time last went by (see `deadSeconds`). */
  deadFor?: number;
  /** Whom one of the party has seen up close in the adventure (see `noteMet`). */
  met?: Met;
  /** Whether nothing is left of it but dust, for one that has died so (see `HitEffect.dusts`). */
  dust?: true;
  /** The rounds it is a statue of ice for yet, till that thaws, for one that has died so (see `HitEffect.freezes`). */
  statue?: number;
  /** Whether it died by losing its head, which not all that raises the dead gives back (see `raises`). */
  headless?: true;
  /**
   * What it is inured to for a day, of which so many `rounds` have gone by (see `bideInured`), or `forGood`, by the name
   * of it and whose it is, a fighter or every creature of an id: it is not done to it again (see `SaveAsked.inures`).
   */
  inured?: readonly { name: string; by: string; forGood?: true; rounds?: number }[];
  /** The sickness it carries and spreads without having it itself, as some that live in sewers do (see `carriesPlague`). */
  carries?: SicknessId;
  /**
   * The spells it has ready in place of others, till its next long rest or for good (see `Readying`, `SpellChange`).
   */
  readied?: readonly Readied[];
  /** The spells it has written into its book besides those it had by its calling (see `Inscribing`). */
  scribed?: readonly string[];
  /** The languages and tools it has been taught by days given to that (see `withLearnt`). */
  learnt?: readonly string[];
  /** Those whose names it has said its book is to hold (see `CreatureTrait.keepsNamed`). */
  named?: readonly string[];
  /** What it may choose anew as things stand, till it goes on or has to fight (see `choicesAfresh`). */
  afresh?: Afresh;
  /** The level it grew from, while what it has chosen since may still be thought better of (see `picksOpen`). */
  grownFrom?: number;
  /** The shape it has been turned into, while it is. */
  form?: FighterForm;
  /** What it is in its own shape, while it is in another. Not kept: it is made again from what it is. */
  unshaped?: Creature;
  /** The shape of its own it has changed into, by its id, while that is not its true one (see `OwnShapes`). */
  shift?: string;
  /** What it is in its true shape, where it has others of its own. Not kept, as `unshaped` is not. */
  unshifted?: Creature;
  /** What it is of itself, while another has the use of its body (see `possess`). Not kept, as `unshaped` is not. */
  unridden?: Creature;
  /** The rounds it has been about, for one that becomes something else, or nothing, in time (see `Creature.sprouts`). */
  lived?: number;
  /**
   * Who has its soul, now that it is dead, and in what of its own (see `Haunting.keepsSoul`): nothing raises it till that
   * is broken, or its keeper dead.
   */
  soulKept?: { readonly by: string; readonly in: string };
  /** Where its soul is, while that is out of its body (see `goIntoJar`). */
  outside?: Outside;
  /** Whose body it is, for one a soul has left, by the id of that one, which it stands for till it is back. */
  leftBy?: string;
  /** What it is in its own body, while its soul is not in that. Not kept, as `unshaped` is not. */
  unhoused?: Creature;
  /** How large it is, for one of two that something larger has split into (see `splitApart`). */
  lessened?: CreatureSize;
  /** The cell its resting place is on, where it matters to it to have one (see `hasRestingPlace`). */
  rests?: number;
  /** For how many rounds it has been out of the water, for one that must be under it every so often (see `dryOut`). */
  dry?: number;
  /** Where its lair is, for one that has more of some things there (see `Creature.lair`); empty where it has none here. */
  lair?: Lair;
  /**
   * How it stands with one that got away with no hit points left: the rounds it has `left` to come to its resting place
   * in, or those it has `lain` there (see `escapeAsMist`).
   */
  escaped?: { left: number; lain?: undefined } | { lain: number; left?: undefined };
  /** The spell it holds for whoever wears the amulet it is bound to (see `storeSpell`). */
  stored?: SpellStored;
  /** What of what it wears and holds has corroded, till that is mended. */
  corroded?: Corroded;
  /**
   * The hit points left to each of the things it has that may be broken, by their names, where any of them is damaged
   * (see `ThingHad`).
   */
  things?: Readonly<Record<string, readonly number[]>>;
  /**
   * What it is at its own size, while something has it larger (see `BoonGiven.grows`). Not kept, as `unshaped` is not.
   */
  ungrown?: Creature;
  /**
   * How many cells across it was till it became as large as it is again, while it may want for room for that (see
   * `makeRoom`).
   */
  outgrew?: number;
  /** Who has just driven it off, and by what, until it has gone (see `HitEffect.drives`). */
  driven?: { from: string; name: string };
  /** The edition of the rules it grew by, while it is larger. Not kept either. */
  grownBy?: RulesEdition;
}

/**
 * How somebody rides another: whom, by its id, where the two of them were last and how far up, and whether that one goes
 * as it is led or as it likes.
 */
export interface Riding {
  readonly on: string;
  readonly at: number;
  readonly up?: number;
  readonly leads?: true;
  /** Whether it has kept its seat already as its mount fell, which lies there yet. */
  readonly kept?: true;
}

/**
 * A turn somebody ridden takes within that of whoever leads it: whose, in what round, and whether it had one of its own
 * in that round before, which is over.
 */
export interface LedTurn {
  readonly by: string;
  readonly round: number;
  readonly again?: true;
}

/** A spell that stays where it was cast. */
export interface StandingSpell {
  /** How many spheres of lightning were put up at once, for one that puts those up (see `settleSpheres`). */
  sparks?: number;
  /** How many feet it has spread since it was put up, and whether it lies on where it is till that is over. */
  spread?: number;
  settled?: true;
  /** How many times what hovers has struck, for one that does so but so often (see `StaysAsked.strikes`). */
  struck?: number;
  spell: string;
  from: string;
  /** The cells it lies on; nothing for one that goes about with its caster. */
  cells?: number[];
  /** The cells of its area that are gone out of it for good, as fog a spell destroys is, wherever it goes. */
  gaps?: number[];
  /** What its caster was within as it put it somewhere, where that was anything (see `Footing.within`). */
  within?: string;
  /** The cell its middle stands on, for an area that moves. */
  centre?: number;
  /** The kind of damage its caster named as it was cast, for one that asks for one (see `Spell.namesHarm`). */
  harm?: DamageKind;
  /** The stages it holds the weather at, for a spell that takes hold of that (see `underSkyHeld`). */
  sky?: SkyStages;
  /** What its caster sees by from its `centre`, for an eye (see `Spell.eye`): darkvision so many feet out, or none. */
  eye?: { dark?: number };
  /**
   * The image of its caster at its `centre`, for a spell that makes one (see `Spell.double`): how many cells it is
   * across, and whether its caster perceives through it now.
   */
  double?: { span: number; senses: boolean };
  /** The cell its caster stood on as it was cast, for what keeps out the spells cast from outside of it. */
  castAt?: number;
  /** The cell a weapon of force hovers at, and how many feet up, where it was sent off the ground (see `isSent`). */
  at?: number;
  up?: number;
  level: number;
  dc: number;
  bonus: number;
  plus: number;
  turns: number;
  held?: boolean;
  /** Whether it stays for good, being no spell any more, that nothing dispels and nobody lets go of (see `settleStone`). */
  forGood?: true;
  /** What its caster settled of the water it rules, where it rules any (see `ruledSpell`). */
  water?: WaterRuled;
  /**
   * How much of the water has run back into a trench a spell held open that does so no more, being so many turns of all
   * those that takes (see `trenchesLeft`).
   */
  refill?: { done: number; of: number };
  /** Whether what it put in its caster's hand is gone, the caster having let go of it (see `Spell.inHand`). */
  letGo?: true;
  /**
   * What sets it off, for a glyph that has not gone off yet, which does nothing till then: a creature it does not spare
   * coming within so many feet of it, or none but one stepping on it (see `inscribe`); and the spell it `keeps` for
   * them, where it is that which it lets loose.
   */
  glyph?: { within: number; keeps?: SpellKept };
  /** Who it has caught this turn. */
  caught?: string[];
  /** Whether it has gone off and does nothing any more (see `StaysAsked.springs`). */
  sprung?: true;
  /**
   * The poison on a trap or caltrops laid down, by what it goes by, that gets into whoever this wounds first (see
   * `envenomLaid`).
   */
  venom?: string;
  /** What is to be added to one damage roll of it, none it has made yet having had it (see `addedOnceBy`). */
  adds?: AddedOnce[];
  /** The hit points it gives back besides till the turn it was cast in is over (see `gentleOf`). */
  gentle?: number;
  /** The round it was cast in, for what its caster may move, or strike with again, only on its later turns. */
  round?: number;
  /** The space it fills, which nobody passes through or stops in. */
  fills?: Footing;
  /** The damage it has dealt in all, for one that is gone after so much. */
  dealt?: number;
  /** The wall it raised, for a spell that raises one. */
  wall?: StandingWall;
  /** The way it opened through what was solid, for a spell that opens one. */
  passage?: Passage;
  /** Those a dome lets go in and out of it, by their ids (see `Spell.dome`). */
  admits?: string[];
  /** Whether a dwelling out of the world is open at its middle to those who cast it and theirs (see `shelterOf`). */
  dwelling?: true;
  /** Whether it keeps the doors on its cells shut to whoever is none of the party (see `BattleGround.bolted`). */
  bolts?: true;
  /** The square it shuts in with force, for a spell that does (see `ShellAsked`). */
  shell?: StandingShell;
  /** The hand it made, whose space is the two cells by two from the one it is `at` (see `HandMade`). */
  hand?: StandingHand;
  /** The hit points left to the container it has a soul in, which is where whoever is in it is (see `placeOfJar`). */
  jar?: { hp: number };
  /** The way a line going out from its caster runs, across and down the board, of a length of one. */
  toward?: Spot;
  /**
   * The point the middle of a wave is at, in cells across and down the board, which it may have gone off (see
   * `WaveAsked`).
   */
  middle?: Spot;
  /** How many of its caster's turns have ended with a wave lower for it. */
  ebbed?: number;
  /** What of it is burning, as webs do, and when that is burnt away: as `fadesAt` counts it. */
  alight?: { cells: number[]; round: number; turn: string }[];
  /** When a strong wind that came over it disperses it: as the turn of whoever's turn it was then begins in a round. */
  fadesAt?: { round: number; turn: string };
  /** The way of its spell's it was cast, where the spell has several. */
  way?: string;
  /** The kinds of creature its caster has it drawn against, for one that draws a circle (see `CircleAsked`). */
  kinds?: CreatureType[];
  /** The kind of damage it deals, and the kind it deals in place of, as bent (see `Bent`) or cast by the evil. */
  turned?: { from: DamageKind; to: DamageKind };
  /** Those it leaves alone besides its caster, told of as it was cast (see `Spell.designates`). */
  spares?: string[];
  /** Whether all it deals is the most its dice can come to (see `overchannels`). */
  most?: true;
  /** Who carries what it was cast on, the spell going about with them. */
  carried?: string;
  /** Whom it marks, for one that goes on to another as that one falls (see `StaysAsked.fallen`). */
  marks?: string;
  /** Whether that one has fallen, and it may be moved. */
  fallen?: true;
  /** Those who have saved against it since it was cast, for one that takes no hold of them again (see `StaysAsked`). */
  saved?: string[];
  /** Whether the fissures of a quake have opened (see `Quake`). */
  opened?: boolean;
  /** Those who know it lies there, for one that does not show (see `Spell.camouflaged`). */
  knownTo?: string[];
  /** Those who have made out that it is but an illusion, for one that is (see `Spell.illusory`). */
  madeOut?: string[];
  /**
   * The cells the lights it put up hover at, for a spell that puts up several (see `Spell.places`), the first its
   * middle.
   */
  points?: number[];
  /**
   * The turns of its caster's that have started with it, the one it was cast on the first, for a spell that does
   * something on each of them (see `Spell.stages`).
   */
  stage?: number;
  /** Whether it has taken over a storm there was as it was cast (see `inStorm`). */
  stormy?: true;
  /** What of it is to go off later, for a spell that leaves something that does (see `Spell.charge`). */
  charge?: StandingCharge;
  /** Whether it is the water a spell froze (see `FreezingAsked`), which bears whoever comes onto it. */
  ice?: true;
  /** Whom a spell that goes on reading minds has to do with (see `workOnMinds`). */
  minds?: MindsReached;
  /** Whether its caster has looked for the auras of what bears magic, by a spell that senses that (see `aurasAbout`). */
  looked?: true;
  /** Whether what it is on is covered with something no light comes through, its light or darkness kept in by that. */
  covered?: true;
}

/**
 * What a spell left to go off later: how many turns of its caster's have ended with it there, the ways its caster bent
 * the spell as it was cast, and whom it would have caught as its caster was asked last whether it is to go off.
 */
export interface StandingCharge {
  grown?: number;
  bends?: readonly Bent[];
  asked?: string;
}

/**
 * A square of the board a spell shut in, by its top left corner and how many cells it is across, with the cells inside
 * of it the force about which is gone, for good (`gaps`) or for as long as its magic is kept off them (`stilled`); and
 * `whom` it was put about and goes with, for one that was put about somebody, who is carried by another (`by`) where
 * one has picked it up.
 */
export interface StandingShell {
  at: number;
  span: number;
  up?: number;
  gaps?: number[];
  stilled?: number[];
  whom?: string;
  by?: string;
}

/**
 * What is left of a hand a spell made: the hit points it has left, how far off the ground it hovers, and whom it goes
 * between its caster and, where it was told to keep one creature off (see `Spell.guards`).
 */
export interface StandingHand {
  hp: number;
  up?: number;
  guards?: string;
}

/** A wall a spell left standing (see `WallAsked`): its own `cells` are where it asks its save, those it harms in. */
export interface StandingWall {
  /** The number it goes by among the walls on the board, which its sections are told apart by. */
  key: number;
  /** The cells it stands on, in the order it runs. */
  cells: number[];
  form: WallForm;
  /** How high it stands, in feet. */
  high: number;
  /** How many feet up off the ground it hangs free, the foot of it that high; none for one on the ground. */
  up?: number;
  /** The cells off its burning side, where those who end a turn are harmed as in it. */
  side?: number[];
  /** What of it may be broken, each with the hit points it has left; one at none is broken, and its cells open. */
  sections?: WallSection[];
  /**
   * Which of its sections stand on the table as blocks of their own, by their places among them, for one that stays for
   * good: such a block is what everybody sees of it, and whoever runs the room may take it away.
   */
  built?: number[];
  /** How many of its layers are broken, from the outside in, for one of layers. */
  broken?: number;
  /** The cells of it that are open for as long as something keeps its magic off them (see `openCells`). */
  stilled?: number[];
  /** Whether it lies flat, in the way of nobody, a floor over whatever drop is under it (see `WallAsked.lies`). */
  flat?: true;
  /**
   * How one lying flat goes down into an open pit as a ramp (see `rampAlong`), no floor over that: how many feet of
   * moving each foot up it takes, and the cell on the brink it goes down from.
   */
  slopes?: { readonly each: 1 | 2; readonly from: number };
  /** Whom besides its caster one of layers lets by, by their ids; everybody of the caster's side where not told. */
  spares?: string[];
}

/**
 * A way a spell opened through walls, a cell wide: its cells from the surface in, what each of them was of itself
 * before it opened (nothing for one a wall stood on), and the walls it goes through, by their numbers. Those still
 * in it when it closes are put out at the open space nearest its `mouth`, the cell before the surface. One opened
 * down through a floor is a cell of that, its own mouth, and so many feet deep (see `openingOf`).
 */
export interface Passage {
  mouth: number;
  cells: number[];
  down?: number;
  was: number[];
  walls: number[];
}

/** A stretch of a wall that may be struck and broken on its own. */
export interface WallSection {
  cells: number[];
  hp: number;
}

/** A fight: the ground, everybody in it, and whose turn it is. */
export interface Battle {
  edition: RulesEdition;
  ground: BattleGround;
  fighters: Fighter[];
  /** Those about who are no part of it, whom nobody turns on and nobody walks over either. */
  about?: readonly Fighter[];
  standing: StandingSpell[];
  /** What spells left to go off later whose spells have ended, and that is to go off now (see `goOff`). */
  bursting?: readonly StandingSpell[];
  /**
   * What spells left that those here have gone out of, and that does nothing to them, but is yet to end (see
   * `seeToAfter`).
   */
  aside?: readonly StandingSpell[];
  /** The traps of the ground, those gone off and those the party knows nothing of with them. */
  snares?: Snare[];
  /** The doors shut fast by a lock, those picked since the board was read with them. */
  locks?: Lock[];
  /** What there is on the floor besides, for the spells that tell of that. */
  floor?: FloorFacts;
  /** What is left of the dead that lie about and are none of the fighters, for what makes them rise (see `remainsAbout`). */
  remains?: readonly Remains[];
  /** The creatures that lie dead off the board, for what there is of their own to be taken from them. */
  carcasses?: readonly Carcass[];
  /** Whether it is night, where the time of the day is known. */
  isNight?: boolean;
  /** How many rounds there are till the next midnight as the fight begins, where the time of the day is known. */
  toMidnight?: number;
  /** What stands loose about the place with no magic to it, for the spells that put life into things. */
  objects?: readonly ObjectAbout[];
  /** How many hit points what stands about the place has lost, by the name each goes by as a target (see `Fixture`). */
  worn?: Readonly<Record<string, number>>;
  /** What the party carries between them that may be used up, by what each thing goes by, and how many of it. */
  pouch?: Record<string, number>;
  /**
   * What the party has with no magic in it, by what each thing goes by, and how many of it (see `gear-held`); nobody
   * has any where nothing is said.
   */
  goods?: Goods;
  /**
   * What the party has to eat and to drink besides whole rations (see `fare`); nobody is seen to eat or drink anything
   * where nothing is said.
   */
  larder?: Larder;
  /** What the place is like that they are in, where that is hard on them (see `climate`). */
  clime?: Clime;
  /** The pace the party goes about at with no fight on (see `paceOf`); none in one. */
  pace?: TravelPace;
  /** The lights of the party that burn on the floor, and those begun; it has none to light where nothing is said. */
  lights?: Lights;
  /** How many pounds each square of thin ice bears that somebody has been on, by the place of it (see `breakThinIce`). */
  iceBears?: Readonly<Record<string, number>>;
  /** The cells the ice has broken on since the board was read, for whoever writes that down to settle. */
  iceBroken?: readonly number[];
  /** How those of what the party carries stand that are not as good as new, by what each goes by, one for each. */
  pouchKept?: Readonly<Record<string, readonly ItemState[]>>;
  /**
   * What each of those here has on them that does nothing to them as things stand, by their names: what they are not
   * attuned to and what nobody knows what it is. What does anything is among what they are (see `Creature.gear`).
   */
  idleGear?: Readonly<Record<string, readonly string[]>>;
  /** What came of what somebody wears or the party carries since it was read, for whoever writes that down to settle. */
  gearCame?: readonly GearCame[];
  /**
   * What one of those here is with some clothes on in place of those of its pack, with all else as it is, and with
   * something magic besides where it takes that up; nothing for one that was not set out by its calling. Told only where
   * whoever read the board has the means to tell it.
   */
  redress?: (fighter: Fighter, clothes: ClothesOver, taken?: string) => Creature | undefined;
  /**
   * The pieces of gold the party carries, out of which what their spells use up is paid; nobody counts them where
   * nothing is said.
   */
  purse?: number;
  /** Whether what drives the mind mad does so by the rules for madness, and not as the spell of it says (see `goMad`). */
  maddens?: true;
  /** Whether what somebody brewed cheaply may be tainted with a sickness (see `drinkTainted`). */
  taints?: true;
  /** Whether it counts for a druid of the older rules which beasts it has met (see `hasSeenBeast`). */
  meets?: true;
  /** Whether no fight is on, so that those who cast take their time about it (see `isCastNow`). */
  leisure?: true;
  /** Whether what casting a spell takes is not asked for, to tell of all somebody might cast (see `isSupplied`). */
  unasked?: true;
  /** Who makes an attack from near at whom now, by their marks, while all that comes of it does (see `sparesLife`). */
  striking?: { readonly by: string; readonly at: string };
  /** The weapons pulled out of the hands of those who held them, lying where they were put. */
  dropped?: DroppedWeapon[];
  round: number;
  /** Whose turn it is. */
  turn: string;
  /**
   * Everybody who acts in the fight, in the order they act in, with those among them who have died and lie on the board
   * no more; the fighters as they stand, where nothing is said.
   */
  order?: readonly string[];
  /** The spell of an id, in the edition the fight is fought by. */
  spellOf: (id: string) => Spell | undefined;
  /**
   * The creatures that may be called up or turned into, in the edition the fight is fought by; none where it has no
   * books at hand.
   */
  bestiary?: Bestiary;
  /** Every spell of that edition, for what casts any of them there is (see `SpellsAction.wishes`); none with no books. */
  book?: readonly Spell[];
  /** Whether somebody who ended a walk on a cell would bring more enemies upon its side, where there are any to. */
  rouses?: (fighter: Fighter, cell: number) => boolean;
  /**
   * Who is asked what they do where the books leave it to them; everybody settles it for themselves where it is not
   * there.
   */
  asking?: Asking;
}

/**
 * What of what a fighter wears and holds has corroded, each by so many: its armour, by the name of that, for it to be
 * none the worse in another; its shield; and its weapons, by the names of the blows struck with them.
 */
export interface Corroded {
  armour?: { of: ArmourName; less: number };
  shield?: number;
  weapons?: Readonly<Record<string, number>>;
}

/** A thing somebody wears or holds that corrodes: a weapon by the name of the blow struck with it. */
export interface Corrodible {
  what: 'armour' | 'shield' | 'weapon';
  item?: string;
}

/** A weapon pulled out of the hands of the one who held it (see `HitEffect.disarms`), lying on the board. */
export interface DroppedWeapon {
  /** Whose it is. */
  who: string;
  /** The name of the attack made with it. */
  name: string;
  /** The cell it lies on. */
  at: number;
  /** The creature it sticks to, which nobody gets it off while it does (see `CreatureTrait.atTouch`). */
  on?: string;
  /** Whether it is of its owner as that one is, and none of the shape it had taken as it fell (see `shed`). */
  own?: true;
}

/** A die that was rolled again: what it was rolled again by, and what it had come up as. */
export interface RolledAgain {
  by: string;
  from: number;
}

/** A die that is no d20 rolled again: of how many sides, and what it came up as then too. */
export interface DieRolledAgain extends RolledAgain {
  sides: number;
  to: number;
}

/** What somebody's roll against a difficulty came to. */
export interface RollShown {
  faces: number[];
  mode: RollMode;
  bonus: number;
  total: number;
  again?: RolledAgain;
  /** The dice that what is laid on somebody adds to the roll or takes from it, which `bonus` counts in. */
  boons?: readonly DiceThrown[];
  /** What was done about it once it had come up, after the first time it was rolled again, in the order it was. */
  aids?: readonly RollAid[];
}

/** One thing done about a roll once it had come up (see `afterTest`). */
export interface RollAid {
  /** The name of what did it, and whose it is, where that is not whoever rolled. */
  by: string;
  who?: string;
  /** What it added to the roll, below nothing where it took that off. */
  adds?: number;
  /** What the die had come up as, where it was rolled again, or `turned` to a 20. */
  from?: number;
  turned?: true;
  /** Of how many sides a die added to the roll is, where that was rolled again, and what it came up as then. */
  die?: { sides: number; to: number };
  /** Whether it made the roll come off whatever it came to, or had it rolled with advantage. */
  comes?: boolean;
  eased?: true;
  /** Whether the charge it takes of a thing stayed in it (see `spareCharges`), or that broke as its last was spent. */
  spared?: boolean;
  breaks?: true;
  /** What the die counted as in place of the lower face it had come up, or what all of the roll did. */
  least?: { die: number } | { total: number };
}

/**
 * How somebody was moved: on foot or on the wing, leaping over what it may not walk on, stepping by magic from one
 * place to another, pushed or pulled, along with whoever it is fastened on, or put out of where it could not stay.
 */
export type MoveHow = 'walk' | 'fly' | 'leap' | 'step' | 'under' | 'pushed' | 'along' | 'out';

/**
 * One thing that happens in a fight, in the order it happens.
 *
 * The rules change the fight as they go and tell of it in these; whoever shows the fight plays them
 * one after another. Where dice came to a thing they are told of with it, the same ones with each thing
 * that one throw of them came to.
 */
export type Beat =
  | { is: 'turn'; who: string; round: number }
  /**
   * Somebody going, or brought, from cell to cell, and how high up over each of those it is, where that changes on the
   * way: a cell comes twice over where it goes straight up or down there.
   */
  | { is: 'walk'; who: string; way: number[]; ups?: number[]; feet: number; how: MoveHow }
  /** A caster's lasting area rolling some feet away from it. */
  | { is: 'drift'; who: string; spell: string; feet: number }
  /** A spell a caster left coming to another of its turns, to do what it does on that one (see `SpellStage`). */
  | { is: 'stage'; who: string; spell: string; turn: number }
  /** The ground splitting open where a spell shakes it, in so many places (see `Quake`). */
  | { is: 'fissures'; who: string; spell: string; count: number }
  /** The rays of a spell a die rolled for one picked to strike it, by their colours (see `SaveAsked.rayTable`). */
  | { is: 'ray'; who: string; colours: LayerColour[] }
  /** A caster turning the line its spell left to run another way. */
  | { is: 'veer'; who: string; spell: string }
  /** A caster moving what its spell left some feet. */
  | { is: 'shift'; who: string; spell: string; feet: number }
  | { is: 'resize'; who: string; spell: string; feet: number }
  /**
   * Somebody grown larger, or as large as it was again, so many cells across; and of what size it is now, where it takes
   * up no more and no fewer of them than before.
   */
  | { is: 'grow'; who: string; span: number; size?: CreatureSize }
  /** So many of the likenesses somebody has about it gone, with how many are left. */
  | { is: 'phantasm'; who: string; count: number; left: number }
  /**
   * The dice thrown for the duplicates a spell made of somebody as an attack comes at them, and whether it goes at one
   * of those instead: any of the dice that comes to the `least` of them or more has it do so.
   */
  | { is: 'mirrored'; who: string; faces: number[]; sides: 6 | 20; least: number; isImage: boolean }
  /** One of those duplicates destroyed, with how many are left. */
  | { is: 'imageLost'; who: string; left: number }
  /** A caster pointing those its spell compels the way they are to move on their next turns, in degrees. */
  | { is: 'steer'; who: string; name: string; heading: number }
  | { is: 'stand'; who: string }
  | { is: 'open'; who: string; cell: number }
  | {
      is: 'use';
      who: string;
      name: string;
      as: 'action' | 'bonus' | 'reaction' | 'legendary' | 'trait';
      targets: string[];
      spell?: string;
      slot?: number;
      /** Whether the spell was cast before, and only what it does comes now. */
      uncast?: true;
      /** Whether the spell is cast as a ritual. */
      ritual?: true;
      /** The one it is cast from the space of, where that is not whoever casts it (see `castThrough`). */
      through?: string;
      cells?: number[];
      area?: EffectArea;
      aim?: number;
      /** The cells of all the places it is put at, for a spell that comes in several (see `Spell.places`). */
      points?: number[];
      types?: DamageKind[];
      /** Whether all it does is put down to go off later, or goes off now (see `Spell.charge`). */
      charge?: 'laid' | 'bursts';
    }
  /**
   * Somebody getting ready to do something as an enemy does what it waits for, by its name, a spell being cast then.
   */
  | { is: 'poise'; who: string; on: PoisedFor; name: string; spell?: string; slot?: number }
  /** Somebody changing places with an ally in the order everybody acts in. */
  | { is: 'swap'; who: string; with: string }
  /** Those of the party who rolled the same acting in another order than they would have, the first of them `who`. */
  | { is: 'tied'; who: string; order: readonly string[] }
  | {
      is: 'attack';
      who: string;
      target: string;
      name: string;
      roll: RollShown;
      ac: number;
      hit: boolean;
      crit: boolean;
      far: boolean;
      types: DamageKind[];
      /** Whether it missed for a wall of wind that turned it aside (see `isTurnedByWind`). */
      isBlown?: boolean;
    }
  | {
      is: 'save';
      who: string;
      name: string;
      ability: Ability;
      dc: number;
      roll: RollShown;
      made: boolean;
      /** Whether it was made by choosing to. */
      chosen?: boolean;
      /** Whether it was an ability check, rolled against a number as a save is, rather than a save. */
      check?: boolean;
      /**
       * The check of who it was a contest with, the number it was rolled against being its total (see `rollContest`).
       */
      contest?: { by: string; roll: RollShown };
    }
  | {
      is: 'hurt';
      who: string;
      by?: string;
      name: string;
      amount: number;
      /** What of it was dealt of each kind, how that was taken, and whether it feeds whoever dealt it. */
      parts: { type: DamageKind; amount: number; as?: TakenAs; feeds?: DamageRoll['feeds'] }[];
      hp: number;
      tempHp: number;
      thrown?: readonly DiceThrown[];
      /** Whether it is hit points lost, and no damage of any kind. */
      loss?: true;
    }
  | {
      /** The most hit points of somebody are fewer. */
      is: 'sapped';
      who: string;
      name: string;
      amount: number;
      maxHp: number;
    }
  /** Somebody went into the space of another it had not noticed, and was taken by surprise. */
  | { is: 'startled'; who: string; by: string }
  /** Somebody aged so many years (see `HitEffect.ages`). */
  | { is: 'ages'; who: string; name: string; years: number }
  | {
      /** Something took some off a score of somebody, which is so much now (see `HitEffect.lowers`). */
      is: 'lowered';
      who: string;
      name: string;
      ability: Ability;
      amount: number;
      score: number;
    }
  | {
      /**
       * Something goes on harming somebody turn after turn from here on (see `Festering`), or does no more: `clings`
       * where it is a creature fastened on that one.
       */
      is: 'festers';
      who: string;
      name: string;
      clings?: true;
      on: boolean;
    }
  | {
      is: 'heal';
      who: string;
      by?: string;
      name: string;
      amount: number;
      hp: number;
      thrown?: readonly DiceThrown[];
    }
  | { is: 'shielded'; who: string; amount: number; tempHp: number; thrown?: readonly DiceThrown[] }
  /** So much taken off what one is dealt at once, by what is on it, with the dice of it (see `BoonGiven.dulls`). */
  | { is: 'dulled'; who: string; name: string; by: number; thrown: readonly DiceThrown[] }
  /**
   * A condition brought on a creature, with how many levels of it that one has then where it goes by levels, or over.
   */
  | { is: 'condition'; who: string; name: string; condition: ConditionName; on: boolean; level?: number }
  | {
      /**
       * Something is laid on somebody that is no condition, or is over: a curse or a disease, where it `ails` that one.
       */
      is: 'boon';
      who: string;
      name: string;
      ails?: Ailment;
      on: boolean;
    }
  /**
   * How a sickness goes on somebody: it `shows`, gets `worse` by as much in all, `eases` to a save of so much, or was
   * `fought` off so often; or that one is `soothed` with so many doses, or `rested` enough to fight it off the better.
   */
  | {
      is: 'sickness';
      who: string;
      name: string;
      stage: 'shows' | 'worse' | 'eases' | 'fought' | 'soothed' | 'rested';
      by?: number;
      thrown?: readonly DiceThrown[];
    }
  /**
   * The party having something to eat and to drink, so many rations and pints of it in all, and how much is left to it;
   * `byWater` where it had all the water it likes, and `short` where there was not enough.
   */
  | {
      is: 'meal';
      who: string;
      food: number;
      water: number;
      leftFood: number;
      leftWater: number;
      byWater?: true;
      short?: true;
    }
  /** Somebody falling into the pull of a face of stone, or getting free of it; or, as it `goes`, going to that. */
  | { is: 'lured'; who: string; name: string; on: boolean; goes?: true }
  /**
   * Somebody driven mad by something of a name: into what, by the face of a hundred that chose it, and for how many
   * minutes or hours, where it is over by itself.
   */
  | { is: 'madness'; who: string; name: string; kind: MadnessKind; of: MadnessId; face?: number; lasts?: number }
  /**
   * A fighter's turn of fortune: `gone` out of the fight, `back` in it, `away` not coming back to it where it was out.
   */
  | { is: 'down' | 'dead' | 'up' | 'steady' | 'gone' | 'back' | 'away'; who: string }
  /** Somebody struck senseless and not dead by a blow from near, with the hit points it is left with. */
  | { is: 'knockedOut'; who: string; by: string; hp: number }
  /** A creature held up off the ground so many feet, or set down on it at nothing. */
  | { is: 'rise'; who: string; up: number }
  /** A creature falling so many feet to the ground, held up by nothing any more. */
  | { is: 'fall'; who: string; feet: number }
  | { is: 'upended'; who: string; name: string; up: number; ceiling?: true }
  | { is: 'tide'; who: string; name: string; way?: string; rise?: number; toward?: CompassWay }
  /**
   * What a spell left to go off later being kept in the hand, thrown somewhere, handed to another (`to`), set down,
   * taken up, or let fall by whoever had it.
   */
  | {
      is: 'charge';
      who: string;
      spell: string;
      does: 'kept' | 'thrown' | 'given' | 'down' | 'taken' | 'falls';
      to?: string;
    }
  /** Somebody covering what a spell of light or darkness is on, baring it again, taking it up, or putting it down. */
  | { is: 'litThing'; who: string; spell: string; does: LitThingDeed['does'] }
  /** What becomes of a light that burns with a flame, in somebody's hand or where it left it. */
  | { is: 'lamp'; who: string; lamp: LampId; does: LampDone }
  /** The water a spell struck freezing over, and whom of those that swam on it the ice has trapped. */
  | { is: 'icesOver'; who: string; spell: string; whom: readonly string[] }
  /** Somebody getting on the back of another, which it leads or lets go as that likes. */
  | { is: 'mounts'; who: string; on: string; way: number[]; leads?: true }
  /** Somebody taking the lead of the creature it rides, or letting that go as it likes from then on. */
  | { is: 'reins'; who: string; on: string; leads: boolean }
  /**
   * Somebody coming off its mount: getting down, thrown, landing on its feet as that falls, or left where it is as one of
   * the two is moved.
   */
  | { is: 'dismounts'; who: string; from: string; way: number[]; how: 'down' | 'thrown' | 'feet' | 'parted' }
  /** Thin ice breaking under those on it, who are in the water under it then. */
  | { is: 'iceBreaks'; who: string; whom: readonly string[] }
  /** Somebody taken inside of a creature by what that did, one that is `clear` all through at that. */
  | { is: 'swallowed'; who: string; by: string; name: string; clear?: true }
  /** Somebody coming out of the creature it was inside of: thrown up, on its own feet out of a dead one, or loose. */
  | { is: 'comesOut'; who: string; by: string; how: 'thrownUp' | 'crawled' | 'loose' }
  /** Somebody rolling whether something of a name has it out on the ethereal plane for a while, on so much or more. */
  | { is: 'flickers'; who: string; name: string; face: number; die: number; least: number }
  /** Somebody going over to the ethereal plane by something of a name, or coming `back` from there. */
  | { is: 'crosses'; who: string; name: string; back?: true }
  /** Somebody going through a gate a spell opened to another plane. */
  | { is: 'beyond'; who: string; spell: string }
  /** Force a spell puts up shutting in some, or nobody; and somebody not getting out of it by teleporting. */
  | { is: 'shuts'; who: string; spell: string; whom: string[] }
  | { is: 'pent'; who: string; spell: string; out?: true }
  /**
   * Somebody unmaking what is no creature: what a `spell` left, or `part` of it; a `thing` by the name it goes by as a
   * target; or what stood on some cells of the ground.
   */
  | { is: 'unmade'; who: string; spell?: string; part?: true; thing?: string; cells?: number[] }
  /** Somebody dead being nothing but dust. */
  | { is: 'dusts'; who: string }
  /** Somebody dead standing there as a statue of ice. */
  | { is: 'freezes'; who: string }
  /** The ice somebody dead was a statue of being gone. */
  | { is: 'thaws'; who: string }
  /** Somebody takes a spell in with what they wear or hold as it is cast, which cancels it (see `absorbedBy`). */
  | { is: 'absorbsSpell'; who: string; name: string; spell: string; level: number }
  /** The body of somebody (`target`) dead is taken up into whoever killed it. */
  | { is: 'absorbs'; who: string; target: string }
  /** The hand of a spell of somebody’s going between that one and `whom`, or whoever is beyond it. */
  | { is: 'guards'; who: string; spell: string; whom?: string }
  /** Somebody goes into the ground, or comes up out of it. */
  | { is: 'burrows'; who: string; back?: true }
  /**
   * A soul out of its body: as it `leaves` that, which goes by an id of its own meanwhile; as it `takes` the `body` of
   * another, `returns` to the container out of that, or `doffs` what that has on that hampers it, which is `off`; as
   * what it was in `breaks`; and as it is `home` in what it left.
   */
  | {
      is: 'soul';
      who: string;
      does: 'leaves' | 'takes' | 'back' | 'returns' | 'home' | 'breaks' | 'doffs';
      body?: string;
      off?: readonly WornApart[];
    }
  /** Somebody putting an end to a spell of its own before its time. */
  | { is: 'dismisses'; who: string; spell: string }
  /** Somebody making so many feet of the way out of a dead creature it is inside of, with as many `left`. */
  | { is: 'crawls'; who: string; by: string; feet: number; left: number }
  /**
   * A creature climbing so many feet up out of a pit, with as many `left` to the brink, or `leaps` out of it; or
   * `down` into one, with as many left to the floor of that.
   */
  | { is: 'climb'; who: string; feet: number; left: number; leaps?: true; down?: true }
  /** Somebody leaping so many feet straight up for a blow to reach one held up there. */
  | { is: 'leapsUp'; who: string; feet: number }
  /** A creature putting a weapon away for a hand to be free, or taking it in hand again, and which where that is told. */
  | { is: 'stow'; who: string; draws?: boolean; name?: string }
  /** Somebody handing so many berries over to another, or taking up those in the hand of one that is down. */
  | { is: 'berries'; does: 'gives' | 'takes'; who: string; to: string; count: number }
  /**
   * A weapon out of a creature's hands and on a cell, `lost` where it fell into a drop, or `gone` where it was of a
   * spell and vanished as the creature let go of it.
   */
  | { is: 'disarmed'; who: string; name: string; at: number; lost?: boolean; gone?: boolean }
  /**
   * What somebody wears or holds the worse by one more for what `name` tells, `less` in all, or `ruined`; `unsure`
   * where nobody knows what it is made of, or whether magic is in it, as of a character of somebody's own.
   */
  | ({ is: 'corrode'; who: string; name: string; less: number; ruined?: true; unsure?: true } & Corrodible)
  /** What of somebody's had corroded made as good as new by one who can. */
  | ({ is: 'mend'; who: string; whom: string; name: string } & Corrodible)
  /** A weapon that hit a creature staying stuck to it, out of the hands of whoever struck with it. */
  | { is: 'sticks'; who: string; name: string; on: string }
  /**
   * All a creature goes about with falling off it as it takes a shape, or a shield alone that hovered about it, and its
   * putting that on again.
   */
  | { is: 'sheds'; who: string; what?: 'shield' }
  | { is: 'dresses'; who: string }
  /** A creature picking up a weapon of its own that it lost hold of. */
  | { is: 'pickUp'; who: string; name: string }
  /** The die that settled what something did as it was used, and what came of it by the table of that. */
  | { is: 'wonder'; who: string; name: string; sides: number; face: number; came: string }
  /** The d100 for whether a thing broke by being used, and how often in a hundred it does. */
  | { is: 'risks'; who: string; name: string; face: number; chance: number; isBroken?: true }
  /** The charges a cube of force lost by some magic coming at its barrier, and whether that is down for want of any. */
  | { is: 'wearsAway'; who: string; name: string; count: number; isOver?: boolean }
  /** The d20 for a helm set with gems whose wearer was burnt by a spell, and how many beams' worth it went up in. */
  | { is: 'flares'; who: string; name: string; face: number; count?: number }
  /** A sword that hovered back in the hand of whoever tossed it, or on the floor for want of one free or of a way. */
  | { is: 'comesToHand'; who: string; name: string; falls?: boolean }
  /** What a creature found again of what it shot, how many of each by what it is counted by (see `gatherUp`). */
  | { is: 'gathers'; who: string; found: Readonly<Record<string, number>> }
  /** A death save, with how it was thrown and whether it was made; or one failed for harm taken, thrown for none. */
  | { is: 'deathSave'; who: string; saved: number; failed: number; roll?: RollShown; made: boolean }
  | { is: 'recharge'; who: string; name: string; face: number; ready: boolean }
  /** The die thrown for the charges just taken out of a thing, and whether they stayed in it by it. */
  | { is: 'spares'; who: string; name: string; face: number; isSpared: boolean }
  /** What came back to something magic with the time gone by, and how much there is in it now. */
  | { is: 'refills'; who: string; name: string; of: 'charges' | 'uses' | 'minutes'; count: number; left: number }
  /** The d20 for the last charge of something: what it is with that, or how many charges it has back. */
  | { is: 'empties'; who: string; name: string; face: number; breaks?: string; count?: number }
  /** Something somebody has being gone, nothing magic any more, or something else (see `GearCame`). */
  | { is: 'broken'; who: string; name: string; as: string }
  /** Somebody going berserk, or not by the die it rolled for it, or by a `name` that has it do so; or getting over it. */
  | { is: 'berserk'; who: string; on: boolean; face?: number; name?: string }
  /** The magic on somebody and of what it wears and wields stilled, or at work again (see `Fighter.stilled`). */
  | { is: 'still'; who: string; on: boolean }
  /** Somebody berserk striking at things, there being no creature near enough to it. */
  | { is: 'smash'; who: string }
  /**
   * Somebody trying to hide: in sight of an enemy, where nothing is rolled, or by a check that may come to too little.
   */
  | { is: 'hide'; who: string; total: number; roll?: RollShown; dc?: number; failed?: 'seen' | 'short' }
  /** A creature looking about for whoever goes unseen, with those it finds; or thinking over what lies there `by` a skill. */
  | { is: 'search'; who: string; by?: Pored; roll: RollShown; found: string[] }
  | { is: 'lose'; who: string; spell: string }
  /** What a spell left going, as it has done all it may. */
  | { is: 'fade'; who: string; spell: string }
  /** Somebody called up beginning to fade as the spell that called it ends, gone after so many turns more. */
  | { is: 'fades'; who: string; name: string; turns: number }
  | { is: 'outlasts'; who: string; spell: string }
  /** Lights a spell put up going out, so many of them, as they come to be beyond its range of its caster. */
  | { is: 'wink'; who: string; spell: string; out: number }
  /** What a spell left of gas or vapour dispersed by a strong wind, the spell ending with it. */
  | { is: 'blown'; who: string; spell: string }
  /** What a creature left of ink dispersed by water that runs there. */
  | { is: 'washed'; who: string; spell: string }
  /** A spell of light or darkness ended by another, `by` that one's name, as their areas overlap. */
  | { is: 'quench'; who: string; spell: string; by: string }
  /** The outermost layer of a wall of layers broken by something done that is no harm, by its name as a target. */
  | { is: 'peel'; who: string; by?: string; name: string; layer: LayerColour }
  /**
   * A section of a wall a spell left taking harm, by its name as a target: what is left of it, and whether it broke;
   * for a wall of layers, the layer it struck, whether that broke, and how many are left.
   */
  | {
      is: 'struck';
      who: string;
      by?: string;
      name: string;
      amount: number;
      parts: { type: DamageKind; amount: number; as?: TakenAs }[];
      hp: number;
      broken: boolean;
      layer?: LayerColour;
      thrown?: readonly DiceThrown[];
    }
  /**
   * So many of what a creature has that may be broken whole again, as they grow back or it makes them so (see
   * `ThingHad`).
   */
  | { is: 'thingBack'; who: string; name: string; count: number }
  /** One called up turns out to heed nobody (see `SummonAsked.unruly`). */
  | { is: 'unruly'; who: string }
  /** Webs a `spell` of somebody left catching fire on some cells; or a thing doing so, by its name as a target. */
  | { is: 'alight'; who: string; spell?: string; cells: number[] }
  /** A trap going off under somebody: where it comes from, and the cells it strikes. */
  | { is: 'sprung'; who: string; name: string; at: number; cells: number[] }
  /** Something dreadful that is no trap showing itself at a cell to all who see it, or to whoever touched it. */
  | { is: 'beholds'; who: string; name: string; at: number; whom: readonly string[] }
  /** Somebody noticing a trap before it goes off, by what of it, where that is told. */
  | { is: 'spotted'; who: string; name: string; cells: number[]; clues?: readonly SnareClueId[] }
  /** Somebody making out that what a spell left is but an illusion (see `Spell.illusory`). */
  | { is: 'madeOut'; who: string; spell: string }
  /** One seeing through what has another look like somebody else, `whom` that is on (see `BoonGiven.disguised`). */
  | { is: 'seenThrough'; who: string; whom: string; name: string }
  /** Somebody seeing to a trap `by` one way of doing so, with the roll where that takes one. */
  | { is: 'disarm'; who: string; name: string; by?: SnareStopId; dc?: number; roll?: RollShown; made: boolean }
  /**
   * The stone of a trap rolling along a way, by the upper left of the cells it takes up, till a wall `stops` it; or
   * coming down where that is one cell, with what it rolled for its place in the order of the fight. `who` is the id
   * of the trap it is of.
   */
  | { is: 'rolls'; who: string; name: string; way: number[]; span: number; stops?: true; initiative?: number }
  /** Somebody finds the way for a party that travels, or something to eat, for how many days, or does not. */
  | { is: 'travels'; who: string; name: string; dc: number; roll: RollShown; made: boolean; food?: number }
  /** Somebody trying to pick the lock of the door on some cells. */
  | { is: 'unlock'; who: string; dc: number; roll: RollShown; made: boolean; cells: number[] }
  /** Somebody trying to take something out of the pocket of another (see `pickPocket`). */
  | { is: 'picksPocket'; who: string; whom: string; dc: number; roll: RollShown; made: boolean }
  /**
   * Somebody trying to burst something of the place open by strength, which breaks it where the check is made; or, with
   * no fight on, striking at it for so many `rounds` (see `batter`).
   */
  | { is: 'burst'; who: string; thing: string; dc?: number; roll?: RollShown; rounds?: number; made: boolean }
  /** Somebody calling another up by a spell, which comes into the fight where it stands. */
  | {
      is: 'summon';
      who: string;
      as: string;
      called: CalledUp;
      /** What the books call it. */
      name: string;
      at: number;
      spell: string;
      initiative: number;
      /** How large it is and how many hit points it has, where that is less than the books have it. */
      less?: { size: CreatureSize; hp: number };
      /** The hit points it has left of its own, where it was hurt before it was sent off and comes back so. */
      left?: number;
      /** What is left of the dead it rises out of, by what that goes by, and whether it is the body that does. */
      rises?: { from: string; as: 'body' | 'spirit' };
      /** The thing of the place life is put into for it, by what that goes by (see `ObjectAbout`). */
      thing?: string;
      /** Whether it rises by itself out of one killed some time before, by what has those it kills do so. */
      wakes?: true;
      /** Whether that is the one killed, come back to life by itself. */
      itself?: true;
      /** Whether it comes under nobody and as nobody's friend, `who` being no more than what it comes out of. */
      wild?: true;
      /** Whether it was drawn through a gate by its name, so that nobody has any power over it (see `drawThrough`). */
      drawn?: true;
    }
  /**
   * Somebody split in two by what it does, itself one of them and the other coming into the fight as one called up
   * does, each with so many hit points and of a size.
   */
  | { is: 'splits'; who: string; as: string; name: string; size: CreatureSize; hp: number }
  /**
   * Somebody learning how another feels, by what it does, and of what alignment that one is where it learns that too.
   */
  | { is: 'reads'; who: string; by: string; name: string; alignment?: string }
  /** One dead, by its mark, kept from ever coming back to life by itself by a spell cast on what is left of it. */
  | { is: 'laidToRest'; who: string; by: string; name: string }
  /** One that has stayed about for as long as it does throwing for what becomes of it, and what it turns into. */
  | { is: 'sprouts'; who: string; name: string; die: number; face: number; into?: string }
  /** The soul of somebody dead caught by another, in what that has of a `name`, or let go of again. */
  | { is: 'soulKept'; who: string; by: string; name: string; on: boolean }
  /** Somebody haunted in its sleep by another, so that it has no good of its rest. */
  | { is: 'haunted'; who: string; by: string; name: string }
  /** Somebody calling others who are so many rounds in coming. */
  | { is: 'coming'; who: string; spell: string; creature: string; name: string; count: number; rounds: number }
  /**
   * One called up going, as the spell it was called by ends or it drops; or `off` for a while (see `Pocketed`). One that
   * was a thing `leaves` that where it was, with the harm that has come to, and whether it is broken by it.
   */
  | { is: 'vanish'; who: string; off?: true; leaves?: { harm: number; isBroken?: true } }
  /** One called up turning on the side of the one who called it. */
  | { is: 'turnOn'; who: string }
  /** One drawn through a gate settling what it does about whoever did that, and whether it changes sides by that. */
  | { is: 'gated'; who: string; by: string; does: DrawnDoes; turns?: true }
  /** One whose wits are scattered rolling its d10 as its turn starts, and what the face has it do. */
  | { is: 'addled'; who: string; name: string; die: number; face: number; does: 'wander' | 'still' | 'strike' | 'free' }
  /** The die rolled for a spell its caster casts slowly, and whether the spell comes now, later or never. */
  | { is: 'slowCast'; who: string; spell: string; face: number; sides: number; comes: 'now' | 'later' | 'never' }
  /** A turn spent on casting a spell that takes longer than one, and how many it takes after that. */
  | { is: 'chant'; who: string; spell: string; left: number }
  /** The kinds of creature a circle was drawn against, and whether it holds them in (see `CircleAsked`). */
  | { is: 'circles'; who: string; spell: string; kinds: readonly CreatureType[]; holds?: true; harms?: true }
  /** A spell begun on the caster's turn before taking effect, or wasted. */
  | { is: 'finish'; who: string; spell: string; wasted?: boolean }
  /** One frightened into fleeing as its turn starts, from whoever frightened it, by what. */
  | { is: 'flee'; who: string; from: string; name: string; place?: true }
  /** Somebody made to go off with its reaction by something done to it (see `HitEffect.drives`). */
  | { is: 'driven'; who: string; from: string; name: string }
  /** One a spell compels moving the way its caster pointed, in degrees, as its turn bids. */
  | { is: 'compelled'; who: string; from: string; name: string; heading: number }
  /**
   * One obeying the word a spell commands it with as its turn starts, `from` whoever spoke it; or, by the older rules,
   * the spell `lost` on it as it cannot.
   */
  | { is: 'obey'; who: string; from: string; name: string; word: Command; lost?: boolean }
  /**
   * One telling another in its power, by what is so `name`d, what to do: to strike somebody, `at`, to go somewhere or
   * to look after itself; or taking total control of it.
   */
  | { is: 'order'; who: string; to: string; name: string; does: OrderSort; at?: string }
  /** Somebody saying to another in words what that one is to do, by what has it do it (see `BoonGiven.worded`). */
  | { is: 'said'; who: string; to: string; name: string; words: string; ends?: true }
  /** One who wavers for what is on it as its turn starts, and what that has it do with its action. */
  | { is: 'waver'; who: string; name: string; does: 'nothing' | 'dodge' }
  /** One getting back what was taken of its most hit points, by what gives it back. */
  | { is: 'restored'; who: string; name: string; amount: number }
  /** The curse of something letting go of whoever has it, who is attuned to it no more (see `looseCurse`). */
  | { is: 'uncursed'; who: string; name: string }
  /** A spell somebody casts bent one of the ways it has learnt, by the name of that (see `mayBend`). */
  | { is: 'bends'; who: string; name: string; spell: string }
  /** So many uses of what is counted by a name given back to somebody by a feature, or a slot of a level it gained. */
  | { is: 'regains'; who: string; name: string; pool?: string; count?: number; slot?: number }
  /** Somebody rolling one of the dice it threw again, right as it had come up (see `rolledInspired`). */
  | ({ is: 'rerolls'; who: string } & DieRolledAgain)
  /** Somebody feeling for creatures of some kinds, and of which of them there is anybody about. */
  | {
      is: 'feels';
      who: string;
      name: string;
      for: readonly CreatureType[];
      found: readonly CreatureType[];
      later?: true;
    }
  /** What a spell somebody casts has told it (see `tellOf`). */
  | { is: 'learns'; who: string; name: string; learnt: Learnt }
  /** A spell somebody casts making a sound so loud that it is heard so many feet off, from a cell (see `soundOf`). */
  | { is: 'booms'; who: string; name: string; at: number; feet: number }
  /** What stood or lay loose being pushed about by something somebody does (see `shoveLoose`). */
  | { is: 'shoves'; who: string; name: string; things: readonly Shoved[] }
  /** Somebody has what a short rest gives by a spell (see `Spell.rests`). */
  | { is: 'rests'; who: string; name: string }
  /** What a spell of use outside of a fight has done to a door or a wall, or where it has taken somebody. */
  | { is: 'works'; who: string; name: string; wrought: Wrought }
  /** Somebody calling on its god, and whether it was heard: what its d100 came to, where it rolled one, and what on. */
  | { is: 'calls'; who: string; name: string; made: boolean; days: number; face?: number; of?: number }
  /** How many long rests it takes till something somebody did may be done again, as thrown for. */
  | { is: 'awaits'; who: string; name: string; rests: number; thrown: DiceThrown }
  /** Somebody has a spell ready in place of another it had, till its next long rest. */
  | { is: 'readied'; who: string; spell: string; instead: string; stays?: true }
  /** A spell somebody copied off a scroll into its book, or failed to. */
  | { is: 'scribes'; who: string; spell: string; made: boolean }
  /** What one has failed to shake off as often as it might go on for all its time, no more to be saved against. */
  | { is: 'settled'; who: string; name: string }
  /** One who would regain hit points regaining none, for what is on it. */
  | { is: 'unhealed'; who: string; name: string }
  /** One kept on its feet with a hit point left by something of its own, against harm that would bring it down. */
  | { is: 'endures'; who: string; name: string; hp: number }
  /**
   * One a spell does nothing to; and where its hide turned the spell aside, the face of the d6 thrown for that, and
   * whom it was sent back at, where it was; or by what it wears it turned the spell back, and at whom.
   */
  | {
      is: 'unmoved';
      who: string;
      name: string;
      hide?: { face: number; to?: string };
      turned?: { by: string; to: string };
    }
  /** One making a save it never fails, with no roll. */
  | { is: 'saveSure'; who: string; name: string; ability: Ability }
  /** One letting a save fail of its own accord, with no roll; and one that lets all of them fail for now, or no more. */
  | { is: 'yields'; who: string; name: string; ability: Ability }
  | { is: 'resists'; who: string; not: boolean }
  /** One urged by another to leave the fight, or to stay and fight no more, and whether it heeds that. */
  | { is: 'urged'; who: string; by: string; to: 'leave' | 'stop'; heeds: boolean }
  /** Heads or limbs of a creature gone or grown, how many of them, and of heads how many it has now. */
  | { is: 'headLost' | 'headsGrown' | 'limbLost' | 'limbsGrown'; who: string; count: number; left?: number }
  /** The orb of a spell leaping on from one it struck to another. */
  | { is: 'leap'; who: string; from: string; name: string }
  /** One drawn to another going to it as its turn starts (see `ConditionGiven.draws`). */
  | { is: 'drawn'; who: string; from: string; name: string }
  /** One coming to fight for the side of another whose will has taken its own, or coming back to its own. */
  | { is: 'sway'; who: string; by: string; on: boolean; turned?: true }
  /**
   * A spell cast into a guardian for it to hold, or a guardian having been told to cast the one it holds, or being
   * about to as what it was to cast it at has come to pass (see `storeSpell`).
   */
  | {
      is: 'stores';
      who: string;
      at: string;
      spell: string;
      level: number;
      as: 'kept' | 'ordered' | 'due';
      /** The thing it is cast into, where it is one and no guardian. */
      in?: string;
    }
  /** One's pact weapon coming to its hand, being bound to it, or no more, or being gone; by what blows with it go by. */
  | { is: 'bonds'; who: string; name: string; as: 'made' | 'bound' | 'broken' | 'gone' }
  /** One going into the body of somebody and having the use of it, or coming out of it again. */
  | { is: 'possess'; who: string; by: string; name: string; on: boolean }
  /**
   * One brought down getting away in place of falling, coming to its resting place, or not coming to it in time (see
   * `escapeAsMist`).
   */
  | { is: 'escapes'; who: string; name: string; as: 'away' | 'home' | 'late' }
  /**
   * Somebody taking another shape by what something does, the creature of `into`, which the books call
   * `called`, or taking back its own where `into` is nothing.
   */
  | { is: 'shape'; who: string; name: string; into: string | null; by?: string; called?: string }
  /**
   * Somebody changing into another shape of its own, by the id of that (see `OwnShapes`), which takes up so many cells;
   * `quiet` where it is told already by how it comes to be in that.
   */
  | { is: 'changes'; who: string; into: string; span: number; quiet?: true };

/** The fighter of an id. */
export function fighterOf(battle: Battle, id: string): Fighter | undefined {
  return battle.fighters.find((one) => one.id === id);
}

/** Nothing done yet. */
export function freshTurn(): TurnSpent {
  return { feet: 0, dashed: 0, walks: 0 };
}

/**
 * A creature coming into a fight at a cell, whole and with everything to spend: in the shape of its own it is met in,
 * where it has several, or in that of the id given (see `OwnShapes`).
 */
export function fighterFrom(
  id: string,
  side: BattleSide,
  creature: Creature,
  at: number,
  span: number,
  initiative = creature.initiative + 10,
  shift = shapeMetIn(creature)
): Fighter {
  const own = shift === TRUE_SHAPE ? undefined : shift;
  const now = inOwnShape(creature, own);
  return {
    id,
    side,
    creature: now,
    at,
    span: now === creature ? span : CELLS_OF_SIZE[now.size],
    ...(creature.shifts ? { unshifted: creature } : {}),
    ...(own === undefined ? {} : { shift: own }),
    hp: creature.hp,
    maxHp: creature.hp,
    tempHp: 0,
    initiative,
    effects: [],
    spent: freshTurn(),
    used: {},
  };
}

/**
 * Whether a creature has a word among its tags as it is now: in another shape, among the tags of that, and with none of
 * those that go with armour or a shield that is ruined.
 */
export function isTagged(fighter: Fighter, tag: string): boolean {
  return fighter.creature.tags?.includes(tag) === true && !isTagRuined(fighter, tag);
}

/** Whether a creature moves along something in its own turn as over the ground (see `CreatureTrait.crosses`). */
export function runsAlong({ turn }: Battle, { id, creature }: Fighter, what: 'liquid' | 'wall'): boolean {
  return turn === id && creature.traits?.some(({ crosses }) => crosses?.includes(what)) === true;
}

/** Whether somebody is about at all, up or down: neither dead nor out of this world. */
export function isHere({ dead, gone }: Pick<Fighter, 'dead' | 'gone'>): boolean {
  return !dead && !gone;
}

/** Whether a fighter is still up and in the fight. */
export function isUp(fighter: Fighter): boolean {
  return !fighter.dead && !fighter.gone && fighter.hp > 0;
}

/** Conditions that keep a creature from doing anything, each of them bringing incapacitation with it. */
const HELPLESS: readonly ConditionName[] = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'];

/** Whether an effect lays a condition on the one it is on, by itself or among what else it does. */
export function laysCondition(one: EffectOn, condition: ConditionName): boolean {
  return one.condition === condition || (one.boon?.conditions?.includes(condition) ?? false);
}

/** Whether a creature has a condition, whatever brought it, or by its nature, as one that nobody ever sees. */
export function hasCondition(fighter: Fighter, condition: ConditionName): boolean {
  for (const one of fighter.effects) if (laysCondition(one, condition)) return true;
  for (const { boon } of traitBoonsOf(fighter.creature)) if (boon.conditions?.includes(condition)) return true;
  return false;
}

/** Whether a creature can act and react. */
export function canAct(fighter: Fighter): boolean {
  return isAble(fighter) && !fighter.idle;
}

/** Whether a creature is up and nothing makes it helpless, be it one that only ever goes along with another. */
export function isAble(fighter: Fighter): boolean {
  return isUp(fighter) && !fighter.effects.some(makesHelpless);
}

/** Whether a creature is up, nothing makes it helpless, and it does as it would and not as another has it. */
export function isItsOwn(fighter: Fighter): boolean {
  return isAble(fighter) && fighter.home === undefined;
}

/** Whether a creature may put its hand to what is there on the ground, as one on the ethereal plane may not. */
export function mayTouch(fighter: Fighter): boolean {
  return isItsOwn(fighter) && !isEthereal(fighter);
}

/** Whether an effect keeps the one it is on from doing anything. */
export function makesHelpless({ condition, boon }: EffectOn): boolean {
  if (condition !== undefined && HELPLESS.includes(condition)) return true;
  return boon?.conditions?.some((one) => HELPLESS.includes(one)) === true;
}

/**
 * How many rounds what keeps a creature from being its own (see `isItsOwn`) has left, whether it makes it helpless or
 * has it do as another would; none for one nothing does, and no end where that has none.
 */
export function roundsTillItsOwn({ effects }: Fighter): number {
  const left = ({ turns, while: under, name, from }: EffectOn): number => {
    const tie = under && effects.find((one) => one.condition === under && one.name === name && one.from === from);
    return Math.min(turns ?? Infinity, tie ? left(tie) : Infinity);
  };
  return Math.max(0, ...effects.filter((one) => one.sways || makesHelpless(one)).map(left));
}

/**
 * Whether a creature may take a reaction now: one that can act, has taken none since its turn began, and is kept from
 * reactions by nothing on it, as what bars it them, its wits scattered by a spell, or its being turned are.
 */
export function canReact(fighter: Fighter): boolean {
  const master = leashOf(fighter);
  return !fighter.reacted && mayReact(fighter) && (!master || canReact(master));
}

/**
 * Whoever has to take their own reaction for one in their power to take one: anybody with total control of it, and by
 * the newer rules anybody who has it do as they tell it.
 */
function leashOf({ master, effects }: Fighter): Fighter | undefined {
  const isLeashed = effects.some(({ sways, commanded, boon }) => (sways && commanded === 'inTurn') || boon?.gripped);
  return isLeashed ? master : undefined;
}

/** Has a creature take its reaction, and whoever has it in their power as well where that takes theirs too. */
export function takeReaction(fighter: Fighter): void {
  fighter.reacted = true;
  const master = leashOf(fighter);
  if (master) master.reacted = true;
}

/** Whether nothing keeps a creature from reactions, be there one left to it or not. */
function mayReact(fighter: Fighter): boolean {
  return (
    canAct(fighter) &&
    !fighter.frozen &&
    !fighter.effects.some((one) => one.flees === 'turned' || one.boon?.noReactions || one.boon?.addled === true)
  );
}

/**
 * Whether a creature may take a reaction now that is an opportunity attack: with the one everybody has, or with one of
 * those a creature of several heads has for that alone, one for each head beyond the first; one driven off by fear never
 * may (see `Flight`).
 */
export function canSnap(fighter: Fighter): boolean {
  const master = leashOf(fighter);
  if (fighter.effects.some(({ flees }) => flees === 'driven')) return false;
  return canReact(fighter) || (mayReact(fighter) && snapsLeft(fighter) > 0 && (!master || canReact(master)));
}

/** Has a creature take a reaction that is an opportunity attack: one it has for that alone first. */
export function snap(fighter: Fighter): void {
  if (snapsLeft(fighter) < 1) return takeReaction(fighter);
  fighter.snapped = (fighter.snapped ?? 0) + 1;
  const master = leashOf(fighter);
  if (master) master.reacted = true;
}

function snapsLeft(fighter: Fighter): number {
  const isHeaded = fighter.creature.traits?.some(({ does }) => does === 'reactiveHeads');
  return isHeaded ? headsLeft(fighter) - 1 - (fighter.snapped ?? 0) : 0;
}

/** Whether a fighter lies dying or steady, and may still be brought back up. */
export function isDown(fighter: Fighter): boolean {
  return !fighter.dead && !fighter.gone && fighter.hp <= 0 && !fighter.escaped;
}

/** Whether a fighter is a creature still, up or lying dying or steady, for what takes hold of any creature. */
export function isStillCreature(fighter: Fighter): boolean {
  return isUp(fighter) || isDown(fighter);
}

/**
 * Whether a creature does not die of having no hit points left till a turn of it begins (see `CreatureTrait.undying`).
 */
export function isUndying({ creature }: Fighter): boolean {
  return creature.traits?.some(({ undying }) => undying) === true;
}

/**
 * Whether a creature is up, and not knocked out (see `isKnockedOut`), or lies there with no hit points left and rises
 * again unless something keeps it from it, as in its resting place too (see `Fighter.escaped`).
 */
export function isUnbeaten(fighter: Fighter): boolean {
  if (fighter.escaped?.lain !== undefined) return !fighter.dead && !fighter.gone;
  return (isUp(fighter) && !isKnockedOut(fighter)) || (isDown(fighter) && isUndying(fighter));
}

/** How many heads a creature of several has left (see `CreatureTrait.heads`), and one any other. */
export function headsLeft({ creature, heads }: Fighter): number {
  if (heads?.of === creature.id) return heads.left;
  return creature.traits?.find((one) => one.heads)?.heads?.many ?? 1;
}

/**
 * The ground with what the spells left stand on marked: the spaces they fill made solid, so that nobody passes
 * through them or stops there, and their walls what each wall is; the ways they opened open, through the
 * ground and through the walls they went through as they did; and the force there that shuts any of it in.
 */
export function groundFilledBy(
  ground: BattleGround,
  standing: readonly StandingSpell[],
  spellOf: Battle['spellOf']
): BattleGround {
  const ways = passagesOf(standing);
  const marks = marksOf(ground, standing, spellOf, ways);
  const shells = shellsOf(standing, spellOf);
  const raised = raisedOf(ground, standing, spellOf);
  const bolted = standing.flatMap(({ bolts, cells = [] }) => (bolts ? cells : []));
  const smooth = standing.flatMap((one) => (spellLeft(spellOf, one)?.smooths ? (one.cells ?? []) : []));
  const all = [marks.size, ways.length, shells.length, raised.length, bolted.length, smooth.length];
  if (all.every((many) => many < 1)) return ground;
  const cells = ground.cells.slice();
  for (const [cell, bits] of marks) cells[cell] = (cells[cell] | bits) & ~(bits & GROUND.lidded ? GROUND.gap : 0);
  for (const way of ways) way.cells.forEach((cell, nth) => (cells[cell] &= ~way.was[nth]));
  for (const cell of smooth) cells[cell] &= ~GROUND.rough;
  return {
    ...ground,
    cells,
    ...(shells.length > 0 ? { shells: [...(ground.shells ?? []), ...shells] } : {}),
    ...(raised.length > 0 ? { raised: [...(ground.raised ?? []), ...raised] } : {}),
    ...(bolted.length > 0 ? { bolted: new Set(bolted) } : {}),
  };
}

/**
 * The upright walls some spells left and those that hang up off the ground, each by how high it stands and what it makes
 * of the cells it stands on that they were not of themselves.
 */
function raisedOf(
  { grid, cells }: BattleGround,
  standing: readonly StandingSpell[],
  spellOf: Battle['spellOf']
): RaisedWall[] {
  return standing.flatMap((one): RaisedWall[] => {
    const { wall } = one;
    const asked = wall && spellLeft(spellOf, one)?.wall;
    if (!wall || !asked) return [];
    const { up = 0, flat } = wall;
    const stands = wallStandsOn(wall);
    const bits = up > 0 ? wallMarks(asked, { ...wall, flat: undefined }) : wallMarks(asked, wall);
    const added = stands.flatMap((cell): [number, number][] => {
      const own = up > 0 ? bits : bits & ~cells[cell];
      return own === 0 ? [] : [[cell, own]];
    });
    if (added.length < 1) return [];
    const isIn = closesOver(wall.form) ? insideOfRound(grid, wall) : undefined;
    const inside = isIn ? [...cells.keys()].filter(isIn) : [];
    const roof = isIn || (flat && up > 0) ? { roof: new Set([...stands, ...inside]) } : {};
    return [{ high: up + (flat ? 0 : wall.high), marks: new Map(added), ...(up > 0 ? { low: up } : {}), ...roof }];
  });
}

/** What a globe of force is that hangs free: of no bars, and on the ethereal plane as well. */
const HUNG_FREE: ShellAsked = { beyond: true };

/**
 * The force with which some spells left shut squares of the board in, each as its spell has it; none all of which is
 * gone.
 */
function shellsOf(standing: readonly StandingSpell[], spellOf: Battle['spellOf']): Shell[] {
  return standing.flatMap((one): Shell[] => {
    const spell = one.shell && spellLeft(spellOf, one);
    const asked = spell?.shell ?? (spell?.wall?.floats ? HUNG_FREE : undefined);
    if (!one.shell || !asked) return [];
    const { at, span, up } = one.shell;
    const { bars, beyond } = asked;
    const gaps = [...new Set([...(one.shell.gaps ?? []), ...(one.shell.stilled ?? [])])];
    if (gaps.length >= span ** 2) return [];
    const marks = { ...(bars ? { bars } : {}), ...(beyond ? { beyond } : {}) };
    const hangs = up && one.shell.whom === undefined ? { hangs: true as const } : {};
    return [{ at, span, ...(up ? { up } : {}), ...hangs, ...(gaps.length > 0 ? { gaps } : {}), ...marks }];
  });
}

/**
 * Takes away the spells left that are not to be kept, opening again what they stood on, each of which was open
 * ground where it was put, and shutting again the ways they opened; what the others stand on stays as it was.
 * Whoever is in a way that shuts is put out of it (see `putOut`), as it tells.
 */
export function dropStanding(battle: Battle, keep: (one: StandingSpell) => boolean): Beat[] {
  const gone = battle.standing.filter((one) => !keep(one));
  if (gone.length < 1) return [];
  const trenches = trenchesLeft(battle.spellOf, gone, orderIn(battle).length);
  battle.standing = [...battle.standing.filter(keep), ...trenches];
  const charged = gone.filter(({ charge }) => charge !== undefined);
  if (charged.length > 0) battle.bursting = [...(battle.bursting ?? []), ...charged];
  markAnew(battle, gone);
  return passagesOf(gone).flatMap((way) => (way.down ? closeOver(battle, way) : putOut(battle, way)));
}

/** Closes a way opened down through a floor, and brings whoever is down in it up to the nearest open space, unharmed. */
function closeOver(battle: Battle, { mouth }: Passage): Beat[] {
  const { ground } = battle;
  const cells = ground.cells.slice();
  cells[mouth] &= ~(GROUND.gap | GROUND.lidded);
  battle.ground = { ...ground, cells, pits: ground.pits?.filter((pit) => !pit.cells.includes(mouth)) };
  battle.snares = battle.snares?.filter(({ kind, cells: [at] }) => kind !== 'opening' || at !== mouth);
  return [...battle.fighters, ...(battle.about ?? [])].flatMap((one): Beat[] => {
    if (one.gone || (one.up ?? 0) >= 0 || !footprintOf(ground.grid, one).includes(mouth)) return [];
    one.up = undefined;
    one.climbing = undefined;
    return settleBack(battle, one);
  });
}

/**
 * Opens again what some spells left stood on, shuts again the ground the ways of those of them that opened one
 * went through, and marks again what all those left stand on now; a spell just left, among them, so does to the
 * ground what it does. All the upright walls are taken off the ground first, by what each made of it alone.
 */
export function markAnew(battle: Battle, were: readonly StandingSpell[]): void {
  const isUpright = ({ wall }: StandingSpell): boolean => wall !== undefined && (!wall.flat || wall.up !== undefined);
  const opened = marksOf(
    battle.ground,
    were.filter((one) => !isUpright(one)),
    battle.spellOf
  );
  const shut = passagesOf(were);
  const isMarked = were.some((one) => one.shell || one.bolts || isUpright(one));
  if (opened.size < 1 && shut.length < 1 && !isMarked) return;
  const cells = battle.ground.cells.slice();
  for (const { marks, low } of battle.ground.raised ?? [])
    if (!low) for (const [cell, bits] of marks) cells[cell] &= ~bits;
  for (const [cell, bits] of opened) cells[cell] = (cells[cell] & ~bits) | (bits & GROUND.lidded ? GROUND.gap : 0);
  for (const way of shut) way.cells.forEach((cell, nth) => (cells[cell] |= way.was[nth]));
  const bare = { ...battle.ground, cells, shells: undefined, raised: undefined, bolted: undefined };
  battle.ground = groundFilledBy(bare, battle.standing, battle.spellOf);
}

function passagesOf(standing: readonly StandingSpell[]): Passage[] {
  return standing.flatMap(({ passage }) => (passage ? [passage] : []));
}

/**
 * Puts whoever is still in a way that has shut, the fallen with the rest, out at the space nearest the surface it
 * was opened through that nobody stands on, nor in the way, those put out first taking up theirs. One that flies
 * may be put over a drop.
 */
function putOut(battle: Battle, { mouth, cells }: Passage): Beat[] {
  const { grid } = battle.ground;
  const inside = new Set(cells);
  const about = [...battle.fighters, ...(battle.about ?? [])].filter((one) => !one.gone);
  const caught = about.filter((one) => footprintOf(grid, one).some((cell) => inside.has(cell)));
  const taken = new Set(
    about.filter((one) => !one.dead && !caught.includes(one)).flatMap((one) => footprintOf(grid, one))
  );
  const middle = (cell: number) => ({ x: (cell % grid.cols) + 0.5, y: Math.floor(cell / grid.cols) + 0.5 });
  const [open, shut] = [middle(mouth), middle(cells[0])];
  const surface = { x: (open.x + shut.x) / 2, y: (open.y + shut.y) / 2 };
  return caught.flatMap((fighter): Beat[] => {
    const to = nearestRoom(battle.ground, fighter, surface, (cell) => taken.has(cell) || inside.has(cell));
    if (to === undefined) return [];
    const way = [fighter.at, to];
    fighter.at = to;
    if (!fighter.dead) for (const cell of footprintOf(grid, fighter)) taken.add(cell);
    return [{ is: 'walk', who: fighter.id, way, feet: 0, how: 'out' }];
  });
}

/**
 * Puts one who is back in the world out of a space somebody else has come to stand in, or that has filled up, at the
 * nearest nobody stands in, as high up as it is; it stays where it left where that is free. The cells of what it is put
 * `outOf` are no place for it either.
 */
export function settleBack(battle: Battle, fighter: Fighter, outOf: ReadonlySet<number> = new Set()): Beat[] {
  const { ground } = battle;
  const { grid } = ground;
  const taken = new Set(othersAbout(battle, fighter).flatMap((one) => footprintOf(grid, one)));
  const { at, span } = fighter;
  const middle = { x: (at % grid.cols) + span / 2, y: Math.floor(at / grid.cols) + span / 2 };
  const to = nearestRoom(ground, fighter, middle, (cell) => taken.has(cell) || outOf.has(cell));
  if (to === undefined || to === at) return [];
  fighter.at = to;
  return [{ is: 'walk', who: fighter.id, way: [at, to], feet: 0, how: 'out' }];
}

/**
 * The space whose middle is nearest a point of the board, in cells across and down, that a creature has room at
 * and none of whose cells is taken; the first of those as near.
 */
function nearestRoom(
  ground: BattleGround,
  fighter: Fighter,
  point: { x: number; y: number },
  isTaken: (cell: number) => boolean
): number | undefined {
  const { grid } = ground;
  const up = flies(fighter);
  const half = fighter.span / 2;
  let best: number | undefined;
  let bestFar = Infinity;
  for (let at = 0; at < ground.cells.length; at++) {
    const spot = { at, span: fighter.span, ...((fighter.up ?? 0) > 0 ? { up: fighter.up } : {}) };
    if (!hasRoom(ground, spot, up) || footprintOf(grid, spot).some(isTaken)) continue;
    const far = ((at % grid.cols) + half - point.x) ** 2 + (Math.floor(at / grid.cols) + half - point.y) ** 2;
    if (far < bestFar) [best, bestFar] = [at, far];
  }
  return best;
}

/** What a cell with a drop in it is marked, be there a floor over that or not. */
const DROPPING = GROUND.gap | GROUND.lidded;

/**
 * What the spells left make of the cells they stand on, by the cell; a wall nothing where one of some ways goes through
 * it, nor one hung up off the ground, and one lying flat a floor over a drop, and nothing anywhere else.
 */
function marksOf(
  { grid, cells }: BattleGround,
  standing: readonly StandingSpell[],
  spellOf: Battle['spellOf'],
  ways: readonly Passage[] = []
): Map<number, number> {
  const marks = new Map<number, number>();
  const mark = (cell: number, bits: number): void => {
    if (bits !== 0) marks.set(cell, (marks.get(cell) ?? 0) | bits);
  };
  for (const one of standing) {
    for (const cell of one.fills ? footprintOf(grid, one.fills) : []) mark(cell, GROUND.solid);
    const asked = one.wall && !one.wall.up && spellLeft(spellOf, one)?.wall;
    if (!one.wall || !asked) continue;
    const key = one.wall.key;
    const holes = new Set(ways.flatMap((way) => (way.walls.includes(key) ? way.cells : [])));
    const { flat, slopes } = one.wall;
    const bits = wallMarks(asked, one.wall);
    const bitsAt = (cell: number): number => (flat && !slopes && cells[cell] & DROPPING ? GROUND.lidded : bits);
    for (const cell of wallStandsOn(one.wall)) if (!holes.has(cell)) mark(cell, bitsAt(cell));
  }
  return marks;
}

/** A spell whose caster has named the kind of damage it has those in its area take half of, or twice as much. */
function withHarmNamed(spell: Spell, harm: DamageKind): Spell {
  const { namesHarm, gives, stays } = spell;
  if (namesHarm?.how === 'half') return { ...spell, gives: { ...gives, resists: [harm] } };
  const fail = { ...stays?.fail, gives: { ...stays?.fail?.gives, vulnerableTo: [harm] } };
  return stays ? { ...spell, stays: { ...stays, fail } } : spell;
}

/**
 * The spell a spell left is of, as it stands now: the way of it that was cast, where it has several, drawn against the
 * kinds of creature its caster picked, where that is asked, and without what its area becomes only from a later
 * turn of its own till that turn has come (see `SpellStage.settles`).
 */
export function spellLeft(
  spellOf: Battle['spellOf'],
  {
    spell,
    way,
    turned,
    kinds,
    stage = 1,
    stormy,
    water,
    spread,
    harm,
  }: Pick<StandingSpell, 'spell' | 'way' | 'stage' | 'turned' | 'kinds' | 'stormy' | 'water' | 'spread' | 'harm'>
): Spell | undefined {
  const asCast = spellOf(spell);
  const found =
    asCast?.area && spread ? { ...asCast, area: { ...asCast.area, size: asCast.area.size + spread } } : asCast;
  const known = found && ruledSpell(spellInWay(found, way), water);
  const cast = known && stormy ? inStorm(known) : known;
  const drawn = cast?.circle && kinds ? { ...cast, circle: { ...cast.circle, of: kinds } } : cast;
  const named = (drawn?.forbids || drawn?.namesKinds) && kinds ? { ...drawn, only: kinds } : drawn;
  const written = named?.namesHarm && harm ? withHarmNamed(named, harm) : named;
  const left = written && turned ? turnKind(written, turned) : written;
  const settles = left?.stages?.find((one) => one.settles)?.turn;
  if (!left || settles === undefined || stage >= settles) return left;
  return { ...left, slows: undefined, obscures: undefined, wind: undefined, noShooting: undefined };
}

/**
 * The cells a wall stands on still: those of its sections that are broken are open, and those its magic is kept off.
 */
export function wallStandsOn({ cells, sections = [], stilled = [] }: StandingWall): number[] {
  const open = new Set([...stilled, ...sections.flatMap((one) => (one.hp <= 0 ? one.cells : []))]);
  return open.size === 0 ? cells : cells.filter((cell) => !open.has(cell));
}

/** What each thing a layer of a wall stops makes of the ground the wall stands on. */
const LAYER_STOPS: Readonly<Record<NonNullable<WallLayer['stops']>, number>> = {
  shots: GROUND.noShots,
  magicShots: GROUND.noMagicShots,
  spells: GROUND.noSpells,
};

/**
 * What a wall makes of the ground it stands on, with what the layers of it left unbroken stop. One that blocks the way
 * and is made of nothing that can be broken is of force, which no body goes through.
 */
export function wallMarks(
  { blocks, opaque, veils, cover, sections, layers = [] }: WallAsked,
  { broken = 0, flat }: Pick<StandingWall, 'broken' | 'flat'>
): number {
  if (flat) return 0;
  const sight = opaque ? (veils ? GROUND.veiled : GROUND.opaque) : 0;
  const stops = layers.slice(broken).reduce((bits, { stops: one }) => bits | (one ? LAYER_STOPS[one] : 0), 0);
  const shut = GROUND.solid | GROUND.sealed | (sections ? 0 : GROUND.force);
  return (blocks ? shut : 0) | sight | (cover ? GROUND.barred : 0) | stops;
}

/**
 * Everybody else who takes up room on the board, whether they have a part in the fight or not: but for whom somebody
 * rides, who rides it, and who rides the same, all of whom are in one space.
 */
export function othersAbout(battle: Battle, fighter: Fighter): Fighter[] {
  const seat = ({ id, riding }: Fighter): string => riding?.on ?? id;
  const own = seat(fighter);
  return [...battle.fighters, ...(battle.about ?? [])].filter(
    (one) => one.id !== fighter.id && !one.dead && !one.gone && seat(one) !== own
  );
}

/** A trait that gives the one who has it something (see `CreatureTrait.boon`). */
export type TraitWithBoon = CreatureTrait & { boon: BoonGiven };

/** Those of each creature, which has them for as long as it is that creature. */
const TRAIT_BOONS = new WeakMap<Creature, readonly TraitWithBoon[]>();

/** The traits of a creature that give it something. */
export function traitBoonsOf(creature: Creature): readonly TraitWithBoon[] {
  let found = TRAIT_BOONS.get(creature);
  if (!found) {
    found = (creature.traits ?? []).filter((trait): trait is TraitWithBoon => trait.boon !== undefined);
    TRAIT_BOONS.set(creature, found);
  }
  return found;
}

/** Whether a creature has no more than half its hit points left. */
export function isBloodied({ hp, maxHp }: Fighter): boolean {
  return hp * 2 <= maxHp;
}

/** Whether a creature is up and awake, whatever else keeps it from acting. */
export function isConscious(fighter: Fighter): boolean {
  return isUp(fighter) && !hasCondition(fighter, 'unconscious');
}

/**
 * Whether somebody has the score a trait of its takes yet, where it takes any: by what lies on it, a trait of its own
 * giving nobody the score another takes.
 */
export function hasScoreFor(
  { creature, effects }: Fighter,
  { leastScore }: Pick<CreatureTrait, 'leastScore'>
): boolean {
  if (!leastScore) return true;
  const { ability, score } = leastScore;
  const set = effects.find(({ boon }) => boon?.scores?.[ability] !== undefined)?.boon?.scores?.[ability];
  const taken = effects.reduce((sum, { lowers }) => sum + (lowers?.[ability] ?? 0), 0);
  return (set ?? creature.scores[ABILITIES.indexOf(ability)] - taken) >= score;
}

/**
 * Whether what a trait gives counts by how the one who has it is now. What hangs on the company it keeps or on the
 * light about it does not by that alone (see `boonsAbout`).
 */
export function traitCounts(fighter: Fighter, trait: CreatureTrait): boolean {
  const { counts, leastScore, whileLeft } = trait;
  if (!hasScoreFor(fighter, { leastScore }) || !isAtHand(fighter, trait)) return false;
  if (whileLeft !== undefined && usesLeftOf(fighter, whileLeft) < 1) return false;
  switch (counts) {
    case undefined:
      return true;
    case 'bloodied':
      return isBloodied(fighter);
    case 'able':
      return isAble(fighter);
    case 'conscious':
      return isConscious(fighter);
    case 'heads':
      return headsLeft(fighter) > 1;
    default:
      return false;
  }
}

/** The boons a creature is under: those laid on it, and those its own traits give it as it is now. */
export function boonsOf(fighter: Fighter): BoonGiven[] {
  const found: BoonGiven[] = [];
  for (const { boon } of fighter.effects) if (boon) found.push(boon);
  for (const trait of traitBoonsOf(fighter.creature)) if (traitCounts(fighter, trait)) found.push(trait.boon);
  return found;
}

/** The boons a creature's own traits give it as it is now. */
export function ownBoonsOf(fighter: Fighter): BoonGiven[] {
  const found: BoonGiven[] = [];
  for (const trait of traitBoonsOf(fighter.creature)) if (traitCounts(fighter, trait)) found.push(trait.boon);
  return found;
}

/** The first of the boons a creature is under (see {@link boonsOf}) that is as asked. */
export function boonWith(fighter: Fighter, isAsked: (boon: BoonGiven) => boolean): BoonGiven | undefined {
  for (const { boon } of fighter.effects) if (boon && isAsked(boon)) return boon;
  for (const trait of traitBoonsOf(fighter.creature)) {
    if (isAsked(trait.boon) && traitCounts(fighter, trait)) return trait.boon;
  }
  return undefined;
}

/** Whether one of a creature's boons holds something. */
export function hasBoon(fighter: Fighter, key: keyof BoonGiven): boolean {
  return boonWith(fighter, (boon) => Boolean(boon[key])) !== undefined;
}

/**
 * Whether a spell imprisons a creature (see `release`): it needs no breath, and no spell of divination tells where it is
 * or watches it.
 */
export function isImprisoned({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ bound }) => bound !== undefined);
}

/** Whether a creature flies about the fight. */
export function flies(fighter: Fighter): boolean {
  const lifts = ({ fly, drifts }: BoonGiven): boolean => Boolean(fly) || Boolean(drifts);
  return (fighter.creature.speed.fly ?? 0) > 0 || boonWith(fighter, lifts) !== undefined;
}

/** The names of all who act in a fight, in the order they act in, the dead and those off the board among them. */
export function orderIn({ order, fighters }: Pick<Battle, 'order' | 'fighters'>): readonly string[] {
  const ids = fighters.map(({ id }) => id);
  return order ? [...order, ...ids.filter((id) => !order.includes(id))] : ids;
}

/** The side a fighter is of by itself, whoever it is made to fight for now. */
export function homeOf({ side, home }: Pick<Fighter, 'side' | 'home'>): BattleSide {
  return home ?? side;
}

/**
 * Whether what one does comes at another where the two of them are: not where they are apart (see `areApart`), nor at
 * one that is inside of whoever does it.
 */
export function comesAt(by: Fighter, one: Fighter): boolean {
  return one.within !== by.id && !areApart(by, one);
}

/**
 * Whether an area that goes out from somebody over some cells takes in another: inside of a creature, all there is
 * there.
 */
export function catchesIn(
  { ground: { grid } }: Battle,
  by: Fighter,
  cells: ReadonlySet<number>,
  one: Fighter
): boolean {
  return comesAt(by, one) && (isInside(by) || spaceOf(grid, one).some((cell) => cells.has(cell)));
}

/** Whether somebody bears another no ill will, for all that it fights it (see `BoonGiven.indifferentTo`). */
export function isIndifferentTo({ effects, creature }: Fighter, other: Fighter): boolean {
  if (effects.some(({ boon }) => boon?.indifferentTo?.includes(other.id) === true)) return true;
  return traitBoonsOf(other.creature).some(
    (trait) => trait.boon.befriends?.includes(creature.id) === true && traitCounts(other, trait)
  );
}

/**
 * Everybody a fighter is against who is up, where the two of them come at one another at all (see {@link comesAt}) and
 * it is not indifferent to them.
 */
export function foesOf(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter(
    (one) => one.side !== fighter.side && isUp(one) && comesAt(fighter, one) && !isIndifferentTo(fighter, one)
  );
}

/** Everybody on a fighter's side who is up and whom it comes at (see {@link comesAt}), itself left out. */
export function friendsOf(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter(
    (one) => one.side === fighter.side && one.id !== fighter.id && isUp(one) && comesAt(fighter, one)
  );
}

/** How many turns what keeps a foe out of a fight lasts at the most for that foe to be waited for. */
const WAITED_FOR = 10;

/**
 * Whether a fighter is shut in with force that lets nothing through, together with nobody who is against it, for longer
 * than a minute.
 */
export function isShutAway({ ground: { grid, shells = [] }, fighters, standing }: Battle, fighter: Fighter): boolean {
  if (shells.length < 1 || fighter.within !== undefined) return false;
  const stays = ({ at }: Shell): boolean => standing.some(({ shell, turns }) => shell?.at === at && turns > WAITED_FOR);
  const isIn = (one: Fighter, shell: Shell): boolean => isAllIn(grid.cols, shell, one);
  const about = shells.filter((one) => !one.bars && !one.gaps?.length && stays(one) && isIn(fighter, one));
  return about.some((shell) => fighters.every((one) => one.side === fighter.side || !isUp(one) || !isIn(one, shell)));
}

/**
 * Whether a soul in a container has a body to go to from there: its own, not down, or that of a humanoid foe it may yet
 * try to be in (see `HitEffect.jars`).
 */
export function hasBodyToGoTo(
  { fighters }: Pick<Battle, 'fighters'>,
  { id, side, outside, effects, creature }: Fighter
): boolean {
  if (!outside || !effects.some(({ jarred }) => jarred)) return false;
  const tried = creature.actions?.find((one) => one.kind === 'save' && one.fail?.jars)?.name;
  return fighters.some((one) => {
    if (one.leftBy !== undefined || one.side === side) return one.leftBy === id && one.hp > 0;
    const isTried = one.inured?.some(({ name, by }) => name === tried && by === id) === true;
    return isUnbeaten(one) && !isTried && (one.creature.type === 'humanoid' || isTagged(one, 'humanoid'));
  });
}

/** Whether a fighter has been turned into a thing, which can do nothing, for longer than a minute. */
function isLastingThing({ form, effects }: Fighter): boolean {
  return form?.thing === true && effects.some(({ shapes, turns = Infinity }) => shapes === true && turns > WAITED_FOR);
}

/**
 * Whether a fighter has been talked into doing something else than fighting, for longer than a minute: into leaving,
 * into fighting no more, or into whatever it was told in words.
 */
export function isTalkedOut({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(
    ({ boon, turns = Infinity }) =>
      (boon?.obeys === 'leave' || boon?.obeys === 'desist' || boon?.worded === true) && turns > WAITED_FOR
  );
}

/** Whether a trap has whoever is about it act by turns still: a stone that rolls, or a face that has somebody in its pull. */
export function isTrapAtWork({ snares = [], fighters }: Pick<Battle, 'snares' | 'fighters'>): boolean {
  const isDrawn = ({ dead, gone, effects }: Fighter): boolean =>
    !dead && !gone && effects.some(({ pulled }) => pulled !== undefined);
  return snares.some(isRolling) || fighters.some(isDrawn);
}

/**
 * Whether a fight is over, and who is left standing; those a spell called up for somebody, those made to fight for a
 * side not their own, foes nobody gets at (see {@link isShutAway}), foes turned into things (see
 * {@link isLastingThing}) and foes talked out of it (see {@link isTalkedOut}) do not keep it going. One gone berserk does, for
 * the side it is of, and so do one that is possessed and whoever is in its body, each for its own, and a soul in a
 * container that has a body to go to from there (see {@link hasBodyToGoTo}), but not the body it left. The party has not
 * won while a trap is still at work on it (see {@link isTrapAtWork}).
 */
export function winnerOf(battle: Battle): BattleSide | null {
  const isPossessed = ({ effects }: Fighter): boolean => effects.some(({ rides }) => rides);
  const isWithin = ({ id, gone }: Fighter): boolean =>
    gone === true && battle.fighters.some(({ effects }) => effects.some(({ rides, from }) => rides && from === id));
  const isOf = (one: Fighter, side: BattleSide): boolean =>
    one.side === 'wild' || isPossessed(one) ? one.home === side : one.side === side && one.home === undefined;
  const standing = (side: BattleSide): boolean =>
    battle.fighters.some(
      (one) =>
        isOf(one, side) &&
        (isUnbeaten(one) || isWithin(one) || hasBodyToGoTo(battle, one)) &&
        !one.calledBy &&
        one.leftBy === undefined &&
        !(side === 'foes' && (isShutAway(battle, one) || isLastingThing(one) || isTalkedOut(one)))
    );
  if (!standing('foes')) return isTrapAtWork(battle) && standing('party') ? null : 'party';
  return standing('party') ? null : 'foes';
}

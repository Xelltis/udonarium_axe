import type { CreatureType } from '@axe/domain/rules5e/creature-types';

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
export type DamageKind = (typeof DAMAGE_KINDS)[number];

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

/** How long what a blow or a spell brings lasts, when nothing else ends it. */
export type EffectEnd =
  | 'sourceStart'
  | 'sourceEnd'
  | 'targetStart'
  | 'targetEnd'
  | 'minute'
  | 'hour'
  | 'spell'
  | 'grapple'
  | 'escape'
  | 'hurt'
  /** As it is hurt by the one it is from, or by one of that one's side. */
  | 'harmed'
  /** As it is in the area of the spell it is from no more: it leaves that, or that moves off it or ends. */
  | 'leaves';

export interface DamageRoll {
  dice: string;
  /** One kind, a choice of several, or the kind of the blow it is added to. */
  type: DamageKind | DamageKind[] | 'same';
  /** What has to hold for it to be rolled; what a 20 on the die adds is not doubled as the rest of a critical hit is. */
  when?: 'advantage' | 'bloodied' | 'hurt' | 'charge' | 'grappled' | 'range' | 'twenty';
  /** The kinds of creature it is rolled against, where it is not against all. */
  vs?: CreatureType[];
  /** The kinds of creature it is not rolled against. */
  not?: CreatureType[];
  /** What it takes the place of the first roll for, rather than being added to it. */
  instead?: 'twoHands' | 'range' | 'bloodied' | 'grappled' | 'charge' | 'advantage';
}

export interface ConditionGiven {
  is: ConditionName;
  until?: EffectEnd;
  /** Whether the save is rolled again at the end of each turn. */
  saveEnds?: boolean;
  /** The difficulty of breaking loose. */
  escape?: number;
}

/** What a spell lays on a creature for a while, good or bad. */
export interface BoonGiven {
  rolls?: string;
  ac?: number;
  acBase?: number;
  acLeast?: number;
  hp?: number;
  tempHp?: string;
  speed?: number;
  speedTimes?: number;
  fly?: number;
  dash?: boolean;
  extraAttack?: boolean;
  weapon?: number;
  /** What it adds to its attack rolls and to nothing else. */
  toHit?: number;
  /** What its own blows with a weapon deal more as they hit: all of them, or those of {@link BoonGiven.hitsBy}. */
  hits?: DamageRoll[];
  /** The blows that deal it: those struck from near, or those struck from near with strength. */
  hitsBy?: 'melee' | 'strength';
  /** What the blows of the one who brought it deal more to the one it is on. */
  marked?: DamageRoll[];
  images?: number;
  sanctuary?: boolean;
  hardToHit?: boolean;
  easyToHit?: boolean;
  attacksBadly?: boolean;
  /** Whether its own blows are struck with advantage. */
  attacksWell?: boolean;
  weak?: boolean;
  burnsToucher?: string;
  resists?: DamageKind[];
  resistsOneOf?: DamageKind[];
  /** The kinds of damage it takes nothing from. */
  immune?: DamageKind[];
  /** The conditions it cannot be brought under, which end as it comes where it is under them. */
  proofAgainst?: ConditionName[];
  /** The temporary hit points it has again at the start of each of its turns. */
  heartens?: number;
  /** Whether its wits are scattered: it takes no reactions, and a d10 says what it does with each of its turns. */
  addled?: boolean;
  /** The saves it rolls with disadvantage. */
  savesBadly?: Ability[];
  /** Whether the one it is on may spend its action on the save again, which ends it where it is made. */
  actionEnds?: boolean;
  /** Whether it is left with one hit point the first time it would have none, which ends it. */
  wardsDeath?: boolean;
  wardedFrom?: CreatureType[];
  conditions?: ConditionName[];
  /** Whether it ends as the one who has it attacks or casts. */
  endsOnAct?: boolean;
  /** Whether it is used up by the first roll it bears on. */
  once?: boolean;
  /** Whether it only bears on blows struck by the one who brought it. */
  ownOnly?: boolean;
  /** Whether it counts only in the turns of the one it is from that come after the turn it was given in. */
  laterTurns?: boolean;
  saveEnds?: boolean;
  until?: EffectEnd;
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

export interface HitEffect {
  damage?: DamageRoll[];
  conditions?: ConditionGiven[];
  /** Feet pushed away, or pulled nearer where it is less than zero. */
  push?: number;
  /** Whether the one who dealt it regains what was taken. */
  drain?: boolean;
  maxHpDown?: boolean;
  slowed?: boolean;
  /** Dies outright with this many hit points or fewer. */
  killsAtMost?: number;
  /** Dies outright where it is this hard to beat or less. */
  killsOfChallenge?: number;
  /** What is added after a run straight at the target. */
  charged?: { moved: number; damage?: DamageRoll[]; conditions?: ConditionGiven[]; push?: number };
  gives?: BoonGiven;
  later?: { damage: DamageRoll[]; until: EffectEnd };
  loses?: 'turn' | 'action';
  /** Whether it is taken out of the fight while the spell lasts. */
  gone?: boolean;
  /** How one taken out of the fight finds its way back, which ends the spell. */
  wayOut?: WayOut;
  /**
   * Whether it is charmed into fighting for the side of the one who did it while the spell lasts, rolling its
   * save again each time it is hurt.
   */
  sways?: boolean;
  /** Whether a creature holding a spell lets it go. */
  unholds?: boolean;
}

/**
 * The shape an effect covers. One `near` a point takes in everything within so many feet of it, a step across
 * a corner counting as one along a side, as the feet between two creatures are counted.
 */
export interface EffectArea {
  shape: 'cone' | 'line' | 'emanation' | 'sphere' | 'cube' | 'near';
  /** Feet long, for a cone or a line; feet across a side, for a cube; feet around, for the rest. */
  size: number;
  width?: number;
  /** Whether it spreads around corners, reaching wherever within it is open to its middle, seen from there or not. */
  spreads?: boolean;
  /** Feet away its middle may be put. */
  range?: number;
  /** Whether its middle is a thing that takes up a space on the ground, put only on open ground where nobody stands. */
  unoccupied?: boolean;
  /**
   * How many cells across the thing at its middle is, where that is more than one: its cell is that of the
   * thing's top left corner, and the area is measured from every side of it.
   */
  span?: number;
}

/** A save somebody is made to roll, and what becomes of them. */
export interface SaveAsked {
  save: Ability;
  dc?: number;
  fail?: HitEffect;
  /** What becomes of somebody who fails by a lot, or fails again. */
  worse?: HitEffect;
  worseBy?: number;
  half?: boolean;
  both?: HitEffect;
  /** What becomes of whoever makes the save. */
  made?: HitEffect;
  area?: EffectArea;
  range?: number;
  targets?: number;
  maxSize?: CreatureSize;
  spares?: string[];
  only?: CreatureType[];
  needs?: 'grappled';
  /** The most hit points somebody may have left for it to be asked of them. */
  atMostHp?: number;
  /** Whether whoever does it chooses whom of those in its area it is asked of, and leaves its friends out. */
  choosy?: boolean;
  /** A word of the tags of those who make the save at a disadvantage, as they are now. */
  harderOn?: string;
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
}

export interface SpellKnown {
  spell: string;
  /** The level it is cast at, where that is not its own. */
  level?: number;
  perDay?: number;
  /** The level of slot it is prepared under. */
  slot?: number;
  /** Whether its book has it cast on oneself before a fight. */
  ahead?: boolean;
  /** How many of the uses of what casts it one cast takes, where that is more than one. */
  cost?: number;
}

interface ActionBase {
  name: string;
  /** The words of the rules, in English. */
  text: string;
  /** The least roll of a d6 that brings it back, once used. */
  recharge?: number;
  perDay?: number;
  /** How many legendary actions it takes. */
  cost?: number;
  /** What it shares its uses with, where several things are drawn from one store. */
  pool?: string;
  /** Whether a short rest brings its uses back, all of them or one; a long one always brings them all. */
  shortRest?: 'all' | 'one';
  /** Whether it takes neither an action nor a bonus action. */
  free?: boolean;
  /** Whether it is something out of the pouch a side shares, which holds one fewer for it. */
  pouch?: boolean;
  form?: string;
}

export interface AttackAction extends ActionBase {
  kind: 'attack';
  to: 'melee' | 'ranged' | 'either';
  bonus: number;
  reach?: number;
  /** Feet it carries without trouble, and the furthest it goes at all. */
  range?: [number, number];
  hit?: HitEffect;
  then?: SaveAsked;
  maxSize?: CreatureSize;
  spares?: string[];
  /** Whether it is struck with a light weapon, which leaves the other hand a blow. */
  light?: boolean;
  /** Whether it is that blow, there to be struck only once one with a light weapon has been. */
  offHand?: boolean;
  /** Whether what it is struck with is magic. */
  magical?: boolean;
  /** The ability it is struck with, where its calling tells of it. */
  by?: Ability;
  /** What an ability adds to its roll and to its damage, where it is a blow with a weapon somebody holds. */
  plus?: number;
  /** What a 20 on the die does besides, with something magic. */
  onTwenty?: TwentyEffect;
  /** Whether a use of it is counted only as it hits. */
  paidOnHit?: boolean;
  /** Whether it is only ever struck as one of the blows of an attack of several. */
  stepOnly?: boolean;
}

/** What a weapon does as the die of its attack comes up 20. */
export interface TwentyEffect {
  /** A save it asks of whoever it hit. */
  then?: SaveAsked;
  /** What it deals more to one who keeps its head, as it takes the head off one who cannot. */
  beheads?: DamageRoll;
  /** The temporary hit points whoever strikes it gains, unless what it hit is of some kinds. */
  feeds?: { tempHp: number; not: CreatureType[] };
}

export interface SaveAction extends ActionBase, SaveAsked {
  kind: 'save';
  dc: number;
  /** Whether it is done to a keg of powder, and put at the cell of one alone. */
  keg?: boolean;
}

/** The actions anybody may take. */
export type PlainAction = 'dash' | 'dodge' | 'slip' | 'hide' | 'help' | 'escape';

export interface MultiAction extends ActionBase {
  kind: 'multi';
  steps: ActionStep[];
  /** Another set of steps that may be taken in place of the first. */
  or?: ActionStep[];
  /** Actions one of the steps may be given up for. */
  swap?: string[];
  /** The share of its speed it may move first. */
  move?: number;
  teleport?: number;
  after?: 'bloodiedHit';
}

export interface SpellsAction extends ActionBase {
  kind: 'spells';
  ability?: Ability;
  dc?: number;
  bonus?: number;
  spells: SpellKnown[];
  slots?: Record<string, number>;
  /** How many of its spells one use of it casts, where that is more than one. */
  casts?: number;
  /** The spells one of those casts may be given over to, once a use. */
  swap?: SpellKnown[];
}

export interface SmallAction extends ActionBase {
  kind: 'move' | 'slip' | 'step' | 'heal' | 'gives' | 'parry' | 'surge' | 'hide' | 'shift' | 'text';
  move?: number;
  feet?: number;
  distance?: number;
  dice?: string;
  /** Whether it is done for nobody else, or for anybody but oneself. */
  on?: 'self' | 'others';
  /** Whether it brings nobody past half of all they have. */
  upToHalf?: boolean;
  /** Whether what one has no need of goes to the others in range it does anything for. */
  shared?: boolean;
  range?: number;
  gives?: BoonGiven;
  /** How many rounds what it gives lasts. */
  lasts?: number;
  ac?: number;
  steps?: ActionStep[];
}

export type CreatureAction = AttackAction | SaveAction | MultiAction | SpellsAction | SmallAction;

export type TraitName =
  | 'aggressive'
  | 'agonizing'
  | 'amphibious'
  | 'aura'
  | 'auraOfProtection'
  | 'brave'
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
  | 'elusive'
  | 'empoweredEvocation'
  | 'evasion'
  | 'everyBlow'
  | 'feedsOnKill'
  | 'feyAncestry'
  | 'flyby'
  | 'freeAction'
  | 'gnomeCunning'
  | 'halflingNimbleness'
  | 'hurtsToucher'
  | 'incorporeal'
  | 'indomitable'
  | 'inspired'
  | 'legendaryResistance'
  | 'luck'
  | 'magicResistance'
  | 'magicWeapons'
  | 'missileWard'
  | 'naturallyStealthy'
  | 'nimbleEscape'
  | 'oncePerTurnBlow'
  | 'packTactics'
  | 'pactMagic'
  | 'potentCantrip'
  | 'potentSpellcasting'
  | 'quickToAct'
  | 'reckless'
  | 'regeneration'
  | 'savageAttacker'
  | 'savesAnyway'
  | 'sculptSpells'
  | 'sharpCrit'
  | 'slotBack'
  | 'slotsRecovered'
  | 'sneakAttack'
  | 'spellWard'
  | 'spiderClimb'
  | 'sunlightSensitivity'
  | 'supremeHealing'
  | 'survivor'
  | 'uncannyDodge'
  | 'undeadFortitude'
  | 'woundCloser';

export interface CreatureTrait {
  name: string;
  text: string;
  /** What the rules here do for it, where they do anything. */
  does?: TraitName;
  perDay?: number;
  heals?: number;
  stoppedBy?: DamageKind[];
  moved?: number;
  with?: string;
  hit?: HitEffect;
  then?: SaveAsked;
  save?: Ability;
  dc?: number;
  fail?: HitEffect;
  half?: boolean;
  area?: EffectArea;
  kind?: 'spells';
  ability?: Ability;
  bonus?: number;
  spells?: SpellKnown[];
  slots?: Record<string, number>;
  /** The dice of a sneak attack. */
  dice?: string;
  /** The least roll of the d20 an attack is a critical hit on. */
  crit?: number;
  /** The kind of harm a spell has to deal for it to bear on the spell. */
  deals?: DamageKind;
}

export interface CreatureSpeed {
  walk: number;
  burrow?: number;
  climb?: number;
  fly?: number;
  swim?: number;
  hover?: boolean;
}

/** The tag of one in armour too loud to go quietly in. */
export const CLANKING = 'clanking';

/** A creature as the rules write it: a monster of the books, or an adventurer made to the same shape. */
export interface Creature {
  id: string;
  name: string;
  /** What people an adventurer is of, and what it was before. */
  origin?: string;
  size: CreatureSize;
  type: CreatureType;
  swarm?: boolean;
  tags?: string[];
  alignment: string;
  ac: number;
  initiative: number;
  hp: number;
  hitDice: string;
  speed: CreatureSpeed;
  /** The scores, in the order of {@link ABILITIES}. */
  scores: number[];
  saves: number[];
  skills?: Record<string, number>;
  vulnerable?: DamageKind[];
  /** Kinds it takes half of; `nonmagical` stands for blows struck without magic. */
  resists?: (DamageKind | 'nonmagical')[];
  immune?: (DamageKind | 'nonmagical')[];
  conditionImmune?: ConditionName[];
  senses?: { blindsight?: number; darkvision?: number; tremorsense?: number; truesight?: number };
  passivePerception: number;
  cr: number;
  xp: number;
  traits?: CreatureTrait[];
  actions?: CreatureAction[];
  bonus?: CreatureAction[];
  reactions?: CreatureAction[];
  legendary?: CreatureAction[];
  legendaryUses?: number;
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
  | 'text';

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
}

/** What a spell calls up to fight beside its caster. */
export interface SummonAsked {
  /** The ways it may call them; the caster takes the one that does most. */
  ways: SummonWay[];
  /** The kinds of the books' creatures it calls, for the ways that do not name them. */
  kinds?: CreatureType[];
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
  /** Whether what it calls never strikes anybody, as a familiar does not, and only stands by. */
  idle?: boolean;
  /** Whether it calls as many times each way's count as the caster's spellcasting modifier, and one at the least. */
  perPlus?: boolean;
  /** What of its kinds the stat block it calls is: a spider, a fiend, a size. */
  form?: string;
  /** The rounds what it calls stays, where that is not as long as the spell lasts. */
  lasts?: number;
}

/** What a spell turns a creature into. */
export interface ShapeAsked {
  /** The kinds of creature it may turn one into; nothing for any but a construct or an undead. */
  kinds?: CreatureType[];
  /**
   * The most challenge the shape may be of: that of the one it turns, or its level where it has none; the
   * caster's level; or a number.
   */
  most: 'own' | 'caster' | number;
  /** Whom it may be laid on: the caster only, one creature it chooses, or any of its own side. */
  on: 'self' | 'one' | 'allies';
  /** Whether one turned keeps its mind and what it has learnt: its Intelligence, Wisdom and Charisma, and its spells. */
  mind?: boolean;
  /** Whether the shape has as many hit points over its own as the caster's level, rather than those of the shape. */
  hp?: 'level';
}

export interface Spell {
  id: string;
  name: string;
  level: number;
  school: string;
  cast: 'action' | 'bonus' | 'reaction' | 'long';
  /** Feet it reaches; nothing for one that starts from the caster, or goes further than a fight. */
  range?: number;
  /** Rounds it lasts; nothing for one that lasts until ended. */
  lasts: number | null;
  classes?: string[];
  concentration?: boolean;
  kind: SpellKind;
  to?: 'melee' | 'ranged';
  hit?: HitEffect;
  half?: boolean;
  rays?: number;
  plusAbility?: boolean;
  drain?: boolean;
  save?: Ability;
  fail?: HitEffect;
  worse?: HitEffect;
  /** What becomes of whoever it is asked of, whether the save is made or not. */
  both?: HitEffect;
  /** What becomes of whoever makes the save. */
  made?: HitEffect;
  area?: EffectArea;
  targets?: number;
  only?: CreatureType[];
  /** The largest it takes hold of. */
  maxSize?: CreatureSize;
  spares?: string[];
  eased?: boolean;
  burst?: SaveAsked;
  on?: 'self' | 'ally' | 'allies';
  gives?: BoonGiven;
  darts?: number;
  damage?: DamageRoll[];
  dice?: string;
  distance?: number;
  conditions?: ConditionName[];
  hp?: number;
  hpAtMost?: number;
  kills?: boolean;
  slows?: boolean;
  stays?: StaysAsked;
  /** How much it hides what is in it and what is seen through it: 'heavy' blocks sight as darkness does. */
  obscures?: 'heavy';
  harderOn?: string;
  keepsShape?: 'shapechanger' | 'shifted';
  summon?: SummonAsked;
  shape?: ShapeAsked;
  /** What a cantrip gains at the fifth, eleventh and seventeenth level. */
  cantrip?: string;
  /** How many more attacks a cantrip makes at each of those levels. */
  cantripRays?: number;
  /** What each level of slot above its own adds. */
  slot?: { dice?: string; rays?: number; targets?: number; darts?: number; tempHp?: number; size?: number };
  /**
   * Makes its attack a blow with a weapon the caster holds, struck by the ability it casts with; `more` is
   * what the blow deals besides for each tier a cantrip has grown by.
   */
  blow?: { more?: DamageRoll };
  /** The kind of harm its blow deals in place of the weapon's own. */
  as?: DamageKind;
  /** The ways it may be cast, one of which whoever casts it chooses: each is the spell with what it says in place. */
  ways?: SpellWay[];
  text: string;
}

/** A time a lasting area asks its save of a creature besides its appearing, as each book words it. */
export type ZoneTime = 'enter' | 'start' | 'end';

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
 * where it is put within so many feet of where it was cast if it is called down from `under` something.
 * One that `moves` may be moved by its caster as that says. One that asks of `enemies` asks only of the
 * caster's foes, and one that asks of those `moving` asks of a creature moving to a space in it though it
 * was in it already, as well as of one coming into it. What `fills` the space it was put in lets nobody pass
 * through that or stop there, and one that `deals` so much is gone once it has dealt that much in all.
 * What `lights` sheds light over its area, or so many feet around its middle, the dark there seen into.
 */
export interface StaysAsked {
  as: 'zone' | 'bonus' | 'again';
  under?: number;
  moves?: StaysMoved;
  speed?: number;
  on?: ZoneTime[];
  quiet?: boolean;
  once?: boolean;
  eachEntry?: boolean;
  whole?: boolean;
  drifts?: number;
  steered?: boolean;
  meets?: boolean;
  onlyAppearing?: boolean;
  holdSave?: boolean;
  enemies?: boolean;
  moving?: boolean;
  fills?: boolean;
  deals?: number;
  lights?: number | 'area';
}

/**
 * How a caster moves what its spell left: up to so many feet with one of its turn's actions, from its turn
 * after the one it was cast on where that waits till `later`. What `rolls` goes along the ground, over what
 * stands but five feet high and across a drop ten feet wide, and stops at the first creature it rolls into,
 * which makes its save.
 */
export interface StaysMoved {
  feet: number;
  as: 'action' | 'bonus';
  later?: boolean;
  rolls?: boolean;
}

/** One of the ways a spell may be cast: what tells it from the others, and what of the spell it puts in place. */
export type SpellWay = { id: string } & Partial<
  Pick<
    Spell,
    'kind' | 'save' | 'on' | 'targets' | 'area' | 'only' | 'spares' | 'fail' | 'made' | 'gives' | 'eased' | 'as'
  >
>;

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

/** The bonus that comes with how hard a creature is to beat, or with a character's level. */
export function proficiencyOf(levelOrChallenge: number): number {
  return 2 + Math.floor(Math.max(0, Math.ceil(levelOrChallenge) - 1) / 4);
}

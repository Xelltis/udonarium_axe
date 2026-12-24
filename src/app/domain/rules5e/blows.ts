import { rollCastingCheck } from '@axe/domain/rules5e/ability-checks';
import { type AddedOnce, addedOnceBy, addedToAll, addsNow, isToAdd, noteAdded } from '@axe/domain/rules5e/added-once';
import { afterCast, asCast } from '@axe/domain/rules5e/after-cast';
import { ammoFor, eatAway, isOutOfShot, shotsOf, strew, takeShot } from '@axe/domain/rules5e/ammo';
import { isArmOfMonks } from '@axe/domain/rules5e/arming';
import { type AskAbout, type AskOption, decide, decides, PASS } from '@axe/domain/rules5e/asking';
import { kindsForAttack, ofKindsPicked } from '@axe/domain/rules5e/attack-kinds';
import { barsOn, goesWithout } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, EffectOn, Fighter, RollShown, StandingSpell, StruckHit } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  canReact,
  catchesIn,
  comesAt,
  fighterOf,
  friendsOf,
  groundFilledBy,
  hasBoon,
  isDown,
  isTagged,
  isUp,
  takeReaction,
} from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  goingOfArea,
  hasLine,
  hasRoom,
  isEthereal,
  type LineGoing,
  originOf,
  reachesUpTo,
  wayToward,
} from '@axe/domain/rules5e/battle-ground';
import {
  type AttackRolled,
  BlowRange,
  chanceToSave,
  countsNow,
  critsSurely,
  isFriendOf,
  missesSurely,
  modeOfBlow,
  modeOfBlowAt,
  openingAt,
  rangeOfBlow,
  rollAttack,
  rollOnAgainst,
  rollSave,
  type SaveAgainst,
  surerAt,
} from '@axe/domain/rules5e/battle-rolls';
import { keepsHeads, takeHead } from '@axe/domain/rules5e/beheading';
import { bendingsOf, type Bent, bentUse, isBent, payForBends } from '@axe/domain/rules5e/bending';
import { followHit } from '@axe/domain/rules5e/blow-follows';
import { keptBack, ridersOf, useUp, withRiders } from '@axe/domain/rules5e/blow-riders';
import { boltOff } from '@axe/domain/rules5e/bolting';
import { partBonds } from '@axe/domain/rules5e/bonds';
import { bearsOn } from '@axe/domain/rules5e/boon-dice';
import { exposeToFire, ignite, igniteTies } from '@axe/domain/rules5e/burning-webs';
import { hoverBeside, mayCall } from '@axe/domain/rules5e/called-out-of';
import { stirUp } from '@axe/domain/rules5e/calming';
import { drawFate } from '@axe/domain/rules5e/card-drawing';
import { castingOfSpell } from '@axe/domain/rules5e/casting-numbers';
import { mayCastBeside, noteCast } from '@axe/domain/rules5e/casts-a-turn';
import { layCharge } from '@axe/domain/rules5e/charges';
import { drawCircle, nameHarm } from '@axe/domain/rules5e/circle-crossing';
import { cleaveOn } from '@axe/domain/rules5e/cleaving';
import { noteAssailed } from '@axe/domain/rules5e/commanding';
import {
  armourOf,
  attacksLeftOf,
  canSee,
  canSeeAt,
  dropEffects,
  hasCondition,
  isOutOfBreath,
  scoreOf,
  seesAbout,
  seesTrueForm,
  speedOf,
  stopHolding,
  strikeShiftOf,
  takesAttack,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { corrodeStriker, corrodiblesOf, lashOut } from '@axe/domain/rules5e/corroding';
import { coverAgainst, coverFrom } from '@axe/domain/rules5e/cover';
import { doCunningly, strikesCunningly } from '@axe/domain/rules5e/cunning-strikes';
import { cure, curingOf } from '@axe/domain/rules5e/curing';
import { guardWith } from '@axe/domain/rules5e/defending';
import { designatedBy, turnedByCaster } from '@axe/domain/rules5e/designating';
import { dispelAt } from '@axe/domain/rules5e/dispel';
import { type HealingShared, healingShared, missingOf, sharesNamed } from '@axe/domain/rules5e/divided-healing';
import { admittedInto } from '@axe/domain/rules5e/domes';
import { raiseDouble } from '@axe/domain/rules5e/doubles';
import { drawThrough } from '@axe/domain/rules5e/drawn-through';
import { isWeaponBlow as isNamedForWeapon, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { sharingWith } from '@axe/domain/rules5e/entering';
import { deliverVenom, venomStruckWith } from '@axe/domain/rules5e/envenoming';
import { feast } from '@axe/domain/rules5e/fare';
import { oneAfterAnother, slaying } from '@axe/domain/rules5e/favored-foes';
import { deepen } from '@axe/domain/rules5e/festering';
import { seekWaysOf } from '@axe/domain/rules5e/finding';
import {
  type FitAsked,
  isFitFor,
  isInured,
  isNoLarger,
  landsSurely,
  mayStrikeAt,
  riderOf,
} from '@axe/domain/rules5e/fit-for';
import { ram } from '@axe/domain/rules5e/fixtures';
import { throwInto, throwOf } from '@axe/domain/rules5e/flinging';
import { wearBarriers } from '@axe/domain/rules5e/force-cubes';
import { freezeWater } from '@axe/domain/rules5e/freezing';
import { gentleOf } from '@axe/domain/rules5e/gentle-healing';
import { goWhileOpen } from '@axe/domain/rules5e/going-at-once';
import { bareHanded } from '@axe/domain/rules5e/grappling';
import { formIn, gripOf, isAtHand, sheetIn } from '@axe/domain/rules5e/grips';
import { isStored, storedLists, storeSpell } from '@axe/domain/rules5e/guardian-bond';
import { hasThing, letGoOf } from '@axe/domain/rules5e/had-things';
import { goBetween, haul, sendHand } from '@axe/domain/rules5e/hand-deeds';
import { AS_IT_IS, handleWeapons, hasHandsFor, letGoThrown, planToStrike } from '@axe/domain/rules5e/hands';
import { readyHands } from '@axe/domain/rules5e/hands-to-cast';
import {
  type AskedBy,
  askSaves,
  type DamagePart,
  type DamageThrown,
  die,
  type EffectFrom,
  festersAlready,
  grant,
  heal,
  inflict,
  isIllAlready,
  kindsOf,
  lastingOf,
  type OnRolls,
  onRolls,
  partsOf,
  saveAsWronged,
  sharedRollsOf,
  takenIn,
  tellOf,
  wrong,
} from '@axe/domain/rules5e/harm';
import { metalsOf, touchingHeat } from '@axe/domain/rules5e/heated';
import { atopLeap, leapToStrike } from '@axe/domain/rules5e/high-jumps';
import { hitDiceOf } from '@axe/domain/rules5e/hit-dice';
import { laidByPool, takenByPool } from '@axe/domain/rules5e/hp-pools';
import { breakHorde, fendOff, turnTide } from '@axe/domain/rules5e/hunting';
import { hears } from '@axe/domain/rules5e/hushed';
import { itemWaysOf, ON_CREATURE } from '@axe/domain/rules5e/identifying';
import { armsGiven, asImbued, emptyByHit, emptyThrown, filledBy } from '@axe/domain/rules5e/imbued';
import { freeTheLast, imprisonedBy, tellOfEnding } from '@axe/domain/rules5e/imprisoning';
import { easedForRoll, inspiring, throwFor } from '@axe/domain/rules5e/inspired-dice';
import { seal } from '@axe/domain/rules5e/kept-wounds';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { isBlowFromNear, withBlowFromNear } from '@axe/domain/rules5e/knocking-out';
import { isCastNow, mayCastAsRitual, ritualsOfBook, timesPaidFor, withPrices } from '@axe/domain/rules5e/leisurely';
import { lentAsChosen } from '@axe/domain/rules5e/lent-to';
import { lessen, type Lessened, turnOn } from '@axe/domain/rules5e/lessening';
import { askIfLetIn } from '@axe/domain/rules5e/letting-in';
import { cellsWithin, isLit } from '@axe/domain/rules5e/light-sources';
import { hurlBolt } from '@axe/domain/rules5e/lightning-bolts';
import { flashOnLayers, kindle, quenchIn } from '@axe/domain/rules5e/lights';
import { turnsToCast } from '@axe/domain/rules5e/long-casting';
import { shoveLoose } from '@axe/domain/rules5e/loose-things';
import { cutDeep, regrow } from '@axe/domain/rules5e/lopping';
import { bringHand, handSpaceOf, heldByHandOf } from '@axe/domain/rules5e/made-hands';
import { spendOn } from '@axe/domain/rules5e/magic-devices';
import { magicItemOf, takeOutOfPouch } from '@axe/domain/rules5e/magic-items';
import { mayEnter } from '@axe/domain/rules5e/magic-jar';
import { moveMark } from '@axe/domain/rules5e/marks';
import { armourOfImage, breakImage, drawnToImage, hitsImage } from '@axe/domain/rules5e/mirror-images';
import { pulledOf } from '@axe/domain/rules5e/misfiring';
import { steedAlong } from '@axe/domain/rules5e/mounted';
import { swear } from '@axe/domain/rules5e/oaths';
import { outlineIn } from '@axe/domain/rules5e/outlining';
import { castOutside, mayWork } from '@axe/domain/rules5e/outside-spells';
import { dealsDamage, mostDealt, mostThrown, overchannels, wearOut } from '@axe/domain/rules5e/overchannel';
import { isOfShape, shiftOf } from '@axe/domain/rules5e/own-shapes';
import { isAmong } from '@axe/domain/rules5e/pact-arms';
import { goOnFrom, mayParry } from '@axe/domain/rules5e/parrying';
import { floorWaysOf, openDown, openPassage, passageAimedAt } from '@axe/domain/rules5e/passages';
import { askPhantasms, goesAtPhantasm, losePhantasms } from '@axe/domain/rules5e/phantasms';
import { caughtOver, cellsOver } from '@axe/domain/rules5e/places';
import { mayPossess, reachedWithin } from '@axe/domain/rules5e/possessing';
import { riseAtWord, wordAt } from '@axe/domain/rules5e/power-words';
import { harmOnAverage, raisedAgainst } from '@axe/domain/rules5e/protective-fields';
import { beginQuake, quakeOnce } from '@axe/domain/rules5e/quakes';
import { fightsOn } from '@axe/domain/rules5e/raging';
import { raises, raiseUp } from '@axe/domain/rules5e/raising';
import { holdAgain, mostHeld } from '@axe/domain/rules5e/reasserting';
import { goRecklessly, strikeHome, strikesBrutally } from '@axe/domain/rules5e/reckless';
import { seesItself } from '@axe/domain/rules5e/reflections';
import { isOpen, learnFromMiss, openByCrit } from '@axe/domain/rules5e/right-after';
import { ruledSpell, type WaterRuled } from '@axe/domain/rules5e/ruled-water';
import type {
  Ability,
  ActionStep,
  AfterHit,
  AttackAction,
  BoonGiven,
  Creature,
  CreatureAction,
  Curable,
  DamageRoll,
  EffectArea,
  Heeding,
  HitEffect,
  Mastery,
  SaveAsked,
  SaveHold,
  Sighted,
  SlowCasting,
  SmallAction,
  Spell,
  SpellKnown,
  SpellPart,
  SpellsAction,
  StaysAsked,
  Struck,
  WeaponFilled,
} from '@axe/domain/rules5e/rules-data';
import {
  abilityOfBlow,
  cantripTierOf,
  crossedWays,
  inStorm,
  magicOf,
  roundsOf,
  spellInWay,
  turnKind,
} from '@axe/domain/rules5e/rules-data';
import {
  averageOf,
  diceOf,
  diceText,
  type DiceThrown,
  Draw,
  highestOf,
  moreDice,
  rollDice,
  rollDie,
  type RollMode,
} from '@axe/domain/rules5e/rules-dice';
import { turnAway, type TurnedAway } from '@axe/domain/rules5e/sanctuaries';
import { endSpell, noteSaved } from '@axe/domain/rules5e/save-holds';
import { keepScroll, readsScroll, scrollsFor } from '@axe/domain/rules5e/scroll-reading';
import { lastsOn, sculptAhead, sculpts } from '@axe/domain/rules5e/sculpting';
import { isSent, pickedToStrike, sentSpace, sentTo } from '@axe/domain/rules5e/sent-weapons';
import { castShape, reshape } from '@axe/domain/rules5e/shape-casting';
import { shapeWaysOf } from '@axe/domain/rules5e/shapes';
import { asItStands, castingFrom, feetToCast } from '@axe/domain/rules5e/shared-senses';
import { shotsAt } from '@axe/domain/rules5e/shots';
import { isSealedOff, shutAbout, shutIn, shutInAt } from '@axe/domain/rules5e/shutting';
import { layToRest } from '@axe/domain/rules5e/slain-rise';
import { slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import { slotsLent, spendLent } from '@axe/domain/rules5e/slots-lent';
import { burn, isFiery } from '@axe/domain/rules5e/snares';
import { soundOf } from '@axe/domain/rules5e/sounds';
import { absorbedBy } from '@axe/domain/rules5e/spell-absorbing';
import { bendAgainst, bendAhead, bentBeat, empowering, foesAmong, letMarksGo } from '@axe/domain/rules5e/spell-bent';
import { isUnmoved, reflects } from '@axe/domain/rules5e/spell-proof';
import { hasRestedBy, restBySpell } from '@axe/domain/rules5e/spell-rests';
import { heldBySave } from '@axe/domain/rules5e/spell-turning';
import { listsKept, takeOutOfThing } from '@axe/domain/rules5e/spells-in-things';
import { keepsAnother, keptWaysOf } from '@axe/domain/rules5e/spells-kept';
import { healInLight, litBy } from '@axe/domain/rules5e/spirit-lights';
import { settleDying } from '@axe/domain/rules5e/stable';
import { decidesEachTime } from '@axe/domain/rules5e/standing-answers';
import { shootingStopped } from '@axe/domain/rules5e/standing-spells';
import { plainBlow } from '@axe/domain/rules5e/stilled-magic';
import { caughtBy, coveredBy, drawnAside, putBefore, shieldedBy } from '@axe/domain/rules5e/stood-by';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import { broughtAlong, stepBlindly } from '@axe/domain/rules5e/striding';
import {
  castsAt,
  harmThing,
  harmThings,
  holdersOf,
  isStruckThing,
  spotOf,
  strikesThings,
  type StruckThing,
  thingIn,
  thingsIn,
  unmakeThings,
} from '@axe/domain/rules5e/struck-things';
import { callUp, callWaysOf } from '@axe/domain/rules5e/summons';
import { say } from '@axe/domain/rules5e/talked-into';
import type { Asked } from '@axe/domain/rules5e/telling';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { ruleWater } from '@axe/domain/rules5e/tides';
import { sharesTongue } from '@axe/domain/rules5e/tongues';
import { burnToucher } from '@axe/domain/rules5e/touching';
import type { TradeMade } from '@axe/domain/rules5e/trades';
import { isOffGround, witnessesOf } from '@axe/domain/rules5e/trodden-ground';
import { uncork } from '@axe/domain/rules5e/uncorking';
import { unmake } from '@axe/domain/rules5e/unmaking';
import { endByDoing } from '@axe/domain/rules5e/unmasking';
import { mayStepTo, stepTo } from '@axe/domain/rules5e/walking';
import { layersReached, passLayers } from '@axe/domain/rules5e/wall-layers';
import { peelLayer, sectionKindOf } from '@axe/domain/rules5e/wall-sections';
import { shovedByThem } from '@axe/domain/rules5e/wall-shoves';
import { layWall, raiseWall, type WallLaid } from '@axe/domain/rules5e/walls';
import { waveFrom } from '@axe/domain/rules5e/waves';
import { heldAs, isWithAny } from '@axe/domain/rules5e/weapons';
import { isWeaponRuined, wearsArmour } from '@axe/domain/rules5e/wearing';
import { harderBy } from '@axe/domain/rules5e/well-cast';
import { isKeptBackByWind, isTurnedByWind } from '@axe/domain/rules5e/wind-walls';
import { hasForgotten, painOfCasting, wearByWish } from '@axe/domain/rules5e/wish-strain';
import { drawsOnSlots, wishedOf } from '@axe/domain/rules5e/wishing';
import { plantWaysOf } from '@axe/domain/rules5e/withering';
import { wondersOf } from '@axe/domain/rules5e/wonder-tables';
import { castWonder } from '@axe/domain/rules5e/wonders-cast';

/** What somebody can do, out of everything written for it. */
export interface Use {
  as: 'action' | 'bonus' | 'reaction' | 'legendary';
  action: CreatureAction;
  /** The spell cast by it, with what its caster adds. */
  cast?: SpellCast;
  /** Whether it is one of the blows of an attack already begun. */
  pending?: boolean;
  /**
   * Whether it is the one attack the additional action of whoever is hastened goes to, struck ahead of the attacks its
   * own action would begin (see `spendsHaste`).
   */
  hurried?: true;
  /** Whether it is of those that come before the rest of that attack or not at all (see `ActionStep.first`). */
  first?: boolean;
  /** The blows it comes to, for an attack of several that may be struck more ways than one. */
  steps?: ActionStep[];
  /** The spell still in the air it strikes with. */
  standing?: StandingSpell;
  /** The trade it makes, of those its action may (see `SlotTrade`). */
  trade?: TradeMade;
  /** The mastery a blow is struck with, where that is chosen (see `AttackAction.masteries`). */
  way?: Mastery;
  /**
   * The shape it changes whoever does it into, by its id: one of its own, or a creature of the books (see `changesOf`).
   */
  into?: string;
  /** What it makes, by what that goes by among the goods, of all its action may (see `SmallAction.makes`). */
  makes?: string;
  /** Whether it finishes a spell begun on the turn before, its caster slowed (see `SlowCasting`). */
  begun?: boolean;
  /** The turns the spell cast by it takes from here on, this one among them, where that is more than one. */
  chants?: number;
  /** Whether it lets go of a spell cast before, whose magic was held back till now (see `castHeld`). */
  released?: boolean;
  /** Whether that is what a spell left going off at last, which is no doing of its caster's now (see `Spell.charge`). */
  bursts?: true;
  /** Whether that spell was cast to deal the most it can (see `overchannelsHeld`). */
  most?: true;
  /** The guardian its spell is cast into, for that to hold it in place of its doing anything (see `storingFor`). */
  stores?: string;
  /** The one its spell is cast from the space of, in place of its caster's own (see `castThrough`). */
  through?: string;
  /** Whether its spell takes effect by itself out of what kept it, which is no doing of its caster's now. */
  kept?: true;
}

/** A spell as one caster casts it. */
export interface SpellCast {
  spell: Spell;
  known: SpellKnown;
  /** The level it is cast at. */
  level: number;
  /** The level of slot it takes, where it takes one. */
  slot?: number;
  /** How many of the uses of what casts it its caster puts into it, where they choose that (see `SpellKnown.upTo`). */
  charges?: number;
  /**
   * The level of the slot spent to give back a use of what casts it, none being left, which is no slot it is cast
   * with (see `SpellsAction.restoredBySlot`).
   */
  restores?: number;
  /** The rod whose energy the slot is made of, where it is none of its caster's own (see `slotsLent`). */
  rod?: string;
  /** Whether it is cast as a ritual, ten minutes longer and out of no slot. */
  ritual?: true;
  /** The scroll it is read off, by what that goes by, which is gone once it is cast (see `scrollsFor`). */
  scroll?: string;
  /** The way of the spell's it is cast, where the spell has several; `spell` is then the spell that way. */
  way?: string;
  /** The ways its caster has bent it, `spell` being the spell so bent (see `mayBend`). */
  bends?: readonly Bent[];
  /** What its caster settled of the water it rules, `spell` being the spell so settled (see `ruledSpell`). */
  water?: WaterRuled;
  /** The spell cast into it, that it keeps till something comes to pass (see `keptWaysOf`). */
  keeps?: SpellCast;
  /** Whether it is let go of by what kept it, and cast by nobody now (see `letLoose`). */
  isLoosed?: true;
  /** Whether it goes off a while after it was cast, bent already all the ways it is to be (see `castOfCharge`). */
  isLate?: true;
  dc: number;
  bonus: number;
  /** The caster's modifier, for what adds it. */
  plus: number;
  /** The weapon it strikes with, by the name of the blow with it, once its caster has picked one (see `Spell.blow`). */
  weapon?: string;
}

/** What a use is turned on. */
export interface Aim {
  targets?: string[];
  /** Those of whom an area catches that its caster spares it, where the caster picks so (see `areaPickOf`). */
  spared?: string[];
  /** The cell an area is put at or turned toward, or a step is taken to, or one moved is put at. */
  at?: number;
  /** How many feet up off the ground one moved is put, for what moves one where it is put (see `HitEffect.flung`). */
  up?: number;
  /** What its caster settles of the water it rules, for a spell that rules any (see `ruledSpell`). */
  water?: WaterRuled;
  /** The weapon pulled away and put at the cell, by the name of the attack made with it (see `HitEffect.disarms`). */
  item?: string;
  /** Whether what a spell sends out is to strike anybody it is put beside, whichever side they are on. */
  whoever?: boolean;
  /** Where and how a wall is laid, for a spell that raises one. */
  wall?: WallLaid;
  /** The cells of the places it is put at, for a spell that comes in several (see `Spell.places`). */
  points?: number[];
  /** What its caster asks of a spell that answers questions (see `askingOf`). */
  asked?: Asked;
  /** The points drawn out of a store of healing to heal with (see `PooledHealing`). */
  amount?: number;
  /** The hit points each it is turned on gets, in the order they are named, where it divides them (see `Spell.divided`). */
  shares?: number[];
  /** What a store of healing is drawn on to end (see `PooledHealing`). */
  cures?: Curable[];
}

/**
 * What a cast asks a contest by, where its spell asks one in place of a save (see `Spell.contested`): the ability its
 * caster casts by, or the strength of the hand it makes.
 */
export function contestOf({ spell, plus }: SpellCast): { contest?: number; contestHand?: Spell } {
  if (!spell.contested) return {};
  return { contest: plus, ...(spell.hand?.strength === undefined ? {} : { contestHand: spell }) };
}

/**
 * Ends what a spell that holds one at a time does on any but those it is turned on now (see `Spell.holdsOne`), and on
 * everybody where it is turned on a weapon in their hands instead, which is held then in place of them.
 */
function letGoOfOthers(battle: Battle, caster: Fighter, spell: Spell, targets: readonly Fighter[]): Beat[] {
  const isOf = (one: EffectOn): boolean => one.name === spell.id && one.from === caster.id;
  const held = spell.fail?.disarms ? [] : targets;
  return battle.fighters.flatMap((one) => (held.includes(one) ? [] : dropEffects(one, isOf)));
}

/** What an attack is made with, where it is no plain blow. */
interface StrikeWith {
  magical?: boolean;
  plus?: number;
  from?: { held?: boolean; turns?: number; dc?: number; level?: number; hold?: SaveHold };
  /**
   * Has the one who strikes regain half the necrotic damage it deals, however little its target had left, and so many
   * hit points more where that comes to any (see `gentleOf`).
   */
  drain?: { more: number };
  /** Whether a miss deals half of the damage all the same. */
  grazes?: boolean;
  /** Whether it is the attack of a spell. */
  spell?: boolean;
  /** How many more dice at most its rolls that burst add (see `EffectWhen.bursts`). */
  bursts?: number;
  /** Where it comes at its target from, for the cover there is, where that is not where the one striking stands. */
  origin?: Footing;
  /** What whoever strikes does about the dice of what it deals (see `OnRolls`). */
  rethrows?: OnRolls;
  /** What is added to one of the hits of a spell, and whether there are more of them to come after it (see `addsNow`). */
  adds?: readonly AddedOnce[];
  isMoreToCome?: boolean;
  /** Whether nothing comes of it but that it is made (see `raisedAgainst`). */
  vain?: true;
}

/**
 * An attack made by a creature on another, with all that comes of it, and with what the one it was made on goes on to
 * do once it is over, having turned it aside or tried to (see `goOnFrom`), having been hit by it (see `lashOut`) or
 * missed (see `turnTide`), and where whoever made it goes right after it (see `goWhileOpen`). It goes at whoever draws
 * it aside to themselves (see `drawnAside`), or whom the one it is made on has take its place (see `putBefore`); and it
 * is made to no end at one kept by a field that is put up against it (see `raisedAgainst`).
 */
export function strike(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  draw: Draw,
  more: StrikeWith = {}
): Beat[] {
  const leap =
    more.origin || !mayStrikeAt(battle, attacker, target, action) ? 0 : leapToStrike(battle, attacker, action, target);
  if (leap > 0) return atopLeap(attacker, leap, () => strike(battle, attacker, action, target, draw, more));
  noteAssailed(target, attacker);
  const met = goAt(battle, attacker, action, target, draw, more);
  if (!met.target) return met.beats;
  const assault = { by: attacker, name: action.name, harm: harmOnAverage(action.hit), is: 'aimed' as const };
  const field = raisedAgainst(battle, [met.target], assault);
  if (field ? field.isKept(met.target) : isSealedOff(battle, attacker, met.target)) {
    const beats = strikeAt(battle, attacker, action, met.target, draw, { ...more, vain: true });
    letGoThrown(battle, attacker, action, beats, met.target.at);
    return [...met.beats, ...(field?.beats ?? []), ...beats, ...emptyThrown(attacker, action, beats)];
  }
  const drawn = drawnAside(battle, attacker, met.target, action, more.origin);
  if (drawn.target !== met.target) action = { ...action, to: 'ranged', reach: undefined };
  const aimed = putBefore(battle, attacker, drawn.target, action);
  const isNear = isBlowFromNear(battle, attacker, aimed.target, action);
  const beats = withBlowFromNear(battle, attacker, aimed.target, isNear, () =>
    strikeAt(battle, attacker, action, aimed.target, draw, more)
  );
  const done = [
    ...met.beats,
    ...(field?.beats ?? []),
    ...drawn.beats,
    ...aimed.beats,
    ...beats,
    ...goOnFrom(battle, attacker, aimed.target, beats, draw),
    ...lashOut(battle, aimed.target, attacker, beats, draw),
    ...emptyThrown(attacker, action, beats),
  ];
  letGoThrown(battle, attacker, action, beats, aimed.target.at);
  if (isNear) {
    const again = (one: Fighter): Beat[] => strike(battle, attacker, action, one, draw, more);
    done.push(...turnTide(battle, attacker, { action, target: aimed.target, beats, origin: more.origin, again }));
  }
  if (!more.magical) done.push(...breakHorde(battle, attacker, action, aimed.target, draw));
  return [...done, ...goWhileOpen(battle, attacker, draw)];
}

/**
 * Whom an attack goes at past whatever shelters the one it is made at (see `turnAway`), where it may be made at that
 * one at all; one that goes at nobody is made all the same.
 */
function goAt(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  draw: Draw,
  more: StrikeWith
): TurnedAway {
  const mayBeMade = !target.dead && !target.gone && !attacker.dead && attacksLeftOf(battle, attacker) > 0;
  if (!mayBeMade || !mayStrikeAt(battle, attacker, target, action)) return { target, beats: [] };
  const others = (one: Fighter): boolean => blowRangeTo(battle, attacker, action, one, more) !== null;
  const met = turnAway(battle, attacker, target, { goes: 'attack', name: action.name, others }, draw);
  if (!met.target) {
    attacker.spent.hit = undefined;
    takesAttack(battle, attacker);
  }
  return met;
}

/**
 * An attack with all that comes of it but for that. One striking from near into a wall of layers or through it goes
 * through its layers first (see `layersReached`), and strikes only if it is still up after them; one that goes at a
 * likeness of its target (see `goesAtPhantasm`), or at a duplicate a spell made of it (see `drawnToImage`,
 * `hitsImage`), does nothing but put an end to that where it hits.
 */
function strikeAt(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  draw: Draw,
  more: StrikeWith
): Beat[] {
  if (target.dead || target.gone || attacker.dead || !takesAttack(battle, attacker)) return [];
  if (!mayStrikeAt(battle, attacker, target, action)) return [];
  const beats: Beat[] = guardWith(battle, attacker, action, target.id, draw);
  beats.push(...swear(battle, attacker, action, target));
  attacker.spent.hit = undefined;
  beats.push(...hurlBolt(battle, attacker, action, target, draw));
  if (action.bolts?.forgoes) {
    noteAttacked(attacker, target.id);
    return beats;
  }
  action = target.stilled && !attacker.stilled ? plainBlow(attacker, action) : asImbued(attacker, action);
  const feet = feetBetween(battle.ground.grid, attacker, target);
  const range = rangeOfBlow(action, feet) ?? { far: action.to === 'ranged', long: false };
  const shot = takeShot(battle, attacker, action, range.far, target);
  action = shot.action;
  if (!range.far && !more.origin) {
    for (const wall of layersReached(battle, attacker, target)) beats.push(...passLayers(battle, wall, attacker, draw));
    if (!isUp(attacker)) return beats;
  }
  const kinds = kindsForAttack(battle, attacker, target);
  const isVain = more.vain === true;
  const drawn = isVain ? undefined : drawnToImage(battle, attacker, target, draw);
  const isMirrored = drawn?.isImage === true;
  const isSure = !isMirrored && !isVain && landsSurely(attacker, target, action);
  if (!isSure) beats.push(...goRecklessly(battle, attacker, action, range, target));
  const isDecoy = isMirrored || isVain || goesAtPhantasm(battle, attacker, target, draw);
  const isWarded = !isSure && !isMirrored && !isVain;
  const guard = isWarded ? guardedBy(battle, attacker, target, action, range) : null;
  if (guard) beats.push(guard);
  const shielded = isWarded ? shieldedBy(battle, attacker, target, action.name) : null;
  if (shielded) beats.push(shielded.beat);
  const worse = guard ? 1 : 0;
  const brutal = isSure ? undefined : strikesBrutally(battle, attacker, action, range, target, worse);
  const isGivenUp = brutal !== undefined;
  const modeWith = (better: 0 | 1): RollMode =>
    modeOfBlow(battle, attacker, target, range, { action, better, worse, forgoes: isGivenUp });
  const aimedAt: AskAbout = { is: 'attack', who: attacker.id, at: target.id, name: action.name };
  const { mode, aids } = isSure ? { mode: modeWith(0) } : easedForRoll(battle, attacker, aimedAt, modeWith, draw);
  const cover = coverAgainst(attacker, action, coverFrom(battle, more.origin ?? attacker, target), target);
  const warded = range.far ? (traitOf(target, 'missileWard')?.bonus ?? 0) : 0;
  const ac = isMirrored
    ? armourOfImage(target) + cover
    : armourOf(target, attacker) + cover + warded + (shielded?.ac ?? 0);
  const critFrom = leastCritical(attacker, action);
  const shift = strikeShiftOf(attacker, action, battle.edition);
  const settled = isVain || missesSurely(battle, attacker, target, action, range);
  const isBlown = range.far && isTurnedByWind(battle, attacker, target, action);
  const isSpell = battle.spellOf(action.name) !== undefined;
  const about = {
    name: action.name,
    at: target.id,
    ...(settled ? { settled } : {}),
    ...(isSpell ? { spell: true } : {}),
    ...(aids ? { aids } : {}),
  };
  let rolled = isSure
    ? null
    : rollAttack(
        battle,
        attacker,
        action.bonus + shift.hit + openingAt(target, attacker) + surerAt(action, target),
        ac,
        mode,
        critFrom,
        draw,
        about
      );
  const hid = attacker.hidden;
  attacker.hidden = undefined;
  const isHit = (rolled?.hit ?? true) && !settled;
  const answer =
    isHit && !isMirrored ? answerTo(battle, attacker, target, { name: action.name, rolled, ac, range }, draw) : null;
  if (rolled && answer?.turned) rolled = rollOnAgainst(battle, attacker, rolled, ac + answer.more, draw);
  const roll = rolled?.roll;
  const hit = (rolled?.hit ?? true) && !settled;
  const isTelling = rolled?.crit === true && !traitOf(target, 'critProof');
  const crit = hit && (isTelling || critsSurely(battle, attacker, target, feet));
  const told = { who: attacker.id, name: action.name, types: kindsOf(action.hit) };
  beats.push(
    roll
      ? {
          is: 'attack',
          ...told,
          target: target.id,
          roll,
          ac: ac + (answer?.more ?? 0),
          hit,
          crit,
          far: range.far,
          ...(isBlown ? { isBlown } : {}),
        }
      : { is: 'use', ...told, as: battle.turn === attacker.id ? 'action' : 'reaction', targets: [target.id] }
  );
  strew(attacker, shot.shot, hit);
  const venom = venomStruckWith(battle, attacker, action);
  noteAttacked(attacker, target.id);
  if (drawn) beats.push(drawn.beat);
  if (answer) beats.push(...answer.beats);
  const instead = hit && roll && !isDecoy ? hitsImage(battle, attacker, target, draw) : undefined;
  if (instead) beats.push(...(instead.told ?? []), instead.beat);
  const isAtImage = isMirrored || instead?.isImage === true;
  if (target.side !== attacker.side) fightsOn(battle, attacker, 'attacks');
  beats.push(...wrong(battle, target, attacker), ...stirUp(battle, target, 'attack'));
  beats.push(...saveAsWronged(battle, target, attacker, draw));
  beats.push(...spendOnce(battle, attacker, target));
  const isPassing = battle.turn !== attacker.id;
  beats.push(
    ...endByDoing(attacker, 'attacks'),
    ...dropEffects(attacker, ({ boon }) => isPassing && (boon?.endsOnAct === 'any' || boon?.endsOnAct === 'stirs'))
  );
  if (crit && !isAtImage) openByCrit(attacker, target.id);
  if (hit && roll && !isAtImage) beats.push(...fendOff(battle, attacker, target));
  if (!hit) {
    if (isAtImage) return beats;
    beats.push(...learnFromMiss(battle, attacker, target, draw));
    if (action.grazes && !isDecoy) return [...beats, ...graze(battle, attacker, target, action, shift.harm, draw)];
    if (!more.grazes || isDecoy) return beats;
    const plus = (more.plus ?? 0) + addsNow(battle, attacker, target.id, action.name, more.adds, more.isMoreToCome);
    const half = { magical: true, asked: true, share: 0.5, far: range.far, plus };
    const from = { name: action.name, by: attacker.id };
    return [...beats, ...inflict(battle, attacker, target, plainOf(action.hit) ?? {}, from, half, draw)];
  }
  if (action.paidOnHit) {
    const key = action.pool ?? action.name;
    attacker.used[key] = (attacker.used[key] ?? 0) + 1;
  }
  if (isAtImage) return [...beats, ...breakImage(target)];
  if (isDecoy) return [...beats, ...losePhantasms(target)];
  const small = isNoLarger(target, action.maxSize);
  const magical = more.magical === true || (!target.stilled && isMagical(attacker, action));
  const struck = { far: range.far, spell: more.magical === true, mode, brutal };
  const kept = keptBack(battle, attacker, target, action, struck, target.id);
  const { riders, keys: cunning } = strikesCunningly(battle, attacker, target, action, { ...struck, kept }, hid);
  useUp(attacker, riders);
  const caught = caughtBy(battle, attacker, target, action, { far: range.far, roll }, draw);
  if (caught) beats.push(...caught.beats);
  const beheads = rolled?.twenty === true ? action.onTwenty?.beheads : undefined;
  const head = beheads && keepsHeads(battle, target);
  if (head) beats.push(...head.beats);
  const landed = caught?.hit ?? action.hit;
  const hurts = (small ? landed : plainOf(landed)) ?? {};
  const deeper =
    beheads && head?.keeps
      ? { ...hurts, damage: [...(hurts.damage ?? []), { ...beheads, when: 'twenty' as const }] }
      : hurts;
  const effect = withRiders(deeper, ofKindsPicked(riders, kinds));
  const dodged = dodgesHalf(battle, attacker, target, aboutHit(attacker, target, action.name, roll));
  if (dodged) beats.push({ is: 'use', who: target.id, name: UNCANNY_DODGE, as: 'reaction', targets: [attacker.id] });
  const share = (isWeakened(battle, attacker, action) ? 0.5 : 1) * (dodged ? 0.5 : 1);
  const from = {
    name: action.name,
    by: attacker.id,
    held: more.from?.held,
    turns: more.from?.turns,
    level: more.from?.level,
    ...(more.from?.dc ? { save: { ability: 'con' as const, dc: more.from.dc } } : {}),
  };
  const wasBloodied = target.hp * 2 <= target.maxHp;
  const twice = throwsTwice(attacker, action) && savages(battle, attacker, target.id, action);
  if (twice) attacker.spent.savaged = true;
  const { hp: had } = target;
  const before = had + target.tempHp;
  const stood = isUp(target);
  const trample = chargeSaveOf(attacker, action);
  const holding = target.holding;
  const landing = { action, far: range.far };
  const rethrows = oneAfterAnother(
    more.rethrows,
    slaying(battle, attacker, target, action, (beat) => beats.push(beat))
  );
  let gone: Lessened['gone'];
  const meets = (parts: DamagePart[]): Lessened => {
    const lessened = lessen(battle, attacker, target, landing, parts, draw);
    gone = lessened.gone;
    return lessened;
  };
  const dealt = inflict(
    battle,
    attacker,
    target,
    effect,
    from,
    {
      advantage: mode === 'advantage',
      far: range.far,
      run: attacker.spent.run,
      crit,
      critTimes: action.critTimes,
      twenty: rolled?.twenty === true,
      magical,
      struck: strikesWith(battle, action, more.magical, range.far),
      asked: true,
      plus:
        (more.plus ?? 0) + shift.harm + addsNow(battle, attacker, target.id, action.name, more.adds, more.isMoreToCome),
      twice,
      lows: action.lows,
      curses: true,
      meets,
      ...(share < 1 ? { share } : {}),
      ...(more.bursts ? { bursts: more.bursts } : {}),
      ...(rethrows ? { rethrows } : {}),
    },
    draw,
    { hold: more.from?.hold }
  );
  if (action.seals) seal(target, had - target.hp, { name: action.name, by: attacker.id });
  beats.push(...dealt, ...feedOn(battle, attacker, target, dealt, action.name));
  if (head && !head.keeps) beats.push(...takeHead(battle, target, draw));
  if (gone) beats.push(...turnOn(battle, attacker, target, landing, gone, draw));
  if (wasBloodied && target.hp + target.tempHp < before) attacker.spent.blooded = true;
  if (stood && target.hp <= 0 && !range.far) attacker.spent.felled = true;
  attacker.spent.hit = {
    ...hitWith(battle, action, target.id, crit, range.far),
    ...heldOf(target, holding, dealt),
    ...harmedBy(dealt, target.id),
  };
  if (more.drain) {
    const drawn = takenIn(dealt, target).reduce((sum, { type, amount }) => sum + (type === 'necrotic' ? amount : 0), 0);
    const drunk = Math.floor(drawn / 2);
    beats.push(...heal(battle, attacker, drunk > 0 ? drunk + more.drain.more : 0, action.name, attacker.id));
  }
  beats.push(...layOnHit(battle, target, riders.spent, draw));
  beats.push(...dropEffects(attacker, (one) => riders.spent.includes(one)));
  beats.push(...followHit(battle, attacker, target, action, draw));
  beats.push(...deliverVenom(battle, attacker, target, { action, venom, dealt, crit }, draw));
  if (brutal) beats.push(...strikeHome(battle, attacker, target, action, draw));
  beats.push(...doCunningly(battle, attacker, target, cunning, hid, draw));
  attacker.spent.run = undefined;
  if (trample) attacker.spent.charged = target.id;
  if (trample && isUp(target)) {
    beats.push(
      ...askSaves(battle, attacker, [target], trample, { name: action.name, withBlow: true, origin: attacker }, draw)
    );
  }
  const isHarmed = isHarmedBy(dealt, target);
  for (const then of [action.then, ...(action.asks ?? [])]) {
    if (!then || (then.onceATurn && attacker.spent.askedIn === (battle.turn ?? ''))) continue;
    if (then.onceATurn) attacker.spent.askedIn = battle.turn ?? '';
    if (
      deepen(target, attacker, action.name, then.fail?.festers) ||
      (then.ifHarmed && !isHarmed) ||
      !isAskedOf(battle, attacker, target, then, action.name) ||
      !choosesTo(battle, attacker, target, then, action.name)
    )
      continue;
    const asked = {
      name: action.name,
      ...(battle.spellOf(action.name) ? { spell: true, level: more.from?.level } : {}),
      inuredAs: riderOf(action.name),
      withBlow: true,
      origin: more.origin ?? attacker,
      taken: takenIn(dealt, target),
    };
    const ones = then.around === undefined ? [target] : allAbout(battle, attacker, target, then);
    beats.push(...askSaves(battle, attacker, ones, then, asked, draw));
  }
  beats.push(...emptyByHit(attacker, action));
  if (action.onTwenty && (crit || rolled?.twenty)) {
    beats.push(...atTwenty(battle, attacker, target, action, { isTwenty: rolled?.twenty === true, had }, draw));
  }
  beats.push(...corrodeStriker(battle, attacker, target, action, { far: range.far, dealt: isHarmed }));
  eatAway(attacker, shot.shot, target, isHarmed);
  if (!range.far)
    beats.push(...burnToucher(battle, attacker, target, action, draw), ...flashAt(battle, attacker, target, draw));
  beats.push(...cleaveOn(battle, attacker, action, target, draw));
  if (battle.turn !== attacker.id) beats.push(...followInPassing(battle, attacker, draw));
  return beats;
}

/** Whoever is as near one struck as what follows the blow asks everybody there, with that one (see `SaveAsked.around`). */
export function allAbout(
  { fighters, ground }: Battle,
  attacker: Fighter,
  target: Fighter,
  { around = 0, sparesSelf }: Pick<SaveAsked, 'around' | 'sparesSelf'>
): Fighter[] {
  return fighters.filter(
    (one) =>
      one === target ||
      (!one.dead &&
        !one.gone &&
        !(sparesSelf && one === attacker) &&
        feetBetween(ground.grid, target, one) <= around &&
        hasLine(ground, target, one))
  );
}

/** Notes whom a fighter has attacked since its turn began. */
function noteAttacked({ spent }: Fighter, target: string): void {
  spent.apart?.push(target);
  spent.attacked = [...(spent.attacked ?? []), target];
}

/**
 * Strikes a thing with an attack, a section of a wall or any other (see `StruckThing`): whether it lands is down to the
 * one striking alone, and the cover there is, as a thing has no way to dodge or ward itself; and it deals the damage of
 * the blow and what goes with every blow, but nothing the books give against a creature alone.
 */
export function strikeThing(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  struck: StruckThing,
  draw: Draw,
  more: Omit<StrikeWith, 'from' | 'drain' | 'spell'> = {}
): Beat[] {
  if (attacker.dead || struck.hp <= 0 || !strikesThings(action) || !takesAttack(battle, attacker)) return [];
  const beats: Beat[] = guardWith(battle, attacker, action, struck.id, draw);
  action = asImbued(attacker, action);
  attacker.spent.hit = undefined;
  const spot = spotOf(battle, more.origin ?? attacker, struck);
  beats.push(...hurlBolt(battle, attacker, action, spot.at, draw));
  const range = rangeOfBlow(action, spot.feet) ?? { far: action.to === 'ranged', long: false };
  const shot = takeShot(battle, attacker, action, range.far);
  action = shot.action;
  beats.push(...goRecklessly(battle, attacker, action, range));
  const modeWith = (more: 0 | 1): RollMode =>
    modeOfBlowAt(battle, attacker, spot.at, range, action, holdersOf(struck), more);
  const aimedAt: AskAbout = { is: 'attack', who: attacker.id, at: struck.id, name: action.name };
  const { mode, aids } = easedForRoll(battle, attacker, aimedAt, modeWith, draw);
  const ac = struck.ac + coverAgainst(attacker, action, spot.cover);
  const shift = strikeShiftOf(attacker, action, battle.edition);
  const rolled = rollAttack(
    battle,
    attacker,
    action.bonus + shift.hit,
    ac,
    mode,
    leastCritical(attacker, action),
    draw,
    {
      name: action.name,
      at: struck.id,
      ...(battle.spellOf(action.name) ? { spell: true } : {}),
      ...(aids ? { aids } : {}),
    }
  );
  attacker.hidden = undefined;
  beats.push({
    is: 'attack',
    who: attacker.id,
    target: struck.id,
    name: action.name,
    roll: rolled.roll,
    ac,
    hit: rolled.hit,
    crit: rolled.hit && rolled.crit,
    far: range.far,
    types: kindsOf(action.hit),
  });
  beats.push(...spentByBlow(attacker));
  beats.push(...endByDoing(attacker, 'attacks'));
  letGoThrown(battle, attacker, action, beats, spot.at.at);
  strew(attacker, shot.shot, rolled.hit);
  venomStruckWith(battle, attacker, action);
  if (!rolled.hit && more.grazes) {
    const rethrows = inspiring(battle, attacker, { name: action.name, at: struck.id }, draw, tellOf(beats));
    const plus = (more.plus ?? 0) + addsNow(battle, attacker, struck.id, action.name, more.adds, more.isMoreToCome);
    const splash = { advantage: false, far: range.far, plus, share: 0.5, rethrows };
    const parts = partsOf(
      battle,
      plainOf(action.hit) ?? {},
      attacker,
      undefined,
      splash,
      draw,
      sectionKindOf(struck.takes)
    );
    return [...beats, ...harmThing(battle, struck, parts, { by: attacker.id, name: action.name })];
  }
  if (!rolled.hit) return [...beats, ...emptyThrown(attacker, action, beats)];
  if (action.paidOnHit) {
    const key = action.pool ?? action.name;
    attacker.used[key] = (attacker.used[key] ?? 0) + 1;
  }
  const how = { far: range.far, spell: more.magical === true, mode };
  const kept = keptBack(battle, attacker, undefined, action, how, struck.id);
  const riders = ridersOf(battle, attacker, undefined, action, { ...how, kept });
  useUp(attacker, riders);
  const effect = withRiders(plainOf(hitOn(struck, action)) ?? {}, riders);
  const when = {
    advantage: mode === 'advantage',
    far: range.far,
    run: attacker.spent.run,
    crit: rolled.crit,
    critTimes: action.critTimes,
    twenty: rolled.twenty,
    plus:
      (more.plus ?? 0) + shift.harm + addsNow(battle, attacker, struck.id, action.name, more.adds, more.isMoreToCome),
    ...(isWeakened(battle, attacker, action) ? { share: 0.5 } : {}),
    ...(more.bursts ? { bursts: more.bursts } : {}),
    rethrows: oneAfterAnother(
      more.rethrows,
      inspiring(battle, attacker, { name: action.name, at: struck.id }, draw, tellOf(beats))
    ),
    ...(action.mostAtThings ? { most: action.hit?.damage } : {}),
  };
  const parts = partsOf(battle, effect, attacker, undefined, when, draw, sectionKindOf(struck.takes));
  const dealt = harmThing(battle, struck, parts, { by: attacker.id, name: action.name });
  beats.push(...dealt);
  if (action.ignites) beats.push(...ignite(battle, struck.id));
  beats.push(...dropEffects(attacker, (one) => riders.spent.includes(one)));
  attacker.spent.run = undefined;
  attacker.spent.hit = {
    ...hitWith(battle, action, struck.id, rolled.crit, range.far),
    thing: true,
    ...harmedBy(dealt, struck.id),
  };
  if (rolled.crit) openByCrit(attacker, struck.id);
  return [...beats, ...emptyThrown(attacker, action, beats)];
}

/** What a blow does to a thing: nothing of what it deals things alone to one that somebody wears or carries. */
function hitOn({ of }: StruckThing, { hit }: AttackAction): HitEffect | undefined {
  return of === undefined || !hit?.damage ? hit : { ...hit, damage: hit.damage.filter(({ thing }) => !thing) };
}

/** Whether a blow is an unarmed strike, as the rules name one. */
export function isUnarmed(action: AttackAction): boolean {
  return /\bUnarmed Strike$/.test(action.name);
}

/**
 * A hit struck with an attack, on whom or what, and whether it was a critical hit: a weapon to strike with from near is
 * one as it is thrown as well by the newer rules, and by the older only as it is struck with from near.
 */
function hitWith(
  { edition, turn }: Battle,
  action: AttackAction,
  target: string,
  crit: boolean,
  far: boolean
): StruckHit {
  const unarmed = isUnarmed(action);
  const armed = !unarmed && isWeaponBlow(action);
  return {
    target,
    crit,
    name: action.name,
    melee: (armed || unarmed) && action.to !== 'ranged' && !(far && edition === '5.1'),
    ...(unarmed ? { unarmed } : {}),
    ...(armed ? { armed } : {}),
    ...(armed && action.arm ? { arm: action.arm } : {}),
    ...(turn === undefined ? {} : { in: turn }),
  };
}

/** Whether what came of a hit dealt whoever or whatever it struck any damage, as it is noted of the hit. */
function harmedBy(dealt: readonly Beat[], id: string): Pick<StruckHit, 'harmed'> {
  const isHarm = (beat: Beat): boolean => (beat.is === 'hurt' || beat.is === 'struck') && beat.amount > 0;
  return dealt.some((beat) => isHarm(beat) && 'who' in beat && beat.who === id) ? { harmed: true } : {};
}

/**
 * What a hit dealt one who was holding a spell, and the save that one rolled for it, where it still holds the spell:
 * for what is cast after the hit to be held against as one damage with it (see `StruckHit.held`).
 */
function heldOf(target: Fighter, holding: string | undefined, dealt: readonly Beat[]): Pick<StruckHit, 'held'> {
  if (!holding) return {};
  const sum = dealt.reduce((all, beat) => (beat.is === 'hurt' && beat.who === target.id ? all + beat.amount : all), 0);
  const save = dealt.find((beat) => beat.is === 'save' && beat.who === target.id && beat.name === holding);
  return { held: { sum, ...(save?.is === 'save' ? { roll: save.roll } : {}) } };
}

/**
 * The hit a fighter struck last, in the turn it is, where a spell of an id is cast immediately after such a hit, or
 * what works as one is done (see `AfterHit`): one struck with what that is to be, on a creature where it is to be on
 * one, that the same has not followed yet.
 */
export function hitFor(battle: Battle, fighter: Fighter, asked: AfterHit, id = ''): StruckHit | undefined {
  const { hit, followed } = fighter.spent;
  if (!hit || hit.in !== battle.turn || hit.done?.includes(id) || (asked.once && followed?.includes(id)))
    return undefined;
  const isBy: Record<AfterHit['by'], boolean | undefined> = {
    melee: hit.melee,
    weapon: hit.armed,
    unarmed: hit.unarmed,
    monks: hit.unarmed || isArmOfMonks(battle.edition, hit.arm),
    any: true,
  };
  if (
    !isBy[asked.by] ||
    (asked.with && !isWithAny(hit.name, asked.with) && !isAmong(fighter.creature, hit.name, asked.with)) ||
    (asked.harming && !hit.harmed)
  )
    return undefined;
  if (hit.thing) return asked.creature ? undefined : thingIn(battle, hit.target) && hit;
  const target = fighterOf(battle, hit.target);
  const isMarked = (one: EffectOn): boolean => one.name === asked.marked && one.from === fighter.id;
  if (asked.marked && !target?.effects.some(isMarked)) return undefined;
  return target && !target.dead && !target.gone && isNoLarger(target, asked.noLarger) ? hit : undefined;
}

/**
 * Notes what followed a hit, which follows no hit twice, nor any other in the turn where it is done but once in one.
 */
function noteFollowed({ spent }: Fighter, hit: StruckHit, { id, afterHit }: Spell): void {
  spent.hit = { ...hit, done: [...(hit.done ?? []), id] };
  if (afterHit?.once) spent.followed = [...(spent.followed ?? []), id];
}

/**
 * What somebody does after a hit it struck in the turn of somebody else, of what takes neither an action nor a bonus
 * action: one thing after another as it is asked, for as long as there is one. One left to itself spends what it has at
 * least half of left, and a slot after a critical hit alone.
 */
function followInPassing(battle: Battle, attacker: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const isPlenty = ({ action, cast }: ReactionCast): boolean =>
    cast.slot || cast.restores
      ? attacker.spent.hit?.crit === true
      : ((attacker.used[action.pool ?? action.name] ?? 0) + (cast.charges ?? 1) - 1) * 2 <= (action.perDay ?? Infinity);
  for (;;) {
    const { hit } = attacker.spent;
    const uses = castsOf(battle, attacker, 'bonus').filter(
      (use): use is ReactionCast => use.cast?.spell.afterHit !== undefined && use.cast.spell.cast === 'free'
    );
    if (!hit || uses.length < 1 || !isUp(attacker)) break;
    const options = uses.map((use) => optionOfCast(use, attacker));
    const about = { is: 'struck', who: attacker.id, at: hit.target, name: hit.name } as const;
    const plenty = uses.filter(isPlenty);
    const most = plenty.filter(({ cast }) => cast.charges && cast.spell.id === plenty[0].cast.spell.id).pop();
    const own = uses.indexOf(most ?? plenty[0]);
    const pick = decide(battle, attacker, about, options, () => options[own]?.id ?? PASS);
    const use = uses[options.findIndex(({ id }) => id === pick)];
    if (!use) break;
    const spared = spendOn(battle, attacker, use, draw);
    beats.push(...castSpell(battle, attacker, use, { targets: [hit.target] }, draw), ...spared);
  }
  attacker.spent.hit = undefined;
  return beats;
}

/**
 * Whether a save that follows a blow of a name is asked of whoever it hit: of one the blow brought down as well where
 * failing it takes of the most hit points one has, lays a curse or a disease on one, or slays; and of nobody all it would
 * bring lies on already, but where that wastes one anew (see `Wasting.anew`), nor of one inured to it.
 */
export function isAskedOf(battle: Battle, attacker: Fighter, target: Fighter, then: SaveAsked, name: string): boolean {
  const lasts =
    then.fail?.maxHpDown !== undefined || then.fail?.gives?.ails !== undefined || then.fail?.dies !== undefined;
  if (!(isUp(target) || (lasts && isDown(target))) || !takesHoldOf(battle, attacker, target, { ...then, name }))
    return false;
  if (then.fail?.festers && festersAlready(target, then.fail.festers)) return false;
  const deepens = then.fail?.conditions?.some(({ wastes }) => wastes?.anew) === true;
  if (then.fail && !deepens && isIllAlready(target, name, then.fail)) return false;
  if (isInured(target, riderOf(name), attacker)) return false;
  return then.atMostHp === undefined || target.hp <= then.atMostHp;
}

/**
 * Whether one who struck somebody has the save that follows the blow rolled, which it may let be where that is its to
 * say (see `SaveAsked.may`): left to itself, it does as that would put the other down who stands yet.
 */
function choosesTo(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { may, fail }: SaveAsked,
  name: string
): boolean {
  if (may === undefined) return true;
  const isNews = fail?.conditions?.some((one) => !hasCondition(target, one.is)) !== false;
  const about = { is: 'struck', who: attacker.id, at: target.id, name } as const;
  return decide(battle, attacker, about, [{ id: may, name: may }], () => (isNews ? may : PASS)) === may;
}

/** Whether two are near enough one another for a spell to be cast on both at once (see `Spell.within`). */
export function mayShare({ ground }: Battle, spell: Spell | undefined, one: Footing, other: Footing): boolean {
  return spell?.within === undefined || feetBetween(ground.grid, one, other) <= spell.within;
}

/**
 * Whether a spell goes on from the first it is cast at to another, creatures or things: within so many feet of that one,
 * with nothing in the way from there (see `Spell.branches`).
 */
export function mayBranch(
  { ground }: Battle,
  { branches = -1 }: Spell,
  first: Fighter | StruckThing,
  other: Fighter | StruckThing
): boolean {
  const spotsOf = (one: Fighter | StruckThing): readonly Footing[] => (isStruckThing(one) ? one.spots : [one]);
  return spotsOf(first).some((from) =>
    spotsOf(other).some(
      (to) => feetBetween(ground.grid, from, to) <= branches && hasLine(ground, from, to, { spell: true })
    )
  );
}

/** A spell as it takes hold of those it goes on to from the first it is cast at, whom its caster need not see. */
export function onward<Asked extends Pick<Spell, 'sighted'>>(spell: Asked): Asked {
  return { ...spell, sighted: undefined };
}

/**
 * Whether somebody perceives another as it has to for something it turns on that one: sees them, or hears them where
 * that does as well. Anybody may always turn on itself what it may turn on others.
 */
function perceives(battle: Battle, source: Fighter, target: Fighter, sighted: Sighted | undefined): boolean {
  if (!sighted || canSee(battle, source, target)) return true;
  return sighted === 'orHeard' && hears(battle, source, target);
}

/**
 * Whether somebody is of those an effect takes hold of at all: of its kinds where it names any, none of those
 * it spares, no larger than the largest it holds, seen by whoever does it where it is to be, taking them in as it needs
 * to (see `Heeding`), understanding them where it is to, seeing what appears about it where it is to, and holding a
 * weapon where what it does is pull one away (see `HitEffect.disarms`), or anything that corrodes where it does that
 * (see `HitEffect.corrodes`), or a thing of metal where it heats that. One that lies on the ground takes hold of nobody
 * up off that.
 */
export function takesHoldOf(
  battle: Battle,
  source: Fighter,
  target: Fighter,
  asked: Pick<
    SaveAsked,
    | 'only'
    | 'onlyIds'
    | 'swimmers'
    | 'grounded'
    | 'alignedTo'
    | 'spares'
    | 'sparesSelf'
    | 'maxSize'
    | 'heeds'
    | 'leastInt'
    | 'mostInt'
    | 'fail'
    | 'sharesTongue'
    | 'seen'
    | 'sighted'
    | 'trueForm'
    | 'strikesWith'
  > &
    FitAsked & {
      stays?: Pick<StaysAsked, 'grounded'>;
      quakes?: Spell['quakes'];
      id?: string;
      text?: string;
      pouch?: boolean;
      rests?: Spell['rests'];
      imbues?: WeaponFilled;
      gives?: Pick<BoonGiven, 'acBase'>;
      priced?: Spell['priced'];
    }
): boolean {
  if (!isFitFor(battle, source, target, asked)) return false;
  const { id = '', imbues } = asked;
  if (imbues && filledBy(battle, target, { id, imbues }, source.id).length < 1) return false;
  if (asked.strikesWith && !blowsOfDeed(battle, source, asked).some((one) => blowRangeTo(battle, source, one, target)))
    return false;
  if (asked.sparesSelf && target.id === source.id) return false;
  if (asked.priced && isTooDear(battle, asked.priced, target)) return false;
  if (isKeptBackByWind(battle, source, target, asked)) return false;
  if (asked.rests && hasRestedBy(target, asked.id)) return false;
  if ((asked.stays?.grounded || asked.quakes) && isOffGround(target)) return false;
  if (asked.gives?.acBase !== undefined && wearsArmour(target)) return false;
  if (!isNoLarger(target, asked.maxSize) || spares(target, asked.spares)) return false;
  if (asked.fail?.disarms && weaponsHeldBy(battle, target).length < 1) return false;
  if (asked.fail?.heats && metalsOf(battle, target).length < 1) return false;
  if (asked.fail?.corrodes && corrodiblesOf(battle, target, asked.fail.corrodes).length < 1) return false;
  const int = scoreOf(target, 'int');
  if (int < (asked.leastInt ?? 0) || int > (asked.mostInt ?? Infinity)) return false;
  if (!perceives(battle, source, target, asked.sighted)) return false;
  if (asked.heeds && !heeds(battle, target, source, asked.heeds)) return false;
  if (asked.sharesTongue && !sharesTongue(source, target)) return false;
  if (asked.trueForm && !seesTrueForm(battle, target, source)) return false;
  if (asked.seen && !seesAbout(battle, target)) return false;
  if (asked.fail?.possesses && !mayPossess(battle, source, target)) return false;
  if (asked.fail?.jars && !mayEnter(battle, source, target)) return false;
  if (asked.onlyIds && !asked.onlyIds.includes(target.creature.id)) return false;
  if (asked.swimmers && !target.creature.speed.swim) return false;
  if (asked.grounded && isOffGround(target)) return false;
  if (asked.alignedTo && !new RegExp(`\\b${asked.alignedTo}\\b`).test(target.creature.alignment ?? '')) return false;
  return !asked.only || asked.only.some((kind) => isOfKind(target, kind)) || !!reachedWithin(battle, target, asked);
}

/**
 * Whether what one gives by an action, or heals by it, is for another at all, however far off: of no kind it does
 * nothing for, seen by whoever gives it, and heeding it as it has to; and with less than half of all they have, for what
 * brings nobody past that.
 */
export function isMeantFor(battle: Battle, giver: Fighter, one: Fighter, action: SmallAction): boolean {
  const { on, only, sighted, heeds: heeding } = action;
  if (spares(one, action.spares) || (only && !spares(one, only)) || !comesAt(giver, one)) return false;
  if (action.upToHalf && missingOf(one, true) < 1) return false;
  if (one === giver) return on !== 'others';
  if (on === 'self' || (sighted && !canSee(battle, giver, one))) return false;
  return !heeding || heeds(battle, one, giver, heeding);
}

/**
 * Whether what one gives by an action may be given to another from where it stands: by a touch, where no range is told.
 */
export function mayBeGiven(battle: Battle, giver: Fighter, one: Fighter, action: SmallAction): boolean {
  const isNear = one === giver || feetBetween(battle.ground.grid, giver, one) <= (action.range ?? 5);
  return isNear && isMeantFor(battle, giver, one, action);
}

/** Whether a spell takes something for each hit die of its target of which the party has not enough for this one. */
function isTooDear(battle: Battle, priced: NonNullable<Spell['priced']>, { creature }: Fighter): boolean {
  const dice = Math.max(1, hitDiceOf(creature));
  return timesPaidFor(battle, { priced }, 'hitDie', dice) < dice;
}

/** Whether somebody takes in another as something needs: sees them, or hears them, not being deafened. */
function heeds(battle: Battle, one: Fighter, other: Fighter, heeding: Heeding): boolean {
  const sees = canSee(battle, one, other);
  const isHeard = hears(battle, one, other);
  const takes: Record<Heeding, boolean> = {
    see: sees,
    hear: isHeard,
    seeOrHear: sees || isHeard,
    seeAndHear: sees && isHeard,
  };
  return takes[heeding];
}

/**
 * What a 20 on the die does with a weapon that does more for it, besides the harm that adds and any head it takes: a
 * save asked, for as long as anything is left of what that draws on (see `TwentyEffect.spends`), or a limb off (see
 * `cutDeep`). One that asks it for any critical hit does so with no 20 as well, and one that asks it of nobody with
 * more hit points than so many goes by those they `had` as it struck.
 */
function atTwenty(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  { isTwenty, had }: { readonly isTwenty: boolean; readonly had: number },
  draw: Draw
): Beat[] {
  const { then, spends, onCrit, mostHp = Infinity, lops, wearies } = action.onTwenty ?? {};
  const from = { name: action.name, by: attacker.id, origin: attacker };
  const beats = isTwenty ? cutDeep(battle, target, { lops, wearies }, from, draw) : [];
  if (!then || (!isTwenty && !onCrit) || had > mostHp || !isAskedOf(battle, attacker, target, then, action.name))
    return beats;
  if (spends !== undefined && usesLeftOf(attacker, spends) < 1) return beats;
  beats.push(...askSaves(battle, attacker, [target], then, from, draw));
  if (spends !== undefined && target.dead) attacker.used[spends] = (attacker.used[spends] ?? 0) + 1;
  return beats;
}

/** The temporary hit points whoever strikes gains by the harm that did (see `DamageRoll.feeds`). */
function feedOn(battle: Battle, attacker: Fighter, target: Fighter, dealt: readonly Beat[], name: string): Beat[] {
  const taken = takenIn(dealt, target);
  const kinds = taken.filter(({ feeds }) => feeds === 'kind').map(({ type }) => type);
  const gained = taken.reduce(
    (sum, { type, amount, feeds }) => sum + (feeds === 'itself' || kinds.includes(type) ? amount : 0),
    0
  );
  return gained > 0 ? shield(battle, attacker, gained, { name }) : [];
}

/** Whether a blow is struck with magic, by what it is struck with, what fills that for now, or who strikes it. */
export function isMagical(attacker: Fighter, { name, magical }: AttackAction): boolean {
  if (attacker.stilled) return false;
  const isFilled = boonsOf(attacker).some(({ arms }) => arms?.magical === true && arms.weapon === name);
  return magical === true || isFilled || traitOf(attacker, 'magicWeapons') !== undefined;
}

/** What a blow strikes with, as far as that counts for how it is taken (see `takesAs`). */
export function strikesWith({ edition }: Battle, action: AttackAction, isSpell = false, far = false): Struck {
  if (isSpell || action.spell) return { by: 'spell' };
  const { name, metal, through, to } = action;
  const by = isNamedForWeapon(edition, name) ? 'weapon' : 'body';
  const from = far ? { far: to === 'ranged' && !action.hurled ? ('shot' as const) : ('afar' as const) } : {};
  return { by, ...from, ...(metal ? { metal } : {}), ...(through ? { through } : {}) };
}

/**
 * How a blow goes to somebody so many feet off, as a wall in the way sees it: as a ranged attack where it is struck
 * from afar, of magic where it is magic or the spell it is of makes it so, and as a spell where it is one.
 */
export function goingOfBlow(
  attacker: Fighter,
  action: AttackAction,
  feet: number,
  { magical = false, spell = false }: { magical?: boolean; spell?: boolean } = {}
): LineGoing {
  const far = rangeOfBlow(action, feet)?.far ?? action.to === 'ranged';
  const shot = magical || isMagical(attacker, action) ? 'magic' : 'plain';
  return { ...(far ? { shot } : {}), ...(spell ? { spell } : {}) };
}

/**
 * How a blow gets to somebody from where whoever strikes it stands: null where it does not, being out of its reach or
 * behind what stops it, as a weapon shot or thrown where a spell stops that is (see `shootingStopped`). One it has to
 * leap up to reach it strikes at the top of that (see `leapToStrike`).
 */
export function blowRangeTo(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  more: { magical?: boolean; spell?: boolean; origin?: Footing } = {}
): BlowRange | null {
  const leap = more.origin ? 0 : leapToStrike(battle, attacker, action, target);
  const from = more.origin ?? (leap > 0 ? { ...attacker, up: leap } : attacker);
  const feet = feetBetween(battle.ground.grid, from, target);
  const range = rangeOfBlow(action, feet);
  if (!range || !hasLine(battle.ground, from, target, goingOfBlow(attacker, action, feet, more))) return null;
  if (range.far && isWeaponBlow(action) && shootingStopped(battle, attacker, target)) return null;
  if (!hasHandsFor(battle, attacker, action, range.far) || isOutOfShot(battle, attacker, action, range.far))
    return null;
  return mayStrikeAt(battle, attacker, target, action) ? range : null;
}

/**
 * What a blow that grazes deals one it misses: the ability it is struck with, as it is now, of the kind of its weapon.
 */
function graze(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  shift: number,
  draw: Draw
): Beat[] {
  const type = action.hit?.damage?.[0]?.type;
  const dealt = (action.plus ?? 0) + shift;
  if (!type || dealt < 1) return [];
  const from = { name: action.name, by: attacker.id };
  const magical = !target.stilled && isMagical(attacker, action);
  return inflict(
    battle,
    attacker,
    target,
    { damage: [{ dice: `${dealt}`, type }] },
    from,
    { magical, struck: strikesWith(battle, action), asked: true },
    draw
  );
}

/** Whether the dice of a blow may be thrown twice as it hits: one with a weapon, once a turn. */
export function throwsTwice(attacker: Fighter, action: AttackAction): boolean {
  const isArmed = isWeaponBlow(action) && !isUnarmed(action);
  return isArmed && !attacker.spent.savaged && traitOf(attacker, 'savageAttacker') !== undefined;
}

/** Whether one who may throw the dice of a blow twice does, asked as it hits; one left to itself does at once. */
function savages(battle: Battle, attacker: Fighter, at: string, { name }: AttackAction): boolean {
  const called = traitOf(attacker, 'savageAttacker')?.name ?? '';
  const about = { is: 'struck', who: attacker.id, at, name } as const;
  return decidesEachTime(battle, attacker, about, { id: called, name: called }, () => true);
}

/** What an attack does to somebody too big for the rest of it. */
function plainOf(hit: HitEffect | undefined): HitEffect | undefined {
  return hit?.damage ? { damage: hit.damage } : undefined;
}

/** The save a run straight at somebody asks of them, where a trait does. */
function chargeSaveOf(attacker: Fighter, action: AttackAction): SaveAsked | undefined {
  const charge = traitOf(attacker, 'charge');
  if (!charge || charge.with !== action.name || (attacker.spent.run ?? 0) < (charge.moved ?? 20)) return undefined;
  return charge.then;
}

/** The kind of those who never sleep, as elves, and those nothing tires. */
export const SLEEPLESS = 'sleepless';

/** The kind of those nothing can charm, whom what works by charming leaves be. */
export const CHARMLESS = 'charmless';

/** The kind of those no poison touches, whom what works by being breathed in leaves be. */
export const BREATHLESS = 'breathless';

/** The kind of those with no body, which go through what is solid. */
const INCORPOREAL = 'incorporeal';

/** Whether no poison touches a creature, by what it is or by something on it. */
function isPoisonProof(target: Fighter): boolean {
  const { immune, conditionImmune } = target.creature;
  if (immune?.includes('poison') || conditionImmune?.includes('poisoned')) return true;
  return boonsOf(target).some((one) => one.immune?.includes('poison') || one.proofAgainst?.includes('poisoned'));
}

/** Whether a creature is of a kind an effect does not touch, by its type or by a word in its tags. */
export function isOfKind(target: Fighter, kind: string): boolean {
  const { tags, conditionImmune } = target.creature;
  if (kind === INCORPOREAL) return traitOf(target, 'incorporeal') !== undefined;
  if (kind === CHARMLESS) return conditionImmune?.includes('charmed') === true;
  if (kind === BREATHLESS) return isPoisonProof(target);
  if (kind === SLEEPLESS) return tags?.includes('elf') === true || conditionImmune?.includes('exhaustion') === true;
  return countsAsOneOf(target.creature, [kind]) || tags?.includes(kind) === true;
}

function spares(target: Fighter, kinds: readonly string[] | undefined): boolean {
  return kinds?.some((kind) => isOfKind(target, kind)) ?? false;
}

/**
 * Lays on whom a blow hit what the boons of the one who struck it that it used up lay on whom they hit (see
 * `BoonGiven.onHit`), for as long as the spell of each lasts.
 */
function layOnHit(battle: Battle, target: Fighter, spent: readonly EffectOn[], draw: Draw): Beat[] {
  return spent.flatMap((one) => {
    const laid = one.boon?.onHit;
    const from = { name: one.name, by: one.from, turns: one.turns, held: one.held, level: one.level };
    return laid ? grant(battle, target, laid, from, draw) : [];
  });
}

/**
 * Uses up what made a blow at its target easier or harder for the first blow it bears on, and what the one who
 * struck had for one blow. The light something used up so sheds stays for as long as it was to last, and so does how it
 * slows the one it is on.
 */
function spendOnce(battle: Battle, attacker: Fighter, target: Fighter): Beat[] {
  const spends = (one: EffectOn): boolean =>
    one.boon?.once === true &&
    (one.boon.easyToHit === true ||
      one.boon.hardToHit === true ||
      (one.boon.struckBetter !== undefined && one.from !== attacker.id)) &&
    (!one.boon.ownOnly || one.from === attacker.id) &&
    (!one.boon.forFriends || isFriendOf(battle, one.from, attacker)) &&
    countsNow(battle, one);
  for (const one of target.effects.filter(spends)) {
    const { once: _once, easyToHit: _easy, hardToHit: _hard, ...lasting } = one.boon ?? {};
    if (lasting.sheds || lasting.speedTimes !== undefined) one.boon = lasting;
  }
  return [...dropEffects(target, spends), ...spentByBlow(attacker)];
}

/** What goes from one striking as they strike: what makes the next blow they strike better or worse. */
function spentByBlow(attacker: Fighter): Beat[] {
  return dropEffects(
    attacker,
    (one) =>
      one.boon?.once === true &&
      (one.boon.attacksBadly === true || one.boon.attacksWell === true || bearsOn(one.boon, 'attack'))
  );
}

/** Has the light about one who is guarded so flash at a creature of the kinds it is against that hit it from near. */
function flashAt(battle: Battle, attacker: Fighter, target: Fighter, draw: Draw): Beat[] {
  return target.effects.flatMap((one) => {
    const flashes = one.boon?.flashes;
    if (!flashes || one.dc === undefined || !flashes.on.some((kind) => isOfKind(attacker, kind))) return [];
    const source = fighterOf(battle, one.from) ?? target;
    const from = { name: one.name, by: one.from, spell: true, turns: one.turns, held: one.held, level: one.level };
    const flash = { ...from, origin: target };
    return askSaves(battle, source, [attacker], { save: flashes.save, dc: one.dc, fail: flashes.fail }, flash, draw);
  });
}

/** Whether some beats tell of somebody having been dealt any damage at all. */
function isHarmedBy(beats: readonly Beat[], target: Fighter): boolean {
  return takenIn(beats, target).some(({ amount }) => amount > 0);
}

/** What somebody is asked about as an attack hits them. */
function aboutHit(attacker: Fighter, target: Fighter, name: string, roll?: RollShown): AskAbout {
  const came = roll ? { faces: roll.faces, total: roll.total } : {};
  return { is: 'hit', who: attacker.id, at: target.id, name, ...came };
}

/** What the reaction that halves the harm of a blow goes by. */
const UNCANNY_DODGE = 'Uncanny Dodge';

/** Whether somebody halves the harm of a blow that hit them, by their reaction, as one may who sees who struck it. */
function dodgesHalf(battle: Battle, attacker: Fighter, target: Fighter, about: AskAbout): boolean {
  if (!traitOf(target, 'uncannyDodge') || !canReact(target) || !canSee(battle, target, attacker)) return false;
  const option = { id: UNCANNY_DODGE, name: UNCANNY_DODGE, reaction: true };
  if (!decides(battle, target, about, option, () => true)) return false;
  takeReaction(target);
  return true;
}

/**
 * The reaction by which somebody beside the target of an attack spoils it before it is rolled, holding a shield before
 * them; nothing where nobody does. One left to itself does so unless the attack is rolled the worse as it is.
 */
function guardedBy(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  range: BlowRange
): Beat | null {
  for (const friend of friendsOf(battle, target)) {
    const guards = traitOf(friend, 'protects');
    if (!guards || friend === attacker || !canReact(friend) || !isTagged(friend, 'shield')) continue;
    if (feetBetween(battle.ground.grid, friend, target) > 5 || !canSee(battle, friend, attacker)) continue;
    const about = { is: 'aimed', who: attacker.id, at: target.id, name: action.name } as const;
    const option = { id: guards.name, name: guards.name, reaction: true };
    const isWorth = (): boolean => modeOfBlow(battle, attacker, target, range, { action }) !== 'disadvantage';
    if (!decides(battle, friend, about, option, isWorth)) continue;
    takeReaction(friend);
    return { is: 'use', who: friend.id, name: guards.name, as: 'reaction', targets: [target.id] };
  }
  return null;
}

/** An attack that hit somebody, as they may still turn it aside: the roll it hit by, where it was rolled at all. */
interface HitToTurn {
  readonly name: string;
  readonly rolled: AttackRolled | null;
  readonly ac: number;
  readonly range: BlowRange;
}

/**
 * What makes somebody an attack hit harder to hit by it after all: what they do about it themselves (see `turnAside`),
 * and where it hits them still, what a guardian beside them does (see `coveredBy`).
 */
function answerTo(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  hit: HitToTurn,
  draw: Draw
): ReturnType<typeof turnAside> {
  const own = turnAside(battle, attacker, target, hit, draw);
  if (own?.turned) return own;
  const covered = coveredBy(battle, attacker, target, { ...hit, ac: hit.ac + (own?.more ?? 0) }, draw);
  if (!own || !covered) return own ?? covered;
  return { turned: covered.turned, more: own.more + covered.more, beats: [...own.beats, ...covered.beats] };
}

/**
 * A reaction by which somebody an attack hit is harder to hit: a parry, against that attack alone, or a shield thrown
 * up by a spell, which stays up till their next turn and so may be worth it though the attack hits all the same, as may
 * a parry that takes them elsewhere. One left to itself takes the first that turns the attack aside or does that. None
 * does that to an attack that hits whatever it comes to.
 */
function turnAside(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { name, rolled, ac, range }: HitToTurn,
  draw: Draw
): { turned: boolean; more: number; beats: Beat[] } | null {
  if (!canReact(target)) return null;
  const by = !rolled || rolled.crit || rolled.chosen ? Infinity : rolled.roll.total - ac;
  const parries = (target.creature.reactions ?? []).flatMap((action) => {
    if (action.kind !== 'parry' || !action.ac || !isReady(target, action)) return [];
    if ((by >= action.ac && !action.whisks) || !mayParry(battle, target, attacker, action, range.far)) return [];
    const { name: id, perDay } = action;
    const left = perDay === undefined ? {} : { left: perDay - (target.used[id] ?? 0) };
    const option = { id, name: id, reaction: true, ...left };
    return [{ option, more: action.ac, use: undefined, perDay, goes: action.whisks !== undefined }];
  });
  const shields = reactionSpells(battle, target, isShield).map((use) => ({
    option: optionOfCast(use),
    more: use.cast.spell.gives?.ac ?? 0,
    use,
    perDay: undefined,
    goes: false,
  }));
  const ways = [...parries, ...shields];
  if (ways.length < 1) return null;
  const pick = decide(
    battle,
    target,
    aboutHit(attacker, target, name, rolled?.roll),
    ways.map(({ option }) => option),
    () => ways.find(({ more, goes, use }) => (by < more || goes) && (!use || isOwnCast(use)))?.option.id ?? PASS
  );
  const way = ways.find(({ option }) => option.id === pick);
  if (!way) return null;
  const { more, use, perDay } = way;
  const turned = by < more;
  if (use) {
    const { beats, isUp } = throwUpShield(battle, target, use, draw);
    return isUp ? { turned, more, beats } : { turned: false, more: 0, beats };
  }
  takeReaction(target);
  if (perDay !== undefined) target.used[pick] = (target.used[pick] ?? 0) + 1;
  return { turned, more, beats: [{ is: 'use', who: target.id, name: pick, as: 'reaction', targets: [attacker.id] }] };
}

/**
 * Whether darts that never miss do nothing to one of their targets behind a shield thrown up by a spell, being up
 * already or cast now, as one left to itself does.
 */
function shieldFromDarts(
  battle: Battle,
  caster: Fighter,
  target: Fighter,
  { id: name }: Spell,
  draw: Draw
): { isUp: boolean; beats: Beat[] } {
  if (target.effects.some((one) => one.name === SHIELD)) return { isUp: true, beats: [] };
  const shields = reactionSpells(battle, target, ({ id }) => id === SHIELD);
  if (shields.length < 1) return { isUp: false, beats: [] };
  const about = { is: 'casts', who: caster.id, at: target.id, name } as const;
  const options = shields.map((use) => optionOfCast(use));
  const own = shields.find(isOwnCast);
  const pick = decide(battle, target, about, options, () => (own ? optionOfCast(own).id : PASS));
  const use = shields.find((one) => optionOfCast(one).id === pick);
  return use ? throwUpShield(battle, target, use, draw) : { isUp: false, beats: [] };
}

/** The spell that shields from darts that never miss as well as from blows. */
const SHIELD = 'shield';

/** Whether a spell is one thrown up against an attack, for the armour class it gives. */
function isShield(spell: Spell): boolean {
  return spell.kind === 'gives' && (spell.gives?.ac ?? 0) > 0;
}

/** Has somebody cast the spell that shields them, as their reaction, and tells whether it is up. */
function throwUpShield(
  battle: Battle,
  target: Fighter,
  use: ReactionCast,
  draw: Draw
): { beats: Beat[]; isUp: boolean } {
  const { spell } = use.cast;
  const { beats, comesOff } = castAsReaction(battle, target, use, [target.id], draw);
  if (!comesOff) return { beats, isUp: false };
  const up = grant(battle, target, spell.gives ?? {}, { name: spell.id, by: target.id, turns: 1 }, draw);
  return { beats: [...beats, ...up], isUp: true };
}

/** A use of a spell cast as a reaction. */
export type ReactionCast = Use & { cast: SpellCast };

/**
 * Every spell of a sort somebody can cast as a reaction, with what it takes to cast it still there, those they read off
 * a scroll last. One left to itself reads none of those (see {@link isOwnCast}).
 */
export function reactionSpells(battle: Battle, fighter: Fighter, wanted: (spell: Spell) => boolean): ReactionCast[] {
  if (!canReact(fighter)) return [];
  return [...castsOf(battle, fighter, 'reaction'), ...readingsOf(battle, fighter, 'reaction')].filter(
    (use): use is ReactionCast => use.cast !== undefined && wanted(use.cast.spell)
  );
}

/** Whether a spell is cast by somebody themselves, and not out of what their side shares, which is not theirs to spend. */
export function isOwnCast({ cast }: Use): boolean {
  return !cast?.scroll;
}

/**
 * A spell somebody may cast as a reaction, or what they may do after a hit as one, as it is offered to them: with what
 * is left of what it is drawn from, where whose that is is given.
 */
export function optionOfCast({ as, action, cast }: ReactionCast, fighter?: Fighter): AskOption {
  const { spell, known, way, charges } = cast;
  const slot = cast.slot ?? cast.restores;
  const by = slot ? `/${slot}` : charges ? `*${charges}` : known.perDay !== undefined ? '/day' : '';
  const left = fighter && !slot && action.perDay !== undefined;
  return {
    id: `${spell.id}@${action.name}${by}${way ? `:${way}` : ''}`,
    name: spell.id,
    ...(as === 'reaction' ? { reaction: true } : {}),
    ...(way ? { way } : {}),
    ...(slot ? { slot } : {}),
    ...(charges ? { charges } : {}),
    ...(cast.scroll ? { scroll: true } : magicItemOf(action.name) ? { castWith: action.name } : {}),
    ...(left ? { left: action.perDay! - (fighter.used[action.pool ?? action.name] ?? 0) } : {}),
  };
}

/**
 * Counts a spell cast as a reaction off all it takes, and tells of it and of what casting it does besides, and whether
 * it comes off, as one read off a scroll may not (see `readsScroll`).
 */
function castAsReaction(
  battle: Battle,
  fighter: Fighter,
  use: ReactionCast,
  targets: string[],
  draw: Draw
): { beats: Beat[]; comesOff: boolean } {
  const { spell, slot, scroll } = use.cast;
  takeReaction(fighter);
  if (scroll) takeOutOfPouch(battle, scroll);
  const spared = spendOn(battle, fighter, use, draw);
  const told = { name: spell.name, spell: spell.id, ...(slot ? { slot } : {}) };
  const read = readsScroll(battle, fighter, use, draw);
  const beats: Beat[] = [
    ...readyHands(battle, fighter, use),
    { is: 'use', who: fighter.id, as: 'reaction', targets, ...told },
    ...spared,
    ...read.beats,
  ];
  if (!read.comesOff) return { beats, comesOff: false };
  return { beats: [...beats, ...afterCast(battle, fighter, use.cast, [], draw)], comesOff: true };
}

/**
 * Has somebody cast a spell as a reaction to something other than being gone at, and tells whether nothing came of it:
 * it was broken off as any other may be (see `countered`), or was read off a scroll and did not come off.
 */
export function castInAnswer(
  battle: Battle,
  fighter: Fighter,
  use: ReactionCast,
  targets: string[],
  draw: Draw
): { beats: Beat[]; stopped: boolean } {
  const { beats, comesOff } = castAsReaction(battle, fighter, use, targets, draw);
  if (!comesOff) return { beats, stopped: true };
  const answer = countered(battle, fighter, use.cast, draw, use);
  return { beats: [...beats, ...answer.beats], stopped: answer.stopped };
}

const LISTS = { action: 'actions', bonus: 'bonus', reaction: 'reactions', legendary: 'legendary' } as const;

/** The lists of spells a creature may cast one way. */
function spellLists(fighter: Fighter, as: Use['as']): SpellsAction[] {
  const { creature } = fighter;
  const own = (creature[LISTS[as]] ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  if (as === 'legendary') return own;
  const traits = (creature.traits ?? [])
    .filter((one) => one.kind === 'spells')
    .map((one) => ({ ...one, kind: 'spells', spells: one.spells ?? [] }) as SpellsAction);
  const main = (creature.actions ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  const lent = fighter.effects.flatMap(({ name, boon }): SpellsAction[] => {
    const { dc = 13, spells = [], wishes } = boon?.casts ?? {};
    const counted = wishes
      ? { name: `${name}:granted`, perDay: wishes, asked: true as const, wishes: true as const }
      : {};
    return boon?.casts ? [{ kind: 'spells', name, text: '', dc, bonus: dc - 8, spells: [...spells], ...counted }] : [];
  });
  return as === 'action' ? [...own, ...traits, ...lent] : [...own, ...main, ...traits, ...lent];
}

/** Whether casting a spell uses up a slot, its own or one that what it is cast by draws on. */
function takesSlot(action: CreatureAction, { slot }: SpellCast): boolean {
  return slot !== undefined || drawsOnSlots(action);
}

/**
 * Every spell a creature can cast one way right now, out of each slot left of its level or above where it does more
 * out of a higher one, and otherwise out of the lowest of them. A use of spells that casts several is `paid` for
 * from its second cast on, and gives one of them over to a spell of its swap at most once. None is what something
 * on the creature keeps it from (see `isBarred`).
 */
export function castsOf(battle: Battle, fighter: Fighter, as: Use['as'], paid?: SpellsAction): Use[] {
  const lists = [
    ...spellLists(fighter, as),
    ...(as === 'legendary' ? [] : [...storedLists(battle, fighter), ...listsKept(fighter)]),
  ];
  return castsIn(battle, fighter, as, lists, paid);
}

/** Every spell somebody can cast one way right now by reading it off a scroll (see `scrollsFor`). */
export function readingsOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'reaction'): Use[] {
  return castsIn(battle, fighter, as, scrollsFor(battle, fighter, as));
}

/** What of some lists of spells a creature can cast one way right now (see `castsOf`). */
function castsIn(
  battle: Battle,
  fighter: Fighter,
  as: Use['as'],
  lists: readonly SpellsAction[],
  paid?: SpellsAction
): Use[] {
  const found: Use[] = [];
  const mayQuicken = as === 'bonus' && bendingsOf(fighter).some(({ way }) => way === 'quickened');
  for (const action of lists) {
    if (!isOpen(fighter, action)) continue;
    const isAtHand = action === paid || isReady(fighter, action);
    const restores = isAtHand ? undefined : slotRestoring(fighter, action);
    if (!isAtHand && restores === undefined) continue;
    const listed = (fighter.creature[LISTS[as]] ?? []).includes(action);
    const swaps = fighter.spent.spellSwapped === action.name ? [] : (action.swap ?? []);
    const castings = new Map<Ability | undefined, ReturnType<typeof castingOfSpell>>();
    const castingBy = (known: SpellKnown): ReturnType<typeof castingOfSpell> => {
      const casting = castings.get(known.by) ?? castingOfSpell(fighter, action, known);
      castings.set(known.by, casting);
      return casting;
    };
    for (const known of [
      ...action.spells,
      ...swaps,
      ...wishedOf(battle, action),
      ...pulledOf(battle, fighter, action),
    ]) {
      const written = armed(fighter, reaching(fighter, known, battle.spellOf(known.spell)));
      if (!written || hasForgotten(fighter, known.spell)) continue;
      const plain = asKnown(written, known);
      const castAs = plain.cast === 'free' ? 'bonus' : plain.cast === 'long' ? 'action' : plain.cast;
      const isPlain = (listed && as !== 'action') || castAs === (as === 'legendary' ? 'action' : as);
      if (!isPlain && !(mayQuicken && plain.cast === 'action')) continue;
      if (!isCastNow(battle, fighter, action, plain)) continue;
      const spell = withPrices(battle, fighter, action, plain);
      if (spell.afterHit && !hitFor(battle, fighter, spell.afterHit, spell.id)) continue;
      if (!spell.ways?.length && !mayCall(battle, fighter, spell)) continue;
      const add = (cast: SpellCast): void => {
        const turns = turnsToCast(battle, fighter, cast);
        const isOver = turns < 2;
        if (!isOver && as !== 'action') return;
        const next = { level: spell.level, as, notSpell: spell.notSpell, slot: isOver && takesSlot(action, cast) };
        const use = isPlain
          ? { as, action, cast, ...(isOver ? {} : { chants: turns }) }
          : bentUse(battle, fighter, { as: 'action', action, cast }, ['quickened']);
        if (use && mayCastBeside(battle, fighter, isPlain ? next : { ...next, quickened: true })) found.push(use);
      };
      if (known.perDay !== undefined && (fighter.used[`spell:${spell.id}`] ?? 0) >= known.perDay) continue;
      if (action !== paid && !affords(fighter, action, known)) continue;
      const casting = castingBy(known);
      const read = action.pouch ? { scroll: action.name } : {};
      const asked = { ...casting, dc: casting.dc + (action.pouch ? 0 : harderBy(fighter, known)), ...read };
      const waysAt = (level: number): ReturnType<typeof waysOf> =>
        waysOf(battle, fighter, asKnown(lastingAt(spell, level), known), level);
      if (known.upTo !== undefined) {
        for (
          let charges = 1;
          charges <= known.upTo && affords(fighter, action, { ...known, cost: charges });
          charges++
        ) {
          const level = (known.level ?? spell.level) + charges - 1;
          for (const cast of waysAt(level)) add({ ...cast, known, level, charges, ...asked });
        }
        continue;
      }
      if (known.slot === undefined || known.slot === 0) {
        const level = known.level ?? spell.level;
        for (const cast of waysAt(level)) {
          if (known.way !== undefined && cast.way !== known.way) continue;
          add({ ...cast, known, level, ...asked, ...(restores ? { restores } : {}) });
        }
        continue;
      }
      if (isPlain && mayCastAsRitual(battle, action, known, spell))
        found.push(...ritualCasts(waysOf(battle, fighter, spell), known, asked, { as, action }));
      for (const slot of slotsLeft(fighter, action, known.slot)) {
        for (const cast of waysAt(slot)) add({ ...cast, known, level: slot, slot, ...asked });
        if (!growsWithSlot(spell)) break;
      }
      for (const { slot, rod } of slotsLent(battle, fighter, action, known.slot)) {
        for (const cast of waysAt(slot)) add({ ...cast, known, level: slot, slot, rod, ...asked });
        if (!growsWithSlot(spell)) break;
      }
    }
    for (const known of as === 'action' ? ritualsOfBook(battle, action) : []) {
      const spell = battle.spellOf(known.spell);
      if (spell && isCastNow(battle, fighter, action, spell))
        found.push(...ritualCasts(waysOf(battle, fighter, spell), known, castingBy(known), { as, action }));
    }
  }
  if (found.length < 1) return found;
  const isKeptFrom = barsOn(battle, fighter);
  return found.flatMap((use) => {
    if (!isKeptFrom(use)) return [use];
    const hushed = bentUse(battle, fighter, use, ['subtle']);
    return hushed && !isKeptFrom(hushed) ? [hushed] : [];
  });
}

/** A spell as one who has it at hand casts it, with whatever of it is otherwise for them (see `SpellKnown.as`). */
function asKnown(spell: Spell, { as }: SpellKnown): Spell {
  return as ? ({ ...spell, ...as } as Spell) : spell;
}

/** The casting of a spell as a ritual, each way there is, at its own level and out of no slot. */
function ritualCasts(
  ways: readonly { spell: Spell; way?: string }[],
  known: SpellKnown,
  asked: Pick<SpellCast, 'dc' | 'bonus' | 'plus'>,
  use: Pick<Use, 'as'> & { action: SpellsAction }
): Use[] {
  return ways.map((one) => ({ ...use, cast: { ...one, known, level: one.spell.level, ritual: true, ...asked } }));
}

/** A cantrip as far as it reaches by how far its caster has come, for one that reaches the farther for it. */
function reaching({ creature }: Fighter, known: SpellKnown, spell: Spell | undefined): Spell | undefined {
  if (!spell?.farther || spell.range === undefined) return spell;
  return { ...spell, range: spell.range * 2 ** cantripTierOf(casterLevelOf(creature, known)) };
}

/** The level a creature casts one of its spells as, for a cantrip to have grown by (see `SpellsAction.casterLevel`). */
function casterLevelOf({ cr, actions = [], traits = [] }: Creature, known: SpellKnown): number {
  const lists = [...actions, ...traits].flatMap((one) => (one.kind === 'spells' ? [one] : []));
  return known.cr ?? lists.find(({ spells }) => spells?.includes(known))?.casterLevel ?? cr;
}

/**
 * A spell as one who holds weapons casts it: one struck with a weapon reaches as far as they do, and is not there
 * without one.
 */
function armed(fighter: Fighter, spell: Spell | undefined): Spell | undefined {
  if (!spell?.blow) return spell;
  const range = weaponReachOf(fighter);
  return range === null ? undefined : { ...spell, range };
}

/**
 * A spell each way its caster may cast it, the first of them the one taken where nobody chooses; itself where it has
 * but one. One whose caster chooses the shape it takes, or that of what it calls, is cast one way for each of those
 * (see `ShapeAsked.chosen`, `SummonAsked.chosen`), and one that finds a creature it has met for each of them. One the
 * evil turn to a harm of their own deals that for one who is. Some ways there are only at a `level` above its own (see
 * `SpellWay.raised`). One that may wither a plant is cast on that or on
 * a creature, and one that opens a way into a wall or down through the floor. One that keeps another spell is cast one
 * way for each it may keep (see `keptWaysOf`).
 */
export function waysOf(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  level = spell.level
): { spell: Spell; way?: string; keeps?: SpellCast }[] {
  if (spell.shape?.chosen) return shapeWaysOf(battle, caster, spell);
  if (spell.summon?.chosen) return callWaysOf(battle, spell, level);
  const sought = seekWaysOf(battle, caster, spell);
  if (sought) return sought;
  const touched = itemWaysOf(battle, caster, spell);
  if (touched.length > 0) return [{ spell, way: ON_CREATURE }, ...touched];
  const withering = plantWaysOf(battle, caster, spell);
  if (withering.length > 0) return withering;
  const opened = floorWaysOf(battle, spell);
  if (opened.length > 0) return opened;
  const all = spell.besides?.length ? { ...spell, ways: crossedWays(spell) } : spell;
  const open = (all.ways ?? []).filter(({ raised }) => !raised || level > spell.level);
  const ways: { spell: Spell; way?: string }[] =
    open.length > 0 ? open.map(({ id }) => ({ spell: spellInWay(all, id), way: id })) : [{ spell }];
  const turned = turnedByCaster(caster, spell);
  const here = battle.ground.stormy ? ways.map((one) => ({ ...one, spell: inStorm(one.spell) })) : ways;
  const told = turned ? here.map((one) => ({ ...one, spell: turnKind(one.spell, turned) })) : here;
  return told
    .filter(
      (one) =>
        mayWork(battle, caster, one.spell) &&
        !isFormedSo(caster, one.spell) &&
        (one.way === undefined || mayCall(battle, caster, one.spell))
    )
    .flatMap((one) => (keepsAnother(one.spell) ? keptWaysOf(battle, caster, one.spell, level) : [one]));
}

/** Whether what a spell makes a weapon of its caster's into is what that is already. */
function isFormedSo(caster: Fighter, { imbues }: Spell): boolean {
  const { form, with: ones = [] } = imbues ?? {};
  return form !== undefined && ones.every((name) => formIn(caster, name) === form);
}

/**
 * A spell as its caster has it do to one more of those it is cast on, for one whose way is chosen for each of them: by
 * itself the way it was cast.
 */
function wayForOne(battle: Battle, caster: Fighter, { spell, way = '' }: SpellCast, target: Fighter): Spell {
  const options = (spell.ways ?? []).map(({ id }): AskOption => ({ id, name: spell.id, way: id }));
  const about = { is: 'ways', who: caster.id, at: target.id, name: spell.id } as const;
  const picked = decide(battle, caster, about, options, () => way);
  return spellInWay(spell, picked === PASS ? way : picked);
}

/** A spell as long as it lasts cast at a level, and kept up without concentrating where that is so then. */
export function lastingAt(spell: Spell, level: number): Spell {
  const more = (spell.slot?.places ?? 0) * Math.max(0, level - spell.level);
  if (more > 0 && spell.places) spell = { ...spell, places: { ...spell.places, most: spell.places.most + more } };
  const longer = spell.slot?.longer?.filter(({ from }) => level >= from).pop();
  if (!longer) return spell;
  return { ...spell, lasts: longer.lasts, ...(longer.free ? { concentration: undefined } : {}) };
}

/** How many uses of what does something doing it once takes: those its caster puts into a spell, or what it is written to. */
export function usesTaken({ action, cast }: Pick<Use, 'action' | 'cast'>): number {
  return cast?.charges ?? cast?.known.cost ?? action.takes ?? 1;
}

/** Whether what casts a spell has the uses left that one cast of it takes. */
function affords(fighter: Fighter, action: SpellsAction, { cost = 1 }: SpellKnown): boolean {
  if (action.perDay === undefined || cost <= 1) return true;
  return (fighter.used[action.pool ?? action.name] ?? 0) + cost <= action.perDay;
}

/**
 * Whether a spell does more out of a slot above its own: more harm and the like, more or stronger ones called up, more
 * taken along, stopping spells of a higher level outright or shutting them out, or, for a spell of light or darkness,
 * or one that has creatures shed light, holding against more of the spells that end those of so high a level.
 */
function growsWithSlot(spell: Spell): boolean {
  const { slot, summon, along, kind, stopsUpToSlot, shutsOut } = spell;
  if (slot !== undefined || along || shutsOut || stopsUpToSlot) return true;
  if (kind === 'dispel' || kind === 'light' || laysLight(spell)) return true;
  return summon !== undefined && (!!summon.more || !!summon.at || !!summon.block);
}

/** Whether a spell has the creatures it lays something on shed light (see `BoonGiven.sheds`). */
function laysLight({ gives, fail, hit }: Spell): boolean {
  return [gives, gives?.onHit, fail?.gives, hit?.gives].some((boon) => boon?.sheds !== undefined);
}

/**
 * Casts on oneself, as a fight begins, what one's book has cast so beforehand, each out of a slot left for
 * it, but for what lies on it yet from before. What it brings lasts as the spell does, and a spell held by
 * concentrating is held. What one may do so as the fight begins it does where it would have it (see `isLitNow`). One the
 * fight takes by surprise has had no time for any of that.
 */
export function castAhead(battle: Battle, fighter: Fighter, draw: Draw, isCaught = false): Beat[] {
  const beats: Beat[] = [];
  if (isCaught) return beats;
  for (const action of spellLists(fighter, 'action')) {
    for (const known of action.spells.filter(({ ahead }) => ahead)) {
      const { dc, bonus, plus } = castingOfSpell(fighter, action, known);
      const written = battle.spellOf(known.spell);
      const spell = written && { ...written, ...known.as };
      const [slot] = known.slot ? slotsLeft(fighter, action, known.slot) : [];
      if (!spell || (known.slot && slot === undefined)) continue;
      if (fighter.effects.some(({ name, from }) => name === spell.id && from === fighter.id)) continue;
      if (slot) fighter.used[slotKeyOf(action, slot)] = (fighter.used[slotKeyOf(action, slot)] ?? 0) + 1;
      if (spell.kind !== 'gives' || (spell.concentration && fighter.holding)) continue;
      if (known.ahead === 'asked' && !isLitNow(battle, fighter, spell)) continue;
      if (spell.concentration) fighter.holding = spell.id;
      const level = slot ?? known.level ?? spell.level;
      const from = { name: spell.id, by: fighter.id, turns: roundsOf(spell), held: spell.concentration, level };
      const gives = giftAt(spell, scaled(fighter, { spell, known, level, dc, bonus, plus }));
      const arms = spell.imbues && armsGiven(battle, fighter, fighter, spell, { plus, level });
      const save = { ability: spell.save ?? 'wis', dc } as const;
      beats.push(...grant(battle, fighter, arms ? { ...gives, arms } : gives, { ...from, save }, draw));
    }
  }
  return beats;
}

/**
 * Whether one has a weapon it holds shed its light as a fight begins, which it is asked where there is any darkness for
 * that to reach; by itself it does.
 */
function isLitNow(battle: Battle, fighter: Fighter, spell: Spell): boolean {
  const { grid } = battle.ground;
  const sheds = spell.gives?.sheds;
  const reach = sheds && 'dim' in sheds ? sheds.bright + sheds.dim : 0;
  if (fighter.stilled || filledBy(battle, fighter, spell).length < 1) return false;
  const near = cellsWithin(grid, fighter, reach).map((at) => ({ at, span: 1 }));
  if (near.every((spot) => isLit(battle, spot))) return false;
  const about = { is: 'kindles' as const, who: fighter.id, name: spell.id };
  return decides(battle, fighter, about, { id: spell.id, name: spell.id }, () => true);
}

/** The highest level of slot a fighter has any of, spent or not. */
export function highestSlotOf({ creature: { actions } }: Fighter): number {
  const levels = (actions ?? []).flatMap((action) => (action.kind === 'spells' ? Object.keys(action.slots ?? {}) : []));
  return Math.max(0, ...levels.map(Number));
}

/** The levels of slot still left that are enough for a spell. */
export function slotsLeft(fighter: Fighter, action: SpellsAction, least: number): number[] {
  return Object.entries(action.slots ?? {})
    .map(([level, count]) => ({ level: Number(level), left: count - (fighter.used[slotKeyOf(action, level)] ?? 0) }))
    .filter(({ level, left }) => level >= least && left > 0)
    .map(({ level }) => level)
    .sort((a, b) => a - b);
}

/**
 * The level of the slot a creature spends to give back a use of what casts spells that has none left, where that may
 * be given back so and it has a slot of that level left; none where it may not.
 */
function slotRestoring(fighter: Fighter, { restoredBySlot: level, apart }: SpellsAction): number | undefined {
  return level !== undefined && slotsOfLevelLeft(fighter, level, apart) > 0 ? level : undefined;
}

/**
 * How many slots of a level a creature has left, of those of whatever it casts spells with slots by, or of those that
 * are counted `under` something apart from them (see `slotKeyOf`).
 */
export function slotsOfLevelLeft(fighter: Fighter, level: number, under?: string): number {
  const lists = (fighter.creature.actions ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  const most = Math.max(0, ...lists.map(({ slots, apart }) => (apart === under ? (slots?.[level] ?? 0) : 0)));
  return most - (fighter.used[slotKeyOf({ apart: under }, level)] ?? 0);
}

/**
 * Whether an action is there to take: not used up, nor what it takes a use of besides (see `ActionBase.drains`), not
 * waiting to come back after some rests or days (see `Fighter.awaits`) or by its die, not one of another shape, not another of the
 * uses of its store than the next (see `ActionBase.nth`), and not one of what is put away (see `ActionBase.whileOn` and
 * `ActionBase.holding`) or made into something else (see `ActionBase.inForms`), nor one of what is broken (see
 * `ActionBase.withThing`).
 */
export function isReady(fighter: Fighter, action: CreatureAction): boolean {
  if (!isOfShape(action, shiftOf(fighter))) return false;
  const isOn = ({ name, condition }: EffectOn): boolean => name === action.whileOn && condition === undefined;
  if (action.whileOn && !fighter.effects.some(isOn)) return false;
  if (!isAtHand(fighter, action)) return false;
  if (action.kind === 'attack' && action.inForms?.includes(formIn(fighter, heldAs(action.name))) === false)
    return false;
  if (fighter.awaits?.[action.pool ?? action.name]) return false;
  if (action.drains !== undefined && usesLeftOf(fighter, action.drains) < 1) return false;
  if (action.whileLeft !== undefined && usesLeftOf(fighter, action.whileLeft) < 1) return false;
  if (action.whileWhole !== undefined && (fighter.used[action.whileWhole] ?? 0) > 0) return false;
  if (action.afterDoing !== undefined && !fighter.spent.did?.includes(action.afterDoing)) return false;
  if (action.withThing !== undefined && !hasThing(fighter, action.withThing)) return false;
  const used = fighter.used[action.pool ?? action.name] ?? 0;
  if (action.nth !== undefined && used !== action.nth - 1) return false;
  if (action.recharge !== undefined) return used === 0;
  return used + (action.takes ?? 1) <= (action.perDay ?? Infinity);
}

/**
 * Counts a use off what runs out: the slot, the uses in a day, the breath that has to come back. A use given back
 * with a slot is given back before it is counted off, the slot spent with no spell cast with it. A store of healing
 * is counted off by the points drawn on it as it heals (see `PooledHealing`).
 */
export function spend(fighter: Fighter, use: Use): void {
  const { action, cast } = use;
  if (cast?.restores !== undefined) {
    const key = action.pool ?? action.name;
    const paid = slotKeyOf(action.kind === 'spells' ? action : undefined, cast.restores);
    fighter.used[paid] = (fighter.used[paid] ?? 0) + 1;
    fighter.used[key] = Math.max(0, (fighter.used[key] ?? 0) - 1);
  }
  const isPaid = use.pending === true && action.kind === 'spells' && (action.casts ?? 1) > 1;
  const onHit = action.kind === 'attack' && action.paidOnHit === true;
  const pooled = action.kind === 'heal' && action.pooled !== undefined;
  if (!isPaid && !onHit && !pooled && (action.recharge !== undefined || action.perDay !== undefined)) {
    const key = action.pool ?? action.name;
    fighter.used[key] = (fighter.used[key] ?? 0) + usesTaken(use);
  }
  if (action.drains !== undefined) fighter.used[action.drains] = (fighter.used[action.drains] ?? 0) + 1;
  if (action.restores !== undefined) {
    fighter.used[action.restores] = Math.max(0, (fighter.used[action.restores] ?? 0) - 1);
  }
  if (!cast) return;
  if (drawsOnSlots(action)) fighter.spent.slot = true;
  if (isStored(action)) fighter.stored = undefined;
  if (action.kind === 'spells' && action.swap?.includes(cast.known)) fighter.spent.spellSwapped = action.name;
  if (cast.known.perDay !== undefined) {
    fighter.used[`spell:${cast.spell.id}`] = (fighter.used[`spell:${cast.spell.id}`] ?? 0) + 1;
  }
  payForBends(fighter, cast.bends ?? []);
  if (cast.known.keptIn) takeOutOfThing(fighter, cast.known.keptIn);
  if (cast.keeps?.slot) {
    const key = slotKeyOf(undefined, cast.keeps.slot);
    fighter.used[key] = (fighter.used[key] ?? 0) + 1;
  }
  if (cast.slot && cast.rod) spendLent(fighter, cast.rod, cast.slot);
  else if (cast.slot) {
    const key = slotKeyOf(action.kind === 'spells' ? action : undefined, cast.slot);
    fighter.used[key] = (fighter.used[key] ?? 0) + 1;
    if (!cast.spell.notSpell) fighter.spent.slot = true;
  }
}

/**
 * An effect with the first of its dice grown, or those told of (see `Spell.slot`), and the first of those it deals
 * later too where that `later` grows.
 */
function grown(
  effect: HitEffect | undefined,
  more: string | undefined,
  times: number,
  { later, grows = 0 }: Pick<NonNullable<Spell['slot']>, 'later' | 'grows'> = {}
): HitEffect {
  if (!effect?.damage || !more || times <= 0) return effect ?? {};
  return {
    ...effect,
    damage: effect.damage.map((one, nth) =>
      grows === 'all' || grows === nth ? { ...one, dice: moreDice(one.dice, more, times) } : one
    ),
    ...(later && effect.later ? { later: { ...effect.later, ...grown(effect.later, more, times) } } : {}),
  };
}

/** An effect that pushes so many feet farther, where it pushes at all. */
function pushedOn(effect: HitEffect, feet: number): HitEffect {
  return feet > 0 && effect.push !== undefined ? { ...effect, push: effect.push + feet } : effect;
}

/** An effect with as far as it pushes counted by the modifier its caster casts by (see `HitEffect.thrust`). */
function farther(effect: HitEffect, plus: number): HitEffect {
  const { thrust } = effect;
  if (!thrust?.plus) return effect;
  const feet = thrust.feet + thrust.plus * Math.max(0, plus);
  return { ...effect, thrust: { feet, ...(thrust.up ? { up: thrust.up } : {}) } };
}

/** A spell the way it comes out at the level it is cast at. */
export interface SpellScaled {
  hit: HitEffect;
  fail: HitEffect;
  dice?: string;
  targets: number;
  rays: number;
  darts: number;
  tempHp: number;
  /** The hit points it gives more than out of a slot of its own level. */
  hp: number;
  /** What it adds to the blows of the one it is on, where it adds anything. */
  hits?: DamageRoll[];
  /** The save made again later of what failing its own laid, what failing that lays grown as its failure is. */
  hold?: SaveHold;
  /** What it deals the one it lies on as each turn of that one begins, where it deals anything so (see `Burns`). */
  burns?: DamageRoll[];
  /** What failing the save does that the one it is on may ask with its action (see `BoonGiven.lets`). */
  lets?: HitEffect;
  /** What it bursts with once its attack is made, where it does. */
  burst?: SaveAsked;
}

/** Scales a spell to the level it is cast at, and a cantrip to who casts it. */
export function scaled(fighter: Fighter, { spell, known, level, plus }: SpellCast): SpellScaled {
  const above = Math.max(0, level - spell.level);
  const tier = spell.level === 0 ? cantripTierOf(casterLevelOf(fighter.creature, known)) : 0;
  const more = spell.level === 0 ? spell.cantrip : spell.slot?.dice;
  const times =
    spell.level === 0 ? tier : Math.min(Math.floor(above / (spell.slot?.every ?? 1)), spell.slot?.most ?? Infinity);
  const { slot, burst, gives, burns, hold } = spell;
  const isBurst = slot?.burst === true;
  const size: SpellScaled = {
    hit: pushedOn(grown(spell.hit, isBurst ? undefined : more, times, slot), (slot?.push ?? 0) * above),
    fail: farther(grown(spell.fail, more, times, { grows: slot?.grows }), plus),
    targets: targetsOf(spell, level),
    rays: (spell.rays ?? 1) + (slot?.rays ?? 0) * above + (spell.cantripRays ?? 0) * tier,
    darts: (spell.darts ?? 0) + (slot?.darts ?? 0) * above,
    tempHp: (slot?.tempHp ?? 0) * above,
    hp: (slot?.hp ?? 0) * above,
  };
  if (burst) size.burst = { ...burst, fail: grown(burst.fail, isBurst ? more : undefined, times) };
  if (spell.dice) size.dice = more ? moreDice(spell.dice, more, times) : spell.dice;
  if (gives?.hits) size.hits = grown({ damage: gives.hits }, more, times).damage;
  if (burns) size.burns = grown({ damage: burns.damage }, more, times).damage;
  if (gives?.lets?.kind === 'save') size.lets = grown(gives.lets.fail, more, times);
  if (hold) size.hold = { ...hold, ...(hold.fails ? { fails: grown(hold.fails, more, times) } : {}) };
  return size;
}

/** How many a spell is turned on at the most, cast at a level. */
function targetsOf(spell: Spell, level: number): number {
  if (spell.summon?.renews) return mostHeld({ spell, level });
  if (spell.anyNumber) return Infinity;
  return (spell.targets ?? 1) + (spell.slot?.targets ?? 0) * Math.max(0, level - spell.level);
}

/** What a spell gives as it is cast, its dice and its hit points grown to the slot it is cast from (see `scaled`). */
export function giftAt({ gives = {} }: Spell, size: SpellScaled): BoonGiven {
  return {
    ...gives,
    ...(gives.tempHp && size.tempHp ? { tempHp: moreDice(gives.tempHp, `${size.tempHp}`) } : {}),
    ...(gives.hp ? { hp: gives.hp + size.hp } : {}),
    ...(size.hits ? { hits: size.hits } : {}),
  };
}

/** How many a spell takes along besides its caster as it is cast (see `Spell.along`). */
export function mostAlong({ spell, level }: Pick<SpellCast, 'spell' | 'level'>): number {
  const { each = 0, most } = spell.along ?? {};
  return most ?? Math.max(0, each * (level - spell.level) - 1);
}

/** Those a spell takes along of those it is to: of its caster's side, willing ones near enough (see `Spell.along`). */
function takenAlongBy(battle: Battle, caster: Fighter, cast: SpellCast, whom: readonly string[]): Fighter[] {
  const within = cast.spell.along?.within ?? 0;
  return friendsOf(battle, caster)
    .filter((one) => whom.includes(one.id) && feetBetween(battle.ground.grid, caster, one) <= within)
    .slice(0, mostAlong(cast));
}

/** Whether a spell only arms its caster as it is cast, to strike with as it comes again: one of attack turned on it. */
export function armsOnly(spell: Spell): boolean {
  return spell.kind === 'attack' && spell.on === 'self';
}

/** The feet a spell reaches to what it is turned on. */
export function rangeOfSpell(spell: Spell): number {
  if (spell.kind === 'step') return spell.distance ?? 30;
  return spell.range ?? 0;
}

/** Whether what a spell strikes with is its own magic, and not a weapon swung as part of it. */
export function castsMagic(spell: Spell): boolean {
  return spell.blow === undefined;
}

/** The blows with a weapon somebody holds, one for each weapon that is not ruined. */
export function weaponsOf(fighter: Fighter): AttackAction[] {
  return (fighter.creature.actions ?? []).filter(
    (one): one is AttackAction =>
      one.kind === 'attack' && one.plus !== undefined && !one.offHand && !isWeaponRuined(fighter, one)
  );
}

/**
 * Whether a blow is struck with a weapon: one an adventurer strikes with what it holds, a spell's struck with that
 * too, or one a monster's book tells of as struck with one (see `AttackAction.weapon`).
 */
export function isWeaponBlow(action: AttackAction): boolean {
  return action.plus !== undefined || action.weapon === true;
}

/**
 * The least number a d20 may show for an attack to be a critical hit: 20, or less for one who strikes so well with
 * weapons and unarmed strikes (see `'sharpCrit'`), by whom no spell strikes the better for it.
 */
function leastCritical(attacker: Fighter, action: AttackAction): number {
  const keen = isWeaponBlow(action) || isUnarmed(action) ? traitOf(attacker, 'sharpCrit') : undefined;
  return keen ? (keen.crit ?? 19) : 20;
}

/** Whether a blow deals but half its damage, as one struck with strength by somebody weakened (`BoonGiven.weak`). */
function isWeakened(battle: Battle, attacker: Fighter, action: AttackAction): boolean {
  return hasBoon(attacker, 'weak') && abilityOfBlow(attacker.creature, action, battle.edition) === 'str';
}

/** How far the weapons somebody holds reach, the farthest of them, or null for one who holds none. */
export function weaponReachOf(fighter: Fighter): number | null {
  const weapons = weaponsOf(fighter);
  if (weapons.length === 0) return null;
  return Math.max(...weapons.map((one) => Math.max(one.reach ?? 5, ...(one.range ?? []))));
}

/** How far a weapon is from reaching so many feet well: as it does, from afar, too far to be any good, and not at all. */
const RANKS = { near: 0, far: 1, long: 2, none: 3 } as const;

/**
 * The weapons a caster holds that a spell may strike with so many feet off, as each is once whatever fills it does: the
 * least the worse for the distance first, and of those alike the one whose dice come to the most.
 */
function weaponsFor(fighter: Fighter, feet: number | undefined): { weapon: AttackAction; reaches: boolean }[] {
  const rankOf = (one: AttackAction): number => {
    if (feet === undefined) return RANKS.near;
    const range = rangeOfBlow(one, feet);
    return !range ? RANKS.none : !range.far ? RANKS.near : range.long ? RANKS.long : RANKS.far;
  };
  const harmOf = ({ hit, plus = 0 }: AttackAction): number => averageOf(hit?.damage?.[0]?.dice ?? '0') - plus;
  return weaponsOf(fighter)
    .map((one) => ({ weapon: asImbued(fighter, one), rank: rankOf(one) }))
    .sort((a, b) => a.rank - b.rank || harmOf(b.weapon) - harmOf(a.weapon))
    .map(({ weapon, rank }) => ({ weapon, reaches: rank < RANKS.none }));
}

/**
 * A spell that strikes with a weapon its caster holds, with the one its caster picks of those that reach so far (see
 * `Spell.blow`): by itself the first of them (see `weaponsFor`).
 */
function withWeapon(battle: Battle, caster: Fighter, cast: SpellCast, feet: number): SpellCast {
  const { spell } = cast;
  if (!spell.blow || cast.weapon !== undefined) return cast;
  const names = weaponsFor(caster, feet).flatMap(({ weapon, reaches }) =>
    reaches && hasHandsFor(battle, caster, weapon) ? [weapon.name] : []
  );
  if (names.length < 2) return names.length > 0 ? { ...cast, weapon: names[0] } : cast;
  const options = names.map((name) => ({ id: name, name, thing: 'weapon' as const }));
  const about = { is: 'wields' as const, who: caster.id, name: spell.id };
  const pick = decide(battle, caster, about, options, () => names[0]);
  return { ...cast, weapon: names.includes(pick) ? pick : names[0] };
}

/** Has a caster take in hand the weapon a spell strikes with so many feet off, where it is not there yet. */
function takeToStrike(battle: Battle, caster: Fighter, cast: SpellCast, feet: number): Beat[] {
  if (!cast.spell.blow) return [];
  const weapon = weaponsOf(caster).find(({ name }) => name === cast.weapon);
  if (!weapon) return [];
  const isFar = rangeOfBlow(weapon, feet)?.far;
  return handleWeapons(battle, caster, planToStrike(battle, caster, weapon, isFar, false) ?? AS_IT_IS);
}

/**
 * The blow a spell strikes with a weapon the caster holds: the one picked for it (see `withWeapon`), or the first of
 * those that may be, struck by the ability the spell is cast with in place of the weapon's own, with whatever the spell
 * does to one it hits besides.
 */
function weaponBlow(fighter: Fighter, cast: SpellCast, feet: number | undefined): AttackAction | undefined {
  const { spell } = cast;
  const all = weaponsFor(fighter, feet).map(({ weapon }) => weapon);
  const weapon = all.find(({ name }) => name === cast.weapon) ?? all[0];
  if (!weapon) return undefined;
  const shift = cast.plus - (weapon.plus ?? 0);
  const [first] = weapon.hit?.damage ?? [];
  const tier = cantripTierOf(casterLevelOf(fighter.creature, cast.known));
  const more = spell.blow?.more;
  const own = (weapon.hit?.damage ?? []).map((roll): DamageRoll => {
    if (roll !== first && roll.instead !== 'twoHands') return roll;
    const dice = diceOf(roll.dice);
    const shifted = dice ? diceText({ ...dice, plus: dice.plus + shift }) : roll.dice;
    return { ...roll, dice: shifted, type: spell.as ?? roll.type };
  });
  const damage = [...own, ...(more && tier > 0 ? [{ ...more, dice: moreDice(more.dice, more.dice, tier - 1) }] : [])];
  const struck = { name: spell.name, text: spell.text, struckWith: weapon.name };
  return { ...weapon, ...struck, bonus: weapon.bonus + shift, hit: { ...weapon.hit, ...spell.hit, damage } };
}

/**
 * The blow of a weapon that strikes by itself out of the hand of whoever let go of it, as they would strike it with one
 * hand; nothing for one whose blow the spell tells of.
 */
function blowOfItself(fighter: Fighter, { name, releases, hit }: Spell): AttackAction | undefined {
  const own = hit ? undefined : weaponsOf(fighter).find((one) => one.name === releases);
  if (!own) return undefined;
  const { to: _to, range: _range, returns: _returns, ...blow } = asImbued(fighter, own);
  const damage = (blow.hit?.damage ?? []).filter(({ instead }) => instead !== 'twoHands');
  return { ...blow, name, to: 'melee', reach: 5, struckWith: own.name, hit: { ...blow.hit, damage } };
}

/** The attack a spell makes, in the shape of any other; `feet` is how far off what it is made on stands. */
export function attackOfSpell(fighter: Fighter, cast: SpellCast, feet?: number): AttackAction {
  const { spell } = cast;
  const better = harderBy(fighter, cast.known) > 0 ? { better: true as const } : {};
  const blow = spell.blow ? weaponBlow(fighter, cast, feet) : spell.releases ? blowOfItself(fighter, spell) : undefined;
  if (blow) return { ...blow, ...better };
  const range = rangeOfSpell(spell);
  const near = spell.to === 'melee' || (range <= 5 && spell.to !== 'ranged');
  const reach = spell.hand || spell.stays?.as === 'bonus' ? (spell.stays?.reaches ?? 5) : Math.max(5, range);
  return {
    kind: 'attack',
    name: spell.name,
    text: spell.text,
    to: near ? 'melee' : 'ranged',
    bonus: cast.bonus,
    spell: true,
    ...(near ? { reach } : { range: [Math.max(range, 30), Math.max(range, 30)] as [number, number] }),
    hit: scaled(fighter, cast).hit,
    ...(spell.save ? { then: { ...spell, save: spell.save, dc: cast.dc } } : {}),
    ...(spell.betterOnMetal ? { betterOnMetal: true } : {}),
    ...(spell.ignites ? { ignites: true } : {}),
    ...(cast.isLoosed ? { unhanded: true } : {}),
    ...better,
  };
}

/** How a spell goes to somebody so many feet off, as a wall in the way sees it, a spell of a blow as that blow too. */
export function goingOfSpell(fighter: Fighter, cast: SpellCast, feet: number): LineGoing {
  if (cast.spell.kind !== 'attack') return { spell: true };
  return goingOfBlow(fighter, attackOfSpell(fighter, cast, feet), feet, {
    magical: castsMagic(cast.spell),
    spell: true,
  });
}

/** Whether a space is open ground with nobody standing in it, where a thing that takes it up may be put. */
export function isOpenSpace(battle: Battle, space: Footing): boolean {
  const { grid } = battle.ground;
  const cells = footprintOf(grid, space);
  return (
    hasRoom(battle.ground, space) &&
    ![...battle.fighters, ...(battle.about ?? [])].some(
      (one) => !one.dead && footprintOf(grid, one).some((cell) => cells.includes(cell))
    )
  );
}

/**
 * Whether the middle of an area may be put at a cell: within its reach of whoever puts it, and in their sight,
 * and where nobody stands for one that takes up the space. One called down again from under what a spell
 * left reaches as far from where that was made as it says.
 */
export function mayPutAreaAt(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  at: number,
  standing?: StandingSpell
): boolean {
  const { ground } = battle;
  const spot = { at, span: area.span ?? 1 };
  const { from, feet } = areaReachOf(battle, fighter, area, standing);
  if (area.unoccupied && !isOpenSpace(battle, spot)) return false;
  if (area.seen && !canSeeAt(battle, fighter, spot)) return false;
  return feetBetween(ground.grid, from, spot) <= feet && hasLine(ground, fighter, spot, goingOfArea(area));
}

/**
 * Where the middle of an area is put out from, and how many feet from there it may go (see `mayPutAreaAt`): as far as
 * the area reaches, and for a cube, which goes out from a point on a side of it, half of that cube more.
 */
export function areaReachOf(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  standing?: StandingSpell
): { from: Footing; feet: number } {
  const under = standing && battle.spellOf(standing.spell)?.stays?.under;
  return under !== undefined && standing?.centre !== undefined
    ? { from: { at: standing.centre, span: 1 }, feet: under }
    : { from: fighter, feet: (area.range ?? 0) + feetToSide(area) };
}

/** How many feet the middle of a cube put some way off is from the nearest of its cells. */
function feetToSide({ shape, size, range = 0 }: EffectArea): number {
  return shape === 'cube' && range > 0 ? Math.floor((size - FEET_A_CELL) / 2 / FEET_A_CELL) * FEET_A_CELL : 0;
}

/** The area a spell covers, with how far off it may be put. */
export function areaOfSpell(spell: Spell, level = spell.level): EffectArea | undefined {
  if (!spell.area) return undefined;
  const size = spell.area.size + (spell.slot?.size ?? 0) * Math.max(0, level - spell.level);
  const seen = spell.spotSeen ? { seen: true } : {};
  return { ...spell.area, size, range: spell.area.range ?? spell.range ?? 0, spell: true, ...seen };
}

/** Everybody an area catches, the ones an effect spares left out. */
export function caughtIn(
  battle: Battle,
  source: Fighter,
  area: EffectArea,
  at: number,
  asked: Parameters<typeof takesHoldOf>[3],
  foesOnly: boolean
): { cells: number[]; caught: Fighter[] } {
  const cells = cellsOfArea(battle.ground, area, source, at);
  const set = new Set(cells);
  const caught = battle.fighters.filter(
    (one) =>
      !one.dead &&
      !one.gone &&
      (one.id !== source.id ||
        one.body !== undefined ||
        area.itself === true ||
        (area.shape !== 'emanation' && (area.range ?? 0) > 0)) &&
      (!foesOnly || one.side !== source.side) &&
      takesHoldOf(battle, source, one, asked) &&
      ((area.itself && one === source) || catchesIn(battle, source, set, asItStands(one))) &&
      reachesUpTo(battle.ground, area, source, at, asItStands(one))
  );
  return { cells, caught };
}

/** How the caster of a spell put at a place picks among those it catches (see {@link areaPickOf}). */
export interface AreaPick {
  /** Whether those picked are those it is cast on, or those it spares. */
  readonly by: 'choose' | 'spare';
  /** How many may be picked at most; any number where none is told. */
  readonly most?: number;
  /** Whether whom its caster does not see may be spared it too. */
  readonly unseen?: true;
  /** Whether it helps those it is cast on, so that they are its caster's friends where nobody is picked. */
  readonly helps?: true;
}

/**
 * How a spell put at a place that asks saves or heals lets its caster pick among those it catches: those of the
 * caster's choice, for a spell that says so, so many at most where it tells how many; or those spared it of the others
 * the caster sees (see {@link mayBePicked}), one more than the level it is cast at, for an evocation of one who has
 * learnt to sculpt them, but for one that goes on asking for saves (see `sculptAhead`), and any number for one that
 * says so (see `Spell.designates`); null where it takes in all alike,
 * and for what a spell left does once more, which is no cast.
 */
export function areaPickOf(caster: Fighter, { cast, standing }: Pick<Use, 'cast' | 'standing'>): AreaPick | null {
  if (!cast || standing) return null;
  const { spell, level } = cast;
  if (!spell.area || (spell.kind !== 'save' && spell.kind !== 'heal')) return null;
  if (spell.kind === 'heal') return { by: 'choose', most: scaled(caster, cast).targets, helps: true };
  if (spell.designates) return { by: 'spare', ...(spell.designates === 'anybody' ? { unseen: true } : {}) };
  if (spell.choosy) return spell.targets ? { by: 'choose', most: scaled(caster, cast).targets } : { by: 'choose' };
  return sculpts(caster, spell) && !lastsOn(spell) ? { by: 'spare', most: 1 + level } : null;
}

/**
 * Those of whom an area catches that it is cast on, as its caster picks them (see {@link areaPickOf}): those it
 * names, the first so many at most, or else its caster's foes, or friends where it helps them; or all but those spared
 * it, the first so many it names
 * of the others the caster sees, or else its caster's friends among them.
 */
export function pickedIn(
  battle: Battle,
  caster: Fighter,
  pick: AreaPick,
  caught: readonly Fighter[],
  { targets, spared }: Aim
): Fighter[] {
  const most = pick.most ?? Infinity;
  const named = (ids: readonly string[]): Fighter[] =>
    caught.filter((one) => ids.includes(one.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (pick.by === 'choose') {
    const isMeant = (one: Fighter): boolean => (one.side === caster.side) === (pick.helps === true);
    return (targets?.length ? named(targets) : caught.filter(isMeant)).slice(0, most);
  }
  const spares = spared ? named(spared) : caught.filter((one) => one.side === caster.side);
  const kept = spares.filter((one) => mayBePicked(battle, caster, pick, one)).slice(0, most);
  return caught.filter((one) => !kept.includes(one));
}

/** Whether a caster may pick one an area catches: anybody to cast it on; to spare it, another, one it sees mostly. */
export function mayBePicked(battle: Battle, caster: Fighter, pick: AreaPick, one: Fighter): boolean {
  return pick.by === 'choose' || (one.id !== caster.id && (pick.unseen === true || canSee(battle, caster, one)));
}

/**
 * Whether a spell that lasts leaves its caster's friends alone: one that says it harms enemies alone, one that asks of
 * whomever its caster has it ask, and one about its caster, whose caster chooses whom it spares; not one put down where
 * its caster was, to lie there, nor one that may heal them as well.
 */
export function sparesFriends(spell: Spell, area: EffectArea | undefined = spell.area): boolean {
  if (spell.stays?.enemies || (spell.stays?.atWill && !spell.orHeals)) return true;
  return area?.shape === 'emanation' && spell.stays !== undefined && !spell.stays.put;
}

/**
 * Whether an area of a spell is cast on its caster's foes alone as it is put, whoever is picked: one that leaves the
 * caster's friends alone (see {@link sparesFriends}) but for one whose caster says whom (see `Spell.designates`).
 */
export function goesByFoes(spell: Spell, area: EffectArea | undefined = spell.area): boolean {
  return !spell.designates && sparesFriends(spell, area);
}

/** What a spell deals, for the kinds of harm it does: on a hit or a failed save, by any of its rays, or as it bursts. */
function harmOfSpell({ rayTable, hit, fail, damage, burst }: Spell): HitEffect {
  if (rayTable) return { damage: rayTable.flatMap((ray) => ray.fail.damage ?? []) };
  const dealt = (hit ?? fail)?.damage ?? damage ?? [];
  return { damage: [...dealt, ...(burst?.fail?.damage ?? [])] };
}

/** What every ray of a spell adds of the caster's modifier, for one who has learnt to make that spell hurt more. */
function agonyOf(caster: Fighter, { spell, plus }: SpellCast): number {
  return traitOf(caster, 'agonizing')?.cantrips?.includes(spell.id) ? Math.max(0, plus) : 0;
}

/** Whether a spell hurts those who resist it by half, being a cantrip of one who has learnt that. */
export function isPotent(caster: Fighter, { level, notSpell }: Spell): boolean {
  return level === 0 && !notSpell && traitOf(caster, 'potentCantrip') !== undefined;
}

/** Whether a spell deals half of its damage to one its attack misses: by its own words, or being potent by the newer rules. */
export function halvesOnMiss(caster: Fighter, spell: Spell): boolean {
  const isGrazing = isPotent(caster, spell) && traitOf(caster, 'potentCantrip')?.missesToo === true;
  return (spell.kind === 'attack' && spell.half === true) || isGrazing;
}

/** How one left to itself would break a spell off as it is cast: outright (see `Spell.stopsUpToSlot`) where it can. */
function counterOf(counters: readonly ReactionCast[], { level }: SpellCast): ReactionCast | undefined {
  const own = counters.filter(isOwnCast);
  return own.find(({ cast }) => cast.spell.stopsUpToSlot === true && level <= cast.level) ?? own[0];
}

/**
 * Whether anybody can tell that a spell is cast: one that takes no words, no gestures and nothing to hold does not
 * show.
 */
function showsAsCast({ wordless, somatic, material }: Spell): boolean {
  return !wordless || somatic === true || material !== undefined;
}

/** Whether anybody can tell that a use casts a spell, by what of the words, the gestures and the rest it takes. */
function isSeenToCast(use: Use): boolean {
  const { spell } = use.cast ?? {};
  if (!spell) return false;
  const isShown = (part: SpellPart, takes: boolean): boolean => takes && !goesWithout(use, part);
  return (
    isShown('verbal', !spell.wordless) ||
    isShown('somatic', spell.somatic === true) ||
    isShown('material', spell.material !== undefined)
  );
}

/** What the save a counterspell asks of a caster is against. */
function counterAsks({ id }: Fighter, { spell, level }: SpellCast): SaveAgainst {
  return { name: spell.name, by: id, spell: true, level };
}

/** Whether a counterspell is wasted on a caster: one it does nothing to, or one that never fails the save it asks. */
function isLostOn(battle: Battle, caster: Fighter, other: Fighter, cast: SpellCast): boolean {
  const { spell, level, dc } = cast;
  if (isUnmoved(battle, caster, other.id, { name: spell.id, level })) return true;
  return !spell.stopsUpToSlot && chanceToSave(battle, caster, 'con', dc, counterAsks(other, cast)) === 1;
}

/**
 * The tries at breaking a spell off as it is cast, by each in turn who may make one till one of them does it, whose own
 * spell may be broken off the same way. One left to itself does it to any spell of the second level or higher. A scroll
 * the spell was read off is there as before then.
 */
function countered(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  draw: Draw,
  use?: Use
): { beats: Beat[]; stopped: boolean } {
  const { spell, level } = cast;
  const beats: Beat[] = [];
  const isHidden = !(use ? isSeenToCast(use) : showsAsCast(spell));
  const body = asItStands(caster);
  const brokenOff = (): { beats: Beat[]; stopped: boolean } => {
    keepScroll(battle, cast);
    return { beats, stopped: true };
  };
  for (const other of spell.notSpell || isHidden ? [] : battle.fighters) {
    if (other.side === caster.side || !canReact(other)) continue;
    if (feetToCast(battle, other, body) > 60 || !canSee(battle, other, body)) continue;
    const known = reactionSpells(battle, other, ({ kind }) => kind === 'counter');
    const counters = known.filter((use) => !isLostOn(battle, caster, other, use.cast));
    if (counters.length < 1) continue;
    const best = counterOf(known, cast);
    const pick = decide(
      battle,
      other,
      { is: 'casts', who: caster.id, name: spell.id, level },
      counters.map((use) => optionOfCast(use)),
      () => (level < 2 || !best || !counters.includes(best) ? PASS : optionOfCast(best).id)
    );
    const use = counters.find((one) => optionOfCast(one).id === pick);
    if (!use) continue;
    const thrown = castAsReaction(battle, other, use, [caster.id], draw);
    beats.push(...thrown.beats);
    if (!thrown.comesOff) continue;
    const answer = countered(battle, other, use.cast, draw);
    beats.push(...answer.beats);
    if (answer.stopped) continue;
    if (use.cast.spell.stopsUpToSlot) {
      if (level <= use.cast.level) return brokenOff();
      const check = rollCastingCheck(battle, other, use.cast.plus, 10 + level, use.cast.spell.name, draw);
      beats.push(check.beat);
      if (check.made) return brokenOff();
      continue;
    }
    const save = rollSave(battle, caster, 'con', use.cast.dc, counterAsks(other, use.cast), draw);
    beats.push(save.beat);
    if (save.made) continue;
    if (cast.slot) caster.used[`slot:${cast.slot}`] = Math.max(0, (caster.used[`slot:${cast.slot}`] ?? 1) - 1);
    return brokenOff();
  }
  return { beats, stopped: false };
}

/**
 * Casts a spell and holds its magic back, for a reaction to let go later (see `Use.released`): it is countered as any
 * other may be, and its caster concentrates on it meanwhile, whatever else it concentrated on over.
 */
export function castHeld(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  draw: Draw
): { beats: Beat[]; isHeld: boolean } {
  const { beats, stopped } = countered(battle, caster, cast, draw);
  if (stopped) return { beats, isHeld: false };
  const over = [...endByDoing(caster, 'casts'), ...stopHolding(battle, caster)];
  caster.holding = cast.spell.id;
  return { beats: [...beats, ...over], isHeld: true };
}

/** The save one who will not have its shape changed makes, for a caster to bend. */
const SHAPES: SaveAsked = { save: 'wis', fail: { conditions: [] } };

/** The kinds of spell that go at those they are turned on without an attack. */
const GOES_AT: ReadonlySet<Spell['kind']> = new Set(['save', 'darts', 'word']);

/**
 * Has a spell that harms go past whatever shelters those it is turned on (see `turnAway`), each of whom it goes at
 * after all put in place of whom it was meant for: by the older rules any that is turned on foes, and by the newer one
 * that deals damage.
 */
function turnSpell(battle: Battle, caster: Fighter, cast: SpellCast, targets: Fighter[], draw: Draw): Beat[] {
  const { spell } = cast;
  const harms = battle.edition === '5.1' || (harmOfSpell(spell).damage?.length ?? 0) > 0;
  if (!GOES_AT.has(spell.kind) || spell.notSpell || !harms) return [];
  const { ground } = battle;
  const others = (one: Fighter): boolean => {
    const feet = feetBetween(ground.grid, caster, one);
    const isInReach = feet <= Math.max(5, spell.range ?? 0) && !targets.includes(one);
    return isInReach && takesHoldOf(battle, caster, one, spell) && hasLine(ground, caster, one, { spell: true });
  };
  const beats: Beat[] = [];
  for (const target of [...targets]) {
    if (target.side === caster.side) continue;
    const met = turnAway(battle, caster, target, { goes: 'spell', name: spell.id, others }, draw);
    beats.push(...met.beats);
    targets.splice(targets.indexOf(target), 1, ...(met.target ? [met.target] : []));
  }
  return beats;
}

/** Casts a spell into a guardian for that to hold it (see `storeSpell`), where nobody breaks it off. */
function castInto(battle: Battle, caster: Fighter, use: Use, into: string, cast: SpellCast, draw: Draw): Beat[] {
  noteCast(battle, caster, { level: cast.spell.level, as: use.as });
  const { beats, stopped } = countered(battle, caster, cast, draw, use);
  return [...beats, ...endByDoing(caster, 'casts'), ...(stopped ? [] : storeSpell(battle, caster, into, cast))];
}

/** Those a spell that heals in an area is cast on, as its caster picks them there (see {@link areaPickOf}). */
function pickedToMend(battle: Battle, caster: Fighter, use: Use, aim: Aim): Fighter[] | undefined {
  const { spell, level } = use.cast ?? {};
  const area = spell?.kind === 'heal' ? areaOfSpell(spell, level) : undefined;
  const pick = areaPickOf(caster, use);
  if (!spell || !area || !pick) return undefined;
  return pickedIn(battle, caster, pick, caughtIn(battle, caster, area, aim.at ?? caster.at, spell, false).caught, aim);
}

/** How many of the hit points a spell divides go to each it heals, as its caster names them or else by need. */
function sharesOf(spell: Spell, healed: readonly Fighter[], { targets, shares }: Aim): HealingShared {
  return healingShared(averageOf(spell.dice ?? '0'), healed, sharesNamed(targets, shares));
}

/**
 * The kinds of spell that do whom they are cast on good and ask nothing of anybody, which tell of one they do nothing
 * to.
 */
const HELPS: ReadonlySet<Spell['kind']> = new Set(['heal', 'raise', 'steady', 'cure']);

/**
 * Casts a spell, or calls down once more what one its caster left to come again does: that is no casting, so
 * nothing counters it, and the caster's hold on the spell and what it left stay as they were. Letting go of one cast
 * before is none either. What is no spell (see `Spell.notSpell`) ends nothing that ends as its caster casts.
 */
export function castSpell(battle: Battle, caster: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const readied = use.kept ? [] : readyHands(battle, caster, use);
  const beats = [...readied, ...castingFrom(battle, caster, use, () => castHere(battle, caster, use, aim, draw))];
  if (use.cast) beats.push(...say(battle, caster, use.cast.spell, aim.asked?.words[0]));
  if (use.cast && !use.standing && !use.released && !use.kept) {
    const { spell, level } = use.cast;
    beats.push(...painOfCasting(battle, caster, spell, level, draw));
    if (spell.wearies && !(use.action.kind === 'spells' && use.action.behalf))
      beats.push(...wearByWish(caster, spell, draw));
  }
  const isSpell = use.cast !== undefined && !use.cast.spell.notSpell && !use.kept;
  return isSpell && affectsFoe(battle, caster, beats) ? [...beats, ...endByDoing(caster, 'castsAtFoe')] : beats;
}

/**
 * What a spell asks of all it catches that deals them damage divided among them (see `Spell.parted`): as much of that to
 * each as to any other.
 */
function partedAmong(
  battle: Battle,
  caster: Fighter,
  { id, parted, fail, save = 'dex', sure }: Spell,
  caught: readonly Fighter[],
  draw: Draw,
  tell: ReturnType<typeof tellOf>
): SaveAsked {
  const { dice, times } = parted ?? { dice: '1', times: 1 };
  const whole = throwFor(battle, caster, dice, id, draw, tell).total * times;
  const each = `${Math.floor(whole / Math.max(1, caught.length))}`;
  return {
    save,
    ...(sure ? { sure } : {}),
    fail: { damage: [{ dice: each, type: fail?.damage?.[0]?.type ?? 'force' }] },
  };
}

/** What somebody does of its own as a spell is cast, which is nothing the spell does to it. */
const OWN_DOING: ReadonlySet<Beat['is']> = new Set(['use', 'attack']);

/** Whether anything told of a spell befell a foe of whoever cast it. An attack made by it ends the same by itself. */
function affectsFoe(battle: Battle, { side }: Fighter, beats: readonly Beat[]): boolean {
  const isFoe = (id: string): boolean => (fighterOf(battle, id)?.side ?? side) !== side;
  return beats.some((beat) => 'who' in beat && !OWN_DOING.has(beat.is) && isFoe(beat.who));
}

/** The kinds of spell a caster casts on itself alone that go to its steed as well (see `steedAlong`). */
const SHARED: ReadonlySet<Spell['kind']> = new Set([...HELPS, 'gives', 'step']);

/** Whether a spell is cast on its caster and nobody else: no area, no weapon to be struck with, and nobody taken along. */
function isOnSelfAlone(spell: Spell, caster: Fighter, picked: readonly (Fighter | StruckThing)[]): boolean {
  if (!SHARED.has(spell.kind) || spell.area || spell.afterHit) return false;
  return picked.length > 0 ? picked.every((one) => one === caster) : spell.on === 'self' || spell.kind === 'step';
}

/**
 * The steed a caster has what it casts on itself alone go to as well, where it has one it may do so with and wants to;
 * one that would be somewhere else by it only where there is room for that.
 */
function sharedWithSteed(battle: Battle, caster: Fighter, { spell }: SpellCast, at?: number): Fighter | undefined {
  const steed = steedAlong(battle, caster);
  if (!steed || (spell.kind === 'step' && !(at !== undefined && mayStepTo(battle, steed, at, Infinity))))
    return undefined;
  const about = { is: 'steed', who: steed.id, name: spell.id } as const;
  return decides(battle, caster, about, { id: 'share', name: spell.id }, () => true) ? steed : undefined;
}

/** Casts a spell from where its caster is taken to stand (see {@link castSpell}). */
function castHere(battle: Battle, caster: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { water } = aim;
  const cast = use.cast && water ? { ...use.cast, spell: ruledSpell(use.cast.spell, water), water } : use.cast;
  if (!cast) return [];
  const { released = false } = use;
  const slowed = released ? { beats: [], stops: false } : slowedCasting(battle, caster, use, cast, aim, draw);
  if (slowed.stops) return slowed.beats;
  if (use.stores) return [...slowed.beats, ...castInto(battle, caster, use, use.stores, cast, draw)];
  const { spell } = cast;
  const again = use.standing !== undefined;
  const size = scaled(caster, cast);
  const goesOut = isSent(spell);
  if (goesOut) aim = { ...aim, at: sentTo(battle, caster, use, aim) };
  const hit = spell.afterHit && hitFor(battle, caster, spell.afterHit, spell.id);
  const isHeld = spell.kind === 'crush' || spell.kind === 'haul';
  const burnt = again && spell.fail?.heats ? touchingHeat(battle, caster, spell.id) : undefined;
  const named = isHeld
    ? heldByHandOf(battle, caster.id)
    : burnt
      ? [burnt]
      : goesOut
        ? []
        : (pickedToMend(battle, caster, use, aim) ?? aimedBy(battle, spell, aim));
  const chosen = !hit ? named : spell.kind === 'heal' ? [caster] : struckBy(battle, hit);
  if (hit) noteFollowed(caster, hit, spell);
  const sharing = goingOn(battle, spell, chosen.slice(0, Math.max(size.targets, size.rays, size.darts, 1)));
  const picked = [...new Set(sharing)];
  const steed = isOnSelfAlone(spell, caster, picked) ? sharedWithSteed(battle, caster, cast, aim.at) : undefined;
  const aimed = steed ? [...picked, steed] : picked;
  const sent = new Map<string, boolean>();
  const isKept = isHeld || burnt !== undefined;
  const holds = (one: Fighter): boolean =>
    takesHoldOf(battle, caster, one, isKept || (spell.branches && one !== aimed[0]) ? onward(spell) : spell);
  const targets = aimed
    .filter((one): one is Fighter => !isStruckThing(one))
    .filter((one) => holds(one) && !isPast(use.standing, one));
  const sections = aimed.filter(isStruckThing);
  const area = areaOfSpell(spell, cast.level);
  const at =
    aim.at ?? aim.points?.[0] ?? aim.wall?.points[0] ?? targets[0]?.at ?? sections[0]?.spots[0].at ?? caster.at;
  const spots = spell.places && aim.points?.length ? aim.points : [at];
  const lay = spell.wall && aim.wall ? layWall(battle, caster, spell, aim.wall) : undefined;
  const isLaid = spell.charge !== undefined;
  const charge = isLaid ? { charge: 'laid' as const } : use.bursts ? { charge: 'bursts' as const } : {};
  const beats: Beat[] = [
    ...slowed.beats,
    {
      is: 'use',
      who: caster.id,
      name: spell.name,
      as: use.as,
      targets: aimed.map(({ id }) => id),
      spell: spell.id,
      ...(cast.slot ? { slot: cast.slot } : {}),
      ...(again || released ? { uncast: true } : {}),
      ...(cast.ritual ? { ritual: true } : {}),
      ...(use.through === undefined ? {} : { through: use.through }),
      ...(area && !isLaid ? { area, aim: at, cells: cellsOver(battle.ground, area, caster, spots) } : { aim: at }),
      ...(spots.length > 1 ? { points: [...spots] } : {}),
      ...charge,
      ...(lay ? { cells: lay.cells } : {}),
      types: kindsOf(harmOfSpell(spell)),
    },
  ];
  const isOut = (one: EffectOn): boolean => one.name === spell.id && one.from === caster.id;
  if (spell.toggles && caster.effects.some(isOut)) {
    return [...beats, ...dropEffects(caster, isOut), { is: 'fade', who: caster.id, spell: spell.id }];
  }
  if (!again && !released) {
    if (!spell.notSpell)
      noteCast(battle, caster, {
        level: spell.level,
        as: use.as,
        ...(isBent(cast, 'quickened') ? { quickened: true } : {}),
      });
    beats.push(...(cast.bends ?? []).map(({ way }) => bentBeat(caster, cast, way)));
    const answer = countered(battle, caster, cast, draw, use);
    beats.push(...answer.beats);
    if (answer.stopped) return beats;
    const taken = absorbedBy(battle, caster, cast, area || sections.length > 0 ? [] : targets, draw);
    beats.push(...taken.beats);
    if (taken.isAbsorbed) return beats;
  }
  if (!again) {
    const cells = area && !isLaid ? cellsOver(battle.ground, area, caster, spots) : [];
    askIfLetIn(battle, caster, cast, { targets, cells });
  }
  if (!again) beats.push(...soundOf(battle, caster, spell, at));
  if (!again && !area) beats.push(...turnSpell(battle, caster, cast, targets, draw));
  if (!spell.notSpell && !use.bursts && !use.kept) beats.push(...endByDoing(caster, 'casts'));
  if (spell.concentration && !again) {
    beats.push(...stopHolding(battle, caster));
    caster.holding = spell.id;
    if (isBent(cast, 'extended') && battle.edition === '5.2.1') caster.holdsWell = spell.id;
    else delete caster.holdsWell;
  }
  if (spell.single && !again) beats.push(...endEarlier(battle, caster, spell));
  if (!again) beats.push(...freeTheLast(battle, caster, spell, cast.way), ...layToRest(battle, caster, spell.id));
  if (spell.holdsOne) beats.push(...letGoOfOthers(battle, caster, spell, targets));
  if (!again && !released) beats.push(...asCast(battle, caster, cast, kindsOf(harmOfSpell(spell)), draw));
  if (!again && !released) beats.push(...sculptAhead(battle, caster, cast, draw));
  if (isLaid) {
    beats.push(...bendAhead(battle, caster, cast));
    beats.push(...layCharge(battle, caster, spell, leftBy(caster, cast), at, cast.bends));
    letMarksGo(battle, caster, spell.id);
    return [...beats, ...afterCast(battle, caster, cast, beats, draw)];
  }
  const { standing } = use;
  const made =
    spell.hand &&
    sendHand(battle, caster, spell, { one: aimed[0], at: aim.at }, { standing, left: leftBy(caster, cast) });
  if (spell.hand && !made) return beats;
  if (made) beats.push(...made.beats);
  const waits = spell.stays?.waits === true && !again;
  const struckThere = goesOut && !waits ? pickedToStrike(battle, caster, use, at, aim) : undefined;
  const hand = made ? handSpaceOf(made.hand) : goesOut ? sentSpace(battle, at, struckThere) : undefined;
  const isNew = !again && !released;
  const takesIn =
    isNew && area ? caughtOver(battle, caster, area, spots, spell, sparesFriends(spell, area)).caught : targets;
  const isMost =
    use.most === true || (isNew && overchannels(battle, caster, cast, { deals: dealsDamage(spell), taken: takesIn }));
  const tell = (beat: Beat): void => void beats.push(beat);
  const rethrows = isMost || use.standing?.most ? mostThrown : empowering(battle, caster, cast, draw, tell);
  const later = <T>(one: T): T => (isMost && battle.edition === '5.1' ? mostDealt(one) : one);
  const adds = use.standing ? (use.standing.adds ?? []) : addedOnceBy(caster, cast, kindsOf(harmOfSpell(spell)));
  const isEachRolled = spell.kind === 'attack' || spell.kind === 'darts';
  const toAll = isEachRolled ? [] : adds.filter(isToAdd);
  const oneKind = toAll.every(({ kind }) => kind) ? toAll[0]?.kind : undefined;
  const along = area?.shape === 'line' ? wayToward(battle.ground.grid, caster, at) : undefined;
  const bound = imprisonedBy(spell, cast.way, aim.asked?.words[0]);
  const from = {
    name: spell.id,
    by: caster.id,
    ...(bound ? { bound } : {}),
    ...magicOf(spell),
    eased: spell.eased,
    dc: cast.dc,
    turns: use.standing?.turns ?? roundsOf(spell),
    held: spell.concentration,
    level: cast.level,
    ...(!area && aimed.length === 1 ? { alone: true as const } : {}),
    plus: (spell.plusAbility ? cast.plus : 0) + addedToAll(toAll),
    origin: hand ?? (area ? originOf(area, caster, at) : caster),
    along,
    ...(spell.rayTable && oneKind ? { plusFor: oneKind } : {}),
    ...contestOf(cast),
    ...(aim.at === undefined
      ? {}
      : { to: { at: aim.at, ...(aim.up ? { up: aim.up } : {}), ...(aim.item ? { item: aim.item } : {}) } }),
  };
  const asks = (one: SaveAsked, ones: readonly Fighter[]): Beat[] =>
    again ? [] : bendAgainst(battle, caster, cast, one, ones, draw);
  const asking: AskedBy = { ...from, asks, ...(rethrows ? { rethrows } : {}) };
  const granted = { ...from, save: { ability: spell.save ?? ('wis' as const), dc: cast.dc } };
  const grazes = isPotent(caster, spell);
  const asked: SaveAsked = {
    ...spell,
    save: spell.save ?? 'dex',
    dc: cast.dc,
    fail: size.fail,
    half: spell.half || grazes,
    hold: later(size.hold),
  };
  const harmBy = { by: caster.id, name: spell.id, level: cast.level };
  const harmWhen = { plus: from.plus, ...(rethrows ? { rethrows } : {}) };
  const moved = targets.filter((one) => !isUnmoved(battle, one, caster.id, harmBy, true));
  if (HELPS.has(spell.kind)) {
    const kept = targets.filter((one) => !moved.includes(one));
    beats.push(...kept.map((one): Beat => ({ is: 'unmoved', who: one.id, name: spell.id })));
  }
  let appeared: string[] = [];
  switch (spell.kind) {
    case 'attack': {
      if (armsOnly(spell) && !again) break;
      let landed: StruckHit | undefined;
      const isTwinned = isBent(cast, 'twinned');
      const rays = isTwinned ? Math.min(size.rays, aimed.length) : size.rays;
      const shared = struckThere ? [struckThere] : isTwinned ? aimed : sharing;
      for (let ray = 0; ray < rays; ray++) {
        const target = shared[ray % Math.max(1, shared.length)];
        if (!target || (isDone(battle, target) && aimed.every((one) => isDone(battle, one)))) break;
        const alive = isDone(battle, target) ? aimed.find((one) => !isDone(battle, one)) : target;
        if (!alive) break;
        const plus = (spell.plusAbility ? cast.plus : 0) + agonyOf(caster, cast);
        const isMoreToCome = ray + 1 < rays;
        if (isStruckThing(alive) && spell.rams) {
          beats.push(...ram(battle, caster, alive.id, cast.charges ?? 1, draw));
          continue;
        }
        if (isStruckThing(alive)) {
          const feet = feetToThing(battle, caster, alive);
          const armed = withWeapon(battle, caster, cast, feet);
          beats.push(...takeToStrike(battle, caster, armed, feet));
          const action = attackOfSpell(caster, armed, feet);
          const magical = castsMagic(spell);
          const more = {
            magical,
            plus,
            adds,
            isMoreToCome,
            grazes: halvesOnMiss(caster, spell),
            bursts: cast.plus,
            ...(rethrows ? { rethrows } : {}),
            ...(hand ? { origin: hand } : {}),
          };
          beats.push(...strikeThing(battle, caster, { ...action, name: spell.id }, alive, draw, more));
          continue;
        }
        const turned = turnedAside(alive, caster, spell, sent, draw);
        beats.push(...turned.beats);
        if (turned.isSent === false) continue;
        const struckOne = turned.isSent ? caster : alive;
        const feet = feetBetween(battle.ground.grid, caster, alive);
        const armed = withWeapon(battle, caster, cast, feet);
        beats.push(...takeToStrike(battle, caster, armed, feet));
        const action = attackOfSpell(caster, armed, feet);
        const blow = {
          magical: castsMagic(spell),
          plus,
          adds,
          isMoreToCome,
          from: {
            held: spell.concentration,
            turns: roundsOf(spell),
            dc: cast.dc,
            level: cast.level,
            hold: later(size.hold),
          },
          ...(spell.drain ? { drain: { more: gentleOf(battle, caster, cast) } } : {}),
          grazes: halvesOnMiss(caster, spell),
          bursts: cast.plus,
          ...(turned.isSent ? { origin: alive } : hand ? { origin: hand } : {}),
          ...(rethrows ? { rethrows } : {}),
        };
        const struck = strike(battle, caster, { ...action, name: spell.id }, struckOne, draw, blow);
        beats.push(...struck);
        landed = caster.spent.hit ??= landed;
        if (spell.leaps) {
          const after = chosen.slice(sharing.length).filter((one): one is Fighter => !isStruckThing(one));
          beats.push(...leapOn(battle, caster, cast, { first: struckOne, after, struck, sent }, draw, blow));
        }
      }
      if (size.burst?.area && targets[0]) {
        const middle = sent.get(targets[0].id) ? caster : targets[0];
        const { caught } = caughtIn(
          battle,
          middle,
          { ...size.burst.area, range: 5, spell: true },
          middle.at,
          {},
          false
        );
        const about = [middle, ...caught.filter((one) => one !== middle)];
        const plus = (asking.plus ?? 0) + addsNow(battle, caster, middle.id, spell.id, adds);
        beats.push(...askSaves(battle, caster, about, size.burst, { ...asking, plus, origin: middle }, draw));
      }
      break;
    }
    case 'save':
      if (isNew && spell.on === 'self' && spell.gives) beats.push(...grant(battle, caster, spell.gives, granted, draw));
      if (hit && size.hits) beats.push(...addToHit(battle, caster, cast, hit, aimed[0], granted, draw));
      if (area && spell.places?.each) {
        for (const spot of spots) {
          const { caught } = caughtIn(battle, caster, area, spot, spell, false);
          const way = { ...asking, origin: originOf(area, caster, spot) };
          beats.push(...askSaves(battle, caster, caught, asked, way, draw));
        }
        break;
      }
      if (area) {
        const pick = areaPickOf(caster, use);
        const { cells, caught, placeOf } = caughtOver(battle, caster, area, spots, spell, goesByFoes(spell, area));
        const chosen = pick ? pickedIn(battle, caster, pick, caught, aim) : caught;
        const things = spell.objects === 'area' || spell.objects === 'plain';
        const struck = things
          ? thingsIn(battle, cellsOver(battle.ground, area, caster, spots, { walls: true }), spell.objects === 'plain')
          : [];
        const foes = foesAmong(battle, caster, chosen);
        const onAll = rethrows && ((throws: readonly DamageThrown[]) => rethrows(throws, foes));
        const doneTo = onRolls(battle, caster, { name: spell.id, rethrows: onAll }, draw, tell);
        const asPut = spell.parted ? partedAmong(battle, caster, spell, chosen, draw, tell) : asked;
        const shared = sharedRollsOf(asPut, draw, doneTo);
        if (isFiery(asked.fail) && !area.unoccupied) beats.push(...exposeToFire(battle, cells));
        for (const one of chosen.filter((each) => reflects(each, spell))) {
          const turned = turnedAside(one, caster, spell, sent, draw);
          beats.push(...turned.beats);
          if (!turned.isSent) continue;
          const back = caughtIn(battle, one, area, caster.at, spell, false).caught;
          const along = wayToward(battle.ground.grid, one, caster.at);
          const way = { ...asking, along, origin: originOf(area, one, caster.at) };
          beats.push(...askSaves(battle, caster, back, asPut, way, draw, shared));
        }
        if (spell.stays?.quiet && !again) beats.push(...bendAgainst(battle, caster, cast, asked, chosen, draw));
        if (!spell.stays?.quiet) {
          const taken = chosen.filter(({ id }) => !sent.has(id));
          const origins = (one: Fighter): Footing => originOf(area, caster, placeOf(one));
          const over = spots.length > 1 ? { ...asking, origins } : asking;
          const { healed, seared } = litBy(battle, caster, spell, taken);
          const lit = { ...cast, plus: cast.plus + gentleOf(battle, caster, cast) };
          beats.push(...healed.flatMap((one) => healInLight(battle, caster, one, lit, draw)));
          beats.push(...askSaves(battle, caster, seared, asPut, over, draw, shared));
          beats.push(...harmThings(battle, caster, struck, asked.fail, harmBy, { ...harmWhen, shared }, draw));
          if (spell.stays?.once) appeared = chosen.map((one) => one.id);
          if (spell.shoves) beats.push(...shoveAbout(battle, caster, spell, cells));
          const outline = spell.outlines && outlineIn(battle, leftBy(caster, cast), cells);
          if (outline) battle.standing.push(outline);
        }
        if (isFiery(asked.fail)) beats.push(...burn(battle, area.unoccupied ? [at] : cells, caster, draw));
        if (spell.ignites) beats.push(...igniteTies(battle, cells));
      } else {
        const foes = foesAmong(battle, caster, targets);
        const onAll = rethrows && ((throws: readonly DamageThrown[]) => rethrows(throws, foes));
        const doneTo = onRolls(battle, caster, { name: spell.id, rethrows: onAll }, draw, tell);
        const shared = sharedRollsOf(asked, draw, doneTo);
        const decoys = targets.filter((one) => one.side !== caster.side && goesAtPhantasm(battle, caster, one, draw));
        const met = { save: asked.save, dc: cast.dc, fail: asked.fail, name: spell.id, by: caster.id, spell: true };
        beats.push(...decoys.flatMap((one) => askPhantasms(battle, one, 1, met, draw)));
        const real = targets.filter((one) => !decoys.includes(one));
        const isWilling = made !== undefined && real.every((one) => one.side === caster.side);
        const put = isWilling ? { ...asked, sure: true } : asked;
        beats.push(...askSaves(battle, caster, real, put, asking, draw, shared));
        if (made && real[0]) bringHand(battle, made.hand, real[0]);
        beats.push(
          ...(spell.unmakes
            ? unmakeThings(battle, caster, sections)
            : harmThings(battle, caster, sections, asked.fail, harmBy, { ...harmWhen, shared }, draw))
        );
      }
      break;
    case 'darts': {
      const { dice } = spell.damage?.[0] ?? { dice: '1d4+1' };
      const shared = sharing.flatMap(({ id }) => (targets.some((one) => one.id === id) ? [id] : []));
      for (const [index, aimedAt] of targets.entries()) {
        if (goesAtPhantasm(battle, caster, aimedAt, draw)) continue;
        const turned = turnedAside(aimedAt, caster, spell, sent, draw);
        beats.push(...turned.beats);
        const target = turned.isSent ? caster : aimedAt;
        if (turned.isSent === false || traitOf(target, 'dartProof')) continue;
        const shield = shieldFromDarts(battle, caster, target, spell, draw);
        beats.push(...shield.beats);
        if (shield.isUp) continue;
        const shots = shotsAt(size.darts, shared, aimedAt.id);
        const damage = Array.from({ length: shots }, (): DamageRoll => ({ dice, type: 'force' }));
        const plus = addsNow(battle, caster, target.id, spell.id, adds, index + 1 < targets.length);
        const when = { magical: true, plus, ...(rethrows ? { rethrows } : {}) };
        beats.push(...inflict(battle, caster, target, { damage }, harmBy, when, draw));
      }
      break;
    }
    case 'heal': {
      const shares = spell.divided ? sharesOf(spell, moved, aim) : undefined;
      for (const target of moved) {
        beats.push(...cure(battle, curingOf(spell, cast.level), target, draw, caster));
        const gentle = gentleOf(battle, caster, cast);
        const dice = shares ? `${shares.get(target.id)}` : (size.dice ?? '1d8');
        const thrown = traitOf(caster, 'supremeHealing')
          ? highestOf(dice)
          : throwFor(battle, caster, dice, spell.id, draw, tell);
        const plus = (spell.plusAbility ? cast.plus : 0) + gentle;
        const told = { ...thrown, plus: thrown.plus + plus };
        beats.push(...heal(battle, target, thrown.total + plus, spell.id, caster.id, told));
        if (spell.gives) beats.push(...grant(battle, target, spell.gives, granted, draw), ...regrow(target, 0));
        if (spell.raisesUp) beats.push(...riseAtWord(battle, caster, target, spell.id));
        if (spell.rests) beats.push(...restBySpell(battle, caster, target, spell.id, draw));
      }
      break;
    }
    case 'gives':
    case 'mark': {
      if (hit) {
        beats.push(...addToHit(battle, caster, cast, hit, aimed[0], granted, draw));
        break;
      }
      const gives = again ? giftAt(spell, size) : lentAsChosen(battle, caster, spell.id, giftAt(spell, size));
      if (gives.heartens !== undefined) gives.heartens += from.plus;
      if (gives.berries) gives.gentle = gentleOf(battle, caster, cast);
      if (gives.lets?.kind === 'save') gives.lets = { ...gives.lets, dc: cast.dc, fail: size.lets };
      const casting = {
        ...(use.action.kind === 'spells' ? { by: cast.known.by ?? use.action.ability } : {}),
        plus: cast.plus,
      };
      if (gives.unarmed?.casts) gives.unarmed = { ...gives.unarmed, ...casting };
      if (again && use.standing) use.standing.way = cast.way;
      if (gives.ethereal && isEthereal(caster)) break;
      const along = spell.along ? takenAlongBy(battle, caster, cast, aim.targets ?? []) : [];
      if (use.standing?.marks !== undefined && targets[0]) beats.push(...moveMark(battle, use.standing, targets[0]));
      for (const [nth, target] of (spell.on === 'self'
        ? [caster, ...along, ...(steed ? [steed] : [])]
        : targets
      ).entries()) {
        const own = spell.eachWay && nth > 0 ? wayForOne(battle, caster, cast, target).gives : gives;
        if (gives.bond !== undefined) beats.push(...partBonds(battle, target, spell.id));
        if (gives.dash && !again) target.spent.dashed += speedOf(battle, target);
        const arms = spell.imbues && armsGiven(battle, caster, target, spell, { ...casting, level: cast.level });
        beats.push(...grant(battle, target, arms ? { ...(own ?? gives), arms } : (own ?? gives), granted, draw));
      }
      if (spell.feasts) feast(battle, targets);
      break;
    }
    case 'step': {
      if (aim.at === undefined) break;
      const stood: Footing = { at: caster.at, span: caster.span };
      const along = (aim.targets ?? []).flatMap((id) => broughtAlong(battle, caster, spell, id)).slice(0, 1);
      if (spell.unsighted) beats.push(...stepBlindly(battle, caster, aim.at, spell, along, draw));
      else if (steed) beats.push(...stepTo(battle, steed, aim.at, draw, true));
      else beats.push(...stepTo(battle, caster, aim.at, draw));
      if (spell.smokes) leaveSmoke(battle, caster, cast, spell.smokes, [stood, ...(spell.smokes.both ? [caster] : [])]);
      break;
    }
    case 'raise':
      for (const target of moved) {
        if (raises(battle, spell, target)) beats.push(...raiseUp(battle, caster, spell, target, draw));
      }
      break;
    case 'steady':
      for (const target of moved) {
        if (!isDown(target) || isOutOfBreath(target)) continue;
        beats.push(...settleDying(target));
      }
      break;
    case 'sleep':
      if (area)
        beats.push(...lull(battle, caster, cast, caughtIn(battle, caster, area, at, {}, false).caught, from, draw));
      break;
    case 'word':
      for (const target of targets) {
        if (target.side !== caster.side && goesAtPhantasm(battle, caster, target, draw)) continue;
        const word = wordAt(spell, target);
        if (!word) continue;
        if (isUnmoved(battle, target, caster.id, harmBy)) beats.push({ is: 'unmoved', who: target.id, name: spell.id });
        else if (word === 'dies') beats.push(...die(battle, target, draw));
        else beats.push(...inflict(battle, caster, target, word, granted, { magical: true, rethrows }, draw));
      }
      break;
    case 'dispel': {
      const [id] = aim.targets ?? [];
      const by = { name: spell.id, level: cast.level, plus: cast.plus, dc: cast.dc, one: spell.dispelsOne };
      if (id) beats.push(...dispelAt(battle, caster, by, id, draw));
      break;
    }
    case 'summon':
      if (spell.summon?.renews) beats.push(...holdAgain(battle, caster, cast, targets));
      else beats.push(...callUp(battle, caster, cast, at, draw, targets[0], aim.points));
      break;
    case 'shape': {
      const bends = (one: Fighter): Beat[] => (isNew ? bendAgainst(battle, caster, cast, SHAPES, [one], draw) : []);
      if (again) beats.push(...reshape(battle, caster, cast, targets));
      else beats.push(...castShape(battle, caster, cast, targets, bends, draw));
      break;
    }
    case 'wall':
      beats.push(
        ...raiseWall(
          battle,
          caster,
          spell,
          shovedByThem(battle, caster, spell, aim.wall),
          { asked, from: asking, left: leftBy(caster, cast) },
          draw
        ),
        ...drawThrough(battle, caster, cast, draw)
      );
      break;
    case 'passage': {
      const aimed = aim.at === undefined ? undefined : passageAimedAt(battle, caster, spell, aim.at);
      if (aimed && 'peels' in aimed) beats.push(...peelLayer(battle, caster, spell.id, aimed.peels));
      else if (aimed?.passage.down) beats.push(...openDown(battle, { ...leftBy(caster, cast), ...aimed }, draw));
      else if (aimed) openPassage(battle, { ...leftBy(caster, cast), passage: aimed.passage });
      break;
    }
    case 'unmake':
      if (aim.at !== undefined) beats.push(...unmake(battle, caster, spell, leftBy(caster, cast), aim.at));
      break;
    case 'shell':
      if (spell.shell?.feet !== undefined) {
        if (aim.at === undefined) break;
        const met = spell.save ? shutInAt(battle, caster, spell, aim.at) : undefined;
        const saves = met
          ? askSaves(
              battle,
              caster,
              [...met.inside, ...met.across],
              asked,
              { ...asking, origin: { at: aim.at, span: 1 } },
              draw
            )
          : [];
        const isOut = (one: Fighter): boolean =>
          met !== undefined && !saves.some((beat) => beat.is === 'save' && beat.who === one.id && !beat.made);
        beats.push(...saves, ...shutIn(battle, caster, spell, leftBy(caster, cast), aim.at, isOut));
        break;
      }
      for (const target of targets) {
        if (isUnmoved(battle, target, caster.id, harmBy, true)) {
          beats.push({ is: 'unmoved', who: target.id, name: spell.id });
          continue;
        }
        if (target.side !== caster.side) {
          if (isNew) beats.push(...bendAgainst(battle, caster, cast, asked, [target], draw));
          const against = {
            name: spell.id,
            by: caster.id,
            spell: true,
            level: cast.level,
            alone: targets.length === 1,
          };
          const met = heldBySave(battle, caster, target, { save: spell.save ?? 'dex', dc: cast.dc }, against, draw);
          beats.push(...met.beats);
          if (met.one) beats.push(...shutAbout(battle, leftBy(caster, cast), met.one));
          continue;
        }
        beats.push(...shutAbout(battle, leftBy(caster, cast), target));
      }
      break;
    case 'guard':
      if (made) beats.push(...goBetween(battle, made.hand, spell, targets[0]));
      break;
    case 'crush':
      for (const one of targets)
        beats.push(...inflict(battle, caster, one, size.fail, harmBy, { ...harmWhen, magical: true }, draw));
      break;
    case 'haul':
      if (made && aim.at !== undefined) beats.push(...haul(battle, made.hand, spell, aim.at));
      break;
    case 'light':
      beats.push(
        ...kindle(
          battle,
          caster,
          spell,
          { left: leftBy(caster, cast), at, target: targets[0], points: aim.points },
          draw
        )
      );
      break;
    case 'zone':
      if (spell.on === 'self' && spell.gives) beats.push(...grant(battle, caster, spell.gives, granted, draw));
      break;
    case 'text':
    case 'works': {
      const castIt = (next: Use, to: Aim): Beat[] => castHere(battle, caster, next, to, draw);
      if (spell.works?.does === 'draws') {
        beats.push(...drawFate(battle, caster, { ...use, cast }, draw, castIt));
        break;
      }
      if (spell.works?.does === 'uncorks') {
        beats.push(...uncork(battle, caster, { ...use, cast }, castIt));
        break;
      }
      if (spell.works?.does === 'wonders') {
        const table = wondersOf(spell.works.by, battle.edition);
        beats.push(...castWonder(battle, caster, { ...use, cast }, table, aim, draw, castIt));
        break;
      }
      beats.push(
        ...castOutside(
          battle,
          caster,
          cast,
          { from: granted, left: leftBy(caster, cast), area, standing: use.standing },
          { at: aim.at, target: targets[0]?.id, asked: aim.asked },
          draw
        )
      );
      break;
    }
    case 'cure':
    case 'counter':
      break;
  }
  beats.push(...tellOfEnding(battle, caster, bound));
  if (spell.fail?.drives) beats.push(...boltOff(battle, draw));
  if (spell.kind !== 'heal')
    for (const one of moved) beats.push(...cure(battle, curingOf(spell, cast.level), one, draw, caster));
  for (const target of spell.burns ? moved : []) layBurns(battle, caster, cast, target, granted, later(size.burns));
  const ofIt = (one: EffectOn): boolean => one.name === spell.id && one.from === caster.id;
  if (spell.madeEnds && !targets.some((one) => one.effects.some(ofIt)))
    beats.push(...endSpell(battle, caster.id, spell.id));
  const over = area
    ? cellsOfArea(battle.ground, area, caster, at)
    : [
        ...(battle.standing.at(-1)?.from === caster.id ? (battle.standing.at(-1)?.wall?.cells ?? []) : []),
        ...targets.flatMap((one) => (isStruckThing(one) ? [] : footprintOf(battle.ground.grid, one))),
      ];
  beats.push(...wearBarriers(battle, spell.id, caster, over, draw));
  if (spell.quenches && spell.kind !== 'light' && area) {
    const cover = new Set(cellsOfArea(battle.ground, area, caster, at));
    beats.push(...quenchIn(battle, cover, spell.quenches, spell.id));
    beats.push(...flashOnLayers(battle, caster, spell.id, cover));
  }
  if (spell.tide && use.standing && area) beats.push(...ruleWater(battle, caster, cast, use.standing, area, draw));
  if (spell.freezes) beats.push(...freezeWater(battle, caster, spell, leftBy(caster, cast), at, draw));
  if (spell.quakes && !spell.stays && area) {
    const cells = cellsOfArea(battle.ground, area, caster, at);
    beats.push(...quakeOnce(battle, { ...leftBy(caster, cast), cells, centre: at }, draw));
  }
  if (spell.stays?.spends && use.standing) beats.push(...endSpell(battle, caster.id, spell.id, use.standing));
  if (spell.stays && !again && !spell.hand && !['wall', 'light', 'shell', 'works'].includes(spell.kind)) {
    const spares = designatedBy(battle, caster, spell, aim.spared);
    const left: StandingSpell = {
      ...leftBy(caster, cast),
      ...(spares ? { spares } : {}),
      ...(spell.stays.as === 'bonus'
        ? { at: spell.releases && !goesOut ? (hoverBeside(battle, caster) ?? at) : at }
        : {}),
      ...(goesOut && hand?.up ? { up: hand.up } : {}),
      ...(spell.stays.strikes && struckThere ? { struck: 1 } : {}),
      ...(spell.stays.as === 'again' && !spell.tide && !spell.stays.fallen ? { centre: caster.at } : {}),
      ...(spell.stays.fallen && targets[0] ? { marks: targets[0].id } : {}),
      ...(spell.sheds && 'from' in spell.sheds && spell.sheds.from === 'caster' ? { carried: caster.id } : {}),
      ...(spell.stays.moves?.later || spell.stays.later ? { round: battle.round } : {}),
      ...((spell.stays.as === 'zone' || spell.tide) && area && (area.range || spell.eye)
        ? { cells: cellsOver(battle.ground, area, caster, spots), centre: at }
        : {}),
      ...(spell.stays.put && area
        ? {
            cells: [
              ...new Set([
                ...footprintOf(battle.ground.grid, caster),
                ...cellsOfArea(battle.ground, area, caster, caster.at),
              ]),
            ],
          }
        : {}),
      ...(spell.stays.as === 'zone' && along ? { toward: along } : {}),
      ...(spell.wave && at !== undefined ? waveFrom(battle, caster, at) : {}),
      ...(appeared.length > 0 ? { caught: appeared } : {}),
      ...(spell.orHeals ? { gentle: gentleOf(battle, caster, cast) } : {}),
      ...(spell.stays.fills && area && at !== undefined ? { fills: { at, span: area.span ?? 1 } } : {}),
      ...(isMost && battle.edition === '5.1' ? { most: true as const } : {}),
    };
    if (spell.eye) left.eye = spell.eye.dark ? { dark: spell.eye.dark } : {};
    if (spell.double) raiseDouble(battle, caster, spell, left);
    if (spell.dome) {
      beats.push(...endSpell(battle, caster.id, spell.id));
      left.admits = admittedInto(battle, left.cells ?? []);
    }
    if (spell.camouflaged) left.knownTo = witnessesOf(battle, caster, left.cells ?? []);
    battle.standing.push(left);
    battle.ground = groundFilledBy(battle.ground, [left], battle.spellOf);
    if (spell.quakes) beats.push(...beginQuake(battle, left, draw));
    if (spell.planted) caster.grip = gripOf(battle, caster);
    if (spell.circle || spell.forbids || spell.namesKinds) beats.push(...drawCircle(battle, caster, spell, left));
    if (spell.namesHarm) nameHarm(battle, caster, spell, left);
    if (spell.tide && area) beats.push(...ruleWater(battle, caster, cast, left, area, draw));
  }
  for (const beat of beats) {
    const isMade = beat.is === 'saveSure' || (beat.is === 'save' && beat.made);
    if (isMade && beat.name === spell.id) noteSaved(battle, caster.id, spell.id, beat.who);
  }
  noteAdded(toAll, spell.id, beats);
  if (!again && adds.some(isToAdd)) keepAdds(battle, caster, spell, adds);
  if (isMost && !use.most) beats.push(...wearOut(battle, caster, cast, draw));
  if (!again) letMarksGo(battle, caster, spell.id);
  return again ? beats : [...beats, ...afterCast(battle, caster, cast, beats, draw)];
}

/** Has what a spell of somebody's just left, if anything, keep what is still to be added to one of its damage rolls. */
function keepAdds({ standing }: Battle, caster: Fighter, { id }: Spell, adds: AddedOnce[]): void {
  const left = standing.filter((one) => one.spell === id && one.from === caster.id).at(-1);
  if (left) left.adds = adds;
}

/** What stands and lies loose in the cells a spell of somebody's goes over, pushed away from that one by it. */
function shoveAbout(battle: Battle, caster: Fighter, { id, shoves = 0 }: Spell, cells: readonly number[]): Beat[] {
  const things = shoveLoose(battle, caster, new Set(cells), shoves);
  return things.length > 0 ? [{ is: 'shoves', who: caster.id, name: id, things }] : [];
}

/**
 * What becomes of a spell at one whose hide turns it aside (see `CreatureTrait.reflects`): nothing of it is done to
 * that one, and on a 6 of a d6, thrown once however much of it goes at that one, it goes back at its caster. Nothing is
 * told of whether it is sent back for one with no such hide.
 */
function turnedAside(
  target: Fighter,
  caster: Fighter,
  spell: Spell,
  sent: Map<string, boolean>,
  draw: Draw
): { beats: Beat[]; isSent?: boolean } {
  if (!reflects(target, spell)) return { beats: [] };
  const had = sent.get(target.id);
  if (had !== undefined) return { beats: [], isSent: had };
  const face = rollDie(6, draw);
  const isSent = face === 6;
  sent.set(target.id, isSent);
  const hide = { face, ...(isSent ? { to: caster.id } : {}) };
  return { beats: [{ is: 'unmoved', who: target.id, name: spell.id, hide }], isSent };
}

/**
 * Whether somebody is past the reach of what a caster left to come again, having saved against it once, or being the one
 * a mark goes on from (see `StandingSpell.marks`).
 */
export function isPast(standing: StandingSpell | undefined, one: Fighter): boolean {
  return standing?.saved?.includes(one.id) === true || standing?.marks === one.id;
}

/**
 * How what slows a caster slows a spell it casts (see `SlowCasting`), where it does: not what a spell already cast does
 * again, nor the finishing of one begun before, nor what is no spell; a delay alone a spell of one action, and failing
 * alone one its caster makes gestures for.
 */
export function slowingOf(caster: Fighter, spell: Spell, use?: Use): SlowCasting | undefined {
  if (use?.standing || use?.begun || spell.notSpell) return undefined;
  const how = boonsOf(caster).find((boon) => boon.castsSlowly)?.castsSlowly;
  if (how === 'delayed') return spell.cast === 'action' ? how : undefined;
  return spell.somatic && !(use && goesWithout(use, 'somatic')) ? how : undefined;
}

/**
 * What slowing its caster does to a spell as it is cast: the die rolled for it, and whether the spell stops there, put
 * off to the caster's next turn on a d20 of 11 or more (see `Fighter.begun`), or failed on a d100 of 25 or less.
 */
function slowedCasting(
  battle: Battle,
  caster: Fighter,
  use: Use,
  cast: SpellCast,
  aim: Aim,
  draw: Draw
): { beats: Beat[]; stops: boolean } {
  const { spell } = cast;
  const how = slowingOf(caster, spell, use);
  if (!how) return { beats: [], stops: false };
  const sides = how === 'delayed' ? 20 : 100;
  const beats: Beat[] = [];
  const isLow = how === 'delayed';
  const face = throwFor(battle, caster, `1d${sides}`, spell.id, draw, tellOf(beats), isLow).total;
  const stops = how === 'delayed' ? face >= 11 : face <= 25;
  if (stops && how === 'delayed') caster.begun = { use: { ...use, cast, begun: true }, aim };
  const comes = !stops ? 'now' : how === 'delayed' ? 'later' : 'never';
  return { beats: [...beats, { is: 'slowCast', who: caster.id, spell: spell.id, face, sides, comes }], stops };
}

/** What a hit a spell is cast immediately after struck: the creature, or the section of a wall (see `hitFor`). */
function struckBy(battle: Battle, hit: StruckHit): (Fighter | StruckThing)[] {
  const one = hit.thing ? thingIn(battle, hit.target) : fighterOf(battle, hit.target);
  return one ? [one] : [];
}

/**
 * What a spell cast immediately after a hit adds to it (see `Spell.afterHit`): its damage, all the dice of it doubled
 * where the hit was a critical one, held against with the damage of the hit as one (see `HarmFrom.joins`); and, to a
 * creature it hit that is still up, what else it does to one and what it lays on whom it hits, for as long as the spell
 * lasts.
 */
function addToHit(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  hit: StruckHit,
  struck: Fighter | StruckThing | undefined,
  from: EffectFrom,
  draw: Draw
): Beat[] {
  const damage = scaled(caster, cast).hits ?? [];
  const when = { magical: true, crit: hit.crit, curses: false, ...(hit.held ? { joins: hit.held } : {}) };
  if (!struck) return [];
  if (isStruckThing(struck)) return harmThings(battle, caster, [struck], { damage }, from, when, draw);
  const beats = withBlowFromNear(battle, caster, struck, hit.melee, () =>
    inflict(battle, caster, struck, { ...cast.spell.hit, damage }, from, when, draw)
  );
  const laid = cast.spell.gives?.onHit;
  return laid && isUp(struck) ? [...beats, ...grant(battle, struck, laid, from, draw)] : beats;
}

/**
 * Lays on one a spell took hold of what it deals as each turn of that one begins (see `Burning`), for as long as the
 * spell lasts: on any it was cast on, or, where it is dealt only under a condition, on one the spell brought under it.
 */
function layBurns(
  battle: Battle,
  caster: Fighter,
  { spell, dc }: SpellCast,
  target: Fighter,
  from: EffectFrom,
  damage: DamageRoll[] = []
): void {
  const { save, while: under } = spell.burns ?? {};
  const ofIt = (one: EffectOn): boolean => one.name === spell.id && one.from === caster.id;
  if (!isUp(target) || (under && !target.effects.some((one) => ofIt(one) && one.condition === under))) return;
  const burns = {
    damage,
    ...(save ? { save: { ability: save, dc } } : {}),
    ...(under ? { while: under } : {}),
  };
  target.effects = target.effects.filter((one) => !(ofIt(one) && one.burns));
  target.effects.push({ name: spell.id, from: caster.id, ...lastingOf(battle, 'spell', from, target), burns });
}

/**
 * Ends what a spell its caster casts anew left as it was cast before, and what it laid on anybody then, for one that
 * ends where it is cast again.
 */
function endEarlier(battle: Battle, caster: Fighter, spell: Spell): Beat[] {
  const left = battle.standing
    .filter((was) => was.from === caster.id && was.spell === spell.id)
    .flatMap((one) => [
      ...endSpell(battle, caster.id, spell.id, one),
      { is: 'fade' as const, who: caster.id, spell: spell.id },
    ]);
  const isOfIt = (one: EffectOn): boolean => one.name === spell.id && one.from === caster.id;
  return [...left, ...battle.fighters.flatMap((one) => dropEffects(one, isOfIt))];
}

/** Has a cloud of smoke lie in some spaces for a while, that a caster went out of, or came into. */
function leaveSmoke(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  { of }: NonNullable<Spell['smokes']>,
  spaces: readonly Footing[]
): void {
  const spell = battle.spellOf(of);
  if (!spell) return;
  for (const space of spaces) {
    const cells = footprintOf(battle.ground.grid, space);
    battle.standing.push({ ...leftBy(caster, { ...cast, spell }), cells, centre: space.at });
  }
}

/**
 * What a spell cast leaves behind it, before what it leaves of its own: who cast it, the way of it, how, and how
 * long it is for.
 */
function leftBy(caster: Fighter, { spell, level, dc, bonus, plus, way, bends, water }: SpellCast): StandingSpell {
  const turned = bends?.find((one) => one.turned)?.turned ?? turnedByCaster(caster, spell);
  return {
    spell: spell.id,
    from: caster.id,
    level,
    dc,
    bonus,
    plus,
    turns: spell.stays?.turns ?? roundsOf(spell),
    castAt: caster.at,
    ...(caster.within === undefined ? {} : { within: caster.within }),
    ...(way ? { way } : {}),
    ...(turned ? { turned: { ...turned } } : {}),
    ...(spell.stormed ? { stormy: true } : {}),
    ...(water ? { water } : {}),
    ...(spell.concentration ? { held: true } : {}),
  };
}

/**
 * Those a spell is aimed at, in the order they are named: the creatures, and the sections of walls of those a spell
 * that strikes things as well may be aimed at.
 */
function aimedBy(battle: Battle, spell: Spell, aim: Aim): (Fighter | StruckThing)[] {
  return (aim.targets ?? []).flatMap((id) => {
    const thing = thingIn(battle, id);
    const one = fighterOf(battle, id) ?? (thing && castsAt(spell, thing) ? thing : undefined);
    return one ? [one] : [];
  });
}

/** Those a spell is aimed at that it gets to: all of them, but for those too far from the first of one that branches. */
function goingOn(battle: Battle, spell: Spell, aimed: (Fighter | StruckThing)[]): (Fighter | StruckThing)[] {
  const [first, ...rest] = aimed;
  if (spell.branches === undefined || !first) return aimed;
  return [first, ...rest.filter((one) => mayBranch(battle, spell, first, one))];
}

/** How far somebody is from the nearest of a thing. */
export function feetToThing(battle: Battle, from: Footing, struck: StruckThing): number {
  return spotOf(battle, from, struck).feet;
}

/**
 * Whom an orb that leaps leaps on from first, those its caster would have it leap on to by itself, the best first, and
 * what striking the first came to.
 */
interface LeapsFrom {
  first: Fighter;
  after: readonly Fighter[];
  struck: readonly Beat[];
  /** Those whose hide turned the spell aside, and whether it was sent back at its caster (see `turnedAside`). */
  sent: Map<string, boolean>;
}

/**
 * The orb of a spell that leaps (see `Spell.leaps`) going on from the one it struck, where two or more of the dice of
 * its damage came up alike: to whomever its caster picks within so many feet of that one, in its line, and not struck
 * at yet, with an attack from there and a roll of its damage anew, of the kind it was; and on from there the same way,
 * as many times in all as the level it is cast at. By itself its caster picks the first there may be of those chosen
 * for it.
 */
function leapOn(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  { first, after, struck, sent }: LeapsFrom,
  draw: Draw,
  blow: NonNullable<Parameters<typeof strike>[5]>
): Beat[] {
  const { spell } = cast;
  const { grid } = battle.ground;
  const sides = diceOf(spell.hit?.damage?.[0]?.dice ?? '')?.sides ?? 0;
  const been = new Set([first.id]);
  const beats: Beat[] = [];
  let from = first;
  let last = struck;
  for (let leap = 0; leap < cast.level; leap++) {
    const hurt = last.find((beat): beat is Extract<Beat, { is: 'hurt' }> => beat.is === 'hurt');
    if (!hurt || !twoAlike(hurt.thrown ?? [], sides)) break;
    const at = from;
    const mayLeapTo = (one: Fighter): boolean =>
      !been.has(one.id) &&
      !one.dead &&
      !one.gone &&
      feetBetween(grid, at, one) <= (spell.leaps ?? 0) &&
      hasLine(battle.ground, at, one, goingOfSpell(caster, cast, feetBetween(grid, at, one)));
    const next = leapPicked(battle, caster, spell, at, { near: battle.fighters.filter(mayLeapTo), after });
    if (!next) break;
    been.add(next.id);
    const action = attackOfSpell(caster, cast, feetBetween(grid, caster, next));
    const damage = action.hit?.damage?.map((roll, index) => ({ ...roll, type: hurt.parts[index]?.type ?? roll.type }));
    const hit = { ...action.hit, ...(damage ? { damage } : {}) };
    const turned = turnedAside(next, caster, spell, sent, draw);
    beats.push({ is: 'leap', who: next.id, from: at.id, name: spell.id }, ...turned.beats);
    if (turned.isSent === false) break;
    from = turned.isSent ? caster : next;
    const origin = turned.isSent ? next : at;
    last = strike(battle, caster, { ...action, name: spell.id, hit }, from, draw, { ...blow, origin });
    beats.push(...last);
  }
  return beats;
}

/**
 * Whom the caster of an orb that leaps has it leap on to next, of those near enough: its foes first among them, and by
 * itself the first of those chosen for it.
 */
function leapPicked(
  battle: Battle,
  caster: Fighter,
  { id }: Spell,
  { id: at }: Fighter,
  { near, after }: { near: readonly Fighter[]; after: readonly Fighter[] }
): Fighter | undefined {
  const own = after.find((one) => near.includes(one));
  const others = near.filter((one) => one !== caster && !after.includes(one));
  const rank = (one: Fighter): number => (one.side === caster.side ? 1 : 0);
  const all = [...after.filter((one) => near.includes(one)), ...others.sort((a, b) => rank(a) - rank(b))];
  if (all.length < 1) return undefined;
  const options = all.map((one) => ({ id: one.id, name: id, who: one.id }));
  const about = { is: 'leaps', who: caster.id, at, name: id } as const;
  const pick = decide(battle, caster, about, options, () => own?.id ?? PASS);
  return all.find((one) => one.id === pick);
}

/** Whether two or more dice of so many sides thrown came up alike. */
function twoAlike(thrown: readonly DiceThrown[], sides: number): boolean {
  const faces = thrown.filter((one) => one.sides === sides).flatMap((one) => one.faces);
  return new Set(faces).size < faces.length;
}

/** Whether one a spell is aimed at is past being struck: a creature dead, or a thing broken. */
function isDone(battle: Battle, one: Fighter | StruckThing): boolean {
  return isStruckThing(one) ? thingIn(battle, one.id) === undefined : one.dead === true;
}

/** What the older sleep and its like do: take so many hit points of creatures, the weakest first (see `takenByPool`). */
function lull(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  caught: readonly Fighter[],
  from: { name: string; by: string; turns: number; level: number },
  draw: Draw
): Beat[] {
  const { spell, level } = cast;
  const beats: Beat[] = [];
  const hp = throwFor(battle, caster, scaled(caster, cast).dice ?? '5d8', spell.id, draw, tellOf(beats)).total;
  const taken = takenByPool(battle, caster, spell, level, caught, hp);
  return [
    ...beats,
    ...taken.flatMap((one) => inflict(battle, caster, one, { conditions: [laidByPool(spell)] }, from, {}, draw)),
  ];
}

/**
 * The attacks something somebody does may have it make at each it takes in, in place of asking them a save (see
 * `SaveAsked.strikesWith`): with each weapon it has the hands for as it is or may take in hand, and ammunition for where
 * it shoots that, but for one that shoots once and is to be loaded; from near with no weapon where it has none. The one
 * that harms the most comes first.
 */
export function blowsOfDeed(
  battle: Battle,
  fighter: Fighter,
  { strikesWith }: Pick<SaveAsked, 'strikesWith'>
): AttackAction[] {
  if (!strikesWith) return [];
  const isFar = strikesWith === 'shot';
  const isSuch = (one: AttackAction): boolean => {
    const sheet = sheetIn(battle, one);
    return isFar ? sheet?.shoots !== undefined && !sheet.loading : one.to !== 'ranged';
  };
  const able = weaponsOf(fighter).filter(
    (one) => isSuch(one) && hasHandsFor(battle, fighter, one, isFar) && (!isFar || !isOutOfShot(battle, fighter, one))
  );
  const harmOf = ({ hit }: AttackAction): number =>
    (hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  if (able.length > 0 || isFar) return able.sort((a, b) => harmOf(b) - harmOf(a) || b.bonus - a.bonus);
  return bareHanded(battle, fighter).filter((one): one is AttackAction => one.kind === 'attack');
}

/** The one of the attacks something somebody does may be made with that it picks (see `blowsOfDeed`): by itself the first. */
function pickedForDeed(battle: Battle, fighter: Fighter, action: CreatureAction & SaveAsked): AttackAction | undefined {
  const blows = blowsOfDeed(battle, fighter, action);
  if (blows.length < 2) return blows[0];
  const options = blows.map(({ name }) => ({ id: name, name, thing: 'weapon' as const }));
  const about = { is: 'wields' as const, who: fighter.id, name: action.name };
  const pick = decide(battle, fighter, about, options, () => blows[0].name);
  return blows.find(({ name }) => name === pick) ?? blows[0];
}

/** How many a fighter may strike at with one blow each before it is out of ammunition for it. */
function shotsFor(battle: Battle, fighter: Fighter, blow: AttackAction): number {
  const kind = ammoFor(battle, blow);
  return kind ? shotsOf(battle, fighter, kind).reduce((sum, { count }) => sum + count, 0) : Infinity;
}

/**
 * Makes a creature's action other than an attack, a spell, or one of several blows. Any keg of powder its fire
 * comes over goes up.
 */
export function doSave(
  battle: Battle,
  fighter: Fighter,
  action: CreatureAction & { kind: 'save' },
  aim: Aim,
  as: Use['as'],
  draw: Draw
): Beat[] {
  const blow = pickedForDeed(battle, fighter, action);
  const at = aim.at ?? fighterOf(battle, aim.targets?.[0] ?? '')?.at ?? fighter.at;
  const area = action.area ? { ...action.area, range: action.area.range ?? 0 } : undefined;
  const found = area ? caughtIn(battle, fighter, area, at, action, action.choosy === true) : null;
  const aimed = (): (Fighter | undefined)[] =>
    action.sharing ? sharingWith(battle, fighter) : (aim.targets ?? []).map((id) => fighterOf(battle, id));
  const targets = (found ? found.caught : aimed()).filter(
    (one): one is Fighter => one !== undefined && takesHoldOf(battle, fighter, one, action)
  );
  const struck = (by: AttackAction): Fighter[] =>
    targets.filter((one) => blowRangeTo(battle, fighter, by, one)).slice(0, shotsFor(battle, fighter, by));
  const { throws, holds } = action;
  const [held] = targets;
  const thrown = throws && held ? throwOf(battle, fighter, held, throws.feet, aim.at) : undefined;
  const taking = found && action.targets ? targets.slice(0, action.targets) : targets;
  const others = blow ? struck(blow) : thrown ? [held, ...thrown.under] : taking;
  const isCaught = action.mirrored === true && found !== null && seesItself(battle, fighter, new Set(found.cells));
  const chosen = isCaught ? [...others, fighter] : others;
  const origin = area ? originOf(area, fighter, at) : fighter;
  const letGo = [
    ...(holds ? stopHolding(battle, fighter) : []),
    ...(action.anew ? letGoOf(battle, fighter, action.name) : []),
  ];
  if (holds) fighter.holding = action.name;
  const { goesOn } = action;
  const turns = goesOn && goesOn.rounds * (goesOn.times ? rollDice(goesOn.times, draw).total : 1);
  const lasting = { ...(holds ? { held: true } : {}), ...(turns ? { turns } : {}) };
  const asks = (): Beat[] => askSaves(battle, fighter, chosen, action, { name: action.name, ...lasting, origin }, draw);
  const strikes = (by: AttackAction): Beat[] => chosen.flatMap((one) => strike(battle, fighter, by, one, draw));
  const taken = blow ? planToStrike(battle, fighter, blow, undefined, false) : null;
  return [
    ...handleWeapons(battle, fighter, taken ?? AS_IT_IS),
    {
      is: 'use',
      who: fighter.id,
      name: action.name,
      as,
      targets: chosen.map((one) => one.id),
      ...(area && found ? { area, aim: at, cells: found.cells } : {}),
      types: kindsOf(blow ? blow.hit : action.fail),
    },
    ...soundOf(battle, fighter, { id: action.name, heard: action.heard }, at),
    ...letGo,
    ...(thrown ? throwInto(battle, fighter, held, thrown) : []),
    ...(found && isFiery(action.fail) ? exposeToFire(battle, found.cells) : []),
    ...(blow ? strikes(blow) : asks()),
    ...(area && action.objects
      ? harmThings(
          battle,
          fighter,
          thingsIn(battle, cellsOver(battle.ground, area, fighter, [at], { walls: true }), false),
          action.fail,
          { name: action.name, by: fighter.id },
          {},
          draw
        )
      : []),
    ...(action.endsLaid === undefined ? [] : letGoOf(battle, fighter, action.endsLaid)),
    ...(found && isFiery(action.fail) ? burn(battle, found.cells, fighter, draw) : []),
    ...(found && action.ignites ? igniteTies(battle, found.cells) : []),
    ...(found && action.mends ? mendOne(battle, fighter, action.name, action.mends, found.cells, draw) : []),
  ];
}

/**
 * Has one creature on some cells regain hit points by what a fighter does there, one that it chooses: by itself the one
 * of its side that has lost the most.
 */
function mendOne(
  battle: Battle,
  fighter: Fighter,
  name: string,
  dice: string,
  cells: readonly number[],
  draw: Draw
): Beat[] {
  const there = battle.fighters.filter(
    (one) =>
      one.side === fighter.side &&
      !one.dead &&
      !one.gone &&
      footprintOf(battle.ground.grid, one).some((at) => cells.includes(at))
  );
  const lost = ({ hp, maxHp }: Fighter): number => maxHp - hp;
  const worst = [...there].sort((a, b) => lost(b) - lost(a))[0];
  const options = there.map(({ id, creature }) => ({ id, name: creature.name, who: id }));
  if (options.length < 1) return [];
  const itself = (): string => (lost(worst) > 0 ? worst.id : PASS);
  const chosen = decide(battle, fighter, { is: 'gives', who: fighter.id, name }, options, itself);
  const whom = there.find(({ id }) => id === chosen);
  if (!whom) return [];
  const beats: Beat[] = [];
  const thrown = throwFor(battle, fighter, dice, name, draw, tellOf(beats));
  return [...beats, ...heal(battle, whom, thrown.total, name, fighter.id, thrown)];
}

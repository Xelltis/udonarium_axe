import { atOnce, type Slow } from '@axe/core/util/slices';
import { diceOfFall } from '@axe/domain/rules5e/aloft';
import { animatedAt, animates, bestThings } from '@axe/domain/rules5e/animating';
import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import { worthOfLiving } from '@axe/domain/rules5e/aura-worth';
import { asIfOutside, castsNow, isBarred, isShutAt, makesAttack } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  canReact,
  fighterOf,
  flies,
  foesOf,
  friendsOf,
  hasBoon,
  homeOf,
  isBloodied,
  isDown,
  isIndifferentTo,
  isTalkedOut,
  isUnbeaten,
  isUndying,
  isUp,
  laysCondition,
  othersAbout,
} from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  Footing,
  footprintOf,
  gaitOn,
  GROUND,
  groundIs,
  hasLine,
  hasRoom,
  hasSight,
  isEthereal,
  isInside,
  isShutIn,
  isThrownArea,
  isUnderground,
  originOf,
  Reach,
  spaceAt,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import {
  againstWhatLies,
  chanceToHit,
  chanceToSave,
  critsSurely,
  missesSurely,
  modeOfBlow,
  openingAt,
  rangeOfBlow,
  type SaveAgainst,
  surerAt,
} from '@axe/domain/rules5e/battle-rolls';
import { kindsDealtBy } from '@axe/domain/rules5e/bending';
import { asItIsBid, bid, biddingsOf, blowOfBidding } from '@axe/domain/rules5e/bidding';
import { ridersOf, withRiders } from '@axe/domain/rules5e/blow-riders';
import {
  Aim,
  allAbout,
  areaOfSpell,
  type AreaPick,
  areaPickOf,
  areaReachOf,
  armsOnly,
  attackOfSpell,
  blowRangeTo,
  blowsOfDeed,
  castsMagic,
  caughtIn,
  contestOf,
  giftAt,
  goesByFoes,
  goingOfSpell,
  halvesOnMiss,
  hitFor,
  isAskedOf,
  isMagical,
  isOfKind as isOneOfKind,
  isPast,
  isPotent,
  mayBeGiven,
  mayBranch,
  mayPutAreaAt,
  mayShare,
  onward,
  pickedIn,
  rangeOfSpell,
  scaled,
  slowingOf,
  sparesFriends,
  SpellCast,
  strikesWith,
  takesHoldOf,
  throwsTwice,
  Use,
} from '@axe/domain/rules5e/blows';
import { boundsOf } from '@axe/domain/rules5e/bounding';
import { goesUnder, mayBurrowTo } from '@axe/domain/rules5e/burrowing';
import { risingFrom } from '@axe/domain/rules5e/called-out-of';
import { isPlaced } from '@axe/domain/rules5e/calling-ground';
import { callingPlaces } from '@axe/domain/rules5e/calling-places';
import { CALMED } from '@axe/domain/rules5e/calming';
import { headroomOf, highestUnder } from '@axe/domain/rules5e/ceilings';
import { bestWithCharge } from '@axe/domain/rules5e/charge-worth';
import { bentTheBetter, dearnessOfBends, quickenedFirst, withThoseItBends } from '@axe/domain/rules5e/choose-bends';
import { placesChosen } from '@axe/domain/rules5e/choose-places';
import { mayPutLadderAt, mayRope, shutInFriends } from '@axe/domain/rules5e/climbing';
import { hostOf, isClung } from '@axe/domain/rules5e/clinging';
import { turnsForm } from '@axe/domain/rules5e/cloud-forms';
import { commandOn, commandToFight, goesAtOnCommand, unbiddenOf } from '@axe/domain/rules5e/commanding';
import { COMPASS, compelledWay, headingTo, moveCompelled, whereCompelled } from '@axe/domain/rules5e/compelled';
import {
  armourOf,
  attacksLeftOf,
  canAct,
  canSee,
  countsMoving,
  feetLeft,
  hasCondition,
  isProofAgainst,
  oneOfOn,
  scoreOf,
  speedOf,
  strikeShiftOf,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { mostCorroded, ruinablesOf } from '@axe/domain/rules5e/corroding';
import { coverAgainst, coverAt, coverFrom } from '@axe/domain/rules5e/cover';
import { gainOfLitThing } from '@axe/domain/rules5e/covering-lights';
import {
  type Curing,
  curingBy,
  curingOf,
  cursedBy,
  givenBackBy,
  givesBackTo,
  isCuredBy,
} from '@axe/domain/rules5e/curing';
import { brinksOver, goDownAfter } from '@axe/domain/rules5e/descending';
import { spellsOn, sphereDispelled, UNDONE } from '@axe/domain/rules5e/dispel';
import { healingShared, missingOf } from '@axe/domain/rules5e/divided-healing';
import { dominatedOn, isGripped, orderOn, quarryOf, tellAtOnce, wayToCell } from '@axe/domain/rules5e/dominating';
import { doublesBelieved, isTakenIn } from '@axe/domain/rules5e/doubles';
import {
  farthestDrop,
  harmOfBlow,
  mostMissedOf,
  pickUp,
  pickUpsOf,
  shareLostWithout,
  weaponsHeldBy,
  worthFetching,
} from '@axe/domain/rules5e/dropped-weapons';
import { edgesToEat } from '@axe/domain/rules5e/dug-ways';
import { worthOfDulling } from '@axe/domain/rules5e/dulled-checks';
import { sharingWith } from '@axe/domain/rules5e/entering';
import { helpAFriend, staysToAttack } from '@axe/domain/rules5e/familiar-turns';
import { isHaunted, tendingOf } from '@axe/domain/rules5e/festering';
import { aidOddsOf, isDying, mayAid } from '@axe/domain/rules5e/first-aid';
import {
  gripOf,
  isHeldBy,
  isInured,
  isLoathTo,
  isNoLarger,
  isPrey,
  isUpFor,
  landsSurely,
  mayHold,
} from '@axe/domain/rules5e/fit-for';
import { bestThrow } from '@axe/domain/rules5e/flinging';
import { isOnWing } from '@axe/domain/rules5e/flying';
import { isSqueezed, moverOf } from '@axe/domain/rules5e/gait';
import { gearDeeds } from '@axe/domain/rules5e/gear-deeds';
import { isCaster } from '@axe/domain/rules5e/gear-kit';
import { worthOfBond, worthOfEyes, worthOfFilling, worthOfLent, worthOfWits } from '@axe/domain/rules5e/gift-worth';
import { feetToGo, goOff, maySend, maySendTo, thoseAround, waysOff } from '@axe/domain/rules5e/going';
import { releasable, SHOVE, TOPPLE } from '@axe/domain/rules5e/grappling';
import { broughtOn, conditionsBrought } from '@axe/domain/rules5e/grave-saves';
import { armsOfOwn } from '@axe/domain/rules5e/grips';
import { isSizedBlow } from '@axe/domain/rules5e/growing';
import { asOrdered } from '@axe/domain/rules5e/guardian-bond';
import { handlesLeft, planToStrike } from '@axe/domain/rules5e/hands';
import {
  againstDeed,
  againstOf,
  averageHarm,
  effectFor,
  highestFlungTo,
  isKilledOutright,
  isPastHealing,
  isProofAgainstDisease,
  kindsOf,
  ownContestOf,
  type PutAt,
  rayOdds,
  takesAs,
  unrolledOf,
  wayShoved,
} from '@axe/domain/rules5e/harm';
import { isHastened } from '@axe/domain/rules5e/hastened';
import { shareOfHeat, touchingHeat } from '@axe/domain/rules5e/heated';
import { isOutOfSight } from '@axe/domain/rules5e/hiding';
import { laidByPool, takenByPool } from '@axe/domain/rules5e/hp-pools';
import { asImbued } from '@axe/domain/rules5e/imbued';
import { chanceToSway, mayUrge, urgingsOf } from '@axe/domain/rules5e/influencing';
import { thinksOfAsking, worthOfCalling } from '@axe/domain/rules5e/interventions';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { legendaryUsesOf } from '@axe/domain/rules5e/lairs';
import { blowOfLash, isLasher, lash, lashesLeft } from '@axe/domain/rules5e/lashing';
import { holdsForNothing } from '@axe/domain/rules5e/lasting-areas';
import { boltTo } from '@axe/domain/rules5e/lightning-bolts';
import { isMidway } from '@axe/domain/rules5e/long-casting';
import { handFor } from '@axe/domain/rules5e/made-hand-uses';
import { handIdOf, heldByHandOf } from '@axe/domain/rules5e/made-hands';
import { bestOfHand } from '@axe/domain/rules5e/made-hands-worth';
import { isInJar, leftBodyOf, mayEnter } from '@axe/domain/rules5e/magic-jar';
import { asStep, likelyTimes } from '@axe/domain/rules5e/many-blows';
import { inEachMastery } from '@axe/domain/rules5e/masteries';
import { toStudy } from '@axe/domain/rules5e/mere-images';
import { chancePastImages, imagesOf, isMirroredTo } from '@axe/domain/rules5e/mirror-images';
import { liesAtRest } from '@axe/domain/rules5e/misty-escape';
import { asTurnOf } from '@axe/domain/rules5e/mounted';
import { timesLoaded } from '@axe/domain/rules5e/noting-blows';
import { worthOfOwnGift } from '@axe/domain/rules5e/own-gifts';
import { isIdleShape, trulyOf } from '@axe/domain/rules5e/own-shapes';
import { worthOfPactMade } from '@axe/domain/rules5e/pact-bond';
import { caughtOver } from '@axe/domain/rules5e/places';
import { worthOfUprooting } from '@axe/domain/rules5e/planted-things';
import { bodyOf, isAbleWithin, isBetterOut, isPossessed, leaveBody, mayPossess } from '@axe/domain/rules5e/possessing';
import { cellsOver, landingsOf } from '@axe/domain/rules5e/pouncing';
import { wordAt } from '@axe/domain/rules5e/power-words';
import { letsFieldGo } from '@axe/domain/rules5e/protective-fields';
import { isCooling } from '@axe/domain/rules5e/raging';
import { raises } from '@axe/domain/rules5e/raising';
import { guardMount, rideByItself, type RidingAbout } from '@axe/domain/rules5e/riding-by-itself';
import { ruledSpell } from '@axe/domain/rules5e/ruled-water';
import type {
  AttackAction,
  BoonGiven,
  Command,
  ConditionGiven,
  ConditionName,
  Creature,
  CreatureAction,
  DamageKind,
  EffectArea,
  Festering,
  Going,
  HitEffect,
  LeapOnto,
  Raging,
  SaveAction,
  SaveAsked,
  SlowCasting,
  SmallAction,
  Spell,
  Under,
} from '@axe/domain/rules5e/rules-data';
import { DAMAGE_KINDS, magicOf, spellInWay } from '@axe/domain/rules5e/rules-data';
import { alikeOdds, averageOf, Draw } from '@axe/domain/rules5e/rules-dice';
import { chanceToComeAt } from '@axe/domain/rules5e/sanctuaries';
import { unfoundBy } from '@axe/domain/rules5e/searching';
import { seesPastIllusions, sensesOf } from '@axe/domain/rules5e/sensing';
import { isSent, sendingOut, spacesToStrike } from '@axe/domain/rules5e/sent-weapons';
import { bestReshaping, isTurnedBy, worthOfLeavingShape } from '@axe/domain/rules5e/shape-worth';
import { worthOfShape } from '@axe/domain/rules5e/shapes';
import { castingFrom, castThrough, lenderOf } from '@axe/domain/rules5e/shared-senses';
import {
  changeFirst,
  changeToEnd,
  changeToFight,
  changeToReach,
  fallsAs,
  isOverGap,
  type ShiftingAbout,
} from '@axe/domain/rules5e/shifting';
import { aimedAs, sharedBest, worthOfShots } from '@axe/domain/rules5e/shots';
import { groundUnshut } from '@axe/domain/rules5e/shutting';
import { bestPrison, bestUnmaking, rolledNearer, worthOfShutting } from '@axe/domain/rules5e/shutting-worth';
import {
  type Blast,
  blastAsked,
  blastsFrom,
  calledSnare,
  caughtByBlast,
  depthOf,
  isFiery,
  isOpenPit,
  kegsInReach,
  pitUnder,
  type Snare,
} from '@axe/domain/rules5e/snares';
import { wouldWashAway } from '@axe/domain/rules5e/soaking';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { stageOn } from '@axe/domain/rules5e/spell-stages';
import { lightHeals } from '@axe/domain/rules5e/spirit-lights';
import { stakedOf } from '@axe/domain/rules5e/staking';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import {
  enemyZonesOf,
  harmOfArea,
  shiftReachOf,
  whereShifted,
  zonesAgainst,
} from '@axe/domain/rules5e/standing-spells';
import { dodgeStones } from '@axe/domain/rules5e/stone-dodging';
import { hasTurnInStoppedTime } from '@axe/domain/rules5e/stopped-time';
import { broughtAlong, strideAway, strideNearer } from '@axe/domain/rules5e/striding';
import {
  ofDouble,
  spotOf,
  type StruckThing,
  thingHolding,
  thingOfId,
  thingsAbout,
} from '@axe/domain/rules5e/struck-things';
import { calledBy, harmARound, hasCalled, roomFor } from '@axe/domain/rules5e/summons';
import { crawlOut, feetOut, isRooted, mayCrawlOut, mayTakeIn } from '@axe/domain/rules5e/swallowing';
import { staysLed } from '@axe/domain/rules5e/swaying';
import { type Handled, inTheWay, isFastOfHand, toHand } from '@axe/domain/rules5e/thieving';
import { outlookAtThing, turnsToBreak } from '@axe/domain/rules5e/thing-outlook';
import { reachOfTide, worthOfTide } from '@axe/domain/rules5e/tides';
import { sharesTongue } from '@axe/domain/rules5e/tongues';
import { worthOfTrade } from '@axe/domain/rules5e/trades';
import { worthOfTremors } from '@axe/domain/rules5e/trembling';
import { isUnboundBy, slipsOutOf } from '@axe/domain/rules5e/unbound';
import { mayDropAll } from '@axe/domain/rules5e/upended';
import {
  alongUsesOf,
  deedNamed,
  doPlain,
  drawnFromPool,
  freeingOf,
  holdOn,
  mayRouse,
  perform,
  standUp,
  startUsesOf,
  usesOf,
  wholeOf,
} from '@axe/domain/rules5e/uses';
import { blowInPassing, mayStepTo, reachOfOwn, stepTo, walk } from '@axe/domain/rules5e/walking';
import { bestWall, bestWallThrough } from '@axe/domain/rules5e/wall-aims';
import { bestBlowAt, doorInWay, isWalledIn, sectionInWay } from '@axe/domain/rules5e/wall-breaking';
import { isWard } from '@axe/domain/rules5e/wards';
import { waterThoughtOf } from '@axe/domain/rules5e/water-choices';
import { bestWater } from '@axe/domain/rules5e/water-made';
import { IMPROVISED } from '@axe/domain/rules5e/weapons';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { worthOfWard, worthOfZone } from '@axe/domain/rules5e/zone-worth';

/** What a creature cares for when it picks whom to turn on. */
export interface Temper {
  /** How much it goes for whoever is nearest. */
  nearest: number;
  /** How much it goes for the wounded and the thinly armoured. */
  cunning: number;
  /** Whether it keeps its distance, having a way to strike from one. */
  keepsAway: boolean;
}

/** The temper of a creature, by how clever it is and by what it strikes with. */
export function temperOf(fighter: Fighter): Temper {
  const { creature } = fighter;
  const wits = scoreOf(fighter, 'int');
  const worth = (far: boolean): number =>
    Math.max(
      0,
      ...(creature.actions ?? [])
        .filter((one): one is AttackAction => one.kind === 'attack')
        .filter((one) => (far ? one.to !== 'melee' : one.to !== 'ranged'))
        .map((one) => (one.hit?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0))
    );
  const casts = (creature.actions ?? []).some((one) => one.kind === 'spells' && (one.slots || one.dc));
  const slips =
    boonsOf(fighter).some(({ quickly }) => quickly?.takes.includes('slip')) ||
    (creature.bonus ?? []).some(
      (one) => one.kind === 'slip' || (one.kind === 'takes' && one.quickly?.takes.includes('slip'))
    );
  return {
    nearest: wits <= 3 ? 0.5 : wits < 8 ? 0.25 : 0.1,
    cunning: wits >= 13 ? 0.6 : wits >= 10 ? 0.4 : wits >= 7 ? 0.15 : 0,
    keepsAway: worth(true) > 0 && (worth(true) > worth(false) * 1.2 || casts || (slips && wits >= 8)),
  };
}

/** Something worth doing: where to stand, what to do there, and whom to do it to. */
export interface Plan {
  use: Use;
  aim: Aim;
  cell: number;
  /** How many feet off the ground it is done from there, by one that goes through the air. */
  up?: number;
  worth: number;
  /** Whether it is got to by the teleporting that is a step of it, and not by walking. */
  leaps?: true;
}

/** How much of a creature's fight a condition takes out of it, out of one. */
const GRAVITY: Readonly<Record<ConditionName, number>> = {
  blinded: 0.45,
  charmed: 0.35,
  deafened: 0,
  exhaustion: 0.15,
  frightened: 0.35,
  grappled: 0.2,
  incapacitated: 0.8,
  invisible: 0,
  paralyzed: 1,
  petrified: 1.2,
  poisoned: 0.3,
  prone: 0.2,
  restrained: 0.45,
  stunned: 0.95,
  unconscious: 1,
};

/** What being held up in the air is worth to those one fights: the most where it does nothing but up close. */
function heldOff(target: Fighter): number {
  const isFar = ({ kind, ...one }: CreatureAction): boolean =>
    kind === 'spells' || (kind === 'attack' && 'to' in one && one.to !== 'melee');
  return (target.creature.actions ?? []).some(isFar) ? 0.2 : GRAVITY.restrained * 1.4;
}

/** What being frightened into fleeing on each turn is worth, a share of a fight as a turn lost is. */
const FLEEING = 0.5;

/** What being made to move each turn whichever way another points is worth, a share of a fight as a condition is. */
const COMPELLED = 0.4;

/**
 * How sure a spell is to take effect as it is cast, for what slows its caster (see `SlowCasting`): put off half the
 * time to a turn whose action finishing it takes, or failing one time in four.
 */
const SURE_OF_CASTING: Readonly<Record<SlowCasting | 'plain', number>> = { delayed: 0.5, somatic: 0.75, plain: 1 };

/** What doing only one of a few things on each turn is worth, a share of a fight as a turn lost is (see `OneOf`). */
const HELD_BACK = 0.5;

/** What talking somebody out of a fight is worth, a share of it as a condition is. */
const TALKED_OUT = 0.85;

/** What a turn spent at the word of another is worth, a share of a fight as a turn lost is (see `Command`). */
const OBEYING = 0.5;

/** What losing its action on each turn it fails a save at the start of is worth, a share of a fight. */
const WAVERING = 0.45;

/** What rolling its checks and saves of one ability at a disadvantage is worth. */
const DULLED = 2;

/**
 * What casting no spells is worth to one who casts them, a share of a fight as a condition is: most of what it does.
 */
const SPELLLESS = 0.6;

/** What taking twice as much of any damage counts for, a share of a fight as a condition is. */
const LAID_OPEN = 0.5;

/** What a blow does besides where it is struck at an advantage counts for before it is known whether it will be. */
const KEEN = 0.5;

/** What having a creature fight for one's own side counts for, a share of a fight as a condition is. */
const SWAYED = 1.5;

/**
 * What having a creature fastened on one counts for, whatever that does there: it is struck at with advantage by it.
 */
const CLUNG = 0.1;

/**
 * What being inside of a creature counts for, a share of a fight as a condition is: out of it but for what is there.
 */
const SWALLOWED = 0.9;

/** How many times what it does to somebody to be inside of a creature is looked to do so. */
const DIGESTED = 2;

/** What having nothing to breathe counts for, a share of a fight as a condition is. */
const STIFLED = 0.25;

/** What taking a creature out of a fight is worth, in hit points. */
function weightOf(target: Fighter): number {
  return Math.min(40, 4 + target.maxHp * 0.35);
}

/**
 * Whether what an effect brings takes no hold of somebody: a condition it cannot be brought under, a disease, where it
 * takes none, or what lies on one under such a one alone.
 */
function isShrugged(
  battle: Battle,
  { gives, conditions = [] }: HitEffect,
  given: ConditionGiven | BoonGiven,
  source: Fighter,
  target: Fighter
): boolean {
  const isIll = [gives, ...conditions].some((one) => one?.ails === 'disease');
  if (isIll && (given.ails || given.while === 'ailing') && isProofAgainstDisease(target)) return true;
  const { while: under } = given;
  const conditionsOf = [...('is' in given ? [given.is] : []), ...(isCondition(under) ? [under] : [])];
  return conditionsOf.some((one) => isProofAgainst(battle, target, one, source.id));
}

function isCondition(under: Under | undefined): under is ConditionName {
  return under !== undefined && under !== 'clung' && under !== 'ailing';
}

/** Whether somebody is under a bane already that does just the same. */
function hasSuch({ effects }: Fighter, bane: BoonGiven): boolean {
  const same = JSON.stringify(bane);
  return effects.some(({ boon }) => boon !== undefined && JSON.stringify(boon) === same);
}

/**
 * Whether a fighter gains by being held fast along with whom it pins (see `HitEffect.pins`): where two more of its side
 * at least are beside that one, to strike at it the better for it.
 */
function isPinWorth(battle: Battle, fighter: Fighter, target: Fighter): boolean {
  const near = friendsOf(battle, fighter).filter(
    (one) => canAct(one) && feetBetween(battle.ground.grid, one, target) <= FEET_A_CELL
  );
  return near.length > 1;
}

function worthOfEffect(battle: Battle, effect: HitEffect | undefined, source: Fighter, target: Fighter): number {
  if (!effect || (effect.pins && !isPinWorth(battle, source, target))) return 0;
  let share = 0;
  for (const one of effect.conditions ?? []) {
    const { is, flees, oneOf } = one;
    if (isShrugged(battle, effect, one, source, target)) continue;
    if (one.sways && target.home === undefined) share = Math.max(share, SWAYED);
    if (!hasCondition(target, is)) share = Math.max(share, GRAVITY[is], flees ? FLEEING : 0, oneOf ? HELD_BACK : 0);
  }
  if (effect.loses) share = Math.max(share, effect.loses === 'turn' ? 0.5 : 0.4);
  if (effect.gone) share = Math.max(share, 0.9);
  if (effect.lofts && !hasBoon(target, 'lofted')) share = Math.max(share, heldOff(target));
  if (effect.drives && canReact(target)) share = Math.max(share, MOVED);
  if (effect.possesses && mayPossess(battle, source, target)) share = Math.max(share, SWAYED);
  if (effect.jars && mayEnter(battle, source, target)) share = Math.max(share, SWAYED);
  const staked = effect.stakes && stakedOf(battle, target);
  if (staked) share = Math.max(share, staked.does === 'destroyed' ? 1 : STAKED);
  const taken = effect.swallows && mayTakeIn(battle, source, target, effect.swallows) ? effect.swallows : undefined;
  if (taken) share = Math.max(share, SWALLOWED);
  if (effect.away) return worthOfEnd(target);
  if (effect.lowers) share += averageOf(effect.lowers.dice) / Math.max(1, scoreOf(target, effect.lowers.ability));
  if (effect.heats && !boonsOf(target).some(({ heated }) => heated)) share += shareOfHeat(battle, target);
  if (effect.corrodes) share += CORRODED * (mostCorroded(battle, target, effect.corrodes)?.loss ?? 0);
  const later =
    (effect.later?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0) +
    (effect.festers ? festersFor(effect.festers) : 0) +
    DIGESTED * (taken?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
  const { kindsMore, sizedMore, keenMore } = effect;
  const more =
    (kindsMore && countsAsOneOf(target.creature, kindsMore.kinds)
      ? worthOfEffect(battle, kindsMore.effect, source, target)
      : 0) +
    (sizedMore && isNoLarger(target, sizedMore.noLarger)
      ? worthOfEffect(battle, sizedMore.effect, source, target)
      : 0) +
    (keenMore && isNoLarger(target, keenMore.noLarger)
      ? worthOfEffect(battle, keenMore.effect, source, target) * KEEN
      : 0);
  const { obeys } = effect.gives ?? {};
  const bane = obeys
    ? worthOfWord(battle, obeys, source, target)
    : effect.gives && !hasSuch(target, effect.gives) && !isShrugged(battle, effect, effect.gives, source, target)
      ? worthOfBane(effect.gives, target)
      : 0;
  const gained = effect.self && !hasSuch(source, effect.self) ? GAINED : 0;
  const mayPush = effect.pushes && (!effect.pushes.noLarger || isNoLarger(target, effect.pushes.noLarger));
  const push = effect.push ?? (mayPush ? effect.pushes?.feet : undefined);
  const pushed = push ? worthOfPush(battle, push, source, target, Object.keys(effect).length > 1) : 0;
  return share * weightOf(target) + later + bane + more + gained + pushed;
}

/** What having a creature lie paralysed for as long as a stake is in its heart counts for, a share of a fight. */
const STAKED = 0.8;

/**
 * What having a creature's armour or its best weapon the worse by one counts for, such a share: it goes on for good.
 */
const CORRODED = 0.35;

/** What moving a creature somewhere else counts for, a share of a fight as a condition is. */
const MOVED = 0.05;

/**
 * Whom a creature throws of those it holds, and into which space (see `bestThrow`): over a pit, or onto others, for
 * the harm that does its foes, less what it does those of its own side; as far off as it can where that is all the same.
 */
function bestFling(
  battle: Battle,
  fighter: Fighter,
  action: CreatureAction & { kind: 'save'; throws: { feet: number } },
  held: readonly Fighter[],
  temper: Temper
): Looked {
  const against = againstDeed(fighter, action);
  const harms = (those: readonly Fighter[]): number =>
    worthOfSaves(battle, fighter, action, [...those], action.dc, against, temper);
  const each = held.flatMap((one) => {
    const falls = (at: number): number => {
      const pit = flies(one) ? undefined : pitUnder(battle, { at, span: one.span });
      return pit ? worthOfPit(battle, one, pit) : 0;
    };
    const best = bestThrow(battle, fighter, one, action.throws.feet, (under, at) => harms(under) + falls(at));
    return best ? [{ worth: harms([one]) + best.worth, aim: { targets: [one.id], at: best.at } }] : [];
  });
  return each.reduce<Looked>((best, one) => (one.worth > best.worth ? one : best), NOTHING);
}

/** What having a creature in what a spell left that is bad for it counts for, such a share. */
const ZONED = 0.15;

/** What having a creature at the bottom of a pit counts for, such a share: prone there, with a climb before it. */
const PITTED = 0.3;

/**
 * What pushing a creature away, or pulling it nearer, is worth: the fall into a pit, where it comes to one, or being in
 * what a spell of the other side left that it was not in before; and just being moved no more than that comes to with
 * something else that is done to it, `besides`.
 */
function worthOfPush(battle: Battle, feet: number, source: Fighter, target: Fighter, besides: boolean): number {
  const { way, pit } = wayShoved(battle, source, target, feet);
  if (way.length === 1) return 0;
  if (pit) return worthOfPit(battle, target, pit);
  const zones = zonesAgainst(battle, target);
  const isIn = (at: number): boolean =>
    footprintOf(battle.ground.grid, { at, span: target.span }).some((cell) => zones.some((zone) => zone.has(cell)));
  const share = isIn(way[way.length - 1]) && !isIn(target.at) ? ZONED : besides ? MOVED : 0;
  return share * weightOf(target);
}

/** What having a creature fall into a pit is worth: what that harms it by, and lying down there. */
function worthOfPit(battle: Battle, target: Fighter, pit: Snare): number {
  return worthOfHarm(target, diceOfFall(depthOf(pit)) * averageOf('1d6')) + PITTED * weightOf(target);
}

/**
 * What having a creature obey a word is worth (see `Command`): the turn it spends so, and lying prone after it; nothing
 * where it could not follow the word and the turn is its own, or obeys one already. Told to come, it loses its turn
 * only where that takes it beside whoever told it to.
 */
function worthOfWord(battle: Battle, word: Command, source: Fighter, target: Fighter): number {
  if (hasBoon(target, 'obeys')) return 0;
  const older = battle.edition === '5.1';
  const turn = OBEYING * weightOf(target);
  const feet = feetBetween(battle.ground.grid, source, target);
  switch (word) {
    case 'approach':
      return feet > FEET_A_CELL && feet - FEET_A_CELL <= speedOf(battle, target) ? turn : 0;
    case 'drop':
      return older && weaponsHeldBy(battle, target).length < 1 ? 0 : turn;
    case 'flee':
      return older && speedOf(battle, target) < FEET_A_CELL ? 0 : turn;
    case 'grovel': {
      if (isProofAgainst(battle, target, 'prone', source.id)) return older ? 0 : turn;
      return turn + (hasCondition(target, 'prone') ? 0 : GRAVITY.prone * weightOf(target));
    }
    case 'halt':
      return turn;
    case 'leave':
    case 'desist':
      return TALKED_OUT * weightOf(target);
  }
}

/** What something a blow gives the one who strikes it is worth. */
const GAINED = 1;

/** What keeping a creature from regaining any hit points for as long as nobody cures it is worth. */
const UNHEALED = 4;

/** What rolling the saves it goes on concentrating by with disadvantage is worth, of one that holds a spell. */
const UNHELD = 3;

/**
 * How many blows that tell of how large a creature is it lands while something has it be larger or smaller: the more
 * where it strikes more than once in a turn, few where it has spells to cast instead, and none where it has none.
 */
function sizedBlowsOf({ creature }: Fighter): number {
  const actions = creature.actions ?? [];
  if (!actions.some((one) => one.kind === 'attack' && isSizedBlow('5.2.1', one))) return 0;
  if (actions.some((one) => one.kind === 'multi')) return 3;
  return isCaster(creature) ? 0.5 : 2;
}

/** What keeping a creature from going anywhere for a turn is worth. */
const ROOTED = 3;

function worthOfBane(bane: BoonGiven, target: Fighter): number {
  if (bane.grows === 'larger') return 0;
  if (bane.blowsLess) return averageOf(bane.blowsLess) * sizedBlowsOf(target);
  if (bane.noSpells && isCaster(target.creature)) return SPELLLESS * weightOf(target);
  if (bane.unhealed && bane.ails) return UNHEALED;
  if (bane.flees === 'turned') return GRAVITY.incapacitated * weightOf(target);
  if (bane.trembles || bane.engrossed || bane.haunted || bane.maimed) return 0;
  if (bane.addled) return 8;
  if (bane.reels) return GRAVITY.stunned * weightOf(target);
  if (bane.vulnerable) return LAID_OPEN * weightOf(target);
  if (bane.airless) return STIFLED * weightOf(target);
  if (bane.compelled) return COMPELLED * weightOf(target);
  if (bane.oneOf) return HELD_BACK * weightOf(target);
  if (bane.wavers) return WAVERING * weightOf(target);
  if (bane.harmedMore) return bane.harmedMore.reduce((sum, { dice }) => sum + averageOf(dice), 0) * MARK_BLOWS;
  if (Array.isArray(bane.checksBadly) && bane.savesBadly?.length) return DULLED;
  if (bane.attacksBadly || bane.weak || bane.easyToHit || bane.testsBadly?.length || bane.harmLess) return 4;
  if (bane.rolls?.startsWith('-') || (bane.ac ?? 0) < 0) return 3.5;
  if (bane.holdsBadly) return target.holding ? UNHELD : 0;
  if (bane.speedTimes === 0) return ROOTED;
  return 1;
}

/**
 * Those the orb of a spell that leaps (see `Spell.leaps`) may leap on to from one it strikes, as its caster weighs
 * striking each from where that one stands, the best first; and of each whether it is near enough to be leapt to
 * from there.
 */
export function leapsFrom(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  from: Fighter,
  temper: Temper = temperOf(fighter)
): { who: Fighter; worth: number; near: boolean }[] {
  const { spell } = cast;
  const { grid } = battle.ground;
  const more = { magical: castsMagic(spell), plus: spell.plusAbility ? cast.plus : 0, spell: true, bursts: cast.plus };
  return foesOf(battle, fighter)
    .filter((one) => one !== from)
    .map((one) => ({
      who: one,
      worth: standingAt(battle, fighter, from.at, () =>
        worthOfBlow(battle, fighter, attackOfSpell(fighter, cast, feetBetween(grid, from, one)), one, temper, more)
      ),
      near: feetBetween(grid, from, one) <= (spell.leaps ?? 0),
    }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth);
}

/**
 * What having one of its own that fights for the other side given back counts for, a share of a fight as a condition
 * is.
 */
const GIVEN_BACK = 1.5;

/** What it is worth to have a cursed thing let go of one it has hold of. */
const WORTH_OF_UNCURSING = 3;

/** What each hit point of the most somebody has given back to it is worth. */
const MOST_GIVEN_BACK = 0.2;

/**
 * What something's ending what it ends on one it is done to is worth (see `isCuredBy`): the gravest of the conditions
 * it ends that the one is under, a level of exhaustion among them, its fighting for the side it is not of, each bane it
 * ends, and what it gives back of the most hit points the one has.
 */
export function worthOfCuring(battle: Battle, curing: Curing, target: Fighter): number {
  const { conditions = [], lifts = [], endsOne } = curing;
  const grave: ConditionName[] = lifts.includes('exhaustion') ? [...conditions, 'exhaustion'] : conditions;
  const isEased = (name: ConditionName): boolean =>
    curing.laidBy
      ? target.effects.some((one) => laysCondition(one, name) && isCuredBy(battle, curing, one))
      : hasCondition(target, name);
  const eased = grave.map((name) => (isEased(name) ? GRAVITY[name] : 0));
  const cured = target.effects.flatMap((one) => (one.boon && isCuredBy(battle, curing, one) ? [one.boon] : []));
  const banes = cured.map((boon) => worthOfBane(boon, target));
  banes.push(...cursedBy(curing, target).map(() => WORTH_OF_UNCURSING));
  const lifted = endsOne ? Math.max(0, ...banes) : banes.reduce((sum, worth) => sum + worth, 0);
  const back = lifts.includes('maxHp') ? givenBackBy(battle, target).reduce((sum, { amount }) => sum + amount, 0) : 0;
  const isGivenBack = target.effects.some((one) => one.sways === true && isCuredBy(battle, curing, one));
  const share = Math.max(0, ...eased) + (isGivenBack ? GIVEN_BACK : 0);
  return share * weightOf(target) + lifted + back * MOST_GIVEN_BACK;
}

/** Harm turned into worth: no more than there is to take, and half as much again for an end to it. */
function worthOfHarm(target: Fighter, harm: number): number {
  const left = target.hp + target.tempHp;
  return harm >= left ? left * 1.5 + 2 : harm;
}

/**
 * Looks a fighter over from a cell it does not stand on, as high up there as it is now, or so many feet up in the air
 * (`aloft`), as one that flies may be over the cell it is at as well.
 */
export function standingAt<T>({ ground }: Battle, fighter: Fighter, cell: number, look: () => T, aloft?: number): T {
  const { at, up } = fighter;
  if (aloft !== undefined) fighter.up = aloft || undefined;
  else if ((up ?? 0) < 0) fighter.up = spaceAt(ground, fighter, cell).up;
  const { thoughtOff, span } = fighter;
  const was = { at, span, ...(aloft === undefined ? {} : { up }) };
  const is = { at: cell, span, ...(aloft === undefined ? {} : { up: fighter.up }) };
  const off = feetBetween(ground.grid, was, is);
  if (off > 0) fighter.thoughtOff = (thoughtOff ?? 0) + off;
  fighter.at = cell;
  try {
    return look();
  } finally {
    fighter.at = at;
    fighter.up = up;
    fighter.thoughtOff = thoughtOff;
  }
}

/** What an attack does on the average, and how likely it is to. */
export interface Outlook {
  chance: number;
  harm: number;
  /** Whether it reaches at all from where the attacker stands. */
  reaches: boolean;
  cover: 0 | 2 | 5;
}

/**
 * What an attack has to look forward to, from where the attacker stands, or its `origin` is: nothing where it does not
 * reach (see `blowRangeTo`), and the less the likelier what shelters its target is to turn it away (see `turnAway`), or
 * a duplicate of that one to be hit instead (see `chancePastImages`).
 */
export function outlookOf(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  more: { magical?: boolean; plus?: number; spell?: boolean; bursts?: number; origin?: Footing } = {}
): Outlook {
  action = asImbued(attacker, action);
  const none: Outlook = { chance: 0, harm: 0, reaches: false, cover: 0 };
  const feet = feetBetween(battle.ground.grid, attacker, target);
  const range = blowRangeTo(battle, attacker, action, target, more);
  if (!range) return none;
  if (missesSurely(battle, attacker, target, action, range)) return { ...none, reaches: true };
  const cover = coverAgainst(attacker, action, coverFrom(battle, more.origin ?? attacker, target), target);
  const mode = modeOfBlow(battle, attacker, target, range, { action });
  const shift = strikeShiftOf(attacker, action, battle.edition);
  const bonus = action.bonus + shift.hit + openingAt(target, attacker) + surerAt(action, target);
  const rolled = chanceToHit(battle, attacker, bonus, armourOf(target, attacker) + cover, mode);
  const chance =
    (landsSurely(attacker, target, action) ? 1 : rolled) *
    chanceToComeAt(battle, attacker, target, 'attack') *
    chancePastImages(battle, attacker, target);
  const magical = more.magical === true || isMagical(attacker, action);
  const struck = { far: range.far, spell: more.magical === true, mode };
  const hit = withRiders(action.hit ?? {}, ridersOf(battle, attacker, target, action, struck));
  const harm = averageHarm(battle, hit, attacker, target, {
    advantage: mode === 'advantage',
    crit: critsSurely(battle, attacker, target, feet),
    far: range.far,
    run: attacker.spent.run,
    magical,
    struck: strikesWith(battle, action, more.magical, range.far),
    plus: (more.plus ?? 0) + shift.harm,
    twice: throwsTwice(attacker, action),
    lows: action.lows,
    bursts: more.bursts,
    curses: true,
  });
  return { chance, harm, reaches: true, cover };
}

/**
 * What a save somebody is asked for has to look forward to: how likely it is to fail it, and the harm it is to take,
 * that of rays by how often each of them strikes on average (see `rayOdds`), and that of a save made `again` later
 * the first time it is asked again. What failing it would bring on that one, by the hit points left to it, tells what it
 * makes the save the better against.
 */
export function saveOutlook(
  battle: Battle,
  source: Fighter,
  asked: SaveAsked,
  target: Fighter,
  dc: number,
  about: SaveAgainst,
  plus = 0
): { fails: number; harm: number } {
  const against = { ...about, brings: conditionsBrought(broughtOn(target, [asked])) };
  if (isUnmoved(battle, target, against.by, against)) return { fails: 0, harm: 0 };
  const known = unrolledOf(asked, target, source);
  const fails = known === undefined ? 1 - chanceToSave(battle, target, asked.save, dc, against) : known ? 0 : 1;
  const dealt = ({ fail, half }: Pick<SaveAsked, 'fail' | 'half'>): number => {
    const when = { magical: true, plus, curses: against.spell === true };
    const harmOf = (effect: HitEffect, share: number): number =>
      averageHarm(battle, effect, source, target, { ...when, share });
    const failed = effectFor(fail ?? {}, target);
    const whole = isEndOf(failed, target) ? target.hp + target.tempHp : harmOf(failed, 1);
    return whole * fails + (half ? harmOf(fail ?? {}, 0.5) * (1 - fails) : 0);
  };
  const { rayTable } = asked;
  const harm = rayTable ? rayTable.reduce((sum, ray) => sum + rayOdds(rayTable.length) * dealt(ray), 0) : dealt(asked);
  const both = averageHarm(battle, asked.both ?? {}, source, target, { magical: true });
  const { hold } = asked;
  const again =
    hold?.again === true
      ? fails *
        (1 - chanceToSave(battle, target, hold.save, dc, against)) *
        averageHarm(battle, hold.fails ?? {}, source, target, { magical: true })
      : 0;
  return { fails, harm: harm + both + again };
}

/** Whether an effect kills somebody, or drops them to 0 hit points, whatever hit points are left to them. */
function isEndOf(effect: HitEffect, target: Fighter): boolean {
  return isKilledOutright(effect, target) || effect.drops === true;
}

/** What speaking a word of power at somebody is worth, by the hit points it has now (see `wordAt`). */
function worthOfPowerWord(battle: Battle, fighter: Fighter, spell: Spell, target: Fighter): number {
  if (spell.hpAtMost === undefined) return weightOf(target);
  const word = wordAt(spell, target);
  if (word === undefined) return 0;
  if (word === 'dies') return worthOfEnd(target);
  const harm = averageHarm(battle, word, fighter, target, { magical: true });
  return worthOfHarm(target, harm) + worthOfEffect(battle, word, fighter, target);
}

/** What it is worth to make an end of somebody: of one who lies dying, all there is to win by it. */
function worthOfEnd(target: Fighter): number {
  return isDown(target) ? weightOf(target) : worthOfHarm(target, target.hp + target.tempHp);
}

/**
 * What it is worth to deal somebody who lies there to rise again what keeps it from that (see `isUndying`): all there
 * is to win by it, where that has not been dealt to it already; and any harm, to one that lies in its resting place.
 */
function worthOfFinishing(target: Fighter, effect: HitEffect | undefined): number {
  if (liesAtRest(target)) return kindsOf(effect).length > 0 ? weightOf(target) : 0;
  const stoppedBy = traitOf(target, 'regeneration')?.stoppedBy ?? [];
  const isDealt = (kinds: readonly DamageKind[] = []): boolean => stoppedBy.some((kind) => kinds.includes(kind));
  return isDealt(kindsOf(effect)) && !isDealt(target.hurtBy) ? weightOf(target) : 0;
}

/**
 * What harming one who lies dying costs a fighter of the same side: a share of that one for each failure it has left
 * before it dies, one of which any harm comes to (see `saveAgainstDeath`).
 */
function costOfDying(fighter: Fighter, target: Fighter): number {
  if (target.side !== fighter.side || !isDown(target) || isUndying(target)) return 0;
  return (weightOf(target) / Math.max(1, 3 - (target.failed ?? 0))) * FRIENDS_WEIGH;
}

/**
 * Everybody a fighter goes for by itself: those it is against who are not beaten yet, being up, or lying there to rise
 * again, but for one of its own gone berserk and those it is indifferent to, those whose double it takes for them, and
 * those its own side has turned into something else, or that were talked out of the fight, as long as there is anybody
 * besides; and gone berserk itself, whom `nearestSeen` found; those alone it is told to for the moment, where it is.
 */
function preyOf(battle: Battle, fighter: Fighter): Fighter[] {
  const { fighters } = battle;
  if (fighter.side === 'wild') return fighters.filter(({ id }) => fighter.spent.goesFor?.includes(id));
  const isLeftBe = (one: Fighter): boolean =>
    isIndifferentTo(fighter, one) ||
    (one.side === 'wild' && homeOf(one) === homeOf(fighter)) ||
    isTakenIn(battle, fighter, one);
  const only = quarryOf(battle, fighter);
  const told = goesAtOnCommand(battle, fighter);
  const { goesFor } = fighter.spent;
  const isMeant = (one: Fighter): boolean =>
    (only === undefined || one.id === only) && (!told || told(one)) && goesFor?.includes(one.id) !== false;
  const prey = fighters.filter((one) => one.side !== fighter.side && isUnbeaten(one) && !isLeftBe(one) && isMeant(one));
  const others = prey.filter((one) => !isTurnedBy(battle, fighter, one) && !isTalkedOut(one));
  return others.some(isUp) ? others : prey;
}

/** Whoever a fighter sees that is the nearest to it, up or down, by the names of them. */
function nearestSeen(battle: Battle, fighter: Fighter): string[] {
  const farOf = (one: Fighter): number => feetBetween(battle.ground.grid, fighter, one);
  const seen = battle.fighters.filter(
    (one) => one !== fighter && !one.dead && !one.gone && canSee(battle, fighter, one)
  );
  const nearest = Math.min(...seen.map(farOf));
  return seen.filter((one) => farOf(one) === nearest).map(({ id }) => id);
}

/**
 * Has one gone berserk spend its action striking at things, as it does with no creature near enough to it; one a curse
 * drove to that does nothing but go nearer to them.
 */
function smash({ id, side, spent, effects }: Fighter): Beat[] | null {
  if (side !== 'wild' || spent.action) return null;
  spent.action = true;
  if (effects.some(({ wildWith }) => wildWith !== undefined)) return [];
  return [{ is: 'smash', who: id }];
}

/** What share of the best a grip opens the way to is reckoned to it as it is taken. */
const OPENED = 0.5;

/**
 * What the grip a blow takes on somebody opens the way to: a share of the best the striker may then do to that one,
 * and to nobody it does not hold.
 */
function worthOfOpening(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  temper: Temper
): number {
  const { actions = [], bonus = [], legendary = [] } = attacker.creature;
  const opened = [...actions, ...bonus, ...legendary].filter(
    (one): one is AttackAction | SaveAction =>
      (one.kind === 'attack' || one.kind === 'save') &&
      one.needs?.some((need) => need === 'held' || need === 'grappled') === true
  );
  const grip = opened.length > 0 ? gripOf(action) : undefined;
  if (!grip || isHeldBy(target, attacker) || !mayHold(battle, attacker, target, action.name, grip)) return 0;
  if (isProofAgainst(battle, target, 'grappled', attacker.id)) return 0;
  const { effects } = target;
  target.effects = [...effects, { name: action.name, from: attacker.id, condition: 'grappled' }];
  try {
    const worths = opened.map((one) =>
      one.kind === 'attack'
        ? worthOfBlow(battle, attacker, one, target, temper)
        : worthOfSaves(battle, attacker, one, [target], one.dc, againstDeed(attacker, one), temper)
    );
    return OPENED * Math.max(0, ...worths);
  } finally {
    target.effects = effects;
  }
}

/** What letting go of a weapon to strike with another weighs against that, for having to be picked up again. */
const LET_FALL = 1.5;

/** What a blow of a fighter's weighs against it by the weapons it would let fall for it (see `planToStrike`). */
function costOfLetting(battle: Battle, attacker: Fighter, action: AttackAction): number {
  return LET_FALL * (planToStrike(battle, attacker, action)?.falls.length ?? 0);
}

function worthOfBlow(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  temper: Temper,
  more: { magical?: boolean; plus?: number; grazes?: boolean; spell?: boolean; bursts?: number; origin?: Footing } = {}
): number {
  if (isLoathTo(battle, attacker, target)) return 0;
  const outlook = outlookOf(battle, attacker, action, target, more);
  const { bolts } = action;
  if (outlook.reaches && bolts) {
    const caught = boltTo(battle, attacker, bolts, target).caught;
    const by = { name: action.name, origin: attacker };
    const against = againstOf(bolts, by, attacker.id);
    const spread = worthOfSaves(battle, attacker, bolts, caught, bolts.dc ?? 10, against, temper);
    const lost = costOfLetting(battle, attacker, action);
    if (bolts.forgoes) return spread - lost;
    return spread + worthOfBlow(battle, attacker, { ...action, bolts: undefined }, target, temper, more);
  }
  if (!outlook.reaches || outlook.chance <= 0) return 0;
  if (!isUp(target)) {
    const worth = attacker.side === 'wild' ? 1 : worthOfFinishing(target, action.hit);
    return outlook.chance * worth * likingFor(battle, attacker, target, temper);
  }
  const lost = costOfLetting(battle, attacker, action);
  let worth =
    outlook.chance * (worthOfHarm(target, outlook.harm) + worthOfEffect(battle, action.hit, attacker, target));
  worth += outlook.chance * worthOfOpening(battle, attacker, action, target, temper);
  if (more.grazes) worth += ((1 - outlook.chance) * outlook.harm) / 2;
  for (const then of [action.then, ...(asImbued(attacker, action).asks ?? [])]) {
    if (!then || !isAskedOf(battle, attacker, target, then, action.name)) continue;
    const by = { name: action.name, ...ownContestOf(attacker, then), origin: attacker };
    const against = againstOf(then, by, attacker.id);
    const save = saveOutlook(battle, attacker, then, target, then.dc ?? 10, against);
    worth += outlook.chance * (save.harm + save.fails * worthOfEffect(battle, then.fail, attacker, target));
    for (const one of then.around === undefined ? [] : allAbout(battle, attacker, target, then)) {
      if (one === target || !isUp(one)) continue;
      const { fails } = saveOutlook(battle, attacker, then, one, then.dc ?? 10, against);
      const shaken = outlook.chance * fails * worthOfEffect(battle, then.fail, attacker, one);
      worth += one.side === attacker.side ? -FRIENDS_WEIGH * shaken : shaken;
    }
  }
  return worth * likingFor(battle, attacker, target, temper) - lost;
}

/** How much less a creature would turn on an enemy that is indifferent to it, whom that stirs up again. */
const LET_BE = 0.2;

/** How much a creature would sooner turn on one enemy than another. */
function likingFor(battle: Battle, fighter: Fighter, target: Fighter, temper: Temper): number {
  const feet = feetBetween(battle.ground.grid, fighter, target);
  const wounded = 1 - target.hp / Math.max(1, target.maxHp);
  const thin = armourOf(target) <= 13 ? 0.25 : 0;
  const holds = target.holding ? 0.35 : 0;
  const liking = 1 + temper.cunning * (wounded + thin + holds) - Math.min(0.4, (temper.nearest * feet) / 60);
  return isIndifferentTo(target, fighter) ? liking * LET_BE : liking;
}

/** What a creature stands to lose as it hurts one it has made fight for its side, which may shake that off then. */
function riskOfLosing(battle: Battle, fighter: Fighter, target: Fighter): number {
  const on = target.effects.find(({ sways, onHurt, from }) => sways && onHurt && from === fighter.id);
  if (!on?.onHurt) return 0;
  const against = againstWhatLies(battle, on, { eased: on.onHurt.eased });
  return chanceToSave(battle, target, on.onHurt.ability, on.onHurt.dc, against) * SWAYED * weightOf(target);
}

/**
 * What a creature loses as it does something anew that lets go of whom it did it to before (see `ActionBase.anew`):
 * what that one is held in, but for as likely as it is to be held in it again, where it is the one it is done to.
 */
function lossByDoingAnew(battle: Battle, fighter: Fighter, action: SaveAction, target: Fighter): number {
  if (!action.anew) return 0;
  return battle.fighters.reduce((sum, one) => {
    if (one.side === fighter.side || !isUp(one)) return sum;
    const laid = one.effects.filter(({ from, name }) => from === fighter.id && name === action.name);
    const grave = Math.max(0, ...laid.map(({ condition }) => (condition ? GRAVITY[condition] : 0)));
    const against = againstDeed(fighter, action);
    const kept = one === target ? saveOutlook(battle, fighter, action, one, action.dc, against).fails : 0;
    return sum + grave * weightOf(one) * (1 - kept);
  }, 0);
}

function worthOfSaves(
  battle: Battle,
  source: Fighter,
  asked: SaveAsked,
  targets: readonly Fighter[],
  dc: number,
  against: SaveAgainst,
  temper: Temper,
  plus = 0
): number {
  let worth = 0;
  const { rayTable: rays } = asked;
  const [blow] = blowsOfDeed(battle, source, asked);
  if (blow) {
    const struck = targets.filter((one) => takesHoldOf(battle, source, one, asked));
    return struck.reduce((sum, one) => sum + worthOfBlow(battle, source, blow, one, temper), 0);
  }
  for (const target of targets) {
    if (!isUpFor(target, asked)) {
      if (asked.fail?.damage?.length) {
        const { fails } = saveOutlook(battle, source, asked, target, dc, against, plus);
        worth -= (asked.half ? 1 : fails) * costOfDying(source, target);
      }
      continue;
    }
    const worthOf = (each: SaveAsked): number => {
      const { fails, harm } = saveOutlook(battle, source, each, target, dc, against, plus);
      const failed = effectFor(each.fail ?? {}, target);
      if (isEndOf(failed, target)) return fails * worthOfEnd(target);
      if (!isUp(target)) return (each.half ? 1 : fails) * worthOfFinishing(target, failed);
      return worthOfHarm(target, harm) + fails * worthOfEffect(battle, failed, source, target);
    };
    const one = rays
      ? rays.reduce((sum, ray) => sum + rayOdds(rays.length) * worthOf({ ...asked, ...ray, rayTable: undefined }), 0)
      : worthOf(asked);
    worth += sidedWorth(battle, source, target, one, temper, asked);
  }
  return worth;
}

/**
 * What the saves a spell asks of those it catches, put at a cell, are worth to a fighter, whosever spell it is.
 */
export function worthOfSavesAt(
  battle: Battle,
  { fighter, caster }: { readonly fighter: Fighter; readonly caster: Fighter },
  cast: SpellCast,
  area: EffectArea,
  at: number,
  caught: readonly Fighter[]
): number {
  const { asked, against, plus } = savesOfCast(caster, cast);
  const met = { ...against, from: originOf(area, caster, at) };
  return worthOfSaves(battle, fighter, asked, caught, cast.dc, met, temperOf(fighter), plus);
}

/**
 * What being without a weapon that it has to fetch is worth, as a share of a fight for each blow it is the worse for.
 */
const DISARMED = 0.3;

/** What being without a weapon that fell where it cannot be fetched is worth, as such a share. */
const DISARMED_FOR_GOOD = 0.6;

/**
 * Where what a spell moves where its caster puts it is best put, and what that is worth. One that cannot fly is put
 * as high as it may be straight over where it is, for the fall as the spell lets it go, and nowhere else; the weapon
 * a creature would miss most, pulled out of its hands, where it is kept longest out of them (see `farthestDrop`).
 */
function movedBy(battle: Battle, caster: Fighter, cast: SpellCast, target: Fighter): { to?: PutAt; worth: number } {
  const { flung, disarms } = cast.spell.fail ?? {};
  const range = rangeOfSpell(cast.spell);
  if (disarms) {
    const item = mostMissedOf(battle, target);
    if (!item) return { worth: 0 };
    const at = farthestDrop(battle, caster, target, disarms.feet, range);
    const share = groundIs(battle.ground, at, GROUND.gap) ? DISARMED_FOR_GOOD : DISARMED;
    return { to: { at, item }, worth: share * shareLostWithout(battle, target, item) * weightOf(target) };
  }
  if (!flung || flies(target)) return { worth: 0 };
  const up = highestFlungTo(battle, caster, target, flung.feet, range, target.at);
  if (up < 1) return { worth: 0 };
  return { to: { at: target.at, up }, worth: worthOfHarm(target, diceOfFall(up) * averageOf('1d6')) };
}

/** How much more harming a friend counts against a thing than harming a foe as much counts for it. */
const FRIENDS_WEIGH = 1.3;

/**
 * What harm worth so much to whoever takes it comes to for one who deals it: for one it is meant to befall (see
 * `isPrey`), against a friend.
 */
function sidedWorth(
  battle: Battle,
  source: Fighter,
  target: Fighter,
  worth: number,
  temper: Temper,
  asked: Pick<SaveAsked, 'needs'> = {}
): number {
  return isPrey(battle, source, target, asked)
    ? worth * likingFor(battle, source, target, temper)
    : -worth * FRIENDS_WEIGH;
}

interface Looked {
  worth: number;
  aim: Aim;
}

const NOTHING: Looked = { worth: 0, aim: {} };

/** What a thing comes to that one left to itself does not trouble to do. */
const LEAST_WORTH = 0.4;

/**
 * The best a use comes to from where the fighter stands, or from where the one does that a spell is cast from the space
 * of (see `castThrough`), whom it is best turned on found with it.
 */
export function bestAim(battle: Battle, fighter: Fighter, use: Use, temper: Temper): Looked {
  return castingFrom(battle, fighter, use, () => bestAimHere(battle, fighter, use, temper));
}

/** How many turns one that stops time has to itself before the one it goes at its enemies in again, as a rule. */
const TURNS_ALONE = 2;

function isStoppingTime({ cast }: Use): boolean {
  return cast?.spell.works?.does === 'stops';
}

/** Whether a use, turned where it is best turned, is about nobody but who does it, as time stands still for others. */
function isOnItself({ id }: Fighter, use: Use, { targets, at }: Aim): boolean {
  return at === undefined && targets !== undefined && targets.every((one) => one === id) && !isWide(use);
}

/**
 * What stopping time is worth to one left to itself: the best it would do now, which it does as the last of its turns
 * in a row all the same, and the most that it can do for itself with those before it; nothing where that is nothing.
 */
function worthOfStoppingTime(battle: Battle, fighter: Fighter, temper: Temper): number {
  const others = ownUsesOf(battle, fighter, 'action').filter((use) => !isStoppingTime(use));
  const looked = others.map((use) => ({ use, ...bestAim(battle, fighter, use, temper) }));
  const own = new Map<string, number>();
  for (const { use, worth, aim } of looked) {
    const name = use.cast?.spell.id ?? use.action.name;
    if (worth > LEAST_WORTH && isOnItself(fighter, use, aim)) own.set(name, Math.max(own.get(name) ?? 0, worth));
  }
  const most = [...own.values()].sort((a, b) => b - a).slice(0, TURNS_ALONE);
  if (most.length < 1) return 0;
  return Math.max(...looked.map(({ worth }) => worth)) + most.reduce((sum, worth) => sum + worth, 0);
}

function bestAimHere(battle: Battle, fighter: Fighter, use: Use, temper: Temper): Looked {
  const { action, cast, standing } = use;
  const foes = preyOf(battle, fighter);
  if (cast && use.chants) return isMidway(fighter, cast) ? { worth: CHANTED_ON, aim: {} } : NOTHING;
  if (isStoppingTime(use)) return { worth: worthOfStoppingTime(battle, fighter, temper), aim: {} };
  if (cast && castsNow(use)) return bestCast(battle, fighter, cast, temper);
  const comesAgain = cast?.spell.stays?.as === 'again' && ['save', 'cure', 'mark'].includes(cast.spell.kind);
  if (cast && (cast.spell.hand || (comesAgain && !cast.spell.area))) {
    return bestCast(battle, fighter, cast, temper, standing);
  }
  if (standing && cast?.spell.kind === 'shape') {
    const { worth, targets } = bestReshaping(battle, fighter, use);
    return { worth, aim: { targets } };
  }
  if (standing && cast && isSent(cast.spell)) return bestSentOut(battle, fighter, cast, temper, standing);
  if (standing?.at !== undefined && action.kind === 'attack') {
    const spell = cast?.spell;
    const reach = (spell?.stays?.speed ?? 20) + 5;
    const from = { at: standing.at, span: 1 };
    return pickOne(foes, (target) => {
      if (feetBetween(battle.ground.grid, from, target) > reach || !hasLine(battle.ground, from, target)) return 0;
      const plus = spell?.plusAbility ? (cast?.plus ?? 0) : 0;
      return worthOfBlow(battle, fighter, { ...action, reach: 1000 }, target, temper, { magical: true, plus });
    });
  }
  switch (action.kind) {
    case 'attack': {
      const plus = cast?.spell.plusAbility ? cast.plus : 0;
      const more = cast ? { magical: castsMagic(cast.spell), plus, spell: true } : {};
      const best = pickOne(foes, (target) => worthOfBlow(battle, fighter, action, target, temper, more));
      return cast && cast.spell.objects !== 'target' ? best : orThing(battle, fighter, action, best, more);
    }
    case 'save': {
      const against = againstDeed(fighter, action);
      if (action.keg) return bestKeg(battle, fighter, temper);
      if (action.sharing) {
        const those = sharingWith(battle, fighter);
        return { worth: worthOfSaves(battle, fighter, action, those, action.dc, against, temper), aim: {} };
      }
      if (action.onto) return bestLanding(battle, fighter, { ...action, onto: action.onto }, temper);
      if (action.holds && fighter.holding) return NOTHING;
      if (action.area)
        return bestArea(battle, fighter, action.area, action, action.dc, against, temper, 0, action.choosy === true, {
          standing,
        });
      const gets = (one: Fighter): boolean =>
        feetBetween(battle.ground.grid, fighter, one) <= (action.range ?? 5) && hasLine(battle.ground, fighter, one);
      const within = battle.fighters.filter(
        (one) =>
          isPrey(battle, fighter, one, action) &&
          !isLoathTo(battle, fighter, one) &&
          isUpFor(one, action) &&
          (action.endsLaid !== undefined || gets(one)) &&
          takesHoldOf(battle, fighter, one, action)
      );
      if (action.throws) return bestFling(battle, fighter, { ...action, throws: action.throws }, within, temper);
      return pickSeveral(
        within,
        action.targets ?? 1,
        (one) =>
          worthOfSaves(battle, fighter, action, [one], action.dc, against, temper) -
          riskOfLosing(battle, fighter, one) -
          lossByDoingAnew(battle, fighter, action, one)
      );
    }
    case 'shift':
      return standing ? bestShift(battle, fighter, standing, temper) : NOTHING;
    case 'steer':
      return bestSteer(battle, fighter);
    case 'multi': {
      let worth = 0;
      let aim: Aim = {};
      let attacks = attacksLeftOf(battle, fighter);
      for (const step of use.steps ?? action.steps) {
        const times = likelyTimes(step);
        let best = NOTHING;
        let most = 0;
        let struck = times;
        let attacking = false;
        for (const name of step.of) {
          const found = deedNamed(battle, fighter, name);
          if (found?.kind === 'multi') continue;
          const uses: Use[] =
            !found || found.kind === 'spells'
              ? usesOf(battle, fighter, 'action').filter(
                  ({ action: { name: by }, cast }) =>
                    by === name && cast && (step.spells?.includes(cast.spell.id) ?? true)
                )
              : inEachMastery({ ...use, action: asStep(found, step) });
          for (const one of uses) {
            const looked = bestAim(battle, fighter, { ...one, steps: undefined }, temper);
            const often = timesLoaded(battle, one.action, times);
            if (looked.worth * often <= most) continue;
            best = looked;
            most = looked.worth * often;
            struck = often;
            attacking = makesAttack(one);
          }
        }
        const counted = attacking ? Math.min(struck, attacks) : struck;
        if (attacking) attacks -= counted;
        worth += best.worth * counted;
        if (!aim.targets && best.aim.targets) aim = best.aim;
      }
      return { worth: worth > 0 && leapAmong(fighter, action) ? worth + LEAPS_TOO : worth, aim };
    }
    case 'heal': {
      if (action.pooled) return bestFromPool(battle, fighter, action, curingBy(use));
      const amount = averageOf(action.dice ?? '1');
      const thrift = action.pouch ? amount * 0.15 : action.eats ? BERRY_KEPT : 0;
      const curing = curingBy(use);
      const lost = lostTo(battle, fighter, curing).filter((one) => mayBeGiven(battle, fighter, one, action));
      if (action.shared) return bestDivided(amount, thoseGiven(battle, fighter, action), () => 0, action.upToHalf);
      return pickOne(
        [...thoseGiven(battle, fighter, action), ...lost],
        (one) => worthOfHealing(one, amount) + worthOfCuring(battle, curing, one) - thrift
      );
    }
    case 'surge':
      return { worth: foes.some((one) => feetBetween(battle.ground.grid, fighter, one) <= 5) ? 12 : 0, aim: {} };
    case 'gives': {
      const { gives, still, range } = action;
      if (action.holds && fighter.holding) return NOTHING;
      if (action.through) return worthOfSharing(battle, fighter, action);
      if (still) return { worth: wantsAim(battle, fighter, temper) ? 3 : 0, aim: {} };
      if (gives && range !== undefined) {
        const whom = thoseGiven(battle, fighter, action).filter(
          (one) => isUp(one) && !one.effects.some(({ name }) => name === action.name)
        );
        return pickOne(foes.length > 0 ? whom : [], (one) =>
          worthOfGift(battle, gives, one, { foes, plus: 0, others: one !== fighter })
        );
      }
      if (gives?.rage) return { worth: worthOfRage(battle, fighter, gives.rage), aim: { targets: [fighter.id] } };
      if (fighter.effects.some(({ name, from }) => name === action.name && from === fighter.id)) return NOTHING;
      const own = worthOfOwnGift(battle, fighter, action);
      if (own !== undefined) return { worth: own, aim: { targets: [fighter.id] } };
      const vigour = foes.length > 0 ? worthOfVigour(battle, fighter, gives, temper) : 0;
      if (vigour > 0) return { worth: vigour, aim: { targets: [fighter.id] } };
      const beset = foes.some((one) => feetBetween(battle.ground.grid, one, fighter) <= 5);
      const has = action.gives?.conditions?.every((one) => hasCondition(fighter, one)) ?? false;
      return { worth: has || beset || foes.length === 0 ? 0 : 3, aim: { targets: [fighter.id] } };
    }
    case 'keeps': {
      const lender = action.of && fighter.effects.some(({ name }) => name === action.of) && lenderOf(battle, fighter);
      if (lender) return { worth: worthOfEyes(battle, fighter, lender, foes), aim: {} };
      return { worth: foes.length < 1 ? 0 : action.of === undefined ? 5 : WORTH_KEEPING_ON, aim: {} };
    }
    case 'ends': {
      if (action.bursts) return NOTHING;
      if (action.uproots) return { worth: worthOfUprooting(battle, fighter), aim: {} };
      if (turnsForm(action, fighter)) return NOTHING;
      const isAdrift = fighter.effects.some(({ name, boon }) => boon?.bodiless && action.ends?.includes(name));
      const freed = isAdrift && foes.length > 0 && !isBloodied(fighter) ? EMBODIED : 0;
      return { worth: foes.length > 0 ? Math.max(freed, worthOfLeavingShape(fighter, action)) : freed, aim: {} };
    }
    case 'calls':
      return { worth: worthOfCalling(battle, fighter, action), aim: {} };
    case 'trade':
      return { worth: use.trade ? worthOfTrade(fighter, use.trade) : 0, aim: {} };
    case 'search':
      return { worth: unfoundBy(battle, fighter).length > 0 ? 2 : 0, aim: {} };
    case 'ruins':
      return bestRuin(battle, fighter, action);
    case 'gnaws': {
      const [at] = edgesToEat(battle, fighter, action);
      const isShutOff = at !== undefined && preyOf(battle, fighter).length > 0 && wayToFoe(battle, fighter).length < 1;
      return isShutOff ? { worth: WORTH_EATING_THROUGH, aim: { at } } : NOTHING;
    }
    case 'goes': {
      if (action.goes?.tramples) return bestTrampling(battle, fighter, action, action.goes, temper);
      if (action.goes?.drops) return bestDrop(battle, fighter, action.goes);
      const at = use.as === 'legendary' ? bestGoing(battle, fighter, action.goes ?? {}) : undefined;
      return at === undefined ? NOTHING : { worth: WORTH_GOING, aim: { at } };
    }
    case 'step':
      return bestStep(battle, fighter, use, action, temper);
    case 'evokes':
      return { worth: WORTH_EVOKING, aim: {} };
    case 'unreads':
      return { worth: WORTH_SHUTTING_OUT, aim: {} };
    case 'bonds':
      return { worth: foes.length > 0 ? worthOfPactMade(fighter, action) : 0, aim: {} };
    case 'dodge':
      return { worth: worthOfDodging(battle, fighter, foes), aim: {} };
    case 'covers':
      return { worth: WORTH_OF_SIGHT * gainOfLitThing(battle, fighter, action), aim: {} };
    case 'charge':
      return bestWithCharge(battle, fighter, action);
    case 'crosses':
      return { worth: use.as === 'bonus' && !isEthereal(fighter) ? WORTH_GOING : 0, aim: {} };
    default:
      return NOTHING;
  }
}

/** What dodging with the bonus action is worth to one badly hurt with foes upon it, and it is worth nothing to another. */
const WORTH_DODGING = 5;

function worthOfDodging(battle: Battle, fighter: Fighter, foes: readonly Fighter[]): number {
  const isBeset = foes.some((one) => canAct(one) && feetBetween(battle.ground.grid, one, fighter) <= 5);
  return isBeset && isBloodied(fighter) && !fighter.dodging ? WORTH_DODGING : 0;
}

/** What keeping another out of one's mind is worth: something to do with nothing better at hand. */
const WORTH_SHUTTING_OUT = 0.5;

/** What it is worth to have one more of its own side see, or bear the light, than there would be otherwise. */
const WORTH_OF_SIGHT = 2;

/** What having a weapon a spell puts in one's hand back in it is worth with the bonus action. */
const WORTH_EVOKING = 3;

/** The weapon lying about that a fighter best ruins for good: that of the enemy who would miss it the most. */
function bestRuin(battle: Battle, fighter: Fighter, action: SmallAction): Looked {
  let best = NOTHING;
  for (const { who, name, at } of ruinablesOf(battle, fighter, action)) {
    const owner = foesOf(battle, fighter).find(({ id }) => id === who);
    if (!owner) continue;
    const worth = harmShareOf(owner, name) * DISARMED_FOR_GOOD * weightOf(owner);
    if (worth > best.worth) best = { worth, aim: { at } };
  }
  return best;
}

/** How much of what a fighter deals by its blows it deals by one of a name, from nought to one. */
function harmShareOf(fighter: Fighter, name: string): number {
  const all = (fighter.creature.actions ?? []).filter((one) => one.kind === 'attack');
  return harmOfBlow(fighter, name) / Math.max(1, ...all.map((one) => harmOfBlow(fighter, one.name)));
}

/** What eating a way through what shuts a fighter off from all its enemies is worth, where it strikes none of them. */
const WORTH_EATING_THROUGH = 1;

/** What going nearer an enemy is worth out of a fighter's own turn, there being nothing else it does as well. */
const WORTH_GOING = 1;

/** What having what one laid on others go on for another turn is worth, against whatever else there is to do. */
const WORTH_KEEPING_ON = 1;

/**
 * What it is worth to touch somebody to perceive through their senses, and whose are the best for it: only where spells
 * are cast from the space of that one too, as it takes the wits off one's own surroundings otherwise.
 */
function worthOfSharing(battle: Battle, fighter: Fighter, action: SmallAction): Looked {
  if (action.through !== 'spells' || lenderOf(battle, fighter)) return NOTHING;
  const foes = foesOf(battle, fighter).filter(isUp);
  const whom = thoseGiven(battle, fighter, action).filter(isUp);
  return pickOne(whom, (one) => worthOfEyes(battle, fighter, one, foes));
}

/** What a berry is worth to keep, which nobody eats for the one hit point alone while there is a fight on. */
const BERRY_KEPT = 1.3;

/** What each die of a fall comes to on the average. */
const FALL_DIE = 3.5;

/**
 * Where one that lets those it holds fall best does that: straight up from where it is, where any of them would be
 * harmed.
 */
function bestDrop(battle: Battle, fighter: Fighter, going: Going): Looked {
  if (!waysOff(battle, fighter, going).has(fighter.at)) return NOTHING;
  const up = Math.min(headroomOf(battle.ground, fighter), (fighter.up ?? 0) + feetToGo(battle, fighter, going));
  const harm = diceOfFall(up) * FALL_DIE;
  const held = battle.fighters.filter((one) => holdsOnTo(fighter, one) && !flies(one));
  const worth = held.reduce((sum, one) => sum + (one.side === fighter.side ? -harm : worthOfHarm(one, harm)), 0);
  return worth > 0 ? { worth, aim: { at: fighter.at } } : NOTHING;
}

function holdsOnTo({ id }: Fighter, one: Fighter): boolean {
  return one.effects.some(({ condition, from }) => condition === 'grappled' && from === id);
}

/** Where one that goes through others best goes, by what becomes of those it goes through on the way there. */
function bestTrampling(battle: Battle, fighter: Fighter, action: SmallAction, going: Going, temper: Temper): Looked {
  const { asks } = going.tramples ?? {};
  if (!asks) return NOTHING;
  const { grid } = battle.ground;
  const against = againstOf(asks, { name: action.name, origin: fighter }, fighter.id);
  const spaces = foesOf(battle, fighter)
    .concat(battle.fighters.filter((one) => one !== fighter && one.side === fighter.side && isUp(one)))
    .map((one) => ({
      cells: new Set(footprintOf(grid, one)),
      worth: worthOfSaves(battle, fighter, asks, [one], asks.dc ?? 10, against, temper),
    }));
  let best = NOTHING;
  for (const [at, way] of waysOff(battle, fighter, going)) {
    const over = way.slice(1).flatMap((cell) => footprintOf(grid, { at: cell, span: fighter.span }));
    const worth = spaces
      .filter(({ cells }) => over.some((cell) => cells.has(cell)))
      .reduce((sum, each) => sum + each.worth, 0);
    if (worth > best.worth) best = { worth, aim: { at } };
  }
  return best;
}

/** What it adds to a blow that the one striking it teleports as well. */
const LEAPS_TOO = 0.5;

/** How far off everybody is a fighter keeps from who has teleported away from them for its safety. */
const FAR_ENOUGH = 60;

/** The teleporting that is one of the steps of something made of several, where one is. */
function leapAmong(fighter: Fighter, action: CreatureAction): SmallAction | undefined {
  if (action.kind !== 'multi') return undefined;
  const names = action.steps.flatMap(({ of }) => of);
  return (fighter.creature.actions ?? []).find(
    (one): one is SmallAction => one.kind === 'step' && names.includes(one.name)
  );
}

/**
 * What a fighter teleports for, where that is not only to come nearer an enemy with a bonus action (see `instead`): to
 * leave behind what harms those about it there, to be out of reach once it has struck, or to come nearer an enemy out
 * of its own turn; or to send another of its side beside one.
 */
function bestStep(battle: Battle, fighter: Fighter, use: Use, action: SmallAction, temper: Temper): Looked {
  if (action.on === 'others') return bestSent(battle, fighter, action);
  if (action.anywhere) return bestFlight(battle, fighter, action);
  const isBeset = foesOf(battle, fighter).some((foe) => isUp(foe) && isBeside(battle, foe, fighter));
  if (action.opened) return bestBlink(battle, fighter, use, isBeset);
  const left = action.wake ? thoseAround(battle, fighter, action.wake.size) : [];
  const harm = (action.wake?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  const worth = left.reduce(
    (sum, one) => sum + sidedWorth(battle, fighter, one, isUp(one) ? worthOfHarm(one, harm) : 0, temper),
    0
  );
  if (worth > 0 || (use.pending && isBeset)) {
    const at = farthestStep(battle, fighter, action.distance ?? 30);
    return at === undefined ? NOTHING : { worth: Math.max(worth, WORTH_GOING), aim: { at } };
  }
  if (use.as !== 'legendary' || isBeset || worth < 0) return NOTHING;
  const aim = leapAim(battle, fighter, use);
  return aim ? { worth: WORTH_GOING, aim } : NOTHING;
}

/**
 * Where a fighter teleports to right after what it did, at no cost: away from the foes beside it, where it is hurt or
 * strikes no blows from near worth staying for, and toward the next of them where it does and has none beside it.
 */
function bestBlink(battle: Battle, fighter: Fighter, use: Use, isBeset: boolean): Looked {
  if ((fighter.spent.pending?.length ?? 0) > 0) return NOTHING;
  const strikes = (fighter.creature.actions ?? []).some((one) => one.kind === 'multi' && one.attackAction);
  if (isBeset && (!strikes || fighter.hp <= fighter.maxHp * FLEES_AT)) {
    const at = farthestStep(battle, fighter, use.action.kind === 'step' ? (use.action.distance ?? 30) : 30);
    return at === undefined ? NOTHING : { worth: WORTH_GOING, aim: { at } };
  }
  const aim = !isBeset && strikes ? leapAim(battle, fighter, use) : null;
  return aim ? { worth: WORTH_GOING, aim } : NOTHING;
}

/** The share of its hit points at or under which a fighter leaves the fight for anywhere else, where it may. */
const FLEES_AT = 1 / 3;

/**
 * Where a fighter that may go anywhere at once goes to: as far as there is from its enemies once it is hurt so much.
 */
function bestFlight(battle: Battle, fighter: Fighter, action: SmallAction): Looked {
  if (fighter.hp > fighter.maxHp * FLEES_AT) return NOTHING;
  const at = strideAway(battle, fighter, action);
  return at === undefined ? NOTHING : { worth: weightOf(fighter), aim: { at } };
}

function isBeside({ ground: { grid } }: Battle, one: Footing, other: Footing): boolean {
  return feetBetween(grid, one, other) <= FEET_A_CELL;
}

/** The cell a fighter may teleport to that is the farthest from its enemies, one of them still in sight from there. */
function farthestStep(battle: Battle, fighter: Fighter, feet: number, blindly = false): number | undefined {
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter).filter(isUp);
  let best: number | undefined;
  let most = 0;
  for (const at of battle.ground.cells.keys()) {
    if (!mayStepTo(battle, fighter, at, feet, blindly)) continue;
    const spot = spaceAt(battle.ground, fighter, at);
    const away = Math.min(FAR_ENOUGH, ...foes.map((foe) => feetBetween(grid, spot, foe)));
    const worth = away + (seesFoe(battle, spot, foes, Infinity) ? FEET_A_CELL : 0);
    if (worth <= most) continue;
    most = worth;
    best = at;
  }
  return best;
}

/** The one of its side a fighter may teleport beside an enemy who has none beside it, nor gets to one by walking. */
function bestSent(battle: Battle, fighter: Fighter, action: SmallAction): Looked {
  const foes = preyOf(battle, fighter).filter(isUp);
  const idle = battle.fighters.filter(
    (one) =>
      maySend(fighter, one, action) &&
      feetBetween(battle.ground.grid, fighter, one) <= (action.range ?? 0) &&
      !foes.some((foe) => feetBetween(battle.ground.grid, one, foe) <= speedOf(battle, one) + FEET_A_CELL)
  );
  for (const one of idle) {
    const at = [...battle.ground.cells.keys()].find(
      (cell) =>
        foes.some((foe) => isBeside(battle, { at: cell, span: one.span }, foe)) &&
        maySendTo(battle, fighter, one, action, cell)
    );
    if (at !== undefined) return { worth: WORTH_GOING, aim: { targets: [one.id], at } };
  }
  return NOTHING;
}

/**
 * What a fighter gives itself is worth to it that makes more of it in a fight at once, beset or not: attacks of its own
 * as a bonus action, this turn and the next, a size more with harder blows, and likenesses of itself for others to
 * strike at; nothing for what does none of that.
 */
function worthOfVigour(battle: Battle, fighter: Fighter, gives: BoonGiven | undefined, temper: Temper): number {
  const blows = (fighter.creature.actions ?? []).filter(
    (one): one is AttackAction => one.kind === 'attack' && gives?.quickBlows?.includes(one.name) === true
  );
  const harm = blows.map(
    (blow) => pickOne(preyOf(battle, fighter), (foe) => worthOfBlow(battle, fighter, blow, foe, temper)).worth
  );
  const quick = blows.length > 0 ? 1.5 + Math.max(...harm) * 1.8 : 0;
  return quick + (gives?.grows ? 5 : 0) + (gives?.phantasms ? worthOfPhantasms(battle, fighter, gives.phantasms) : 0);
}

/** How much of a blow a likeness of a fighter takes for it, on the average, before the fight is over. */
const TAKEN_FOR_IT = 0.75;

/**
 * What so many likenesses of a fighter spare it: a blow each, of the hardest its enemies strike from where they may.
 */
function worthOfPhantasms(battle: Battle, fighter: Fighter, count: number): number {
  const foes = foesOf(battle, fighter).filter(isUp);
  const hardest = foes.map((foe) =>
    Math.max(0, ...hitsOf(foe).map((hit) => averageHarm(battle, hit, foe, fighter, { magical: true })))
  );
  const each = hardest.reduce((sum, harm) => sum + harm, 0) / Math.max(1, hardest.length);
  return count * each * TAKEN_FOR_IT;
}

/** What each of the blows a fighter knows does where it hits. */
function hitsOf({ creature }: Fighter): HitEffect[] {
  return (creature.actions ?? []).flatMap((one) => (one.kind === 'attack' && one.hit ? [one.hit] : []));
}

/**
 * The cell something has a fighter go to at once from which the way still to go to an enemy is the shortest, and
 * shorter than from where it stands, the nearer an enemy the better where that is as short; none for one with an enemy
 * beside it already, or who gets no nearer so.
 */
function bestGoing(battle: Battle, fighter: Fighter, going: Going): number | undefined {
  const { grid } = battle.ground;
  const foes = preyOf(battle, fighter).filter(isUp);
  if (foes.some((foe) => isBeside(battle, foe, fighter))) return undefined;
  const ways = waysOff(battle, fighter, going);
  const goal = ways.size > 0 ? (wayToFoe(battle, fighter).at(-1) ?? besideFoe(battle, fighter)) : undefined;
  if (goal === undefined || goal === fighter.at) return undefined;
  const { feet } = standingAt(battle, fighter, goal, () => reachOfOwn(battle, fighter, Infinity, 0));
  const farFrom = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(grid, { at, span: fighter.span }, foe)));
  let best: number | undefined;
  let least = feet[fighter.at];
  let nearest = farFrom(fighter.at);
  for (const cell of ways.keys()) {
    const far = farFrom(cell);
    if (!(feet[cell] < least || (feet[cell] === least && far < nearest))) continue;
    best = cell;
    least = feet[cell];
    nearest = far;
  }
  return best;
}

/**
 * Where one that leaps onto others best comes down (see `LeapOnto`), from where it is and with the feet it has left.
 */
function bestLanding(
  battle: Battle,
  fighter: Fighter,
  action: SaveAction & { onto: LeapOnto },
  temper: Temper
): Looked {
  const against = againstDeed(fighter, action);
  const landOn = landingsOf(battle, fighter, action.onto);
  const cells = new Set(foesOf(battle, fighter).flatMap((foe) => (isUp(foe) ? cellsOver(battle, fighter, foe) : [])));
  let best = NOTHING;
  for (const at of cells) {
    if (!landOn(at)) continue;
    const those = sharingWith(battle, fighter, { at, up: fighter.up });
    const worth = worthOfSaves(battle, fighter, action, those, action.dc, against, temper);
    if (worth > best.worth) best = { worth, aim: { at } };
  }
  return best;
}

/** Works something out with a fighter having spent so many feet more of its moving. */
function afterWalking<T>(fighter: Fighter, feet: number, work: () => T): T {
  const { spent } = fighter;
  fighter.spent = { ...spent, feet: spent.feet + feet };
  const worked = work();
  fighter.spent = spent;
  return worked;
}

/**
 * What going into a rage is worth to a fighter with foes about: nothing where it could do nothing for the rage to go on
 * by, and so would be out of it as its turn ends (see `Raging.kept`). A frenzy is worth more to one that is not
 * exhausted yet and has as much as itself or more before it, and nothing to any other.
 */
function worthOfRage(battle: Battle, fighter: Fighter, { kept, frenzied }: Raging): number {
  const foes = foesOf(battle, fighter);
  const near = feetLeft(battle, fighter) + FEET_A_CELL;
  const reaches = foes.some((one) => feetBetween(battle.ground.grid, fighter, one) <= near);
  const fights = fighter.fought || (!fighter.spent.action && reaches);
  if (foes.length === 0 || (kept === 'attackOrHurt' && !fights)) return 0;
  if (!frenzied) return 8;
  return exhaustionOf(fighter) === 0 && foes.reduce((sum, { hp }) => sum + hp, 0) >= fighter.hp ? 10 : 0;
}

/** How many blows a mark laid on somebody is reckoned to tell on, as one chooses whether to lay it. */
const MARK_BLOWS = 3;

/** Whether a steady hand would tell: a target in reach already, and nothing yet to make it easy. */
function wantsAim(battle: Battle, fighter: Fighter, temper: Temper): boolean {
  if (fighter.spent.feet > 0 || fighter.spent.action) return false;
  const blows = (fighter.creature.actions ?? []).filter((one): one is AttackAction => one.kind === 'attack');
  return foesOf(battle, fighter).some((foe) =>
    blows.some((blow) => {
      const range = rangeOfBlow(blow, feetBetween(battle.ground.grid, fighter, foe));
      if (!range || modeOfBlow(battle, fighter, foe, range, { action: blow }) === 'advantage') return false;
      return worthOfBlow(battle, fighter, blow, foe, temper) > 0;
    })
  );
}

/** Those of its side an action of a fighter's heals, or gives something to, from where it stands: itself among them. */
function thoseGiven(battle: Battle, fighter: Fighter, action: SmallAction): Fighter[] {
  return [fighter, ...alliesToHelp(battle, fighter)].filter((one) => mayBeGiven(battle, fighter, one, action));
}

/** Those of a fighter's own whom something has fight for the other side, and whom what cures gives back to it. */
function lostTo(battle: Battle, fighter: Fighter, curing: Curing): Fighter[] {
  return battle.fighters.filter((one) => mayBeHelped(one) && givesBackTo(battle, fighter, curing, one));
}

/** Everybody of a fighter's side who may be healed, those lying down among them. */
function alliesToHelp(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter((one) => one.side === fighter.side && one.id !== fighter.id && mayBeHelped(one));
}

/** Whether somebody is there to be helped, up or lying down. */
function mayBeHelped(one: Fighter): boolean {
  return (isUp(one) || isDown(one)) && !one.idle;
}

/**
 * Whom a store of healing is best drawn on for (see `PooledHealing`), of those its touch reaches: the conditions it
 * can end that the one has, and, where healing the one is worth anything, the points the one is missing.
 */
function bestFromPool(battle: Battle, fighter: Fighter, action: SmallAction, curing: Curing): Looked {
  const lost = lostTo(battle, fighter, curing).filter((one) => mayBeGiven(battle, fighter, one, action));
  let best = NOTHING;
  for (const one of [...thoseGiven(battle, fighter, action), ...lost]) {
    const drawn = drawnFromPool(fighter, action, one, { cures: [...(action.pooled?.cures ?? [])] });
    const isGivenBack = drawn.over.some(({ sways }) => sways);
    if (lost.includes(one) && !isGivenBack) continue;
    const healing = worthOfHealing(one, drawn.amount);
    const eased =
      Math.max(0, ...drawn.cures.map((name) => GRAVITY[name === 'disease' ? 'poisoned' : name])) * weightOf(one) +
      (isGivenBack ? GIVEN_BACK * weightOf(one) : 0);
    const amount = healing > 0 ? drawn.amount : 0;
    if (healing + eased > best.worth) {
      best = { worth: healing + eased, aim: { targets: [one.id], amount, cures: drawn.cures } };
    }
  }
  return best;
}

function worthOfHealing(target: Fighter, amount: number): number {
  if (isPastHealing(target)) return 0;
  const missing = missingOf(target);
  if (missing < 1) return 0;
  if (isDown(target)) return 14 + Math.min(missing, amount);
  if (target.hp * 2 > target.maxHp) return 0;
  return Math.min(missing, amount) * (target.hp * 4 <= target.maxHp ? 1.3 : 0.8);
}

/**
 * What one called up is worth beside a creature for as long as a fight goes on: its hit points, and what it deals, of
 * the kinds it deals that as some foes take those.
 */
function worthBeside(creature: Creature, foes: readonly Fighter[]): number {
  const dealt = kindsDealtBy(creature.actions);
  const kinds = DAMAGE_KINDS.filter((kind) => dealt.includes(kind));
  const taken = foes.flatMap((foe) => kinds.map((kind) => takesAs(foe, kind, true)));
  const share = taken.length > 0 ? taken.reduce<number>((sum, one) => sum + one, 0) / taken.length : 1;
  return harmARound(creature) * share * SUMMON_ROUNDS * SUMMON_LANDS + creature.hp * 0.3;
}

/** What a cast does the most good put life into, and what that is worth (see `bestThings`). */
function lifeInThings(battle: Battle, fighter: Fighter, cast: SpellCast): Looked {
  const things = bestThings(battle, fighter, cast).map(({ cells }) => cells[0]);
  const little = animatedAt(battle, fighter, cast, things.length > 0 ? things : [fighter.at]).filter(
    ({ from }) => !from
  );
  const places = callingPlaces(
    battle,
    fighter,
    cast.spell,
    little.map(({ called }) => called)
  );
  const points = [...things, ...places];
  if (points.length < 1) return NOTHING;
  const chosen = animatedAt(battle, fighter, cast, points).slice(0, points.length);
  const worth = chosen.reduce((sum, { called }) => sum + worthBeside(called.creature, foesOf(battle, fighter)), 0);
  return { worth, aim: { at: points[0], points } };
}

function pickOne(targets: readonly Fighter[], worthOf: (target: Fighter) => number): Looked {
  let best = NOTHING;
  for (const target of targets) {
    const worth = worthOf(target);
    if (worth > best.worth) best = { worth, aim: { targets: [target.id] } };
  }
  return best;
}

/**
 * How so many shots of a spell are best shared out among some, by what so many of them at one are worth (see
 * `sharedBest`): aimed at each as often as it gets one, or at one alone that gets them all.
 */
function pickSharing(
  targets: readonly Fighter[],
  shots: number,
  worthOf: (target: Fighter) => (shots: number) => number
): Looked {
  const worths = new Map(targets.map((one) => [one.id, worthOf(one)]));
  const { worth, shares } = sharedBest(shots, [...worths.keys()], (id, count) => worths.get(id)?.(count) ?? 0);
  if (shares.size === 0) return NOTHING;
  return { worth, aim: { targets: shares.size > 1 ? aimedAs(shares) : [...shares.keys()] } };
}

/** How much more what a spell sends out is worth as it is cast than one blow of it, as it strikes again after that. */
const SENT_OUT = 2;

/** What having what a spell sent out come nearer the foes it strikes at none of now is worth. */
const SENT_NEARER = 0.5;

/**
 * Where what a spell sends out is best put, or sent on to, and whom it strikes there (see `isSent`): beside the one the
 * blow is worth most on, where the least cover is between them and the most others are near for the next; and what was
 * sent out and gets to nobody nearer the nearest foe.
 */
function bestSentOut(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  temper: Temper,
  standing?: StandingSpell
): Looked {
  const { spell } = cast;
  const { ground } = battle;
  const { may, mayAt } = sendingOut(battle, fighter, spell, standing);
  const action = attackOfSpell(fighter, cast);
  const more = {
    magical: castsMagic(spell),
    plus: spell.plusAbility ? cast.plus : 0,
    grazes: halvesOnMiss(fighter, spell),
    spell: true,
    bursts: cast.plus,
  };
  const foes = preyOf(battle, fighter).filter(
    (one) =>
      takesHoldOf(battle, fighter, one, spell) &&
      !isUnmoved(battle, one, fighter.id, { name: spell.id, level: cast.level })
  );
  const near = (space: Footing): number => foes.filter((one) => feetBetween(ground.grid, space, one) <= 5).length;
  const spaceFor = (one: Footing): Footing | undefined =>
    spacesToStrike(battle, one)
      .filter(may)
      .map((space) => ({ space, cover: coverAt(battle, space, one), others: near(space) }))
      .sort((a, b) => a.cover - b.cover || b.others - a.others)[0]?.space;
  let best = NOTHING;
  for (const one of foes) {
    const origin = spaceFor(one);
    const worth = origin ? worthOfBlow(battle, fighter, action, one, temper, { ...more, origin }) : 0;
    if (origin && worth > best.worth) best = { worth, aim: { at: origin.at, targets: [one.id] } };
  }
  if (!standing) best = { ...best, worth: best.worth * SENT_OUT };
  if (spell.objects === 'target') {
    best = orThing(battle, fighter, action, best, more, ({ spots }) =>
      spots.map(spaceFor).find((space) => space !== undefined)
    );
  }
  if (best.worth > 0 || standing?.at === undefined) return best;
  const feetToFoe = (at: number): number =>
    Math.min(...foes.filter(isUp).map((one) => feetBetween(ground.grid, { at, span: 1 }, { ...one, up: 0 })));
  const [nearest] = [...ground.cells.keys()]
    .filter((at) => feetToFoe(at) < feetToFoe(standing.at!) && mayAt(at))
    .sort((a, b) => feetToFoe(a) - feetToFoe(b));
  return nearest === undefined ? NOTHING : { worth: SENT_NEARER, aim: { at: nearest } };
}

/**
 * What an attack is best turned on: what it was found to be on somebody, or a thing that holds a friend, or the fighter
 * itself, fast (see `StruckThing`), or that a foe’s spell made, where breaking that is worth more: struck from where
 * the fighter stands, or from where `from` has it, which gets nowhere near one it has nothing for.
 */
function orThing(
  battle: Battle,
  fighter: Fighter,
  action: AttackAction,
  best: Looked,
  more: { magical?: boolean; plus?: number },
  from: (struck: StruckThing) => Footing | undefined = () => fighter
): Looked {
  let found = best;
  for (const struck of thingsAbout(battle)) {
    const origin = from(struck);
    const worth = origin ? worthOfBreaking(battle, fighter, action, struck, { ...more, origin }) : 0;
    if (worth > found.worth) found = { worth, aim: { targets: [struck.id] } };
  }
  return found;
}

/** The share of a caster’s fight the hand its spell made is taken to be. */
const MADE_HAND = 0.4;

/** What having the hand a foe's spell made be no more is worth, with what it keeps on whom it has hold of. */
function worthOfHand(battle: Battle, fighter: Fighter, { of: by = '' }: StruckThing): number {
  const maker = fighterOf(battle, by);
  if (!maker || maker.side === fighter.side) return 0;
  const [caught] = heldByHandOf(battle, by).filter((one) => one.side === fighter.side);
  return MADE_HAND * weightOf(maker) + (caught ? GRAVITY.grappled * weightOf(caught) : 0);
}

/** What dispelling magic is best turned on: what it was found to be, or the hand a foe's spell made, in reach of it. */
function orHand(battle: Battle, fighter: Fighter, cast: SpellCast, best: Looked): Looked {
  const { ground, standing } = battle;
  const range = rangeOfSpell(cast.spell);
  return thingsAbout(battle).reduce((found, struck) => {
    const made = standing.find((one) => one.hand && handIdOf(one.from) === struck.id);
    const [spot] = struck.spots;
    if (!made || feetBetween(ground.grid, fighter, spot) > range) return found;
    if (!hasLine(ground, fighter, spot, { spell: true })) return found;
    const worth = worthOfHand(battle, fighter, struck) * chanceToDispel(cast, made.level);
    return worth > found.worth ? { worth, aim: { targets: [struck.id] } } : found;
  }, best);
}

/**
 * What a blow at a thing is worth, by how much of it the blow breaks: the gravest it keeps on whom of its side it
 * holds, and for the hand a foe’s spell made a share of that one’s fight as well.
 */
function worthOfBreaking(
  battle: Battle,
  fighter: Fighter,
  action: AttackAction,
  struck: StruckThing,
  more: { magical?: boolean; plus?: number; origin?: Footing }
): number {
  if (thingOfId(struck.id)?.is === 'hand') {
    const { chance, harm } = outlookAtThing(battle, fighter, action, struck, more);
    return chance * Math.min(1, harm / struck.hp) * worthOfHand(battle, fighter, struck);
  }
  const held = struck.holds === undefined ? undefined : fighterOf(battle, struck.holds);
  if (!held || held.side !== fighter.side || !isUp(held)) return 0;
  const on = held.effects.find((one) => thingHolding(battle, held, one)?.id === struck.id);
  if (!on || fighterOf(battle, on.from)?.side === fighter.side) return 0;
  const tied = held.effects.filter((one) => one === on || (one.while && one.name === on.name && one.from === on.from));
  const grave = Math.max(0, ...tied.map(({ condition }) => (condition ? GRAVITY[condition] : 0)));
  const { chance, harm } = outlookAtThing(battle, fighter, action, struck, more);
  return chance * Math.min(1, harm / struck.hp) * grave * weightOf(held);
}

/**
 * The several something is best turned on at once, the best of them first: of those there are to begin from, each with
 * the best of the rest that may be taken with all taken before, the ones worth the most together.
 */
function pickSeveral(
  targets: readonly Fighter[],
  most: number,
  worthOf: (target: Fighter) => number,
  mayJoin: (one: Fighter, other: Fighter) => boolean = () => true
): Looked {
  const ranked = targets
    .map((target) => ({ target, worth: worthOf(target) }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth);
  let best = NOTHING;
  for (const first of ranked) {
    const taken = [first];
    for (const one of ranked) {
      if (taken.length >= most) break;
      if (one !== first && taken.every(({ target }) => mayJoin(target, one.target))) taken.push(one);
    }
    const worth = taken.reduce((sum, one) => sum + one.worth, 0);
    if (worth > best.worth) best = { worth, aim: { targets: taken.map(({ target }) => target.id) } };
  }
  return best;
}

/**
 * Whom a spell that goes on from the first it is cast at is best cast at: that one, and those of the ones it goes on to
 * from there it is worth the most on (see `Spell.branches`).
 */
function pickBranching(
  battle: Battle,
  spell: Spell,
  { firsts, further }: { firsts: readonly Fighter[]; further: readonly Fighter[] },
  most: number,
  worthOf: (target: Fighter) => number
): Looked {
  const ranked = further
    .map((target) => ({ target, worth: worthOf(target) }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth);
  let best = NOTHING;
  for (const target of firsts) {
    const rest = ranked.filter((one) => one.target !== target && mayBranch(battle, spell, target, one.target));
    const taken = [{ target, worth: worthOf(target) }, ...rest.slice(0, most - 1)];
    const worth = taken.reduce((sum, one) => sum + one.worth, 0);
    if (worth > best.worth) best = { worth, aim: { targets: taken.map((one) => one.target.id) } };
  }
  return best;
}

/**
 * Where an area is best put: for the saves it asks of those it catches there, the blasts it sets off, and what it is
 * worth to them besides, as on the later turns of a spell (`later`). It is put nowhere it catches no foe, or would
 * come on what is about. What a spell left is put out from where that lies (`standing`).
 */
function bestArea(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  asked: SaveAsked,
  dc: number,
  against: SaveAgainst,
  temper: Temper,
  plus: number,
  foesOnly: boolean,
  {
    standing,
    later,
    pick,
  }: { standing?: StandingSpell; later?: (caught: readonly Fighter[]) => number; pick?: AreaPick | null } = {}
): Looked {
  const { grid } = battle.ground;
  const foes = preyOf(battle, fighter);
  const { from, feet } = areaReachOf(battle, fighter, area, standing);
  const near = foes.filter((one) => feetBetween(grid, from, one) <= area.size + feet + 5);
  if (near.length === 0) return NOTHING;
  let best = NOTHING;
  for (const at of aimsOf(battle, fighter, area, near, standing)) {
    const { cells, caught: all } = caughtIn(battle, fighter, area, at, asked, foesOnly);
    const met = { ...against, from: originOf(area, fighter, at) };
    const worthOf = (one: Fighter): number => worthOfSaves(battle, fighter, asked, [one], dc, met, temper, plus);
    const caught = pick ? pickedIn(battle, fighter, pick, all, namedToPick(fighter, pick, all, worthOf)) : all;
    const blasts = isFiery(asked.fail) ? blastsFrom(battle, cells) : [];
    const struck = [...cells, ...blasts.flatMap((blast) => blast.cells)];
    if (!caught.some((one) => one.side !== fighter.side) || isAnyAboutOn(battle, struck)) continue;
    const own = worthOfSaves(battle, fighter, asked, caught, dc, met, temper, plus);
    const worth = own + worthOfBlasts(battle, fighter, blasts, temper) + (later?.(caught) ?? 0);
    if (worth > best.worth) best = { worth, aim: { at, targets: idsOf(caught), ...sparedOf(pick, all, caught) } };
  }
  return best;
}

/**
 * Where a spell that comes in several places is best put (see `placesChosen`): for the saves it asks of those it catches
 * at any of them, each once, and the blasts it sets off, where it would come on nobody about.
 */
function bestPlaces(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  area: EffectArea,
  temper: Temper,
  pick: AreaPick | null
): Looked {
  const { spell, level, dc } = cast;
  const { asked, against, plus } = savesOfCast(fighter, cast);
  const reach = (area.range ?? 0) + area.size * (spell.places?.most ?? 1);
  const near = preyOf(battle, fighter).filter((one) => feetBetween(battle.ground.grid, fighter, one) <= reach);
  if (near.length === 0) return NOTHING;
  const caughtAt = remembered((at: number) => caughtIn(battle, fighter, area, at, asked, sparesFriends(spell, area)));
  const worthAt = remembered((one: Fighter) =>
    worthOfSaves(battle, fighter, asked, [one], dc, { ...against, from: one }, temper, plus)
  );
  const takenAt = (points: readonly number[]): { all: Fighter[]; caught: Fighter[] } => {
    const all = [...new Set(points.flatMap((at) => caughtAt(at).caught))];
    return { all, caught: pick ? pickedIn(battle, fighter, pick, all, namedToPick(fighter, pick, all, worthAt)) : all };
  };
  const points = placesChosen(battle, fighter, spell, level, {
    aims: aimsOf(battle, fighter, area, near),
    worthOf: (at) => takenAt(at).caught.reduce((sum, one) => sum + worthAt(one), 0),
    isBarred: (at) => isAnyAboutOn(battle, caughtAt(at).cells),
  });
  if (points.length === 0) return NOTHING;
  const { cells, caught: all, placeOf } = caughtOver(battle, fighter, area, points, asked, sparesFriends(spell, area));
  const { caught } = takenAt(points);
  const own = caught.reduce((sum, one) => {
    const met = { ...against, from: originOf(area, fighter, placeOf(one)) };
    return sum + worthOfSaves(battle, fighter, asked, [one], dc, met, temper, plus);
  }, 0);
  const blasts = isFiery(asked.fail) ? blastsFrom(battle, cells) : [];
  if (
    isAnyAboutOn(
      battle,
      blasts.flatMap((blast) => blast.cells)
    )
  )
    return NOTHING;
  const worth = own + worthOfBlasts(battle, fighter, blasts, temper);
  return { worth, aim: { at: points[0], points, targets: idsOf(caught), ...sparedOf(pick, all, caught) } };
}

/** Where a spell that heals those of its caster's choice in an area is best put, and whom of its side it is cast on. */
function bestMending(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  area: EffectArea,
  ours: readonly Fighter[],
  worthOf: (one: Fighter) => number
): Looked {
  const { spell, level } = cast;
  const worths = new Map(ours.map((one) => [one, worthOf(one)]));
  const isWorthIt = (one: Fighter): boolean =>
    (worths.get(one) ?? 0) > 0 && !isUnmoved(battle, one, fighter.id, { name: spell.id, level }, true);
  const ailing = ours.filter(isWorthIt);
  let best = NOTHING;
  for (const at of aimsOf(battle, fighter, area, ailing)) {
    const { caught } = caughtIn(battle, fighter, area, at, spell, false);
    const taken = caught
      .filter((one) => ailing.includes(one))
      .sort((a, b) => worths.get(b)! - worths.get(a)!)
      .slice(0, scaled(fighter, cast).targets);
    const worth = taken.reduce((sum, one) => sum + worths.get(one)!, 0);
    if (worth > best.worth) best = { worth, aim: { at, targets: idsOf(taken) } };
  }
  return best;
}

/** Whom what divides so many hit points is best turned on, everybody it does anything for, and what each gets. */
function bestDivided(
  most: number,
  whom: readonly Fighter[],
  worthOfCure: (one: Fighter) => number,
  toHalf = false
): Looked {
  const ailing = whom.filter((one) => worthOfHealing(one, 1) > 0 || missingOf(one, toHalf) > 0 || worthOfCure(one) > 0);
  if (ailing.length === 0) return NOTHING;
  const shares = healingShared(most, ailing, undefined, toHalf);
  const worth = ailing.reduce((sum, one) => sum + worthOfHealing(one, shares.get(one.id)!) + worthOfCure(one), 0);
  return { worth, aim: { targets: idsOf(ailing), shares: ailing.map(({ id }) => shares.get(id)!) } };
}

/** Works something out once for each of what it is asked of. */
function remembered<K, V>(work: (of: K) => V): (of: K) => V {
  const known = new Map<K, V>();
  return (of) => {
    if (!known.has(of)) known.set(of, work(of));
    return known.get(of)!;
  };
}

/**
 * Where a spell that calms feelings frees the most of a caster's side from being charmed and frightened, which is what
 * one left to itself casts it for: a foe it has let them be is stirred up again by the first blow at any of them.
 */
function bestCalm(battle: Battle, fighter: Fighter, area: EffectArea, spell: Spell): Looked {
  const worthOf = (one: Fighter): number => {
    const upset = CALMED.filter((is) => hasCondition(one, is));
    return weightOf(one) * Math.max(0, ...upset.map((is) => GRAVITY[is]));
  };
  const ours = [fighter, ...friendsOf(battle, fighter)].filter((one) => worthOf(one) > 0);
  let best = NOTHING;
  for (const at of aimsOf(battle, fighter, area, ours)) {
    const caught = caughtIn(battle, fighter, area, at, spell, false).caught.filter((one) => ours.includes(one));
    const worth = caught.reduce((sum, one) => sum + worthOf(one), 0);
    if (worth > best.worth) best = { worth, aim: { at } };
  }
  return best;
}

/**
 * Those a caster would name to pick among those an area catches (see `pickedIn`): its foes, or its friends where it
 * helps them, those it is worth the most to take in first; or its friends, those it would harm the most first, to spare
 * them.
 */
function namedToPick(
  fighter: Fighter,
  pick: AreaPick,
  caught: readonly Fighter[],
  worthOf: (one: Fighter) => number
): Aim {
  const worths = new Map(caught.map((one) => [one, worthOf(one)]));
  const byWorth = [...caught].sort((a, b) => worths.get(b)! - worths.get(a)!);
  const helps = pick.helps === true;
  if (pick.by === 'choose') return { targets: idsOf(byWorth.filter((one) => (one.side === fighter.side) === helps)) };
  return { spared: idsOf(byWorth.reverse().filter((one) => one.side === fighter.side)) };
}

/** Those an area spares of those it catches, where its caster picks so many of those it spares. */
function sparedOf(pick: AreaPick | null | undefined, all: readonly Fighter[], caught: readonly Fighter[]): Aim {
  return pick?.by === 'spare' && pick.most !== undefined
    ? { spared: idsOf(all.filter((one) => !caught.includes(one))) }
    : {};
}

function idsOf(fighters: readonly Fighter[]): string[] {
  return fighters.map((one) => one.id);
}

/**
 * Those an area of a spell put at a cell, or at several, is cast on, as its caster would pick them for itself (see
 * `areaPickOf`), for a hand to begin from; null for a spell whose caster picks nobody.
 */
export function likeliestPicks(
  battle: Battle,
  fighter: Fighter,
  use: Pick<Use, 'cast' | 'standing'>,
  spots: readonly number[]
): string[] | null {
  const { cast } = use;
  const pick = areaPickOf(fighter, use);
  const area = cast && areaOfSpell(cast.spell, cast.level);
  if (!cast || !pick || !area) return null;
  const { asked, against, plus } = savesOfCast(fighter, cast);
  const temper = temperOf(fighter);
  const worthOf = (one: Fighter): number =>
    pick.helps ? missingOf(one) : worthOfSaves(battle, fighter, asked, [one], cast.dc, against, temper, plus);
  const { caught } = caughtOver(battle, fighter, area, spots, asked, false);
  return idsOf(pickedIn(battle, fighter, pick, caught, namedToPick(fighter, pick, caught, worthOf)));
}

/** What a spell cast asks a save of, by what the save is made against, and what its caster adds to its harm. */
function savesOfCast(fighter: Fighter, cast: SpellCast): { asked: SaveAsked; against: SaveAgainst; plus: number } {
  const { spell } = cast;
  const half = spell.half || isPotent(fighter, spell);
  const { fail, targets } = scaled(fighter, cast);
  const asked: SaveAsked = { ...spell, save: spell.save ?? 'dex', dc: cast.dc, fail, half };
  const from = {
    name: spell.id,
    spell: true,
    level: cast.level,
    ...(targets === 1 && !areaOfSpell(spell, cast.level) ? { alone: true as const } : {}),
    eased: spell.eased,
    ...contestOf(cast),
    origin: fighter,
  };
  const against = againstOf(asked, from, fighter.id);
  return { asked, against, plus: spell.plusAbility ? cast.plus : 0 };
}

/**
 * Where what a spell left is best moved to: for those it would lie over there instead of where it lies, and
 * the save of one it rolls into on the way.
 */
function bestShift(battle: Battle, fighter: Fighter, standing: StandingSpell, temper: Temper): Looked {
  const spell = battle.spellOf(standing.spell);
  const area = spell && areaOfSpell(spell, standing.level);
  if (spell?.stays?.grants === true && area) return bestHaven(battle, fighter, spell, area, standing);
  if (!spell?.save || !area || standing.centre === undefined) return NOTHING;
  const { level, dc, bonus, plus } = standing;
  const cast = { spell, known: { spell: spell.id }, level, dc, bonus, plus };
  const asked: SaveAsked = { ...spell, save: spell.save, dc, fail: scaled(fighter, cast).fail };
  const against = againstOf(asked, { name: spell.id, spell: true, level }, standing.from);
  const worthOf = (who: readonly Fighter[]): number =>
    worthInLight(fighter, cast, who, (those) => worthOfSaves(battle, fighter, asked, those, dc, against, temper));
  const spares = sparesFriends(spell, area);
  const caughtAt = (centre: number): Fighter[] => caughtIn(battle, fighter, area, centre, spell, spares).caught;
  const lies = caughtAt(standing.centre);
  const now = worthOf(lies);
  const isMet = (one: Fighter): boolean =>
    spell.stays?.meets === true && !lies.includes(one) && !standing.caught?.includes(one.id);
  const reach = shiftReachOf(battle, standing);
  let best = NOTHING;
  for (const cell of reach.cells) {
    const shifted = whereShifted(battle, standing, cell, reach);
    if (!shifted) continue;
    const there = caughtAt(shifted.end);
    const met = there.filter(isMet);
    const worth = worthOf(there) - now + worthOf(shifted.rammed ? [...met, shifted.rammed] : met);
    if (worth > best.worth) best = { worth, aim: { at: cell } };
  }
  return best;
}

/**
 * What an area is worth over some of those about it: what its save does to them, but for those of its caster's side
 * under a light that heals as well (see `Spell.orHeals`), who are worth what they get back by it.
 */
function worthInLight(
  fighter: Fighter,
  cast: SpellCast,
  who: readonly Fighter[],
  worthOf: (those: readonly Fighter[]) => number
): number {
  if (!cast.spell.orHeals) return worthOf(who);
  const amount = averageOf(lightHeals(fighter, cast)) + cast.plus;
  const [ours, theirs] = [true, false].map((own) => who.filter(({ side }) => (side === fighter.side) === own));
  return worthOf(theirs) + ours.reduce((sum, one) => sum + worthOfHealing(one, amount), 0);
}

/** Where a light that heals its caster's side and sears the rest is best put: over the hurt of the one and the other. */
function bestLight(battle: Battle, fighter: Fighter, cast: SpellCast, area: EffectArea, temper: Temper): Looked {
  const { asked, against, plus } = savesOfCast(fighter, cast);
  const { from, feet } = areaReachOf(battle, fighter, area);
  const those = [...preyOf(battle, fighter), fighter, ...alliesToHelp(battle, fighter)].filter(
    (one) => feetBetween(battle.ground.grid, from, one) <= area.size + feet
  );
  if (!those.some((one) => one.side !== fighter.side)) return NOTHING;
  let best = NOTHING;
  for (const at of aimsOf(battle, fighter, area, those)) {
    const { caught } = caughtIn(battle, fighter, area, at, cast.spell, false);
    const met = { ...against, from: originOf(area, fighter, at) };
    const worth = worthInLight(fighter, cast, caught, (foes) =>
      worthOfSaves(battle, fighter, asked, foes, cast.dc, met, temper, plus)
    );
    if (worth > best.worth) best = { worth, aim: { at, targets: idsOf(caught) } };
  }
  return best;
}

/**
 * Where an area that gives those of its caster's side something while they are in it is best put, or moved to from
 * where it lies: over as many of them as have the most good of it, who have it not by another of its kind.
 */
function bestHaven(battle: Battle, fighter: Fighter, spell: Spell, area: EffectArea, standing?: StandingSpell): Looked {
  const { ground } = battle;
  const ours = [fighter, ...friendsOf(battle, fighter)];
  const foes = foesOf(battle, fighter);
  const has = (one: Fighter): boolean => !standing && one.effects.some(({ name }) => name === spell.id);
  const worthAt = (at: number): number => {
    const cells = new Set(cellsOfArea(ground, area, fighter, at));
    return ours
      .filter((one) => !has(one) && footprintOf(ground.grid, one).some((cell) => cells.has(cell)))
      .reduce(
        (sum, one) => sum + worthOfGift(battle, spell.gives ?? {}, one, { foes, plus: 0, others: one !== fighter }),
        0
      );
  };
  const lies = standing?.centre === undefined ? 0 : worthAt(standing.centre);
  const within = standing ? new Set(shiftReachOf(battle, standing).cells) : undefined;
  const isInReach = (at: number): boolean =>
    within ? within.has(at) : feetBetween(ground.grid, fighter, { at, span: 1 }) <= rangeOfSpell(spell);
  let best = NOTHING;
  for (const at of foes.length > 0 ? aimsOf(battle, fighter, area, ours).filter(isInReach) : []) {
    const worth = worthAt(at) - lies;
    if (worth > best.worth) best = { worth, aim: { at } };
  }
  return best;
}

/**
 * The way best pointed for those a fighter's spell compels to move on their next turns (see `BoonGiven.compelled`),
 * of the eight there are to tell, and what it is worth: the cells its foes among them are taken farther from the
 * nearest of its side, all told. Nothing where no way takes them any farther.
 */
function bestSteer(battle: Battle, fighter: Fighter): Looked {
  const { grid } = battle.ground;
  const led = foesOf(battle, fighter).filter((foe) =>
    foe.effects.some((one) => one.boon?.compelled && one.from === fighter.id)
  );
  const side = [fighter, ...friendsOf(battle, fighter)];
  const nearest = (foe: Fighter, at: number): number =>
    Math.min(...side.map((one) => feetBetween(grid, { at, span: foe.span }, one)));
  const [col, row] = [fighter.at % grid.cols, Math.floor(fighter.at / grid.cols)];
  let best = NOTHING;
  for (let nth = 0; nth < COMPASS.length; nth++) {
    const [across, down] = [Math.round(Math.cos((nth * Math.PI) / 4)), Math.round(Math.sin((nth * Math.PI) / 4))];
    const [toCol, toRow] = [col + (across > 0 ? fighter.span : across), row + (down > 0 ? fighter.span : down)];
    if (toCol < 0 || toCol >= grid.cols || toRow < 0 || toRow >= grid.rows) continue;
    const at = toRow * grid.cols + toCol;
    const heading = headingTo(battle, fighter, at) ?? 0;
    const worth = led.reduce(
      (sum, foe) => sum + (nearest(foe, whereCompelled(battle, foe, heading)) - nearest(foe, foe.at)) / FEET_A_CELL,
      0
    );
    if (worth > best.worth) best = { worth, aim: { at } };
  }
  return best;
}

/** The keg of powder that is best lit from where a fighter stands. */
function bestKeg(battle: Battle, fighter: Fighter, temper: Temper): Looked {
  let best = NOTHING;
  for (const { from = -1 } of kegsInReach(battle, fighter)) {
    const blasts = blastsFrom(battle, [from]);
    const struck = blasts.flatMap(({ cells }) => cells);
    if (isAnyAboutOn(battle, struck)) continue;
    const worth = worthOfBlasts(battle, fighter, blasts, temper);
    if (worth > best.worth) best = { worth, aim: { at: from } };
  }
  return best;
}

/** What kegs of powder going up come to, for the one who has them do so. */
function worthOfBlasts(battle: Battle, fighter: Fighter, blasts: readonly Blast[], temper: Temper): number {
  return blasts.reduce((sum, blast) => {
    const asked = blastAsked(blast.keg);
    const against = againstOf(asked, { name: calledSnare(blast.keg.kind) }, undefined);
    return sum + worthOfSaves(battle, fighter, asked, caughtByBlast(battle, blast), asked.dc, against, temper);
  }, 0);
}

/** Whether somebody who is no part of the fight stands on one of some cells, whom an area would bring into it. */
function isAnyAboutOn({ ground, about = [] }: Battle, cells: readonly number[]): boolean {
  if (about.length < 1) return false;
  const within = new Set(cells);
  return about.some((one) => isUp(one) && footprintOf(ground.grid, one).some((cell) => within.has(cell)));
}

/**
 * Cells worth turning an area at: each enemy, half way between two of them, and beside them. What takes up a
 * space is put anywhere it would reach an enemy from, there being nobody where it stands.
 */
function aimsOf(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  foes: readonly Fighter[],
  standing?: StandingSpell
): number[] {
  const { grid } = battle.ground;
  if (area.shape === 'emanation' && !(area.range ?? 0)) return [fighter.at];
  const middles = foes.map((one) => ({
    col: (one.at % grid.cols) + Math.floor((one.span - 1) / 2),
    row: Math.floor(one.at / grid.cols) + Math.floor((one.span - 1) / 2),
  }));
  const found = new Set<number>();
  const add = (col: number, row: number): void => {
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return;
    found.add(row * grid.cols + col);
  };
  const thrown = isThrownArea(area);
  const around = Math.floor(area.size / FEET_A_CELL);
  const span = area.span ?? 1;
  middles.forEach((one, at) => {
    add(one.col, one.row);
    if (area.unoccupied) {
      for (let dy = 1 - span - around; dy <= around; dy++) {
        for (let dx = 1 - span - around; dx <= around; dx++) add(one.col + dx, one.row + dy);
      }
    } else if (thrown) {
      const off = Math.max(1, Math.floor((area.shape === 'wave' ? (area.width ?? 0) : area.size) / 10));
      for (const [dx, dy] of [
        [off, 0],
        [-off, 0],
        [0, off],
        [0, -off],
      ]) {
        add(one.col + dx, one.row + dy);
      }
    }
    for (const other of middles.slice(at + 1)) {
      add(Math.round((one.col + other.col) / 2), Math.round((one.row + other.row) / 2));
    }
  });
  if (!thrown) return [...found];
  return [...found].filter((cell) => mayPutAreaAt(battle, fighter, area, cell, standing));
}

/** How many rounds one called up is counted on to fight for, and how much of what it deals to land. */
const SUMMON_ROUNDS = 3;
const SUMMON_LANDS = 0.6;
/** How many rounds an enemy turned into something harmless is counted on to stay so. */
const SHAPE_ROUNDS = 2;

/** What going on with a spell somebody has spent turns on casting already is worth. */
const CHANTED_ON = 15;

/** What having a body again is worth to one that has none to fight with, and is not hurt badly. */
const EMBODIED = 5;

/**
 * What the hand a spell makes, or left `standing`, is best had do (see `bestOfHand`), which it is there to go on doing
 * once it is made.
 */
function bestByHand(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  foes: readonly Fighter[],
  temper: Temper,
  standing?: StandingSpell
): Looked {
  const { spell } = cast;
  const action = attackOfSpell(fighter, cast);
  const more = { magical: true, plus: spell.plusAbility ? cast.plus : 0, spell: true };
  const { asked, against } = savesOfCast(fighter, cast);
  const best = bestOfHand(
    battle,
    fighter,
    { as: 'action', action, cast, standing },
    {
      foes,
      weightOf,
      worthOfHarm,
      struck: (one, origin) => worthOfBlow(battle, fighter, action, one, temper, { ...more, origin }),
      asked: (one, origin) => {
        const from = { ...against, origin };
        const fails = 1 - chanceToSave(battle, one, asked.save, cast.dc, from);
        return { fails, worth: worthOfSaves(battle, fighter, asked, [one], cast.dc, from, temper) };
      },
      dealt: (one, effect, plus) => averageHarm(battle, effect, fighter, one, { magical: true, plus }),
    }
  );
  const whole = standing ? best : { ...best, worth: best.worth * LINGERS };
  if (spell.kind !== 'attack') return whole;
  return orThing(battle, fighter, action, whole, more, (struck) =>
    handFor(battle, fighter, { as: 'action', action, cast, standing }, struck)
  );
}

/** The best a spell comes to cast now, or what a spell already cast and left `standing` does as it comes again. */
function bestCast(battle: Battle, fighter: Fighter, cast: SpellCast, temper: Temper, standing?: StandingSpell): Looked {
  const { spell } = cast;
  const isHeldBack = fighter.holding && !isMidway(fighter, cast) && !holdsForNothing(battle, fighter);
  if ((spell.concentration && !standing && isHeldBack) || wouldWashAway(battle, fighter, spell)) return NOTHING;
  const { grid } = battle.ground;
  const size = scaled(fighter, cast);
  const range = rangeOfSpell(spell);
  const foes = preyOf(battle, fighter).filter(
    (one) =>
      takesHoldOf(battle, fighter, one, spell) &&
      !isPast(standing, one) &&
      !isUnmoved(battle, one, fighter.id, { name: spell.id, level: cast.level })
  );
  const inReach = (one: Fighter): boolean =>
    takesHoldOf(battle, fighter, one, spell) &&
    !isUnmoved(battle, one, fighter.id, { name: spell.id, level: cast.level }, true) &&
    feetBetween(grid, fighter, one) <= Math.max(5, range) &&
    hasLine(battle.ground, fighter, one, goingOfSpell(fighter, cast, feetBetween(grid, fighter, one)));
  const paid = cast.slot ?? cast.restores;
  const thrift = paid && homeOf(fighter) === 'party' ? paid * 1.6 : 0;
  const plus = spell.plusAbility ? cast.plus : 0;
  const sure = SURE_OF_CASTING[slowingOf(fighter, spell) ?? 'plain'];
  const thrifty = (looked: Looked): Looked => ({ ...looked, worth: looked.worth * sure - thrift });
  const curing = curingOf(spell, cast.level);
  const worthOfCure = (one: Fighter): number => worthOfCuring(battle, curing, one);
  if (spell.wearies) return NOTHING;
  if (spell.afterHit) return thrifty(worthAfterHit(battle, fighter, cast, temper));
  if (spell.hand) return thrifty(bestByHand(battle, fighter, cast, foes, temper, standing));
  if (isSent(spell)) return thrifty(bestSentOut(battle, fighter, cast, temper));
  switch (spell.kind) {
    case 'attack': {
      const arms = armsOnly(spell);
      if (arms && battle.standing.some((one) => one.from === fighter.id && one.spell === spell.id)) return NOTHING;
      const more = {
        magical: castsMagic(spell),
        plus,
        grazes: halvesOnMiss(fighter, spell),
        spell: true,
        bursts: cast.plus,
      };
      const blowAt = (one: Fighter): AttackAction => attackOfSpell(fighter, cast, feetBetween(grid, fighter, one));
      const odds = spell.leaps ? alikeOdds(size.hit.damage?.[0]?.dice ?? '') : 0;
      const leapWorth = (one: Fighter): number => {
        const leap = leapsFrom(battle, fighter, cast, one, temper).find(({ near }) => near);
        return leap ? outlookOf(battle, fighter, blowAt(one), one, more).chance * odds * leap.worth : 0;
      };
      const { burst } = size;
      const burstWorth = (one: Fighter): number => {
        const near = battle.fighters.filter(
          (other) => isUp(other) && feetBetween(grid, one, other) <= (burst?.area?.size ?? 0)
        );
        const { against } = savesOfCast(fighter, cast);
        return burst ? worthOfSaves(battle, fighter, burst, near, cast.dc, { ...against, from: one }, temper) : 0;
      };
      const onOne = (one: Fighter): number =>
        worthOfBlow(battle, fighter, blowAt(one), one, temper, more) +
        (odds > 0 ? leapWorth(one) : 0) +
        burstWorth(one);
      const rays = Math.min(size.rays, attacksLeftOf(battle, fighter));
      if (rays < 1) return thrifty(NOTHING);
      const best =
        rays > 1
          ? pickSharing(foes.filter(inReach), rays, (one) => {
              const { chance, harm } = outlookOf(battle, fighter, blowAt(one), one, more);
              const comes = (count: number): number =>
                worthOfShots(count, chance, (landed) => worthOfHarm(one, harm * landed));
              const once = comes(1);
              const each = once > 0 ? onOne(one) / once : 0;
              return (shots) => (each > 0 ? each * comes(shots) : 0);
            })
          : pickOne(foes.filter(inReach), onOne);
      const first = odds > 0 ? fighterOf(battle, best.aim.targets?.[0] ?? '') : undefined;
      const leaps = first ? leapsFrom(battle, fighter, cast, first, temper).map(({ who }) => who.id) : [];
      const aim = leaps.length > 0 ? { targets: [...(best.aim.targets ?? []), ...leaps] } : best.aim;
      const lasting = spell.stays?.spends ? 0.5 : spell.stays ? 2 : 1;
      const whole = { worth: best.worth * lasting, aim: arms ? {} : aim };
      if (arms || spell.objects !== 'target') return thrifty(whole);
      return thrifty(orThing(battle, fighter, attackOfSpell(fighter, cast), whole, more));
    }
    case 'darts': {
      const each = averageOf(spell.damage?.[0].dice ?? '1d4+1');
      return thrifty(
        pickSharing(foes.filter(inReach), size.darts, (one) => {
          const liking = likingFor(battle, fighter, one, temper);
          return (shots) => worthOfHarm(one, each * shots) * liking;
        })
      );
    }
    case 'save': {
      if (spell.charge?.inHand) return NOTHING;
      const { asked, against } = savesOfCast(fighter, cast);
      const area = areaOfSpell(spell, cast.level);
      const burnt = standing && spell.fail?.heats ? touchingHeat(battle, fighter, spell.id) : undefined;
      if (burnt)
        return { worth: worthOfSaves(battle, fighter, asked, [burnt], cast.dc, against, temper, plus), aim: {} };
      if (!area) {
        const lift = (one: Fighter) => movedBy(battle, fighter, cast, one);
        const fails = (one: Fighter): number => 1 - chanceToSave(battle, one, asked.save, cast.dc, against);
        const worthOn = (one: Fighter): number =>
          worthOfSaves(battle, fighter, asked, [one], cast.dc, against, temper, plus) +
          fails(one) * sidedWorth(battle, fighter, one, lift(one).worth, temper);
        const further = spell.branches
          ? preyOf(battle, fighter).filter((one) => takesHoldOf(battle, fighter, one, onward(spell)))
          : [];
        const best = spell.branches
          ? pickBranching(battle, spell, { firsts: foes.filter(inReach), further }, size.targets, worthOn)
          : pickSeveral(foes.filter(inReach), size.targets, worthOn, (one, other) =>
              mayShare(battle, spell, one, other)
            );
        const { welcome, fail } = spell;
        if (welcome && fail?.gives) {
          const lent = { ...cast, spell: { ...spell, on: 'ally' as const, gives: fail.gives } };
          const gift = bestGift(battle, fighter, lent, size.targets, inReach);
          if (gift.worth > best.worth) return thrifty(gift);
        }
        const first = fighterOf(battle, best.aim.targets?.[0] ?? '');
        const to = first && lift(first).to;
        return thrifty(to ? { ...best, aim: { ...best.aim, ...to } } : best);
      }
      if (spell.fail?.calms) return thrifty(bestCalm(battle, fighter, area, spell));
      const pick = areaPickOf(fighter, { cast });
      const later =
        spell.stages &&
        ((caught: readonly Fighter[]) => worthOfStages(battle, fighter, spell, caught, cast.dc, temper));
      if (asksOnlyWhoComes(spell)) return NOTHING;
      if (spell.orHeals) {
        const best = bestLight(battle, fighter, cast, area, temper);
        return thrifty({ ...best, worth: best.worth * LINGERS });
      }
      const foesOnly = goesByFoes(spell, area);
      const best = spell.places
        ? bestPlaces(battle, fighter, cast, area, temper, pick)
        : bestArea(battle, fighter, area, asked, cast.dc, against, temper, plus, foesOnly, { later, pick });
      return thrifty({ ...best, worth: best.worth * (spell.stays && !spell.stages ? LINGERS : 1) });
    }
    case 'heal': {
      const amount = averageOf(size.dice ?? '1d8') + plus;
      const ours = [fighter, ...alliesToHelp(battle, fighter)];
      const worthOf = (one: Fighter): number => worthOfHealing(one, amount) + worthOfCure(one);
      const area = areaOfSpell(spell, cast.level);
      if (area) return thrifty(bestMending(battle, fighter, cast, area, ours, worthOf));
      const whom = ours.filter((one) => one === fighter || inReach(one));
      if (spell.divided) return thrifty(bestDivided(amount, whom, worthOfCure));
      return thrifty(pickSeveral(whom, size.targets, worthOf));
    }
    case 'gives': {
      if (spell.toggles) return worthOfTaking(battle, fighter, cast);
      if (!spell.stays?.grants) {
        const gift = bestGift(battle, fighter, cast, size.targets, inReach, { worthOfCure, standing });
        const later = worthOfAfter(battle, fighter, cast) + worthOfAura(battle, fighter, cast, temper);
        return thrifty({ ...gift, worth: gift.worth + later });
      }
      const inArea = (one: Fighter): boolean => feetBetween(grid, fighter, one) <= (spell.area?.size ?? 0);
      return thrifty({ ...bestGift(battle, fighter, cast, Infinity, inArea), aim: {} });
    }
    case 'mark': {
      const { marked = [], checksBadly = [] } = spell.gives ?? {};
      const each = marked.reduce((sum, roll) => sum + averageOf(roll.dice), 0);
      const onto = (one: Fighter): number =>
        each * MARK_BLOWS + (Array.isArray(checksBadly) ? worthOfDulling(battle, one, checksBadly) : 0);
      return thrifty(
        pickOne(foes.filter(inReach), (one) =>
          one.hp > each * 2 ? onto(one) * likingFor(battle, fighter, one, temper) : 0
        )
      );
    }
    case 'raise': {
      const lost = battle.fighters.filter(
        (one) => one.side === fighter.side && raises(battle, spell, one) && inReach(one)
      );
      return lost[0] ? { worth: 30, aim: { targets: [lost[0].id] } } : NOTHING;
    }
    case 'steady': {
      const dying = alliesToHelp(battle, fighter).find((one) => isDown(one) && !one.steady && inReach(one));
      return dying ? { worth: 6 + (dying.failed ?? 0) * 3, aim: { targets: [dying.id] } } : NOTHING;
    }
    case 'dispel': {
      const isShut = (one: Fighter): boolean =>
        !spell.dispelsOne &&
        sphereDispelled(battle, fighter, one) !== undefined &&
        feetBetween(grid, fighter, one) <= range &&
        hasLine(groundUnshut(battle, one), fighter, one, { spell: true });
      const best = pickOne(
        battle.fighters.filter((one) => !one.dead && !one.gone && (one === fighter || inReach(one) || isShut(one))),
        (one) =>
          isShut(one) ? worthOfUnshutting(battle, fighter, cast, one) : worthOfDispel(battle, fighter, cast, one)
      );
      return thrifty(spell.dispelsOne ? best : orHand(battle, fighter, cast, best));
    }
    case 'cure': {
      const ours = [fighter, ...friendsOf(battle, fighter), ...lostTo(battle, fighter, curing)];
      const sick = ours.filter((one) => one === fighter || inReach(one));
      return thrifty(pickOne(sick, worthOfCure));
    }
    case 'sleep': {
      const area = areaOfSpell(spell);
      if (!area) return NOTHING;
      let best = NOTHING;
      const near = foes.filter((one) => feetBetween(grid, fighter, one) <= range + area.size);
      const lost = 0.9 * GRAVITY[laidByPool(spell).is];
      for (const at of aimsOf(battle, fighter, area, near)) {
        const { caught } = caughtIn(battle, fighter, area, at, {}, false);
        const taken = takenByPool(battle, fighter, spell, cast.level, caught, averageOf(size.dice ?? '5d8'));
        const worth = taken.reduce(
          (sum, one) => sum + weightOf(one) * lost * (one.side === fighter.side ? -4 / 3 : 1),
          0
        );
        if (worth > best.worth) best = { worth, aim: { at } };
      }
      return thrifty(best);
    }
    case 'unmake': {
      const aimed = bestUnmaking(battle, fighter, spell, weightOf);
      return aimed ? thrifty({ worth: aimed.worth, aim: { at: aimed.at } }) : NOTHING;
    }
    case 'shell': {
      const whom = foes.filter((one) => !isShutIn(battle.ground, one));
      const spot = bestPrison(battle, fighter, spell, whom, weightOf);
      if (spell.shell?.feet !== undefined) return spot ? thrifty({ ...spot, aim: { at: spot.at } }) : NOTHING;
      const { asked, against } = savesOfCast(fighter, cast);
      return thrifty(
        pickOne(
          whom.filter(inReach),
          (one) =>
            worthOfShutting(one, weightOf(one), false) * (1 - chanceToSave(battle, one, asked.save, cast.dc, against))
        )
      );
    }
    case 'summon': {
      const { idle, block, mostAtOnce, familiar, copies, tame, renews } = spell.summon ?? {};
      if (
        renews ||
        familiar ||
        copies ||
        tame ||
        foes.length === 0 ||
        (mostAtOnce === undefined && hasCalled(battle, fighter, spell.id))
      )
        return NOTHING;
      if (animates(spell)) return thrifty(lifeInThings(battle, fighter, cast));
      const called = calledBy(battle, fighter, cast);
      const from = risingFrom(battle, fighter, spell)?.map((one) => one.at);
      const points = isPlaced(battle, fighter, spell)
        ? callingPlaces(battle, fighter, spell, called)
        : roomFor(battle, fighter, called, from ?? fighter.at);
      if (spell.summon?.hostile) return NOTHING;
      if (points.length === 0 || (idle && !isLasher({ called: { id: block ?? '' } }))) return NOTHING;
      const each = worthBeside(called[0].creature, foes);
      const to = from ? from.slice(0, points.length) : points;
      return thrifty({ worth: each * points.length, aim: { at: to[0], points: to } });
    }
    case 'shape': {
      const asked = spell.shape;
      if (!asked) return NOTHING;
      const hurtOnes = [fighter, ...friendsOf(battle, fighter).filter(inReach)].filter(
        (one) => one.hp * 2 <= one.maxHp || (asked.on === 'self' && one === fighter)
      );
      const whom =
        asked.on === 'self' ? hurtOnes.filter((one) => one === fighter) : [...hurtOnes, ...foes.filter(inReach)];
      return thrifty(
        pickSeveral(
          asked.on === 'allies' ? whom.filter((one) => one.side === fighter.side) : whom,
          size.targets,
          (one) => {
            const worth = worthOfShape(battle, fighter, cast, one);
            if (one.side === fighter.side) return worth;
            const against = { name: spell.id, by: fighter.id, spell: true, grave: true };
            const fails = 1 - chanceToSave(battle, one, spell.save ?? 'wis', cast.dc, against);
            return worth * SHAPE_ROUNDS * fails;
          }
        )
      );
    }
    case 'word':
      return pickOne(foes.filter(inReach), (one) => worthOfPowerWord(battle, fighter, spell, one));
    case 'light':
      return spell.dark && spell.on === 'self' ? thrifty(worthOfCloak(battle, fighter, spell)) : NOTHING;
    case 'wall': {
      const { asked, against } = savesOfCast(fighter, cast);
      const caught = (cut: readonly Fighter[]): number =>
        spell.save ? worthOfSaves(battle, fighter, asked, cut, cast.dc, against, temper, plus) : 0;
      if (spell.notSpell && spell.wall?.form === 'straight') {
        const found = bestWallThrough(battle, fighter, spell, foes, caught);
        return found ? thrifty({ worth: found.worth, aim: { wall: { points: found.points } } }) : NOTHING;
      }
      const found = bestWall(battle, fighter, spell, {
        foes,
        weightOf,
        caught: (one) => caught([one]),
        later: (one) => worthInWall(battle, fighter, cast, one, temper),
        blinded: (one) => worthOfGlare(battle, fighter, cast, one, temper),
        breaksIn: (one) => turnsToBreakOut(battle, one, spell),
      });
      return found ? thrifty({ worth: found.worth, aim: { wall: found.laid } }) : NOTHING;
    }
    case 'works': {
      const does = spell.works?.does;
      const area = areaOfSpell(spell, cast.level);
      if (!area || (does !== 'rains' && does !== 'dries')) return NOTHING;
      const { worth, at } = bestWater(battle, fighter, spell, does, area);
      return at === undefined ? NOTHING : thrifty({ worth, aim: { at } });
    }
    case 'zone': {
      if (spell.releases) return bestRelease(battle, fighter, cast, temper);
      if (spell.ladders) return bestLadder(battle, fighter, cast);
      const area = areaOfSpell(spell, cast.level);
      if (!area || (spell.tide && standing)) return NOTHING;
      if (spell.circle || spell.forbids)
        return isMidway(fighter, cast) ? { worth: CHANTED_ON, aim: { at: fighter.at } } : NOTHING;
      if (isWard(spell)) {
        const cells = [...footprintOf(grid, fighter), ...cellsOfArea(battle.ground, area, fighter, fighter.at)];
        return thrifty({ worth: worthOfWard({ battle, fighter, spell, cells: new Set(cells) }), aim: {} });
      }
      if (spell.stays?.grants === true) return thrifty(bestHaven(battle, fighter, spell, area));
      const inRange = foes.filter((one) => feetBetween(grid, fighter, one) <= range + (area.size ?? 0));
      const near = spell.illusory === 'image' ? [fighter, ...foes] : inRange;
      if (near.length === 0) return NOTHING;
      if (spell.tide) return thrifty(bestTide(battle, fighter, cast, area, near));
      let best = NOTHING;
      for (const at of aimsOf(battle, fighter, area, near)) {
        const cells = new Set(cellsOfArea(battle.ground, area, fighter, at));
        const worth = worthOfZone({ battle, fighter, spell, cells, dc: cast.dc });
        if (worth > best.worth) best = { worth, aim: { at } };
      }
      return thrifty(best);
    }
    default:
      return NOTHING;
  }
}

/** The best place for a spell that rules water, and how large its area is best and how high the water is to rise. */
function bestTide(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  area: EffectArea,
  near: readonly Fighter[]
): Looked {
  let best = NOTHING;
  for (const at of aimsOf(battle, fighter, reachOfTide(cast.spell, area), near)) {
    for (const water of waterThoughtOf(cast.spell)) {
      const spell = ruledSpell(cast.spell, water);
      const over = areaOfSpell(spell, cast.level) ?? area;
      const worth = worthOfTide(battle, fighter, { ...cast, spell, water }, over, at);
      if (worth > best.worth) best = { worth, aim: { at, water } };
    }
  }
  return best;
}

/**
 * What having somebody in the wall of a spell later is worth, or in what burns beside it: the save it asks of them
 * then, or the harm it does with none.
 */
function worthInWall(battle: Battle, fighter: Fighter, cast: SpellCast, target: Fighter, temper: Temper): number {
  const { spell, level, dc } = cast;
  if (!spell.stays) return 0;
  const fail = harmOfArea(fighter, spell, level) ?? {};
  const save = spell.stays.save ?? spell.save;
  if (save === undefined) return 0;
  if (save === 'none') {
    if (!isUp(target)) return fail.damage?.length ? -costOfDying(fighter, target) : 0;
    const harm = averageHarm(battle, fail, fighter, target, { magical: true });
    return sidedWorth(battle, fighter, target, worthOfHarm(target, harm), temper);
  }
  const { asked, against } = savesOfCast(fighter, cast);
  return worthOfSaves(battle, fighter, { ...asked, save, fail }, [target], dc, against, temper);
}

/** What having somebody near a wall that blinds those who see it is worth. */
function worthOfGlare(battle: Battle, fighter: Fighter, cast: SpellCast, target: Fighter, temper: Temper): number {
  const glare = cast.spell.wall?.blinds;
  if (!glare || hasCondition(target, 'blinded')) return 0;
  const { asked, against } = savesOfCast(fighter, cast);
  const fail: HitEffect = { conditions: [{ is: 'blinded', until: glare.until }] };
  const blinded: SaveAsked = { ...asked, save: glare.save, fail, half: false };
  return worthOfSaves(battle, fighter, blinded, [target], cast.dc, against, temper);
}

/**
 * How many of its turns a creature is taken to need to break a section of the wall of a spell, or to get by under it
 * through the ground where that is no globe; endless where it never does.
 */
function turnsToBreakOut(battle: Battle, one: Fighter, { wall }: Spell): number {
  if (wall?.form !== 'globe' && goesUnder(battle, one)) return 1;
  if (!wall?.sections) return Infinity;
  const { ac, hp } = wall.sections;
  return turnsToBreak(battle, one, { id: '', spots: [one], hp, ac, takes: wall, isPlain: wall.plain === true });
}

/**
 * What a weapon let go of to strike by itself is worth (see `Spell.releases`): its blow at the best of those it gets
 * to, where its owner gets to none of them itself in its turn; nothing where it does, being better off with it in hand.
 */
function bestRelease(battle: Battle, fighter: Fighter, cast: SpellCast, temper: Temper): Looked {
  const foes = preyOf(battle, fighter).filter(isUp);
  const feet = (one: Fighter): number => feetBetween(battle.ground.grid, fighter, one);
  if (foes.some((one) => feet(one) <= speedOf(battle, fighter) + FEET_A_CELL)) return NOTHING;
  const reach = (cast.spell.stays?.speed ?? 0) + FEET_A_CELL;
  const blow = { ...attackOfSpell(fighter, cast), reach: 1000 };
  const best = pickOne(foes, (one) =>
    feet(one) <= reach ? worthOfBlow(battle, fighter, blow, one, temper, { magical: true }) : 0
  );
  return best.worth > 0 ? { worth: best.worth * SUMMON_ROUNDS, aim: {} } : NOTHING;
}

/**
 * Whether what a spell leaves asks its save of those alone who go into it, so that nobody it is put over is asked it.
 */
function asksOnlyWhoComes({ stays }: Spell): boolean {
  return (
    stays?.quiet === true && !stays.moving && !stays.moves?.rolls && (stays.on ?? []).every((at) => at === 'enter')
  );
}

/** The worth to a creature of each one near a darkness about it that cannot see in it. */
const UNSEEING_WORTH = 3;

/** How near a foe is to be for a darkness about one to matter against it, in feet. */
const CLOAK_REACH = 60;

/**
 * What a darkness about a creature is worth to it, where it sees in it itself: something for each foe near that does
 * not, as it strikes them unseen and they strike at it so, less as much for each of its side in it that does not.
 */
function worthOfCloak(battle: Battle, fighter: Fighter, spell: Spell): Looked {
  const { grid } = battle.ground;
  const size = spell.area?.size ?? 0;
  if (!seesInDark(fighter, size)) return NOTHING;
  const blind = (one: Fighter): boolean => !seesInDark(one, FEET_A_CELL);
  const foes = foesOf(battle, fighter).filter((one) => feetBetween(grid, fighter, one) <= CLOAK_REACH && blind(one));
  const friends = friendsOf(battle, fighter).filter((one) => feetBetween(grid, fighter, one) <= size && blind(one));
  const worth = (foes.length - friends.length) * UNSEEING_WORTH;
  return worth > 0 ? { worth, aim: {} } : NOTHING;
}

/** Whether a creature sees so far in magical darkness: by blindsight, by truesight, or as devils do. */
function seesInDark(one: Fighter, feet: number): boolean {
  const { blindsight = 0, truesight = 0, darkSight = 0 } = sensesOf(one);
  return Math.max(blindsight, truesight, darkSight) >= feet;
}

/** Whether a boon would end a condition somebody is under now, or have them slip out of what holds them. */
function freesFrom(battle: Battle, one: Fighter, gift: BoonGiven): boolean {
  const slips = slipsOutOf(battle, { ...one, effects: [...one.effects, { name: '', from: one.id, boon: gift }] });
  const ends = (condition: ConditionName, on: EffectOn): boolean =>
    gift.proofAgainst?.includes(condition) === true ||
    (gift.unbound !== undefined && isUnboundBy(battle, condition, on));
  return slips.length > 0 || one.effects.some((on) => on.condition !== undefined && ends(on.condition, on));
}

/** How much more an area that stays is worth than it is as it is cast, for the turns it goes on asking. */
const LINGERS = 1.7;

/**
 * How many turns of its own what a spell does on its caster's later turns is reckoned over: fights are seldom longer.
 */
const STAGES_RECKONED = 5;

/**
 * What a spell that does something on its caster's later turns is worth for that, each of its turns a fight is
 * reckoned to go on for counted once, to those its area catches: to all of them, friends counting against it, or to
 * the foes its caster would pick, the best of them.
 */
function worthOfStages(
  battle: Battle,
  fighter: Fighter,
  spell: Spell,
  caught: readonly Fighter[],
  dc: number,
  temper: Temper
): number {
  let worth = 0;
  for (let turn = 2; turn <= STAGES_RECKONED; turn++) {
    const stage = stageOn(spell, turn);
    if (!stage) continue;
    const harm = (stage.fail.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
    const asked = stage.save && { save: stage.save, dc, fail: stage.fail, half: stage.half };
    const against = asked && againstOf(asked, { name: spell.id, spell: true }, fighter.id);
    const each = (one: Fighter): number =>
      asked && against
        ? worthOfSaves(battle, fighter, asked, [one], dc, against, temper)
        : sidedWorth(battle, fighter, one, worthOfHarm(one, harm), temper);
    const whom = caught.filter((one) => isUp(one) && (stage.picks === undefined || one.side !== fighter.side));
    const worths = whom.map(each).sort((a, b) => b - a);
    worth += worths.slice(0, stage.picks ?? worths.length).reduce((sum, one) => sum + one, 0);
  }
  return worth;
}

/**
 * What an area a spell keeps about its caster is worth for what it deals the foes in it as their turns start, over
 * the turns it lasts: nothing while the caster has one of it about it already.
 */
function worthOfAura(battle: Battle, fighter: Fighter, { spell, dc }: SpellCast, temper: Temper): number {
  const { fail, save } = spell.stays ?? {};
  const harm = (fail?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
  const feet = spell.area?.shape === 'emanation' ? spell.area.size : 0;
  const kept = battle.standing.some((one) => one.from === fighter.id && one.spell === spell.id);
  if (feet === 0 || kept) return 0;
  const near = foesOf(battle, fighter).filter((one) => feetBetween(battle.ground.grid, fighter, one) <= feet);
  const dealt = near.reduce((sum, one) => sum + worthOfHarm(one, harm) * likingFor(battle, fighter, one, temper), 0);
  if (!fail?.conditions || !save || save === 'none') return dealt * LINGERS;
  const against = { name: spell.id, by: fighter.id, ...magicOf(spell) };
  const laid = near
    .filter((one) => !isInured(one, spell.id, fighter))
    .map((one) => (1 - chanceToSave(battle, one, save, dc, against)) * worthOfEffect(battle, fail, fighter, one));
  return dealt * LINGERS + laid.reduce((sum, one) => sum + one, 0);
}

/** What having every blow at one struck at a disadvantage is worth. */
const FOILED = 7;

/** What one more of its side having the good of its leading is worth to one who leads. */
const LED = 3;

/** What doing something on a later turn counts for as it is made ready, out of what it is worth done at once. */
const TO_COME = 0.5;

/**
 * What what a spell lets its caster do by it on a later turn is worth as it is cast (see `Spell.after`): the best that
 * comes to against any foe a walk away; nothing while the caster is under it already.
 */
function worthOfAfter(battle: Battle, fighter: Fighter, cast: SpellCast): number {
  const { spell, dc } = cast;
  if (!spell.after || fighter.effects.some((one) => one.name === spell.id && one.from === fighter.id)) return 0;
  const feet = speedOf(battle, fighter);
  const near = foesOf(battle, fighter).filter((foe) => feetBetween(battle.ground.grid, fighter, foe) <= feet + 5);
  const worths = spell.after.flatMap(({ id }) => {
    const later = spellInWay(spell, id);
    const { fail, save } = later;
    if (!fail || !save) return [];
    const against = { name: spell.id, by: fighter.id, spell: true };
    return near
      .filter((foe) => takesHoldOf(battle, fighter, foe, later))
      .map((foe) => (1 - chanceToSave(battle, foe, save, dc, against)) * worthOfEffect(battle, fail, fighter, foe));
  });
  return Math.max(0, ...worths) * TO_COME;
}

/**
 * What taking out what a fighter has put away is worth, the blows struck with it there again, or lighting a weapon it
 * holds, those dealing the more; nothing for what is done with it while it is out, putting it away or making its light
 * wider or narrower, and none for its light alone.
 */
function worthOfTaking(battle: Battle, fighter: Fighter, { spell, plus, level }: SpellCast): Looked {
  const isOut = fighter.effects.some((one) => one.name === spell.id && one.from === fighter.id);
  if (spell.imbues?.form) return { worth: TAKEN_OUT_WORTH, aim: {} };
  if (isOut) return NOTHING;
  const worth = spell.imbues
    ? worthOfFilling(battle, fighter, spell, { caster: fighter, plus, level })
    : TAKEN_OUT_WORTH;
  return worth > 0 ? { worth, aim: {} } : NOTHING;
}

/** What taking out what is struck with is worth. */
const TAKEN_OUT_WORTH = 5;

/** How many turns a creature is reckoned to take damage that comes as each of them begins, at the most. */
const BURNING_TURNS = 3;

/**
 * What a spell cast immediately after a hit (see `Spell.afterHit`) is worth against the creature the hit struck: the
 * damage it adds, all its dice doubled for a critical hit, what it lays on that creature, the save it asks of it, and
 * the damage it deals as each turn of that one begins, for as long as it is reckoned to last. Nothing against a wall.
 */
function worthAfterHit(battle: Battle, fighter: Fighter, cast: SpellCast, temper: Temper): Looked {
  const { spell, dc, level } = cast;
  const hit = spell.afterHit && hitFor(battle, fighter, spell.afterHit, spell.id);
  if (hit && spell.kind === 'heal') return worthOfMending(fighter, spell);
  const target = hit && !hit.thing ? fighterOf(battle, hit.target) : undefined;
  if (!hit || !target || isUnmoved(battle, target, fighter.id, { name: spell.id, level })) return NOTHING;
  const size = scaled(fighter, cast);
  const { asked, against } = savesOfCast(fighter, cast);
  const added = averageHarm(battle, { damage: size.hits ?? [] }, fighter, target, { magical: true, crit: hit.crit });
  const held = spell.kind === 'save' ? 1 - chanceToSave(battle, target, asked.save, dc, against) : 1;
  const burns = spell.burns;
  const ends = burns?.save ? chanceToSave(battle, target, burns.save, dc, against) : 1 / BURNING_TURNS;
  const each = burns ? averageHarm(battle, { damage: size.burns ?? [] }, fighter, target, { magical: true }) : 0;
  const burnt = each * held * Math.min(BURNING_TURNS, 1 / Math.max(ends, 1 / BURNING_TURNS));
  const more = spell.kind === 'gives' ? worthOfEffect(battle, spell.hit, fighter, target) : 0;
  const laid = more + (spell.gives?.onHit ? worthOfBane(spell.gives.onHit, target) : 0);
  const saved = spell.kind === 'save' ? worthOfSaves(battle, fighter, asked, [target], dc, against, temper) : 0;
  const tremors = worthOfTremors(battle, fighter, target, spell, (one) =>
    worthOfSaves(battle, fighter, one, [target], one.dc, againstDeed(fighter, one), temper)
  );
  return {
    worth: (worthOfHarm(target, added + burnt) + laid) * likingFor(battle, fighter, target, temper) + saved + tremors,
    aim: { targets: [fighter.id] },
  };
}

/** What mending one's own wounds after a hit is worth: nothing while one has more than half of all one has. */
function worthOfMending(fighter: Fighter, { dice = '0' }: Spell): Looked {
  return { worth: isBloodied(fighter) ? worthOfHealing(fighter, averageOf(dice)) : 0, aim: { targets: [fighter.id] } };
}

/** Whom a spell that helps is best laid on, and what that is worth over a fight, what it cures of each among it. */
function bestGift(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  most: number,
  inReach: (one: Fighter) => boolean,
  { worthOfCure = () => 0, standing }: { worthOfCure?: (one: Fighter) => number; standing?: StandingSpell } = {}
): Looked {
  const { spell } = cast;
  const size = scaled(fighter, cast);
  const gift = {
    ...giftAt(spell, size),
    ...(spell.gives?.lets?.kind === 'save' ? { lets: { ...spell.gives.lets, fail: size.lets } } : {}),
  };
  const foes = foesOf(battle, fighter);
  if (!foes.some((foe) => feetBetween(battle.ground.grid, foe, fighter) <= 90)) return NOTHING;
  const early = battle.round <= 2 || gift.until === 'turnEnd' ? 1 : 0.4;
  const friends = gift.deathWell || gift.revives ? alliesToHelp(battle, fighter) : friendsOf(battle, fighter);
  const whom = spell.on === 'self' ? [fighter] : [fighter, ...friends.filter(inReach)];
  const worthTo = (one: Fighter): number => {
    const cured = worthOfCure(one);
    if (!standing && !gift.images && one.effects.some((effect) => effect.name === spell.id)) return cured;
    if (gift.bond) return worthOfBond(battle, fighter, one);
    if (spell.imbues)
      return worthOfFilling(battle, one, spell, { caster: fighter, plus: cast.plus, level: cast.level });
    return worthOfGift(battle, gift, one, { foes, plus: cast.plus, others: one !== fighter }) * early + cured;
  };
  return pickSeveral(whom, most, worthTo);
}

/**
 * What duplicates of a creature about it are worth to it: the more the more of its foes they would take in, and the
 * more of them it has none of about it yet.
 */
function worthOfImages(battle: Battle, one: Fighter, gift: BoonGiven, foes: readonly Fighter[]): number {
  const { images = 0 } = gift;
  if (foes.length < 1) return 0;
  const more = Math.max(0, images - imagesOf(one));
  const mirrored = { ...one, effects: [...one.effects, { name: '', from: one.id, boon: gift }] };
  const taken = foes.filter((foe) => isMirroredTo(battle, foe, mirrored)).length;
  return (IMAGES_WORTH * taken * more) / (foes.length * images);
}

/** How many of the foes of a creature what makes it hard to hit is anything to, as a share of them all. */
function shareTakenIn(battle: Battle, { hardToHit }: BoonGiven, one: Fighter, foes: readonly Fighter[]): number {
  if (hardToHit !== 'seen' || foes.length < 1) return 1;
  return foes.filter((foe) => !seesPastIllusions(battle, foe, one)).length / foes.length;
}

/** What duplicates every one of its foes takes for a creature are worth to it. */
const IMAGES_WORTH = 7;

/**
 * What a boon is worth to whoever has it, against its foes: by the modifier of whoever gives it, where it adds
 * that, and given by another, as sanctuary is worth something only then.
 */
function worthOfGift(
  battle: Battle,
  gift: BoonGiven,
  one: Fighter,
  { foes, plus, others }: { foes: readonly Fighter[]; plus: number; others: boolean }
): number {
  if (gift.bodiless || (gift.hitsBy === 'sized' && sizedBlowsOf(one) <= 0)) return 0;
  let worth = 0;
  worth += worthOfWits(battle, gift, one, foes) + worthOfLent(battle, gift, one, foes);
  if (gift.leads) worth += LED * ledIn(battle, one, gift.leads.feet).length;
  if (gift.ac) worth += gift.ac * 1.6;
  if (gift.everySave) worth += gift.everySave;
  if (gift.cover) worth += gift.cover * 1.6;
  if (gift.attacksWell && !hasBoon(one, 'attacksWell')) worth += canAct(one) ? 4 : 0;
  if (gift.acBase) {
    const clad = { ...one, effects: [...one.effects, { name: '', from: '', boon: { acBase: gift.acBase } }] };
    worth += (armourOf(clad) - armourOf(one)) * 2.5;
  }
  if (gift.acLeast) worth += Math.max(0, gift.acLeast - armourOf(one)) * 1.6;
  if (gift.hp) worth += gift.hp;
  if (gift.tempHp) worth += one.tempHp > 0 || hasBoon(one, 'unshielded') ? 0 : averageOf(gift.tempHp) * 0.7;
  if (gift.hardToHit) worth += 7 * shareTakenIn(battle, gift, one, foes);
  if (gift.images) worth += worthOfImages(battle, one, gift, foes);
  if (gift.savesWell) worth += gift.savesWell === true ? 5 : 1;
  if (gift.flashes?.on.some((kind) => foes.some((foe) => isOneOfKind(foe, kind)))) worth += 3;
  if (gift.extraAttack) worth += 9;
  if (gift.conditions?.includes('invisible') && !hasCondition(one, 'invisible')) worth += gift.endsOnAct ? 2 : 8;
  if (gift.resists?.includes('slashing')) worth += 7;
  if (gift.resistsSteel) worth += 6;
  if (gift.burnsToucher) worth += 5;
  if (gift.hits) {
    const often = gift.hitsBy === 'sized' ? sizedBlowsOf(one) : 2;
    const blows = gift.until === 'turnEnd' ? chanceNear(battle, one) : gift.once ? 1 : often;
    worth += gift.hits.reduce((sum, roll) => sum + averageOf(roll.dice), 0) * blows;
  }
  if (gift.sanctuary) worth += others && one.hp * 3 <= one.maxHp ? 6 : 0;
  if (gift.foils)
    worth +=
      (FOILED * foes.filter((foe) => gift.foils && countsAsOneOf(foe.creature, gift.foils)).length) / foes.length;
  if (gift.wardedFrom && foes.some((foe) => countsAsOneOf(foe.creature, gift.wardedFrom!))) worth += 3;
  if (gift.savesWellFrom?.kinds.some((type) => foes.some((foe) => foe.creature.type === type))) worth += 3;
  if (gift.heartens !== undefined) worth += (gift.heartens + plus) * 2;
  if (gift.wardsDeath) worth += one.hp * 2 <= one.maxHp ? 9 : 3;
  if (gift.revives) worth += worthOfLiving(gift, one, foes);
  if (gift.immune || gift.proofAgainst || gift.unbound) worth += freesFrom(battle, one, gift) ? 10 : 1;
  return worth;
}

/** Those of the side of one who leads that would have the good of it, as near as so many feet. */
function ledIn({ fighters, ground }: Battle, by: Fighter, feet: number): Fighter[] {
  return fighters.filter(
    (one) =>
      one !== by &&
      one.side === by.side &&
      isUp(one) &&
      sharesTongue(by, one) &&
      feetBetween(ground.grid, by, one) <= feet
  );
}

/** How likely the best blow from near is to hit that a fighter may yet strike this turn from where it stands. */
function chanceNear(battle: Battle, fighter: Fighter): number {
  const blows = usesOf(battle, fighter, 'action').flatMap(({ action, cast }) =>
    action.kind === 'attack' && action.to === 'melee' && !cast ? [action] : []
  );
  const odds = blows.flatMap((blow) => foesOf(battle, fighter).map((foe) => outlookOf(battle, fighter, blow, foe)));
  return Math.max(0, ...odds.map(({ chance }) => chance));
}

/** The chance a spell of a level ends as magic is dispelled by one cast (see `dispelAt`). */
function chanceToDispel({ level: by, plus }: SpellCast, level: number): number {
  return level <= by ? 1 : Math.min(1, Math.max(0, (11 + plus - level) / 20));
}

/** The worth of ending a sphere of force the other side put about one of its caster’s own, or about one of theirs. */
function worthOfUnshutting(battle: Battle, fighter: Fighter, cast: SpellCast, target: Fighter): number {
  const sphere = sphereDispelled(battle, fighter, target);
  const by = sphere && fighterOf(battle, sphere.from);
  if (!sphere || !by || homeOf(by) === homeOf(fighter)) return 0;
  const ours = homeOf(target) === homeOf(fighter);
  return weightOf(target) * (ours ? 0.9 : 0.3) * chanceToDispel(cast, sphere.level);
}

/**
 * What dispelling magic on somebody is worth to a caster: what each spell on it that the other side cast does
 * there, by the chance it ends (`dispelAt`). Ended on one of the caster's own, a bane is lifted, a hold broken, a
 * shape or a turned mind given back; ended on a foe, its boons go, and a shape it was given. One that moves by magic
 * alone may fall senseless.
 */
function worthOfDispel(battle: Battle, fighter: Fighter, cast: SpellCast, target: Fighter): number {
  const from = { name: cast.spell.id, spell: true, level: cast.level };
  if (isUnmoved(battle, target, fighter.id, from, true)) return 0;
  const ours = homeOf(target) === homeOf(fighter);
  const { dispelsOne } = cast.spell;
  if (dispelsOne && !ours) return 0;
  let worth = 0;
  if (!dispelsOne && traitOf(target, 'undoneByDispel') && !hasCondition(target, 'unconscious')) {
    const { fails } = saveOutlook(battle, fighter, UNDONE, target, cast.dc, againstOf(UNDONE, from, fighter.id));
    worth += fails * GRAVITY.unconscious * weightOf(target) * (ours ? -1 : 1);
  }
  for (const one of spellsOn(battle, target)) {
    const by = fighterOf(battle, one.by);
    if (!by || homeOf(by) === homeOf(fighter)) continue;
    const chance = chanceToDispel(cast, one.level);
    let each = 0;
    for (const effect of one.effects) {
      if (effect.shapes) each += weightOf(target) * (ours ? 1.2 : 0.8);
      if (effect.sways) each += weightOf(target) * GIVEN_BACK;
      if (effect.condition && ours) each += GRAVITY[effect.condition] * weightOf(target);
      if (effect.later) each += effect.later.reduce((sum, roll) => sum + averageOf(roll.dice), 0);
      if (!effect.boon) continue;
      const foes = foesOf(battle, target);
      each += ours
        ? worthOfBane(effect.boon, target)
        : worthOfGift(battle, effect.boon, target, { foes, plus: 0, others: true });
    }
    worth = dispelsOne ? Math.max(worth, each) : worth + each * chance;
  }
  return worth;
}

/** A cell a fighter could do something from, with what getting there costs it. */
interface Stand {
  cell: number;
  cost: number;
  /** How many feet off the ground it is there, for one that goes through the air. */
  up?: number;
  /** How it gets about to be that high up. */
  reach?: Reach;
}

/** Whether a fighter would do something from right where it is, as high up as it is. */
function isAsItIs({ at, up: now = 0 }: Fighter, { cell, up = now }: Stand): boolean {
  return cell === at && up === now;
}

/**
 * How high up a fighter is out of the reach of all its foes could strike it with from near where they are, as far as the
 * ceiling lets it be.
 */
function outOfReach(battle: Battle, fighter: Fighter): number {
  const tops = foesOf(battle, fighter)
    .filter(canAct)
    .map((foe) => Math.max(0, foe.up ?? 0) + foe.span * FEET_A_CELL + strikesNear(foe));
  return Math.min(Math.max(0, ...tops), highestUnder(battle.ground, fighter.span));
}

/**
 * Whether somebody so many feet up off the ground is out of the reach of a foe from near wherever that goes, as it goes
 * over the ground.
 */
function isBeyond(battle: Battle, foe: Fighter, up = 0): boolean {
  const top = Math.max(0, foe.up ?? 0) + (foe.span - 1) * FEET_A_CELL;
  return up - top > strikesNear(foe) && !isOnWing(battle, foe);
}

/** How far off the farthest blow of a fighter from near reaches. */
function strikesNear({ creature: { actions = [] } }: Fighter): number {
  return Math.max(FEET_A_CELL, ...actions.map((one) => (one.kind === 'attack' ? (one.reach ?? 0) : 0)));
}

/**
 * How high up one that goes through the air might do something from: as high as it is, as high as each of its foes is,
 * and out of the reach of all of them for one that keeps away; nothing to choose for one that goes over the ground.
 */
function heightsFor(battle: Battle, fighter: Fighter, temper: Temper): readonly (number | undefined)[] {
  if (!isOnWing(battle, fighter)) return [undefined];
  const foes = foesOf(battle, fighter).map((foe) => Math.max(0, foe.up ?? 0));
  return [...new Set([fighter.up ?? 0, ...foes, ...(temper.keepsAway ? [outOfReach(battle, fighter)] : [])])];
}

/** What teleporting elsewhere costs, for a fighter to stay where that is as good. */
const LEAP_COST = 0.2;

/**
 * Cells a fighter could do something from, each with what getting there costs it: as high up there as it means to be,
 * for one that goes through the air (see `heightsFor`).
 */
function standsOf(
  battle: Battle,
  fighter: Fighter,
  reach: Reach,
  feet: number,
  temper: Temper,
  aim = isOnWing(battle, fighter) ? (fighter.up ?? 0) : undefined
): Stand[] {
  const stays = staysLed(battle, fighter);
  const stands: Stand[] = [];
  const now = fighter.up ?? 0;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    const isHere = cell === fighter.at && (aim ?? now) === now;
    if (!(reach.feet[cell] <= feet) || !(isHere || (reach.stops(cell) && stays(cell)))) continue;
    const walks = isHere ? 0 : fighter.spent.walks;
    const cost = reach.feet[cell] * 0.03 + reach.dread[cell] * 0.5 + walks;
    stands.push({ cell, cost, reach, ...(aim === undefined ? {} : { up: isHere ? now : reach.up(cell) }) });
  }
  return weighed(battle, fighter, stands, temper);
}

/** The cells a fighter may teleport to within so many feet, and the one it stands on. */
function leapsOf(battle: Battle, fighter: Fighter, feet: number, temper: Temper): Stand[] {
  const cells = [...battle.ground.cells.keys()].filter((cell) => mayStepTo(battle, fighter, cell, feet));
  const stands = cells.map((cell) => ({ cell, cost: LEAP_COST }));
  return weighed(battle, fighter, [{ cell: fighter.at, cost: 0 }, ...stands], temper);
}

/** What being in less room than it takes up counts for with a fighter it makes clumsy and easy to hit. */
const SQUEEZED = 2;

/** What a fighter that harms whoever it comes into the space of gets out of coming to a cell. */
function worthOfComing(battle: Battle, fighter: Fighter): (cell: number, up: number | undefined) => number {
  const harm = (fighter.creature.traits ?? [])
    .flatMap(({ entering }) => entering?.damage ?? [])
    .reduce((sum, { dice }) => sum + averageOf(dice), 0);
  if (harm === 0) return () => 0;
  const done = [...(fighter.spent.entered ?? []), ...sharingWith(battle, fighter).map(({ id }) => id)];
  return (cell, up) =>
    sharingWith(battle, fighter, { at: cell, up })
      .filter((one) => isUp(one) && homeOf(one) !== homeOf(fighter) && !done.includes(one.id))
      .reduce((sum, one) => sum + worthOfHarm(one, harm), 0);
}

/**
 * Cells to do something from, with what standing on each costs a fighter besides: by what harms there and who is near.
 */
function weighed(battle: Battle, fighter: Fighter, stands: readonly Stand[], temper: Temper): Stand[] {
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter);
  const zones = enemyZonesOf(battle, fighter);
  const gait = gaitOn(battle.ground, moverOf(fighter));
  const comesTo = worthOfComing(battle, fighter);
  return stands.map((stand) => {
    const { cell, cost: getting, up } = stand;
    const spot = up === undefined ? spaceAt(battle.ground, fighter, cell) : { at: cell, span: fighter.span, up };
    let cost = getting - comesTo(cell, spot.up);
    if (up === undefined && !gait.isOpen(cell)) cost += 8;
    if (isSqueezed(battle, { ...fighter, at: cell, up: spot.up })) cost += SQUEEZED;
    if (zones.some((zone) => footprintOf(grid, spot).some((one) => zone.has(one)))) cost += 8;
    if (battle.rouses?.(fighter, cell) || isHaunted(battle, fighter, spot)) cost += 8;
    if (temper.keepsAway) {
      for (const foe of foes) {
        const away = isBeyond(battle, foe, up) ? Infinity : feetBetween(grid, spot, foe);
        if (away <= 5) cost += 2.5;
        else if (away <= 30) cost += 0.6;
      }
    }
    return { ...stand, cost };
  });
}

/** How many places at the most an area is tried from. */
const AREA_STANDS = 24;

/** How many places at the most a wall is tried from. */
const WALL_STANDS = 4;

/** Whether something raises a wall of a spell, which mostly may be put as well from any place its caster gets to. */
function isWalling({ cast }: Use): boolean {
  return cast?.spell.wall !== undefined && !cast.spell.notSpell;
}

/** Where a wall is tried from: where its caster stands, and a few others of the places there are. */
function wallStands(stands: readonly Stand[], fighter: Fighter): Stand[] {
  const own = stands.filter((stand) => isAsItIs(fighter, stand));
  const others = stands.filter((stand) => !isAsItIs(fighter, stand));
  const every = Math.max(1, others.length / (WALL_STANDS - 1));
  const few = Array.from(
    { length: Math.min(others.length, WALL_STANDS - 1) },
    (_, at) => others[Math.floor(at * every)]
  );
  return [...own, ...few];
}

function isWide(use: Use): boolean {
  const { action, cast } = use;
  if (cast) return cast.spell.area !== undefined || cast.spell.wall !== undefined;
  return action.kind === 'save' && action.area !== undefined;
}

/**
 * What a fighter turns to by itself, out of everything it can do: of what its side carries in its pouch only what gives
 * hit points back, the rest being for whoever plays it to spend, and of its gear nothing (see `helpAlong` for what it
 * does with that); of the spells it may ask for the few it thinks of (see
 * `thinksOfAsking`); and of what anybody does with bare hands a blow, a shove where there is a pit to shove somebody
 * into or something a spell of its side left, and one that has somebody lie down where a friend is beside them.
 */
function ownUsesOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'legendary'): Use[] {
  const uses = usesOf(battle, fighter, as)
    .filter(({ action }) => !action.pouch || (action.kind === 'heal' && !action.unknown))
    .filter(({ action }) => action.gear === undefined && action.kind !== 'gear')
    .filter(({ action, cast }) => !action.asked || (cast && thinksOfAsking(battle, fighter, action, cast.spell.id)));
  const hasPits = battle.snares?.some(isOpenPit) === true;
  const all = as === 'legendary' ? uses : withThoseItBends(battle, fighter, uses);
  const isOurs = ({ from }: StandingSpell): boolean => fighterOf(battle, from)?.side === fighter.side;
  const mayPush = hasPits || battle.standing.some((one) => one.cells !== undefined && isOurs(one));
  const own = all.filter(
    ({ action }) =>
      !action.anybodys ||
      action.kind === 'attack' ||
      (mayPush && action.name === SHOVE) ||
      (action.name === TOPPLE && hasFriendBesideFoe(battle, fighter))
  );
  return asOrdered(battle, fighter, own);
}

/** Whether a friend of a fighter is up beside a foe, for whom that one is the easier to hit lying down. */
function hasFriendBesideFoe(battle: Battle, fighter: Fighter): boolean {
  const { grid } = battle.ground;
  const friends = friendsOf(battle, fighter).filter((one) => one !== fighter && canAct(one));
  return foesOf(battle, fighter).some((foe) => friends.some((one) => feetBetween(grid, one, foe) <= FEET_A_CELL));
}

/** The feet something made of several lets a fighter move first, besides those it has left (see `MultiAction.move`). */
function feetBefore(battle: Battle, fighter: Fighter, action: CreatureAction): number {
  return action.kind === 'multi' ? Math.floor(speedOf(battle, fighter) * (action.move ?? 0)) : 0;
}

/** How many feet off something made of several lets a fighter teleport first, where it does. */
function leapBefore(action: CreatureAction): number | undefined {
  return action.kind === 'multi' ? action.teleport : undefined;
}

/** Whether something made of several has a fighter go some way first without anybody getting a blow at it for that. */
function slipsBefore(action: CreatureAction): boolean {
  return action.kind === 'multi' && action.slips === true;
}

/**
 * Works something out, or does it, with a fighter going as something it does out of its turn has it go (see
 * `slipsBefore`).
 */
function asItGoes<T>(fighter: Fighter, action: CreatureAction, work: () => T): T {
  const { spent } = fighter;
  if (slipsBefore(action)) fighter.spent = { ...spent, slipped: true };
  const worked = work();
  fighter.spent = spent;
  return worked;
}

/**
 * The best thing to do one way, among everything a fighter can do from wherever it can get to with so many feet, those
 * something itself lets it move first added to them: out of all there is, or `only` one of its actions. What has it go
 * somewhere, or points others the way they are to go, is done from where it stands. One for whom time stands still for
 * everybody else does nothing to any of them till the last turn of that.
 */
export function bestPlan(...asked: Parameters<typeof planning>): Plan | null {
  return atOnce(planning(...asked));
}

/** The same, to be broken off between any two of the places it looks at things from (see `inSlices`). */
function* planning(
  battle: Battle,
  fighter: Fighter,
  as: 'action' | 'bonus' | 'legendary',
  feet: number,
  temper: Temper,
  only?: CreatureAction
): Slow<Plan | null> {
  const open = (): Use[] => ownUsesOf(battle, fighter, as);
  const own = (feet > 0 ? asIfOutside(fighter, open) : open()).filter(({ action }) => !only || action === only);
  const uses = [...own, ...own.flatMap((use) => castThrough(battle, fighter, use) ?? [])];
  if (uses.length === 0) return null;
  const dread = dreadOf(battle, fighter);
  const isAlone = hasTurnInStoppedTime(fighter);
  const heights = heightsFor(battle, fighter, temper);
  const grounds = new Map<string, { reach: Reach; stands: Stand[]; few: Stand[] }>();
  const within = (action: CreatureAction): { reach: Reach; stands: Stand[]; few: Stand[] } => {
    const most = feet + feetBefore(battle, fighter, action);
    const key = `${most}/${slipsBefore(action)}`;
    let found = grounds.get(key);
    if (!found) {
      const ways = heights.map((aim) => {
        const reach = asItGoes(fighter, action, () => reachOfOwn(battle, fighter, most, dread, aim));
        return { reach, stands: standsOf(battle, fighter, reach, most, temper, aim) };
      });
      const all = ways.flatMap((one) => one.stands);
      found = { reach: ways[0].reach, stands: lookedFrom(battle, fighter, all), few: thinned(all, fighter) };
      grounds.set(key, found);
    }
    return found;
  };
  let best: Plan | null = null;
  for (const use of uses) {
    const leap = leapBefore(use.action);
    const { reach, stands, few } = within(use.action);
    const among = as === 'legendary' ? undefined : leapAmong(fighter, use.action);
    const steps = among ? leapsOf(battle, fighter, among.distance ?? 30, temper).slice(1) : [];
    const from =
      leap === undefined ? [...stands, ...steps] : leapsOf(battle, fighter, isRooted(fighter) ? 0 : leap, temper);
    const dear = dearnessOfBends(fighter, use);
    const isFromHere = ['goes', 'steer'].includes(use.action.kind) || use.through !== undefined;
    const here = isFromHere ? stands.filter((stand) => isAsItIs(fighter, stand)) : undefined;
    for (const stand of here ?? (isWalling(use) ? wallStands(few, fighter) : isWide(use) ? few : from)) {
      yield;
      const { cell, cost, up, reach: gets = reach } = stand;
      if (isShutAt(battle, { at: cell, span: fighter.span, up }, use)) continue;
      const walked = use.action.kind === 'save' && use.action.onto ? gets.feet[cell] : 0;
      const look = (): Looked => afterWalking(fighter, walked, () => bestAim(battle, fighter, use, temper));
      const { worth: does, aim } = standingAt(battle, fighter, cell, look, up);
      if (isAlone && !isOnItself(fighter, use, aim)) continue;
      const worth = does - dear;
      const run = leap === undefined ? chargeWorth(fighter, gets, cell, use) : 0;
      const total = worth + run - cost;
      const isAhead = use.first === true;
      const isBetter = !best || (isAhead === (best.use.first === true) ? total > best.worth : isAhead);
      const leaps = steps.includes(stand) ? { leaps: true as const } : {};
      const height = up === undefined ? {} : { up };
      if (worth > LEAST_WORTH && isBetter) best = { use, aim, cell, worth: total, ...height, ...leaps };
    }
  }
  return best;
}

/** How many places at the most things are looked at from one by one, besides those a foe is within reach of a blow from. */
const MOST_STANDS = 160;

/**
 * Where one with a great many places to go, as one that flies at any of several heights has, looks at things from:
 * from where it stands, wherever it comes within reach of a foe with a blow, and of the rest from those that cost it the
 * least and as many spread over all there is.
 */
function lookedFrom(battle: Battle, fighter: Fighter, stands: Stand[]): Stand[] {
  if (stands.length <= MOST_STANDS) return stands;
  const { grid } = battle.ground;
  const [foes, reach] = [foesOf(battle, fighter), strikesNear(fighter)];
  const isNear = ({ cell, up }: Stand): boolean =>
    foes.some((foe) => feetBetween(grid, { at: cell, span: fighter.span, up }, foe) <= reach);
  const near = stands.filter((stand) => isAsItIs(fighter, stand) || isNear(stand));
  const most = MOST_STANDS / 2;
  const cheap = [...stands].sort((a, b) => a.cost - b.cost).slice(0, most);
  const spread = Array.from({ length: most }, (_, at) => stands[Math.floor((at * stands.length) / most)]);
  const kept = new Set([...near, ...cheap, ...spread]);
  return stands.filter((stand) => kept.has(stand));
}

function thinned(stands: Stand[], fighter: Fighter): Stand[] {
  if (stands.length <= AREA_STANDS) return stands;
  const every = stands.length / AREA_STANDS;
  const few = Array.from({ length: AREA_STANDS }, (_, at) => stands[Math.floor(at * every)]);
  const own = stands.find((stand) => isAsItIs(fighter, stand));
  return own ? [own, ...few] : few;
}

/** What a run straight at somebody adds, for a creature that strikes harder for it. */
function chargeWorth(fighter: Fighter, reach: Reach, cell: number, use: Use): number {
  const charged = use.action.kind === 'attack' ? use.action.hit?.charged : undefined;
  const trait = traitOf(fighter, 'charge');
  const moved = charged?.moved ?? trait?.moved;
  if (!moved || reach.feet[cell] < moved) return 0;
  const way = wayTo(reach, cell);
  const steps = moved / 5;
  if (way.length <= steps) return 0;
  const turn = way[way.length - 1] - way[way.length - 2];
  for (let at = way.length - 1; at > way.length - 1 - steps; at--) if (way[at] - way[at - 1] !== turn) return 0;
  return 4;
}

/** How many feet out of its way a fighter goes to keep from drawing one blow. */
export function dreadOf(battle: Battle, fighter: Fighter): number {
  const blows = foesOf(battle, fighter)
    .map((foe) => blowInPassing(battle, foe, fighter))
    .filter((one) => one !== undefined);
  if (blows.length === 0) return 0;
  const harm = blows.map((one) => (one.hit?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0));
  return 4 + harm.reduce((sum, one) => sum + one, 0) / harm.length;
}

/** The most walks a fighter takes in a turn, so that it never dithers for ever. */
const MOST_WALKS = 6;

/**
 * The next thing a fighter does in its turn by itself, done, or null once its turn is over.
 *
 * One call does one thing, a walk or a blow or a spell, and everything that comes of it. What is
 * left to do is worked out anew each time, so that a turn may be taken up by somebody else half
 * way, or after the board has changed under it.
 *
 * One in the body of another does so in that, and one whose body it is does nothing of its own (see `possess`).
 */
export function takeStep(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  return atOnce(takingStep(battle, fighter, draw));
}

/** The same, to be broken off as it is worked out (see `inSlices`). */
export function* takingStep(battle: Battle, fighter: Fighter, draw: Draw): Slow<Beat[] | null> {
  const body = bodyOf(battle, fighter);
  if (body) {
    if (body.gone || !isAbleWithin(fighter)) return null;
    return asTurnOf(battle, body, () =>
      isBetterOut(battle, body) ? leaveBody(battle, body) : atOnce(stepOn(battle, body, draw))
    );
  }
  return isPossessed(fighter) ? null : yield* stepOn(battle, fighter, draw);
}

function* stepOn(battle: Battle, fighter: Fighter, draw: Draw): Slow<Beat[] | null> {
  if (!canAct(fighter) || battle.turn !== fighter.id) return null;
  const temper = temperOf(fighter);
  const told = asDominated(battle, fighter, temper, draw);
  if (told !== undefined) return told;
  const bidden = asCommanded(battle, fighter, temper, draw);
  if (bidden !== undefined) return bidden;
  if (isInJar(fighter)) return leaveJar(battle, fighter, temper, draw);
  const back = wayOutOfHost(battle, fighter);
  if (back) return perform(battle, fighter, back, {}, draw);
  const { spent } = fighter;
  if (spent.hit) {
    const smite = bestAfterHit(battle, fighter, temper);
    const beats = smite ? perform(battle, fighter, smite.use, smite.aim, draw) : [];
    if (beats.length > 0) return beats;
    spent.hit = undefined;
  }
  const off =
    goOpened(battle, fighter, temper, draw) ??
    comeAcross(battle, fighter, temper, draw) ??
    lashNow(battle, fighter, temper, draw) ??
    bidNow(battle, fighter, temper, draw);
  if (off) return off;
  if (isUnderground(fighter)) return goThrough(battle, fighter, temper, draw);
  if (!spent.action && (mayDropAll(battle, fighter) || letsFieldGo(battle, fighter)))
    return letDown(battle, fighter, draw);
  const [first] = [...startUsesOf(battle, fighter), ...alongUsesOf(battle, fighter)]
    .map((use) => ({ use, ...bestAim(battle, fighter, use, temper) }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth);
  if (first) return perform(battle, fighter, first.use, first.aim, draw);
  const out = getOut(battle, fighter, draw);
  if (out) return out;
  const up = standUp(battle, fighter);
  if (up.length > 0) return up;
  const clear = dodgeStones(battle, fighter, draw);
  if (clear) return clear;
  if (!spent.action && fighter.effects.some((one) => one.shakes)) {
    return doPlain(battle, fighter, 'escape', 'action', draw);
  }
  if (fighter.side === 'wild') spent.goesFor = nearestSeen(battle, fighter);
  if (fighter.familiar) return playFamiliar(battle, fighter, temper, draw);
  if (fighter.tame) return playTame(battle, fighter, temper, draw);
  const compelled = compelledWay(battle, fighter) !== undefined;
  const stays = compelled || staysOn(battle, fighter) || spent.walks >= MOST_WALKS;
  const misled = goAtDouble(battle, fighter, stays ? 0 : feetLeft(battle, fighter), draw);
  if (misled) return misled;
  if (preyOf(battle, fighter).length === 0) return smash(fighter);
  const command = commandToFight(battle, fighter);
  if (command) return perform(battle, fighter, { as: 'bonus', action: command }, {}, draw);
  const feet = stays ? 0 : feetLeft(battle, fighter);
  const changes = shiftingAbout(battle, fighter);
  const change = changeFirst(battle, fighter, changes);
  if (change) return perform(battle, fighter, change, {}, draw);
  if (isIdleShape(fighter)) return drawOff(battle, fighter, feet, temper, draw);
  const fetched = fetchWeapon(battle, fighter, feet, draw);
  if (fetched) return fetched;
  const riding = ridingAbout(battle, fighter, feet, temper, draw);
  const ridden = compelled ? null : yield* rideByItself(battle, fighter, riding, draw);
  if (ridden) return ridden;
  const held = releasable(battle, fighter);
  if (held.length > 0 && !held.some(isUp)) spent.leaves = true;
  const busy = !spent.action || (spent.pending?.length ?? 0) > 0 || isHastened(fighter);
  const limits = oneOfOn(fighter);
  if (busy) {
    const isPlanned = held.length === 0 && !countsMoving(limits);
    const plan = isPlanned
      ? yield* riding.plan()
      : yield* planning(battle, fighter, 'action', countsMoving(limits) ? 0 : feet, temper);
    const bonus = spent.pending ? null : yield* planning(battle, fighter, 'bonus', 0, temper);
    if (bonus && isFirst(bonus, plan) && !(plan && limits.length > 0))
      return perform(battle, fighter, bonus.use, bonus.aim, draw);
    const isFree = !spent.action && !hasTurnInStoppedTime(fighter);
    const helping = isFree ? bestHelping(battle, fighter) : null;
    const urging = isFree ? bestUrging(battle, fighter) : null;
    if (urging && urging.worth > Math.max(plan?.worth ?? 0, helping?.worth ?? 0))
      return doPlain(battle, fighter, 'influence', 'action', draw, urging.who.id, urging.skill);
    if (helping && helping.worth > (plan?.worth ?? 0)) return helpAlong(battle, fighter, helping, draw);
    const back = plan?.use.action.anybodys && !spent.action ? changeToFight(battle, fighter, changes) : undefined;
    if (back) return perform(battle, fighter, back, {}, draw);
    const whole = plan ? wholeOf(fighter, usesOf(battle, fighter, 'action'), plan.use) : undefined;
    const opening = openingFor(battle, fighter, whole ?? plan?.use);
    if (opening) return perform(battle, fighter, opening, {}, draw);
    const isMakeshift = plan?.use.action.name === IMPROVISED && !spent.pending;
    const quick = isMakeshift ? quickNearer(battle, fighter, draw) : null;
    if (quick) return quick;
    if (whole) return perform(battle, fighter, whole, {}, draw);
    if (plan) return follow(battle, fighter, plan, feet, draw);
    const through = countsMoving(limits) ? null : breakThrough(battle, fighter, feet, draw);
    if (through) return through;
    if (held.length > 0 && !spent.leaves) {
      spent.leaves = true;
      return yield* stepOn(battle, fighter, draw);
    }
    spent.pending = undefined;
    if (compelled) return moveCompelled(battle, fighter, draw);
    if (!spent.action) {
      const gone = stays ? null : goThrough(battle, fighter, temper, draw);
      return gone ?? smash(fighter) ?? instead(battle, fighter, feet, draw);
    }
    const hurried = hurryOn(battle, fighter, feet, temper, draw);
    if (hurried) return hurried;
  }
  if (!spent.bonus || fighter.creature.bonus?.some((one) => one.free)) {
    const plan = yield* planning(battle, fighter, 'bonus', feet, temper);
    if (plan) return follow(battle, fighter, plan, feet, draw);
    const mist = changeToEnd(fighter, changes);
    if (mist) return perform(battle, fighter, mist, {}, draw);
  }
  if (compelled) return moveCompelled(battle, fighter, draw);
  const cleared = clearTheWay(battle, fighter, feet, draw);
  if (cleared) return cleared;
  return (
    (temper.keepsAway && feet >= FEET_A_CELL ? guardMount(battle, fighter, true, draw) : null) ??
    drawOff(battle, fighter, feet, temper, draw) ??
    (temper.keepsAway || spent.slipped ? null : goNearer(battle, fighter, 'bonus', draw)) ??
    lieLow(battle, fighter, draw) ??
    stirToLead(battle, fighter, feet, temper, draw) ??
    guardMount(battle, fighter, false, draw)
  );
}

/**
 * What a fighter rides by in a turn it plays by itself, with so many feet to go (see `rideByItself`), and the best it can
 * do with its action so, which that goes by: worked out once, however often it is asked for.
 */
function ridingAbout(
  battle: Battle,
  fighter: Fighter,
  feet: number,
  temper: Temper,
  draw: Draw
): RidingAbout & { readonly plan: () => Slow<Plan | null> } {
  const dread = dreadOf(battle, fighter);
  let planned: { readonly best: Plan | null } | undefined;
  const plan = function* (): Slow<Plan | null> {
    planned ??= { best: yield* planning(battle, fighter, 'action', feet, temper) };
    return planned.best;
  };
  return {
    feet,
    plan,
    standWith: function* () {
      return (yield* plan())?.cell;
    },
    dreadTo: (cell) => reachOfOwn(battle, fighter, feet, dread).dread[cell],
    hasWay: () => wayToFoe(battle, fighter).length > 1,
    goTo: (isThere, most) => {
      if (fighter.spent.walks >= MOST_WALKS) return null;
      const reach = reachOfOwn(battle, fighter, most, dread);
      const [there] = standsOf(battle, fighter, reach, most, temper)
        .filter(({ cell }) => cell !== fighter.at && standingAt(battle, fighter, cell, () => isThere(cell)))
        .sort((a, b) => a.cost - b.cost);
      if (!there) return null;
      fighter.spent.walks++;
      const beats = walk(battle, fighter, wayTo(reach, there.cell), most, draw);
      return beats.length > 0 ? beats : null;
    },
  };
}

/** How many feet a fighter goes at most for no more than to have what its spells left go along with it. */
const STIRS = 10;

/**
 * A step a fighter that has not moved takes with nothing else left to do on its turn, so that what its spells left may
 * go along with it (see `StaysMoved`): where that is worth doing, and where the step takes it out of nobody's reach.
 */
function stirToLead(battle: Battle, fighter: Fighter, feet: number, temper: Temper, draw: Draw): Beat[] | null {
  const { spent } = fighter;
  if (feet < FEET_A_CELL || spent.went) return null;
  fighter.spent = { ...spent, went: true };
  const uses = alongUsesOf(battle, fighter);
  const isWorth = uses.some((use) => bestAim(battle, fighter, use, temper).worth > 0);
  fighter.spent = spent;
  if (!isWorth) return null;
  const most = Math.min(feet, STIRS);
  const reach = reachOfOwn(battle, fighter, most, dreadOf(battle, fighter));
  const [stand] = standsOf(battle, fighter, reach, most, temper)
    .filter(({ cell }) => cell !== fighter.at && reach.dread[cell] === 0)
    .sort((a, b) => a.cost - b.cost);
  const beats = stand ? walk(battle, fighter, wayTo(reach, stand.cell), most, draw) : [];
  return beats.length > 0 ? beats : null;
}

/** The part of its hit points a body has left at most for a soul in it to go before that dies with it in there. */
const NEARLY_DEAD = 0.25;

/**
 * How one whose soul is in the body of another goes back into the container, where that body is about to die, as its own
 * body would let it be.
 */
function wayOutOfHost(battle: Battle, fighter: Fighter): Use | undefined {
  if (fighter.outside?.host === undefined || fighter.hp > fighter.maxHp * NEARLY_DEAD) return undefined;
  return ownUsesOf(battle, fighter, 'action').find(({ action }) => action.kind === 'flits' && action.flits === 'jar');
}

/**
 * What a soul in a container does of itself: goes into the body of whichever enemy that does the most with, or back
 * into its own where there is none and that is not down.
 */
function leaveJar(battle: Battle, soul: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  if (preyOf(battle, soul).length < 1) return null;
  const plan = bestPlan(battle, soul, 'action', 0, temper);
  if (plan) return perform(battle, soul, plan.use, plan.aim, draw);
  const home = ownUsesOf(battle, soul, 'action').find(
    ({ action }) => action.kind === 'flits' && action.flits === 'body'
  );
  return home && (leftBodyOf(battle, soul)?.hp ?? 0) > 0 ? perform(battle, soul, home, {}, draw) : null;
}

/** What a familiar's helping a friend strike is worth, which it does before anything that does less. */
const FAMILIAR_HELP = 4;

/**
 * What a familiar does next, which never attacks: it frees a friend, does whatever else it can of its own that comes to
 * more than a help, helps a friend strike an enemy or is on guard, and then keeps away from the enemies.
 */
function playFamiliar(battle: Battle, familiar: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  const { spent } = familiar;
  if (preyOf(battle, familiar).length === 0) return null;
  const feet = spent.walks >= MOST_WALKS || staysOn(battle, familiar) ? 0 : feetLeft(battle, familiar);
  if (!spent.action) {
    const plan = bestPlan(battle, familiar, 'action', feet, temper);
    const helping = bestHelping(battle, familiar);
    if (helping && helping.worth > Math.max(FAMILIAR_HELP, plan?.worth ?? 0))
      return helpAlong(battle, familiar, helping, draw);
    if (plan && plan.worth > FAMILIAR_HELP) return follow(battle, familiar, plan, feet, draw);
    const helped = helpAFriend(battle, familiar, feet, draw);
    if (helped) return helped;
    return plan ? follow(battle, familiar, plan, feet, draw) : doPlain(battle, familiar, 'dodge', 'action', draw);
  }
  return drawOff(battle, familiar, feet, { ...temper, keepsAway: !staysToAttack(battle, familiar) }, draw);
}

/**
 * What one in the power of another does next, where it is not to strike anybody: it is told what to do now, where it may
 * be; it goes where it was told to, with its action too, and is on its guard there for the rest of that turn; and it
 * looks after itself, once that is done and where it was told nothing. Nothing at all for one that is its own, or that
 * is told to strike, or does all another has it do.
 */
function asDominated(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null | undefined {
  const one = isGripped(fighter) ? undefined : dominatedOn(battle, fighter);
  if (!one) return undefined;
  const told = tellAtOnce(battle, one);
  if (told.length > 0) return told;
  const order = orderOn(battle, one);
  if (order?.does === 'strike') return undefined;
  if (order?.does === 'go') return goAsDominated(battle, fighter, order.to, draw);
  if (!fighter.spent.arrived) return playTame(battle, fighter, temper, draw);
  return fighter.spent.action ? null : doPlain(battle, fighter, 'dodge', 'action', draw);
}

/**
 * What one that does as whoever made it commands does next, where that is not to go at anybody: it goes where it was
 * sent, or back to the place it guards, and is on its guard there; and told nothing, or to look after itself, it dodges
 * and keeps out of harm, or stays where it is where it does no more than defend itself. Nothing at all for one that goes
 * at somebody, and for one that is under no command.
 */
function asCommanded(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null | undefined {
  const unbidden = unbiddenOf(fighter);
  if (!unbidden) return undefined;
  const { spent } = fighter;
  const order = commandOn(battle, fighter);
  if (order?.does === 'go') return goAsDominated(battle, fighter, order.to, draw);
  const isAtNobody = preyOf(battle, fighter).length < 1;
  if (order?.does === 'hold') return isAtNobody ? goAsDominated(battle, fighter, order.at, draw) : undefined;
  if (order && order.does !== 'guard') return undefined;
  if (unbidden === 'defends' && !isAtNobody) {
    spent.walks = MOST_WALKS;
    return undefined;
  }
  if (!spent.arrived && unbidden === 'dodges') return keepSafe(battle, fighter, temper, draw);
  return spent.action ? null : doPlain(battle, fighter, 'dodge', 'action', draw);
}

/** Has one go to a cell it was told to go to, with its action too, or keep on guard where it comes no nearer to it. */
function goAsDominated(battle: Battle, fighter: Fighter, to: number, draw: Draw): Beat[] | null {
  const { spent } = fighter;
  const way = wayToCell(battle, fighter, to);
  const feet = feetLeft(battle, fighter);
  if (way && feet >= FEET_A_CELL && spent.walks < MOST_WALKS) {
    spent.walks++;
    const beats = walk(battle, fighter, way, feet, draw);
    if (beats.length > 0) return beats;
  }
  return spent.action ? null : doPlain(battle, fighter, way ? 'dash' : 'dodge', 'action', draw);
}

/** What one called up to be taken along does next, which never attacks: it is on guard and keeps away from the enemies. */
function playTame(battle: Battle, steed: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  return preyOf(battle, steed).length === 0 ? null : keepSafe(battle, steed, temper, draw);
}

/** Has one that goes at nobody be on its guard, and keep away from the enemies. */
function keepSafe(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  const { spent } = fighter;
  if (!spent.action) return doPlain(battle, fighter, 'dodge', 'action', draw);
  const feet = spent.walks >= MOST_WALKS ? 0 : feetLeft(battle, fighter);
  return drawOff(battle, fighter, feet, { ...temper, keepsAway: true }, draw);
}

/**
 * Has a fighter that is inside of a creature get out of it where that takes no more than going: out of a dead one,
 * making for the way out with its action too, and out of a live one by a spell that takes it where it need not see,
 * with one of its own who is in there too where that takes any along.
 */
function getOut(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  if (!isInside(fighter)) return null;
  if (mayCrawlOut(battle, fighter)) return crawlOut(battle, fighter);
  const { spent } = fighter;
  if (feetOut(battle, fighter) !== undefined)
    return spent.action ? null : doPlain(battle, fighter, 'dash', 'action', draw);
  if (spent.action) return null;
  const uses = usesOf(battle, fighter, 'action').filter(({ cast }) => cast?.spell.unsighted);
  const taking = uses.flatMap((use) => {
    const [one] = battle.fighters.flatMap(({ id }) =>
      use.cast ? broughtAlong(battle, fighter, use.cast.spell, id) : []
    );
    return one ? [{ use, targets: [one.id] }] : [];
  });
  const { use, targets } = taking[0] ?? { use: uses[0], targets: undefined };
  const at = use?.cast && farthestStep(battle, fighter, rangeOfSpell(use.cast.spell), true);
  return use && at !== undefined ? perform(battle, fighter, use, { at, targets }, draw) : null;
}

/**
 * The bonus action something made of several blows comes to more after, in the same turn (see `MultiAction.once`),
 * where a fighter is about to do that and has not done the other yet.
 */
function openingFor(battle: Battle, fighter: Fighter, use: Use | undefined): Use | undefined {
  const once = use?.action.kind === 'multi' ? use.action.once : undefined;
  if (!once || use?.pending || fighter.spent.did?.includes(once.did)) return undefined;
  return ownUsesOf(battle, fighter, 'bonus').find(({ action }) => action.name === once.did);
}

/** Has the next of the chains a fighter has brought to life strike along with its own blows (see `readyLashes`). */
function lashNow(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  for (const one of lashesLeft(battle, fighter)) {
    const { striker } = one;
    const strike = (): Beat[] | null => {
      const plan = bestPlan(battle, striker, 'action', 0, temper, blowOfLash(one));
      return plan ? perform(battle, striker, plan.use, plan.aim, draw) : null;
    };
    const beats = lash(fighter, one, strike);
    if (beats) return beats;
  }
  return null;
}

/**
 * Has the familiar of a fighter attack, where it may have it (see `biddingsOf`): with a bonus action whenever there is
 * any worth in that, and in place of an attack of its own where that is worth less than the one of the familiar.
 */
function bidNow(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  const all = biddingsOf(battle, fighter).flatMap((one) => {
    const plan = asItIsBid(one, () => bestPlan(battle, one.striker, 'action', 0, temper, blowOfBidding(one)));
    return plan ? [{ one, plan }] : [];
  });
  for (const as of ['bonus', 'action'] as const) {
    const [best] = all.filter(({ one }) => one.as === as).sort((a, b) => b.plan.worth - a.plan.worth);
    if (!best || (as === 'action' && !isWorthForgoing(battle, fighter, temper, best.plan.worth))) continue;
    const { one, plan } = best;
    return bid(fighter, one, () => perform(battle, one.striker, plan.use, plan.aim, draw), draw);
  }
  return null;
}

/**
 * Whether what a fighter would do best with its action is an attack of its own, or nothing, and worth less than so
 * much.
 */
function isWorthForgoing(battle: Battle, fighter: Fighter, temper: Temper, worth: number): boolean {
  const own = bestPlan(battle, fighter, 'action', feetLeft(battle, fighter), temper);
  return !own || (own.use.action.kind === 'attack' && own.worth < worth);
}

/** Has a fighter come nearer an enemy by something that has it go somewhere at once, where that does. */
function goNearer(battle: Battle, fighter: Fighter, as: 'action' | 'bonus', draw: Draw): Beat[] | null {
  for (const use of ownUsesOf(battle, fighter, as)) {
    const at = use.action.kind === 'goes' ? bestGoing(battle, fighter, use.action.goes ?? {}) : undefined;
    if (at !== undefined) return perform(battle, fighter, use, { at }, draw);
  }
  return null;
}

/**
 * Has a fighter go where what it has just done lets it go right after (see `TurnSpent.opened`): nearer an enemy, or for
 * one that keeps away, as far from the nearest of them as it takes it.
 */
function goOpened(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  if (!fighter.spent.opened) return null;
  const back = ownUsesOf(battle, fighter, 'bonus').find(
    ({ action }) => action.kind === 'step' && action.about !== undefined
  );
  if (back) {
    const { worth, aim } = bestAim(battle, fighter, back, temper);
    if (worth > 0) return perform(battle, fighter, back, aim, draw);
  }
  const use = ownUsesOf(battle, fighter, 'bonus').find(({ action }) => action.kind === 'goes' && action.opened);
  const goes = use?.action.kind === 'goes' ? (use.action.goes ?? {}) : undefined;
  if (!use || !goes) return null;
  const at = temper.keepsAway || goes.away ? farthestGoing(battle, fighter, goes) : bestGoing(battle, fighter, goes);
  return at === undefined ? null : perform(battle, fighter, use, { at }, draw);
}

/**
 * What a fighter could do best with its action were it on the ground, off whatever it is within, at a cell it is not at
 * yet.
 */
function worthBackAt(battle: Battle, fighter: Fighter, cell: number, temper: Temper): number {
  const { within } = fighter;
  fighter.within = undefined;
  try {
    return standingAt(battle, fighter, cell, () =>
      Math.max(0, ...ownUsesOf(battle, fighter, 'action').map((use) => bestAim(battle, fighter, use, temper).worth))
    );
  } finally {
    fighter.within = within;
  }
}

/**
 * Has a fighter alone on the ethereal plane that may come back of its own will do so to where it does the most from: it
 * goes there first, through whatever stands between, and where it would strike nobody yet, only nearer its enemies.
 */
function comeAcross(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  if (!isEthereal(fighter) || foesOf(battle, fighter).length > 0) return null;
  const { ground } = battle;
  const { spent, span } = fighter;
  const [use] = (['bonus', 'action'] as const).flatMap((as) =>
    ownUsesOf(battle, fighter, as).filter(({ action }) => action.kind === 'crosses')
  );
  const foes = battle.fighters.filter((one) => homeOf(one) !== homeOf(fighter) && isUp(one));
  if (!use || foes.length < 1) return null;
  const feet = spent.walks < MOST_WALKS ? feetLeft(battle, fighter) : 0;
  const isDown = (fighter.up ?? 0) <= 0;
  const reach = reachOfOwn(battle, fighter, feet, 0, 0);
  let best = { cell: fighter.at, worth: 0, off: Infinity };
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] <= feet) || !((cell === fighter.at && isDown) || reach.stops(cell))) continue;
    const spot = { at: cell, span };
    const isRoom = hasRoom(ground, spot) && isFree(battle, { ...fighter, within: undefined }, cell);
    const worth = isRoom ? worthBackAt(battle, fighter, cell, temper) : 0;
    const off = Math.min(...foes.map((foe) => feetBetween(ground.grid, spot, { at: foe.at, span: foe.span })));
    const isBetter =
      worth === best.worth ? off < best.off || (off === best.off && cell === fighter.at) : worth > best.worth;
    if (isBetter) best = { cell, worth, off };
  }
  if (best.cell !== fighter.at || (!isDown && best.worth > 0)) {
    spent.walks++;
    return walk(battle, fighter, wayTo(reach, best.cell), feet, draw, { aim: 0 });
  }
  return best.worth > 0 ? perform(battle, fighter, use, {}, draw) : null;
}

/**
 * Has a fighter go through the ground, where it may (see `burrow`), to come up where it does the most from; or, where
 * it would strike nobody this turn from anywhere it can come up, nearer its enemies under it, where it gets to them
 * sooner so than on its feet, and with its action too once it is in there.
 */
function goThrough(battle: Battle, fighter: Fighter, temper: Temper, draw: Draw): Beat[] | null {
  const { ground } = battle;
  const uses = ownUsesOf(battle, fighter, 'bonus').filter(({ action }) => action.kind === 'burrows');
  const foes = battle.fighters.filter(
    (one) => homeOf(one) !== homeOf(fighter) && isUp(one) && one.within === undefined
  );
  const isIn = isUnderground(fighter);
  const hurries = isIn && !fighter.spent.action && foes.length > 0;
  if (uses.length < 1) return hurries ? doPlain(battle, fighter, 'dash', 'action', draw) : null;
  const off = (at: number): number =>
    Math.min(
      ...foes.map((foe) => feetBetween(ground.grid, { at, span: fighter.span }, { at: foe.at, span: foe.span }))
    );
  const cells = [...ground.cells.keys()];
  const [out, under] = [false, true].map((stays) => {
    const use = uses.find(({ action }) => action.kind === 'burrows' && (action.under === true) === stays);
    return { use, to: use ? cells.filter((at) => mayBurrowTo(battle, fighter, at, !stays)) : [] };
  });
  let best = { at: -1, worth: 0 };
  if (!fighter.spent.action) {
    for (const at of out.to) {
      const worth = worthBackAt(battle, fighter, at, temper);
      if (worth > best.worth) best = { at, worth };
    }
  }
  if (out.use && best.worth > 0) return perform(battle, fighter, out.use, { at: best.at }, draw);
  const nearest = (to: readonly number[]): number | undefined => [...to].sort((a, b) => off(a) - off(b))[0];
  if (foes.length < 1) return out.use && isIn ? perform(battle, fighter, out.use, { at: out.to[0] }, draw) : null;
  const near = nearest(under.to);
  const isNearer = near !== undefined && off(near) < off(fighter.at);
  const way = isIn ? undefined : wayToFoe(battle, fighter);
  if (!under.use || !isNearer) return null;
  if (way && way.length > 1 && !isSoonerUnder(battle, fighter, way, off(fighter.at))) return null;
  return perform(battle, fighter, under.use, { at: near }, draw);
}

/**
 * Whether a fighter gets as far as to an enemy, so many feet off, in fewer turns through the ground than by a way on
 * it.
 */
function isSoonerUnder(battle: Battle, fighter: Fighter, way: readonly number[], off: number): boolean {
  const turns = (feet: number, speed: number): number => (speed > 0 ? Math.ceil(feet / speed) : Infinity);
  const onFoot = (way.length - 1) * FEET_A_CELL;
  return turns(off, speedOf(battle, fighter, 'burrow')) < turns(onFoot, speedOf(battle, fighter));
}

/**
 * The cell something has a fighter go to at once that is the farthest from the nearest enemy, where it is farther off.
 */
export function farthestGoing(battle: Battle, fighter: Fighter, going: Going): number | undefined {
  const foes = preyOf(battle, fighter).filter(isUp);
  if (foes.length < 1) return undefined;
  const off = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(battle.ground.grid, { at, span: fighter.span }, foe)));
  const [farthest] = [...waysOff(battle, fighter, going).keys()].sort((a, b) => off(b) - off(a));
  return farthest !== undefined && off(farthest) > off(fighter.at) ? farthest : undefined;
}

/** Hides at the end of a turn, out of sight of every enemy, where it may for no more than a bonus action. */
function lieLow(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  const use = hidingOf(battle, fighter);
  return use && isOutOfSight(battle, fighter) ? perform(battle, fighter, use, {}, draw) : null;
}

/** The bonus action a fighter that is not hidden yet may hide by. */
function hidingOf(battle: Battle, fighter: Fighter): Use | undefined {
  if (fighter.hidden !== undefined) return undefined;
  return ownUsesOf(battle, fighter, 'bonus').find(({ action: { kind } }) => kind === 'hide');
}

/** Whether a fighter is fastened on somebody still up, whom it moves off for nothing of its own will. */
function staysOn(battle: Battle, fighter: Fighter): boolean {
  const host = hostOf(battle, fighter);
  return host !== undefined && isUp(host);
}

/** A friend a fighter may spend its action on, by which of the actions anybody may take, and what that is worth. */
interface Helping {
  who: Fighter;
  by: 'free' | 'rouse' | 'aid' | 'tend' | 'rope';
  worth: number;
}

/** What being shut in a pit it cannot climb out of weighs with a fighter's friends. */
const SHUT_IN = 0.5;

/** Where a fighter best puts a ladder up: at the wall of the pit most of its side is shut in, itself perhaps. */
function bestLadder(battle: Battle, fighter: Fighter, { spell, level }: SpellCast): Looked {
  const area = areaOfSpell(spell, level);
  const range = rangeOfSpell(spell);
  const shutIn = shutInFriends(battle, fighter).filter(
    ({ at }) => area && mayPutLadderAt(battle, at) && mayPutAreaAt(battle, fighter, { ...area, range }, at)
  );
  const worthAt = (at: number): number => {
    const pit = pitUnder(battle, { at, span: 1 });
    return shutIn.reduce((sum, one) => sum + (pitUnder(battle, one) === pit ? SHUT_IN * weightOf(one) : 0), 0);
  };
  return shutIn.reduce<Looked>((best, { at }) => {
    const worth = worthAt(at);
    return worth > best.worth ? { worth, aim: { at } } : best;
  }, NOTHING);
}

/**
 * The friend within its reach a fighter best spends its action freeing of what holds it, or rousing, or letting a rope
 * down to, or seeing to as it lies dying or knocked out; or the one, itself among them, it best puts an end to what goes
 * on harming.
 */
function bestHelping(battle: Battle, fighter: Fighter): Helping | null {
  let best: Helping | null = null;
  for (const who of battle.fighters) {
    const worth = who.side === fighter.side ? worthOfAid(battle, fighter, who) : 0;
    if (worth > (best?.worth ?? 0)) best = { who, by: 'aid', worth };
  }
  const beside = battle.fighters.filter((one) => one !== fighter && one.side === fighter.side && isUp(one));
  for (const who of beside) {
    const ways: Helping[] = [
      { who, by: 'free', worth: worthOfFreeing(battle, fighter, who) },
      { who, by: 'rouse', worth: worthOfRousing(battle, fighter, who) },
      { who, by: 'rope', worth: mayRope(battle, fighter, who) ? SHUT_IN * weightOf(who) : 0 },
    ];
    for (const one of ways) if (one.worth > (best?.worth ?? 0)) best = one;
  }
  for (const who of [fighter, ...friendsOf(battle, fighter)]) {
    const worth = worthOfTending(battle, fighter, who);
    if (worth > (best?.worth ?? 0)) best = { who, by: 'tend', worth };
  }
  return best;
}

/** What a fighter keeps one that lies dying from it with and no check, where its party has any of that. */
function kitUseOf(battle: Battle, fighter: Fighter): Use | undefined {
  const action = gearDeeds(battle, fighter, 'action').find((one) => one.kind === 'gear' && one.gearDoes === 'steady');
  const use: Use | undefined = action && { as: 'action', action };
  return use && !isBarred(battle, fighter, use) ? use : undefined;
}

/**
 * Has a fighter spend its action on a friend as it best does (see {@link bestHelping}), with a kit where that is sure.
 */
function helpAlong(battle: Battle, fighter: Fighter, { who, by }: Helping, draw: Draw): Beat[] {
  const kit = by === 'aid' && isDying(who) ? kitUseOf(battle, fighter) : undefined;
  if (kit) return perform(battle, fighter, kit, { targets: [who.id] }, draw);
  return doPlain(battle, fighter, by, 'action', draw, who.id);
}

/** A creature a fighter may urge to be done with the fight, by which skill, and what that is worth. */
interface Swaying {
  who: Fighter;
  skill: string;
  worth: number;
}

/**
 * The creature a fighter best urges to be done with the fight, and by which skill (see `influence`): what having it out
 * of the fight is worth, by how likely it is to heed that.
 */
function bestUrging(battle: Battle, fighter: Fighter): Swaying | null {
  let best: Swaying | null = null;
  for (const skill of urgingsOf(battle, fighter)) {
    for (const who of battle.fighters) {
      if (!mayUrge(battle, fighter, who, skill)) continue;
      const worth = chanceToSway(battle, fighter, who, skill) * TALKED_OUT * weightOf(who);
      if (worth > (best?.worth ?? 0)) best = { who, skill, worth };
    }
  }
  return best;
}

/** What keeping a friend from dying is worth, and what each death save it has failed already adds to that. */
const KEPT_ALIVE = 6;
const NEARER_DEATH = 5;
/** What having one back that was knocked out counts for, a share of a fight, with a hit point to its name. */
const BROUGHT_ROUND = 0.4;

/**
 * What seeing to a friend is worth (see `mayAid`), by how likely that is to come to anything: to one that lies dying the
 * more the nearer it is to that, and to one knocked out what having it back is.
 */
function worthOfAid(battle: Battle, fighter: Fighter, one: Fighter): number {
  if (!mayAid(battle, fighter, one)) return 0;
  const chance = isDying(one) && kitUseOf(battle, fighter) ? 1 : aidOddsOf(battle, fighter).chance;
  return chance * (isDying(one) ? KEPT_ALIVE + NEARER_DEATH * (one.failed ?? 0) : BROUGHT_ROUND * weightOf(one));
}

/**
 * What a fighter's putting an end to what goes on harming somebody is worth, where it may (see `tendingOf`): nothing
 * for the harm of what stays where it was left, for one that can walk out of that.
 */
function worthOfTending(battle: Battle, fighter: Fighter, one: Fighter): number {
  const tending = tendingOf(battle, fighter, one);
  if (!tending) return 0;
  const { chance, one: on } = tending;
  const isLeft = on.festers.stands !== undefined && speedOf(battle, one) > 0;
  const harm = isLeft ? 0 : worthOfHarm(one, festersFor(on.festers));
  const held = on.condition ? GRAVITY[on.condition] * weightOf(one) : 0;
  return chance * (harm + held + (isClung(on) ? CLUNG * weightOf(one) + worthOfTies(one, on) : 0));
}

/** What lies on somebody only while a creature is fastened on it weighs: the gravest condition, and want of air. */
function worthOfTies(one: Fighter, on: EffectOn): number {
  const tied = one.effects.filter((each) => each.while === 'clung' && each.name === on.name && each.from === on.from);
  const graves = tied.map(({ condition, boon }) => (condition ? GRAVITY[condition] : boon?.airless ? STIFLED : 0));
  return Math.max(0, ...graves) * weightOf(one);
}

/** What goes on harming somebody is likely to deal it in all: as much as it takes, or what it does of some turns. */
function festersFor({ damage, most = Infinity }: Festering): number {
  return Math.min(most, damage.reduce((sum, { dice }) => sum + averageOf(dice), 0) * BURNING_TURNS);
}

/**
 * What a fighter's freeing a friend of what holds it is worth, where it may (see `mayFree`): the condition lifted, or
 * being out of the creature it is inside of, and the damage it is spared as each turn of it goes by, by the chance of
 * the check, less what doing so harms the fighter.
 */
function worthOfFreeing(battle: Battle, fighter: Fighter, one: Fighter): number {
  const freeing = freeingOf(battle, fighter, one);
  if (!freeing) return 0;
  const { hold, chance: odds } = freeing;
  const ofIt = (effect: EffectOn): boolean => effect.name === hold.name && effect.from === hold.from;
  const burns = one.effects.find((effect) => ofIt(effect) && effect.burns)?.burns?.damage ?? [];
  const spared = burns.reduce((sum, roll) => sum + averageOf(roll.dice), 0) * BURNING_TURNS;
  const held = one.effects.find((effect) => ofIt(effect) && effect.condition)?.condition;
  const { swallowed } = hold;
  const eats = DIGESTED * (swallowed?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
  const { damage = [], ifFreed } = hold.escapes?.stings ?? {};
  const stings = damage.reduce((sum, roll) => sum + averageOf(roll.dice), 0) * (ifFreed ? odds : 1);
  const grave = swallowed ? SWALLOWED : held ? GRAVITY[held] : 0;
  return odds * (grave * weightOf(one) + spared + worthOfHarm(one, eats)) - worthOfHarm(fighter, stings);
}

/**
 * What a fighter's shaking a friend awake is worth, where it may (see `mayRouse`): the gravest condition that lifts.
 */
function worthOfRousing(battle: Battle, fighter: Fighter, one: Fighter): number {
  if (!mayRouse(battle, fighter, one)) return 0;
  const grave = one.effects.map(({ shaken, condition }) => (shaken && condition ? GRAVITY[condition] : 0));
  return Math.max(0, ...grave) * weightOf(one);
}

/**
 * The spell best cast immediately after the hit a fighter struck last (see `Spell.afterHit`), where it is worth its
 * slot: it is that or never, as whatever the fighter does next lets the hit go.
 */
function bestAfterHit(battle: Battle, fighter: Fighter, temper: Temper): { use: Use; aim: Aim } | null {
  let best: (Looked & { use: Use }) | null = null;
  for (const use of ownUsesOf(battle, fighter, 'bonus')) {
    if (!use.cast?.spell.afterHit) continue;
    const looked = bestAim(battle, fighter, use, temper);
    const worth = looked.worth - dearnessOf(fighter, use);
    if (worth > 0.4 && (!best || worth > best.worth)) best = { ...looked, worth, use };
  }
  return best;
}

/** What a use drawn from a store of several weighs against it, the more the less is left there. */
function dearnessOf({ used }: Fighter, { action, cast }: Use): number {
  const { perDay = 0, pool, name } = action;
  return perDay > 1 ? ((used[pool ?? name] ?? 0) / perDay) * 3 * (cast?.charges ?? cast?.known.cost ?? 1) : 0;
}

/**
 * Whether a bonus action is better taken before the action a fighter is to take next: one that guards or heals, or
 * puts in its hand what it may strike with (see `Spell.inHand`), or one that bears on its blows of this turn alone,
 * where that action is such a blow.
 */
function isFirst(plan: Plan, next: Plan | null): boolean {
  const { action, cast } = plan.use;
  if (cast?.spell.gives?.until === 'turnEnd') {
    return next?.use.action.kind === 'attack' && !next.use.cast;
  }
  if (cast) return cast.spell.kind === 'heal' || cast.spell.kind === 'gives' || cast.spell.inHand === true;
  return ['heal', 'gives', 'evokes'].includes(action.kind);
}

/**
 * Has a fighter go for a weapon of its own lying on the board that it is better off with (see `worthFetching`): it
 * picks the weapon up where it stands over it, which costs it nothing, and else walks to it first where it may in its
 * turn. Nothing where it has no such weapon, or cannot come to it.
 */
function fetchWeapon(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] | null {
  const weapon = worthFetching(battle, fighter);
  if (!weapon || (armsOfOwn(fighter) ? handlesLeft(battle, fighter) < 1 : fighter.spent.handled)) return null;
  if (pickUpsOf(battle, fighter).includes(weapon)) return pickUp(battle, fighter, weapon.name);
  const { grid } = battle.ground;
  const reach = reachOfOwn(battle, fighter, feet, dreadOf(battle, fighter), 0);
  const ways = Array.from({ length: fighter.span ** 2 }, (_, nth) =>
    wayTo(reach, weapon.at - (nth % fighter.span) - Math.floor(nth / fighter.span) * grid.cols)
  ).filter((way) => way.length > ((fighter.up ?? 0) > 0 ? 0 : 1));
  const [way] = ways.sort((a, b) => a.length - b.length);
  if (!way) return null;
  fighter.spent.walks++;
  const beats = walk(battle, fighter, way, feet, draw, { aim: 0 });
  return beats.length > 0 ? beats : null;
}

/**
 * Does the next of a plan: the walk to where it is done from, or what is done there where it stands there, or has yet
 * to begin what gives it the feet to go there (see `feetBefore`).
 */
function follow(battle: Battle, fighter: Fighter, plan: Plan, feet: number, draw: Draw): Beat[] {
  if (plan.leaps) return leapAndBegin(battle, fighter, plan, draw);
  if (plan.use.pending && plan.use.action.kind === 'step') fighter.spent.walks = MOST_WALKS;
  if (!isAsItIs(fighter, { ...plan, cost: 0 })) {
    const way = wayTo(reachOfOwn(battle, fighter, feet, dreadOf(battle, fighter), plan.up), plan.cell);
    if (way.length > 0) {
      fighter.spent.walks++;
      const beats = walk(battle, fighter, way, feet, draw, { aim: plan.up });
      if (beats.length > 0) return beats;
    }
  }
  const temper = temperOf(fighter);
  const quick = quickenedFirst(battle, fighter, plan.use, temper);
  const { use, aim } = bentTheBetter(battle, fighter, quick ?? plan.use, plan.aim, temper);
  return perform(battle, fighter, use, aim, draw);
}

/**
 * Begins something made of several one step of which is a teleport, and takes that step first, to where the rest is
 * done.
 */
function leapAndBegin(battle: Battle, fighter: Fighter, { use, cell }: Plan, draw: Draw): Beat[] {
  const step = leapAmong(fighter, use.action);
  const beats = perform(battle, fighter, use, {}, draw);
  const leap = usesOf(battle, fighter, 'action').find(({ action, pending }) => pending && action.name === step?.name);
  return leap ? [...beats, ...perform(battle, fighter, leap, { at: cell }, draw)] : beats;
}

/** What there is to know of a fighter to have it change into a shape of its own well (see `shifting.ts`). */
function shiftingAbout(battle: Battle, fighter: Fighter): ShiftingAbout {
  const may = trulyOf(fighter).shifts !== undefined && !isCooling(fighter);
  const uses = may ? (['bonus', 'action'] as const).flatMap((as) => ownUsesOf(battle, fighter, as)) : [];
  const { grid } = battle.ground;
  return {
    uses: uses.filter(({ into }) => into !== undefined && !fallsAs(battle, fighter, into)),
    hasWay: () => wayToFoe(battle, fighter).length > 0,
    isBeset: foesOf(battle, fighter).some((foe) => canAct(foe) && feetBetween(grid, foe, fighter) <= CLOSE_FEET),
  };
}

/** How near an enemy is to be close to somebody, a step away from striking it. */
const CLOSE_FEET = 10;

/** What to do with an action nothing can be struck with: break loose, get closer, or be on guard. */
function instead(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] | null {
  const done = (beats: Beat[]): Beat[] | null => (beats.length > 0 ? beats : null);
  if (holdOn(fighter) && speedOf(battle, fighter) === 0)
    return done(doPlain(battle, fighter, 'escape', 'action', draw));
  const bound = isCooling(fighter) || fighter.riding ? null : boundNearer(battle, fighter);
  if (bound) return perform(battle, fighter, bound.use, bound.aim, draw);
  const change = changeToReach(battle, fighter, shiftingAbout(battle, fighter));
  if (change) return perform(battle, fighter, change, {}, draw);
  const nearer = approach(battle, fighter, feet, draw);
  if (nearer.length > 0) return nearer;
  const down = feet > 0 ? goDownAfter(battle, fighter, preyOf(battle, fighter), draw) : null;
  if (down) return down;
  const cleared = clearTheWay(battle, fighter, feet, draw);
  if (cleared) return cleared;
  const out = leaveForce(battle, fighter, draw);
  if (out) return out;
  if (toStudy(battle, fighter) && foesOf(battle, fighter).every((foe) => !canSee(battle, fighter, foe)))
    return done(doPlain(battle, fighter, 'study', 'action', draw));
  const lost = unfoundBy(battle, fighter);
  if (lost.length > 0 && foesOf(battle, fighter).every((foe) => lost.includes(foe)))
    return done(doPlain(battle, fighter, 'search', 'action', draw));
  const quick = quickNearer(battle, fighter, draw);
  if (quick) return quick;
  const hasWay = !fighter.riding && speedOf(battle, fighter) > 0 && wayToFoe(battle, fighter).length > 1;
  if (hasWay && fighter.spent.walks < MOST_WALKS) return done(doPlain(battle, fighter, 'dash', 'action', draw));
  return done(doPlain(battle, fighter, 'dodge', 'action', draw));
}

/**
 * Has a fighter get nearer an enemy with its bonus action alone, by a leap, a teleport or anything that has it run, where
 * it has any way there.
 */
function quickNearer(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  if (isCooling(fighter) || fighter.riding) return null;
  const gone = goNearer(battle, fighter, 'bonus', draw);
  if (gone) return gone;
  const steps = ownUsesOf(battle, fighter, 'bonus');
  const speed = speedOf(battle, fighter);
  const way = wayToFoe(battle, fighter).length;
  if (steps.length < 1 || speed <= 0 || way < 2) return null;
  const isFar = way * FEET_A_CELL > speed * 2;
  const hurries = ({ cast, chants }: Use): boolean =>
    cast?.spell.gives?.dash === true && !chants && isFar && !fighter.holding && !hasBoon(fighter, 'dash');
  const step = steps.find(
    (use) =>
      use.cast?.spell.kind === 'step' ||
      use.action.kind === 'move' ||
      (use.action.kind === 'step' && use.action.on !== 'others') ||
      hurries(use)
  );
  if (!step) return null;
  const isRun = step.action.kind === 'move' || hurries(step);
  const aim = isRun ? {} : leapAim(battle, fighter, step);
  return aim && perform(battle, fighter, step, aim, draw);
}

/**
 * What one hastened does with the action more it has where there is nobody to strike with it, its own spent: one that
 * keeps away slips out of the reach of those beside it, and one that does not runs on toward the nearest enemy.
 */
function hurryOn(battle: Battle, fighter: Fighter, feet: number, temper: Temper, draw: Draw): Beat[] | null {
  if (!fighter.spent.action || !isHastened(fighter) || fighter.spent.walks >= MOST_WALKS) return null;
  const isBeset = foesOf(battle, fighter).some(
    (foe) => canAct(foe) && feetBetween(battle.ground.grid, foe, fighter) <= FEET_A_CELL
  );
  if (temper.keepsAway) {
    if (!isBeset || fighter.spent.slipped || feet < FEET_A_CELL) return null;
    return doPlain(battle, fighter, 'slip', 'action', draw);
  }
  if (isBeset || speedOf(battle, fighter) === 0 || wayToFoe(battle, fighter).length < 2) return null;
  return doPlain(battle, fighter, 'dash', 'action', draw);
}

/** How near an enemy somebody who keeps away goes to have it in sight, so that it has something to strike with next. */
const NEAR_ENOUGH_FEET = 30;

/** A way somewhere, and how many feet off the ground to be at the end of it, for one that goes through the air. */
interface Course {
  readonly way: number[];
  readonly aim?: number;
}

/**
 * The way to beside the nearest enemy, however far it is, up or down to it for one that goes through the air, or with a
 * way to none to the brink of a pit to go down after one into (see `goDownAfter`); or for one who keeps away, only as far
 * along it as has an enemy in sight and near enough to be struck from there.
 */
function courseToFoe(battle: Battle, fighter: Fighter): Course {
  const { ground } = battle;
  const { grid } = ground;
  const foes = preyOf(battle, fighter);
  const isAloft = isOnWing(battle, fighter);
  const aims = isAloft ? new Set(foes.map(({ up = 0 }) => Math.max(0, up))) : [undefined];
  const reaches = [...aims].map((aim) => ({ aim, reach: reachOfOwn(battle, fighter, Infinity, 0, aim) }));
  type Goal = (typeof reaches)[number] & { cell: number };
  const nearestOf = (isGoal: (cell: number, reach: Reach) => boolean): Goal | undefined => {
    let best: Goal | undefined;
    for (const { aim, reach } of reaches) {
      for (let cell = 0; cell < reach.feet.length; cell++) {
        const isHere = cell === fighter.at && (aim ?? fighter.up ?? 0) === (fighter.up ?? 0);
        if (!(reach.feet[cell] < Infinity) || !(isHere || reach.stops(cell))) continue;
        if ((!best || reach.feet[cell] < best.reach.feet[best.cell]) && isGoal(cell, reach))
          best = { aim, reach, cell };
      }
    }
    return best;
  };
  const spotAt = (cell: number, reach: Reach): Footing =>
    isAloft ? { at: cell, span: fighter.span, up: reach.up(cell) } : spaceAt(ground, fighter, cell);
  const isBeside = (cell: number, reach: Reach): boolean => {
    const spot = spotAt(cell, reach);
    return foes.some((foe) => feetBetween(grid, spot, foe) <= 5 && hasLine(ground, spot, foe));
  };
  const best = nearestOf(isBeside) ?? nearestOf(brinksOver(battle, fighter, foes));
  if (!best) return { way: [] };
  const { aim, reach, cell: goal } = best;
  const course = (way: number[]): Course => ({ way, ...(aim === undefined ? {} : { aim }) });
  const way = wayTo(reach, goal);
  if (!temperOf(fighter).keepsAway) return course(way);
  const enough = way.findIndex(
    (cell, at) => (at === 0 || reach.stops(cell)) && seesFoe(battle, spaceAt(ground, fighter, cell), foes)
  );
  if (enough < 0) return course(way);
  return { way: way.slice(0, enough + 1), ...(isAloft ? { aim: Math.max(fighter.up ?? 0, aim ?? 0) } : {}) };
}

function wayToFoe(battle: Battle, fighter: Fighter): number[] {
  return courseToFoe(battle, fighter).way;
}

/** Whether there is an enemy in sight of a place, and no farther off than is near enough. */
function seesFoe({ ground }: Battle, from: Footing, foes: readonly Fighter[], feet = NEAR_ENOUGH_FEET): boolean {
  return foes.some((foe) => feetBetween(ground.grid, from, foe) <= feet && hasLine(ground, from, foe));
}

function approach(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] {
  if (feet < 5) return [];
  const stays = staysLed(battle, fighter);
  const { way: whole, aim } = courseToFoe(battle, fighter);
  const beyond = whole.findIndex((cell) => !stays(cell));
  const way = beyond < 0 ? whole : whole.slice(0, beyond);
  if (way.length < 2 && !(way.length > 0 && aim !== undefined && aim !== (fighter.up ?? 0))) return [];
  fighter.spent.walks++;
  return walk(battle, fighter, quietly(battle, fighter, way, feet), feet, draw, { aim });
}

/**
 * Has one that no way leads to anybody for see to the trap or pick the lock that shuts it off from them (see
 * `inTheWay`), with its bonus action where it is fast of hand and otherwise with its action, or go up to it first.
 */
function clearTheWay(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] | null {
  const { spent } = fighter;
  const quick = ownUsesOf(battle, fighter, 'bonus').find(({ action }) => action.kind === 'handles');
  const isAble = quick !== undefined || (isFastOfHand(fighter) && !spent.bonus) || !spent.action;
  const barred = isAble ? inTheWay(battle, fighter, () => wayToFoe(battle, fighter)) : null;
  if (!barred) return null;
  const { what, thing, way } = barred;
  if (toHand(battle, fighter, what) === thing) {
    const name = what === 'snare' ? 'disarm' : 'unlock';
    const use = ownUsesOf(battle, fighter, 'bonus').find(({ action }) => handlesIt(action, what));
    if (use) return perform(battle, fighter, use, {}, draw);
    return spent.action ? null : doPlain(battle, fighter, name, 'action', draw);
  }
  const shut = way.findIndex((cell) => isOver(battle, fighter, cell, thing.cells));
  if (shut < 2 || feet < FEET_A_CELL || spent.walks >= MOST_WALKS) return null;
  spent.walks++;
  const beats = walk(battle, fighter, quietly(battle, fighter, way.slice(0, shut), feet), feet, draw, { aim: 0 });
  return beats.length > 0 ? beats : null;
}

/**
 * Has one that no way leads to anybody for but through a wall its foes left, or a locked door, strike at the part of
 * that it is through the soonest (see `sectionInWay` and `doorInWay`), or go as near that as it gets. A door it could
 * pick the lock of is let be.
 */
function breakThrough(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] | null {
  const wayNow = (): number[] => wayToFoe(battle, fighter);
  const struck =
    sectionInWay(battle, fighter, wayNow) ??
    (inTheWay(battle, fighter, wayNow)?.what === 'lock' ? undefined : doorInWay(battle, fighter, wayNow));
  return struck ? goAtThing(battle, fighter, struck, feet, draw) : null;
}

/**
 * Has one that takes the double of a foe for that foe, and has nobody in sight any nearer to it, go for that as it
 * would for the foe.
 */
function goAtDouble(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] | null {
  const { spent } = fighter;
  if (spent.action && !spent.pending?.length) return null;
  const { grid } = battle.ground;
  const [nearest] = doublesBelieved(battle, fighter)
    .flatMap((one) => ofDouble(battle, one) ?? [])
    .map((struck) => ({ struck, away: spotOf(battle, fighter, struck).feet }))
    .sort((a, b) => a.away - b.away);
  if (!nearest) return null;
  const isNearer = (one: Fighter): boolean =>
    canSee(battle, fighter, one) && feetBetween(grid, fighter, one) < nearest.away;
  return preyOf(battle, fighter).some(isNearer) ? null : goAtThing(battle, fighter, nearest.struck, feet, draw);
}

/** Has a fighter strike at a thing, going up to it first where it has to, or go as near that as it gets. */
function goAtThing(battle: Battle, fighter: Fighter, struck: StruckThing, feet: number, draw: Draw): Beat[] | null {
  const uses = ownUsesOf(battle, fighter, 'action');
  const best = bestBlowAt(battle, fighter, uses, struck, { feet, dread: dreadOf(battle, fighter) });
  if (best) {
    const whole = wholeOf(fighter, usesOf(battle, fighter, 'action'), best.use) ?? mostBlowsOf(uses, best.use);
    if (whole) return perform(battle, fighter, whole, {}, draw);
    return follow(battle, fighter, { ...best, aim: { targets: [struck.id] } }, feet, draw);
  }
  if (feet < FEET_A_CELL || fighter.spent.walks >= MOST_WALKS) return null;
  const { grid } = battle.ground;
  const reach = reachOfOwn(battle, fighter, Infinity, 0, 0);
  const farOf = (at: number): number =>
    Math.min(...struck.spots.map((spot) => feetBetween(grid, { at, span: fighter.span }, spot)));
  let near = fighter.at;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] < Infinity) || !reach.stops(cell)) continue;
    const gain = farOf(near) - farOf(cell);
    if (gain > 0 || (gain === 0 && reach.feet[cell] < reach.feet[near])) near = cell;
  }
  const way = wayTo(reach, near);
  if (way.length < ((fighter.up ?? 0) > 0 ? 1 : 2)) return null;
  fighter.spent.walks++;
  const beats = walk(battle, fighter, quietly(battle, fighter, way, feet), feet, draw, { aim: 0 });
  return beats.length > 0 ? beats : null;
}

/** The attack of several that strikes a blow the most often, where there is any and none is under way yet. */
function mostBlowsOf(uses: readonly Use[], { action: blow, pending }: Use): Use | undefined {
  if (pending) return undefined;
  const timesOf = ({ action }: Use): number =>
    action.kind === 'multi'
      ? action.steps.reduce((sum, { of, times }) => (of.includes(blow.name) ? sum + times : sum), 0)
      : 0;
  return uses.reduce<Use | undefined>(
    (best, use) => (timesOf(use) > (best ? timesOf(best) : 1) ? use : best),
    undefined
  );
}

/** Whether something puts a hand to a trap, or to a lock. */
function handlesIt(action: CreatureAction, what: Handled): boolean {
  return action.kind === 'handles' && action.handles === what;
}

/** Whether a fighter standing on a cell would stand over any of some others. */
function isOver({ ground: { grid } }: Battle, { span }: Fighter, at: number, cells: readonly number[]): boolean {
  return footprintOf(grid, { at, span }).some((cell) => cells.includes(cell));
}

/**
 * So much of a way as ends where it brings nobody else upon the side of whoever walks it: none of it where
 * they have come some way this turn, and otherwise the whole, for them not to stand there for ever.
 */
function quietly(battle: Battle, fighter: Fighter, way: number[], feet: number): number[] {
  if (!battle.rouses) return way;
  const { feet: spent, stops } = reachOfOwn(battle, fighter, feet, 0);
  for (let at = way.length - 1; at > 0; at--) {
    if (spent[way[at]] <= feet && stops(way[at]) && !battle.rouses(fighter, way[at])) return way.slice(0, at + 1);
  }
  return fighter.spent.feet > 0 ? way.slice(0, 1) : way;
}

/**
 * The leap at one bound that brings a fighter nearer an enemy, by the way still to go from where it comes down, than
 * the feet of moving it takes would; over what no way leads round, any that one leads on from.
 */
function boundNearer(battle: Battle, fighter: Fighter): { use: Use; aim: Aim } | null {
  const { cells } = battle.ground;
  const use = ownUsesOf(battle, fighter, 'bonus').find(({ action }) => action.kind === 'leap');
  if (use?.action.kind !== 'leap') return null;
  const way = wayToFoe(battle, fighter);
  const goal = way.at(-1) ?? besideFoe(battle, fighter);
  if (goal === undefined || goal === fighter.at) return null;
  const { feet } = standingAt(battle, fighter, goal, () => reachOfOwn(battle, fighter, Infinity, 0));
  const leapTo = boundsOf(battle, fighter, use.action);
  let best = -1;
  let least = feet[fighter.at] - (use.action.costs ?? 0);
  for (let cell = 0; cell < cells.length; cell++) {
    if (!(feet[cell] < least) || !leapTo(cell)) continue;
    best = cell;
    least = feet[cell];
  }
  return best < 0 ? null : { use, aim: { at: best } };
}

/** The cell nearest a fighter that it would have room on beside an enemy, whether a way leads there or not. */
function besideFoe(battle: Battle, fighter: Fighter): number | undefined {
  const { ground } = battle;
  const foes = preyOf(battle, fighter);
  const { isOpen } = gaitOn(ground, moverOf(fighter));
  const farOf = (at: number): number => feetBetween(ground.grid, fighter, { at, span: fighter.span });
  return [...ground.cells.keys()]
    .filter((at) => {
      const spot = { at, span: fighter.span };
      const isBeside = foes.some((foe) => feetBetween(ground.grid, spot, foe) <= FEET_A_CELL);
      return isBeside && isOpen(at);
    })
    .sort((a, b) => farOf(a) - farOf(b))[0];
}

/** Whether force shuts a fighter in, or a wall its foes left stands between it and every one of them. */
function hasNoWayOut(battle: Battle, fighter: Fighter): boolean {
  if (isShutIn(battle.ground, fighter)) return true;
  return isWalledIn(battle, fighter) && wayToFoe(battle, fighter).length < 1;
}

/**
 * Has a fighter that force shuts in with nothing there to strike at get out of it: to as near an enemy as it teleports;
 * or roll the sphere it is in nearer one, for when that is over, but for one that keeps away.
 */
function leaveForce(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  if (isCooling(fighter) || !hasNoWayOut(battle, fighter)) return null;
  const uses = (['bonus', 'action'] as const).flatMap((as) => ownUsesOf(battle, fighter, as));
  for (const use of uses) {
    const isLeap = use.cast?.spell.kind === 'step' || (use.action.kind === 'step' && use.action.on !== 'others');
    const aim = isLeap ? leapAim(battle, fighter, use) : null;
    if (aim) return perform(battle, fighter, use, aim, draw);
  }
  const roll = uses.find(({ action }) => action.kind === 'rolls');
  const at = roll && !temperOf(fighter).keepsAway ? rolledNearer(battle, fighter, preyOf(battle, fighter)) : undefined;
  return roll && at !== undefined ? perform(battle, fighter, roll, { at }, draw) : null;
}

/** How many places at the most one that a wall shuts in looks at to teleport to, for a way on from there. */
const WAYS_ON = 24;

/**
 * The cell a fighter may teleport to within so many feet that is the nearest to an enemy, out of any force, and, for
 * one a wall keeps from all of them, with a way on to one from there.
 */
function stepNearest(battle: Battle, fighter: Fighter, feet: number): number | undefined {
  const { ground } = battle;
  const foes = preyOf(battle, fighter);
  if (foes.length < 1) return undefined;
  const offOf = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(ground.grid, { at, span: fighter.span }, foe)));
  const isWalled = !isShutIn(ground, fighter);
  let left = WAYS_ON;
  for (const { at } of [...ground.cells.keys()]
    .map((cell) => ({ at: cell, off: offOf(cell) }))
    .sort((a, b) => a.off - b.off)) {
    if (!mayStepTo(battle, fighter, at, feet) || isShutIn(ground, { at, span: 1 })) continue;
    if (!isWalled || standingAt(battle, fighter, at, () => wayToFoe(battle, fighter).length > 0)) return at;
    if (--left < 1) return undefined;
  }
  return undefined;
}

/** The cell nearest an enemy that a leap through the air or out of the world gets to. */
function leapAim(battle: Battle, fighter: Fighter, use: Use): Aim | null {
  const { grid } = battle.ground;
  if (!use.cast && use.action.kind === 'step' && (use.action.byTrees !== undefined || use.action.anywhere)) {
    const at = use.action.anywhere ? undefined : strideNearer(battle, fighter, use.action);
    return at === undefined ? null : { at };
  }
  const far = use.cast ? rangeOfSpell(use.cast.spell) : use.action.kind === 'step' ? (use.action.distance ?? 30) : 30;
  if (hasNoWayOut(battle, fighter)) {
    const at = stepNearest(battle, fighter, far);
    return at === undefined ? null : { at };
  }
  const way = wayToFoe(battle, fighter);
  for (let at = way.length - 1; at > 1; at--) {
    const spot = { at: way[at], span: fighter.span };
    if (
      feetBetween(grid, fighter, spot) <= far &&
      hasSight(battle.ground, fighter, spot) &&
      isFree(battle, fighter, way[at])
    ) {
      return { at: way[at] };
    }
  }
  return null;
}

function isFree(battle: Battle, fighter: Fighter, cell: number): boolean {
  const { grid } = battle.ground;
  const cells = new Set(footprintOf(grid, { at: cell, span: fighter.span }));
  return !othersAbout(battle, fighter).some((one) => footprintOf(grid, one).some((other) => cells.has(other)));
}

/** What a place nobody has in sight is worth in feet of keeping away to one that may hide there. */
const COVER = 30;

/** What a place is worth in feet of keeping away to one that is mist where it would fall as it comes back out of it. */
const OVER_GAP = -100;

/**
 * The end of a turn with feet to spare: away from the enemy for one who strikes from afar and has one in
 * sight, nearer for the rest.
 */
function drawOff(battle: Battle, fighter: Fighter, feet: number, temper: Temper, draw: Draw): Beat[] | null {
  if (feet < 5 || fighter.spent.walks >= MOST_WALKS) return null;
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter);
  const beside = foes.some((foe) => canAct(foe) && feetBetween(grid, foe, fighter) <= 5);
  const slip = ownUsesOf(battle, fighter, 'bonus').find((use) => use.action.kind === 'slip');
  if (slip && beside && feet >= 10 && fighter.hp < fighter.maxHp) return perform(battle, fighter, slip, {}, draw);
  const flees =
    (temper.keepsAway && seesFoe(battle, fighter, foes, Infinity)) ||
    fighter.spent.slipped === true ||
    isIdleShape(fighter);
  if (!flees) {
    const struck = foes.some((foe) => feetBetween(grid, foe, fighter) <= 10);
    const beats = struck ? [] : approach(battle, fighter, feet, draw);
    return beats.length > 0 ? beats : riseOut(battle, fighter, feet, draw);
  }
  const dread = isIdleShape(fighter) ? 0 : dreadOf(battle, fighter);
  const away = ({ cell, up }: Stand): number =>
    Math.min(
      60,
      ...foes.map((foe) =>
        isBeyond(battle, foe, up) ? Infinity : feetBetween(grid, { at: cell, span: fighter.span, up }, foe)
      )
    );
  const mayHide = hidingOf(battle, fighter) !== undefined;
  const cover = ({ cell: at, up = fighter.up }: Stand): number =>
    mayHide && isOutOfSight(battle, { ...fighter, at, up }) ? COVER : 0;
  const held = ({ cell: at }: Stand): number =>
    isIdleShape(fighter) && isOverGap(battle, { at, span: fighter.span }) ? OVER_GAP : 0;
  const worthOf = (stand: Stand): number => away(stand) + cover(stand) + held(stand) - stand.cost * 4;
  let best: Stand = { cell: fighter.at, cost: 0, ...(isOnWing(battle, fighter) ? { up: fighter.up ?? 0 } : {}) };
  let most = worthOf(best) + 5;
  for (const aim of heightsFor(battle, fighter, temper)) {
    const reach = reachOfOwn(battle, fighter, feet, dread, aim);
    for (const stand of standsOf(battle, fighter, reach, feet, temper, aim)) {
      const worth = worthOf(stand);
      if (worth > most) {
        most = worth;
        best = stand;
      }
    }
  }
  if (!best.reach || isAsItIs(fighter, best)) return null;
  fighter.spent.walks = MOST_WALKS;
  const beats = walk(battle, fighter, wayTo(best.reach, best.cell), feet, draw, { aim: best.up });
  return beats.length > 0 ? beats : null;
}

/**
 * Has one that goes through the air rise straight up out of the reach of its foes at the end of its turn, with feet to
 * spare for that and nobody getting a blow at it as it does; nothing for one that is out of that already.
 */
function riseOut(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] | null {
  if (!isOnWing(battle, fighter)) return null;
  const up = outOfReach(battle, fighter);
  if (up <= (fighter.up ?? 0)) return null;
  const reach = reachOfOwn(battle, fighter, feet, dreadOf(battle, fighter), up);
  if (!reach.stops(fighter.at) || reach.dread[fighter.at] > 0) return null;
  fighter.spent.walks = MOST_WALKS;
  const beats = walk(battle, fighter, wayTo(reach, fighter.at), feet, draw, { aim: up });
  return beats.length > 0 ? beats : null;
}

/** Has a fighter get to where it strikes from as something made of several lets it first, out of its own turn. */
function getBefore(battle: Battle, fighter: Fighter, action: CreatureAction, cell: number, draw: Draw): Beat[] {
  if (leapBefore(action) !== undefined) return stepTo(battle, fighter, cell, draw);
  const feet = feetBefore(battle, fighter, action);
  return asItGoes(fighter, action, () =>
    walk(battle, fighter, wayTo(reachOfOwn(battle, fighter, feet, 0), cell), feet, draw)
  );
}

/** The legendary action a creature left to itself takes, the one of the most worth for what it costs. */
function* bestLegendary(battle: Battle, fighter: Fighter, temper: Temper): Slow<Plan | null> {
  let best: Plan | null = null;
  for (const action of fighter.creature.legendary ?? []) {
    const plan = yield* planning(battle, fighter, 'legendary', 0, temper, action);
    if (!plan) continue;
    const worth = plan.worth / (action.cost ?? 1);
    if (!best || worth > best.worth) best = { ...plan, worth };
  }
  return best;
}

/**
 * Every legendary action whoever plays a creature may have it take as things stand, by what tells each from the others:
 * one for each it goes for that it may be turned on, as well done as it would by itself.
 */
function* legendaryOpen(battle: Battle, fighter: Fighter, temper: Temper): Slow<Map<string, Plan>> {
  const all = new Map<string, Plan>();
  for (const action of fighter.creature.legendary ?? []) {
    for (const one of preyOf(battle, fighter)) {
      fighter.spent.goesFor = [one.id];
      const plan = yield* planning(battle, fighter, 'legendary', 0, temper, action);
      fighter.spent.goesFor = undefined;
      if (!plan) continue;
      const key = `${action.name}/${plan.aim.targets?.join('+') ?? plan.aim.at ?? ''}`;
      if (!all.has(key)) all.set(key, plan);
    }
  }
  return all;
}

/**
 * The legendary action a creature takes at the end of the turn of another: what whoever plays it picks out of all it
 * may, or what it settles on by itself; none where there is nothing to take, or nothing is picked.
 */
function* legendaryPicked(battle: Battle, fighter: Fighter): Slow<Plan | null> {
  const temper = temperOf(fighter);
  if (!battle.asking || battle.asking.byItself(fighter)) return yield* bestLegendary(battle, fighter, temper);
  const open = yield* legendaryOpen(battle, fighter, temper);
  if (open.size < 1) return null;
  const options = [...open].map(([id, { use, aim }]): AskOption => {
    const { name, cost = 1 } = use.action;
    const [at, ...more] = aim.targets ?? [];
    return { id, name, ...(at && more.length < 1 ? { at } : {}), ...(cost > 1 ? { takes: cost } : {}) };
  });
  const left = legendaryUsesOf(battle.ground.grid, fighter) - (fighter.legendaryUsed ?? 0);
  const pick = decide(battle, fighter, { is: 'legends', who: fighter.id, left }, options, () => PASS);
  return open.get(pick) ?? null;
}

/** A legendary action taken at the end of somebody else's turn, or nothing where none is (see {@link legendaryPicked}). */
export function takeLegendary(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return atOnce(takingLegendary(battle, fighter, draw));
}

/** The same, to be broken off as it is worked out (see `inSlices`). */
export function* takingLegendary(battle: Battle, fighter: Fighter, draw: Draw): Slow<Beat[]> {
  if (!canAct(fighter) || !fighter.creature.legendary?.length) return [];
  const best = yield* legendaryPicked(battle, fighter);
  if (!best) return [];
  const { use, aim, cell } = best;
  const beats: Beat[] = [
    { is: 'use', who: fighter.id, name: use.action.name, as: 'legendary', targets: aim.targets ?? [] },
  ];
  if (cell !== fighter.at) beats.push(...getBefore(battle, fighter, use.action, cell, draw));
  const done = perform(battle, fighter, use, aim, draw);
  const cast = use.action.kind === 'spells' && use.action.spells.length > 1 && done.find((beat) => beat.is === 'use');
  if (cast) beats[0] = cast;
  beats.push(...done.filter((beat) => beat.is !== 'use'));
  const onward = 'onward' in use.action && canAct(fighter) ? use.action.onward : undefined;
  const to = onward && bestGoing(battle, fighter, onward);
  if (onward && to !== undefined) beats.push(...goOff(battle, fighter, use.action.name, onward, to, draw));
  while (fighter.spent.pending?.length && canAct(fighter)) {
    const plan = bestPlan(battle, fighter, 'action', 0, temperOf(fighter));
    if (!plan) break;
    beats.push(...perform(battle, fighter, plan.use, plan.aim, draw));
  }
  fighter.spent.pending = undefined;
  return beats;
}

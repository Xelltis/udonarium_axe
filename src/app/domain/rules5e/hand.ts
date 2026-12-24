import { gatherUp, strewnBy } from '@axe/domain/rules5e/ammo';
import { LOOKS_AGAIN, mayLookAgain } from '@axe/domain/rules5e/averting';
import { reachesMind } from '@axe/domain/rules5e/bared-thoughts';
import { castsNow } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { comesAt, fighterOf, freshTurn, isDown, isUp, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  footprintOf,
  hasLine,
  isEthereal,
  isThrownArea,
  type LineGoing,
  pitOf,
  type Reach,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { isBent } from '@axe/domain/rules5e/bending';
import {
  bendsOffered,
  bentBehind,
  bentKeyOf,
  bentKeyPart,
  type HandBend,
  type HandKeep,
  type HandThrough,
  keepOffered,
  readBentKey,
  throughOffered,
} from '@axe/domain/rules5e/bent-keys';
import { berriesLeft } from '@axe/domain/rules5e/berries';
import { asItIsBid, bid, type Bidding, biddingBehind, biddingsOf, keyOfBidding } from '@axe/domain/rules5e/bidding';
import {
  areaOfSpell,
  type AreaPick,
  areaPickOf,
  attackOfSpell,
  blowsOfDeed,
  castsMagic,
  caughtIn,
  feetToThing,
  goesByFoes,
  goingOfSpell,
  isMeantFor,
  isPast,
  isPotent,
  mayBePicked,
  mayPutAreaAt,
  mostAlong,
  onward,
  pickedIn,
  rangeOfSpell,
  scaled,
  slotsOfLevelLeft,
  sparesFriends,
  type SpellCast,
  takesHoldOf,
  type Use,
} from '@axe/domain/rules5e/blows';
import { boundsOf } from '@axe/domain/rules5e/bounding';
import { mayBurrowTo } from '@axe/domain/rules5e/burrowing';
import { calledStill } from '@axe/domain/rules5e/called-out-of';
import {
  calledCells,
  firstCallingPlace,
  mayCallTo,
  mayCallToAll,
  mostPlaced,
} from '@axe/domain/rules5e/calling-places';
import { highestUnder } from '@axe/domain/rules5e/ceilings';
import { blastOfThrow, mayHandTo, mayThrowTo } from '@axe/domain/rules5e/charges';
import {
  bestAim,
  dreadOf,
  leapsFrom,
  likeliestPicks,
  outlookOf,
  saveOutlook,
  standingAt,
  temperOf,
} from '@axe/domain/rules5e/choose';
import { climbUp, mayClimb, mayPutLadderAt, mayRope } from '@axe/domain/rules5e/climbing';
import { isCloud } from '@axe/domain/rules5e/cloud-forms';
import { placesToCommand } from '@axe/domain/rules5e/commanding';
import { cellsToward, compelledWay, moveCompelled } from '@axe/domain/rules5e/compelled';
import { canAct, feetLeft, isHeldBack, traitOf } from '@axe/domain/rules5e/conditions';
import { maySendServant } from '@axe/domain/rules5e/conjured-helpers';
import { ruinablesOf } from '@axe/domain/rules5e/corroding';
import { curingBy, endableFromStore, givesBackTo } from '@axe/domain/rules5e/curing';
import { cellsDown, DOWN_WAYS, type DownWay, goDown, waysDown } from '@axe/domain/rules5e/descending';
import { designableBy } from '@axe/domain/rules5e/designating';
import { dismiss, dismissable, mayDismiss } from '@axe/domain/rules5e/dismissing';
import { spellsOn, sphereDispelled } from '@axe/domain/rules5e/dispel';
import { isDivided, missingOf } from '@axe/domain/rules5e/divided-healing';
import { placesToSend } from '@axe/domain/rules5e/dominating';
import { isLostWith, isRuinedWith, pickUp, pickUpsOf } from '@axe/domain/rules5e/dropped-weapons';
import { edgesToEat } from '@axe/domain/rules5e/dug-ways';
import { ANOINTS, makeOintment, toAnoint } from '@axe/domain/rules5e/eye-ointment';
import { mayTend, tendingOf } from '@axe/domain/rules5e/festering';
import { aidOddsOf, mayAid } from '@axe/domain/rules5e/first-aid';
import { isLoathTo, isUpFor, mayStrikeAt } from '@axe/domain/rules5e/fit-for';
import { waysToBurst } from '@axe/domain/rules5e/fixtures';
import { mayThrowInto } from '@axe/domain/rules5e/flinging';
import { goesByAir, isOnWing } from '@axe/domain/rules5e/flying';
import {
  asksOfGear,
  cellsOfGear,
  gearOdds,
  gearPlaces,
  isGearFor,
  isOfGear,
  leftOfGear,
} from '@axe/domain/rules5e/gear-deeds';
import { maySend, maySendTo, waysOff } from '@axe/domain/rules5e/going';
import { releasable, release, unpin } from '@axe/domain/rules5e/grappling';
import { orderGuardian, toBeOrdered } from '@axe/domain/rules5e/guardian-bond';
import { laidOn } from '@axe/domain/rules5e/had-things';
import { againOf, type HandAgain } from '@axe/domain/rules5e/hand-again';
import {
  branchesTo,
  mayAimAt,
  mayBothBe,
  outlookAt,
  reachesThing,
  thingsToAimAt,
  turnsOnThings,
} from '@axe/domain/rules5e/hand-things';
import { handleable, handleOne } from '@axe/domain/rules5e/hands';
import { againstOf, ownContestOf } from '@axe/domain/rules5e/harm';
import { isHurriedTo, spendsHaste } from '@axe/domain/rules5e/hastened';
import { helpedAtBy, mayAssist } from '@axe/domain/rules5e/helping';
import { chanceToSway, mayUrge, urgingCheckOf, urgingsOf } from '@axe/domain/rules5e/influencing';
import { pouchNameOf } from '@axe/domain/rules5e/item-names';
import { mayTurnLampTo } from '@axe/domain/rules5e/lamp-deeds';
import { asItLashes, isLasher, keyOfLash, type Lash, lash, lashBehind, lashesLeft } from '@axe/domain/rules5e/lashing';
import { lackingFor } from '@axe/domain/rules5e/leisurely';
import { loft, loftedBy, loftLeft } from '@axe/domain/rules5e/levitating';
import { mayFetch } from '@axe/domain/rules5e/loose-things';
import {
  askedByHand,
  askedOfHand,
  handFor,
  outlookOfHand,
  placesOfHand,
  takenByHand,
} from '@axe/domain/rules5e/made-hand-uses';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import { asStep, timesThrough } from '@axe/domain/rules5e/many-blows';
import { inEachMastery } from '@axe/domain/rules5e/masteries';
import { mayPoreOver, toStudy } from '@axe/domain/rules5e/mere-images';
import { asTurnOf, mountLedBy, onFoot } from '@axe/domain/rules5e/mounted';
import { mayUseOther } from '@axe/domain/rules5e/noting-blows';
import { asksOutside, placesOutside } from '@axe/domain/rules5e/outside-spells';
import { passageAimedAt } from '@axe/domain/rules5e/passages';
import { mayPickPocketOf } from '@axe/domain/rules5e/picking-pockets';
import { caughtOver, cellsOver, placesFit } from '@axe/domain/rules5e/places';
import { mayComeBackTo } from '@axe/domain/rules5e/pocketing';
import {
  HAND_POISE,
  mayPoise,
  poise,
  POISED_MOVE,
  poisedCells,
  poisedToward,
  READY,
} from '@axe/domain/rules5e/poising';
import { bodyOf, isAbleWithin, isPossessed, leaveBody, mayLeave } from '@axe/domain/rules5e/possessing';
import { landingsOf } from '@axe/domain/rules5e/pouncing';
import { isInRepose, raises } from '@axe/domain/rules5e/raising';
import { mayReadMind } from '@axe/domain/rules5e/reading-minds';
import { heldBy, mayHoldAll } from '@axe/domain/rules5e/reasserting';
import { LIGHTS_EACH, mayRelight } from '@axe/domain/rules5e/relighting';
import {
  cellsToGetOff,
  getOff,
  getOn,
  isFitToRide,
  mayGetOn,
  mayLeadNow,
  mayTurnReins,
  mountsBeside,
  turnReins,
} from '@axe/domain/rules5e/riding';
import type {
  Ability,
  CreatureAction,
  Curable,
  EffectArea,
  HitEffect,
  OrderSort,
  PlainAction,
  PooledHealing,
  SaveAsked,
  ShapeAsked,
  SmallAction,
  Spell,
} from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { isSent, sendingOut, sentTo } from '@axe/domain/rules5e/sent-weapons';
import { isPicked, mayTakeShape, pickedUsesOf, readShapeWay, reshapedBy } from '@axe/domain/rules5e/shape-ways';
import { castingFrom } from '@axe/domain/rules5e/shared-senses';
import { mayDoffShield, mayDonShield } from '@axe/domain/rules5e/shields';
import { groundUnshut, mayLift, mayRollTo, rollingOf, shutInAt } from '@axe/domain/rules5e/shutting';
import { underSky } from '@axe/domain/rules5e/skies';
import { PACT_SLOTS, slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import { blastsFrom, caughtByBlast, isFiery, kegsInReach } from '@axe/domain/rules5e/snares';
import { mayWatchFrom } from '@axe/domain/rules5e/spell-eyes';
import type { MaterialNeeded } from '@axe/domain/rules5e/spell-materials';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { isForLed, keyOfSpur, type Spur, spurBehind } from '@axe/domain/rules5e/spurring';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { movedAlong, shiftReachOf, whereShifted } from '@axe/domain/rules5e/standing-spells';
import { broughtAlong, mayBring, mayStepBy } from '@axe/domain/rules5e/striding';
import { isStruckThing, type StruckThing, thingIn } from '@axe/domain/rules5e/struck-things';
import { crawlOut, feetOut, mayCrawlOut } from '@axe/domain/rules5e/swallowing';
import { finishSaid, isDoneAsSaid } from '@axe/domain/rules5e/talked-into';
import { type Asked, type Asking, askingOf, mayAsk } from '@axe/domain/rules5e/telling';
import { toHand, waysToHand } from '@axe/domain/rules5e/thieving';
import { mayRuleAt } from '@axe/domain/rules5e/tides';
import { hasOneToEnd } from '@axe/domain/rules5e/trembling';
import { lookAgain } from '@axe/domain/rules5e/turn-bounds';
import { unmadeAt } from '@axe/domain/rules5e/unmaking';
import {
  deedNamed,
  doPlain,
  drawnFromPool,
  freeingOf,
  holdOn,
  isOffHand,
  mayFree,
  mayRouse,
  perform,
  PLAIN_NAMES,
  standUp,
  usesOf,
  wholeOf,
} from '@axe/domain/rules5e/uses';
import { mayStepTo, reachFor, walk } from '@axe/domain/rules5e/walking';
import { mayLayWall, struckByWall } from '@axe/domain/rules5e/wall-hand';
import { layWall, type WallLaid } from '@axe/domain/rules5e/walls';
import { isOfWater, type WaterChoices, waterChoicesOf } from '@axe/domain/rules5e/water-choices';
import { goesByOrders, handOver } from '@axe/domain/rules5e/whose-hand';
import { dress, mayDress } from '@axe/domain/rules5e/worn-in-shape';
import { mayYield, turnYielding, yieldingName } from '@axe/domain/rules5e/yielding';

/** What has to be pointed at before a use is done. */
export const HAND_ASKS = [
  'nothing',
  'foe',
  'ally',
  'anyone',
  'around',
  'place',
  'wall',
  'places',
  'hit',
  'poise',
] as const;
/**
 * Nobody; one of the other side; one of the own side; one of either; the ground about the fighter itself, to
 * see whom it takes in; a cell; the cells a wall runs along (see {@link HandOrder.wall}); the cells of the
 * several places it is put at (see {@link HandOrder.points}); what the hit just struck, which nobody points at (see `HandUse.struck`); or
 * what to wait for before it is done (see {@link poisesOf}).
 */
export type HandAsks = (typeof HAND_ASKS)[number];

/** Something a hand may have a fighter do in its turn. */
export interface HandUse {
  /** What tells it from everything else the fighter can do, the same wherever the same fight is read. */
  readonly key: string;
  readonly as: 'action' | 'bonus';
  /**
   * What sort of thing it is; `pickUp` is the picking up of a weapon of its own, which {@link HandUse.name} names, and
   * `draw` and `stow` the taking in hand and the putting away of one, or of a magic thing it holds to use; `gather` is
   * the looking for what it shot; `release` the letting go of somebody it holds, whose id that is, and `mount` the
   * getting on the back of somebody, whom it `leads` then or lets go as that likes; `poise` is the
   * getting ready to do something with its reaction, one of {@link poisesOf} to be chosen then, `dismiss` the ending
   * of a spell of its own, whose id that is, `anoint` the making of ointment for rotting eyes, and `dress` the putting
   * on of what fell off it as it took a shape.
   */
  readonly sort:
    | 'blow'
    | 'spell'
    | 'deed'
    | 'item'
    | 'plain'
    | 'pickUp'
    | 'draw'
    | 'stow'
    | 'gather'
    | 'release'
    | 'mount'
    | 'poise'
    | 'dismiss'
    | 'anoint'
    | 'dress';
  /** The English name of it, the id of the spell, or what something out of the pouch goes by. */
  readonly name: string;
  /** The spell of a scroll, by its id. */
  readonly scroll?: string;
  readonly asks: HandAsks;
  /** The most it may be turned on at once. */
  readonly most: number;
  /**
   * How many shots of a spell, its rays or its darts, its caster shares out among those it is turned on, more than one
   * at the same one as well: whoever is named so many times in its order gets so many (see `shotsAt`).
   */
  readonly shots?: number;
  /** The hit points it restores altogether, which whoever does it divides among those it is turned on (see `Spell.divided`). */
  readonly divides?: number;
  /** Whether what it divides so brings nobody past half of all they have. */
  readonly toHalf?: boolean;
  /** Whether it may be done with nobody picked, as those picked only come along with whoever does it. */
  readonly alone?: true;
  /** What it is asked for through, where it is a spell no other way at hand (see `ActionBase.asked`). */
  readonly from?: string;
  /** How many long rests more it takes to come back, or how many days, where one rest does not do that. */
  readonly awaits?: { readonly rests?: number; readonly days?: number };
  /** How many blows it comes to. */
  readonly times: number;
  /** How often it may still be done before a rest, where that is counted. */
  readonly left?: number;
  /** The level of the slot a spell takes, or that is spent to give back a use of what casts it. */
  readonly slot?: number;
  /** Whether that slot is one of the pact of a warlock, which stand beside those of another calling. */
  readonly pact?: true;
  /** The calling whose spell it is, for one who follows several. */
  readonly calling?: string;
  /** How many of what is left of a thing go into it, where that is chosen, and the level a spell is cast at by that. */
  readonly charges?: { readonly count: number; readonly level: number };
  /** The magic item a spell is cast with, where it is out of none of the caster's own, by what that goes by. */
  readonly castWith?: string;
  /** The rod whose energy its slot is made of, where it is none of the fighter's own. */
  readonly rod?: string;
  /** The level it was cast into the thing at that it is cast out of now (see `listsKept`). */
  readonly keptAt?: number;
  /** Whether what is left of it are minutes it goes on for, and not times it may be done (see `SmallAction.byMinutes`). */
  readonly byMinutes?: true;
  /** Whether the spell is cast as a ritual, ten minutes longer and out of no slot. */
  readonly ritual?: true;
  /** The turns it takes to cast the spell from here on, this one among them, where that is more than one. */
  readonly chants?: number;
  /**
   * The way of a spell's it is cast, where the spell has several, or that a spell standing is turned again; the mastery
   * a blow is struck with, where that is chosen (see `AttackAction.masteries`); or the shape it is changed into by it
   * (see `changesOf`).
   */
  readonly way?: string;
  /**
   * The way of its spell and the shape chosen for whom that turns or makes out of a thing, by the id of a creature or a
   * thing, where its {@link way} is made of those (see `pickedUsesOf`).
   */
  readonly how?: string;
  readonly form?: string;
  /** Whether its way is the shape of a creature whoever does it takes, by the id of that (see `ShapeAsked.chosen`). */
  readonly isForm?: true;
  /** Whether that shape is one whoever does it has of its own, by the id of that (see `Creature.shifts`). */
  readonly isOwnShape?: true;
  /** Whether that is the shape of whom it calls up instead, with the kind that is to be of (see `readCallWay`). */
  readonly isCalled?: true;
  /** How many it calls up that way that are put at places of their own, where that is more than one. */
  readonly calls?: number;
  /** Whether that shape has no hit points, so that whoever takes it goes on with its own. */
  readonly keepsHp?: true;
  /** Whether whoever takes that shape gains its hit points as temporary ones over their own. */
  readonly lendsHp?: true;
  /**
   * How far it carries off what of the one it is turned on it puts on a cell to be chosen: a weapon it pulls out of
   * their hands (see `HitEffect.disarms`), or themselves, whom it `lifts` off the ground too where that is chosen
   * (see `HitEffect.flung`), or pushes there straight, and `up` where it may (see `HitEffect.thrust`).
   */
  readonly carries?: {
    readonly feet: number;
    readonly lifts?: boolean;
    /**
     * Whether it is the one doing it who goes there, whom it is turned on coming out beside them (see `Spell.brings`).
     */
    readonly goesToo?: true;
    readonly isPushed?: boolean;
    readonly up?: boolean;
    /** Whether it is thrown out of the grip of the one doing it, where others may be as well (see `mayThrowInto`). */
    readonly isThrown?: true;
  };
  /** How its caster picks among those its area catches once it is put, where its caster does (see `areaPickOf`). */
  readonly picks?: AreaPick;
  /** What its caster may ask of it, where it is a spell that answers questions. */
  readonly asking?: Asking;
  /** What the hit just struck, on which a spell cast immediately after it is cast (see `hitFor`). */
  readonly struck?: string;
  /**
   * Whether the rules let it be turned on those of the other side as well: what harms, on a friend, and what helps, on
   * a foe, where it is of any creature and neither of enemies alone nor of the willing.
   */
  readonly whoever?: true;
  /** Whether it is a blow struck from afar and nothing else. */
  readonly isFar?: boolean;
  /** Whether it takes neither the action of the turn nor the bonus action. */
  readonly isFree?: boolean;
  /**
   * Whether it takes the action more a fighter has for being hastened, its own left to it (see `spendsHaste`):
   * `'ahead'`, where it is the one attack made so before the several its own action begins.
   */
  readonly hurried?: true | 'ahead';
  /** Whether it points those a spell of the fighter's compels the way each is to move (see `BoonGiven.compelled`). */
  readonly steers?: boolean;
  /** What it does with a spell of the fighter's own that is still going on, where it does no more than that. */
  readonly again?: HandAgain;
  /** Whether it evokes again what a spell put in the hand and its caster let go of (see `Spell.inHand`). */
  readonly evokes?: boolean;
  /** Whether it can be done now; one whose action is spent, or that is used up, is still told of. */
  readonly isReady: boolean;
  /** Who does it at the fighter's word, where that is a chain it has brought to life or its familiar. */
  readonly by?: string;
  /** Whether it leads whom it gets on the back of, from then on. */
  readonly leads?: true;
  /** Whether it is struck with a weapon out of the fighter's hands till that is picked up, or one that is `ruined`. */
  readonly lost?: boolean;
  /** Whether it is struck with a weapon that has corroded till it is of no more use. */
  readonly ruined?: boolean;
  /** What it only waits for before it can be done: a blow of a light weapon, or the action of the turn. */
  readonly after?: 'blow' | 'action';
  /** Whether it is getting on the back of one that has not the saddle on it that nobody rides such a creature without. */
  readonly unsaddled?: true;
  /** What casting it takes that has a price and the party has not (see `lackingFor`). */
  readonly lacks?: readonly MaterialNeeded[];
  /** What else the store of healing it draws on may end, and at what cost, where it heals out of one. */
  readonly pooled?: PooledHealing;
}

/** What a hand asks of a fighter whose turn it is. */
export interface HandOrder {
  /** The use of {@link HandUse.key}, or a walk and no more, or getting up. */
  readonly key: string;
  /** Whom it is turned on. */
  readonly targets?: readonly string[];
  /** Those spared it of whom its area catches, where its caster spares whom it picks (see `areaPickOf`). */
  readonly spared?: readonly string[];
  /** The cell it is turned on. */
  readonly at?: number;
  /** How many feet above the ground of that cell to put whom it moves, where it moves one (see `HitEffect.flung`). */
  readonly up?: number;
  /** The weapon to pull away and put at that cell, where it pulls one away (see `HitEffect.disarms`). */
  readonly item?: string;
  /** The cell to walk to first. */
  readonly to?: number;
  /**
   * How many feet up off the ground to be there, for one that goes through the air, the cell it is at being one to go
   * to as well then (see {@link handHeights}); as high as it is where nothing is said.
   */
  readonly aloft?: number;
  /** The points drawn out of a store of healing to heal with (see `PooledHealing`). */
  readonly amount?: number;
  /** The hit points each of those it is turned on gets, in the order they are named, where it divides them. */
  readonly shares?: readonly number[];
  /** What a store of healing is drawn on to end (see `PooledHealing`). */
  readonly cures?: readonly Curable[];
  /** Where and how it lays the wall it raises, where it raises one. */
  readonly wall?: WallLaid;
  /** The cells of the places it is put at, where it comes in several (see `Spell.places`). */
  readonly points?: readonly number[];
  /** What it asks of a spell that answers questions (see `HandUse.asking`). */
  readonly asked?: Asked;
  /** Whether it is turned on whoever is named, of the side it is not looked to do so to as well (see `HandUse.whoever`). */
  readonly whoever?: true;
}

export const HAND_WALK = 'walk';
export const HAND_STAND = 'stand';
/** The order to climb as far up out of a pit as one may. */
export const HAND_CLIMB = 'climb';
/** The orders to go down into an open pit, holding on to the wall of it and at a jump (see `goDown`). */
export const HAND_DOWN = { climbs: 'climbDown', jumps: 'jumpDown' } as const satisfies Record<DownWay, string>;
/** The order to get out of the dead creature one is inside of, as far as one's feet take one. */
export const HAND_CRAWL = 'crawl';
/** The order to look again at whom one keeps one's eyes off (see `lookAgain`). */
export const HAND_LOOK = 'look';
/** The order that has whoever does what it was told in words be done with that (see `finishSaid`), and its name. */
export const HAND_DONE = 'done';
export const DONE_AS_SAID = 'Finish What Was Asked';
/** The key of letting the hit just struck go, without casting on it what is cast immediately after one. */
export const HAND_LET_HIT_GO = 'letHitGo';
/** What a hand asks to have whoever is in the body of another leave it (see `leaveBody`). */
export const HAND_LEAVE = 'leave';
/** What a hand asks to have a guardian told to cast the spell it holds (see `orderGuardian`). */
export const HAND_ORDER = 'order';
/** The key of moving the way a spell compels the fighter to, which it may do after its action (see `compelledWay`). */
export const HAND_COMPELLED = 'compelled';
/** What the key of picking up a weapon begins with, the name of the attack made with it following after a slash. */
export const HAND_PICK = 'pick';
/** What the key of taking a weapon in hand begins with, and that of putting one away, its name following after a slash. */
export const HAND_DRAW = 'draw';
export const HAND_STOW = 'stow';
/** The key of searching for what was shot in the last fight, and what that goes by (see `gather`). */
export const HAND_GATHER = 'gather';
export const GATHERS = 'Gather Ammunition';
/** The key of putting on again what fell off a fighter as it took a shape, and what that goes by (see `dress`). */
export const HAND_DRESS = 'dress';
export const DRESSES = 'Put On Equipment';
/** The key of making ointment for the rotting eyes of one of its own (see `makeOintment`). */
export const HAND_ANOINT = 'anoint';
/** The key of going on without those a fighter holds, or of dragging them along again (see `TurnSpent.leaves`). */
export const HAND_DRAG = 'drag';
/** What the key of letting go of somebody a fighter holds begins with, the id of that one following after a slash. */
export const HAND_RELEASE = 'release';
/** The key of ending what the fighter concentrates on, which takes nothing of the turn. */
export const HAND_UNHOLD = 'unhold';
/** The key of letting every save the fighter is asked for fail till its next turn, or of rolling them again. */
export const HAND_YIELD = 'yield';
/** Going up or down where a spell of its own holds a creature up in the air (see `BoonGiven.lofted`). */
export const HAND_LOFT = 'loft';
/**
 * What the key of getting on the back of somebody begins with, the id of that one following after a slash: to lead it, or
 * to have it go as it likes.
 */
export const HAND_LEAD = 'lead';
export const HAND_RIDE = 'ride';
/** The orders to get down from one's mount, and to take the lead of that or let it go as it likes. */
export const HAND_GET_OFF = 'getOff';
export const HAND_REINS = 'reins';
/** What the order to put an end to a spell of one's own begins with, before the id of that. */
export const HAND_DISMISS = 'dismiss';

/** What a use has to look forward to against one it is turned on. */
export interface Prospect {
  readonly who: string;
  /** The cell to do it from, which is where the fighter stands unless it has to walk there first. */
  readonly from: number;
  /** Whether that is one of the side it is not looked to be turned on (see {@link HandUse.whoever}). */
  readonly isOther?: true;
  /** The feet of that walk. */
  readonly feet: number;
  /** Whether the walk draws a blow from somebody left behind. */
  readonly isDaring: boolean;
  /**
   * What the two numbers stand for: a blow landing, a save failed, what never misses, what is healed, a check made
   * that frees one held (see `check`), or neither.
   */
  readonly is: 'hit' | 'fails' | 'sure' | 'heals' | 'frees' | 'helps';
  /** How likely it is, from nought to one. */
  readonly chance: number;
  /** The hit points it comes to on the average, once it does, each time it does. */
  readonly amount: number;
  /** How many times over it comes to that with nobody else it is turned on, as rays and darts do. */
  readonly times: number;
  /** The check that frees one held, with the skill it is made with and the DC, where that is what it is. */
  readonly check?: { readonly ability: Ability; readonly skill?: string; readonly dc: number };
  /** What the cover between them, creatures in the way among it, adds to its armour class: half, or three quarters. */
  readonly cover?: 2 | 5;
}

/** What something is likely to come to against somebody, wherever it is done from. */
export type Outlook = Pick<Prospect, 'is' | 'chance' | 'amount' | 'times' | 'check' | 'cover'>;

/** What a use turned on a cell takes in. */
export interface Taken {
  readonly cells: readonly number[];
  readonly caught: readonly TakenOne[];
  /** How its caster picks among those its area catches, where the caster does (see `areaPickOf`). */
  readonly pick?: AreaPick;
  /** Whether it strikes one of those alone, as what a spell sends out does (see `isSent`). */
  readonly strikes?: true;
  /** Whether those are the cells one that is called up comes to stand on, which catches nobody. */
  readonly comes?: true;
}

/** One a use turned on a cell takes in. */
export interface TakenOne {
  readonly who: string;
  readonly isFriend: boolean;
  /**
   * Whether it is cast on them as its caster would pick for itself, of those its area catches that its caster may
   * pick (see `likeliestPicks`, `mayBePicked`); left out for one it takes in whoever picks what.
   */
  readonly isPicked?: boolean;
  /** Whether it is not where it is put, and only told of for its caster to have it leave them alone there after. */
  readonly isBeyond?: true;
}

/** Where a hand may walk a fighter to. */
export interface HandReach {
  /** Every cell it can stop on within the feet it has left. */
  readonly cells: readonly number[];
  readonly feetTo: (cell: number) => number;
  /** The way to a cell, round whoever would strike at it where there are feet enough for that. */
  readonly wayTo: (cell: number) => number[];
  /** Whether the way to a cell draws a blow. */
  readonly isDaring: (cell: number) => boolean;
  /** How many feet up off the ground it comes to be there, where it goes through the air. */
  readonly upAt: (cell: number) => number | undefined;
}

/** How many feet up off the ground one that goes through the air may mean to be as it goes, from the least to the most. */
export interface HandHeights {
  readonly now: number;
  readonly least: number;
  readonly most: number;
}

/** One use found behind a key: the attack of several it has to be begun by, and itself. */
export interface Found {
  readonly first?: Use;
  readonly use?: Use;
  readonly plain?: PlainAction;
  /**
   * The skill or the tool that is about, where it helps somebody at a check, or urges a creature by one (see
   * `helpedAtBy`, `urgingsOf`).
   */
  readonly at?: string;
}

const DAY_S = 24 * 60 * 60;

const PLAIN: readonly PlainAction[] = [
  'dodge',
  'slip',
  'dash',
  'hide',
  'search',
  'study',
  'help',
  'escape',
  'free',
  'assist',
  'influence',
  'rouse',
  'aid',
  'tend',
  'rope',
  'disarm',
  'unlock',
  'burst',
  'don',
  'doff',
];
/** Spells nobody casts in their own turn by a hand: what breaks another off, and what only words tell of. */
const UNASKED = ['counter', 'text'];

/**
 * Everything a hand may have a fighter do in its turn, whether or not it still can: its blows, its spells
 * at every level it has a slot for, what else it knows, and what anybody may do.
 */
export function handUsesOf(
  battle: Battle,
  fighter: Fighter,
  { now, everything }: LookedOver = lookOver(battle, fighter)
): HandUse[] {
  const all = [...everything()].map(([key, found]) => told(battle, fighter, key, found, now().has(key)));
  const leaves = leaving(battle, fighter);
  if (!canAct(fighter)) return [...leaves, ...all];
  if (isInJar(fighter)) return [...all, ...concentrating(fighter)];
  const climbs = pitOf(battle.ground, fighter) ? [climbing(mayClimb(battle, fighter, feetLeft(battle, fighter)))] : [];
  const crawls =
    feetOut(battle, fighter) === undefined
      ? []
      : [{ ...freely(HAND_CRAWL, 'plain', 'Crawl Out'), isReady: mayCrawlOut(battle, fighter) }];
  const looks = mayLookAgain(fighter) ? [freely(HAND_LOOK, 'plain', LOOKS_AGAIN)] : [];
  const does = isDoneAsSaid(fighter) ? [freely(HAND_DONE, 'plain', DONE_AS_SAID)] : [];
  const lying = new Set(pickUpsOf(battle, fighter).map(({ name }) => name));
  const pickUps = [...lying].map((name) => freely(`${HAND_PICK}/${name}`, 'pickUp', name));
  const poise: HandUse = { ...freely(HAND_POISE, 'poise', READY), isFree: false, isReady: mayPoise(fighter) };
  return [
    ...lashing(battle, fighter),
    ...bidding(battle, fighter),
    ...leaves,
    ...all,
    poise,
    ...climbs,
    ...goingDown(battle, fighter),
    ...crawls,
    ...looks,
    ...does,
    ...pickUps,
    ...handling(battle, fighter),
    ...holding(battle, fighter),
    ...riding(battle, fighter),
    ...spurring(battle, fighter),
    ...concentrating(fighter),
    ...(mayYield(battle) ? [freely(HAND_YIELD, 'plain', yieldingName(fighter))] : []),
    ...(loftLeft(fighter) > 0 ? [freely(HAND_LOFT, 'plain', 'Rise or Sink')] : []),
    ...dismissing(battle, fighter),
    ...(toBeOrdered(battle, fighter) ? [freely(HAND_ORDER, 'plain', 'Order the Guardian')] : []),
  ];
}

/** The blow of each chain a fighter has brought to life that may strike along with its own (see `readyLashes`). */
function lashing(battle: Battle, fighter: Fighter): HandUse[] {
  return lashesLeft(battle, fighter).flatMap((one): HandUse[] => {
    const { striker, key } = one;
    const found = asItLashes(one, () => foundIn(battle, striker)).get(key);
    if (!found) return [];
    return [{ ...told(battle, striker, key, found, true), key: keyOfLash(one), isFree: true, by: striker.id }];
  });
}

/** The attacks a fighter may have its familiar make now (see `biddingsOf`). */
function bidding(battle: Battle, fighter: Fighter): HandUse[] {
  return biddingsOf(battle, fighter).flatMap((one): HandUse[] => {
    const { striker, key, as } = one;
    const found = blowBid(battle, one);
    if (!found) return [];
    const { after: _, ...use } = asItIsBid(one, () => told(battle, striker, key, found, true));
    return [{ ...use, key: keyOfBidding(one), as, by: striker.id }];
  });
}

/** What is behind the blow a familiar strikes as it is had to, which it strikes once and not several of. */
function blowBid(battle: Battle, one: Bidding): Found | undefined {
  const use = asItIsBid(one, () => foundIn(battle, one.striker)).get(one.key)?.use;
  return use && { use };
}

/**
 * Taking each weapon a fighter has a hand for in it, and putting each it holds away (see `handleable`); and with no fight
 * on, putting on again what fell off it, searching for what it shot in the last one, and making ointment for whoever by
 * it needs it.
 */
function handling(battle: Battle, fighter: Fighter): HandUse[] {
  if (battle.leisure)
    return [
      ...(mayDress(fighter) ? [freely(HAND_DRESS, 'dress', DRESSES)] : []),
      ...(strewnBy(fighter) > 0 ? [freely(HAND_GATHER, 'gather', GATHERS)] : []),
      ...(toAnoint(battle, fighter) ? [freely(HAND_ANOINT, 'anoint', ANOINTS)] : []),
    ];
  const { draws, away } = handleable(battle, fighter);
  return [
    ...draws.map((name) => freely(`${HAND_DRAW}/${name}`, 'draw', name)),
    ...away.map((name) => freely(`${HAND_STOW}/${name}`, 'stow', name)),
  ];
}

/** Letting go of each a fighter holds, and going on with them or without, which takes nothing of the turn. */
function holding(battle: Battle, fighter: Fighter): HandUse[] {
  const held = releasable(battle, fighter);
  if (held.length < 1) return [];
  const drags = freely(HAND_DRAG, 'plain', fighter.spent.leaves ? 'Drag Along' : 'Leave Behind');
  return [drags, ...held.map(({ id }) => freely(`${HAND_RELEASE}/${id}`, 'release', id))];
}

/**
 * Getting on the back of each a fighter stands beside that lets it, to lead it where it may and to have it go as it
 * likes; or getting down from its mount, and taking the lead of that or giving it up.
 */
function riding(battle: Battle, fighter: Fighter): HandUse[] {
  if (!fighter.riding) {
    return mountsBeside(battle, fighter).flatMap((mount): HandUse[] => {
      const { id } = mount;
      const isReady = mayGetOn(battle, fighter, mount);
      const rides: HandUse = {
        ...freely(`${HAND_RIDE}/${id}`, 'mount', id),
        isReady,
        ...(isFitToRide(mount) ? {} : { unsaddled: true }),
      };
      if (!mayLeadNow(battle, fighter, mount)) return [rides];
      return [{ ...rides, key: `${HAND_LEAD}/${id}`, leads: true }, rides];
    });
  }
  const down: HandUse = {
    ...freely(HAND_GET_OFF, 'plain', 'Dismount'),
    asks: 'place',
    isReady: cellsToGetOff(battle, fighter).length > 0,
  };
  if (!mayTurnReins(battle, fighter)) return [down];
  return [down, freely(HAND_REINS, 'plain', fighter.riding.leads ? 'Give Free Rein' : 'Take the Reins')];
}

/** What a fighter may have the mount it leads do, each once a turn of its: nothing of the turn of the fighter itself. */
function spurring(battle: Battle, fighter: Fighter): HandUse[] {
  const mount = mountLedBy(battle, fighter);
  if (!mount || !canAct(mount)) return [];
  return asTurnOf(battle, mount, () => {
    const now = foundIn(battle, mount);
    return [...everythingIn(battle, mount, now)].flatMap(([key, found]): HandUse[] => {
      if (!isForLed(key)) return [];
      const use = told(battle, mount, key, found, now.has(key));
      return [{ ...use, key: keyOfSpur({ mount, key }), isFree: true, by: mount.id }];
    });
  });
}

/** Has the mount somebody leads do what a hand has it do, where that is in its reach from where it is. */
function spurOn(battle: Battle, { mount, key }: Spur, order: HandOrder, draw: Draw): Beat[] | null {
  return asTurnOf(battle, mount, () => {
    const own = { ...order, key, to: undefined };
    const found = foundIn(battle, mount).get(key);
    return found && isMetBy(battle, mount, own, found) ? done(battle, mount, own, found, draw) : null;
  });
}

/** Ending what a fighter concentrates on, where it does on anything, as it may at any time. */
function concentrating({ holding }: Fighter): HandUse[] {
  return holding === undefined ? [] : [freely(HAND_UNHOLD, 'plain', 'End Concentration')];
}

/** Putting an end to each thing a fighter has going on that it may before its time (see `dismissable`). */
function dismissing(battle: Battle, fighter: Fighter): HandUse[] {
  return dismissable(battle, fighter).map((one) => ({
    ...freely(`${HAND_DISMISS}/${one.spell}`, 'dismiss', one.spell),
    as: one.takes === 'bonus' ? 'bonus' : 'action',
    isFree: one.takes === 'nothing',
    isReady: mayDismiss(fighter, one),
  }));
}

/** Leaving the body of another that is played, for whoever is in it, with its bonus action. */
function leaving(battle: Battle, body: Fighter): HandUse[] {
  if (!isPossessed(body)) return [];
  return [
    { ...freely(HAND_LEAVE, 'plain', 'Leave the Body'), as: 'bonus', isFree: false, isReady: mayLeave(battle, body) },
  ];
}

/** Climbing as far up out of a pit as the feet a fighter has left take it, which takes nothing else of the turn. */
function climbing(isReady: boolean): HandUse {
  return { ...freely(HAND_CLIMB, 'plain', 'Climb'), isReady };
}

/**
 * Going down into an open pit beside the fighter, at a cell to be chosen, or farther down one it is in: on the wall of
 * it as far as its feet take it, or falling, which take nothing else of the turn.
 */
function goingDown(battle: Battle, fighter: Fighter): HandUse[] {
  return waysDown(battle, fighter).map(({ way, asks, isReady }) => {
    const name = way === 'climbs' ? 'Climb Down' : asks ? 'Jump Down' : 'Let Go';
    return { ...freely(HAND_DOWN[way], 'plain', name), asks: asks ? 'place' : 'nothing', isReady };
  });
}

/** Which way down into a pit a key asks for; nothing for any other. */
function wayDownBy(key: string): DownWay | undefined {
  return DOWN_WAYS.find((way) => HAND_DOWN[way] === key);
}

/** Something that asks for nobody to be pointed at and takes nothing of the turn. */
function freely(key: string, sort: HandUse['sort'], name: string): HandUse {
  return { key, as: 'action', sort, name, asks: 'nothing', most: 1, times: 1, isFree: true, isReady: true };
}

/**
 * What a fighter may do as things stand, looked over but once however much of it is asked for: as long as neither it nor
 * the battle is any different.
 */
export interface LookedOver {
  /** Every use there is for it as it is now, by its key. */
  readonly now: () => Map<string, Found>;
  /** Those, and what it could have done with its whole turn before it. */
  readonly everything: () => Map<string, Found>;
  /** What is behind a key, whether or not it can still be done (see {@link useBehind}). */
  readonly behind: (key: string) => Use | undefined;
  /** What is behind a key as it is now (see {@link foundBy}). */
  readonly found: (key: string) => Found | undefined;
}

/** Looks over what a fighter may do as things stand, as it is asked for (see {@link LookedOver}). */
export function lookOver(battle: Battle, fighter: Fighter): LookedOver {
  let uses: Map<string, Found> | undefined;
  let all: Map<string, Found> | undefined;
  const now = (): Map<string, Found> => (uses ??= foundIn(battle, fighter));
  const everything = (): Map<string, Found> => (all ??= everythingIn(battle, fighter, now()));
  const found = (key: string): Found | undefined => foundAmong(battle, fighter, key, now());
  const behind = (key: string): Use | undefined => {
    const one = lashBehind(battle, fighter, key);
    if (one) return asItLashes(one, () => foundIn(battle, one.striker)).get(one.key)?.use;
    const other = biddingBehind(battle, fighter, key);
    if (other) return blowBid(battle, other)?.use;
    const spur = spurBehind(battle, fighter, key);
    if (spur) return asTurnOf(battle, spur.mount, () => useBehind(battle, spur.mount, spur.key));
    return everything().get(key)?.use ?? found(key)?.use;
  };
  return { now, everything, behind, found };
}

/** What is behind a key of {@link handUsesOf}, whether or not it can still be done, for it to be told of. */
export function useBehind(battle: Battle, fighter: Fighter, key: string): Use | undefined {
  return lookOver(battle, fighter).behind(key);
}

/**
 * What is behind a key as a fighter is now: a use there is, or one of them with its spell bent the ways the key says
 * before it is cast (see `bentBehind`).
 */
export function foundBy(battle: Battle, fighter: Fighter, key: string): Found | undefined {
  return foundAmong(battle, fighter, key, foundIn(battle, fighter));
}

/** What is behind a key among `all` the uses there are for a fighter (see {@link foundBy}). */
function foundAmong(battle: Battle, fighter: Fighter, key: string, all: ReadonlyMap<string, Found>): Found | undefined {
  const found = all.get(key);
  if (found) return found;
  const use = readBentKey(key).ids.length > 0 && bentBehind(battle, fighter, key, (one) => all.get(one)?.use);
  return use ? { use } : undefined;
}

/** The use behind a key as a hand is offered it, where it is one whose spell is bent; null where there is none now. */
export function bentUseOf(battle: Battle, fighter: Fighter, key: string): HandUse | null {
  const found = readBentKey(key).ids.length > 0 ? foundBy(battle, fighter, key) : undefined;
  return found ? told(battle, fighter, key, found, true) : null;
}

/** The ways the spell behind a key may be bent before it is cast, or is, each with the key of it bent so. */
export function bendsOf(battle: Battle, fighter: Fighter, key: string): HandBend[] {
  const use = foundBy(battle, fighter, key)?.use;
  if (!use?.cast || use.stores) return [];
  return bendsOffered(battle, fighter, key, use, (one) => foundBy(battle, fighter, one) !== undefined);
}

/** What there is to settle of the water the spell behind a key rules before that is cast (see `WaterChoices`). */
export function waterChoicesBehind(battle: Battle, fighter: Fighter, key: string): WaterChoices | null {
  const use = foundBy(battle, fighter, key)?.use;
  const { base, ids } = readBentKey(key);
  const others = ids.filter((id) => !isOfWater(id));
  return use?.cast ? waterChoicesOf(battle, use, (water) => bentKeyOf(base, [...others, ...water])) : null;
}

/**
 * Casting the spell behind a key into a guardian for that to hold it, where that may be done, or is (see `HandKeep`).
 */
export function keepOf(battle: Battle, fighter: Fighter, key: string): HandKeep | null {
  const use = foundBy(battle, fighter, key)?.use;
  return use?.cast ? keepOffered(battle, fighter, key, use) : null;
}

/**
 * Casting the spell behind a key from the space of the one through whose senses the fighter perceives, where that may
 * be done, or is (see `HandThrough`).
 */
export function throughOf(battle: Battle, fighter: Fighter, key: string): HandThrough | null {
  const use = foundBy(battle, fighter, key)?.use;
  return use?.cast ? throughOffered(battle, fighter, key, use) : null;
}

/** What a hand draws out of a store of healing for somebody (see `PooledHealing`), as far as it has chosen. */
export interface PoolDraw {
  /** The points in the store, before anything is drawn. */
  readonly store: number;
  /** The points each thing it ends costs. */
  readonly each: number;
  /** What the store may end on them, and the points ending all there is of each costs. */
  readonly endable: readonly { readonly name: Curable; readonly price: number }[];
  /** What it ends of that, as far as the store pays for it. */
  readonly cures: readonly Curable[];
  /** The points it heals. */
  readonly amount: number;
  /** The most points there are to heal with, once what it ends is paid for. */
  readonly most: number;
}

/**
 * What a use that heals out of a store draws on it for somebody, as asked: where nothing is, everything it may end
 * that they are under, and what they are missing. Null for any other use, or for nobody in the fight.
 */
export function poolDrawOf(
  battle: Battle,
  fighter: Fighter,
  key: string,
  who: string,
  { amount, cures }: Pick<HandOrder, 'amount' | 'cures'> = {},
  { behind }: Pick<LookedOver, 'behind'> = lookOver(battle, fighter)
): PoolDraw | null {
  const action = behind(key)?.action;
  const target = fighterOf(battle, who);
  if (action?.kind !== 'heal' || !action.pooled || !target) return null;
  const endable = endableFromStore(action.pooled, target);
  const asked = [...(cures ?? endable.map(({ name }) => name))];
  const { cost, most, amount: heals, cures: ended } = drawnFromPool(fighter, action, target, { amount, cures: asked });
  return { store: most + cost, each: action.pooled.cost, endable, cures: ended, amount: heals, most };
}

/** What a fighter can do as it is now, and what it could have done with its whole turn before it. */
function everythingIn(battle: Battle, fighter: Fighter, now: Map<string, Found>): Map<string, Found> {
  const fresh = { ...freshTurn(), light: true, blooded: true, felled: true };
  const armed: Battle = { ...battle, dropped: [], ground: underSky(battle, fighter), unasked: true };
  const unspent = { ...fighter, spent: fresh, used: {}, awaits: undefined, corroded: undefined };
  const whole = foundIn(armed, unspent);
  const acted = foundIn(armed, { ...unspent, spent: { ...fresh, action: true } });
  const later = [...acted].filter(([, { use }]) => use?.action.kind === 'surge');
  return new Map([...whole, ...later, ...now]);
}

/** What a spell that cannot be cast takes that the party has not. */
function lackingOf(battle: Battle, fighter: Fighter, { action, cast, standing }: Use): Pick<HandUse, 'lacks'> {
  if (!cast || standing || action.kind !== 'spells') return {};
  const lacks = lackingFor(battle, fighter, action, cast.spell);
  return lacks.length > 0 ? { lacks } : {};
}

/** What something that cannot be done yet only waits for, if it is not that it has been done or is used up. */
function awaited({ spent }: Fighter, { action, as }: Use, left: number | undefined): Pick<HandUse, 'after'> {
  if (left === 0 || spent.action) return {};
  if (action.kind === 'surge') return { after: 'action' };
  return isOffHand(action) && !(as === 'bonus' && spent.bonus) ? { after: 'blow' } : {};
}

/** Every use there is for a fighter as it is now, by what it goes by. */
export function foundIn(battle: Battle, fighter: Fighter): Map<string, Found> {
  const found = new Map<string, Found>();
  if (!canAct(fighter)) return found;
  for (const as of ['action', 'bonus'] as const) {
    const uses = usesOf(battle, fighter, as).flatMap((use) => pickedUsesOf(battle, fighter, use));
    const several = uses.filter((use) => isBegunByABlow(use));
    for (const use of uses) {
      const key = keyOf(use);
      if (isBegunByABlow(use) || (use.cast && isUnasked(battle, use.cast.spell)) || found.has(key)) continue;
      const isWhole = use.cast !== undefined || use.pending === true || use.hurried === true;
      const begun = isWhole ? undefined : mostBlows(several, use.action.name);
      const first = begun ?? wholeOf(fighter, several, use);
      found.set(key, first ? { first, use } : { use });
    }
    for (const one of several) {
      for (const name of namedIn(one)) {
        const action = deedNamed(battle, fighter, name);
        if (!action || action.kind === 'multi' || action.kind === 'spells') continue;
        if ((isOffHand(action) && !mayUseOther(fighter, action)) || !hasOneToEnd(battle, fighter, action)) continue;
        for (const use of inEachMastery({ as, action })) {
          const key = keyOf(use);
          const first = found.has(key) ? undefined : (mostBlows(several, name) ?? wholeOf(fighter, several, use));
          if (first) found.set(key, { first, use });
        }
      }
    }
  }
  if (isHeldBack(fighter, 'action') || isInJar(fighter)) return found;
  const isFree = !fighter.spent.action && !fighter.spent.pledged;
  for (const plain of PLAIN) {
    if (!isFree && !isHurriedTo(battle, fighter, plain)) continue;
    if (!isPlainOffered(battle, fighter, plain)) continue;
    for (const at of waysOfPlain(battle, fighter, plain))
      found.set(`action/plain/${plain}${at === undefined ? '' : `/${at}`}`, { plain, at });
  }
  return found;
}

/**
 * The ways an action anybody may take is offered in: helping at each thing one knows how to, urging a creature by each
 * skill one may do that by, thinking over what lies there by either skill for that, seeing to a trap by each way there
 * is of doing so, and bursting open each sort of thing there is to; and one way by no name else.
 */
function waysOfPlain(battle: Battle, fighter: Fighter, plain: PlainAction): readonly (string | undefined)[] {
  if (plain === 'assist') return helpedAtBy(battle, fighter);
  if (plain === 'influence') return urgingsOf(battle, fighter);
  if (plain === 'disarm') return waysToHand(battle, fighter);
  if (plain === 'burst') return waysToBurst(battle, fighter);
  return plain === 'study' && mayPoreOver(battle, fighter) ? ['investigation', 'arcana'] : [undefined];
}

/** Whether no hand casts a spell as things stand; what only words tell of it does with no fight on. */
function isUnasked({ leisure }: Battle, { kind }: Spell): boolean {
  return UNASKED.includes(kind) && !(leisure && kind === 'text');
}

/**
 * Whether something is made of several blows and begun by the first of them; what lets a fighter move farther before
 * its blow is begun by itself, for the fighter to have the feet to go to whomever it strikes, as is what none of its
 * steps begins (see `MultiAction.alone`).
 */
function isBegunByABlow({ action }: Use): boolean {
  return action.kind === 'multi' && action.move === undefined && !action.alone;
}

/** The actions anybody may take to help a friend, by whether it may take each for one from where it stands. */
const FOR_FRIENDS: Partial<Record<PlainAction, typeof mayFree>> = {
  free: mayFree,
  assist: mayAssist,
  rouse: mayRouse,
  aid: mayAid,
  tend: mayTend,
  rope: mayRope,
};

/**
 * Whether a hand offers an action anybody may take: breaking loose only to one held, and freeing another, shaking it
 * awake, putting an end to what goes on harming it or letting a rope down to it only to one who may do that for
 * somebody of its side from where it stands (see `mayFree`, `mayRouse`, `mayTend`, `mayRope`), as is helping it at a
 * check, or seeing to it as it lies dying or knocked out (see `mayAssist`, `mayAid`); thinking
 * something over only to one that takes an illusion for real (see `toStudy`) or may come on traps, and seeing to a trap
 * or picking a lock only to one that has one to hand (see `toHand`), and taking a shield up or putting one down only to
 * one that may (see `mayDonShield`). A wisp of cloud is offered nothing but to dash.
 */
function isPlainOffered(battle: Battle, fighter: Fighter, plain: PlainAction): boolean {
  if (isCloud(fighter)) return plain === 'dash';
  if (plain === 'escape') return holdOn(fighter) !== null;
  if (plain === 'study') return toStudy(battle, fighter) !== undefined || mayPoreOver(battle, fighter);
  if (plain === 'disarm') return waysToHand(battle, fighter).length > 0;
  if (plain === 'burst') return waysToBurst(battle, fighter).length > 0;
  if (plain === 'unlock') return toHand(battle, fighter, 'lock') !== undefined;
  if (plain === 'don') return mayDonShield(battle, fighter);
  if (plain === 'doff') return mayDoffShield(battle, fighter);
  const may = FOR_FRIENDS[plain];
  return !may || battle.fighters.some((one) => one.side === fighter.side && may(battle, fighter, one));
}

function keyOf(use: Use): string {
  return plainKeyOf(use) + bentKeyPart(use);
}

function plainKeyOf({ as, action, cast, standing, trade, way, into, hurried, makes }: Use): string {
  if (action.pouch) {
    const many = cast?.charges ? `*${cast.charges}` : '';
    return `${as}/pouch/${pouchNameOf(action)}${many}${cast?.way ? `/${cast.way}` : ''}`;
  }
  if (isOfGear(action)) return `${as}/${hurried ? 'hurried/' : ''}${action.name}${makes ? `/${makes}` : ''}`;
  if (standing) return `${as}/standing/${standing.spell}${cast?.way ? `/${cast.way}` : ''}`;
  if (cast && action.asked) {
    return `${as}/asked/${action.name}/${cast.spell.id}${cast.way ? `/${cast.way}` : ''}`;
  }
  if (cast?.ritual) return `${as}/spell/${cast.spell.id}/ritual${callingPart(action)}${cast.way ? `/${cast.way}` : ''}`;
  if (cast) return `${as}/spell/${cast.spell.id}/${levelKeyOf(action, cast)}${cast.way ? `/${cast.way}` : ''}`;
  const deed = `${as}/${hurried ? 'hurried' : action.kind === 'attack' ? 'blow' : 'deed'}/${action.name}`;
  return [deed, trade?.slot, trade?.apart, way, into].filter((one) => one !== undefined).join('/');
}

/** What tells what one of several callings casts from what the others do. */
function callingPart(action: CreatureAction): string {
  return action.kind === 'spells' && action.calling !== undefined ? `~${action.calling}` : '';
}

/**
 * What tells the casts of a spell by what they take: the slot, or how many charges, and the thing whose those are, two
 * of which may cast the same spell.
 */
function levelKeyOf(action: CreatureAction, { slot, restores, charges, spell, rod, known }: SpellCast): string {
  const { name } = action;
  const isOfPact = action.kind === 'spells' && action.apart === PACT_SLOTS && slot !== undefined;
  const item = spell.notSpell || !magicItemOf(name) ? '' : `@${name.replaceAll('/', '.')}`;
  const by = `${isOfPact ? `~${PACT_SLOTS}` : ''}${callingPart(action)}${item}`;
  return `${slot ?? restores ?? 0}${charges ? `*${charges}` : ''}${rod ? `~${rod}` : ''}${known.keptIn ? `.${known.keptIn.nth}` : ''}${by}`;
}

/** The names of everything an attack of several may be begun by: what its steps are made of, or are given up for. */
function namedIn({ action, steps = [] }: Use): string[] {
  const swaps = action.kind === 'multi' ? (action.swap?.of ?? []) : [];
  return [...steps.flatMap(({ of }) => of), ...swaps];
}

/** The attack of several that has the most blows of a name to it. */
function mostBlows(several: readonly Use[], name: string): Use | undefined {
  const count = ({ steps = [] }: Use): number => timesThrough(steps, name);
  return several.filter((use) => count(use) > 0).sort((a, b) => count(b) - count(a))[0];
}

/**
 * The attack of several begun with a blow at somebody: of those whose blows get there, one that does not have it thrown
 * at somebody beside the one who strikes, and of those the one with the most such blows.
 */
function begunAt(
  battle: Battle,
  fighter: Fighter,
  { first, use }: Found,
  target?: Fighter | StruckThing
): Use | undefined {
  if (!first || !target || use?.action.kind !== 'attack') return first;
  const { action } = use;
  const several = usesOf(battle, fighter, use.as === 'bonus' ? 'bonus' : 'action').filter(isBegunByABlow);
  const isBeside = feetToAim(battle, fighter, target) <= FEET_A_CELL;
  const gets = (isThrown: boolean): Use[] =>
    several.filter(({ steps = [] }) =>
      steps.some(
        (step) =>
          step.of.includes(action.name) &&
          (isThrown || step.to !== 'ranged') &&
          reachesAim(battle, fighter, { use: { ...use, action: asStep(action, step) } }, target)
      )
    );
  return (isBeside ? mostBlows(gets(false), action.name) : undefined) ?? mostBlows(gets(true), action.name) ?? first;
}

/** The way of a use that casts a spell whose caster chooses a shape by it (see `pickedUsesOf`), and that shape. */
function wayPicked({ spell, way }: SpellCast): ReturnType<typeof wayOf> {
  const { how, form } = readShapeWay(spell, way);
  const { kind, shape, summon } = spell;
  const keepsHp = kind === 'shape' && (shape?.temp !== undefined || shape?.hp === 'own');
  return {
    ...(way === undefined ? {} : { way }),
    ...(how === undefined ? {} : { how }),
    ...(form === undefined ? {} : { form, isForm: true }),
    ...(summon && kind !== 'shape' ? { isCalled: true } : {}),
    ...(keepsHp ? { keepsHp } : {}),
    ...(kind === 'shape' && shape?.temp === 'form' ? { lendsHp: true } : {}),
  };
}

/**
 * The way of a use, where it may be done several, and whether that is the shape of a creature (see `HandUse.isForm`).
 */
function wayOf({
  action,
  cast,
  way,
  into,
  makes,
}: Use): Pick<HandUse, 'way' | 'how' | 'form' | 'isForm' | 'isOwnShape' | 'isCalled' | 'keepsHp' | 'lendsHp'> {
  if (action.kind === 'changes' && !action.becomes) return { way: into, isForm: true, isOwnShape: true, keepsHp: true };
  if (cast && isPicked(cast.spell)) return wayPicked(cast);
  const one = cast?.way ?? way ?? into ?? makes;
  if (cast?.spell.summon?.chosen && !cast.spell.summon.block) return { way: one, isForm: true, isCalled: true };
  const asked = action.kind === 'changes' ? action.becomes : cast?.spell.shape;
  return {
    ...(one ? { way: one } : {}),
    ...(asked?.chosen ? { isForm: true } : {}),
    ...(asked?.chosen && (asked.temp !== undefined || asked.hp === 'own') ? { keepsHp: true } : {}),
  };
}

/** Whether what a use takes is a slot of a pact that is counted apart from the others of whoever does it. */
function isPaidByPact({ action, trade }: Use): boolean {
  return trade?.apart === PACT_SLOTS || (action.kind === 'spells' && action.apart === PACT_SLOTS);
}

/** A use found behind a key, as a hand is offered it. */
export function told(
  battle: Battle,
  fighter: Fighter,
  key: string,
  { first, use, plain, at }: Found,
  isReady: boolean
): HandUse {
  if (plain || !use) {
    const name = plain ? PLAIN_NAMES[plain] : '';
    return {
      key,
      as: 'action',
      sort: 'plain',
      name,
      asks: plain === 'help' || plain === 'influence' ? 'foe' : plain && FOR_FRIENDS[plain] ? 'ally' : 'nothing',
      most: 1,
      times: 1,
      isReady,
      ...(at === undefined ? {} : { way: at }),
      ...(isReady && plain && isHurriedTo(battle, fighter, plain) ? { hurried: true } : {}),
    };
  }
  const { action, cast, standing } = use;
  const as = use.as === 'bonus' ? 'bonus' : 'action';
  const pending = fighter.spent.pending ?? [];
  const steps = action.replacesAttack ? [] : use.pending ? pending : (first?.steps ?? []);
  const times = first || use.pending ? timesThrough(steps, action.name) : 1;
  const left = action.pouch
    ? { left: battle.pouch?.[pouchNameOf(action)] ?? 0 }
    : isOfGear(action)
      ? leftOfGear(battle, action)
      : action.kind === 'heal' && action.eats
        ? { left: berriesLeft(fighter) }
        : leftOf(fighter, action, standing ? undefined : cast);
  const slot = standing ? undefined : (cast?.slot ?? cast?.restores ?? use.trade?.slot);
  const again = againOf(use);
  const hurries = isReady && !first && spendsHaste(battle, fighter, use);
  const asking = cast && !standing ? askingOf(cast.spell) : undefined;
  const asked = askedBy(battle, fighter, use);
  return {
    key,
    as,
    sort:
      action.pouch || isOfGear(action)
        ? 'item'
        : cast || action.kind === 'evokes'
          ? 'spell'
          : action.anybodys
            ? 'plain'
            : action.kind === 'attack'
              ? 'blow'
              : 'deed',
    name: cast && !action.pouch ? cast.spell.id : pouchNameOf(action),
    ...(cast && action.pouch && magicItemOf(action.name)?.sort === 'scroll' ? { scroll: cast.spell.id } : {}),
    ...asked,
    ...(mayTurnOnAny(use, asked.asks) ? { whoever: true as const } : {}),
    ...(cast?.spell.kind === 'summon' && asked.asks === 'places' ? { calls: asked.most } : {}),
    times: Math.max(1, Math.floor(times)),
    ...left,
    ...(action.asked ? { from: action.name } : {}),
    ...awaitedBy(fighter, action),
    ...(slot ? { slot } : {}),
    ...(slot && !cast?.rod && isPaidByPact(use) ? { pact: true as const } : {}),
    ...(action.kind === 'spells' && action.calling !== undefined ? { calling: action.calling } : {}),
    ...(cast?.rod ? { rod: cast.rod } : {}),
    ...(cast?.known.keptIn ? { keptAt: cast.level } : {}),
    ...(cast?.charges ? { charges: { count: cast.charges, level: cast.level } } : {}),
    ...(cast && !cast.spell.notSpell && isOfItem(action) ? { castWith: action.name } : {}),
    ...(action.kind === 'gives' && action.byMinutes ? { byMinutes: true as const } : {}),
    ...(cast?.ritual ? { ritual: true as const } : {}),
    ...(use.chants ? { chants: use.chants } : {}),
    ...wayOf(use),
    ...carriesOf(cast && scaled(fighter, cast).fail),
    ...(action.kind === 'step' && action.on === 'others'
      ? { carries: { feet: action.near ?? action.distance ?? 0, lifts: true } }
      : {}),
    ...(action.kind === 'save' && action.throws
      ? { carries: { feet: action.throws.feet, lifts: true, isThrown: true as const } }
      : {}),
    ...(cast?.spell.brings ? { carries: { feet: rangeOfSpell(cast.spell), lifts: true, goesToo: true as const } } : {}),
    ...picksOf(fighter, use),
    ...(cast?.spell.divided && !standing ? { divides: averageOf(cast.spell.dice ?? '0') } : {}),
    ...dividedBy(action),
    ...(asking ? { asking } : {}),
    ...(cast?.spell.afterHit && fighter.spent.hit ? { struck: fighter.spent.hit.target } : {}),
    ...(action.kind === 'attack' && action.to === 'ranged' ? { isFar: true } : {}),
    ...(action.free || cast?.spell.cast === 'free' ? { isFree: true } : {}),
    ...(action.kind === 'steer' ? { steers: true } : {}),
    ...(again ? { again } : {}),
    ...(use.hurried ? { hurried: 'ahead' as const } : hurries ? { hurried: true as const } : {}),
    ...(action.kind === 'evokes' ? { evokes: true } : {}),
    ...(action.kind === 'heal' && action.pooled ? { pooled: action.pooled } : {}),
    isReady,
    ...(isLostWith(battle, fighter, action) ? { lost: true } : {}),
    ...(isRuinedWith(fighter, action) ? { ruined: true } : {}),
    ...(isReady ? {} : { ...awaited(fighter, use, left.left), ...lackingOf(battle, fighter, use) }),
  };
}

/** The hit points a use of a creature's own restores altogether, for whoever does it to divide. */
function dividedBy(action: CreatureAction): Pick<HandUse, 'divides' | 'toHalf'> {
  if (action.kind !== 'heal' || !action.shared) return {};
  return { divides: averageOf(action.dice ?? '1'), ...(action.upToHalf ? { toHalf: true } : {}) };
}

/** How whoever uses something picks among those its area catches, where it does (see `HandUse.picks`). */
function picksOf(fighter: Fighter, use: Use): Pick<HandUse, 'picks'> {
  const pick = areaPickOf(fighter, use);
  return pick ? { picks: pick } : {};
}

/** What it takes for something to come back, where one long rest does not do that (see `Fighter.awaits`). */
function awaitedBy({ awaits }: Fighter, { pool, name }: CreatureAction): Pick<HandUse, 'awaits'> {
  const { rests, seconds } = awaits?.[pool ?? name] ?? {};
  if (rests !== undefined) return { awaits: { rests } };
  return seconds === undefined ? {} : { awaits: { days: Math.ceil(seconds / DAY_S) } };
}

/** How far what a use carries off is carried, and whether it is lifted too (see `HandUse.carries`). */
function carriesOf(fail: HitEffect | undefined): Pick<HandUse, 'carries'> {
  if (fail?.flung) return { carries: { feet: fail.flung.feet, lifts: true } };
  if (fail?.thrust) return { carries: { ...fail.thrust, lifts: true, isPushed: true } };
  return fail?.disarms ? { carries: { feet: fail.disarms.feet } } : {};
}

/** Whether what does something is a magic item somebody wears or holds, and not out of their pouch. */
function isOfItem({ name, pouch }: CreatureAction): boolean {
  return !pouch && magicItemOf(name) !== null;
}

function leftOf(fighter: Fighter, action: CreatureAction, cast: Use['cast']): { left?: number } {
  if (cast?.known.perDay !== undefined) {
    return { left: cast.known.perDay - (fighter.used[`spell:${cast.spell.id}`] ?? 0) };
  }
  if (cast?.slot && action.kind === 'spells') {
    return { left: (action.slots?.[cast.slot] ?? 0) - (fighter.used[slotKeyOf(action, cast.slot)] ?? 0) };
  }
  if (cast?.restores !== undefined) {
    const under = action.kind === 'spells' ? action.apart : undefined;
    return { left: slotsOfLevelLeft(fighter, cast.restores, under) };
  }
  const isOwn = cast && !cast.spell.notSpell && !action.asked && !magicItemOf(action.name);
  if (isOwn || action.perDay === undefined) return {};
  if (fighter.awaits?.[action.pool ?? action.name]) return { left: 0 };
  return { left: action.perDay - (fighter.used[action.pool ?? action.name] ?? 0) };
}

/** What has to be pointed at to order somebody something. */
function askedToOrder(orders: OrderSort | undefined): HandAsks {
  return orders === 'strike' ? 'foe' : orders === 'go' || orders === 'hold' ? 'place' : 'nothing';
}

/** What the words of the books call those of the other side by, for what is done to them alone. */
const OF_ENEMIES = /\b(?:enem(?:y|ies)|hostile)\b/i;

/** What they call those of its own side by, or one who agrees to it, for what is done to them alone. */
const OF_FRIENDS = /\b(?:all(?:y|ies)|willing)\b/i;

/**
 * Whether the rules let a use be turned on somebody of either side (see `HandUse.whoever`): what harms somebody, but for
 * what its words keep to enemies, and what helps somebody who need not be willing.
 */
function mayTurnOnAny({ action, cast }: Use, asks: HandAsks): boolean {
  if (asks === 'foe') return cast !== undefined || !OF_ENEMIES.test(action.text);
  if (asks === 'place') return cast !== undefined && isSent(cast.spell);
  if (asks !== 'ally') return false;
  return cast ? HELPING.includes(cast.spell.kind) && !cast.spell.willing : !OF_FRIENDS.test(action.text);
}

function askedBy(battle: Battle, fighter: Fighter, use: Use): Pick<HandUse, 'asks' | 'most' | 'shots' | 'alone'> {
  const { action, cast } = use;
  if (use.chants || use.stores) return { asks: 'nothing', most: 1 };
  if (cast?.spell.hand) return { asks: askedOfHand(cast.spell), most: 1 };
  if (cast && isSent(cast.spell)) return { asks: 'place', most: 1 };
  if (use.standing && cast?.spell.fail?.heats) return { asks: 'nothing', most: 1 };
  if (use.standing && cast?.spell.kind === 'works') return { asks: asksOutside(cast.spell), most: 1 };
  if (use.standing?.marks !== undefined) return { asks: 'foe', most: 1 };
  if (use.standing?.points && cast?.way === LIGHTS_EACH) return { asks: 'places', most: use.standing.points.length };
  if (use.standing && cast?.spell.kind === 'shape') return askedToShape(cast.spell.shape?.on, Infinity);
  if (cast && castsNow(use)) {
    const { spell } = cast;
    if (spell.afterHit) return { asks: 'hit', most: 1 };
    const along = mostAlong(cast);
    if (along > 0) return { asks: 'ally', most: along, alone: true };
    const size = scaled(fighter, cast);
    const area = areaOfSpell(spell, cast.level);
    if (spell.charge?.inHand) return { asks: 'nothing', most: 1 };
    if (spell.kind === 'wall') return { asks: 'wall', most: 1 };
    if (spell.brings) return { asks: 'ally', most: 1 };
    if (['step', 'passage', 'unmake'].includes(spell.kind)) return { asks: 'place', most: 1 };
    if (spell.summon?.copies) return { asks: 'ally', most: 1 };
    if (spell.summon?.renews) return { asks: 'ally', most: size.targets };
    if (spell.kind === 'summon') return askedToCall(mostPlaced(battle, fighter, cast));
    if (spell.kind === 'text') return { asks: 'nothing', most: 1 };
    if (spell.kind === 'works') return { asks: asksOutside(spell), most: 1 };
    if (spell.kind === 'shape') return askedToShape(spell.shape?.on, size.targets);
    if (spell.kind === 'shell') return { asks: spell.shell?.feet === undefined ? 'anyone' : 'place', most: 1 };
    if (spell.kind === 'dispel') return { asks: spell.dispelsOne ? 'ally' : 'anyone', most: 1 };
    if (spell.places) return { asks: 'places', most: spell.places.most };
    if (spell.kind === 'light') return { asks: spell.on === 'self' ? 'nothing' : area ? 'place' : 'anyone', most: 1 };
    if (['save', 'heal', 'sleep', 'zone'].includes(spell.kind) && area) return { asks: asksOfArea(area), most: 1 };
    if (spell.on === 'self' || spell.stays?.grants) return { asks: 'nothing', most: 1 };
    if (spell.welcome || spell.fail?.serves || spell.fail?.gives?.strays) return { asks: 'anyone', most: size.targets };
    if (HELPING.includes(spell.kind)) return { asks: 'ally', most: size.targets };
    const shots = isBent(cast, 'twinned') ? 1 : Math.max(size.rays, size.darts);
    return { asks: 'foe', most: Math.max(size.targets, size.rays, size.darts), ...(shots > 1 ? { shots } : {}) };
  }
  switch (action.kind) {
    case 'attack':
      return { asks: 'foe', most: 1 };
    case 'save':
      if (action.drunk) return { asks: 'ally', most: 1 };
      if (action.anybodys || action.fail?.jars) return { asks: 'anyone', most: 1 };
      if (action.onto) return { asks: 'place', most: 1 };
      if (action.sharing) return { asks: 'nothing', most: 1 };
      return action.area ? { asks: asksOfArea(action.area), most: 1 } : { asks: 'foe', most: action.targets ?? 1 };
    case 'heal':
      return { asks: action.on === 'self' ? 'nothing' : 'ally', most: dividedBy(action).divides ?? 1 };
    case 'gives':
      return { asks: action.range === undefined ? 'nothing' : 'ally', most: 1 };
    case 'step':
      return { asks: action.on === 'others' ? 'ally' : 'place', most: 1 };
    case 'crosses':
      return action.brings ? { asks: 'ally', most: action.brings, alone: true } : { asks: 'nothing', most: 1 };
    case 'ends':
      if (action.letsGoOne === true) return { asks: 'anyone', most: 1 };
      return { asks: action.sendsAway?.one ? 'ally' : 'nothing', most: 1 };
    case 'companion':
      return { asks: action.range === undefined ? 'nothing' : 'place', most: 1 };
    case 'steals':
      return { asks: 'foe', most: 1 };
    case 'lifts':
      return { asks: action.on === 'others' ? 'anyone' : 'nothing', most: 1 };
    case 'berries':
      return { asks: action.on === 'others' ? 'ally' : 'nothing', most: 1 };
    case 'covers':
      return { asks: action.lamp?.does === 'turns' ? 'place' : 'nothing', most: 1 };
    case 'charge':
      return { asks: action.distance ? 'place' : action.on === 'others' ? 'ally' : 'nothing', most: 1 };
    case 'goes':
    case 'rolls':
    case 'fetches':
    case 'burrows':
    case 'ruins':
    case 'gnaws':
    case 'leap':
    case 'shift':
    case 'steer':
      return { asks: 'place', most: 1 };
    case 'orders':
      return { asks: askedToOrder(action.orders), most: 1 };
    case 'gear':
      return { asks: asksOfGear(action), most: 1 };
    default:
      return { asks: 'nothing', most: 1 };
  }
}

const HELPING: readonly string[] = ['heal', 'gives', 'cure', 'raise', 'steady'];

/** Whom a spell that turns so many into other shapes is pointed at: nobody where it is its caster's own. */
function askedToShape(on: ShapeAsked['on'] | undefined, most: number): { asks: HandAsks; most: number } {
  if (on === 'allies') return { asks: 'ally', most };
  return on === 'one' ? { asks: 'anyone', most } : { asks: 'nothing', most: 1 };
}

/** Where a spell that calls so many up is pointed whose caster chooses where they appear: nowhere, where it does not. */
function askedToCall(most: number): { asks: HandAsks; most: number } {
  if (most < 1) return { asks: 'nothing', most: 1 };
  return most > 1 ? { asks: 'places', most } : { asks: 'place', most };
}

function asksOfArea(area: EffectArea): HandAsks {
  if (area.pervades) return 'nothing';
  return area.shape === 'emanation' && !(area.range ?? 0) ? 'around' : 'place';
}

/**
 * Where a fighter may be walked to with the feet it has left: nowhere while a spell compels it to move some way, all
 * of which it is to go that way (see `compelledWay`).
 */
export function handReach(battle: Battle, fighter: Fighter, aloft?: number): HandReach {
  const feet = compelledWay(battle, fighter) ? 0 : feetLeft(battle, fighter);
  const isInAir = isOnWing(battle, fighter);
  const sent = isInAir && aloft !== undefined ? { aim: aloft } : {};
  const bold = reachFor(battle, fighter, feet, 0, true, sent);
  const calm = reachFor(battle, fighter, feet, dreadOf(battle, fighter), true, sent);
  const best = (cell: number): Reach => (calm.feet[cell] < Infinity ? calm : bold);
  const isElsewhere = (cell: number): boolean =>
    cell !== fighter.at || (isInAir && bold.up(cell) !== (fighter.up ?? 0));
  const cells: number[] = [];
  for (let cell = 0; cell < bold.feet.length; cell++) if (isElsewhere(cell) && bold.stops(cell)) cells.push(cell);
  return {
    cells,
    feetTo: (cell) => best(cell).feet[cell],
    wayTo: (cell) => (isElsewhere(cell) ? wayTo(best(cell), cell) : []),
    isDaring: (cell) => best(cell) === bold || calm.dread[cell] > 0,
    upAt: (cell) => (isInAir ? best(cell).up(cell) : undefined),
  };
}

/**
 * How high up a fighter whose turn it is may mean to be as it goes, by the feet it has left and the ceiling; null for
 * one that goes over the ground. It costs twice the feet on the ethereal plane, where nothing else keeps one up.
 */
export function handHeights(battle: Battle, fighter: Fighter): HandHeights | null {
  const goer = mountLedBy(battle, fighter) ?? fighter;
  if (!goesByAir(goer) || compelledWay(battle, fighter)) return null;
  const now = Math.max(0, goer.up ?? 0);
  const each = isEthereal(goer) ? 2 : 1;
  const further = Math.floor(feetLeft(battle, fighter) / each / FEET_A_CELL) * FEET_A_CELL;
  const most = Math.min(now + further, highestUnder(battle.ground, goer.span));
  return { now, least: Math.max(0, now - further), most: Math.max(now, most) };
}

/**
 * Those a use may be turned on, each with what it has to look forward to there: from where the fighter
 * stands, or from the nearest cell it can walk to that brings them in reach. The things it may be turned on follow
 * the creatures (see `turnsOnThings`). A spell cast from the space of another is so without a step (see `castThrough`).
 * Of one that goes on from the `first` it is cast at, once that is picked the rest are those it goes on to from there;
 * and with `whoever`, those of the other side are of them where the rules let it be turned on such (see `HandUse`).
 */
export function prospectsOf(
  battle: Battle,
  fighter: Fighter,
  key: string,
  reach: HandReach,
  { first, whoever = false }: { readonly first?: string; readonly whoever?: boolean } = {},
  look: Pick<LookedOver, 'found'> = lookOver(battle, fighter)
): Prospect[] {
  const one = lashBehind(battle, fighter, key);
  if (one) return asItLashes(one, () => prospectsOf(battle, one.striker, one.key, handReach(battle, one.striker)));
  const still = { cells: [], feetTo: () => Infinity, wayTo: () => [], isDaring: () => false, upAt: () => undefined };
  const other = biddingBehind(battle, fighter, key);
  if (other) return asItIsBid(other, () => prospectsOf(battle, other.striker, other.key, still));
  const spur = spurBehind(battle, fighter, key);
  if (spur) return asTurnOf(battle, spur.mount, () => prospectsOf(battle, spur.mount, spur.key, still, { whoever }));
  const found = look.found(key);
  if (!found) return [];
  const { asks, whoever: mayBeAny = false } = told(battle, fighter, key, found, true);
  if (asks !== 'foe' && asks !== 'ally' && asks !== 'anyone') return [];
  const isAny = whoever && mayBeAny;
  const cells = found.use?.through === undefined ? reach.cells : [];
  const near = [...cells].sort((a, b) => weightOf(reach, a) - weightOf(reach, b));
  const here = { cell: fighter.at, walks: false, aloft: undefined };
  const spots = [here, ...near.map((cell) => ({ cell, walks: true, aloft: reach.upAt(cell) }))];
  const lookFrom = <T>({ cell, aloft }: Pick<(typeof spots)[number], 'cell' | 'aloft'>, look: () => T): T =>
    standingAt(battle, fighter, cell, () => castingFrom(battle, fighter, found.use ?? {}, look), aloft);
  const isFurther = (id: string): boolean => goesOnFrom(found, first) && id !== first;
  const ones = battle.fighters.filter((target) =>
    isMeant(battle, fighter, isFurther(target.id) ? foundOnward(found) : found, asks, target, isAny)
  );
  const isOfOther = (target: Fighter | StruckThing): boolean =>
    isAny && !isStruckThing(target) && !isMeant(battle, fighter, foundOnward(found), asks, target);
  const things = turnsOnThings(found) ? thingsToAimAt(battle, found.use) : [];
  return [...ones, ...things].flatMap((target): Prospect[] => {
    const from = isFurther(target.id)
      ? [here].find(() => isFurtherOn(battle, found, first, target.id))
      : spots.find((spot) => lookFrom(spot, () => reachesAim(battle, fighter, found, target)));
    if (from === undefined) return [];
    const { cell, walks } = from;
    return [
      {
        who: target.id,
        from: cell,
        ...(isOfOther(target) ? { isOther: true as const } : {}),
        feet: walks ? reach.feetTo(cell) : 0,
        isDaring: walks && reach.isDaring(cell),
        ...lookFrom(from, () =>
          isStruckThing(target)
            ? outlookAt(battle, fighter, found.use!, target)
            : outlook(battle, fighter, found, target)
        ),
      },
    ];
  });
}

/** Whether a use goes on from the first it is turned on to others near that one (see `Spell.branches`). */
function goesOnFrom({ use }: Found, first: string | undefined): first is string {
  return first !== undefined && use?.cast?.spell.branches !== undefined;
}

/** Whether a use goes on to somebody or something from the first it is turned on, both by their ids. */
function isFurtherOn(battle: Battle, found: Found, first: string | undefined, id: string): boolean {
  const spell = found.use?.cast?.spell;
  return spell !== undefined && goesOnFrom(found, first) && branchesTo(battle, spell, first, id);
}

/** What was found, as it is turned on those it goes on to (see `onward`). */
function foundOnward(found: Found): Found {
  const { use } = found;
  return use?.cast ? { ...found, use: { ...use, cast: { ...use.cast, spell: onward(use.cast.spell) } } } : found;
}

/** Whether a use reaches one it is turned on, a creature or a thing, from where the fighter stands. */
function reachesAim(battle: Battle, fighter: Fighter, found: Found, target: Fighter | StruckThing): boolean {
  if (!isStruckThing(target)) return reaches(battle, fighter, found, target);
  return found.use !== undefined && reachesThing(battle, fighter, found.use, target);
}

/** How many feet off one a use is turned on is, a creature or a thing. */
function feetToAim(battle: Battle, fighter: Fighter, target: Fighter | StruckThing): number {
  return isStruckThing(target)
    ? feetToThing(battle, fighter, target)
    : feetBetween(battle.ground.grid, fighter, target);
}

/** How far a walk is taken to be where a nearer one is sought: one that draws a blow only where no other will do. */
function weightOf(reach: HandReach, cell: number): number {
  return reach.feetTo(cell) + (reach.isDaring(cell) ? 1000 : 0);
}

/** Whether somebody is of those a use is meant for, however far off: of `whoever`, those of either side. */
export function isMeant(
  battle: Battle,
  fighter: Fighter,
  { use, plain, at }: Found,
  asks: HandAsks,
  target: Fighter,
  whoever = false
): boolean {
  if (target.gone || (target.idle && !isLasher(target))) return false;
  if (battle.leisure && use?.cast?.spell.rams) return false;
  if (use?.through !== undefined && target === fighter) return false;
  if (plain !== 'free' && !comesAt(fighter, target)) return false;
  if (plain === 'influence') return at !== undefined && mayUrge(battle, fighter, target, at);
  const isOurs =
    target.side === fighter.side || (use !== undefined && givesBackTo(battle, fighter, curingBy(use), target));
  if (whoever ? asks === 'foe' && target === fighter && !use?.cast : asks !== 'anyone' && (asks === 'foe') === isOurs)
    return false;
  if (use?.cast?.spell.kind === 'shape') return isMeantToShape(battle, fighter, use, use.cast, target);
  const spell = use?.standing ? undefined : use?.cast?.spell;
  if (spell?.along || use?.action.kind === 'crosses') return target !== fighter && isUp(target);
  if (spell?.brings) return mayBring(fighter, target, spell.brings);
  if (spell?.kind === 'raise') return raises(battle, spell, target);
  if (spell?.summon?.renews) return heldBy(battle, fighter, spell).includes(target);
  if (spell?.gives?.reposes) return target.dead === true && !target.called && !isInRepose(target);
  const { works } = use?.cast?.spell ?? {};
  if (works?.does === 'readsMind') return mayReadMind(battle, fighter, target, use?.standing);
  if (works?.does === 'tells') return !target.gone;
  if (spell?.kind === 'steady') return isDown(target) && !target.steady;
  if (spell?.kind === 'dispel') {
    const isUndone = !spell.dispelsOne && traitOf(target, 'undoneByDispel') !== undefined;
    const isAbout = !spell.dispelsOne && sphereDispelled(battle, fighter, target) !== undefined;
    return !target.dead && (spellsOn(battle, target).length > 0 || isUndone || isAbout);
  }
  const action = use?.action;
  if (asks === 'foe' && !isUpFor(target, action?.kind === 'save' ? action : {})) return false;
  if (asks === 'foe' && isLoathTo(battle, fighter, target)) return false;
  if (target.dead || (action?.anybodys && target === fighter)) return false;
  if (use?.cast?.spell.hand) return takesHoldOf(battle, fighter, target, use.cast.spell);
  if (action?.kind === 'attack' && !mayStrikeAt(battle, fighter, target, action)) return false;
  if (action?.kind === 'save' && !takesHoldOf(battle, fighter, target, action)) return false;
  if (use?.standing?.marks !== undefined && use.cast)
    return !isPast(use.standing, target) && takesHoldOf(battle, fighter, target, use.cast.spell);
  if (action?.unknown) return true;
  if (action?.kind === 'heal' || action?.kind === 'gives') return isMeantFor(battle, fighter, target, action);
  if (action?.kind === 'gear') return isGearFor(battle, fighter, target, action);
  if (action?.kind === 'step') return maySend(fighter, target, action);
  if (action?.kind === 'lifts') return mayLift(battle, fighter, target);
  if (action?.kind === 'steals') return mayPickPocketOf(battle, fighter, target);
  if (action?.kind === 'charge' || action?.kind === 'berries') return mayHandTo(battle, fighter, target);
  if (action?.kind === 'ends' && action.letsGo !== undefined)
    return laidOn(battle, fighter, action.letsGo).includes(target);
  if (action?.kind === 'ends') return calledStill(battle, fighter, action.sendsAway?.call ?? '').includes(target);
  const asked = use?.cast?.spell;
  return !isPast(use?.standing, target) && (!asked || takesHoldOf(battle, fighter, target, asked));
}

/** Whether somebody may be turned into a shape by a spell, or into another by one that has turned it already. */
function isMeantToShape(battle: Battle, fighter: Fighter, use: Use, cast: SpellCast, target: Fighter): boolean {
  const { spell } = cast;
  if (target.dead || (use.standing && !reshapedBy(fighter, target, spell.id))) return false;
  const most = use.standing ? Infinity : scaled(fighter, cast).targets;
  return takesHoldOf(battle, fighter, target, spell) && mayTakeShape(battle, fighter, cast, target, most);
}

/** Whether a use reaches somebody from where the fighter stands. */
export function reaches(battle: Battle, fighter: Fighter, { use, plain, at }: Found, target: Fighter): boolean {
  const { ground } = battle;
  const away = feetBetween(ground.grid, fighter, target);
  const within = (feet: number, going?: LineGoing): boolean =>
    target === fighter || (away <= feet && hasLine(ground, fighter, target, going));
  if (plain === 'influence') return at !== undefined && mayUrge(battle, fighter, target, at);
  const may = plain && FOR_FRIENDS[plain];
  if (!use) return may ? may(battle, fighter, target) : within(5);
  const { action, cast, standing } = use;
  if (action.kind === 'lifts') return mayLift(battle, fighter, target);
  if (action.kind === 'steals') return mayPickPocketOf(battle, fighter, target);
  if (action.kind === 'charge' || action.kind === 'berries') return mayHandTo(battle, fighter, target);
  if (action.kind === 'orders' || (action.kind === 'ends' && action.letsGoOne === true)) return true;
  if (cast?.spell.hand) return handFor(battle, fighter, use, target) !== undefined;
  if (standing && cast?.spell.kind === 'shape') return true;
  if (standing && cast?.spell.fail?.lofts) return away <= rangeOfSpell(cast.spell);
  if (standing?.at !== undefined) {
    const from = { at: standing.at, span: 1 };
    const feet = (cast?.spell.stays?.speed ?? 20) + 5;
    return feetBetween(ground.grid, from, target) <= feet && hasLine(ground, from, target);
  }
  if (cast?.spell.along) return within(cast.spell.along.within);
  if (cast?.spell.works?.does === 'readsMind') return mayReadMind(battle, fighter, target, standing);
  if (cast?.spell.brings) return broughtAlong(battle, fighter, cast.spell, target.id).length > 0;
  if (cast?.spell.kind === 'dispel' && sphereDispelled(battle, fighter, target)) {
    return away <= rangeOfSpell(cast.spell) && hasLine(groundUnshut(battle, target), fighter, target, { spell: true });
  }
  if (cast) return within(Math.max(5, rangeOfSpell(cast.spell)), goingOfSpell(fighter, cast, away));
  if (action.kind === 'attack') return outlookOf(battle, fighter, action, target).reaches;
  if (action.kind === 'save' && action.endsLaid !== undefined) return true;
  if (action.kind === 'save' && action.pierces)
    return away <= (action.range ?? 5) && reachesMind(ground, fighter, target);
  if (action.kind === 'save' || action.kind === 'heal' || action.kind === 'gives' || action.kind === 'crosses')
    return within(action.range ?? 5);
  if (action.kind === 'gear') return within(action.range ?? 5);
  return action.kind === 'ends' || (action.kind === 'step' && away <= (action.range ?? 0));
}

/** What a use comes to against somebody in reach of it: nothing where it is a spell that does nothing to that one. */
export function outlook(battle: Battle, fighter: Fighter, found: Found, target: Fighter): Outlook {
  const looked = outlookOn(battle, fighter, found, target);
  const { cast } = found.use ?? {};
  const isLost = cast && isUnmoved(battle, target, fighter.id, { name: cast.spell.id, level: cast.level }, true);
  return isLost ? { ...looked, chance: 0, amount: 0 } : looked;
}

function outlookOn(battle: Battle, fighter: Fighter, { use, plain, at }: Found, target: Fighter): Outlook {
  const helps = { is: 'helps', chance: 1, amount: 0, times: 1 } as const;
  if (use?.action.unknown) return helps;
  const freeing = plain === 'free' ? freeingOf(battle, fighter, target) : undefined;
  const tending = plain === 'tend' ? tendingOf(battle, fighter, target) : undefined;
  if (freeing) {
    const { ability, skill, dc, chance } = freeing;
    return { is: 'frees', chance, amount: 0, times: 1, check: { ability, ...(skill ? { skill } : {}), dc } };
  }
  if (tending?.how.check) {
    return {
      is: 'frees',
      chance: tending.chance,
      amount: 0,
      times: 1,
      check: { ...tending.how.check, dc: tending.how.check.dc ?? 10 },
    };
  }
  if (plain === 'aid') {
    const { check, chance } = aidOddsOf(battle, fighter);
    return { is: 'frees', chance, amount: 0, times: 1, check };
  }
  if (plain === 'influence' && at !== undefined) {
    const { ability, skill, dc } = urgingCheckOf(battle, fighter, target, at);
    const chance = chanceToSway(battle, fighter, target, at);
    return { is: 'frees', chance, amount: 0, times: 1, check: { ability, ...(skill ? { skill } : {}), dc } };
  }
  if (!use) return helps;
  const { action, cast, standing } = use;
  const plus = cast?.spell.plusAbility ? cast.plus : 0;
  const byHand = cast?.spell.hand && outlookOfHand(battle, fighter, use, target);
  if (byHand) return byHand;
  if (action.kind === 'attack') {
    const far = standing ? { ...action, reach: 1000 } : action;
    return struckOutlook(outlookOf(battle, fighter, far, target, cast ? { magical: true, plus } : {}));
  }
  if (action.kind === 'save') {
    if (action.anybodys && target.side === fighter.side) return helps;
    const [blow] = blowsOfDeed(battle, fighter, action);
    if (blow) {
      return struckOutlook(outlookOf(battle, fighter, blow, target));
    }
    const from = cast ? { ...action, spell: true, ...askedByHand(battle, fighter, use, target) } : action;
    return saved(battle, fighter, action, target, action.dc ?? 10, from);
  }
  const odds = action.kind === 'gear' ? gearOdds(battle, fighter, action) : undefined;
  if (odds) return { is: 'frees', chance: odds.chance, amount: 0, times: 1, check: odds.check };
  if (cast?.spell.kind === 'cure') return helps;
  if (action.kind === 'heal' && action.pooled) return healed(target, drawnFromPool(fighter, action, target).amount);
  if (action.kind === 'heal') return healed(target, averageOf(action.dice ?? '1'), action.upToHalf);
  if (!cast) return helps;
  const { spell } = cast;
  const size = scaled(fighter, cast);
  switch (spell.kind) {
    case 'attack': {
      const blow = attackOfSpell(fighter, cast, feetBetween(battle.ground.grid, fighter, target));
      const more = { magical: castsMagic(spell), plus, spell: true };
      return struckOutlook(outlookOf(battle, fighter, blow, target, more), size.rays);
    }
    case 'darts':
      return { is: 'sure', chance: 1, amount: averageOf(spell.damage?.[0].dice ?? '1d4+1'), times: size.darts };
    case 'save': {
      const half = spell.half || isPotent(fighter, spell);
      const asked = { ...spell, save: spell.save ?? ('dex' as const), dc: cast.dc, fail: size.fail, half };
      const alone = size.targets === 1 && !areaOfSpell(spell, cast.level) ? { alone: true as const } : {};
      const by = { name: spell.id, spell: true, eased: spell.eased, ...alone };
      const from = { ...by, ...askedByHand(battle, fighter, use, target) };
      return saved(battle, fighter, asked, target, cast.dc, from, plus);
    }
    case 'heal':
      return healed(target, averageOf(size.dice ?? '1d8') + plus);
    case 'shell': {
      if (target.side === fighter.side) return helps;
      const against = { name: spell.id, by: fighter.id, spell: true };
      const chance = 1 - chanceToSave(battle, target, spell.save ?? 'dex', cast.dc, against);
      return { is: 'fails', chance, amount: 0, times: 1 };
    }
    case 'shape': {
      if (target.side === fighter.side || standing) return helps;
      const against = { name: spell.id, by: fighter.id, spell: true, grave: true };
      return { ...helps, is: 'fails', chance: 1 - chanceToSave(battle, target, spell.save ?? 'wis', cast.dc, against) };
    }
    default:
      return helps;
  }
}

function saved(
  battle: Battle,
  fighter: Fighter,
  asked: SaveAsked,
  target: Fighter,
  dc: number,
  from: Parameters<typeof againstOf>[1],
  plus = 0
): Outlook {
  const against = againstOf(asked, { ...ownContestOf(fighter, asked), origin: fighter, ...from }, fighter.id);
  const { fails, harm } = saveOutlook(battle, fighter, asked, target, dc, against, plus);
  return { is: 'fails', chance: fails, amount: harm, times: 1 };
}

/** What a blow is likely to come to, with the cover it is struck past, as a hand is told of it. */
function struckOutlook({ chance, harm, cover }: ReturnType<typeof outlookOf>, times = 1): Outlook {
  return { is: 'hit', chance, amount: harm, times, ...(cover > 0 && chance > 0 ? { cover: cover as 2 | 5 } : {}) };
}

function healed(target: Fighter, amount: number, upToHalf = false): Outlook {
  return { is: 'heals', chance: 1, amount: Math.min(amount, missingOf(target, upToHalf)), times: 1 };
}

/**
 * What a use takes in when it is turned on a cell from where the fighter stands, with whatever kegs of powder it
 * sets off, or null where it cannot be.
 */
export function takenBy(battle: Battle, fighter: Fighter, key: string, at: number): Taken | null {
  if (key === POISED_MOVE) return poisedToward(battle, fighter, at);
  const way = wayDownBy(key);
  if (way) return cellsDown(battle, fighter, way).includes(at) ? spaceTaken(battle, fighter, at) : null;
  if (key === HAND_GET_OFF)
    return cellsToGetOff(battle, fighter).includes(at) ? spaceTaken(battle, onFoot(fighter), at) : null;
  const spur = spurBehind(battle, fighter, key);
  if (spur) return asTurnOf(battle, spur.mount, () => takenBy(battle, spur.mount, spur.key, at));
  const use = foundBy(battle, fighter, key)?.use;
  if (!use || at < 0 || at >= battle.ground.cells.length) return null;
  return castingFrom(battle, fighter, use, () => takenByUse(battle, fighter, use, at));
}

/** The space a fighter would take up at a cell, which nobody is caught in. */
function spaceTaken({ ground: { grid } }: Battle, { span }: Fighter, at: number): Taken {
  return { cells: footprintOf(grid, { at, span }), caught: [] };
}

function takenByUse(battle: Battle, fighter: Fighter, use: Use, at: number): Taken | null {
  const { action, cast } = use;
  if (action.kind === 'shift' && use.standing) return shiftTaken(battle, fighter, use.standing, at);
  if (action.kind === 'steer')
    return isOwnCell(battle, fighter, at) ? null : { cells: cellsToward(battle, fighter, at), caught: [] };
  if (cast?.spell.kind === 'passage') return passageTaken(battle, fighter, cast.spell, at);
  if (cast?.spell.kind === 'unmake') return unmakingTaken(battle, fighter, cast.spell, at);
  if (cast?.spell.kind === 'shell') return shutTaken(battle, fighter, cast.spell, at);
  if (cast?.spell.hand) return takenByHand(battle, fighter, use, at);
  if (cast && isSent(cast.spell)) return sentThere(battle, fighter, cast.spell, use.standing, at);
  if (action.kind === 'charge') return takenByThrow(battle, fighter, action, at);
  if (action.kind === 'gear' && gearPlaces(battle, fighter, action)(at))
    return { cells: cellsOfGear(battle, action, at), caught: [] };
  if (cast?.spell.kind === 'summon') return comingAt(battle, fighter, cast, at);
  const goes = goingOfUse(battle, fighter, use);
  if (goes) return goes(at) ? { cells: [at], caught: [] } : null;
  const area = areaOf(use);
  return area && mayBePutAt(battle, fighter, use, area, at) ? takenOver(battle, fighter, use, area, [at]) : null;
}

/** The cells one a spell calls up comes to stand on put at a cell, where it may appear there. */
function comingAt(battle: Battle, fighter: Fighter, cast: SpellCast, at: number): Taken | null {
  if (!mayCallTo(battle, fighter, cast)(at)) return null;
  return { cells: calledCells(battle, fighter, cast, at), caught: [], comes: true };
}

/** What throwing something that goes off later at a cell takes in: all it comes over, going off where it gets to. */
function takenByThrow(battle: Battle, fighter: Fighter, action: SmallAction, at: number): Taken | null {
  const thrown = blastOfThrow(battle, fighter, action, at);
  return (
    thrown && {
      cells: [...thrown.cells],
      caught: thrown.caught.map((one) => ({ who: one.id, isFriend: one.side === fighter.side })),
    }
  );
}

/** Whom what a spell sends out may strike put at a cell, where it may be put there. */
function sentThere(
  battle: Battle,
  fighter: Fighter,
  spell: Spell,
  standing: StandingSpell | undefined,
  at: number
): Taken | null {
  const sending = sendingOut(battle, fighter, spell, standing);
  if (!sending.mayAt(at)) return null;
  const ones = sending.strikes(at).filter((one): one is Fighter => !isStruckThing(one));
  return { cells: [at], caught: ones.map(({ id }) => ({ who: id, isFriend: false })), strikes: true };
}

/**
 * What a use that comes in several takes in put at some places at once, whether or not they may be put so (see
 * `Spell.places`): nothing where it is of one that does not.
 */
export function takenAtPlaces(battle: Battle, fighter: Fighter, key: string, points: readonly number[]): Taken | null {
  const use = foundBy(battle, fighter, key)?.use;
  const area = use?.cast?.spell.places && areaOf(use);
  if (!use || !area) return null;
  return castingFrom(battle, fighter, use, () => takenOver(battle, fighter, use, area, points));
}

/** What a use takes in with its area put at some cells, or turned toward the one of them. */
function takenOver(battle: Battle, fighter: Fighter, use: Use, area: EffectArea, spots: readonly number[]): Taken {
  const { action, cast } = use;
  if (cast?.spell.kind === 'light') return { cells: cellsOver(battle.ground, area, fighter, spots), caught: [] };
  const isKeg = action.kind === 'save' && action.keg === true;
  const asked = cast ? (['sleep', 'zone'].includes(cast.spell.kind) ? {} : cast.spell) : (action as SaveAsked);
  const pick = areaPickOf(fighter, use);
  const chooses = cast ? goesByFoes(cast.spell, area) : (action as SaveAsked).choosy === true;
  const own: { cells: number[]; caught: Fighter[] } = isKeg
    ? { cells: [...spots], caught: [] }
    : caughtOver(battle, fighter, area, spots, asked, chooses);
  const isFire = isFiery(cast ? scaled(fighter, cast).fail : (action as SaveAsked).fail);
  const blasts = isFire ? blastsFrom(battle, own.cells) : [];
  const burnt = blasts.flatMap(({ cells }) => cells);
  const caught = new Set([...own.caught, ...blasts.flatMap((blast) => caughtByBlast(battle, blast))]);
  const picked = pick ? (likeliestPicks(battle, fighter, use, spots) ?? []) : null;
  const isPicked = (one: Fighter): { isPicked?: boolean } =>
    picked && pick && own.caught.includes(one) && mayBePicked(battle, fighter, pick, one)
      ? { isPicked: picked.includes(one.id) }
      : {};
  const beyond = cast ? designableBy(battle, fighter, cast.spell).filter((one) => !caught.has(one)) : [];
  const told = (one: Fighter): TakenOne => ({ who: one.id, isFriend: one.side === fighter.side, ...isPicked(one) });
  return {
    cells: [...new Set([...own.cells, ...burnt])],
    caught: [
      ...[...caught].map(told),
      ...beyond.map((one) => ({ ...told(one), isPicked: one.side !== fighter.side, isBeyond: true as const })),
    ],
    ...(pick ? { pick } : {}),
  };
}

/**
 * Those an order turned on a cell, or put at several places, takes in, by their names: as it picks among those its area catches, where its
 * caster picks among them (see `pickedIn`).
 */
export function takenIn(battle: Battle, fighter: Fighter, order: HandOrder, at: number): string[] {
  if (order.wall) return struckByOrder(battle, fighter, order.key, order.wall);
  const taken = order.points
    ? takenAtPlaces(battle, fighter, order.key, order.points)
    : takenBy(battle, fighter, order.key, at);
  const { pick } = taken ?? {};
  if (!taken || !pick) return taken?.caught.map(({ who }) => who) ?? [];
  const use = foundBy(battle, fighter, order.key)?.use ?? {};
  const caught = taken.caught.filter(({ isBeyond }) => !isBeyond);
  const pickable = caught.flatMap(({ who, isPicked }) =>
    isPicked === undefined ? [] : (fighterOf(battle, who) ?? [])
  );
  const { targets = [], spared } = order;
  const aim = { targets: [...targets], ...(spared ? { spared: [...spared] } : {}) };
  const those = castingFrom(battle, fighter, use, () => pickedIn(battle, fighter, pick, pickable, aim));
  const picked = new Set(those.map(({ id }) => id));
  return caught.flatMap(({ who, isPicked }) => (isPicked === undefined || picked.has(who) ? [who] : []));
}

/** Those a wall laid as an order asks harms as it appears, by their names. */
function struckByOrder(battle: Battle, fighter: Fighter, key: string, wall: WallLaid): string[] {
  const use = foundBy(battle, fighter, key)?.use;
  const spell = use?.cast?.spell;
  if (!use || !spell?.wall) return [];
  return castingFrom(battle, fighter, use, () =>
    struckByWall(battle, spell, layWall(battle, fighter, spell, wall)).map(({ id }) => id)
  );
}

/** What force a spell puts up at a cell takes in: the cells it shuts in, and those all inside of it. */
function shutTaken(battle: Battle, fighter: Fighter, spell: Spell, at: number): Taken | null {
  const shut = shutInAt(battle, fighter, spell, at);
  if (!shut) return null;
  return {
    cells: shut.cells,
    caught: shut.inside.map(({ id, side }) => ({ who: id, isFriend: side === fighter.side })),
  };
}

/** What a spell that unmakes things takes in aimed at a cell: the cells of what it takes away; nobody. */
function unmakingTaken(battle: Battle, fighter: Fighter, spell: Spell, at: number): Taken | null {
  const unmade = unmadeAt(battle, fighter, spell, at);
  return unmade ? { cells: [...unmade.cells], caught: [] } : null;
}

/** What a way opened to a cell takes in: the cells it opens, or those of the wall it breaks a layer of; nobody. */
function passageTaken(battle: Battle, fighter: Fighter, spell: Spell, at: number): Taken | null {
  const aimed = passageAimedAt(battle, fighter, spell, at);
  if (!aimed) return null;
  if ('passage' in aimed) return { cells: aimed.passage.cells, caught: [] };
  return { cells: aimed.peels.wall ? wallStandsOn(aimed.peels.wall) : [at], caught: [] };
}

/**
 * What moving what a spell left to a cell takes in: the cells it comes to lie on, and those on them; for lights it put
 * up, the cells they come to, and nobody.
 */
function shiftTaken(battle: Battle, fighter: Fighter, standing: StandingSpell, at: number): Taken | null {
  const shifted = whereShifted(battle, standing, at);
  if (standing.points) {
    return shifted
      ? { cells: movedAlong(battle.ground.grid, standing.points, shifted.way[0], shifted.end), caught: [] }
      : null;
  }
  const spell = spellLeft(battle.spellOf, standing);
  const area = spell && areaOfSpell(spell, standing.level);
  if (!shifted || !spell || !area) return null;
  const { cells, caught } = caughtIn(battle, fighter, area, shifted.end, spell, sparesFriends(spell, area));
  return { cells, caught: caught.map(({ id, side }) => ({ who: id, isFriend: side === fighter.side })) };
}

function areaOf({ action, cast }: Use): EffectArea | undefined {
  return cast ? areaOfSpell(cast.spell, cast.level) : action.kind === 'save' ? action.area : undefined;
}

/**
 * Every cell a use may be put at from where the fighter stands, for one thrown out to a place or one
 * that takes the fighter there itself; none for one only turned this way or that, which any cell does for.
 */
export function cellsToPutAt(battle: Battle, fighter: Fighter, key: string): number[] {
  if (key === POISED_MOVE) return poisedCells(battle, fighter);
  const way = wayDownBy(key);
  if (way) return cellsDown(battle, fighter, way);
  if (key === HAND_GET_OFF) return cellsToGetOff(battle, fighter);
  const spur = spurBehind(battle, fighter, key);
  if (spur) return asTurnOf(battle, spur.mount, () => cellsToPutAt(battle, spur.mount, spur.key));
  const use = foundBy(battle, fighter, key)?.use;
  return use ? castingFrom(battle, fighter, use, () => cellsForUse(battle, fighter, use)) : [];
}

function cellsForUse(battle: Battle, fighter: Fighter, use: Use): number[] {
  const { cells } = battle.ground;
  const inReach = (isOne: (cell: number) => boolean): number[] => [...cells.keys()].filter(isOne);
  if (use.action.kind === 'shift' && use.standing) return [...shiftReachOf(battle, use.standing).cells];
  if (use.action.kind === 'steer') return inReach((cell) => !isOwnCell(battle, fighter, cell));
  const goes = goingOfUse(battle, fighter, use);
  if (goes) return inReach(goes);
  const { cast } = use;
  if (cast?.spell.kind === 'summon') return inReach(mayCallTo(battle, fighter, cast));
  if (cast?.spell.kind === 'shell') return inReach((cell) => shutInAt(battle, fighter, cast.spell, cell) !== undefined);
  if (cast && isSent(cast.spell)) return inReach(sendingOut(battle, fighter, cast.spell, use.standing).mayAt);
  const byHand = placesOfHand(battle, fighter, use);
  if (byHand) return inReach(byHand);
  const area = areaOf(use);
  return area && isThrownArea(area) ? inReach((cell) => mayBePutAt(battle, fighter, use, area, cell)) : [];
}

/** The cell a use does the most good put at or turned toward, for a hand to begin from, or null where none does any. */
export function likeliestCell(
  battle: Battle,
  fighter: Fighter,
  key: string,
  { found }: Pick<LookedOver, 'found'> = lookOver(battle, fighter)
): number | null {
  const use = found(key)?.use;
  if (use?.cast?.spell.kind === 'summon') return firstCallingPlace(battle, fighter, use.cast) ?? null;
  return (use && bestAim(battle, fighter, use, temperOf(fighter)).aim.at) ?? null;
}

/** The places a use that comes in several does the most good put at (see `Spell.places`); none where it does none. */
export function likeliestPlaces(battle: Battle, fighter: Fighter, use: Use): number[] {
  return bestAim(battle, fighter, use, temperOf(fighter)).aim.points ?? [];
}

/** Whether a cell is one of those a fighter stands on, which points it no way. */
function isOwnCell(battle: Battle, fighter: Fighter, cell: number): boolean {
  return footprintOf(battle.ground.grid, fighter).includes(cell);
}

/**
 * The cells a use takes the fighter itself to at once, by going, teleporting or at a bound, or that what it ruins lies
 * on or what it eats through stands on; null for one that does neither.
 */
function goingOfUse(battle: Battle, fighter: Fighter, { action, cast }: Use): ((cell: number) => boolean) | null {
  if (!cast && action.kind === 'leap') {
    const leapTo = boundsOf(battle, fighter, action);
    return (cell) => leapTo(cell) !== undefined;
  }
  if (!cast && action.kind === 'save' && action.onto) {
    const landOn = landingsOf(battle, fighter, action.onto);
    return (cell) => landOn(cell) !== undefined;
  }
  if (!cast && action.kind === 'ruins') {
    const lying = new Set(ruinablesOf(battle, fighter, action).map(({ at }) => at));
    return (cell) => lying.has(cell);
  }
  if (!cast && action.kind === 'gnaws') {
    const edges = new Set(edgesToEat(battle, fighter, action));
    return (cell) => edges.has(cell);
  }
  if (action.kind === 'gear' && asksOfGear(action) === 'place') return gearPlaces(battle, fighter, action);
  if (!cast && action.kind === 'companion')
    return (cell) =>
      action.bids === 'moves' ? maySendServant(battle, fighter, cell) : mayComeBackTo(battle, fighter, cell);
  if (!cast && action.kind === 'burrows') return (cell) => mayBurrowTo(battle, fighter, cell, !action.under);
  if (!cast && action.kind === 'charge') return (cell) => mayThrowTo(battle, fighter, action, cell);
  if (!cast && action.kind === 'covers') return (cell) => mayTurnLampTo(battle, fighter, cell);
  if (!cast && action.kind === 'rolls') {
    const reach = rollingOf(battle, fighter);
    return (cell) => mayRollTo(battle, fighter, cell, reach);
  }
  if (!cast && action.kind === 'fetches') return (cell) => mayFetch(battle, fighter, action, cell);
  if (!cast && action.kind === 'goes') {
    const ways = waysOff(battle, fighter, action.goes ?? {});
    return (cell) => ways.has(cell);
  }
  if (cast?.spell.kind === 'works') return placesOutside(battle, fighter, cast.spell);
  if (action.kind === 'orders' && action.commands && askedToOrder(action.orders) === 'place')
    return placesToCommand(battle, fighter, action.commands);
  if (action.kind === 'orders' && action.orders === 'go') return placesToSend(battle, fighter);
  const goes = cast ? cast.spell.kind === 'step' : action.kind === 'step' && action.on !== 'others';
  if (!goes) return null;
  if (!cast && action.kind === 'step') return (cell) => mayStepBy(battle, fighter, action, cell);
  const feet = cast ? rangeOfSpell(cast.spell) : 0;
  return (cell) => mayStepTo(battle, fighter, cell, feet, cast?.spell.unsighted);
}

/** Whether an area may be put at a cell, or turned toward it. */
export function mayBePutAt(
  battle: Battle,
  fighter: Fighter,
  { action, standing, cast }: Use,
  area: EffectArea,
  at: number
): boolean {
  if (cast?.spell.tide && !mayRuleAt(battle, fighter, cast.spell, area, at)) return false;
  if (cast?.spell.ladders && !mayPutLadderAt(battle, at)) return false;
  if (cast?.spell.eye?.known && !standing) return mayWatchFrom(battle, at);
  if (action.kind === 'save' && action.keg) return kegsInReach(battle, fighter).some(({ from }) => from === at);
  if (asksOfArea(area) === 'around') return true;
  if (!isThrownArea(area)) return at !== fighter.at;
  return mayPutAreaAt(battle, fighter, area, at, standing);
}

/**
 * Has a fighter do what a hand asks of it, walking first where that is asked too, or null where it
 * cannot be done as the fight stands. A walk cut short by a blow leaves the rest undone. One in the body of another
 * does it in that (see `possess`).
 */
export function doByHand(battle: Battle, fighter: Fighter, order: HandOrder, draw: Draw): Beat[] | null {
  const body = bodyOf(battle, fighter);
  const isPlayed =
    !goesByOrders(fighter.effects) &&
    (fighter.home === undefined || handOver(fighter.id, fighter.effects) !== undefined);
  if (!body) return isPlayed ? doOrdered(battle, fighter, order, draw) : null;
  if (body.gone || !isAbleWithin(fighter)) return null;
  return asTurnOf(battle, body, () =>
    order.key === HAND_LEAVE ? orNone(leaveBody(battle, body)) : doOrdered(battle, body, order, draw)
  );
}

function doOrdered(battle: Battle, fighter: Fighter, order: HandOrder, draw: Draw): Beat[] | null {
  if (!canAct(fighter) || battle.turn !== fighter.id) return null;
  if (isInJar(fighter) && order.key !== HAND_UNHOLD && !foundBy(battle, fighter, order.key)) return null;
  const { hit } = fighter.spent;
  if (order.key === HAND_LET_HIT_GO) return hit ? letGo(fighter) : null;
  const one = lashBehind(battle, fighter, order.key);
  if (one) return lash(fighter, one, () => lashOut(battle, one, order, draw));
  const other = biddingBehind(battle, fighter, order.key);
  if (other) return bid(fighter, other, () => strikeAsBid(battle, other, order, draw), draw);
  const spur = spurBehind(battle, fighter, order.key);
  if (spur) return spurOn(battle, spur, order, draw);
  const found = foundBy(battle, fighter, order.key);
  if (!found?.use?.cast?.spell.afterHit) fighter.spent.hit = undefined;
  const beats = handOut(battle, fighter, order, found, draw);
  if (!beats) fighter.spent.hit = hit;
  return beats;
}

/** Has a chain strike whom a hand has it strike, where that one is in its reach. */
function lashOut(battle: Battle, { striker, key }: Lash, order: HandOrder, draw: Draw): Beat[] | null {
  const own = { ...order, key, to: undefined };
  const found = foundIn(battle, striker).get(key);
  return found && isMetBy(battle, striker, own, found) ? done(battle, striker, own, found, draw) : null;
}

/** Has a familiar strike whom a hand has it strike, where that one is in its reach. */
function strikeAsBid(battle: Battle, one: Bidding, order: HandOrder, draw: Draw): Beat[] | null {
  const own = { ...order, key: one.key, to: undefined };
  const found = blowBid(battle, one);
  return found && isMetBy(battle, one.striker, own, found) ? done(battle, one.striker, own, found, draw) : null;
}

/**
 * Does what a hand orders, once a hit the fighter struck is let go of where the order is anything but a spell cast
 * immediately after it (see `hitFor`), which is cast where the fighter stands.
 */
function handOut(
  battle: Battle,
  fighter: Fighter,
  order: HandOrder,
  found: Found | undefined,
  draw: Draw
): Beat[] | null {
  if (order.key === HAND_STAND) return orNone(standUp(battle, fighter));
  if (order.key === HAND_CLIMB) return orNone(climbUp(battle, fighter, feetLeft(battle, fighter)));
  const down = wayDownBy(order.key);
  if (down) return orNone(goDown(battle, fighter, down, order.at, draw));
  if (order.key === HAND_CRAWL) return orNone(crawlOut(battle, fighter));
  if (order.key === HAND_DONE) return orNone(finishSaid(fighter));
  if (order.key === HAND_LOOK) return orNone(lookAgain(battle, fighter, draw));
  if (order.key.startsWith(`${HAND_PICK}/`))
    return orNone(pickUp(battle, fighter, order.key.slice(HAND_PICK.length + 1)));
  if (order.key.startsWith(`${HAND_DRAW}/`))
    return orNone(handleOne(battle, fighter, order.key.slice(HAND_DRAW.length + 1), true));
  if (order.key.startsWith(`${HAND_STOW}/`))
    return orNone(handleOne(battle, fighter, order.key.slice(HAND_STOW.length + 1), false));
  if (order.key === HAND_GATHER) return battle.leisure ? orNone(gatherUp(battle, fighter)) : null;
  if (order.key === HAND_DRESS) return battle.leisure ? orNone(dress(fighter)) : null;
  if (order.key === HAND_ANOINT) return battle.leisure ? orNone(makeOintment(battle, fighter, draw)) : null;
  if (order.key === HAND_LOFT)
    return orNone(loft(battle, fighter, fighter, loftedBy(fighter)?.name ?? '', loftLeft(fighter)));
  if (order.key === HAND_UNHOLD) return orNone(letDown(battle, fighter, draw));
  if (order.key === HAND_YIELD) return orNone(turnYielding(battle, fighter));
  if (order.key === HAND_ORDER) return orNone(orderGuardian(battle, fighter));
  if (order.key.startsWith(`${HAND_DISMISS}/`))
    return orNone(dismiss(battle, fighter, order.key.slice(HAND_DISMISS.length + 1), draw));
  if (order.key === HAND_DRAG || order.key.startsWith(`${HAND_RELEASE}/`)) return holdsOn(battle, fighter, order.key);
  if (order.key === HAND_REINS) return orNone(turnReins(battle, fighter, draw));
  if (order.key === HAND_GET_OFF) return order.at === undefined ? null : orNone(getOff(battle, fighter, order.at));
  if ([HAND_LEAD, HAND_RIDE].some((one) => order.key.startsWith(`${one}/`)))
    return getsOn(battle, fighter, order.key, draw);
  if (order.key.startsWith(`${HAND_POISE}/`)) return poise(battle, fighter, order, draw);
  if (order.key === HAND_WALK) return order.to === undefined ? null : walkTo(battle, fighter, order, draw);
  if (order.key === HAND_COMPELLED) return compelledWay(battle, fighter) ? moveCompelled(battle, fighter, draw) : null;
  if (!found || !isMetBy(battle, fighter, order, found)) return null;
  const goes = goesFirst(fighter, order);
  if (found.use?.cast?.spell.afterHit && goes) return null;
  const walked = goes ? walkTo(battle, fighter, order, draw) : [];
  if (!walked) return null;
  if (!canAct(fighter) || goesFirst(fighter, order)) return walked;
  return [...walked, ...done(battle, fighter, order, found, draw)];
}

/** Has a fighter get on the back of whom an order names, to lead it or to have it go as it likes. */
function getsOn(battle: Battle, fighter: Fighter, key: string, draw: Draw): Beat[] | null {
  const mount = mountsBeside(battle, fighter).find(
    ({ id }) => key === `${HAND_LEAD}/${id}` || key === `${HAND_RIDE}/${id}`
  );
  const leads = key.startsWith(`${HAND_LEAD}/`);
  if (!mount || (leads && !mayLeadNow(battle, fighter, mount))) return null;
  return orNone(getOn(battle, fighter, mount, leads, draw));
}

/** Has a fighter let go of one it holds, or go on without those it holds or with them again, where it holds any. */
function holdsOn(battle: Battle, fighter: Fighter, key: string): Beat[] | null {
  const held = releasable(battle, fighter);
  if (held.length < 1) return null;
  if (key === HAND_DRAG) {
    fighter.spent.leaves = !fighter.spent.leaves;
    return [];
  }
  const one = held.find(({ id }) => key === `${HAND_RELEASE}/${id}`);
  return one ? [...release(fighter, one), ...unpin(battle)] : null;
}

/** Lets the hit a fighter just struck go, none of the spells cast immediately after one cast on it. */
function letGo(fighter: Fighter): Beat[] {
  fighter.spent.hit = undefined;
  return [];
}

function orNone(beats: Beat[]): Beat[] | null {
  return beats.length > 0 ? beats : null;
}

/** Whether an order has a fighter go somewhere before it does anything else: to another cell, or to another height. */
function goesFirst({ at, up = 0 }: Fighter, { to, aloft }: HandOrder): boolean {
  return to !== undefined && (to !== at || (aloft ?? up) !== up);
}

/** Has a fighter go to the cell an order asks for, and as high up there as it says where it goes through the air. */
function walkTo(battle: Battle, fighter: Fighter, { to = -1, aloft }: HandOrder, draw: Draw): Beat[] | null {
  const { wayTo, upAt } = handReach(battle, fighter, aloft);
  const way = wayTo(to);
  if (way.length < 1) return null;
  const aim = upAt(to);
  return orNone(walk(battle, fighter, way, feetLeft(battle, fighter), draw, aim === undefined ? {} : { aim }));
}

/** Whether an order can be done as things stand, from where the fighter is or from where it asks it to walk first. */
export function mayDo(battle: Battle, fighter: Fighter, order: HandOrder): boolean {
  const { key, to = fighter.at, aloft } = order;
  const found = foundBy(battle, fighter, key);
  if (!found || !isMetBy(battle, fighter, order, found)) return false;
  return !goesFirst(fighter, order) || handReach(battle, fighter, aloft).cells.includes(to);
}

/** Whether what an order names is there to be done, and whom or what it is turned on is in reach of it. */
function isMetBy(battle: Battle, fighter: Fighter, order: HandOrder, found: Found): boolean {
  const { key, targets = [], at, to = fighter.at } = order;
  const { asks, most, alone, asking, divides, whoever: mayBeAny = false } = told(battle, fighter, key, found, true);
  if (asking && !(order.asked ? mayAsk(asking, order.asked) : asking.of.length > 0 || asking.mayOmit)) return false;
  if (asks === 'nothing' || asks === 'around' || asks === 'hit') return true;
  if (alone && targets.length < 1) return true;
  const aloft = goesFirst(fighter, order) ? handReach(battle, fighter, order.aloft).upAt(to) : undefined;
  const lookFrom = (look: () => boolean): boolean =>
    standingAt(battle, fighter, to, () => castingFrom(battle, fighter, found.use ?? {}, look), aloft);
  return lookFrom(() => {
    if (asks === 'place') {
      const cell = at ?? besideNamed(battle, fighter, found, targets);
      return cell !== undefined && takenBy(battle, fighter, key, cell) !== null;
    }
    if (asks === 'wall') {
      const spell = found.use?.cast?.spell;
      return spell !== undefined && mayLayWall(battle, fighter, spell, order.wall);
    }
    if (asks === 'places') {
      const cast = found.use?.cast;
      if (cast?.spell.kind === 'summon') return mayCallToAll(battle, fighter, cast, order.points ?? []);
      if (found.use?.standing) return mayRelight(battle, found.use.standing, order.points ?? []);
      return cast !== undefined && placesFit(battle, fighter, cast.spell, cast.level, order.points ?? []);
    }
    if (targets.length < 1 || targets.length > most) return false;
    if (divides !== undefined && order.shares && !isDivided(divides, targets.length, order.shares)) return false;
    if (!areNear(battle, found, targets)) return false;
    const spell = found.use?.cast?.spell;
    if (spell?.brings && (at === undefined || !mayStepTo(battle, fighter, at, rangeOfSpell(spell), spell.unsighted)))
      return false;
    const held = targets.flatMap((id) => fighterOf(battle, id) ?? []);
    const sends = found.use?.action;
    if (sends?.kind === 'step' && sends.on === 'others') {
      if (at === undefined || !held.every((one) => maySendTo(battle, fighter, one, sends, at))) return false;
    }
    if (found.use?.cast && spell?.summon?.renews && !mayHoldAll(battle, fighter, found.use.cast, held)) return false;
    const [first] = targets;
    return targets.every((id) => {
      const isFurther = goesOnFrom(found, first) && id !== first;
      const isReached = (one: Fighter | StruckThing): boolean =>
        isFurther ? isFurtherOn(battle, found, first, id) : reachesAim(battle, fighter, found, one);
      const target = fighterOf(battle, id);
      if (!target) {
        const thing = turnsOnThings(found) ? thingIn(battle, id) : undefined;
        return thing !== undefined && mayAimAt(battle, found.use, thing) && isReached(thing);
      }
      const thrown = found.use?.action.kind === 'save' ? found.use.action.throws : undefined;
      if (thrown && at !== undefined && !mayThrowInto(battle, fighter, target, thrown.feet, at)) return false;
      const isAny = order.whoever === true && mayBeAny;
      if (!isMeant(battle, fighter, isFurther ? foundOnward(found) : found, asks, target, isAny)) return false;
      return isReached(target) && drawsOnPool(fighter, found, target, order);
    });
  });
}

/** Where what a spell sends out goes to strike one an order names, telling no place for it (see `sentTo`). */
function besideNamed(battle: Battle, fighter: Fighter, { use }: Found, targets: readonly string[]): number | undefined {
  return use?.cast && isSent(use.cast.spell) ? sentTo(battle, fighter, use, { targets: [...targets] }) : undefined;
}

/**
 * Those picked for a use to be turned on at once with somebody picked last: those of them near enough that one for it
 * to be turned on them all (see `Spell.within`), and that one after them; the last of them, where that is more than it
 * may be turned on. The first stays the first of one that goes on from there (see `Spell.branches`).
 */
export function picksWith(
  battle: Battle,
  fighter: Fighter,
  key: string,
  picked: readonly string[],
  last: string,
  most = Infinity
): string[] {
  const spell = foundBy(battle, fighter, key)?.use?.cast?.spell;
  const kept = [...picked.filter((id) => id !== last && mayBothBe(battle, spell, id, last)), last];
  const over = Math.max(0, kept.length - most);
  return spell?.branches === undefined ? kept.slice(over) : [...kept.slice(0, 1), ...kept.slice(1 + over)];
}

/** Those left picked for a use as one of them is put out: nobody, where that is the first it goes on to the rest from. */
export function picksWithout(
  battle: Battle,
  fighter: Fighter,
  key: string,
  picked: readonly string[],
  out: string
): string[] {
  const isFirst = picked[0] === out;
  return isFirst && foundBy(battle, fighter, key)?.use?.cast?.spell.branches !== undefined
    ? []
    : picked.filter((id) => id !== out);
}

/** Whether all those an order names are near enough one another for a use to be turned on them at once. */
function areNear(battle: Battle, { use }: Found, targets: readonly string[]): boolean {
  const spell = use?.cast?.spell;
  return targets.every((one, nth) => targets.slice(nth + 1).every((other) => mayBothBe(battle, spell, one, other)));
}

/** Whether an order draws anything on the store of healing it heals out of, where it heals out of one. */
function drawsOnPool(fighter: Fighter, { use }: Found, target: Fighter, order: HandOrder): boolean {
  const action = use?.action;
  if (action?.kind !== 'heal' || !action.pooled) return true;
  const drawn = drawnFromPool(fighter, action, target, { amount: order.amount, cures: [...(order.cures ?? [])] });
  return drawn.amount + drawn.cures.length > 0;
}

/**
 * Those the orb of a spell that leaps is to leap on to from the one it is cast at, the best first, as the one casting
 * it would choose them for itself; none for any other use.
 */
export function leapsChosen(battle: Battle, fighter: Fighter, { cast }: Use, targets: readonly string[]): string[] {
  const first = cast?.spell.leaps ? fighterOf(battle, targets[0]) : undefined;
  if (!cast || !first) return [];
  return leapsFrom(battle, fighter, cast, first).map(({ who }) => who.id);
}

function done(
  battle: Battle,
  fighter: Fighter,
  { targets = [], spared, at, up, item, key, amount, shares, cures, wall, points, asked, whoever }: HandOrder,
  found: Found,
  draw: Draw
): Beat[] {
  const { use, plain, at: skill } = found;
  if (plain) return doPlain(battle, fighter, plain, 'action', draw, targets[0], skill);
  if (!use) return [];
  const { asks } = askedBy(battle, fighter, use);
  const aim = {
    targets: asks === 'nothing' ? [fighter.id] : [...targets, ...leapsChosen(battle, fighter, use, targets)],
    ...(asks === 'around' ? { at: fighter.at } : at === undefined ? {} : { at }),
    ...(up ? { up } : {}),
    ...(item ? { item } : {}),
    ...(spared ? { spared: [...spared] } : {}),
    ...(amount === undefined ? {} : { amount }),
    ...(shares ? { shares: [...shares] } : {}),
    ...(cures ? { cures: [...cures] } : {}),
    ...(wall && asks === 'wall' ? { wall } : {}),
    ...(points && asks === 'places' ? { points: [...points] } : {}),
    ...(asked ? { asked } : {}),
    ...(whoever ? { whoever } : {}),
  };
  const [aimed = ''] = targets;
  const first = begunAt(battle, fighter, found, fighterOf(battle, aimed) ?? thingIn(battle, aimed));
  if (!first) return perform(battle, fighter, use, aim, draw);
  const begun = perform(battle, fighter, first, {}, draw);
  const left = foundIn(battle, fighter);
  const blow = [left.get(key), ...left.values()].find(
    (one) => one?.use?.pending && one.use.action.name === use.action.name
  );
  return blow?.use ? [...begun, ...perform(battle, fighter, blow.use, aim, draw)] : begun;
}

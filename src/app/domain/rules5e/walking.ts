import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Air, type AirSpot, feetStraight, flightAlong, reachThrough } from '@axe/domain/rules5e/air-ways';
import { answered, react, snapOf } from '@axe/domain/rules5e/answering';
import { decide, PASS } from '@axe/domain/rules5e/asking';
import { pressingOn } from '@axe/domain/rules5e/barriers';
import type { Battle, Beat, EffectOn, Fighter, MoveHow } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  canSnap,
  fighterOf,
  flies,
  foesOf,
  hasBoon,
  isUp,
  othersAbout,
  snap,
} from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintFor,
  footprintOf,
  type Gait,
  gaitOn,
  GROUND,
  groundIs,
  hasRoom,
  hasSight,
  InTheWay,
  isEthereal,
  isLevelWith,
  type Leap,
  pitOf,
  type Place,
  Reach,
  reachOf,
  RUN_UP,
  spaceAt,
  type Stretch,
} from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { crossCircles } from '@axe/domain/rules5e/circle-crossing';
import { climbTo, climbUp, holdOnTo, leapsOutOf, toldDown } from '@axe/domain/rules5e/climbing';
import { bringAlong, hostOf, isClungBy } from '@axe/domain/rules5e/clinging';
import {
  canAct,
  canSee,
  canSeeAt,
  dropEffects,
  goesOverIce,
  hasCondition,
  isStopped,
  isUnteleported,
  letGo,
  slipsBy,
  speedOf,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { isLostWith } from '@axe/domain/rules5e/dropped-weapons';
import { comeInto } from '@axe/domain/rules5e/entering';
import { neverAttacks } from '@axe/domain/rules5e/familiars';
import { isNoLarger, mayStrikeAt } from '@axe/domain/rules5e/fit-for';
import { airOver, type Fill, goesByAir, type Toll } from '@axe/domain/rules5e/flying';
import { isInWalls, mayShare, moverOf } from '@axe/domain/rules5e/gait';
import { gatesAt, goThroughGate } from '@axe/domain/rules5e/gates';
import { bareHanded, broughtBy, canWield, type Drag, dragAlong, dragOf } from '@axe/domain/rules5e/grappling';
import { bring, letGoAll } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { skimsWater, swimsHard } from '@axe/domain/rules5e/immersion';
import { improvisedOf } from '@axe/domain/rules5e/improvised';
import { bringsNear, heldOff } from '@axe/domain/rules5e/kept-off';
import { touchDoors, unjam } from '@axe/domain/rules5e/laid-things';
import { handsAloft } from '@axe/domain/rules5e/made-hands';
import { asTurnOf, leaderOf, mountLedBy, mountOf, onFoot, thoseOn } from '@axe/domain/rules5e/mounted';
import { fadeInLight } from '@axe/domain/rules5e/phantasms';
import { bringRiders, partFromSeat, settleRiding, sitOn } from '@axe/domain/rules5e/riding';
import { cellsUnderStones } from '@axe/domain/rules5e/rolling-stones';
import { type AttackAction, CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { feelsStir } from '@axe/domain/rules5e/sensing';
import { breakOut, isSealedOff, leaveSphere } from '@axe/domain/rules5e/shutting';
import { isOffFloor, pitUnder, shutBySnares, spotSnares, stepOnSnares } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { enterStanding, heightsNow, type Slowing, slowingFor } from '@axe/domain/rules5e/standing-spells';
import { endedMove } from '@axe/domain/rules5e/startled';
import { stir } from '@axe/domain/rules5e/stillness';
import { getLoose, mayTakeIn, takingInOf } from '@axe/domain/rules5e/swallowing';
import { takeSides } from '@axe/domain/rules5e/swaying';
import { placeOf, toldMoved, Trail } from '@axe/domain/rules5e/trails';
import { harmOfTreading, knowsOf, lookBefore, unknownTo } from '@axe/domain/rules5e/trodden-ground';
import { slipsOutOf } from '@axe/domain/rules5e/unbound';
import { unmaskByMoving } from '@axe/domain/rules5e/unmasking';
import { upendingAt } from '@axe/domain/rules5e/upended';
import { groundPast, slabOf } from '@axe/domain/rules5e/wall-heights';
import { stillerAt } from '@axe/domain/rules5e/wards';
import { struggle } from '@axe/domain/rules5e/waves';
import { type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** What is in the way of a fighter besides the ground. */
export interface OthersInTheWay {
  /** The cells of others it may not pass, as it goes over the ground, or as high up as it is (see {@link levelOver}). */
  shut: Set<number>;
  /** The cells of others it passes slowly so. */
  slow: Set<number>;
  /** The cells of others it may not stop on so. */
  taken: Set<number>;
  /** The cells of the traps it knows of, which it does not set foot on. */
  holes: Set<number>;
  /** Each of those others, however high up, as one that goes through the air has it in its way (see `airOver`). */
  bodies: readonly Fill[];
}

/**
 * How high up a fighter is over a cell as it goes about no higher and no lower than it is: as far down as it is in the
 * pit it is down in, and on the ground out of that.
 */
function levelOver(ground: BattleGround, fighter: Fighter): (cell: number) => number {
  const { up = 0 } = fighter;
  const pit = pitOf(ground, fighter);
  return (cell) => (pit && !pit.cells.includes(cell) ? 0 : up);
}

/**
 * What is in the way of a fighter besides the ground. Nobody whose space it is in already shuts it in there; one that
 * goes through walls goes through others as well; one that may share the space of another may stop in it; and neither
 * is in the way of the other where one of them is to be inside of the other then (see `comesInside`), nor on another
 * plane, nor so much higher up that one goes by under the other.
 */
export function othersInTheWay(battle: Battle, fighter: Fighter): OthersInTheWay {
  const { ground } = battle;
  const { grid } = ground;
  const { phases } = moverOf(fighter);
  const own = new Set(footprintFor(grid, fighter, fighter));
  const levelAt = levelOver(ground, fighter);
  const shut = new Set<number>();
  const slow = new Set<number>();
  const taken = new Set<number>();
  const bodies: Fill[] = [];
  if (!isOffFloor(fighter)) for (const cell of cellsUnderStones(battle)) slow.add(cell);
  for (const other of othersAbout(battle, fighter)) {
    const isFriend = other.side === fighter.side;
    const isSmallFry = battle.edition !== '5.1' && other.creature.size === 'tiny';
    const isLetBy = isFriend || isSmallFry || !isUp(other) || hasCondition(other, 'incapacitated');
    const isSlow = battle.edition === '5.1' || !(isFriend || isSmallFry);
    const shares = mayShare(fighter, other) || comesInside(battle, fighter, other);
    const cells = footprintFor(grid, fighter, other);
    const isPassed = isLetBy || shares || phases === true || slipsPast(fighter, other);
    const isShut = !isPassed && !(isLevelWith(fighter, other) && cells.some((cell) => own.has(cell)));
    const { id, span, up: low = 0 } = other;
    bodies.push({ id, cells: new Set(cells), low, high: low + span * FEET_A_CELL, isShut, isSlow, isTaken: !shares });
    for (const cell of cells) {
      if (!isLevelWith({ at: cell, span: fighter.span, up: levelAt(cell) }, other)) continue;
      if (!shares) taken.add(cell);
      if (isShut) shut.add(cell);
      if (isSlow) slow.add(cell);
    }
  }
  return { shut, slow, taken, holes: shutBySnares(battle, fighter), bodies };
}

/**
 * Whether one of two would be inside of the other as a creature comes into the space of another: of itself, going into
 * the spaces of those it takes in (see `Trampling.into`), or of that other, for one that takes in whoever comes into
 * its own (see `takingInOf`).
 */
function comesInside(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const { tramples } = fighter.spent;
  const swallows = tramples?.into && isNoLarger(other, tramples.noLarger) ? tramples.asks.fail?.swallows : undefined;
  if (swallows && mayTakeIn(battle, fighter, other, swallows)) return true;
  const takes = isUp(other) ? takingInOf(other) : undefined;
  return takes !== undefined && mayTakeIn(battle, other, fighter, takes.swallows);
}

/** Those a fighter is known to be taken inside of as it comes into their space. */
function thoseTakingIn(battle: Battle, fighter: Fighter): Fighter[] {
  return othersAbout(battle, fighter).filter(
    (other) => isUp(other) && takingInOf(other) && isKnownTo(battle, fighter, other)
  );
}

/** Whether a space is any of that of one of some others, as high up as that is. */
function isAmid(grid: CellGrid, spot: Footing, others: readonly Fighter[]): boolean {
  if (others.length < 1) return false;
  const cells = footprintOf(grid, spot);
  return others.some((one) => isLevelWith(spot, one) && footprintOf(grid, one).some((cell) => cells.includes(cell)));
}

/**
 * Whether a creature gets by an enemy for their sizes: by one two sizes off its own, for the nimble by any larger one,
 * or by those it tramples as it goes.
 */
function slipsPast(fighter: Fighter, other: Fighter): boolean {
  const sizeOf = ({ creature: { size } }: Fighter): number => CREATURE_SIZES.indexOf(size);
  const { tramples } = fighter.spent;
  if (tramples && !tramples.into && isNoLarger(other, tramples.noLarger)) return true;
  const larger = sizeOf(other) - sizeOf(fighter);
  return Math.abs(larger) >= 2 || (larger > 0 && traitOf(fighter, 'halflingNimbleness') !== undefined);
}

/**
 * The blows a creature may strike at one who leaves its reach, the hardest first: those it strikes from up close, has
 * at hand, and may strike at that one (see `isFitFor`), and after them all its bare fist, where that does any harm;
 * none for a familiar or another that never attacks.
 */
export function blowsInPassing(battle: Battle, fighter: Fighter, target: Fighter): AttackAction[] {
  if (neverAttacks(fighter)) return [];
  const near = [...(fighter.creature.actions ?? []), ...improvisedOf(fighter)].filter(
    (one): one is AttackAction =>
      one.kind === 'attack' &&
      one.to !== 'ranged' &&
      one.recharge === undefined &&
      !isLostWith(battle, fighter, one) &&
      canWield(battle, fighter, one, false) &&
      mayStrikeAt(battle, fighter, target, one)
  );
  const worth = (one: AttackAction): number =>
    (one.hit?.damage ?? []).reduce((sum, roll) => sum + (roll.when || roll.instead ? 0 : averageOf(roll.dice)), 0);
  const fists = bareHanded(battle, fighter).filter(
    (one): one is AttackAction =>
      one.kind === 'attack' &&
      worth(one) > 0 &&
      !near.some(({ name }) => name === one.name) &&
      mayStrikeAt(battle, fighter, target, one)
  );
  return [...near.sort((a, b) => worth(b) - worth(a)), ...fists];
}

/** The blow a creature left to itself strikes at one who leaves its reach (see `blowsInPassing`). */
export function blowInPassing(battle: Battle, fighter: Fighter, target: Fighter): AttackAction | undefined {
  return blowsInPassing(battle, fighter, target)[0];
}

/** One who would strike at a fighter for leaving so far a reach of its, and the blows of its that reach so far. */
export interface Watcher {
  readonly foe: Fighter;
  readonly reach: number;
  readonly blows: readonly AttackAction[];
  /** Whether the first of those is the hardest blow it has, which one left to itself waits for. */
  readonly isBest: boolean;
}

/**
 * Those who would strike at a fighter for leaving their reach, and how far each reaches, once for each reach of the
 * weapons it has at hand: not whom it drags along, who do not come out of reach of it.
 */
export function watchersOf(battle: Battle, fighter: Fighter): Watcher[] {
  if (fighter.spent.slipped || slipsBy(fighter)) return [];
  const brought = broughtBy(battle, fighter);
  return foesOf(battle, fighter).flatMap((foe) => {
    if (brought.includes(foe)) return [];
    if (!canSnap(foe) || boonsOf(foe).some((boon) => boon.noOpportunity || boon.harmless)) return [];
    const all = blowsInPassing(battle, foe, fighter);
    const reachOf = ({ reach = 5 }: AttackAction): number => reach;
    return [...new Set(all.map(reachOf))].map((reach): Watcher => {
      const blows = all.filter((one) => reachOf(one) === reach);
      return { foe, reach, blows, isBest: blows[0] === all[0] };
    });
  });
}

/** Whether whoever strikes at a fighter for leaving its reach does so at a disadvantage. */
function isHardToSnap(fighter: Fighter): boolean {
  return traitOf(fighter, 'escapesHorde') !== undefined || hasBoon(fighter, 'leavesWell');
}

/**
 * Has those a fighter leaves the reach of strike at it for that, each once, as long as it is not dead (see
 * `watchersOf`).
 */
export function strikeInPassing(battle: Battle, fighter: Fighter, drawn: readonly Watcher[], draw: Draw): Beat[] {
  return [...new Set(drawn.map(({ foe }) => foe))].flatMap((foe) => {
    const its = drawn.filter((one) => one.foe === foe);
    const best = its.find(({ isBest }) => isBest)?.blows[0];
    const use = fighter.dead
      ? undefined
      : snapOf(
          battle,
          foe,
          fighter,
          its.flatMap(({ blows }) => blows),
          best
        );
    if (!use) return [];
    snap(foe);
    const { action: struck } = use;
    const isWorse = isHardToSnap(fighter);
    const action = isWorse && struck.kind === 'attack' ? { ...struck, worse: true as const } : struck;
    const target = struck.kind === 'attack' ? struckInPassing(battle, foe, fighter, struck) : fighter;
    return react(battle, foe, { ...use, action }, { targets: [target.id] }, draw);
  });
}

/**
 * Whom somebody strikes for whose leaving its reach: that one, or by the older rules whoever is on the back of it, as it
 * likes. One left to itself goes for the rider, unless the blow is as good as sure to fell the mount.
 */
function struckInPassing(battle: Battle, foe: Fighter, mount: Fighter, action: AttackAction): Fighter {
  if (battle.edition !== '5.1') return mount;
  const riders = thoseOn(battle, mount).filter(
    (one) => canSee(battle, foe, one) && mayStrikeAt(battle, foe, one, action)
  );
  if (riders.length < 1) return mount;
  const options = riders.map(({ id, creature }) => ({ id, name: creature.name, who: id }));
  const about = { is: 'unseats', who: mount.id, name: action.name } as const;
  const deals = (action.hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  const pick = decide(battle, foe, about, options, () => (deals >= mount.hp ? PASS : riders[0].id));
  return riders.find(({ id }) => id === pick) ?? mount;
}

/**
 * Whether a fighter may teleport to a cell so many feet off at the most: one that nobody stands on with room for it,
 * and that it sees with nothing in the way, but for what goes `blindly`, to wherever nobody is known to stand; and
 * neither to nor from where all magic is stilled, nor where nothing teleports it (see `isUnteleported`), nor past force
 * that nothing goes through (see `isSealedOff`).
 */
export function mayStepTo(battle: Battle, fighter: Fighter, at: number, feet: number, blindly = false): boolean {
  const { ground } = battle;
  const alone = onFoot(fighter);
  const spot = spaceSentTo(battle, alone, at);
  const { span, up } = fighter;
  const from = blindly && !isEthereal(fighter) ? { at: fighter.at, span, up } : fighter;
  if (at === fighter.at || feetBetween(ground.grid, from, spot) > feet) return false;
  if (stillerAt(battle, fighter) || stillerAt(battle, spot) || isUnteleported(battle, fighter)) return false;
  if (isSealedOff(battle, fighter, spot)) return false;
  if (!blindly && !(hasSight(ground, fighter, spot) && canSeeAt(battle, fighter, spot))) return false;
  const known = othersAbout(battle, alone).filter((other) => !blindly || isKnownTo(battle, fighter, other));
  const cells = footprintOf(ground.grid, spot);
  const isIn = (other: Fighter): boolean =>
    isLevelWith(spot, other) && footprintFor(ground.grid, fighter, other).some((cell) => cells.includes(cell));
  return isRoomFor(battle, alone, spot) && !known.some(isIn);
}

/**
 * The space a fighter is in as something sends it to a cell and says no more of how high up that is: as high up as it
 * is, or as the ceiling there lets it be, where it keeps itself up there or something holds it up; as far down as it is
 * in the pit it is down in, and as high as the wall hung flat that it is on is; and on the ground off either of those.
 */
export function spaceSentTo({ ground }: Battle, fighter: Fighter, at: number): Footing {
  const spot = spaceAt(ground, fighter, at);
  const { span, up = 0 } = spot;
  if (up <= 0) return spot;
  const isHeld = goesByAir(fighter) || fighter.effects.some(({ holdsUp, boon }) => holdsUp || boon?.lofted);
  if (!isHeld && slabOf(ground, spot) === undefined) return { at, span };
  const high = Math.min(up, headroomOf(ground, { at, span }));
  return { at, span, ...(high > 0 ? { up: high } : {}) };
}

/**
 * Whether there is room for a fighter in a space, up in the air as well as on the ground, of which there is any but in
 * force on the ethereal plane.
 */
function isRoomFor({ ground }: Battle, fighter: Fighter, spot: Footing): boolean {
  if (isEthereal(fighter)) return gaitOn(ground, moverOf(fighter)).isOpen(spot.at);
  return hasRoom(ground, spot, flies(fighter) || spot.up !== undefined);
}

/**
 * Whether anybody of the side of a fighter knows where somebody is, for seeing it, for feeling it stir or for being it.
 */
export function isKnownTo(battle: Battle, { side }: Fighter, other: Fighter): boolean {
  return battle.fighters.some(
    (one) =>
      one.side === side &&
      (one === other || (isUp(one) && (canSee(battle, one, other) || feelsStir(battle, one, other))))
  );
}

/**
 * Has a fighter teleport to a cell, and whoever held it or was held by it be let go where they are parted; unless force
 * that keeps it from that, or a circle, has it stay where it is (see `breakOut`, `crossCircles`). It goes off the back
 * of whom it rides, and out from under whoever rides it, unless it brings those along.
 */
export function stepTo(battle: Battle, fighter: Fighter, at: number, draw: Draw, bringsRiders = false): Beat[] {
  const { isOut, beats } = breakOut(battle, fighter, at, draw);
  if (!isOut) return beats;
  const crossed = crossCircles(battle, fighter, fighter, { ...fighter, at }, draw);
  beats.push(...crossed.beats);
  if (!crossed.isOver) return beats;
  const out = [...beats, ...getLoose(fighter), ...partFromSeat(battle, fighter, bringsRiders)];
  const from = placeOf(fighter);
  const { up } = spaceSentTo(battle, fighter, at);
  Object.assign(fighter, { at, up, climbing: undefined });
  leaveSphere(battle, fighter);
  return [...out, ...toldMoved(fighter, from, 'step'), ...bringRiders(battle, fighter), ...letGoAll(battle)];
}

/**
 * What going into the space of one of its own side that it harms so counts for with a fighter, in feet out of its way,
 * or into that of one that takes it inside.
 */
const HARMS_ITS_OWN = 60;

/** How somebody means to get about. */
export interface ReachAsked {
  /** How high up it means to be as it comes to rest, where it goes through the air: as high as it is, or so many feet. */
  readonly aim?: number;
  /** The steps it does not take, though it might. */
  readonly shuns?: (from: number, to: number) => boolean;
}

/**
 * Every cell a fighter can get to within so many feet, the blows it would draw weighed in: over the ground, or through
 * the air, to be as high up there as it means to be (see `airOver`). Only where somebody else has it go (`isSent`) does
 * one that goes through walls stop inside one, as it is harmed there, one that may share the space of others stop in
 * that of one of its own side, and one that knows of a creature it would be taken inside of come into the space of
 * that. Whoever is on the back of another gets where that one does.
 */
export function reachFor(
  battle: Battle,
  fighter: Fighter,
  feet: number,
  dreadEach = 12,
  isSent = false,
  asked: ReachAsked = {}
): Reach {
  const mount = mountOf(battle, fighter);
  if (mount) return reachFor(battle, mount, feet, dreadEach, isSent, asked);
  const { ground } = battle;
  const { grid } = ground;
  const { aim, shuns } = asked;
  const { span } = fighter;
  const others = othersInTheWay(battle, fighter);
  const taking = thoseTakingIn(battle, fighter);
  const own = isSent ? [] : thoseOfItsOwn(battle, fighter);
  const mover = moverOf(fighter);
  const mayStayIn = (spot: Footing): boolean =>
    isSent || (!isAmid(grid, spot, own) && (!mover.phases || isEthereal(fighter) || !isInWalls(battle, spot)));
  const dread = dreadFor(battle, fighter, { dreadEach, own, taking: isSent ? taking : [] });
  const isTakenIn = (spot: Footing): boolean => !isSent && isAmid(grid, spot, taking);
  const eaters = new Set(isSent ? [] : taking.map(({ id }) => id));
  const bodies = others.bodies.map((one) => (eaters.has(one.id) ? { ...one, isShut: true } : one));
  const { cost, aloft, air, ...steps } = stepsOf(battle, fighter, { ...others, bodies });
  const spotOf = ({ at, up }: AirSpot): Footing => ({ at, span, up });
  if (air) {
    const open: Air = {
      ...air,
      passages: (from, to) => (shuns?.(from, to) ? [] : air.passages(from, to)),
      mayRest: (at, up) => air.mayRest(at, up) && mayStayIn(spotOf({ at, up })),
    };
    const { at, up = 0 } = fighter;
    const feared = dread && ((from: AirSpot, to: AirSpot): number => dread(spotOf(from), spotOf(to)));
    return reachThrough(grid, open, { at, up }, aim ?? up, feet, feared);
  }
  const over = (at: number): Footing => spaceAt(ground, fighter, at);
  const unlessShunned = (feetOf: (from: number, to: number) => number) => (from: number, to: number) =>
    shuns?.(from, to) || isTakenIn(over(to)) ? Infinity : feetOf(from, to);
  const way: InTheWay = {
    ...others,
    ...steps,
    cost: unlessShunned(cost),
    aloft: unlessShunned(aloft),
    ...(dread ? { dread: (from, to) => dread(over(from), over(to)) } : {}),
  };
  const reach = reachOf(ground, mover, feet, way);
  return { ...reach, stops: (cell) => reach.stops(cell) && mayStayIn(over(cell)) };
}

/** What there is for a fighter to dread as it goes. */
interface Dreads {
  /** What drawing a blow counts for, in feet out of its way: nothing for one that minds none. */
  readonly dreadEach: number;
  /** Those of its own side whose space it may come into, harming them where it does harm to whom it comes upon. */
  readonly own: readonly Fighter[];
  /** Those it is taken inside of as it comes into their space, where it goes there at all. */
  readonly taking: readonly Fighter[];
}

/**
 * What tells against a fighter's going from one space to another, in feet out of its way: the blow it draws from each it
 * goes out of reach of, the harm it does its own, being taken inside of somebody, and what lies there that harms it (see
 * `harmOfTreading`). Nothing where nothing does.
 */
function dreadFor(
  battle: Battle,
  fighter: Fighter,
  { dreadEach, own, taking }: Dreads
): ((from: Footing, to: Footing) => number) | undefined {
  const { grid } = battle.ground;
  const watchers = dreadEach > 0 ? watchersOf(battle, fighter).filter(({ isBest }) => isBest) : [];
  const each = isHardToSnap(fighter) ? dreadEach / 2 : dreadEach;
  const harms = (fighter.creature.traits ?? []).some(({ entering }) => entering !== undefined);
  const shunned = [...(harms ? own : []), ...(dreadEach > 0 ? taking : [])];
  const trod = dreadEach > 0 ? harmOfTreading(battle, fighter) : undefined;
  if (watchers.length < 1 && shunned.length < 1 && !trod) return undefined;
  return (from, to) => {
    let sum = (isAmid(grid, to, shunned) ? HARMS_ITS_OWN : 0) + (trod?.(to.at) ?? 0);
    for (const { foe, reach } of watchers) {
      if (feetBetween(grid, foe, from) <= reach && feetBetween(grid, foe, to) > reach) sum += each;
    }
    return sum;
  };
}

/**
 * Every cell a fighter gets to of its own will, the blows it would draw weighed in, to be so high up there where it
 * goes through the air (see `reachFor`): not by a step by which a spell of its own would end (see `pressingOn`), nor by
 * one that has it fall up (see `upendingAt`) or takes it through a gate to another plane (see `gatesAt`).
 */
export function reachOfOwn(battle: Battle, fighter: Fighter, feet: number, dreadEach?: number, aim?: number): Reach {
  const mount = mountOf(battle, fighter);
  if (mount) return reachOfOwn(battle, mount, feet, dreadEach, aim);
  const [presses, upends] = [pressingOn(battle, fighter, aim), upendingAt(battle, fighter)];
  const leaves = gatesAt(battle, fighter);
  const isAnything = presses !== undefined || upends !== undefined || leaves !== undefined;
  const shuns = (from: number, to: number): boolean =>
    presses?.(from, to) === true || upends?.(to) === true || leaves?.(from, to) === true;
  return reachFor(battle, fighter, feet, dreadEach, false, { aim, ...(isAnything ? { shuns } : {}) });
}

/** Those of its own side whose space a fighter may share. */
function thoseOfItsOwn(battle: Battle, fighter: Fighter): Fighter[] {
  return othersAbout(battle, fighter).filter((one) => one.side === fighter.side && mayShare(fighter, one));
}

/** How a fighter's steps go as the board is now. */
export interface Steps {
  /** The feet a step from one cell to another takes it, as it goes about no higher and no lower than it is. */
  cost: (from: number, to: number) => number;
  /** How many times over the feet of a leap from one cell to another count. */
  aloft: (from: number, to: number) => number;
  /** Whether a cell is hard going to one that comes down on it from another. */
  isHard: (from: number, to: number) => boolean;
  gait: Gait;
  /** The air over the board, for one that goes about in that (see `goesByAir`). */
  air?: Air;
  /** Whether a cell is out of the pit the fighter is down in, which it has to climb out of to come there. */
  isOut: (to: number) => boolean;
}

/**
 * How a fighter's steps go, for its way to be planned and walked alike. A step is five feet, each foot of it as many as
 * the spells left make it, and one more where it is difficult terrain: rough ground to one that does not fly or is not
 * sure-footed, and what a creature makes rough about it (see `CreatureTrait.roughens`), where others stand that are
 * slow to pass, what the spells left make so, the inside of a wall to one that goes through it, and by the newer rules
 * a way narrower than it is; of all that, only what the spells left is to one with the stride of the land. By the older
 * rules each foot of such a way is one more besides, as each foot is by either to one that lies down and crawls, or
 * swims with no speed for it (see `swimsHard`). A step something keeps it from (see `heldOff`), or that brings it
 * nearer one it may not come nearer of its own will (see `bringsNear`), it does not take, and one it drags somebody
 * along with costs it the more (see `dragOf`). A step out of the pit it is down in costs it all of the climb besides
 * (see `climbTo`). On the ethereal plane nothing of the ground makes any harder going.
 *
 * All that goes by how high up it is, so that one that goes through the air has the `air` to go in as well, with what
 * going at each height takes, up and down and across (see `airOver`): no higher and no lower than `between` where that
 * is given.
 */
export function stepsOf(
  battle: Battle,
  fighter: Fighter,
  { slow, holes, bodies }: Pick<OthersInTheWay, 'slow' | 'holes' | 'bodies'>,
  between?: Stretch
): Steps {
  const { ground } = battle;
  const { grid } = ground;
  const mover = moverOf(fighter);
  const { span } = mover;
  const gait = gaitOn(ground, mover, { holes });
  const tolls = tollsOf(battle, fighter);
  const own = tolls(fighter.up, gait);
  const isNearing = bringsNear(battle, fighter);
  const pit = pitOf(ground, fighter);
  const onGround = pit ? tolls(undefined, gait) : own;
  const isPit = (at: number): boolean =>
    pit !== undefined && footprintOf(grid, { at, span }).some((cell) => pit.cells.includes(cell));
  const out = climbTo(battle, fighter);
  const leaves = (from: number, to: number): boolean => isPit(from) && !isPit(to);
  const cost = (from: number, to: number): number => {
    if (isNearing(from, to)) return Infinity;
    const isPast = footprintOf(grid, { at: to, span }).some((cell) => slow.has(cell));
    if (!leaves(from, to)) return own.across(from, to, isPast);
    return onGround.across(from, to, isPast) + out(to, from) * onGround.dragging(to).times;
  };
  const aloft = (from: number, to: number): number => {
    const { each, times } = own.slowing(from, to);
    const drag = own.dragging(to);
    return own.held(from, to) || isNearing(from, to) ? Infinity : (each + drag.more) * times * drag.times;
  };
  const air = goesByAir(fighter)
    ? airOver(battle, fighter, { bodies, tollAt: tolls, turns: turnsOf(battle, fighter), between })
    : undefined;
  return { cost, aloft, isHard: own.isHard, gait, isOut: (to) => pit !== undefined && !isPit(to), air };
}

/** What going about at some height takes a fighter, and what of that comes of what. */
interface OwnToll extends Toll {
  /** Whether something keeps it from taking a step there (see `heldOff`). */
  readonly held: (from: number, to: number) => boolean;
  /** How slow the spells left make a step there. */
  readonly slowing: (from: number, to: number) => Slowing;
  /** What those it drags along make a step cost it more. */
  readonly dragging: (to: number) => Drag;
  /** Whether a cell is hard going to one that comes down on it from another. */
  readonly isHard: (from: number, to: number) => boolean;
}

/** What going about so high up takes a fighter, but for the climb out of a pit, as it goes about there (see `stepsOf`). */
function tollsOf(battle: Battle, fighter: Fighter): (up: number | undefined, gait: Gait) => OwnToll {
  const { ground } = battle;
  const { grid } = ground;
  const { flies: isFlier, sureFooted, span, phases, flows } = moverOf(fighter);
  const strides = sureFooted || traitOf(fighter, 'landsStride') !== undefined;
  const isAway = isEthereal(fighter);
  const isOlder = battle.edition === '5.1';
  const crawls = hasCondition(fighter, 'prone') ? 1 : 0;
  const roughening = battle.fighters.flatMap((one) =>
    isUp(one) && !one.gone
      ? (one.creature.traits ?? []).flatMap(({ roughens }) => (roughens ? { one, roughens } : []))
      : []
  );
  const isRoughened = (space: Footing): boolean =>
    roughening.some(({ one, roughens }) => feetBetween(grid, one, space) <= roughens);
  const isAtHomeOnIce = goesOverIce(fighter);
  const isOverRubble = hasBoon(fighter, 'overRubble');
  const isRough = (cell: number): boolean =>
    groundIs(ground, cell, GROUND.rough) && !(ground.ices?.has(cell) ? isAtHomeOnIce : isOverRubble);
  return (up, gait) => {
    const held = heldOff(battle, fighter, up);
    const slowing = isAway ? unslowed : slowingFor(battle, fighter, up);
    const dragging = dragOf(battle, fighter, up);
    const isHard = (from: number, to: number): boolean => {
      if (sureFooted) return false;
      const space = { at: to, span };
      const rough = !isFlier && !strides && (footprintOf(grid, space).some(isRough) || isRoughened(space));
      return rough || slowing(from, to).difficult;
    };
    const eachFoot = (from: number, to: number, isPast: boolean): number => {
      const isTight = !flows && !isAway && gait.isTight(to);
      const isIn = phases === true && !isAway && isInWalls(battle, { at: to, span, up });
      const hard = isHard(from, to) || (!strides && (isPast || isIn || (isTight && !isOlder)));
      const { each, times } = slowing(from, to);
      const drag = dragging(to);
      const swims = !isAway && swimsHard(battle, fighter, to, up) ? 1 : 0;
      const more = (hard ? 1 : 0) + (isTight && isOlder ? 1 : 0) + swims + crawls + drag.more;
      return times * (each + more) * drag.times;
    };
    return {
      held,
      slowing,
      dragging,
      isHard,
      across: (from, to, isPast) => (held(from, to) ? Infinity : FEET_A_CELL * eachFoot(from, to, isPast)),
      straight: (cell, isPast) => eachFoot(cell, cell, isPast),
    };
  };
}

/**
 * The heights from which on up going about takes a fighter something else than it does lower down, for what there is
 * besides walls and those about: what the spells left and the hands of them come to, waves, and those it drags along.
 */
function turnsOf(battle: Battle, fighter: Fighter): number[] {
  const { span, up: now = 0 } = fighter;
  const lying = battle.standing.flatMap((standing) => {
    const { low, high } = heightsNow(battle, standing, span);
    return [low, high + FEET_A_CELL];
  });
  const hands = handsAloft(battle, fighter).flatMap(({ up = 0, span: across }) => {
    return [up - (span - 1) * FEET_A_CELL, up + across * FEET_A_CELL];
  });
  const waves = [...(battle.ground.waves?.values() ?? [])];
  const borne = broughtBy(battle, fighter).flatMap(({ up = 0 }) => [FEET_A_CELL, now - up + FEET_A_CELL]);
  return [...lying, ...hands, ...waves, ...borne];
}

/** How slow a step is that nothing left standing slows. */
const unslowed = (): Slowing => ({ each: 1, difficult: false, times: 1 });

/**
 * The shut doors a fighter goes through as it steps to a place, as high up as it sets out or as it comes there: none for
 * one that goes through them as they are, or straight up or down, nor for one drawn in between walls with room enough
 * beside them, as anybody is that opens none and could take the step at all.
 */
function doorsInWay({ ground }: Battle, fighter: Fighter, { at, up }: Place): number[] {
  const { phases, ...mover } = { ...moverOf(fighter), up };
  if (phases || at === fighter.at) return [];
  const cells = footprintOf(ground.grid, { at, span: fighter.span });
  const doors = new Set(
    [fighter.up, up].flatMap((high) => {
      const past = groundPast(ground, { at, span: fighter.span, up: high });
      return cells.filter((cell) => groundIs(past, cell, GROUND.door));
    })
  );
  if (doors.size < 1) return [];
  const isBeside =
    gaitOn(ground, mover).isTight(at) && gaitOn(ground, { ...mover, opens: false }).mayStep(fighter.at, at);
  return isBeside ? [] : [...doors];
}

/** Opens doors a fighter is about to step into; the board is made anew, as more is seen on it. */
function openDoors(battle: Battle, fighter: Fighter, opened: readonly number[]): Beat[] {
  const cells = battle.ground.cells.slice();
  for (const cell of opened) cells[cell] &= ~(GROUND.door | GROUND.opaque);
  battle.ground = { ...battle.ground, cells };
  return opened.map((cell) => ({ is: 'open', who: fighter.id, cell }));
}

/** Whether a fighter may stop where it is, nobody else being there, nor, up in the air, a wall it went over. */
function mayStop(battle: Battle, fighter: Fighter): boolean {
  const others = othersInTheWay(battle, fighter);
  const { air } = stepsOf(battle, fighter, others);
  if (air) return air.mayRest(fighter.at, fighter.up ?? 0);
  return !footprintFor(battle.ground.grid, fighter, fighter).some((cell) => others.taken.has(cell));
}

/** What a leap that comes down on hard going takes to be kept on one's feet after, and the skill it is of. */
const LANDING = { dc: 10, skill: 'acrobatics' } as const;

/** Whether one that leapt keeps its feet where it comes down on hard going; it falls prone where it does not. */
function landWell(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const { dc, skill } = LANDING;
  const name: HouseName = 'landing';
  const roll = rollCheck(battle, fighter, { ability: 'dex', skill, dc, name }, draw);
  const made = roll.total >= dc;
  const beat: Beat = { is: 'save', who: fighter.id, name, ability: 'dex', dc, roll, made, check: true };
  return made ? [beat] : [beat, ...bring(battle, fighter, { is: 'prone' }, { name, by: fighter.id })];
}

/**
 * The leap a fighter takes along a way from where it stands: over what it may not walk on, as far as it leaps with the
 * run it has had, to where it may stop or has the feet left to go on from; or nothing where it takes none.
 */
function leapAhead(
  battle: Battle,
  fighter: Fighter,
  way: readonly number[],
  { steps, taken, onFoot, left }: { steps: Steps; taken: ReadonlySet<number>; onFoot: number; left: number }
): Leap | undefined {
  const { grid } = battle.ground;
  const { flies: up, leaps } = moverOf(fighter);
  if (up || !leaps || way.length === 0) return undefined;
  const across = (way[0] % grid.cols) - (fighter.at % grid.cols);
  const down = Math.floor(way[0] / grid.cols) - Math.floor(fighter.at / grid.cols);
  const leap = steps.gait.leapFrom(fighter.at, across, down);
  if (!leap || leap.gap > (onFoot >= RUN_UP ? leaps.running : leaps.standing)) return undefined;
  if (leap.cells.some((cell, nth) => cell !== way[nth])) return undefined;
  const times = Math.max(...leap.cells.map((cell, nth) => steps.aloft(way[nth - 1] ?? fighter.at, cell)));
  const feet = leap.feet * times;
  const isTaken = (at: number): boolean =>
    footprintOf(grid, { at, span: fighter.span }).some((cell) => taken.has(cell));
  let more = 0;
  for (let nth = leap.cells.length - 1; isTaken(way[nth]); nth++) {
    if (nth + 1 >= way.length) return undefined;
    more += steps.cost(way[nth], way[nth + 1]);
  }
  return feet + more > left ? undefined : { ...leap, feet };
}

/** What bears on a walk besides the way there and the feet for it. */
export interface WalkAsked {
  /** What it meets before a step it is about to take to a cell, which may stop it where it is. */
  readonly before?: (next: number) => { beats: Beat[]; ends: boolean } | undefined;
  /** What something lets it leap at one bound (see `boundsOf`), or down over the brink of a pit (see `stepsDown`). */
  readonly bound?: Leap;
  /** How high up it means to be at the end of the way, where it goes through the air; as high as it is, or so many feet. */
  readonly aim?: number;
}

/** One stride of a walk: to a cell beside the one it is at, at a leap over some, or straight up or down where it is. */
interface Stride {
  readonly cells: readonly number[];
  readonly feet: number;
  /** How high up it comes to be, where it goes through the air. */
  readonly up?: number;
  readonly leap?: Leap;
}

/**
 * The next stride of one that goes through the air along the cells ahead of it, to be so high up at the end of them (see
 * `flightAlong`); nothing where it is there, or gets no farther.
 */
function strideInAir(
  fighter: Fighter,
  air: Air,
  ahead: readonly number[],
  aim: number,
  left: number
): Stride | undefined {
  const { at, up = 0 } = fighter;
  const { next, ends } = flightAlong(air, [at, ...ahead], up, aim, left);
  const sets = next?.sets ?? ends;
  if (sets === undefined) return undefined;
  if (sets === up) return next && { cells: [ahead[0]], up: next.comes, feet: next.feet };
  const to = up + Math.sign(sets - up) * Math.min(FEET_A_CELL, Math.abs(sets - up));
  return { cells: [at], up: to, feet: feetStraight(air, at, up, to) };
}

/** How one goes over the ground as it is about to take a stride of a walk there. */
interface OnFoot {
  readonly others: OthersInTheWay;
  readonly steps: Steps;
  /** What it leaps at one bound, where it does. */
  readonly bound?: Leap;
  /** Whether it leaps over nothing, for having noticed a trap on its way. */
  readonly isWary: boolean;
  readonly onFoot: number;
  readonly left: number;
}

/** The next stride of one that goes over the ground along the cells ahead of it; nothing where it gets no farther. */
function strideOver(battle: Battle, fighter: Fighter, ahead: readonly number[], goes: OnFoot): Stride | undefined {
  const { others, steps, bound, isWary, onFoot, left } = goes;
  const [next] = ahead;
  if (next === undefined) return undefined;
  const isStep = steps.gait.mayStep(fighter.at, next);
  const mayWalk = isWary || (isStep && !steps.gait.isTight(next));
  const leap =
    bound ?? (mayWalk ? undefined : leapAhead(battle, fighter, ahead, { steps, taken: others.taken, onFoot, left }));
  if (leap) return { cells: leap.cells, feet: leap.feet, leap };
  const cells = footprintOf(battle.ground.grid, { at: next, span: fighter.span });
  if (!isStep || cells.some((cell) => others.shut.has(cell))) return undefined;
  return { cells: [next], feet: steps.cost(fighter.at, next) };
}

/** What tells the headings of strides that rise or sink from those of others that go to the same cell. */
const SLANTS = 100;

/**
 * Walks a fighter along a way, a step at a time, or a leap at a time over what it may not walk on; or flies it along
 * that, up and down as well, to be as high up at the end of it as it means to be (`aim`) or as high as it is now.
 *
 * Each step out of an enemy's reach draws a blow from it, once, and each into it sets off whoever was ready for that
 * (see `answered`). The walk stops where the fighter is felled, held or put somewhere else, or has no feet left, or
 * where somebody has come to be in the way since it was planned, and tells of itself in pieces around the blows. What
 * it meets before a step it is about to take may stop it there (`before`). Whoever it holds comes along with it (see
 * `dragAlong`), meeting what lies where it is dragged as one who walks does. One that leaps sets off nothing it goes
 * over, and may fall where it comes down on hard going; one that notices a trap on its way leaps over nothing after,
 * for it to be thought over; and one that finds out, by looking or by being harmed, what the ground is that did not
 * show it goes no further (see `lookBefore`). One that something lets leap at one `bound`, or that goes over the brink
 * of a pit, takes that first: down the wall of the pit it falls nowhere, and jumping in it falls as whatever nothing
 * holds up does.
 *
 * Whoever is on the back of the fighter comes along step by step, meeting what lies there too; and one that leads its
 * mount has that walk, which goes no further than its rider keeps its seat.
 */
export function walk(
  battle: Battle,
  fighter: Fighter,
  way: readonly number[],
  feetAllowed: number,
  draw: Draw,
  asked: WalkAsked = {}
): Beat[] {
  if (fighter.riding) {
    const led = mountLedBy(battle, fighter);
    return led ? asTurnOf(battle, led, () => walk(battle, led, way, feetAllowed, draw, asked)) : [];
  }
  const { grid } = battle.ground;
  const { before, bound } = asked;
  const { at: from, up: high = 0 } = fighter;
  const { aim = high } = asked;
  const beats: Beat[] = [];
  const leader = leaderOf(battle, fighter);
  const isLost = (): boolean => leader !== undefined && !leader.riding;
  const isToRise = (): boolean => !bound && goesByAir(fighter) && (fighter.up ?? 0) !== aim;
  fighter.spent.opened = undefined;
  if (way.length > 1 || isToRise()) {
    stir(battle, fighter);
    beats.push(...unmaskByMoving(fighter));
  }
  fighter.spent.skims = skimsWater(battle, fighter) || undefined;
  const how = flies(fighter) ? 'fly' : 'walk';
  const trail = new Trail(fighter, how);
  const tell = (as?: MoveHow): void => {
    beats.push(...trail.tell(as));
  };
  let left = feetAllowed;
  let straight = 0;
  let heading = 0;
  let onFoot = fighter.spent.onFoot ?? 0;
  let isWary = false;
  let hasFlown = false;
  for (let at = 1; at < way.length || isToRise();) {
    const spotted = spotSnares(battle, [fighter]);
    if (spotted.length > 0) {
      tell();
      beats.push(...spotted);
      isWary = true;
    }
    const others = othersInTheWay(battle, fighter);
    const steps = stepsOf(battle, fighter, others);
    const air = bound ? undefined : steps.air;
    const ahead = way.slice(at);
    const stride = air
      ? strideInAir(fighter, air, ahead, aim, left)
      : strideOver(battle, fighter, ahead, { others, steps, bound, isWary, onFoot, left });
    if (!stride) break;
    const { cells, feet, leap } = stride;
    const next = cells[cells.length - 1];
    const isClimb = !air && steps.isOut(next);
    if (feet > left && isClimb) {
      tell();
      beats.push(...climbUp(battle, fighter, left));
    }
    if (feet > left || speedOf(battle, fighter) === 0) break;
    const unknown = unknownTo(battle, fighter);
    const learns = (): boolean => unknown.some((one) => knowsOf(battle, one, fighter));
    const looked = lookBefore(battle, fighter, next, draw);
    if (looked.length > 0) {
      tell();
      beats.push(...looked);
      if (learns()) break;
    }
    const met = before?.(next);
    if (met) {
      tell();
      beats.push(...met.beats);
      if (met.ends) break;
    }
    const spotOver = (cell: number): Footing => {
      const { up: down } = spaceAt(battle.ground, fighter, cell);
      const up = air ? stride.up || undefined : leap?.down ? -leap.down : down;
      return { at: cell, span: fighter.span, up };
    };
    const drawn = watchersOf(battle, fighter).filter(
      ({ foe, reach }) =>
        feetBetween(grid, foe, fighter) <= reach &&
        cells.some((cell) => feetBetween(grid, foe, spotOver(cell)) > reach) &&
        canSee(battle, foe, fighter)
    );
    if (drawn.length > 0) {
      tell();
      const here = placeOf(fighter);
      beats.push(...strikeInPassing(battle, fighter, drawn, draw));
      tell();
      if (!isUp(fighter) || speedOf(battle, fighter) === 0 || !isAt(fighter, here) || isLost()) break;
    }
    const doors = doorsInWay(battle, fighter, spotOver(next));
    if (doors.length > 0) {
      tell();
      beats.push(
        ...unjam(battle, doors),
        ...openDoors(battle, fighter, doors),
        ...touchDoors(battle, fighter, doors, draw)
      );
      if (!canAct(fighter) || !isUp(fighter)) break;
    }
    const host = hostOf(battle, fighter);
    if (host) {
      tell();
      beats.push(...dropEffects(host, (one) => isClungBy(one, fighter)));
      fighter.spent.feet += FEET_A_CELL;
    }
    const slips = slipsOutOf(battle, fighter);
    if (slips.length > 0) {
      tell();
      beats.push(...dropEffects(fighter, (one) => slips.includes(one)));
      fighter.spent.feet += FEET_A_CELL;
    }
    if (leap) tell();
    if (isClimb) {
      tell();
      const deep = -(fighter.up ?? 0);
      const leaps = leapsOutOf(battle, fighter) ? { leaps: true as const } : {};
      beats.push({ is: 'climb', who: fighter.id, feet: deep, left: 0, ...leaps });
    }
    if (air) {
      hasFlown = true;
      fighter.overhead = undefined;
    }
    const start = placeOf(fighter);
    const caught: Beat[] = [];
    let last = start;
    let goal = start;
    for (const cell of cells) {
      last = placeOf(fighter);
      const { up } = spotOver(cell);
      const turn = (cell - last.at) * SLANTS + (up ?? 0) - (last.up ?? 0);
      straight = turn === heading ? straight + FEET_A_CELL : FEET_A_CELL;
      heading = turn;
      goal = { at: cell, up };
      Object.assign(fighter, goal);
      if (leap?.down) holdOnTo(battle, fighter, leap.down);
      trail.come();
      stir(battle, fighter);
      const over = leap !== undefined && cell !== next;
      caught.push(...goThroughGate(battle, fighter, last.at));
      if (fighter.gone) break;
      caught.push(...enterStanding(battle, fighter, last, draw, over), ...comeInto(battle, fighter, last, draw));
      caught.push(...struggle(battle, fighter, draw, last));
      if (!isAt(fighter, goal)) break;
    }
    for (const { one, from: was } of dragAlong(battle, fighter, (fighter.up ?? 0) - (start.up ?? 0))) {
      trail.bring(one, was);
      caught.push(...goThroughGate(battle, one, was.at));
      if (one.gone) continue;
      caught.push(
        ...enterStanding(battle, one, was, draw, false, true),
        ...stepOnSnares(battle, one, was.at, draw).beats
      );
      caught.push(...bringAlong(battle, one));
    }
    for (const one of thoseOn(battle, fighter)) {
      const was = placeOf(one);
      sitOn(one, fighter);
      trail.bring(one, was);
      caught.push(...goThroughGate(battle, one, was.at));
      if (!one.gone) caught.push(...enterStanding(battle, one, was, draw, false, true));
    }
    onFoot = leap || air || how === 'fly' ? 0 : onFoot + FEET_A_CELL;
    fighter.spent.feet += feet;
    fighter.spent.went = true;
    left -= feet;
    trail.took(feet);
    if (leap) tell(leap.down ? how : 'leap');
    if (leap?.down) beats.push(toldDown(battle, fighter, leap.down));
    caught.push(...settleStanding(battle, draw));
    if (leap && leap.down === undefined && isUp(fighter) && steps.isHard(last.at, next))
      caught.push(...landWell(battle, fighter, draw));
    const isThere = (): boolean => fighter.at === next && (!air || isAt(fighter, goal));
    if (caught.length > 0) {
      tell();
      beats.push(...caught);
      if (!isUp(fighter) || !isThere() || (leap && hasCondition(fighter, 'prone')) || learns()) break;
      if (isStopped(battle, fighter) || isLost()) break;
    }
    const answers = answered(battle, caught, draw);
    if (answers.length > 0) {
      tell();
      beats.push(...answers);
      tell();
      if (!isUp(fighter) || !isThere()) break;
    }
    const sprung = stepOnSnares(battle, fighter, start.at, draw);
    if (sprung.beats.length > 0) {
      tell();
      beats.push(...sprung.beats, ...settleRiding(battle, draw));
      if (sprung.ends || isLost()) break;
    }
    if (next !== start.at) at += cells.length;
  }
  while (trail.hasGone && isUp(fighter) && !mayStop(battle, fighter)) {
    const back = trail.back();
    fighter.at = back.at;
    if (goesByAir(fighter)) fighter.up = back.up;
    else if (pitUnder(battle, fighter)) fighter.climbing = true;
  }
  tell();
  const fell = beats.some((beat) => beat.is === 'fall' && beat.who === fighter.id);
  if (!fell) beats.push(...toldHeight(battle, fighter, high, hasFlown));
  fighter.spent.run = straight;
  fighter.spent.onFoot = onFoot;
  beats.push(...bringRiders(battle, fighter), ...bringAlong(battle, fighter));
  for (const one of battle.fighters) if (isUp(one)) beats.push(...letGo(battle, one));
  beats.push(...dropEffects(fighter, (one) => isLeftBehind(battle, fighter, one)));
  fighter.spent.skims = undefined;
  if (!isAt(fighter, { at: from, up: high })) beats.push(...endedMove(battle, fighter, draw));
  return [...beats, ...fadeInLight(battle), ...takeSides(battle)];
}

/** Whether somebody is at a place, over the cell of it and as high up. */
function isAt(fighter: Fighter, { at, up = 0 }: Place): boolean {
  return fighter.at === at && (fighter.up ?? 0) === up;
}

/**
 * What is told of how high up a fighter has come to be on its way, from as high as it was: up in the air, or down on the
 * ground again; and, of one that flew, as far up the pit it was down in as it has come, or down that.
 */
function toldHeight(battle: Battle, fighter: Fighter, was: number, hasFlown: boolean): Beat[] {
  const { id: who, up: now = 0 } = fighter;
  if (now === was) return [];
  const rises: Beat[] = now >= 0 && Math.max(was, now) > 0 ? [{ is: 'rise', who, up: now }] : [];
  if (was >= 0 || !hasFlown) return rises;
  if (now < was) return [toldDown(battle, fighter, was - now)];
  return [{ is: 'climb', who, feet: Math.min(now, 0) - was, left: Math.max(0, -now) }, ...rises];
}

/**
 * Whether what is on a fighter ends as it has come far enough from the one who brought it, where it does not see that
 * one (see `EffectOn.endsOff`).
 */
function isLeftBehind(battle: Battle, fighter: Fighter, { endsOff, from }: EffectOn): boolean {
  const source = endsOff === undefined ? undefined : fighterOf(battle, from);
  if (endsOff === undefined || !source) return false;
  return feetBetween(battle.ground.grid, fighter, source) >= endsOff && !canSee(battle, fighter, source);
}

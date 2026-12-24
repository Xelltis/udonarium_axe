import { chanceOfCheck, checkOddsOf, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { answered } from '@axe/domain/rules5e/answering';
import { barsOn, takesWords } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, EffectOn, Fighter, SpellBegun, StandingSpell } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf, headsLeft, homeOf, isUp, settleBack, spellLeft } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, isOnStone } from '@axe/domain/rules5e/battle-ground';
import { againstWhatLies, rangeOfBlow, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { berryDeeds, berryHandings, eatBerry, handleBerries } from '@axe/domain/rules5e/berries';
import { isBesideTheFrenzy } from '@axe/domain/rules5e/berserk';
import {
  Aim,
  areaOfSpell,
  attackOfSpell,
  blowRangeTo,
  blowsOfDeed,
  castsOf,
  castSpell,
  doSave,
  isReady,
  onward,
  readingsOf,
  scaled,
  strike,
  strikeThing,
  Use,
  waysOf,
} from '@axe/domain/rules5e/blows';
import { boundsOf } from '@axe/domain/rules5e/bounding';
import { burrow, burrowsOf } from '@axe/domain/rules5e/burrowing';
import { maySendAway, sendAway, sendingsOf } from '@axe/domain/rules5e/called-out-of';
import { castingOf } from '@axe/domain/rules5e/casting-numbers';
import { change, changesOf } from '@axe/domain/rules5e/changing';
import { chargeDeeds, handleCharge } from '@axe/domain/rules5e/charges';
import { ropeFor } from '@axe/domain/rules5e/climbing';
import { beginTurning, isCloud } from '@axe/domain/rules5e/cloud-forms';
import { commandBy, commandsOf } from '@axe/domain/rules5e/commanding';
import { steer } from '@axe/domain/rules5e/compelled';
import {
  bringBack,
  canAct,
  dropEffects,
  feetLeft,
  halfSpeedOf,
  hasCondition,
  inure,
  isHeldBack,
  isKeptDown,
  isSurprised,
  speedOf,
  stopHolding,
  stopMoving,
  takesAttack,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { servantDeeds } from '@axe/domain/rules5e/conjured-helpers';
import { ruin } from '@axe/domain/rules5e/corroding';
import { handleLitThing, litThingDeeds } from '@axe/domain/rules5e/covering-lights';
import { cryOut } from '@axe/domain/rules5e/cries';
import { cure, type CuredFromStore, curedFromStore, curingBy, endCured } from '@axe/domain/rules5e/curing';
import { FIRST_AID, HELP, INFLUENCE } from '@axe/domain/rules5e/deed-names';
import { isGoingOn } from '@axe/domain/rules5e/dismissing';
import { healingShared, missingOf, sharesNamed } from '@axe/domain/rules5e/divided-healing';
import { orderBy, ordersOf } from '@axe/domain/rules5e/dominating';
import { doubleDeeds, feetMoved } from '@axe/domain/rules5e/doubles';
import { carryStuck, isLostWith } from '@axe/domain/rules5e/dropped-weapons';
import { eatThrough } from '@axe/domain/rules5e/dug-ways';
import { tire } from '@axe/domain/rules5e/exposure';
import { deliver, mayByItself } from '@axe/domain/rules5e/familiars';
import { tend } from '@axe/domain/rules5e/festering';
import { giveAid } from '@axe/domain/rules5e/first-aid';
import { burstBest } from '@axe/domain/rules5e/fixtures';
import { doWithGear, freeGearDeeds, gearDeeds, gearForAttack } from '@axe/domain/rules5e/gear-deeds';
import { breakTie, takeGoods } from '@axe/domain/rules5e/gear-held';
import { goOff, sendOff, stepOff } from '@axe/domain/rules5e/going';
import {
  bareHanded,
  drawAgain,
  freeAHand,
  GRAPPLE,
  hasHands,
  hasNoHandsFor,
  pinsOf,
} from '@axe/domain/rules5e/grappling';
import { hasSpaceToGrow } from '@axe/domain/rules5e/growing';
import { hasLaid, letGoOf, thingTaken, wearThing } from '@axe/domain/rules5e/had-things';
import { feelHallowed } from '@axe/domain/rules5e/hallowed-near';
import { BURST, HANDLING } from '@axe/domain/rules5e/handling';
import { readyHands } from '@axe/domain/rules5e/hands-to-cast';
import { grant, heal, inflict, tellOf } from '@axe/domain/rules5e/harm';
import { isHastened, isHurriedTo, isHurriedUse, spendsHaste } from '@axe/domain/rules5e/hastened';
import { mayHeatOn } from '@axe/domain/rules5e/heated';
import { assist, DISTRACTED } from '@axe/domain/rules5e/helping';
import { hide, isBesideWall, isOutOfSight, lieInWait, quicklyDone } from '@axe/domain/rules5e/hiding';
import { giftOf, imbuable, isAttacking } from '@axe/domain/rules5e/imbued';
import { improvisedOf } from '@axe/domain/rules5e/improvised';
import { influence } from '@axe/domain/rules5e/influencing';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { callOn, settleAsking } from '@axe/domain/rules5e/interventions';
import { breakItem, gearOn, turnsLeftIn } from '@axe/domain/rules5e/item-charges';
import { pouchNameOf, trueName } from '@axe/domain/rules5e/item-names';
import { isInWildShape } from '@axe/domain/rules5e/kept-in-change';
import { NET_LYING } from '@axe/domain/rules5e/laid-gear';
import { layDown, leaveLying } from '@axe/domain/rules5e/laid-things';
import { legendaryUsesOf } from '@axe/domain/rules5e/lairs';
import { lampDeeds, torchBlowsOf } from '@axe/domain/rules5e/lamp-deeds';
import { readyLashes } from '@axe/domain/rules5e/lashing';
import { isCastNow, payFor } from '@axe/domain/rules5e/leisurely';
import { lentDeeds, lentFreely, sheddings } from '@axe/domain/rules5e/lent-deeds';
import { heldAloft } from '@axe/domain/rules5e/levitating';
import { isInBrightLight } from '@axe/domain/rules5e/light-sources';
import { endCasting, goOnCasting } from '@axe/domain/rules5e/long-casting';
import { fetchThing } from '@axe/domain/rules5e/loose-things';
import { callThing } from '@axe/domain/rules5e/made-by-magic';
import { handRollOf, heldByHandOf } from '@axe/domain/rules5e/made-hands';
import { spendOn } from '@axe/domain/rules5e/magic-devices';
import { knowFromUse, pouchUsesOf, takeOutOfPouch } from '@axe/domain/rules5e/magic-items';
import { flit, isInJar, mayFlit } from '@axe/domain/rules5e/magic-jar';
import { asStep, begin, mayBeginBy, openSteps, takeOff, waysNow } from '@axe/domain/rules5e/many-blows';
import { inEachMastery } from '@axe/domain/rules5e/masteries';
import { study } from '@axe/domain/rules5e/mere-images';
import { insteadOf, misfire } from '@axe/domain/rules5e/misfiring';
import { beginAnew, isStillLoading, mayUseOther, noteAttack } from '@axe/domain/rules5e/noting-blows';
import { bond, mayBond } from '@axe/domain/rules5e/pact-bond';
import { fadeInLight } from '@axe/domain/rules5e/phantasms';
import { pickPocket, pocketDeeds } from '@axe/domain/rules5e/picking-pockets';
import { broughtAlong, cross, wayBack } from '@axe/domain/rules5e/planes';
import { uproot, uprootings } from '@axe/domain/rules5e/planted-things';
import { bidFamiliar, familiarDeeds } from '@axe/domain/rules5e/pocketing';
import { pounce } from '@axe/domain/rules5e/pouncing';
import { isCooling, rageOn } from '@axe/domain/rules5e/raging';
import { mayProbe, shutOut, unreadsOf } from '@axe/domain/rules5e/reading-minds';
import { mirrorDeeds } from '@axe/domain/rules5e/reflections';
import { LIGHTS_EACH, lightWaysOf, relight } from '@axe/domain/rules5e/relighting';
import { giveSlotsBack, hasSpentSlots } from '@axe/domain/rules5e/resting';
import { isOpen, openByAction, openedByBonus, turnTo } from '@axe/domain/rules5e/right-after';
import { risk } from '@axe/domain/rules5e/risking';
import type {
  Ability,
  ActionStep,
  AttackAction,
  CreatureAction,
  EscapeWay,
  MultiAction,
  PlainAction,
  SaveAction,
  SmallAction,
  StaysMoved,
} from '@axe/domain/rules5e/rules-data';
import { CREATURE_SIZES, type Spell, TRUE_SHAPE, WHOEVER } from '@axe/domain/rules5e/rules-data';
import { Draw, highestOf } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { readsScroll } from '@axe/domain/rules5e/scroll-reading';
import { search } from '@axe/domain/rules5e/searching';
import { isSent, pickedToStrike, sendOn, sentSpace, sentTo } from '@axe/domain/rules5e/sent-weapons';
import { quittingsOf, reshapingsOf } from '@axe/domain/rules5e/shape-casting';
import { mayKeepUp, sharedWith } from '@axe/domain/rules5e/shared-senses';
import { doffShield, donShield } from '@axe/domain/rules5e/shields';
import { liftSphere, rollSphere, sphereDeeds } from '@axe/domain/rules5e/shutting';
import { repairDeeds } from '@axe/domain/rules5e/simulacra';
import { SNARE_STOPS } from '@axe/domain/rules5e/snare-rules';
import { kegsInReach, lightingOf, lightKeg } from '@axe/domain/rules5e/snares';
import { sayItCame } from '@axe/domain/rules5e/spells-kept';
import { breakStaff } from '@axe/domain/rules5e/staff-breaking';
import { stakesOf } from '@axe/domain/rules5e/staking';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { cellsOfStanding, enterWhereMoved, shiftStanding } from '@axe/domain/rules5e/standing-spells';
import { stir } from '@axe/domain/rules5e/stillness';
import { mayStride } from '@axe/domain/rules5e/striding';
import { isStruckThing, spotOf, type StruckThing, thingHolding, thingIn } from '@axe/domain/rules5e/struck-things';
import { carryInside } from '@axe/domain/rules5e/swallowing';
import { takeAlong } from '@axe/domain/rules5e/taking-along';
import { goAgainst } from '@axe/domain/rules5e/talked-into';
import { handle, isFastOfHand, isQuickly, toHand } from '@axe/domain/rules5e/thieving';
import { mayRuleOn } from '@axe/domain/rules5e/tides';
import { feelTouched } from '@axe/domain/rules5e/touching';
import { makeTrade, tradesOf } from '@axe/domain/rules5e/trades';
import { hasOneToEnd } from '@axe/domain/rules5e/trembling';
import { endByDoing, unmasked } from '@axe/domain/rules5e/unmasking';
import { walk } from '@axe/domain/rules5e/walking';
import { letOutOfWalls } from '@axe/domain/rules5e/wall-escape';
import { UNARMED } from '@axe/domain/rules5e/weapons';
import { settleWellCast } from '@axe/domain/rules5e/well-cast';
import { grabToo, wrestledAt } from '@axe/domain/rules5e/wrestling';

/** An action by the name it goes by, out of everything a creature can do. */
export function actionNamed(fighter: Fighter, name: string): CreatureAction | undefined {
  const { actions, bonus } = fighter.creature;
  return (actions ?? []).find((one) => one.name === name) ?? (bonus ?? []).find((one) => one.name === name);
}

/**
 * An action by its name out of what a creature can do, and what anybody may with no weapon or with what is none (see
 * `bareHanded`, `improvisedOf`), or by throwing something its party has in place of a blow (see `gearForAttack`).
 */
export function deedNamed(battle: Battle, fighter: Fighter, name: string): CreatureAction | undefined {
  const anybodys = (): CreatureAction[] => [
    ...bareHanded(battle, fighter),
    ...improvisedOf(fighter),
    ...gearForAttack(battle, fighter),
  ];
  return actionNamed(fighter, name) ?? anybodys().find((one) => one.name === name);
}

/** The blows of an attack of several that can be struck at all, as many of each as it comes to now. */
function stepsThatWork(
  battle: Battle,
  fighter: Fighter,
  action: MultiAction,
  steps: readonly ActionStep[]
): ActionStep[] {
  return steps
    .map((step) => {
      const { times, of, perHead } = step;
      const own = of.filter((name) => {
        const one = deedNamed(battle, fighter, name);
        if (!one) return castsNamed(battle, fighter, name, step.spells).length > 0;
        if (one.kind === 'text' || !isReady(fighter, one)) return false;
        return !isLostWith(battle, fighter, one) && !hasNoHandsFor(battle, fighter, one);
      });
      const all = [...own, ...barelyFor(battle, fighter, action, of)].filter((name) => {
        const one = deedNamed(battle, fighter, name);
        return !one || !isBesideTheFrenzy(battle, fighter, one);
      });
      return { ...step, times: perHead ? headsLeft(fighter) : times, of: all };
    })
    .filter(({ of }) => of.length > 0);
}

/**
 * What anybody may do with no weapon, or with what is none, that takes the place of one of several blows: any of those
 * the Attack action comes to, but for the one more with a second light weapon, and by the newer rules any that is an
 * unarmed strike. The newer rules have it be something thrown as well (see `gearForAttack`).
 */
function barelyFor(battle: Battle, fighter: Fighter, { attackAction }: MultiAction, of: readonly string[]): string[] {
  const isFist = battle.edition !== '5.1' && of.some((name) => name.endsWith(UNARMED));
  const isOther = of.length > 0 && of.every((name) => isOffHandOf(fighter, name));
  if (!isFist && (!attackAction || isOther)) return [];
  const others = [
    ...bareHanded(battle, fighter),
    ...(attackAction ? [...improvisedOf(fighter), ...gearForAttack(battle, fighter)] : []),
  ];
  return others.flatMap(({ name }) => (of.includes(name) ? [] : [name]));
}

function isOffHandOf({ creature: { actions = [], bonus = [] } }: Fighter, name: string): boolean {
  return [...actions, ...bonus].some((one) => one.name === name && isOffHand(one));
}

const WORKING: readonly CreatureAction['kind'][] = [
  'attack',
  'bonds',
  'recalls',
  'looses',
  'strays',
  'steals',
  'crosses',
  'burrows',
  'evokes',
  'flits',
  'save',
  'heal',
  'gives',
  'step',
  'leap',
  'move',
  'slip',
  'dodge',
  'surge',
  'hide',
  'keeps',
  'ends',
  'goes',
  'search',
  'ruins',
  'gnaws',
  'calls',
  'regains',
  'handles',
  'fetches',
  'gear',
];

/** Whether something is the blow of a second weapon, which is never struck on its own. */
export function isOffHand(action: CreatureAction): boolean {
  return action.kind === 'attack' && action.offHand === true;
}

/** Whether a fighter has done in its turn what something may be done after alone (see `ActionBase.after`). */
function hasDoneFor({ spent, creature }: Fighter, after: NonNullable<CreatureAction['after']>): boolean {
  const { did = [], pending = [] } = spent;
  const struck = (isIt: (one: AttackAction) => boolean): boolean =>
    (creature.actions ?? []).some((one) => one.kind === 'attack' && did.includes(one.name) && isIt(one));
  const isDone: Record<typeof after, () => boolean> = {
    bloodiedHit: () => spent.blooded === true,
    felled: () => spent.felled === true,
    attackAction: () => pending.length < 1 && struck(() => true),
    meleeAttack: () => struck(({ to }) => to !== 'ranged'),
  };
  return isDone[after]();
}

/** One use, or the several an attack may be struck by or a list of spells holds. */
function spreadOut(battle: Battle, fighter: Fighter, action: CreatureAction, as: Use['as']): Use[] {
  if (!isReady(fighter, action) || (isOffHand(action) && (as !== 'bonus' || !mayUseOther(fighter, action)))) return [];
  if (action.stepOnly || (action.after && !hasDoneFor(fighter, action.after)) || !isOpen(fighter, action)) return [];
  if (action.atStart && !isAtStart(fighter)) return [];
  if (action.seconds && !battle.leisure) return [];
  if (action.during && !isAttacking(fighter)) return [];
  if (!hasOneToEnd(battle, fighter, action)) return [];
  if (action.kind === 'save' && action.strikesWith && blowsOfDeed(battle, fighter, action).length < 1) return [];
  if (action.kind === 'flits' && !mayFlit(battle, fighter, action)) return [];
  if (action.kind === 'trade') return tradesOf(fighter, action, as);
  if (action.kind === 'changes') return changesOf(battle, fighter, action, as);
  if (action.kind === 'gives' && action.unlit && isInBrightLight(battle, fighter)) return [];
  if (action.kind === 'gives' && action.quits && isGoingOn(fighter, action)) return [];
  if (action.kind === 'gives' && action.onStone && !isOnStone(battle.ground)) return [];
  if (action.kind === 'gives' && action.besideWall && !isBesideWall(battle, fighter)) return [];
  if (action.kind === 'gives' && !hasSpaceToGrow(battle, fighter, action.gives?.grows)) return [];
  if (action.kind === 'regains' && !hasSpentSlots(fighter)) return [];
  if (action.kind === 'bonds' && !mayBond(battle, fighter, action)) return [];
  if (action.kind === 'gives' && action.imbues && imbuable(battle, fighter, action).length < 1) return [];
  if (action.kind === 'keeps' && action.of !== undefined && keptOnBy(battle, fighter, action.of).length < 1) return [];
  if (action.kind === 'multi') {
    return waysNow(fighter, action)
      .map((steps) => stepsThatWork(battle, fighter, action, steps))
      .filter((steps) => steps.length > 0)
      .map((steps) => ({ as, action, steps }));
  }
  return WORKING.includes(action.kind) ? inEachMastery({ as, action }) : [];
}

/**
 * Everything a fighter can do right now one way: its action, its bonus action, or a legendary one.
 *
 * While an attack of several blows is under way, its action is the blows left of it. What only the
 * words of the rules tell of is left out, there being nothing here that does it, and so is what something
 * on the fighter keeps it from (see `isBarred`), and an attack for a familiar.
 */
export function usesOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'legendary'): Use[] {
  const open = openTo(battle, fighter, as);
  if (open.length < 1) return open;
  const isKeptFrom = barsOn(battle, fighter);
  return open.filter((use) => mayByItself(fighter, use) && !isKeptFrom(use));
}

/** Everything a fighter could do right now one way, were nothing on it to keep it from any of it. */
function openTo(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'legendary'): Use[] {
  if (!canAct(fighter)) return [];
  const { spent, creature } = fighter;
  if (isInJar(fighter)) {
    return as === 'action' && !spent.action
      ? (creature.actions ?? []).flatMap((one) => spreadOut(battle, fighter, one, as))
      : [];
  }
  if (as === 'legendary') {
    if (isSurprised(fighter)) return [];
    const left = legendaryUsesOf(battle.ground.grid, fighter) - (fighter.legendaryUsed ?? 0);
    return (creature.legendary ?? [])
      .filter((one) => (one.cost ?? 1) <= left && !fighter.legendaryTaken?.includes(one.name))
      .flatMap((one) =>
        one.kind === 'spells'
          ? castsOf(battle, fighter, 'legendary').filter((use) => use.action === one)
          : spreadOut(battle, fighter, one, as)
      );
  }
  if (as === 'bonus') {
    const free = [...(creature.bonus ?? []), ...lentFreely(fighter)]
      .filter((one) => one.free && mayFreely(battle, fighter, one))
      .filter((one) => mayStride(battle, fighter, one));
    const back = wayBack(fighter);
    const freely = [
      ...[...free, ...leapsLeft(fighter), ...(back ? [back] : []), ...burrowsOf(battle, fighter)].flatMap((one) =>
        spreadOut(battle, fighter, one, as)
      ),
      ...shiftsOf(battle, fighter, 'start'),
      ...shiftsOf(battle, fighter, 'along'),
    ];
    freely.push(...sphereDeeds(battle, fighter, 'free').map((action): Use => ({ as, action })));
    freely.push(...chargeDeeds(battle, fighter, 'free').map((action): Use => ({ as, action })));
    freely.push(...litThingDeeds(battle, fighter, 'free').map((action): Use => ({ as, action })));
    freely.push(...berryHandings(battle, fighter, 'free').map((action): Use => ({ as, action })));
    freely.push(...ordersOf(battle, fighter, as).map((action): Use => ({ as, action })));
    freely.push(...freeGearDeeds(battle, fighter).map((action): Use => ({ as, action })));
    if (spent.bonus) return [...freely, ...castsOf(battle, fighter, as).filter(takesNothing)];
    const weapons = battle.standing
      .filter((one) => one.from === fighter.id && one.at !== undefined && !one.hand)
      .flatMap((standing) => weaponOf(battle, fighter, standing));
    return [
      ...freely,
      ...(creature.bonus ?? [])
        .filter((one) => one.kind !== 'spells' && !one.free && mayStride(battle, fighter, one))
        .filter((one) => one.kind !== 'gives' || !one.still || spent.feet === 0)
        .filter((one) => one.kind !== 'keeps' || one.of !== undefined || isCooling(fighter))
        .filter((one) => one.kind !== 'ends' || mayEnd(battle, fighter, one))
        .filter((one) => one.kind !== 'handles' || toHand(battle, fighter, one.handles ?? 'snare') !== undefined)
        .flatMap((one) => spreadOut(battle, fighter, one, as)),
      ...barelyAfter(battle, fighter),
      ...frenziedBlowsOf(fighter),
      ...quickBlowsOf(fighter),
      ...castsOf(battle, fighter, 'bonus'),
      ...quicklyWith(battle, fighter),
      ...shiftsOf(battle, fighter, 'bonus'),
      ...steersOf(battle, fighter),
      ...fromPouch(battle, fighter, 'bonus'),
      ...(isFastOfHand(fighter) ? kegsToLight(battle, fighter, 'bonus') : []),
      ...pocketDeeds(battle, fighter, 'bonus').map((action): Use => ({ as, action })),
      ...berryDeeds(battle, fighter, 'bonus').map((action): Use => ({ as, action })),
      ...weapons,
      ...callsOf(battle, fighter, 'bonus'),
      ...[
        ...quicklyDone(battle, fighter),
        ...evokedAgain(battle, fighter),
        ...familiarDeeds(battle, fighter, 'bonus'),
        ...servantDeeds(battle, fighter),
        ...doubleDeeds(battle, fighter),
        ...commandsOf(battle, fighter),
        ...quittingsOf(fighter),
        ...lampDeeds(battle, fighter, 'bonus'),
        ...sendingsOf(battle, fighter, 'bonus'),
        ...sheddings(fighter, 'bonus'),
      ].map((action): Use => ({ as, action })),
    ];
  }
  if (spent.pending?.length) return [...pendingOf(battle, fighter), ...loadedAgain(battle, fighter)];
  if (spent.action) return isHastened(fighter) ? hurriedUses(battle, fighter) : [];
  return [
    ...(creature.actions ?? [])
      .filter((one) => one.kind !== 'spells')
      .flatMap((one) => spreadOut(battle, fighter, one, as)),
    ...[
      ...bareHanded(battle, fighter),
      ...torchBlowsOf(battle, fighter),
      ...improvisedOf(fighter),
      ...pinsOf(battle, fighter),
      ...uprootings(battle, fighter),
      ...mirrorDeeds(battle, fighter),
      ...ordersOf(battle, fighter, 'action'),
      ...sendingsOf(battle, fighter),
    ].map((action): Use => ({ as, action })),
    ...stakesOf(battle, fighter).map((action): Use => ({ as, action })),
    ...castsOf(battle, fighter, 'action'),
    ...lentDeeds(fighter).map((action): Use => ({ as, action })),
    ...berryDeeds(battle, fighter, 'action').map((action): Use => ({ as, action })),
    ...callsOf(battle, fighter, 'action'),
    ...shiftsOf(battle, fighter, 'action'),
    ...reshapingsOf(battle, fighter),
    ...unreadsOf(battle, fighter).map((action): Use => ({ as, action })),
    ...fromPouch(battle, fighter, 'action'),
    ...kegsToLight(battle, fighter, 'action'),
    ...resizesOf(battle, fighter),
    ...sphereDeeds(battle, fighter, 'action').map((action): Use => ({ as, action })),
    ...pocketDeeds(battle, fighter, 'action').map((action): Use => ({ as, action })),
    ...chargeDeeds(battle, fighter, 'action').map((action): Use => ({ as, action })),
    ...litThingDeeds(battle, fighter, 'action').map((action): Use => ({ as, action })),
    ...berryHandings(battle, fighter, 'action').map((action): Use => ({ as, action })),
    ...[...familiarDeeds(battle, fighter, 'action'), ...repairDeeds(battle, fighter)].map((action): Use => ({
      as,
      action,
    })),
    ...hurriedFirst(battle, fighter),
  ];
}

/** What a fighter may do with the action more it has for being hastened, its own being spent. */
function hurriedUses(battle: Battle, fighter: Fighter): Use[] {
  const own = (fighter.creature.actions ?? []).filter((one) => one.kind === 'attack' && isReady(fighter, one));
  return [
    ...[...own, ...bareHanded(battle, fighter), ...torchBlowsOf(battle, fighter), ...improvisedOf(fighter)].flatMap(
      (action) => inEachMastery({ as: 'action', action })
    ),
    ...kegsToLight(battle, fighter, 'action'),
    ...gearDeeds(battle, fighter, 'action').map((action): Use => ({ as: 'action', action })),
  ].filter((use) => isHurriedUse(battle, use));
}

/**
 * What a hastened fighter may shoot with the action more it has while blows of its own are left to it, where that is with
 * a weapon that shoots but once for each action.
 */
function loadedAgain(battle: Battle, fighter: Fighter): Use[] {
  if (!isHastened(fighter)) return [];
  return hurriedUses(battle, fighter).filter(({ action }) => isStillLoading(fighter, action));
}

/**
 * The one attack a hastened fighter may make with the action more it has ahead of its own, where its own action would
 * begin several.
 */
function hurriedFirst(battle: Battle, fighter: Fighter): Use[] {
  const several = fighter.creature.actions?.some(({ kind }) => kind === 'multi');
  if (!several || !isHastened(fighter)) return [];
  return hurriedUses(battle, fighter)
    .filter(({ action }) => action.kind === 'attack' || action.anybodys || action.replacesAttack)
    .map((use): Use => ({ ...use, hurried: true }));
}

/**
 * What a fighter may do in place of the unarmed strike it may make as a bonus action, which by the newer rules is one.
 */
function barelyAfter(battle: Battle, fighter: Fighter): Use[] {
  const strikes = (fighter.creature.bonus ?? []).some(
    (one) => one.kind === 'attack' && !one.free && one.name.endsWith(UNARMED) && isReady(fighter, one)
  );
  if (!strikes || battle.edition === '5.1') return [];
  return bareHanded(battle, fighter).flatMap((action): Use[] =>
    action.kind === 'save' ? [{ as: 'bonus', action }] : []
  );
}

/** The leap something lets a fighter take once on each of its turns, at the cost of no action, where it has not yet. */
function leapsLeft(fighter: Fighter): SmallAction[] {
  const [most] = boonsOf(fighter)
    .flatMap(({ leap }) => leap ?? [])
    .sort((a, b) => b.feet - a.feet);
  return most && !fighter.spent.leapt ? [{ kind: 'leap', name: 'Jump', text: '', free: true, ...most }] : [];
}

/**
 * Whether there is anything for what takes nothing of a turn to do now: another action once the first is taken, and
 * that no more than once in a turn, or an end to put to what one gave itself or laid on others.
 */
function mayFreely(battle: Battle, fighter: Fighter, one: CreatureAction): boolean {
  if (one.kind === 'surge') return fighter.spent.action === true && fighter.spent.surged !== true;
  return one.kind !== 'ends' || mayEnd(battle, fighter, one);
}

/**
 * What a fighter laid by something of a name that lasts till the end of its turn and may be kept going now, and on whom.
 */
function keptOnBy(battle: Battle, fighter: Fighter, name: string): [Fighter, EffectOn][] {
  return battle.fighters.flatMap((on) =>
    on.effects
      .filter((one) => one.name === name && one.from === fighter.id && one.until === 'sourceEnd')
      .filter(({ boon }) => mayKeepUp(battle, fighter, boon))
      .map((one): [Fighter, EffectOn] => [on, one])
  );
}

/** The effect a fighter gave itself that an action of its puts an end to, where it is under one. */
function endedBy(fighter: Fighter, { ends = [], leavesShape }: SmallAction): EffectOn | undefined {
  const isShaped = leavesShape === true && isInWildShape(fighter);
  return fighter.effects.find(({ name, shapes }) => ends.includes(name) || (isShaped && shapes === true));
}

/**
 * Whether there is anything for an action to put an end to: something the fighter gave itself (see `endedBy`), what it
 * called up (see `SmallAction.sendsAway`), or what it laid on others (see `SmallAction.letsGo`).
 */
function mayEnd(battle: Battle, fighter: Fighter, action: SmallAction): boolean {
  const { sendsAway, letsGo } = action;
  if (letsGo !== undefined && hasLaid(battle, fighter, letsGo)) return true;
  if (sendsAway !== undefined && maySendAway(battle, fighter, sendsAway.call)) return true;
  return endedBy(fighter, action) !== undefined;
}

/**
 * The blows one in a frenzy may strike one of with a bonus action, from the turn after the one it went into it in: each
 * of those it strikes from near, which it does not throw then.
 */
function frenziedBlowsOf(fighter: Fighter): Use[] {
  const on = rageOn(fighter);
  if (!on?.boon.rage.frenzied || on.fresh) return [];
  return (fighter.creature.actions ?? []).flatMap((one): Use[] =>
    one.kind === 'attack' && one.to !== 'ranged' && !one.stepOnly && !isOffHand(one) && isReady(fighter, one)
      ? [{ as: 'bonus', action: { ...one, to: 'melee', range: undefined } }]
      : []
  );
}

/** The attacks of its own a fighter may make as a bonus action by something on it (see `BoonGiven.quickBlows`). */
function quickBlowsOf(fighter: Fighter): Use[] {
  const names = boonsOf(fighter).flatMap(({ quickBlows }) => quickBlows ?? []);
  return (fighter.creature.actions ?? []).flatMap((action): Use[] =>
    action.kind === 'attack' && names.includes(action.name) && isReady(fighter, action) ? [{ as: 'bonus', action }] : []
  );
}

/** Whether a use casts what takes nothing of the turn, though it is listed with what takes a bonus action. */
function takesNothing({ cast }: Use): boolean {
  return cast?.spell.cast === 'free';
}

/**
 * The ways of making the light the fighter gave itself wider or narrower, as what gave it lets it be (see
 * `Spell.resizes`).
 */
function resizesOf(battle: Battle, fighter: Fighter): Use[] {
  return fighter.effects.flatMap((effect) => {
    const spell = effect.from === fighter.id ? battle.spellOf(effect.name) : undefined;
    const shed = effect.boon?.sheds;
    if (!spell?.resizes || !shed || 'fills' in shed) return [];
    const { by, least, most } = spell.resizes;
    const fits = (feet: number): boolean =>
      [shed.bright + feet, shed.dim + feet].every((one) => one >= least && one <= most);
    return [
      { way: WIDER, feet: by },
      { way: NARROWER, feet: -by },
    ]
      .filter(({ feet }) => fits(feet))
      .map(({ way, feet }) => ({
        as: 'action' as const,
        action: { kind: 'resize' as const, name: spell.name, text: spell.text, distance: feet },
        cast: { spell, known: { spell: spell.id }, level: spell.level, dc: 0, bonus: 0, plus: 0, way },
      }));
  });
}

/**
 * Makes the light something a fighter gave itself sheds wider or narrower by so many feet, bright and dim light each.
 */
function resize(fighter: Fighter, spell: Spell, feet: number): Beat[] {
  const effect = fighter.effects.find((one) => one.name === spell.id && one.from === fighter.id);
  const shed = effect?.boon?.sheds;
  if (!effect || !shed || 'fills' in shed) return [];
  const sheds = { ...shed, bright: shed.bright + feet, dim: shed.dim + feet };
  effect.boon = { ...effect.boon, sheds };
  return [{ is: 'resize', who: fighter.id, spell: spell.id, feet: sheds.bright }];
}

/** The ways a light is made wider and narrower, as a hand tells of them. */
export const WIDER = 'wider';
export const NARROWER = 'narrower';

/** Whether a fighter has done nothing yet on its turn, so that it may still do what is done as the turn starts. */
function isAtStart({ spent }: Fighter): boolean {
  return !spent.action && !spent.bonus && !spent.pending?.length && spent.feet === 0 && !spent.shifted;
}

/** What a fighter may do as its turn starts, before anything else, at no cost: moving what its spells left. */
export function startUsesOf(battle: Battle, fighter: Fighter): Use[] {
  return canAct(fighter) ? shiftsOf(battle, fighter, 'start') : [];
}

/** What a fighter may move at no cost of what its spells left, having moved itself: each of them once a turn. */
export function alongUsesOf(battle: Battle, fighter: Fighter): Use[] {
  return canAct(fighter) ? shiftsOf(battle, fighter, 'along') : [];
}

/**
 * Moving what the fighter's spells left one way, each as its spell says, from its later turns where it waits for those:
 * what goes along with its caster's own moving once it has moved, and once a turn.
 */
function shiftsOf(battle: Battle, fighter: Fighter, as: StaysMoved['as']): Use[] {
  if (as === 'start' && !isAtStart(fighter)) return [];
  if (as === 'along' && !fighter.spent.went) return [];
  return battle.standing.flatMap((standing) => {
    const spell = standing.from === fighter.id ? battle.spellOf(standing.spell) : undefined;
    const moves = spell?.stays?.moves;
    if (!spell || moves?.as !== as || (moves.later && standing.round === battle.round)) return [];
    if (as === 'along' && fighter.spent.led?.includes(standing.spell)) return [];
    const { level, dc, bonus, plus } = standing;
    const isFree = as === 'start' || as === 'along';
    const free = isFree ? { free: true } : {};
    const distance = feetMoved(battle, fighter, moves);
    const action: CreatureAction = { kind: 'shift', name: spell.name, text: spell.text, distance, ...free };
    const cast = { spell, known: { spell: spell.id }, level, dc, bonus, plus };
    return lightWaysOf(standing).map((way): Use => {
      return { as: isFree ? 'bonus' : as, action, cast: way ? { ...cast, way } : cast, standing };
    });
  });
}

/**
 * Pointing those a spell of the fighter compels the way each is to move on its next turn, with a bonus action, one way
 * for each spell that compels somebody (see `BoonGiven.compelled`).
 */
function steersOf(battle: Battle, fighter: Fighter): Use[] {
  const names = new Set(
    battle.fighters.flatMap((one) =>
      one.effects.filter((effect) => effect.boon?.compelled && effect.from === fighter.id).map(({ name }) => name)
    )
  );
  return [...names].flatMap((name) => {
    const spell = battle.spellOf(name);
    if (!spell) return [];
    const action: CreatureAction = { kind: 'steer', name: spell.name, text: spell.text };
    return [
      {
        as: 'bonus',
        action,
        cast: { spell, known: { spell: spell.id }, level: spell.level, dc: 0, bonus: 0, plus: 0 },
      },
    ];
  });
}

/** Doing once more one way, with the action or the bonus action, what the spells the fighter left to come again do. */
function callsOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): Use[] {
  return battle.standing.filter((one) => one.from === fighter.id).flatMap((one) => callOf(battle, fighter, one, as));
}

/**
 * Doing once more with the action what a spell the fighter left to come again does, at no slot: calling it down
 * where it asks a save, and striking with it where it is of attack. A spell that comes again whichever way it was cast
 * comes again any of its ways; one that comes again only for a way it was cast comes again as it was left. One its
 * caster may do something else by later comes again as any of that (see `Spell.after`), and one that made a hand, as
 * that and any of its ways. A mark goes on to another once the one it is on has fallen, as it was cast. A spell may
 * take the bonus action to do again instead, and wait for a later turn for it (see `StaysAsked`).
 */
function callOf(battle: Battle, fighter: Fighter, standing: StandingSpell, as: 'action' | 'bonus'): Use[] {
  if (standing.letGo || standing.refill) return [];
  const found = battle.spellOf(standing.spell);
  const { after, ways: cast = [] } = found ?? {};
  const others = standing.hand ? [...cast, ...(after ?? [])] : (after ?? cast);
  const isMark = found?.stays?.fallen === true;
  if (isMark && !standing.fallen) return [];
  const mayTurn = !isMark && found?.stays?.as === 'again' && others.length > 0;
  const ways = isMark ? [standing.way] : mayTurn ? others.map(({ id }) => id) : [undefined];
  return ways.flatMap((way) => {
    const left = spellLeft(battle.spellOf, way ? { ...standing, way } : standing);
    const { stays } = left ?? {};
    if (!left || stays?.as !== 'again' || (stays.with ?? 'action') !== as) return [];
    if (stays.with && stays.later && standing.round === battle.round) return [];
    if (left.tide && !mayRuleOn(battle, fighter, left, standing)) return [];
    if (holdsFirst(left) && heldByHandOf(battle, fighter.id).length < 1) return [];
    if (left.fail?.lofts) return movesAloft(battle, fighter, standing, left);
    if (left.fail?.heats && !mayHeatOn(battle, fighter, left, standing)) return [];
    return callWayOf(battle, fighter, standing, left, way).map((use): Use => ({ ...use, as }));
  });
}

/**
 * Moving another a spell of a fighter's holds up in the air up or down there, which that one makes no save against, and
 * whoever cast it need not see.
 */
function movesAloft(battle: Battle, fighter: Fighter, standing: StandingSpell, spell: Spell): Use[] {
  const held = heldAloft(battle, fighter, spell.id);
  if (!held || held === fighter) return [];
  return callWayOf(battle, fighter, standing, onward({ ...spell, sure: true }), undefined).map((use): Use => ({
    ...use,
    action: { ...use.action, onlyAt: held.id } as CreatureAction,
  }));
}

/** Whether what a hand a spell made is had do is to whom it has hold of. */
function holdsFirst({ kind }: Spell): boolean {
  return kind === 'crush' || kind === 'haul';
}

/** Evoking again with the bonus action what a spell put in a fighter's hand and it let go of (see `Spell.inHand`). */
function evokedAgain(battle: Battle, { id }: Fighter): SmallAction[] {
  return battle.standing.flatMap(({ from, spell, letGo }): SmallAction[] => {
    const found = from === id && letGo ? battle.spellOf(spell) : undefined;
    return found ? [{ kind: 'evokes', name: found.id, text: found.text }] : [];
  });
}

/** Doing once more with the action one way of what a spell the fighter left to come again does (see `callOf`). */
function callWayOf(
  battle: Battle,
  fighter: Fighter,
  standing: StandingSpell,
  spell: Spell,
  way: string | undefined
): Use[] {
  const { level, dc, bonus, plus } = standing;
  const cast = { spell, known: { spell: spell.id }, level, dc, bonus, plus, ...(way ? { way } : {}) };
  if (spell.kind === 'attack') return [{ as: 'action', action: attackOfSpell(fighter, cast), cast, standing }];
  if (spell.kind === 'cure') {
    const { name, text, range, conditions } = spell;
    return [{ as: 'action', action: { kind: 'heal', name, text, range, conditions }, cast, standing }];
  }
  const isMoved = holdsFirst(spell) || spell.kind === 'guard' || spell.kind === 'mark';
  if (spell.tide || isMoved || (spell.kind === 'gives' && mayTurnTo(standing, spell, way)))
    return [{ as: 'action', action: { kind: 'gives', name: spell.name, text: spell.text }, cast, standing }];
  if (spell.kind === 'works') {
    if (spell.works?.does === 'probesMind' && !mayProbe(battle, fighter, standing)) return [];
    return [{ as: 'action', action: { kind: 'gives', name: spell.name, text: spell.text }, cast, standing }];
  }
  if (!spell.save) return [];
  const area = areaOfSpell(spell, level);
  const { fail } = scaled(fighter, cast);
  const action: CreatureAction = {
    kind: 'save',
    name: spell.name,
    text: spell.text,
    save: spell.save,
    dc,
    ...(area ? { area } : {}),
    ...(fail ? { fail } : {}),
    ...(spell.half ? { half: true } : {}),
  };
  return [{ as: 'action', action, cast, standing }];
}

/** Whether a spell going on that gives one of several things may give another way now: any but the one it does. */
function mayTurnTo({ way: now }: StandingSpell, { gives }: Spell, way: string | undefined): boolean {
  return way !== undefined && (way !== now || gives?.disguised !== undefined);
}

/** What one fast of hand does by magic with its bonus action that takes others an action (see `isQuickly`). */
function quicklyWith(battle: Battle, fighter: Fighter): Use[] {
  const quick = (fighter.creature.actions ?? []).filter((one) => isQuickly(battle, fighter, one));
  if (quick.length < 1) return [];
  return [
    ...quick.filter(({ kind }) => kind !== 'spells').flatMap((one) => spreadOut(battle, fighter, one, 'bonus')),
    ...castsOf(battle, fighter, 'action')
      .filter(({ action, chants }) => !chants && quick.includes(action))
      .map((use): Use => ({ ...use, as: 'bonus' })),
  ];
}

/** Putting a light to a keg of powder, for one of the party who has one in sight: no foe thinks of it. */
function kegsToLight(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): Use[] {
  const lights = homeOf(fighter) === 'party' && hasHands(battle, fighter);
  const [nearest] = lights ? kegsInReach(battle, fighter) : [];
  return nearest ? [{ as, action: lightingOf(nearest) }] : [];
}

/** Something done with gear, once for each thing it may make (see `SmallAction.makes`). */
function madeEachWay(as: Use['as'], action: CreatureAction): Use[] {
  const { makes } = action.kind === 'gear' ? action : {};
  return makes ? makes.map((one) => ({ as, action, makes: one })) : [{ as, action }];
}

/** What a fighter may do one way with what its side carries: what is in its pouch, and its gear (see `gearDeeds`). */
export function fromPouch(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): Use[] {
  const used = pouchUsesOf(battle, fighter, as).flatMap(({ action, cast, way: poured }): Use[] => {
    if (!cast || action.kind !== 'spells') return [{ as, action }];
    const { dc = 13, bonus = 5 } = action;
    const { spell, known } = cast;
    if (!isCastNow(battle, fighter, action, spell)) return [];
    const { plus } = castingOf(fighter, action);
    const charges = known.cost ? { charges: known.cost } : {};
    const level = known.level ?? spell.level;
    return waysOf(battle, fighter, spell, level).map((one): Use => {
      const way = poured ?? one.way;
      const own = { spell: one.spell, known, level, dc, bonus, plus, ...charges, ...(way ? { way } : {}) };
      return { as, action, cast: own };
    });
  });
  const gear = gearDeeds(battle, fighter, as).flatMap((action) => madeEachWay(as, action));
  return [...used, ...readingsOf(battle, fighter, as), ...gear];
}

/**
 * The bonus action that strikes again with a weapon of force a fighter left, on the turns it may (see `StaysAsked`).
 */
function weaponOf(battle: Battle, fighter: Fighter, standing: Battle['standing'][number]): Use[] {
  const spell = battle.spellOf(standing.spell);
  if (!spell || (spell.stays?.later && standing.round === battle.round)) return [];
  const { level, dc, bonus, plus } = standing;
  const cast = { spell, known: { spell: spell.id }, level, dc, bonus, plus };
  return [{ as: 'bonus', action: attackOfSpell(fighter, cast), cast, standing }];
}

/**
 * The attack of several a use is begun as rather than done by itself: one a step of which is given up for it (see
 * `StepSwap`), so that the rest of the steps are still there to be taken.
 */
export function wholeOf(
  fighter: Fighter,
  uses: readonly Use[],
  { action, cast, pending, hurried }: Use
): Use | undefined {
  if (pending || hurried) return undefined;
  return uses.find(
    ({ action: whole, steps }) => whole.kind === 'multi' && mayBeginBy(fighter, whole, steps, action, cast?.spell.id)
  );
}

/** The uses left of an attack of several under way, each as its step has it done (see `asStep`). */
function pendingOf(battle: Battle, fighter: Fighter): Use[] {
  return openSteps(fighter).flatMap(({ name, step, spells }): Use[] => {
    const action = deedNamed(battle, fighter, name);
    if (!action || action.kind === 'spells') {
      return castsNamed(battle, fighter, name, spells).map((use) => ({ ...use, pending: true }));
    }
    if (!isReady(fighter, action) || !WORKING.includes(action.kind)) return [];
    if (!hasOneToEnd(battle, fighter, action)) return [];
    const next: Use = { as: 'action', action: asStep(action, step), pending: true };
    return inEachMastery(step?.first ? { ...next, first: true } : next);
  });
}

/**
 * The casts one step of an attack of several may be, by the name of what casts them, of some spells alone where told.
 */
function castsNamed(battle: Battle, fighter: Fighter, name: string, spells?: readonly string[]): Use[] {
  const action = actionNamed(fighter, name);
  const paid = action?.kind === 'spells' && (action.casts ?? 1) > 1 ? action : undefined;
  if (action && !paid && !isReady(fighter, action)) return [];
  return castsOf(battle, fighter, 'action', paid).filter(
    (use) => use.action.name === name && (!spells || spells.includes(use.cast?.spell.id ?? ''))
  );
}

/**
 * Does what a fighter has chosen to do, and counts it off what the fighter has to spend.
 *
 * An attack of several blows only begins: its blows are then struck one at a time, so that whoever strikes them can
 * turn on somebody else or step between two of them. Whoever it moves otherwise than by walking then meets the spells
 * left lying where it comes (see `enterWhereMoved`), and whoever a wall it raises shuts in may get out (see
 * `letOutOfWalls`). One that went unnoticed till then is noticed for it (see `stir`).
 */
export function perform(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  return unmasked(battle, () =>
    settled(battle, draw, () => {
      const done = carryOut(battle, fighter, use, aim, draw);
      if (strikesBlows(use)) fighter.spent.onFoot = undefined;
      const beats = [...done, ...feelTouched(battle, fighter, use, aim, done, draw)];
      stir(battle, fighter);
      openByAction(fighter, use);
      return [...beats, ...endByDoing(fighter, `uses ${use.action.name}`)];
    })
  );
}

/**
 * Finishes a spell a slowed fighter began on its turn before (see `Fighter.begun`) as its turn begins: with its action,
 * at what it was aimed at then; or not at all, where it can take no action, the spell wasted.
 */
export function finishBegun(battle: Battle, fighter: Fighter, begun: SpellBegun | undefined, draw: Draw): Beat[] {
  if (!begun) return [];
  const spell = begun.use.cast.spell.id;
  if (!canAct(fighter) || fighter.spent.action || isHeldBack(fighter, 'action')) {
    return [{ is: 'finish', who: fighter.id, spell, wasted: true }];
  }
  fighter.spent.action = true;
  const done = (): Beat[] => castSpell(battle, fighter, begun.use, begun.aim, draw);
  return [{ is: 'finish', who: fighter.id, spell }, ...settled(battle, draw, done)];
}

/**
 * What a fighter does, and after it what comes of it: whoever it moves otherwise than by walking meeting the spells
 * left lying where it comes, whoever a wall it raised shuts in getting out, what was left lying settling, what bright
 * light puts an end to being gone, and what others do about it all with their reactions (see `answered`).
 */
function settled(battle: Battle, draw: Draw, done: () => Beat[]): Beat[] {
  const was = new Set(battle.standing);
  const beats = done();
  settleWellCast(battle);
  carryStuck(battle);
  const left = battle.standing.filter((one) => !was.has(one));
  const all = [
    ...beats,
    ...enterWhereMoved(battle, beats, draw),
    ...letOutOfWalls(battle, left, draw),
    ...settleStanding(battle, draw),
    ...carryInside(battle),
    ...fadeInLight(battle),
  ];
  return [...all, ...answered(battle, all, draw)];
}

/** Whether something is one blow or several, the first of which what one has just gone on foot may be a run up to. */
function strikesBlows({ action }: Use): boolean {
  return action.kind === 'attack' || action.kind === 'multi';
}

/** How many vials of an oil it takes to cover somebody with it: one, and one more for each size above medium. */
function vialsFor(battle: Battle, { action, cast }: Use, { targets }: Aim): number {
  const whom = action.minutes && !cast ? fighterOf(battle, targets?.[0] ?? '') : undefined;
  return whom ? 1 + Math.max(0, CREATURE_SIZES.indexOf(whom.creature.size) - CREATURE_SIZES.indexOf('medium')) : 1;
}

/** What {@link perform} does, before those it moved meet the spells left lying. */
function carryOut(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { action, as } = use;
  const { spent } = fighter;
  if (use.released) return castSpell(battle, fighter, use, aim, draw);
  if (
    action.pouch &&
    !use.chants &&
    !takeOutOfPouch(battle, pouchNameOf(action), use.cast?.charges ?? vialsFor(battle, use, aim))
  )
    return [];
  if (action.gear !== undefined && !action.keepsGear && !takeGoods(battle, action.gear)) return [];
  if (action.unknown) knowFromUse(battle, action);
  if (action.kind !== 'move' && !strikesBlows(use)) spent.onFoot = undefined;
  turnTo(fighter, action, as === 'bonus' && !action.free && !takesNothing(use));
  if (!use.pending) beginAnew(fighter);
  if (as === 'action') {
    if (use.pending) {
      takeOff(fighter, action);
      if (action.replacesAttack && action.gear !== undefined) (spent.tossed ??= []).push(action.gear);
    } else if (spendsHaste(battle, fighter, use)) spent.hasted = true;
    else spent.action = true;
  }
  if (as === 'bonus' && !action.free && !takesNothing(use)) spent.bonus = true;
  if (as === 'action' || as === 'bonus') (spent.did ??= []).push(action.name);
  if (as === 'legendary') {
    fighter.legendaryUsed = (fighter.legendaryUsed ?? 0) + (action.cost ?? 1);
    if (/can.t take this action again/i.test(action.text)) (fighter.legendaryTaken ??= []).push(action.name);
  }
  if (action.strains !== undefined)
    return [...strain(battle, fighter, action, draw), ...carriedOut(battle, fighter, use, aim, draw)];
  return carriedOut(battle, fighter, use, aim, draw);
}

/** Has somebody who does what strains them a second time between two long rests save not to be the more exhausted. */
function strain(battle: Battle, fighter: Fighter, { name, strains = 0 }: CreatureAction, draw: Draw): Beat[] {
  const again = `${name}/again`;
  const isAgain = (fighter.used[again] ?? 0) > 0;
  fighter.used[again] = 1;
  if (!isAgain) return [];
  return tire(battle, fighter, strains, { name, by: fighter.id, brings: ['exhaustion'] }, draw);
}

/** What {@link carryOut} does once what doing it takes is spent. */
function carriedOut(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { action, as } = use;
  const { spent } = fighter;
  if (action.kind === 'resize' && use.cast) return resize(fighter, use.cast.spell, action.distance ?? 0);
  if (action.kind === 'steer') return steer(battle, fighter, aim.at);
  if (action.kind === 'orders' && action.commands) return commandBy(battle, fighter, action, aim);
  if (action.kind === 'orders' && action.orders) return orderBy(battle, fighter, action.orders, aim);
  if (use.standing && action.kind === 'shift') {
    if (use.cast?.spell.stays?.moves?.as === 'along') (spent.led ??= []).push(use.standing.spell);
    else if (action.free) spent.shifted = true;
    if (use.cast?.way === LIGHTS_EACH) return relight(battle, fighter, use.standing, aim.points ?? []);
    if (aim.at === undefined) return [];
    const shifted = shiftStanding(battle, fighter, use.standing, aim.at, draw);
    return shifted.length < 1 ? shifted : [...shifted, ...cryOut(battle, { light: use.standing })];
  }
  if (use.standing && use.cast && isSent(use.cast.spell)) return strikeAsSent(battle, fighter, use, aim, draw);
  if (use.standing && use.cast?.spell.stays?.as !== 'again') {
    const [id = ''] = aim.targets ?? [];
    const target = fighterOf(battle, id) ?? (use.cast?.spell.objects === 'target' ? thingIn(battle, id) : undefined);
    if (!target || action.kind !== 'attack') return [];
    const spot = isStruckThing(target)
      ? spotOf(battle, { at: use.standing.at ?? fighter.at, span: 1 }, target).at
      : target;
    use.standing.at = spot.at;
    return strikeFrom(battle, fighter, use, target, draw);
  }
  if (use.cast && use.chants) {
    if (takesWords(use)) fighter.hidden = undefined;
    return goOnCasting(battle, fighter, use.cast, use.chants);
  }
  if (use.cast && !use.standing) {
    endCasting(fighter, use.cast);
    payFor(battle, fighter, action, use.cast.spell);
    deliver(battle, fighter, use);
  }
  const spared = !use.cast || action.kind === 'spells' ? spendOn(battle, fighter, use, draw) : [];
  if (action.kind === 'spells' && (action.casts ?? 1) > 1 && as === 'action' && !use.pending) {
    spent.pending = [{ times: (action.casts ?? 1) - 1, of: [action.name] }];
  }
  if (!action.risks) return [...comeOf(battle, fighter, use, aim, draw), ...spared];
  if (action.risks.each) {
    const { beats, isBroken } = risk(battle, fighter, action, draw);
    return isBroken ? beats : [...beats, ...comeOf(battle, fighter, use, aim, draw), ...spared];
  }
  const done = comeOf(battle, fighter, use, aim, draw);
  return [...done, ...spared, ...risk(battle, fighter, action, draw).beats];
}

/** What comes of what a fighter does, all it takes counted off already. */
function comeOf(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  if (use.cast) {
    const missed = misfire(battle, fighter, use, draw);
    const instead = missed.instead === undefined ? undefined : insteadOf(battle, use.cast, missed.instead);
    if (instead) return [...missed.beats, ...castSpell(battle, fighter, { ...use, cast: instead }, aim, draw)];
    const { beats, comesOff } = readsScroll(battle, fighter, use, draw);
    beats.unshift(...missed.beats);
    if (comesOff) beats.push(...castSpell(battle, fighter, use, aim, draw));
    if (takesWords(use)) fighter.hidden = undefined;
    return [...beats, ...settleAsking(fighter, use.action, draw)];
  }
  const readied = readyHands(battle, fighter, use);
  return [...readied, ...comeOfDeed(battle, fighter, use, aim, draw)];
}

/** The one alone a deed lets go of, where it does but one: whom its doer picks, or the one it has had the longest. */
function loosenedBy(battle: Battle, { id }: Fighter, { letsGo, letsGoOne }: SmallAction, aim: Aim): string | undefined {
  if (!letsGoOne) return undefined;
  if (letsGoOne === true) return aim.targets?.[0] ?? '';
  return battle.fighters.find((one) => one.effects.some(({ name, from }) => name === letsGo && from === id))?.id ?? '';
}

/** What comes of what a fighter does that is no casting of a spell, what it takes in hand first left out. */
function comeOfDeed(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { action, as } = use;
  const { spent } = fighter;
  const target = fighterOf(battle, aim.targets?.[0] ?? '');
  switch (action.kind) {
    case 'multi':
      begin(fighter, action, use, draw);
      if (as === 'action') readyLashes(battle, fighter);
      spent.dashed += Math.floor(speedOf(battle, fighter) * (action.move ?? 0));
      return action.heals ? healSelf(battle, fighter, action.name, action.heals, draw) : [];
    case 'attack': {
      noteAttack(battle, fighter, action, as);
      if (target) {
        const far = blowRangeTo(battle, fighter, action, target)?.far;
        const came = [...drawAgain(battle, fighter, action, far), ...strike(battle, fighter, action, target, draw)];
        return as === 'action' ? [...came, ...grabToo(battle, fighter, action, target, came, draw)] : came;
      }
      const struck = thingIn(battle, aim.targets?.[0] ?? '');
      if (!struck) return [];
      const far = rangeOfBlow(action, spotOf(battle, fighter, struck).feet)?.far;
      return [...drawAgain(battle, fighter, action, far), ...strikeThing(battle, fighter, action, struck, draw)];
    }
    case 'save':
      if (action.anybodys && !takesAttack(battle, fighter)) return [];
      if (action.anybodys) {
        noteAttack(battle, fighter, action, as);
        const freed = action.name === GRAPPLE ? freeAHand(battle, fighter) : [];
        const met = target && wrestledAt(battle, fighter, action, target, draw);
        if (!met?.target) return [...freed, ...(met?.beats ?? [])];
        const asked = met.target.side === fighter.side ? { ...action, sure: true } : action;
        const at = { ...aim, targets: [met.target.id] };
        return [...freed, ...met.beats, ...doSave(battle, fighter, asked, at, as, draw)];
      }
      if (action.replacesAttack) return tossed(battle, fighter, use, action, aim, draw);
      if (action.keg) return aim.at === undefined ? [] : lightKeg(battle, fighter, aim.at, draw, as);
      if (action.onto) return pounce(battle, fighter, { ...action, onto: action.onto }, aim, as, draw);
      return doSave(battle, fighter, action, aim, as, draw);
    case 'heal': {
      const whom = action.on === 'self' || !target ? fighter : target;
      if (action.pooled) return healFromPool(battle, fighter, action, whom, aim, as, draw);
      const dice = action.dice ?? '1';
      const isFull = action.pool !== undefined && traitOf(fighter, 'supremeHealing')?.with === action.pool;
      const beats: Beat[] = [];
      const thrown = isFull ? highestOf(dice) : throwFor(battle, fighter, dice, action.name, draw, tellOf(beats));
      const ones = action.shared ? (aim.targets ?? []).flatMap((id) => fighterOf(battle, id) ?? []) : [whom];
      const shares = healingOf(action, ones, thrown.total, aim.shares);
      return [
        ...beats,
        { is: 'use', who: fighter.id, name: action.name, as, targets: shares.map(({ target: { id } }) => id) },
        ...(action.eats ? eatBerry(battle, fighter, whom) : []),
        ...shares.flatMap(({ target: one, amount }) => [
          ...cure(battle, curingBy(use), one, draw, fighter),
          ...heal(battle, one, amount, action.name, fighter.id, thrown),
        ]),
      ];
    }
    case 'keeps': {
      const kept = action.of === undefined ? [] : keptOnBy(battle, fighter, action.of);
      for (const [, one] of kept) one.fresh = true;
      if (action.of === undefined) fighter.fought = true;
      const targets = [...new Set(kept.map(([{ id }]) => id))];
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets }];
    }
    case 'ends': {
      if (action.uproots) return uproot(battle, fighter, action.name);
      if (action.bursts) return breakStaff(battle, fighter, action.name, action.bursts, draw);
      const over = endedBy(fighter, action);
      if (action.sendsAway) {
        const { call, one } = action.sendsAway;
        const [whom] = aim.targets ?? [];
        return [
          { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
          ...sendAway(battle, fighter, call, one ? whom : undefined),
        ];
      }
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: action.letsGoOne ? (aim.targets ?? []) : [] },
        ...(action.letsGo === undefined
          ? []
          : letGoOf(battle, fighter, action.letsGo, loosenedBy(battle, fighter, action, aim))),
        ...(action.letsGoOne === 'oldest' ? battle.fighters.flatMap((one) => bringBack(battle, one)) : []),
        ...(over?.boon?.cloud
          ? beginTurning(battle, fighter, over, draw)
          : dropEffects(fighter, (one) => one === over)),
      ];
    }
    case 'calls':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...callOn(fighter, action, draw)];
    case 'changes':
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
        ...change(battle, fighter, action, use.into ?? TRUE_SHAPE),
      ];
    case 'trade':
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
        ...(use.trade ? makeTrade(battle, fighter, action, use.trade) : []),
      ];
    case 'surge':
      spent.action = undefined;
      spent.pledged = undefined;
      spent.tossed = undefined;
      spent.surged = true;
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }];
    case 'hide':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, hide(battle, fighter, draw)];
    case 'gives': {
      if (action.still) stopMoving(fighter);
      const aimed = action.range !== undefined && target ? target : fighter;
      const whom = action.through ? fighter : aimed;
      const told: Beat[] = [];
      const times = action.lastsTimes
        ? throwFor(battle, fighter, action.lastsTimes, action.name, draw, tellOf(told)).total
        : 1;
      const turns = turnsLeftIn(fighter, action.name, battle.edition) ?? (action.lasts ?? 600) * times;
      const from = { name: action.name, by: fighter.id, turns, held: action.holds };
      const isLetGo = action.holds || (fighter.holding !== undefined && action.ends?.includes(fighter.holding));
      const letGo = isLetGo ? stopHolding(battle, fighter) : [];
      if (action.holds) fighter.holding = action.name;
      if (action.during && !spent.action) spent.pledged = true;
      const gives = sharedWith(action, giftOf(battle, fighter, action), aimed);
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [aimed.id] },
        ...letGo,
        ...dropEffects(fighter, ({ name }) => action.ends?.includes(name) === true),
        ...told,
        ...(action.conditions || action.lifts ? cure(battle, curingBy(use), whom, draw, fighter) : []),
        ...grant(battle, whom, gives, from, draw),
        ...(action.feelsHallowed ? feelHallowed(battle, fighter, action) : []),
        ...(action.thenHides ? [lieInWait(battle, fighter, draw)] : []),
      ];
    }
    case 'regains':
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
        ...giveSlotsBack(fighter, action.slotsBack ?? 1).map(({ level, count }): Beat => {
          return { is: 'regains', who: fighter.id, name: action.name, slot: level, count };
        }),
      ];
    case 'step': {
      if (aim.at === undefined) return [];
      const whom = action.on === 'others' ? target : undefined;
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: whom ? [whom.id] : [] };
      if (action.on === 'others') return whom ? [told, ...sendOff(battle, fighter, whom.id, action, aim.at, draw)] : [];
      return [told, ...stepOff(battle, fighter, action, aim.at, draw)];
    }
    case 'fetches':
      return aim.at === undefined ? [] : fetchThing(battle, fighter, action, aim.at, as);
    case 'rolls': {
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      return [told, ...(aim.at === undefined ? [] : rollSphere(battle, fighter, aim.at))];
    }
    case 'lifts':
      liftSphere(battle, fighter, action.on === 'others' ? target : undefined);
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: target ? [target.id] : [] }];
    case 'charge':
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: target ? [target.id] : [] },
        ...handleCharge(battle, fighter, action, { at: aim.at, target }, draw),
      ];
    case 'crosses': {
      const along = broughtAlong(battle, fighter, action, aim.targets ?? []);
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: along.map(({ id }) => id) };
      return [told, ...cross(battle, fighter, action, along, draw)];
    }
    case 'flits':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...flit(battle, fighter, action)];
    case 'companion':
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
        ...bidFamiliar(battle, fighter, action, aim.at, draw),
      ];
    case 'evokes':
      for (const one of battle.standing)
        if (one.from === fighter.id && one.spell === action.name) one.letGo = undefined;
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }];
    case 'covers':
      return handleLitThing(battle, fighter, action, aim.at);
    case 'berries':
      return handleBerries(battle, fighter, action, target);
    case 'recalls':
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
        ...callThing(battle, fighter, action.of ?? ''),
      ];
    case 'looses':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...sayItCame(battle, fighter, draw)];
    case 'strays':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...goAgainst(battle, fighter, draw)];
    case 'steals':
      return target ? pickPocket(battle, fighter, target, draw) : [];
    case 'bonds':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...bond(battle, fighter, action)];
    case 'unreads':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...shutOut(battle, fighter, draw)];
    case 'burrows':
      return aim.at === undefined ? [] : burrow(battle, fighter, aim.at, action.under === true, draw);
    case 'goes': {
      const goes = action.goes ?? {};
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      const went = aim.at === undefined ? [] : goOff(battle, fighter, action.name, goes, aim.at, draw);
      const hides = goes.hides === true && isUp(fighter) && isOutOfSight(battle, fighter);
      return [told, ...went, ...(hides ? [hide(battle, fighter, draw)] : [])];
    }
    case 'search':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, ...search(battle, fighter, draw)];
    case 'handles': {
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      return [told, ...handle(battle, fighter, action.handles ?? 'snare', draw)];
    }
    case 'ruins': {
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      return [told, ...(aim.at === undefined ? [] : ruin(battle, fighter, action, aim.at))];
    }
    case 'gear': {
      const targets = target ? [target.id] : [];
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets };
      return [told, ...doWithGear(battle, fighter, action, { target, at: aim.at, makes: use.makes }, draw)];
    }
    case 'gnaws': {
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      return [told, ...(aim.at === undefined ? [] : eatThrough(battle, fighter, action, aim.at))];
    }
    case 'leap': {
      const leap = aim.at === undefined ? undefined : boundsOf(battle, fighter, action)(aim.at);
      if (!leap) return [];
      if (action.free) spent.leapt = true;
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      const way = [fighter.at, ...leap.cells];
      return [told, ...walk(battle, fighter, way, leap.feet, draw, { bound: leap })];
    }
    case 'move':
    case 'dodge':
    case 'slip': {
      const told: Beat = { is: 'use', who: fighter.id, name: action.name, as, targets: [] };
      if (action.kind === 'slip' || action.slips) spent.slipped = true;
      if (action.kind === 'dodge') fighter.dodging = true;
      const given = action.gives
        ? grant(battle, fighter, action.gives, { name: action.name, by: fighter.id }, draw)
        : [];
      if (action.kind === 'move')
        spent.dashed += action.feet ?? Math.floor(speedOf(battle, fighter) * (action.move ?? 1));
      return [told, ...given, ...takeAlong(battle, fighter, action, draw)];
    }
    default:
      return [];
  }
}

/**
 * Throws something its party has at somebody in place of an attack (see `ActionBase.replacesAttack`), which counts as
 * one: what is not used up by that lies where whoever got clear of it was.
 */
function tossed(battle: Battle, fighter: Fighter, use: Use, action: SaveAction, aim: Aim, draw: Draw): Beat[] {
  if (!takesAttack(battle, fighter)) return [];
  noteAttack(battle, fighter, action, use.as);
  const target = fighterOf(battle, aim.targets?.[0] ?? '');
  const beats = doSave(battle, fighter, action, aim, use.as, draw);
  const isCaught = target?.effects.some(({ name, from }) => name === action.name && from === fighter.id);
  if (action.keepsGear && target && !isCaught) layDown(battle, fighter, NET_LYING, [target.at]);
  return beats;
}

/** Gives a fighter back so many of its own hit points as dice come up. */
function healSelf(battle: Battle, fighter: Fighter, name: string, dice: string, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const thrown = throwFor(battle, fighter, dice, name, draw, tellOf(beats));
  return [...beats, ...heal(battle, fighter, thrown.total, name, fighter.id, thrown)];
}

/**
 * What a store of healing gives one: what it ends, and how many points it heals of the most it has left to heal with.
 */
export interface DrawnFromPool extends CuredFromStore {
  readonly amount: number;
  readonly most: number;
}

/**
 * What a store of healing gives one (see `PooledHealing`): what is asked of it that it ends, as far as it pays for
 * that, then as many points of what is left as are asked, or as the one is missing where none are; and the most points
 * that are left to heal with once what it ends is paid for.
 */
export function drawnFromPool(
  fighter: Fighter,
  { pooled, perDay = 0, pool, name }: SmallAction,
  whom: Fighter,
  { amount, cures = [] }: Pick<Aim, 'amount' | 'cures'> = {}
): DrawnFromPool {
  const store = perDay - (fighter.used[pool ?? name] ?? 0);
  const ended = pooled ? curedFromStore(pooled, store, whom, cures) : { cures: [], over: [], cost: 0 };
  const most = store - ended.cost;
  return { ...ended, amount: Math.max(0, Math.min(most, amount ?? missingOf(whom))), most };
}

/** Heals out of a store of points (see `PooledHealing`), each point drawn on it counted off it. */
function healFromPool(
  battle: Battle,
  fighter: Fighter,
  action: SmallAction,
  whom: Fighter,
  aim: Aim,
  as: Use['as'],
  draw: Draw
): Beat[] {
  const { amount, over, cost } = drawnFromPool(fighter, action, whom, aim);
  const key = action.pool ?? action.name;
  fighter.used[key] = (fighter.used[key] ?? 0) + amount + cost;
  return [
    { is: 'use', who: fighter.id, name: action.name, as, targets: [whom.id] },
    ...endCured(battle, whom, over, draw),
    ...heal(battle, whom, amount, action.name, fighter.id),
  ];
}

/**
 * How much of so much healing comes to each of those it is done for: all of it to one alone, or for what is divided, as
 * many as are named for them or else by need (see `healingShared`), and to nobody more than it may bring them to.
 */
export function healingOf(
  { upToHalf, shared }: SmallAction,
  ones: readonly Fighter[],
  total: number,
  shares?: readonly number[]
): { target: Fighter; amount: number }[] {
  if (!shared) return ones.map((target) => ({ target, amount: total }));
  const named = sharesNamed(
    ones.map(({ id }) => id),
    shares
  );
  const given = healingShared(total, ones, named, upToHalf);
  return ones.map((target) => ({ target, amount: Math.min(given.get(target.id)!, missingOf(target, upToHalf)) }));
}

/** Has what a spell sent out go on where it is told to, and strike whom it may from there (see `isSent`). */
function strikeAsSent(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { standing } = use;
  const at = sentTo(battle, fighter, use, aim) ?? standing?.at;
  if (!standing || at === undefined) return [];
  const target = pickedToStrike(battle, fighter, use, at, aim);
  const space = sentSpace(battle, at, target);
  const moved = sendOn(battle, fighter, standing, space);
  if (!target) return moved;
  if (use.cast?.spell.stays?.strikes) standing.struck = (standing.struck ?? 0) + 1;
  return [...moved, ...strikeFrom(battle, fighter, use, target, draw, space)];
}

/** A blow struck by a weapon that hovers somewhere else than its caster, from the space of it where that is told. */
function strikeFrom(
  battle: Battle,
  fighter: Fighter,
  use: Use,
  target: Fighter | StruckThing,
  draw: Draw,
  origin?: Footing
): Beat[] {
  const from = { at: fighter.at, span: fighter.span };
  const action = use.action as AttackAction;
  const reach = origin ? action.reach : 1000;
  const beside = { ...action, reach, name: use.cast?.spell.id ?? action.name };
  const more = { magical: true, plus: use.cast?.spell.plusAbility ? use.cast.plus : 0, ...(origin ? { origin } : {}) };
  const beats = isStruckThing(target)
    ? strikeThing(battle, fighter, beside, target, draw, more)
    : strike(battle, fighter, beside, target, draw, {
        ...more,
        ...(use.cast ? { from: { level: use.cast.level } } : {}),
      });
  fighter.at = from.at;
  return beats;
}

/**
 * Has a fighter take one of the actions anybody may, whatever is written for it, with what comes of it (see `settled`).
 * One hastened takes what it may hurry to with the action more it has, its own left to it (see `isHurriedTo`). Where it
 * helps somebody at a check, or urges a creature to do something, `at` is the skill or the tool that is made with (see
 * `assist`, `influence`).
 */
export function doPlain(
  battle: Battle,
  fighter: Fighter,
  what: PlainAction,
  as: 'action' | 'bonus' | 'reaction',
  draw: Draw,
  targetId?: string,
  at?: string
): Beat[] {
  return unmasked(battle, () => doPlainly(battle, fighter, what, as, draw, targetId, at));
}

/** What {@link doPlain} does, before what is over by it ends: a wisp of cloud does nothing of it but dash. */
function doPlainly(
  battle: Battle,
  fighter: Fighter,
  asked: PlainAction,
  as: 'action' | 'bonus' | 'reaction',
  draw: Draw,
  targetId?: string,
  at?: string
): Beat[] {
  const { spent } = fighter;
  const what = isCloud(fighter) ? 'dash' : asked;
  const hurries = as === 'action' && isHurriedTo(battle, fighter, what);
  if (!canAct(fighter) || (as !== 'reaction' && isHeldBack(fighter, as))) return [];
  if (as !== 'reaction' && !hurries && (spent[as] || (as === 'action' && spent.pledged))) return [];
  if (hurries) spent.hasted = true;
  else if (as !== 'reaction') spent[as] = true;
  if (what !== 'dash' && what !== 'slip') spent.onFoot = undefined;
  if (what !== 'hide') stir(battle, fighter);
  const opened = as === 'bonus' ? openedByBonus(fighter, PLAIN_NAMES[what]) : [];
  spent.opened = opened.length > 0 ? opened : undefined;
  const told: Beat = { is: 'use', who: fighter.id, name: PLAIN_NAMES[what], as, targets: targetId ? [targetId] : [] };
  return settled(battle, draw, () => [told, ...plainly(battle, fighter, what, draw, targetId, at)]);
}

/** What comes of one of the actions anybody may take, as it is taken. */
function plainly(
  battle: Battle,
  fighter: Fighter,
  what: PlainAction,
  draw: Draw,
  targetId?: string,
  at?: string
): Beat[] {
  const { spent } = fighter;
  const target = targetId === undefined ? undefined : fighterOf(battle, targetId);
  switch (what) {
    case 'dash':
      spent.dashed += speedOf(battle, fighter);
      return [];
    case 'dodge':
      fighter.dodging = true;
      return [];
    case 'slip':
      spent.slipped = true;
      return [];
    case 'hide':
      return [hide(battle, fighter, draw)];
    case 'search':
      return search(battle, fighter, draw);
    case 'study':
      return study(battle, fighter, draw, at === 'arcana' ? at : undefined);
    case 'disarm':
      return handle(
        battle,
        fighter,
        'snare',
        draw,
        SNARE_STOPS.find((stop) => stop === at)
      );
    case 'unlock':
      return handle(battle, fighter, 'lock', draw);
    case 'burst':
      return burstBest(battle, fighter, draw, at);
    case 'don':
      return donShield(battle, fighter);
    case 'doff':
      return doffShield(battle, fighter);
    case 'help': {
      if (!target || !isUp(target)) return [];
      return grant(battle, target, DISTRACTED, { name: HELP, by: fighter.id }, draw);
    }
    case 'assist':
      return target && at !== undefined ? assist(battle, fighter, target, at, draw) : [];
    case 'influence':
      return target && at !== undefined ? influence(battle, fighter, target, at, draw) : [];
    case 'aid':
      return target ? giveAid(battle, fighter, target, draw) : [];
    case 'escape':
      return breakLoose(battle, fighter, draw);
    case 'free':
      return target && mayFree(battle, fighter, target) ? breakLoose(battle, target, draw, fighter) : [];
    case 'rouse':
      return target && mayRouse(battle, fighter, target) ? dropEffects(target, (one) => one.shaken === true) : [];
    case 'rope': {
      const pit = target && ropeFor(battle, fighter, target);
      if (pit) pit.roped = true;
      return [];
    }
    case 'tend': {
      const one = targetId === undefined ? fighter : target;
      return one ? tend(battle, fighter, one, draw) : [];
    }
  }
}

/** The English names of what anybody may do. */
export const PLAIN_NAMES: Readonly<Record<PlainAction, string>> = {
  dash: 'Dash',
  dodge: 'Dodge',
  slip: 'Disengage',
  hide: 'Hide',
  search: 'Search',
  study: 'Study',
  help: HELP,
  assist: 'Assist',
  influence: INFLUENCE,
  aid: FIRST_AID,
  escape: 'Escape',
  free: 'Free',
  rouse: 'Rouse',
  tend: 'Tend',
  rope: 'Let Down a Rope',
  disarm: HANDLING.snare,
  unlock: HANDLING.lock,
  burst: BURST,
  don: 'Don Shield',
  doff: 'Doff Shield',
};

/**
 * Whether a fighter may spend its action shaking another out of what holds its mind, as out of a sleep a spell put it
 * into: one beside it, under what is ended so (see `EffectOn.shaken`), no check to be made.
 */
export function mayRouse(battle: Battle, fighter: Fighter, target: Fighter): boolean {
  if (!isUp(target) || !target.effects.some((one) => one.shaken)) return false;
  return feetBetween(battle.ground.grid, fighter, target) <= FEET_A_CELL;
}

/**
 * Whether a fighter may spend its action freeing another of what holds it: one it can reach as it would strike it,
 * held by what lets one within reach free it (see `Escapes.others`), or one inside of a creature right beside it. What
 * of its own a creature holds one with is reached wherever it is, between the two of them as well (see `StruckThing`).
 */
export function mayFree(battle: Battle, fighter: Fighter, target: Fighter): boolean {
  if (target === fighter || !isUp(target) || !holdToBreak(target, fighter)) return false;
  const { grid } = battle.ground;
  const holder = target.within === undefined ? undefined : fighterOf(battle, target.within);
  if (holder) return feetBetween(grid, fighter, holder) <= FEET_A_CELL;
  const taken = thingHolding(battle, target, holdToBreak(target, fighter)!);
  if (taken) return spotOf(battle, fighter, taken).feet <= reachOf(fighter);
  return feetBetween(grid, fighter, target) <= reachOf(fighter);
}

/**
 * What a fighter freeing another of what holds it comes to from where it stands: the hold, the check it is made by
 * against what DC, and how likely that is to be made; nothing where it may not free them (see `mayFree`).
 */
export function freeingOf(
  battle: Battle,
  by: Fighter,
  target: Fighter
): { hold: EffectOn; ability: Ability; skill?: string; dc: number; chance: number } | undefined {
  const hold = mayFree(battle, by, target) ? holdToBreak(target, by) : undefined;
  if (!hold) return undefined;
  const { dc = hold.escape ?? 10, ...way } = wayOutOf(battle, by, hold, false);
  return { hold, ...way, dc, chance: chanceOfCheck(battle, by, way, dc) };
}

/** How far a fighter reaches: as far as the farthest of its blows struck from near, and five feet at the least. */
function reachOf(fighter: Fighter): number {
  const near = (fighter.creature.actions ?? []).filter(
    (one): one is AttackAction => one.kind === 'attack' && one.to === 'melee'
  );
  return Math.max(5, ...near.map((one) => one.reach ?? 5));
}

/** What holds a fighter that it can break loose of: by strength or nimbleness, or by the save of what has it. */
export function holdOn(fighter: Fighter): { dc: number; names: string[] } | null {
  const holds = fighter.effects.filter((one) => one.escape !== undefined || one.shakes !== undefined);
  if (holds.length === 0) return null;
  return {
    dc: Math.min(...holds.map((one) => one.escape ?? one.shakes?.dc ?? 10)),
    names: holds.map((one) => one.name),
  };
}

/** Has a fighter roll the save of what has it and lets go of it at that, which ends it where the save is made. */
function shakeLoose(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.shakes !== undefined);
  if (!on?.shakes) return [];
  const against = againstWhatLies(battle, on, { grave: true });
  const save = rollSave(battle, fighter, on.shakes.ability, on.shakes.dc, against, draw);
  const same = (one: EffectOn): boolean => one.name === on.name && one.from === on.from;
  return [save.beat, ...(save.made ? dropEffects(fighter, same) : [])];
}

/**
 * What a fighter holds of another that it may break loose of: what it is easiest to break loose of of all that holds
 * it, for the one held; for another, the easiest of what lets one within reach of it free it (see `Escapes.others`).
 */
export function holdToBreak(fighter: Fighter, by: Fighter = fighter): EffectOn | undefined {
  return fighter.effects
    .filter((one) => one.escape !== undefined && (by === fighter || one.escapes?.others !== undefined))
    .filter((one) => !(one.escapes?.onceADay && by.inured?.some(({ name }) => name === triedAt(one.name))))
    .sort((a, b) => (a.escape ?? 0) - (b.escape ?? 0))[0];
}

/** What somebody goes by who has tried to break something once, and does not get it done again within the day. */
function triedAt(name: string): string {
  return `${name}/tried`;
}

/** A check one breaks loose with, against what holds it where it has no difficulty of its own (see `EscapeWay`). */
export interface WayOut extends Omit<EscapeWay, 'dc'> {
  readonly dc?: number;
  readonly worse?: number;
  readonly better?: number;
}

/**
 * The check one breaks loose of a hold with, or frees another of it with: the one the words of the spell that laid it
 * say (see `Escapes`), or athletics or acrobatics; of those it may choose, the one it does the better at as it stands,
 * a disadvantage counted as five off, an advantage as five on. One breaking loose itself (`own`) has the words that are
 * for others alone tell it nothing. What sticks to the one it holds is the harder for that one to break loose of, and
 * a grapple the easier for one built for that (see `CreatureTrait.does`, `breaksFree`). Where each check is against a
 * difficulty of its own (see `EscapeWay`), it is of those, the one it is the likelier to make.
 */
export function wayOutOf(
  battle: Battle,
  by: Fighter,
  { escapes: given, sticks, condition }: Pick<EffectOn, 'escapes' | 'sticks' | 'condition'>,
  own: boolean
): WayOut {
  const escapes = own && given?.others === 'pull' ? undefined : given;
  const strength = ['str', !escapes || escapes.skilled ? 'athletics' : undefined] as const;
  const dexterity = ['dex', escapes ? undefined : 'acrobatics'] as const;
  const told = (escapes?.by === 'str' ? [strength] : [strength, dexterity]).map(([ability, skill]) => ({
    ability,
    ...(skill ? { skill } : {}),
  }));
  const ways = (escapes?.ways ?? told).map((way: WayOut): WayOut => ({
    ...way,
    ...(sticks ? { worse: 1 } : {}),
    ...(condition === 'grappled' && traitOf(by, 'breaksFree') ? { better: 1 } : {}),
  }));
  const leanOf = (way: WayOut): number => {
    const { bonus, mode } = checkOddsOf(battle, by, way);
    return bonus + (mode === 'advantage' ? 5 : mode === 'disadvantage' ? -5 : 0) - (way.dc ?? 0);
  };
  return ways.reduce((best, one) => (leanOf(one) > leanOf(best) ? one : best));
}

/**
 * Has a fighter try to break loose of what holds it (see `holdToBreak`), or another try to free it, by the check that
 * is to be made (see `wayOutOf`), against who holds it where that is a contest, who may be rolling for a hand a spell
 * made (see `handRollOf`), and be harmed for it where that does (see `Escapes.stings`). Another who frees it of
 * what a creature holds it with of its own breaks that (see `ThingHad`). What bites whoever is in it does so at every
 * try that fails (see `Escapes.bites`), and what was bound or thrown round one is broken, or lies there whole, as it
 * gets out of it (see `EscapeWay.bursts`). Breaking loose of what a spell's words end
 * with it ends the spell; otherwise it ends what holds the fighter of that, and none of the rest, and puts it out of
 * the area that held it where that says so.
 */
export function breakLoose(battle: Battle, fighter: Fighter, draw: Draw, by: Fighter = fighter): Beat[] {
  const hold = holdToBreak(fighter, by);
  if (!hold) return by === fighter ? shakeLoose(battle, fighter, draw) : [];
  const { dc: ownDc, bursts, ...way } = wayOutOf(battle, by, hold, by === fighter);
  const { ability } = way;
  const { name } = hold;
  const [holder, check = { ability: 'str', skill: 'athletics' } as const] = hold.wrestled
    ? (handRollOf(battle, fighter, hold) ?? [fighterOf(battle, hold.from)])
    : [];
  const against = holder && rollCheck(battle, holder, { ...check, name, at: fighter.id }, draw);
  const dc = against?.total ?? ownDc ?? hold.escape ?? 10;
  const isOwn = by === fighter && hold.condition === 'grappled';
  const asked = { ...way, dc: holder ? dc + 1 : dc, name, at: hold.from, ...(isOwn ? { grappled: true } : {}) };
  const roll = rollCheck(battle, by, asked, draw);
  const made = holder ? roll.total > dc : roll.total >= dc;
  const contest = holder && against ? { contest: { by: holder.id, roll: against } } : {};
  const beats: Beat[] = [{ is: 'save', who: by.id, name, ability, dc, roll, made, check: true, ...contest }];
  const stings = by === fighter ? undefined : hold.escapes?.stings;
  const source = stings && (made || !stings.ifFreed) ? fighterOf(battle, hold.from) : undefined;
  if (stings && source)
    beats.push(...inflict(battle, source, by, { damage: stings.damage }, { name, by: source.id }, {}, draw));
  const { bites } = hold.escapes ?? {};
  if (!made && bites) {
    const bite = { damage: [{ dice: `${bites}`, type: 'piercing' as const }] };
    beats.push(
      ...inflict(battle, fighterOf(battle, hold.from) ?? by, fighter, bite, { name, by: hold.from }, {}, draw)
    );
  }
  if (!made && hold.escapes?.onceADay) inure(by, triedAt(name), [WHOEVER]);
  if (!made) return beats;
  const wearer = fighterOf(battle, hold.from);
  if (bursts && wearer && gearOn(wearer).some((one) => trueName(one) === name)) {
    beats.push(...breakItem(battle, wearer, name, 'gone'));
  } else if (bursts) breakTie(battle, name);
  else leaveLying(battle, fighterOf(battle, hold.from) ?? by, name, fighter.at);
  if (hold.escapes?.ends === 'spell') return [...beats, ...endSpell(battle, hold.from, hold.name)];
  const taken = by === fighter ? undefined : thingTaken(hold);
  const owner = taken && fighterOf(battle, hold.from);
  if (taken && owner) return [...beats, ...wearThing(battle, owner, taken.of, taken.nth, 0)];
  const ofIt = (one: EffectOn): boolean => one.name === hold.name && one.from === hold.from && one.escape !== undefined;
  const held = battle.standing.find((one) => one.spell === hold.name && one.from === hold.from);
  const out = held && hold.escapes?.putsOut ? cellsOfStanding(battle, held) : undefined;
  return [...beats, ...dropEffects(fighter, ofIt), ...(out ? settleBack(battle, fighter, out) : [])];
}

/** Whether a fighter is lying down, kept down by nothing (see `isKeptDown`), and has the feet left to get up. */
export function mayStand(battle: Battle, fighter: Fighter): boolean {
  const isLying = hasCondition(fighter, 'prone') && !isKeptDown(fighter) && speedOf(battle, fighter) > 0;
  return isLying && feetLeft(battle, fighter) >= halfSpeedOf(battle, fighter);
}

/** Gets a fighter who is lying down back on its feet, for half its speed. */
export function standUp(battle: Battle, fighter: Fighter): Beat[] {
  if (!mayStand(battle, fighter)) return [];
  fighter.spent.feet += halfSpeedOf(battle, fighter);
  return [{ is: 'stand', who: fighter.id }, ...dropEffects(fighter, (one) => one.condition === 'prone')];
}

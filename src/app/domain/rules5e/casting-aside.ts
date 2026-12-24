import { GATHER_S, strewnBy } from '@axe/domain/rules5e/ammo';
import { type Battle, type Beat, type Fighter, freshTurn, isItsOwn, type TurnSpent } from '@axe/domain/rules5e/battle';
import { isAwayForGood } from '@axe/domain/rules5e/conditions';
import { litThingDeeds } from '@axe/domain/rules5e/covering-lights';
import { ANOINT_S } from '@axe/domain/rules5e/eye-ointment';
import {
  doByHand,
  HAND_ANOINT,
  HAND_DISMISS,
  HAND_DRESS,
  HAND_GATHER,
  HAND_GET_OFF,
  HAND_LEAD,
  HAND_REINS,
  HAND_RIDE,
  HAND_UNHOLD,
  type HandOrder,
  type HandUse,
  handUsesOf,
  type LookedOver,
  lookOver,
  mayDo,
  takenBy,
  told,
  useBehind,
} from '@axe/domain/rules5e/hand';
import { ACTION_S, neededFor, secondsToCast } from '@axe/domain/rules5e/leisurely';
import { isInJar, isSoulInJar } from '@axe/domain/rules5e/magic-jar';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import type { MaterialNeeded } from '@axe/domain/rules5e/spell-materials';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { fromPouch } from '@axe/domain/rules5e/uses';
import { mayDress } from '@axe/domain/rules5e/worn-in-shape';

/** The least a casting takes for its caster to have to concentrate on that all along, in seconds. */
const LONG_CASTING_S = 60;

/** The kinds of use done with no fight on as they are in one. */
const ALWAYS_ASIDE: readonly HandUse['sort'][] = ['dismiss', 'gather', 'anoint', 'dress', 'mount'];

/** The uses known by one key alone that are done with no fight on as they are in one. */
const UNCHANGED_ASIDE: readonly string[] = [HAND_UNHOLD, HAND_GET_OFF, HAND_REINS];

/** What the keys start with of those uses that take no longer than anything done at once. */
const AT_ONCE_ASIDE: readonly string[] = [HAND_DISMISS, HAND_LEAD, HAND_RIDE];

/** What a creature does besides casting that is of use with no fight on. */
const DEEDS: readonly CreatureAction['kind'][] = [
  'heal',
  'gives',
  'trade',
  'regains',
  'ends',
  'calls',
  'crosses',
  'resize',
  'companion',
  'flits',
  'covers',
  'berries',
  'bonds',
  'recalls',
  'looses',
  'strays',
  'leap',
];

/**
 * Whether a creature has anything at all to cast or do of its own with no fight on, whether or not it still can: what
 * of that there is, {@link asideUsesOf} tells. One who shot something may search for it. One in the shape of another
 * that has nothing of the kind may yet end what it concentrates on, or leave the shape where the spell that keeps it in
 * that lets it; one with berries in hand may eat them (see `berryDeeds`); and one with a thing a spell of light or
 * darkness is on in its hands, or beside it, may do something with that (see `litThingDeeds`).
 */
export function hasAsides(fighter: Fighter, battle?: Battle): boolean {
  const { creature, effects, holding } = fighter;
  const { actions = [], bonus = [], traits = [] } = creature;
  return (
    [...actions, ...bonus].some(({ kind }) => kind === 'spells' || DEEDS.includes(kind)) ||
    traits.some(({ kind }) => kind === 'spells') ||
    holding !== undefined ||
    effects.some(({ quits, boon }) => quits || boon?.cloud || boon?.berries) ||
    strewnBy(fighter) > 0 ||
    mayDress(fighter) ||
    (battle !== undefined && litThingDeeds(battle, { ...fighter, spent: freshTurn() }, 'free').length > 0)
  );
}

/** What one has spent of the time before it with no fight on: nothing, and it walks as far as it likes. */
function unhurried(): TurnSpent {
  return { ...freshTurn(), dashed: Infinity };
}

/** Whether a creature was sent off to another plane for good and is well there, and not imprisoned. */
export function isOnAnotherPlane({ dead, gone, hp, effects }: Fighter): boolean {
  return !dead && gone === true && hp > 0 && effects.some((one) => isAwayForGood(one) && !one.bound);
}

/**
 * Whether a creature sent off to another plane for good may bring itself back by a spell of its own, with no fight on
 * where it left.
 */
export function mayComeBack(battle: Battle, fighter: Fighter): boolean {
  return isOnAnotherPlane(fighter) && asideUsesOf(battle, fighter).some(({ isReady }) => isReady);
}

/**
 * Whether a creature is where it may cast or do something of its own with no fight on: up and doing as it would, a soul
 * in the container it went into, or off on another plane with a spell to come back by.
 */
export function mayActAside(battle: Battle, fighter: Fighter): boolean {
  return isItsOwn(fighter) || isSoulInJar(fighter) || mayComeBack(battle, fighter);
}

/** Whether a creature is off the board and yet does something of its own there: on another plane, or in a container. */
function isElsewhere(fighter: Fighter): boolean {
  return isOnAnotherPlane(fighter) || isSoulInJar(fighter);
}

/**
 * A battle and one of its fighters as they are with no fight on, for what it might do to be told; neither is changed.
 * One off on another plane is as it is there, and so is a soul in the container it went into.
 */
export function atLeisure(battle: Battle, fighter: Fighter): [battle: Battle, fighter: Fighter] {
  const fresh = { ...fighter, spent: unhurried(), ...(isElsewhere(fighter) ? { gone: undefined } : {}) };
  const fighters = battle.fighters.map((one) => (one === fighter ? fresh : one));
  return [{ ...battle, fighters, leisure: true, turn: fighter.id }, fresh];
}

/**
 * Everything a creature may cast, end or do with no fight on, whether or not it still can, what it may use out of the
 * pouch among it: what is meant for a foe is none of it, as going at one begins a fight, in which it is done, but for a
 * soul that would be in the body of somebody, and for what breaks things as well, which is turned on those alone; what
 * takes in whatever is about a place may be put there all the same; and for one off on another plane, only what brings
 * it back.
 */
export function asideUsesOf(battle: Battle, fighter: Fighter): HandUse[] {
  return leisureOf(battle, fighter).uses;
}

/** A battle and one of its fighters with no fight on, and what that one may do then. */
export interface Leisure {
  /** The battle, and the fighter in it, as they are then (see {@link atLeisure}). */
  readonly at: Battle;
  readonly fresh: Fighter;
  /** What it may do (see {@link asideUsesOf}), and all there is to do of which that is some. */
  readonly uses: HandUse[];
  readonly look: LookedOver;
}

/** What a creature may do with no fight on (see {@link asideUsesOf}), with all it was found by, for more to be asked of it. */
export function leisureOf(battle: Battle, fighter: Fighter): Leisure {
  const [at, fresh] = atLeisure(battle, fighter);
  const look = lookOver(at, fresh);
  return { at, fresh, uses: usesAt(fighter, handUsesOf(at, fresh, look), look), look };
}

/** Those of all the uses of a fighter that are done with no fight on. */
function usesAt(fighter: Fighter, uses: readonly HandUse[], { behind }: LookedOver): HandUse[] {
  if (isOnAnotherPlane(fighter)) {
    return uses.filter(({ sort, key }) => sort === 'spell' && behind(key)?.cast?.spell.works?.does === 'returns');
  }
  return uses.filter((use) => {
    if (isAlwaysAside(use)) return true;
    if (use.asks === 'foe' && behind(use.key)?.cast?.spell.rams) return true;
    if (isAtFoe(use)) return false;
    if (use.sort === 'spell') return true;
    if (use.sort === 'item') return true;
    const action = use.sort === 'deed' ? behind(use.key)?.action : undefined;
    if (action?.kind === 'save' && use.asks === 'place') return true;
    if (action?.kind === 'step') return action.byTrees !== undefined;
    if (action?.kind === 'orders') return action.commands !== undefined && action.orders !== 'heed';
    return action !== undefined && (DEEDS.includes(action.kind) || (action.kind === 'save' && !!action.fail?.jars));
  });
}

/**
 * What a creature may use of the pouch its side shares with no fight on, by the names it goes by there (see
 * {@link asideUsesOf}, which looks at everything there is to do besides).
 */
export function itemsAside(battle: Battle, fighter: Fighter): ReadonlySet<string> {
  if (isOnAnotherPlane(fighter)) return new Set();
  const [at, fresh] = atLeisure(battle, fighter);
  const uses = (['action', 'bonus'] as const).flatMap((as) => fromPouch(at, fresh, as));
  const found = uses.map((use) => told(at, fresh, '', { use }, true));
  return new Set(found.filter((use) => !isAtFoe(use)).map(({ name }) => name));
}

/** Whether a use is meant for a foe, or for one just hit, or waits for one. */
function isAtFoe({ asks }: HandUse): boolean {
  return asks === 'foe' || asks === 'hit' || asks === 'poise';
}

/**
 * Whether a use is one done with no fight on as it is in one: getting on a mount, down from it and leading it or not
 * among them. All of them are offered only where they can be done.
 */
function isAlwaysAside({ sort, key }: HandUse): boolean {
  return ALWAYS_ASIDE.includes(sort) || UNCHANGED_ASIDE.includes(key);
}

/** The seconds a use of {@link asideUsesOf} takes, by its key. */
export function secondsAside(
  battle: Battle,
  fighter: Fighter,
  key: string,
  { behind }: Pick<LookedOver, 'behind'> = lookOver(...atLeisure(battle, fighter))
): number {
  if (UNCHANGED_ASIDE.includes(key) || AT_ONCE_ASIDE.some((one) => key.startsWith(`${one}/`))) return ACTION_S;
  if (key === HAND_GATHER) return GATHER_S;
  if (key === HAND_ANOINT) return ANOINT_S;
  if (key === HAND_DRESS) return fighter.unclad ?? 0;
  const use = behind(key);
  if (!use?.cast || use.standing) return use?.action.seconds ?? ACTION_S;
  return secondsToCast(use.cast.spell, use.cast.ritual);
}

/** The dice the minutes a use of {@link asideUsesOf} takes are rolled with, by its key, where they are rolled for. */
export function minutesAside(battle: Battle, fighter: Fighter, key: string): string | undefined {
  return useBehind(...atLeisure(battle, fighter), key)?.action.minutes;
}

/** What a use of {@link asideUsesOf} uses up that has a price, by its key (see `neededFor`). */
export function usedUpAside(battle: Battle, fighter: Fighter, key: string): readonly MaterialNeeded[] {
  const use = useBehind(...atLeisure(battle, fighter), key);
  if (!use?.cast || use.standing || use.action.kind !== 'spells') return [];
  return neededFor(battle, fighter, use.action, use.cast.spell).filter(({ used }) => used);
}

/** Whether a creature can cast, end or do something with no fight on as things stand. */
export function mayDoAside(battle: Battle, fighter: Fighter, order: HandOrder): boolean {
  const use = asideUsesOf(battle, fighter).find(({ key, isReady }) => isReady && key === order.key);
  if (!use) return false;
  if (!isAlwaysAside(use)) return leisurely(battle, fighter, () => mayDo(battle, fighter, order));
  return use.asks !== 'place' || (order.at !== undefined && takenBy(battle, fighter, order.key, order.at) !== null);
}

/**
 * Has a creature cast, end or do something with no fight on, walking up to whom it is turned on where that is asked
 * too, or null where it cannot as things stand. What takes longer than an action to cast has its caster let go of
 * whatever else it concentrated on.
 */
export function doAside(battle: Battle, fighter: Fighter, order: HandOrder, draw: Draw): Beat[] | null {
  if (!mayDoAside(battle, fighter, order)) return null;
  const { holding } = fighter;
  const isLong = secondsAside(battle, fighter, order.key) >= LONG_CASTING_S;
  return leisurely(battle, fighter, () => {
    const beats = doByHand(battle, fighter, order, draw);
    const isOver = beats && isLong && holding !== undefined && fighter.holding === holding;
    return isOver ? [...beats, ...letDown(battle, fighter, draw)] : beats;
  });
}

/**
 * Does something with everybody as they are with no fight on: all the time it wants before the one who does it, and
 * nobody it means harm on their guard to break it off. All of that is as it was again afterwards.
 */
function leisurely<T>(battle: Battle, fighter: Fighter, run: () => T): T {
  const { turn, leisure } = battle;
  const { spent } = fighter;
  const wasOff = isElsewhere(fighter);
  const unready = battle.fighters.filter((one) => one.side !== fighter.side && !one.reacted);
  for (const one of unready) one.reacted = true;
  battle.leisure = true;
  battle.turn = fighter.id;
  fighter.spent = unhurried();
  if (wasOff) fighter.gone = undefined;
  try {
    return run();
  } finally {
    if (wasOff && (fighter.effects.some(isAwayForGood) || isInJar(fighter))) fighter.gone = true;
    for (const one of unready) one.reacted = undefined;
    battle.leisure = leisure;
    battle.turn = turn;
    fighter.spent = spent;
  }
}

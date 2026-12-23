import { answered, react } from '@axe/domain/rules5e/answering';
import type { AskOption } from '@axe/domain/rules5e/asking';
import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, Poised, PoisedFor } from '@axe/domain/rules5e/battle';
import { canAct, canReact, fighterOf, foesOf, isUp, POISED_FOR, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, wayTo } from '@axe/domain/rules5e/battle-ground';
import type { Aim } from '@axe/domain/rules5e/blows';
import { areaOfSpell, castHeld, caughtIn, mayShare, scaled } from '@axe/domain/rules5e/blows';
import { isCloud } from '@axe/domain/rules5e/cloud-forms';
import { canSee, isHeldBack, speedOf, stopHolding } from '@axe/domain/rules5e/conditions';
import {
  type Found,
  foundBy,
  foundIn,
  type HandOrder,
  type HandUse,
  isMeant,
  leapsChosen,
  likeliestPlaces,
  mayBePutAt,
  mayDo,
  outlook,
  reaches,
  type Taken,
  told,
} from '@axe/domain/rules5e/hand';
import { pouchNameOf } from '@axe/domain/rules5e/item-names';
import { payFor } from '@axe/domain/rules5e/leisurely';
import { spendOn } from '@axe/domain/rules5e/magic-devices';
import { takeOutOfPouch } from '@axe/domain/rules5e/magic-items';
import { overchannelsHeld, wearOut } from '@axe/domain/rules5e/overchannel';
import { caughtOver } from '@axe/domain/rules5e/places';
import type { EffectArea, PlainAction, SaveAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { readsScroll } from '@axe/domain/rules5e/scroll-reading';
import { askingOf, mayAsk } from '@axe/domain/rules5e/telling';
import { doPlain, isOffHand, PLAIN_NAMES } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';

/**
 * What the key begins with by which a hand has a fighter get ready to do something later with its reaction: what it
 * waits for and the key of what it does then come after it, each behind a slash.
 */
export const HAND_POISE = 'poise';
/** What moving goes by among what a fighter may get ready to do. */
export const POISED_MOVE = 'go';
/** The English name of the action that takes. */
export const READY = 'Ready';
const MOVE = 'Move';

/** What anybody may do with an action that comes to nothing in the turn of another, being for the feet of its own. */
const FOR_OWN_TURN: readonly PlainAction[] = ['dash', 'slip'];
/** What anybody may do for a friend once that has come to need it, whoever needs it yet. */
const FOR_LATER: readonly PlainAction[] = ['aid', 'rouse', 'free', 'tend'];
/** The spells turned on a place for something else than those about it, which it is chosen for as they are cast. */
const PUT_AHEAD: readonly string[] = ['step', 'passage', 'light', 'wall', 'shell', 'unmake', 'summon'];

/** Whether a fighter may spend its action on getting ready now: one with a reaction left to do it with. */
export function mayPoise(fighter: Fighter): boolean {
  const { action, pledged } = fighter.spent;
  const isFree = canAct(fighter) && canReact(fighter) && !action && !pledged;
  return isFree && !isCloud(fighter) && !isHeldBack(fighter, 'action');
}

/**
 * Everything a fighter may get ready to do, as a hand is offered it: one attack, a spell cast with an action, whatever
 * else it does with one, or a move of up to its speed. Attacks of several blows are not among it, as those are for its
 * own turn alone. What is put somewhere for itself is put as it gets ready, and asks for that (see {@link isPutAhead}).
 */
export function poisesOf(battle: Battle, fighter: Fighter): HandUse[] {
  if (!mayPoise(fighter)) return [];
  const uses = [...poisableIn(battle, fighter)].map(([key, found]): HandUse => {
    const { picks: _, carries: __, pooled: ___, ...use } = told(battle, fighter, key, found, true);
    return isPutAhead(found, use) ? { ...use, times: 1 } : { ...use, asks: 'poise', most: 1, times: 1 };
  });
  const move = { key: POISED_MOVE, as: 'action', sort: 'plain', name: MOVE, asks: 'place', most: 1, times: 1 } as const;
  return speedOf(battle, fighter) > 0 ? [...uses, { ...move, isReady: true }] : uses;
}

/** Where a fighter may get ready to move to: anywhere its speed takes it as things stand. */
export function poisedCells(battle: Battle, fighter: Fighter): number[] {
  const reach = reachFor(battle, fighter, speedOf(battle, fighter), 0, true);
  return [...reach.feet.keys()].filter((cell) => cell !== fighter.at && reach.stops(cell));
}

/** Where a fighter that gets ready to move is to go, turned on a cell: there, or nowhere where it may not (see `poisedCells`). */
export function poisedToward(battle: Battle, fighter: Fighter, at: number): Taken | null {
  return poisedCells(battle, fighter).includes(at) ? { cells: [at], caught: [] } : null;
}

/** Whether what a fighter gets ready to do is a spell turned on a place rather than on anybody, chosen beforehand. */
function isPutAhead({ use }: Found, { asks }: Pick<HandUse, 'asks'>): boolean {
  const isPlace = asks === 'place' || asks === 'places' || asks === 'wall';
  return isPlace && use?.cast !== undefined && PUT_AHEAD.includes(use.cast.spell.kind);
}

function poisableIn(battle: Battle, fighter: Fighter): Map<string, Found> {
  const found = [...foundIn(battle, fighter)].map(([key, { use, plain, at }]) => [key, { use, plain, at }] as const);
  const later = FOR_LATER.map((plain) => [keyForLater(plain), { plain }] as const);
  return new Map<string, Found>([...found.filter(([, one]) => isPoisable(one)), ...later]);
}

const keyForLater = (plain: PlainAction): string => `action/plain/${plain}`;

/** What a key stands for of what a fighter may get ready to do, whether or not there is anybody to do it for yet. */
function poisedBy(battle: Battle, fighter: Fighter, key: string): Found | undefined {
  const later = FOR_LATER.find((plain) => keyForLater(plain) === key);
  return later ? { plain: later } : foundBy(battle, fighter, key);
}

function isPoisable({ use, plain }: Found): boolean {
  if (plain) return !FOR_OWN_TURN.includes(plain);
  if (!use || use.as !== 'action' || use.pending || use.standing) return false;
  const { action, cast } = use;
  if (cast) return cast.spell.cast === 'action';
  if (action.kind === 'attack') return !action.stepOnly && !isOffHand(action);
  if (action.kind === 'save') return !action.keg && !action.onto;
  return action.kind === 'heal' || (action.kind === 'gives' && !action.still);
}

/**
 * Has a fighter spend its action on getting ready, as a hand asks for it, or null where it cannot (see `HAND_POISE`).
 * A spell is cast there and then, with all that takes, and its magic held by concentrating on it till it is let go; one
 * turned on a place has that chosen for it as well.
 */
export function poise(battle: Battle, fighter: Fighter, order: HandOrder, draw: Draw): Beat[] | null {
  const { key, at, wall, points, asked } = order;
  const [, on, ...rest] = key.split('/');
  const what = rest.join('/');
  if (!isPoisedFor(on) || !mayPoise(fighter)) return null;
  if (what === POISED_MOVE) {
    return at === undefined || !poisedToward(battle, fighter, at)
      ? null
      : getReady(battle, fighter, { on, to: at }, draw);
  }
  const { use, plain, at: skill } = poisedBy(battle, fighter, what) ?? {};
  if (!isPoisable({ use, plain })) return null;
  const asking = use?.cast && askingOf(use.cast.spell);
  if (asking && !(asked && mayAsk(asking, asked))) return null;
  const isPut = isPutAhead({ use }, told(battle, fighter, what, { use, plain }, true));
  if (isPut && !mayDo(battle, fighter, { ...order, key: what, to: undefined })) return null;
  const said = {
    ...(asking ? { asked } : {}),
    ...(skill === undefined ? {} : { skill }),
    ...(isPut ? { put: { at, wall, points } } : {}),
  };
  return getReady(battle, fighter, { on, use, plain, ...said }, draw);
}

function isPoisedFor(on: string): on is PoisedFor {
  return (POISED_FOR as readonly string[]).includes(on);
}

function getReady(battle: Battle, fighter: Fighter, wanted: Poised, draw: Draw): Beat[] {
  const { use } = wanted;
  fighter.spent.action = true;
  fighter.spent.onFoot = undefined;
  const beats: Beat[] = [{ is: 'poise', who: fighter.id, on: wanted.on, name: nameOf(wanted), ...slotOf(wanted) }];
  let poised = wanted;
  let worn: Beat[] = [];
  if (use?.cast && !use.cast.spell.notSpell) {
    if (use.action.pouch && !takeOutOfPouch(battle, pouchNameOf(use.action), use.cast?.charges)) return beats;
    payFor(battle, fighter, use.action, use.cast.spell);
    if (use.action.kind === 'spells') beats.push(...spendOn(battle, fighter, use, draw));
    const read = readsScroll(battle, fighter, use, draw);
    const held = read.comesOff ? castHeld(battle, fighter, use.cast, draw) : { beats: [], isHeld: false };
    beats.push(...read.beats, ...held.beats);
    if (!held.isHeld) return [...beats, ...answered(battle, beats, draw)];
    const most = overchannelsHeld(battle, fighter, use.cast);
    poised = { ...wanted, use: { ...use, released: true, ...(most ? { most } : {}) } };
    fighter.poised = poised;
    if (most) worn = wearOut(battle, fighter, use.cast, draw);
    if (!fighter.poised) return [...beats, ...worn, ...answered(battle, beats, draw)];
  }
  fighter.poised = { ...poised, near: nearFor(battle, fighter, poised).map(({ id }) => id) };
  return [...beats, ...worn, ...answered(battle, beats, draw)];
}

function nameOf({ use, plain }: Poised): string {
  return use?.cast?.spell.id ?? use?.action.name ?? (plain ? PLAIN_NAMES[plain] : MOVE);
}

function slotOf({ use }: Poised): { spell?: string; slot?: number } {
  const { cast } = use ?? {};
  return cast ? { spell: cast.spell.id, ...(cast.slot ? { slot: cast.slot } : {}) } : {};
}

/** Lets what a fighter was ready for go as its turn begins, nothing having come of it: a spell it held is lost. */
export function letLapse(battle: Battle, fighter: Fighter): Beat[] {
  const { poised } = fighter;
  fighter.poised = undefined;
  return poised?.use?.released ? stopHolding(battle, fighter) : [];
}

/**
 * Has those ready for an enemy that comes near do what they are ready to do at each that has come to be so since they
 * were last looked at, or let it by: in reach of what they do, or beside them where that is no matter of reach. In
 * their own turn it is they who come near, which sets nothing off.
 */
export function comeNear(battle: Battle, draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) => {
    const { poised } = one;
    if (poised?.on !== 'near') return [];
    const near = nearFor(battle, one, poised);
    const came = near.filter(({ id }) => !poised.near?.includes(id));
    poised.near = near.map(({ id }) => id);
    return battle.turn === one.id ? [] : came.flatMap((foe) => goOff(battle, one, foe, draw));
  });
}

/** Has those ready for an enemy to attack, or to cast a spell, do what they are ready to do as one did, or let it by. */
export function heedDone(battle: Battle, foe: Fighter, on: PoisedFor, draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) =>
    one.poised?.on === on && one.side !== foe.side ? goOff(battle, one, foe, draw) : []
  );
}

/** Has those ready for a friend to attack do what they are ready to do as one did at somebody, or let it by. */
export function heedFriend(battle: Battle, friend: Fighter, struck: Fighter | undefined, draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) =>
    one.poised?.on === 'friend' && one !== friend && one.side === friend.side
      ? goOff(battle, one, friend, draw, struck)
      : []
  );
}

/** Has those ready for a friend to go down do what they are ready to do as one does, at it where that can be. */
export function heedFallen(battle: Battle, fallen: Fighter, draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) =>
    one.poised?.on === 'falls' && one !== fallen && one.side === fallen.side ? goOff(battle, one, fallen, draw) : []
  );
}

/** The enemies near enough for what a fighter is ready to do. */
function nearFor(battle: Battle, fighter: Fighter, poised: Poised): Fighter[] {
  return foesOf(battle, fighter).filter((foe) => {
    if (!isUp(foe) || !canSee(battle, fighter, foe)) return false;
    const ways = waysOf(battle, fighter, poised, foe);
    if (ways.some(({ who }) => who !== undefined && fighterOf(battle, who)?.side !== fighter.side)) {
      return ways.some(({ who }) => who === foe.id);
    }
    const isCaught = ways.some(({ caught }) => caught !== undefined);
    if (isCaught) return ways.some(({ caught }) => caught?.includes(foe.id));
    return ways.length > 0 && feetBetween(battle.ground.grid, fighter, foe) <= FEET_A_CELL;
  });
}

/** One way what a fighter is ready to do may be done: at whom, and how it is aimed then. */
interface Way {
  readonly id: string;
  readonly who?: string;
  /** Those its area takes in, where it goes out from the fighter itself. */
  readonly caught?: readonly string[];
  readonly aim: Aim;
}

/** Every way what a fighter is ready to do may be done as things stand, at whoever set it off first of all. */
function waysOf(battle: Battle, fighter: Fighter, { use, plain, skill, put, to }: Poised, foe: Fighter): Way[] {
  if (to !== undefined) return speedOf(battle, fighter) > 0 ? [{ id: POISED_MOVE, aim: {} }] : [];
  if (put) {
    const { points, ...where } = put;
    return [{ id: fighter.id, aim: { ...where, ...(points ? { points: [...points] } : {}) } }];
  }
  const found = { use, plain, at: skill };
  const { asks, most } = told(battle, fighter, '', found, true);
  if (asks === 'nothing') return [{ id: fighter.id, aim: { targets: [fighter.id] } }];
  const away = (one: Fighter): number => (one === foe ? -1 : feetBetween(battle.ground.grid, fighter, one));
  const others = [...battle.fighters].sort((a, b) => away(a) - away(b));
  if (asks === 'around' || asks === 'place') {
    const foes = others.filter((one) => one.side !== fighter.side && isUp(one));
    const takes = (at: number): Fighter[] => foes.filter((one) => use && isCaughtBy(battle, fighter, use, at, one));
    if (asks === 'around') {
      const caught = takes(fighter.at).map(({ id }) => id);
      return caught.length > 0 ? [{ id: fighter.id, caught, aim: { at: fighter.at } }] : [];
    }
    return foes.filter((one) => takes(one.at).includes(one)).map(({ id, at }) => ({ id, who: id, aim: { at } }));
  }
  if (asks === 'places') {
    const points = use ? likeliestPlaces(battle, fighter, use) : [];
    const area = use?.cast && areaOfSpell(use.cast.spell, use.cast.level);
    if (!use?.cast || !area || points.length < 1) return [];
    const { caught } = caughtOver(battle, fighter, area, points, use.cast.spell, false);
    return [{ id: fighter.id, caught: caught.map(({ id }) => id), aim: { points } }];
  }
  const meant = others.filter(
    (one) => isMeant(battle, fighter, found, asks, one) && reaches(battle, fighter, found, one)
  );
  const isShared =
    asks === 'ally' ||
    (use?.cast ? scaled(fighter, use.cast).targets : use?.action.kind === 'save' ? (use.action.targets ?? 1) : 1) > 1;
  return meant.map((one) => {
    const more = meant.filter((each) => each !== one && mayShare(battle, use?.cast?.spell, one, each));
    const targets = [one, ...more.slice(0, isShared ? most - 1 : 0)].map(({ id }) => id);
    return {
      id: one.id,
      who: one.id,
      aim: { targets: [...targets, ...(use ? leapsChosen(battle, fighter, use, targets) : [])] },
    };
  });
}

/** Whether the area of a use put at a cell takes somebody in, and may be put there. */
function isCaughtBy(
  battle: Battle,
  fighter: Fighter,
  use: NonNullable<Found['use']>,
  at: number,
  one: Fighter
): boolean {
  const { action, cast } = use;
  const area: EffectArea | undefined = cast
    ? areaOfSpell(cast.spell, cast.level)
    : action.kind === 'save' && action.area
      ? { ...action.area, range: action.area.range ?? 0 }
      : undefined;
  if (!area || !mayBePutAt(battle, fighter, use, area, at)) return false;
  const asked = cast ? (['sleep', 'zone'].includes(cast.spell.kind) ? {} : cast.spell) : (action as SaveAsked);
  return caughtIn(battle, fighter, area, at, asked, false).caught.includes(one);
}

/**
 * Has a fighter do what it is ready to do with its reaction, now that somebody did what it waited for, or let that by
 * and stay ready. One left to itself does it, and `at` whoever set it off, or was struck by them, where that can be.
 */
function goOff(battle: Battle, fighter: Fighter, by: Fighter, draw: Draw, at = by): Beat[] {
  const { poised } = fighter;
  if (!poised || !canReact(fighter) || !canSee(battle, fighter, by)) return [];
  const ways = waysOf(battle, fighter, poised, at);
  if (ways.length < 1) return [];
  const name = nameOf(poised);
  const options = ways.map(({ id, who }): AskOption => ({ id, name, ...(who ? { who } : {}), reaction: true }));
  const pick = decide(battle, fighter, { is: 'poised', who: by.id, name }, options, () =>
    likeliestOf(battle, fighter, poised, ways, at)
  );
  const way = ways.find(({ id }) => id === pick);
  if (!way) return [];
  fighter.poised = undefined;
  takeReaction(fighter);
  return doPoised(battle, fighter, poised, way.aim, draw);
}

/** Which way one left to itself does what it was ready for: at whoever set it off, or where that does the most. */
function likeliestOf(battle: Battle, fighter: Fighter, poised: Poised, ways: readonly Way[], foe: Fighter): string {
  if (ways.some(({ who }) => who === foe.id)) return foe.id;
  const worthOf = ({ who }: Way): number => {
    const target = who === undefined ? undefined : fighterOf(battle, who);
    return target ? outlook(battle, fighter, { ...poised, at: poised.skill }, target).amount : 0;
  };
  return [...ways].sort((a, b) => worthOf(b) - worthOf(a))[0].id;
}

function doPoised(battle: Battle, fighter: Fighter, poised: Poised, aim: Aim, draw: Draw): Beat[] {
  const { use, plain, skill, to, asked } = poised;
  if (to !== undefined) return moveToward(battle, fighter, to, draw);
  if (plain) return doPlain(battle, fighter, plain, 'reaction', draw, aim.targets?.[0], skill);
  if (!use) return [];
  if (use.released) fighter.holding = undefined;
  return react(battle, fighter, use, asked ? { ...aim, asked } : aim, draw);
}

/** Moves a fighter up to its speed toward a cell, as near to it as it gets with things as they stand. */
function moveToward(battle: Battle, fighter: Fighter, to: number, draw: Draw): Beat[] {
  const feet = speedOf(battle, fighter);
  const reach = reachFor(battle, fighter, feet, 0, true);
  const off = (at: number): number =>
    feetBetween(battle.ground.grid, { at, span: fighter.span }, { at: to, span: fighter.span });
  let best = fighter.at;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!reach.stops(cell)) continue;
    const nearer = off(cell) - off(best) || reach.feet[cell] - reach.feet[best];
    if (nearer < 0) best = cell;
  }
  fighter.spent.slipped = undefined;
  return best === fighter.at ? [] : walk(battle, fighter, wayTo(reach, best), feet, draw);
}

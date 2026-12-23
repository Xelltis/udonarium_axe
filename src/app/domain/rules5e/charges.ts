import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp, othersAbout, spellLeft } from '@axe/domain/rules5e/battle';
import {
  cellsAlong,
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintFor,
  GROUND,
  groundIs,
  hasLine,
} from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { Bent } from '@axe/domain/rules5e/bending';
import { areaOfSpell, castSpell, caughtIn, type SpellCast } from '@axe/domain/rules5e/blows';
import { worthOfGoingOff } from '@axe/domain/rules5e/charge-worth';
import { canSee } from '@axe/domain/rules5e/conditions';
import { hasHands } from '@axe/domain/rules5e/grappling';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { ChargeDeed, SmallAction, Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, moreDice } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { letDown } from '@axe/domain/rules5e/standing-settle';

/** What each thing done with something that goes off later goes by, as no book has a name for it. */
const NAME_OF: Readonly<Record<ChargeDeed['does'], HouseName>> = {
  touch: 'touch-bead',
  throw: 'throw-globe',
  give: 'give-globe',
  down: 'lay-globe-down',
  take: 'take-globe-up',
};

/** Whether what a spell left is something to go off later. */
export function isCharged(one: StandingSpell): boolean {
  return one.charge !== undefined;
}

/**
 * The cell what a spell left to go off later is at: where it was put, or where whoever has it stands; nothing for one
 * whose holder is nowhere on the board.
 */
export function placeOfCharge(battle: Battle, { carried, centre }: StandingSpell): number | undefined {
  if (carried === undefined) return centre;
  const holder = fighterOf(battle, carried);
  return holder && !holder.gone ? holder.at : undefined;
}

/**
 * Has a spell put down what goes off later at a cell, or into its caster's hand. What is held in the hand is no spell
 * kept up any more, and nothing ends it but its own going off.
 */
export function layCharge(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  left: StandingSpell,
  at: number,
  bends: readonly Bent[] | undefined
): Beat[] {
  const charge = bends?.length ? { bends } : {};
  if (!spell.charge?.inHand) {
    battle.standing.push({ ...left, ...placedAt(at), charge });
    return [];
  }
  battle.standing.push({ ...left, carried: caster.id, forGood: true, charge });
  return [{ is: 'charge', who: caster.id, spell: spell.id, does: 'kept' }];
}

/** Where something put down is, on one cell of the board and in nobody's hand. */
function placedAt(at: number): Pick<StandingSpell, 'cells' | 'centre' | 'carried'> {
  return { cells: [at], centre: at, carried: undefined };
}

/**
 * The casting what a spell left goes off as: the spell with nothing of it to wait for any more, its harm grown by each
 * turn it has waited, at the level, the difficulty and the bends it was cast with.
 */
export function castOfCharge(battle: Battle, left: StandingSpell): SpellCast | undefined {
  const spell = spellLeft(battle.spellOf, left);
  if (!spell?.charge) return undefined;
  const { charge, concentration: _held, ...rest } = spell;
  const { grown = 0, bends } = left.charge ?? {};
  const [first, ...others] = spell.fail?.damage ?? [];
  const damage =
    first && charge.grows ? [{ ...first, dice: moreDice(first.dice, charge.grows, grown) }, ...others] : undefined;
  const { level, dc, bonus, plus } = left;
  return {
    spell: { ...rest, lasts: 0, ...(damage ? { fail: { ...spell.fail, damage } } : {}) },
    known: { spell: spell.id },
    isLate: true,
    level,
    dc,
    bonus,
    plus,
    ...(bends ? { bends } : {}),
  };
}

/** Has what a spell left go off where it is, as the spell it is of does to all it comes over there. */
function goOff(battle: Battle, left: StandingSpell, draw: Draw): Beat[] {
  const caster = fighterOf(battle, left.from);
  const cast = castOfCharge(battle, left);
  const at = placeOfCharge(battle, left);
  if (!caster || !cast || at === undefined) return [];
  const { name, text } = cast.spell;
  const use = { as: 'action' as const, action: { kind: 'text' as const, name, text }, cast, released: true };
  return castSpell(battle, caster, { ...use, bursts: true }, { at }, draw);
}

/**
 * Has all go off that is to now: what spells that have ended left to (see `Battle.bursting`), one after another, and
 * whatever the ending of others that comes of that leaves. Before that, whoever has such a thing in hand and holds
 * nothing any more lets it fall where it is.
 */
export function goOffAll(battle: Battle, draw: Draw): Beat[] {
  const beats = letFallFromHands(battle);
  while (battle.bursting?.length) {
    const [first, ...rest] = battle.bursting;
    battle.bursting = rest.length > 0 ? rest : undefined;
    beats.push(...goOff(battle, first, draw));
  }
  return beats;
}

/** Has whoever is down, or no more, let what it has in hand to go off later fall, which does not set that off. */
function letFallFromHands(battle: Battle): Beat[] {
  return battle.standing.filter(isCharged).flatMap((left): Beat[] => {
    const holder = left.carried === undefined ? undefined : fighterOf(battle, left.carried);
    if (!holder || holder.gone || isUp(holder)) return [];
    Object.assign(left, placedAt(holder.at));
    return [{ is: 'charge', who: holder.id, spell: left.spell, does: 'falls' }];
  });
}

/** Counts a turn of somebody's that has ended with what their spells left still there, which it grows by. */
export function growCharges(battle: Battle, who: string): void {
  for (const { from, charge } of battle.standing) if (charge && from === who) charge.grown = (charge.grown ?? 0) + 1;
}

/** Those what a spell left would come over, were it to go off now. */
export function caughtByCharge(battle: Battle, left: StandingSpell): Fighter[] {
  const caster = fighterOf(battle, left.from);
  const cast = castOfCharge(battle, left);
  const at = placeOfCharge(battle, left);
  const area = cast && areaOfSpell(cast.spell, cast.level);
  return caster && area && at !== undefined ? caughtIn(battle, caster, area, at, cast.spell, false).caught : [];
}

/** The cells what a spell left would come over, were it to go off now. */
export function cellsOfCharge(battle: Battle, left: StandingSpell): readonly number[] {
  const caster = fighterOf(battle, left.from);
  const cast = castOfCharge(battle, left);
  const at = placeOfCharge(battle, left);
  const area = cast && areaOfSpell(cast.spell, cast.level);
  return caster && area && at !== undefined ? cellsOfArea(battle.ground, area, caster, at) : [];
}

/**
 * Asks each caster that keeps up a spell that goes off as it ends, once a turn is over, whether it is to end now, as
 * its caster may have it do at any time: after each of the caster's own turns, and after those of others only where it
 * would come over others by then than as it was asked last. One left to itself has it go off as soon as that is worth
 * more than it costs.
 */
export function askToEnd(battle: Battle, turn: string, draw: Draw): Beat[] {
  return battle.standing.filter(isCharged).flatMap((left) => {
    const caster = fighterOf(battle, left.from);
    const spell = battle.spellOf(left.spell);
    if (!left.held || !left.charge || !caster || !spell) return [];
    const caught = caughtByCharge(battle, left);
    const those = caught.map(({ id }) => id).join('/');
    const isAsked = left.charge.asked === those && turn !== caster.id;
    left.charge.asked = those;
    if (isAsked || !caught.some(({ side }) => side !== caster.side)) return [];
    const about = { is: 'bursts' as const, who: caster.id, name: spell.name };
    const isWorth = (): boolean => worthOfGoingOff(battle, caster, left) > 0;
    return decides(battle, caster, about, { id: spell.id, name: spell.name }, isWorth)
      ? letDown(battle, caster, draw)
      : [];
  });
}

/**
 * What a fighter may do with what goes off later, at no cost, as it may handle one thing in its turn, or with its
 * action: touch one that hangs within reach, which it may throw then, or do something with one that comes in the hand,
 * where it has hands: throw the one it has, which always takes its action, hand that on, set it down, or take up one
 * its side has beside it.
 */
export function chargeDeeds(battle: Battle, fighter: Fighter, as: 'action' | 'free'): SmallAction[] {
  if (!battle.standing.some(isCharged)) return [];
  const handles = fighter.spent.handled === true ? 'action' : 'free';
  const deeds = battle.standing.filter(isCharged).flatMap((left): SmallAction[] => {
    const { throws = 0 } = spellLeft(battle.spellOf, left)?.charge ?? {};
    const deed = (does: ChargeDeed['does'], more: Partial<SmallAction> = {}): SmallAction => ({
      kind: 'charge',
      name: NAME_OF[does],
      text: '',
      ...(as === 'free' ? { free: true } : {}),
      ...more,
      charge: { spell: left.spell, from: left.from, does },
    });
    return waysToHandle(battle, fighter, left)
      .filter((does) => as === (does === 'throw' ? 'action' : handles))
      .map((does) => {
        if (does === 'give') return deed(does, { range: FEET_A_CELL, on: 'others' });
        return does === 'touch' || does === 'throw' ? deed(does, { distance: throws }) : deed(does);
      });
  });
  return deeds.filter(({ name }, nth) => deeds.findIndex((one) => one.name === name) === nth);
}

/** What a fighter may do with something a spell left to go off later, from where the two of them are. */
function waysToHandle(battle: Battle, fighter: Fighter, left: StandingSpell): ChargeDeed['does'][] {
  const charge = spellLeft(battle.spellOf, left)?.charge;
  if (left.carried === fighter.id) return hasHands(battle, fighter) ? ['throw', 'give', 'down'] : ['down'];
  if (!charge || left.carried !== undefined || left.centre === undefined) return [];
  const spot: Footing = { at: left.centre, span: 1 };
  const { ground } = battle;
  if (feetBetween(ground.grid, fighter, spot) > FEET_A_CELL || !hasLine(ground, fighter, spot)) return [];
  if (charge.touched) return ['touch'];
  const isOurs = fighterOf(battle, left.from)?.side === fighter.side;
  return isOurs && hasHands(battle, fighter) ? ['take'] : [];
}

/** What a spell left that something is done with by a fighter, where it may be done now. */
export function chargeFor(
  battle: Battle,
  fighter: Fighter,
  { spell, from, does }: ChargeDeed
): StandingSpell | undefined {
  return battle.standing.find(
    (one) =>
      isCharged(one) && one.spell === spell && one.from === from && waysToHandle(battle, fighter, one).includes(does)
  );
}

/** Where something thrown comes to, and whether it struck something there. */
export interface Flight {
  readonly at: number;
  readonly strikes: boolean;
}

/**
 * The way something thrown at a cell goes: straight there, till it comes into the space of a creature or against
 * something solid. It goes past those higher up or lower down than whoever throws it, but for one it is thrown at.
 * `isThere` tells whom there may be in its way at all, which is everybody where nothing is said.
 */
export function flightOf(
  battle: Battle,
  thrower: Fighter,
  to: number,
  isThere: (other: Fighter) => boolean = () => true
): Flight {
  const { ground } = battle;
  const { grid } = ground;
  const cellsOf = (one: Fighter): number[] => footprintFor(grid, thrower, one);
  const own = new Set(cellsOf(thrower));
  const others = othersAbout(battle, thrower).filter(isThere);
  const isStruck = (cell: number): boolean =>
    others.some((one) => {
      const isLevel = (one.up ?? 0) === (thrower.up ?? 0) || cellsOf(one).includes(to);
      return isLevel && cellsOf(one).includes(cell);
    });
  let last = thrower.at;
  for (const cell of cellsAlong(grid, thrower, { at: to, span: 1 })) {
    if (cell === last || own.has(cell)) continue;
    const isShut = groundIs(ground, cell, GROUND.solid | GROUND.door);
    if (isShut || !hasLine(ground, thrower, { at: cell, span: 1 })) return { at: last, strikes: true };
    if (isStruck(cell)) return { at: cell, strikes: true };
    last = cell;
  }
  return { at: last, strikes: false };
}

/** The way something thrown at a cell goes as whoever throws it takes it to: with nobody in it that one does not see. */
export function flightMeantBy(battle: Battle, thrower: Fighter, to: number): Flight {
  return flightOf(battle, thrower, to, (one) => one.side === thrower.side || canSee(battle, thrower, one));
}

/**
 * Whether a fighter may throw something at a cell with something it does (see {@link chargeDeeds}): as far as it is
 * thrown at the most, and at what it gets to or strikes there as far as that one sees, a wall among that. What is
 * touched where it hangs may be left there.
 */
export function mayThrowTo(
  battle: Battle,
  fighter: Fighter,
  { charge, distance = 0 }: SmallAction,
  to: number
): boolean {
  const { ground } = battle;
  const left = charge && chargeFor(battle, fighter, charge);
  if (!left || to < 0 || to >= ground.cells.length) return false;
  if (charge.does === 'touch' && to === left.centre) return true;
  const spot: Footing = { at: to, span: 1 };
  if (feetBetween(ground.grid, fighter, spot) > distance) return false;
  const { at, strikes } = flightMeantBy(battle, fighter, to);
  return at === to || (strikes && isBeside(battle, at, to) && groundIs(ground, to, GROUND.solid | GROUND.door));
}

/**
 * What something thrown at a cell comes over: where it gets to, and all it does over there where it goes off as it
 * strikes something; nothing where it may not be thrown there.
 */
export function blastOfThrow(
  battle: Battle,
  fighter: Fighter,
  action: SmallAction,
  to: number
): { readonly cells: readonly number[]; readonly caught: readonly Fighter[] } | null {
  const left = action.charge && chargeFor(battle, fighter, action.charge);
  if (!left || !mayThrowTo(battle, fighter, action, to)) return null;
  const isKept = action.charge?.does === 'touch' && to === left.centre;
  const { at, strikes } = isKept ? { at: to, strikes: false } : flightMeantBy(battle, fighter, to);
  if (!strikes && action.charge?.does !== 'throw') return { cells: [at], caught: [] };
  const there = { ...left, ...placedAt(at) };
  return { cells: cellsOfCharge(battle, there), caught: caughtByCharge(battle, there) };
}

function isBeside({ ground: { grid } }: Battle, at: number, to: number): boolean {
  return feetBetween(grid, { at, span: 1 }, { at: to, span: 1 }) <= FEET_A_CELL;
}

/** Whether a fighter may hand what it has to another: one of its own side beside it, that has hands to take it. */
export function mayHandTo(battle: Battle, fighter: Fighter, target: Fighter): boolean {
  const isNear = feetBetween(battle.ground.grid, fighter, target) <= FEET_A_CELL;
  return target !== fighter && target.side === fighter.side && isUp(target) && isNear && hasHands(battle, target);
}

/**
 * Has a fighter do something with what a spell left to go off later. One that touches it rolls its save, and has it go
 * off there where that fails, its spell being over; else it is thrown where the fighter means it to go, and goes off as
 * it strikes something there. What is thrown out of the hand goes off wherever it comes down.
 */
export function handleCharge(
  battle: Battle,
  fighter: Fighter,
  { charge, free }: SmallAction,
  { at, target }: { readonly at?: number; readonly target?: Fighter },
  draw: Draw
): Beat[] {
  const left = charge && chargeFor(battle, fighter, charge);
  if (!charge || !left) return [];
  if (free) fighter.spent.handled = true;
  const told = (does: Extract<Beat, { is: 'charge' }>['does'], to?: Fighter): Beat => {
    return { is: 'charge', who: fighter.id, spell: left.spell, does, ...(to ? { to: to.id } : {}) };
  };
  switch (charge.does) {
    case 'touch':
      return touch(battle, fighter, left, at, draw);
    case 'throw':
      if (at === undefined) return [];
      Object.assign(left, placedAt(flightOf(battle, fighter, at).at));
      return [told('thrown'), ...setOff(battle, left)];
    case 'give':
      if (!target || !mayHandTo(battle, fighter, target)) return [];
      left.carried = target.id;
      return [told('given', target)];
    case 'down':
      Object.assign(left, placedAt(fighter.at));
      return [told('down')];
    case 'take':
      Object.assign(left, { cells: undefined, centre: undefined, carried: fighter.id });
      return [told('taken')];
  }
}

function touch(battle: Battle, fighter: Fighter, left: StandingSpell, to: number | undefined, draw: Draw): Beat[] {
  const { from, spell, dc } = left;
  const ability = spellLeft(battle.spellOf, left)?.charge?.touched ?? 'dex';
  const save = rollSave(battle, fighter, ability, dc, { name: spell, by: from, spell: true }, draw);
  if (!save.made) return [save.beat, ...setOff(battle, left)];
  if (to === undefined || to === left.centre) return [save.beat];
  const { at, strikes } = flightOf(battle, fighter, to);
  Object.assign(left, placedAt(at));
  const thrown: Beat = { is: 'charge', who: fighter.id, spell, does: 'thrown' };
  return [save.beat, thrown, ...(strikes ? setOff(battle, left) : [])];
}

/** Ends the spell that left something to go off, which has it go off as all settles (see {@link goOffAll}). */
function setOff(battle: Battle, left: StandingSpell): Beat[] {
  if (!left.forGood) return endSpell(battle, left.from, left.spell, left);
  battle.standing = battle.standing.filter((one) => one !== left);
  battle.bursting = [...(battle.bursting ?? []), left];
  return [];
}

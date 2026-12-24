import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { othersAbout } from '@axe/domain/rules5e/battle';
import { footprintOf, GROUND, groundIs, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { pushTo } from '@axe/domain/rules5e/harm';
import {
  bringHand,
  flownFrom,
  type FlownTo,
  followWithHands,
  handReachOf,
  handSpaceOf,
  type HandSpot,
  heldByHandOf,
  letHandsGo,
  putHand,
} from '@axe/domain/rules5e/made-hands';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { isStruckThing, type StruckThing } from '@axe/domain/rules5e/struck-things';

/** What a hand a spell makes is had do something to: a creature or a thing, or the cell it is put at. */
export interface HandAim {
  readonly one?: Fighter | StruckThing;
  readonly at?: number;
}

/**
 * Where a hand a spell makes, or has made and left `standing`, goes to do what the way it is cast says: beside what it
 * strikes, pushes or takes hold of; between its caster and the creature it is to keep off; where it is put, to be in
 * the way of all; and nowhere else to crush or drag off whom it holds. Nothing where it does not get there.
 */
export function handSpotFor(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  { one, at }: HandAim,
  standing?: StandingSpell
): HandSpot | undefined {
  if (spell.kind === 'crush' || spell.kind === 'haul') {
    return standing && heldByHandOf(battle, caster.id).length > 0 ? handSpaceOf(standing) : undefined;
  }
  const reach = handReachOf(battle, caster, spell, standing);
  if (spell.kind === 'guard' && spell.guards === 'space')
    return at !== undefined && reach.over().has(at) ? { at } : undefined;
  if (!one) return undefined;
  if (isStruckThing(one)) return reach.beside(one.spots, one.section !== undefined);
  return spell.kind === 'guard' ? (reach.before(one) ?? reach.beside([one])) : reach.beside([one]);
}

/**
 * Has a hand go where it does what its caster has it do (see {@link handSpotFor}), made there as its spell is cast,
 * with as many hit points as its caster has at most: letting go of whom it leaves behind, and keeping nobody off any
 * more but where it is told to. Nothing where it does not get there.
 */
export function sendHand(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  aim: HandAim,
  { standing, left }: { standing?: StandingSpell; left: StandingSpell }
): { hand: StandingSpell; beats: Beat[] } | undefined {
  const spot = handSpotFor(battle, caster, spell, aim, standing);
  if (!spot) return undefined;
  const hand = standing ?? left;
  if (!standing) {
    hand.hand = { hp: caster.maxHp };
    hand.round = battle.round;
    battle.standing.push(hand);
  }
  putHand(hand, spot);
  if (spell.kind !== 'crush') hand.way = left.way;
  if (hand.hand) delete hand.hand.guards;
  return { hand, beats: letHandsGo(battle) };
}

/** Has a hand keep a creature off its caster, or be in the way of whoever is beyond it (see `Spell.guards`). */
export function goBetween(battle: Battle, hand: StandingSpell, { guards }: Spell, whom: Fighter | undefined): Beat[] {
  if (guards === 'one') {
    if (!whom || !hand.hand) return [];
    hand.hand.guards = whom.id;
    followWithHands(battle);
  }
  return [{ is: 'guards', who: hand.from, spell: hand.spell, ...(guards === 'one' && whom ? { whom: whom.id } : {}) }];
}

/** Where a hand may drag whom it has hold of off to, by the first cell of that one’s space, with the way to each. */
export interface Haul {
  readonly held: Fighter;
  readonly ways: ReadonlyMap<number, FlownTo>;
}

/**
 * Where a hand may drag whom it has hold of off to: half as far as it goes, or all of it for one two sizes smaller than
 * it, to ground there is room on with nobody there.
 */
export function haulOf(battle: Battle, spell: Spell, by: string): Haul | undefined {
  const [held] = heldByHandOf(battle, by);
  if (!held || !spell.hand) return undefined;
  const { ground } = battle;
  const feet = isNoLarger(held, 'small') ? spell.hand.speed : spell.hand.speed / 2;
  const taken = new Set(othersAbout(battle, held).flatMap((other) => footprintOf(ground.grid, other)));
  const ways = flownFrom(battle, held, feet);
  const isOpen = (at: number): boolean => {
    const spot = { at, span: held.span };
    const cells = footprintOf(ground.grid, spot);
    return (
      at !== held.at &&
      hasRoom(ground, spot, true) &&
      cells.every((cell) => !taken.has(cell) && !groundIs(ground, cell, GROUND.gap))
    );
  };
  return { held, ways: new Map([...ways].filter(([at]) => isOpen(at) || at === held.at)) };
}

/** Whether a hand may drag whom it has hold of off to a cell (see {@link haulOf}). */
export function mayHaulTo({ held, ways }: Haul, at: number): boolean {
  return at !== held.at && ways.has(at);
}

/** Has a hand drag whom it has hold of off to a cell, and be there with that one. */
export function haul(battle: Battle, hand: StandingSpell, spell: Spell, at: number): Beat[] {
  const found = haulOf(battle, spell, hand.from);
  if (!found || !mayHaulTo(found, at)) return [];
  const { held } = found;
  const flown = flownFrom(battle, held, spell.hand?.speed ?? 0);
  const way: number[] = [];
  for (let cell: number | undefined = at; cell !== undefined; cell = flown.get(cell)?.from) way.unshift(cell);
  const beats = pushTo(battle, held, way);
  bringHand(battle, hand, held);
  return beats;
}

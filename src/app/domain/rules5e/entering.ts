import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp, othersAbout } from '@axe/domain/rules5e/battle';
import {
  crowBetween,
  FEET_A_CELL,
  feetAbove,
  feetBetween,
  type Footing,
  footprintFor,
  footprintOf,
  gaitOn,
  hasLine,
  type Place,
} from '@axe/domain/rules5e/battle-ground';
import { findsOut, forfeitTurn, LOSES_TURN } from '@axe/domain/rules5e/conditions';
import { mayShare, moverOf } from '@axe/domain/rules5e/gait';
import { type AskedBy, askSaves, bring, inflict, pushTo } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { CREATURE_SIZES, type SaveAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { mayBeSurprised } from '@axe/domain/rules5e/surprise';
import { takingInOf } from '@axe/domain/rules5e/swallowing';

/**
 * Those whose space a fighter is in, or would be somewhere else, one of them somewhere above another counted in no space
 * of that one's.
 */
export function sharingWith(battle: Battle, fighter: Fighter, { at, up }: Place = fighter): Fighter[] {
  const { grid } = battle.ground;
  const there = { ...fighter, at, up };
  const cells = new Set(footprintFor(grid, fighter, there));
  return othersAbout(battle, fighter).filter(
    (other) => feetAbove(there, other) === 0 && footprintFor(grid, fighter, other).some((cell) => cells.has(cell))
  );
}

/**
 * What comes of a creature's coming into the space of others with a step from somewhere: what it does to them (see
 * `CreatureTrait.entering`), to each the first time it does so in a turn, whoever's turn that is, or as it goes through
 * them all at once (see `Going.tramples`); and what one of them does to it, that takes it inside (see `takingInOf`).
 */
export function comeInto(battle: Battle, fighter: Fighter, from: Place, draw: Draw): Beat[] {
  return [
    ...trample(battle, fighter, from, draw),
    ...enterSpaces(battle, fighter, from, draw),
    ...goInside(battle, fighter, from, draw),
  ];
}

/** Has each whose space a creature goes through as it tramples them make its save of that, the first time it does. */
function trample(battle: Battle, fighter: Fighter, from: Place, draw: Draw): Beat[] {
  const { tramples } = fighter.spent;
  if (!tramples) return [];
  const { name, asks, aside, again, caught } = tramples;
  const met = sharingWith(battle, fighter).filter((other) => !caught.includes(other.id));
  if (!again) caught.push(...met.map(({ id }) => id));
  if (!aside) return met.length < 1 ? [] : askSaves(battle, fighter, met, asks, { name }, draw);
  const ahead = cellsAhead(battle, fighter, from.at);
  return met.flatMap((other) => askAside(battle, fighter, other, asks, { name }, { near: other.at, ahead }, draw));
}

/** Has a fighter that has come into the space of one that takes others inside make its save of that, for the worse. */
function goInside(battle: Battle, fighter: Fighter, from: Place, draw: Draw): Beat[] {
  const here = fighter.at;
  const was = sharingWith(battle, fighter, from);
  return sharingWith(battle, fighter).flatMap((other) => {
    const takes = isUp(other) && !was.includes(other) && fighter.at === here ? takingInOf(other) : undefined;
    if (!takes) return [];
    const { name, asks } = takes;
    const isCaught = other.creature.traits?.some(({ startles }) => startles) && !findsOut(battle, fighter, other);
    return [
      ...(isCaught ? startle(battle, fighter, other) : []),
      ...askAside(battle, other, fighter, asks, { name, hindered: true }, { near: from.at }, draw),
    ];
  });
}

/**
 * Has somebody that has gone into the space of another it had not noticed be taken by surprise: it neither moves nor
 * acts any more in its turn, nor reacts to anything till that is over.
 */
function startle(battle: Battle, fighter: Fighter, by: Fighter): Beat[] {
  if (battle.turn !== fighter.id || !mayBeSurprised(fighter)) return [];
  fighter.effects.push({ name: LOSES_TURN, from: fighter.id, until: 'targetEnd' });
  fighter.reacted = true;
  forfeitTurn(fighter);
  return [{ is: 'startled', who: fighter.id, by: by.id }];
}

/** Where one that gets out of the way of another would be: near a cell, and not on the cells that one goes on to. */
interface Aside {
  near: number;
  ahead?: ReadonlySet<number>;
}

/**
 * Asks somebody in the space of a creature that takes others inside for its save of that: one that makes it is out of
 * there, in a space beside that creature, and one that has no such space fails it.
 */
function askAside(
  battle: Battle,
  holder: Fighter,
  one: Fighter,
  asks: SaveAsked,
  from: AskedBy,
  aside: Aside,
  draw: Draw
): Beat[] {
  const to = spaceBeside(battle, holder, one, aside);
  const asked: SaveAsked = to === undefined ? { ...asks, sure: true } : asks;
  const beats = askSaves(battle, holder, [one], asked, from, draw);
  if (to === undefined || one.dead || one.within === holder.id) return beats;
  return [...beats, ...pushTo(battle, one, [one.at, to])];
}

/**
 * The space beside a creature that somebody gets to out of the space of it: by the older rules one step off, by the
 * newer any it has a line to; one clear of what spells left lying first, then one not ahead of the creature, then one it
 * is not squeezed into, then the nearest to where it would be.
 */
function spaceBeside(battle: Battle, holder: Fighter, one: Fighter, { near, ahead }: Aside): number | undefined {
  const { ground, edition } = battle;
  const { grid } = ground;
  const taken = new Set(othersAbout(battle, one).flatMap((other) => footprintOf(grid, other)));
  const lying = new Set(battle.standing.flatMap((each) => [...cellsOfStanding(battle, each)]));
  const gait = gaitOn(ground, moverOf(one));
  const spotAt = (at: number): Footing => ({ at, span: one.span });
  const isOn = (at: number, cells: ReadonlySet<number> | undefined): number =>
    cells && footprintOf(grid, spotAt(at)).some((cell) => cells.has(cell)) ? 1 : 0;
  const isAStep = (at: number): boolean => crowBetween(grid, one, spotAt(at)) < 2 && gait.mayStep(one.at, at);
  const mayCome = (at: number): boolean => isAStep(at) || (edition !== '5.1' && hasLine(ground, one, spotAt(at)));
  const spaces = [...ground.cells.keys()].filter(
    (at) => feetBetween(grid, holder, spotAt(at)) === FEET_A_CELL && gait.isOpen(at) && !isOn(at, taken) && mayCome(at)
  );
  const off = (at: number): number => crowBetween(grid, spotAt(near), spotAt(at));
  const trouble = (at: number): number[] => [isOn(at, lying), isOn(at, ahead), gait.isTight(at) ? 1 : 0, off(at)];
  const [best] = spaces.map((at) => ({ at, trouble: trouble(at) })).sort((a, b) => compared(a.trouble, b.trouble));
  return best?.at;
}

/** Which of two lists of numbers is the lower at the first place they differ, as a sort asks it. */
function compared(a: readonly number[], b: readonly number[]): number {
  const at = a.findIndex((one, nth) => one !== b[nth]);
  return at < 0 ? 0 : a[at] - b[at];
}

/** The cells a creature that has taken a step from a cell comes to with another such step. */
function cellsAhead({ ground: { grid } }: Battle, { at, span }: Fighter, from: number): Set<number> {
  const across = (at % grid.cols) - (from % grid.cols);
  const down = Math.floor(at / grid.cols) - Math.floor(from / grid.cols);
  const [col, row] = [(at % grid.cols) + across, Math.floor(at / grid.cols) + down];
  if (col < 0 || row < 0 || col + span > grid.cols || row + span > grid.rows) return new Set();
  return new Set(footprintOf(grid, { at: row * grid.cols + col, span }));
}

function enterSpaces(battle: Battle, fighter: Fighter, from: Place, draw: Draw): Beat[] {
  return (fighter.creature.traits ?? []).flatMap(({ name, entering }) => {
    if (!entering) return [];
    const was = sharingWith(battle, fighter, from);
    return sharingWith(battle, fighter).flatMap((other) => {
      const known = (fighter.spent.entered ??= []);
      if (was.includes(other) || known.includes(other.id) || !isUp(other)) return [];
      known.push(other.id);
      return inflict(battle, fighter, other, entering, { name, by: fighter.id }, { magical: true }, draw);
    });
  });
}

/**
 * Has one that ends its turn in the space of another fall prone, by the newer rules: all but the tiny, those larger than
 * that other, and those that may be there (see `mayShare`).
 */
export function endInSpace(battle: Battle, fighter: Fighter): Beat[] {
  const { size } = fighter.creature;
  if (battle.edition === '5.1' || size === 'tiny' || !isUp(fighter)) return [];
  const sizeOf = (one: Fighter): number => CREATURE_SIZES.indexOf(one.creature.size);
  const crowded = sharingWith(battle, fighter).some(
    (other) => sizeOf(fighter) <= sizeOf(other) && !mayShare(fighter, other)
  );
  if (!crowded) return [];
  const name: HouseName = 'crowding';
  return bring(battle, fighter, { is: 'prone' }, { name, by: fighter.id });
}

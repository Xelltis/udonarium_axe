import { type Battle, type Fighter, fighterOf } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { standingAt } from '@axe/domain/rules5e/choose';
import { dropCellsOf, weaponsByHarm } from '@axe/domain/rules5e/dropped-weapons';
import { spacesToThrowInto } from '@axe/domain/rules5e/flinging';
import { maySendTo } from '@axe/domain/rules5e/going';
import type { HandUse } from '@axe/domain/rules5e/hand';
import { highestFlungTo, mayBeFlungTo, mayBeThrustTo } from '@axe/domain/rules5e/harm';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { mayStepTo } from '@axe/domain/rules5e/walking';

/** Where a use that carries off what it is turned on may have that put down, and what of it there is to carry. */
export interface CarryChoice {
  /** The cells it may be put down on, from where the one doing it stands as it does, by the first cell of its space. */
  readonly cells: readonly number[];
  /** How many cells across what is carried off takes up: one for a weapon, and else the space of the one carried. */
  readonly span: number;
  /** Whether it is the one it is turned on that is carried off, who may be lifted too, and no weapon of theirs. */
  readonly lifts: boolean;
  /** The weapons the one it is turned on holds, the one they would miss most first, where a weapon is carried off. */
  readonly weapons: readonly string[];
  /** The most feet over the ground of a cell the one carried off may be lifted, nought where they may not be. */
  readonly liftAt: (at: number) => number;
  /**
   * Which of the cells it may be put down on a press on a cell puts it on: that cell, or else the first whose space
   * takes the cell in; null for a press anywhere else.
   */
  readonly putAt: (cell: number) => number | null;
}

/**
 * Where a use that carries off what it is turned on (see `HandUse.carries`) may have that of somebody put down, done by
 * one standing on a cell, where they are to walk to first, or else where they stand: null for any other use, or for
 * nobody on the board. Of a spell that takes one along (see `Spell.brings`) it is where the one casting it goes to
 * themselves. One teleported goes where the one doing it may send them (see `maySendTo`); a weapon goes where it may be
 * dropped (see `dropCellsOf`), and one carried off themselves on the ground where they may be put (see `mayBeFlungTo`),
 * or as high over it as they may (see `highestFlungTo`); one pushed only straight (see `mayBeThrustTo`), or up; one
 * thrown out of a grip anywhere on the ground they may be thrown (see `mayThrowInto`), onto others as well.
 */
export function carryChoiceOf(
  battle: Battle,
  fighter: Fighter,
  use: HandUse,
  who: string,
  from = fighter.at
): CarryChoice | null {
  const { carries } = use;
  const target = fighterOf(battle, who);
  if (!carries || !target) return null;
  const sends = actionNamed(fighter, use.name);
  if (use.sort === 'deed' && sends?.kind === 'step') return sentTo(battle, fighter, target, sends, from);
  const range = battle.spellOf(use.name)?.range ?? 0;
  const mover = { at: from, span: fighter.span };
  const { feet } = carries;
  if (carries.goesToo) return goneTo(battle, fighter, feet, from);
  if (carries.isPushed) return pushedTo(battle, target, feet, carries.up === true);
  if (carries.isThrown) return thrownTo(battle, fighter, target, feet, from);
  if (!carries.lifts) {
    const cells = dropCellsOf(battle, mover, target, feet, range);
    const putAt = putterOn(battle, cells, 1);
    return { cells, span: 1, lifts: false, weapons: weaponsByHarm(battle, target), liftAt: () => 0, putAt };
  }
  const cells = Array.from({ length: battle.ground.cells.length }, (_, at) => at).filter((at) =>
    mayBeFlungTo(battle, mover, target, feet, range, { at })
  );
  const liftAt = (at: number): number => highestFlungTo(battle, mover, target, feet, range, at);
  return { cells, span: target.span, lifts: true, weapons: [], liftAt, putAt: putterOn(battle, cells, target.span) };
}

/** Where a fighter that takes one along may teleport to by a spell, unseen as it may be: always on the ground. */
function goneTo(battle: Battle, fighter: Fighter, feet: number, from: number): CarryChoice {
  const cells = standingAt(battle, fighter, from, () =>
    [...battle.ground.cells.keys()].filter((at) => mayStepTo(battle, fighter, at, feet, true))
  );
  const { span } = fighter;
  return { cells, span, lifts: true, weapons: [], liftAt: () => 0, putAt: putterOn(battle, cells, span) };
}

/** Where one a fighter holds may be thrown, from a cell the fighter stands on (see `mayThrowInto`). */
function thrownTo(battle: Battle, fighter: Fighter, target: Fighter, feet: number, from: number): CarryChoice {
  const cells = standingAt(battle, fighter, from, () => spacesToThrowInto(battle, fighter, target, feet));
  const { span } = target;
  return { cells, span, lifts: true, weapons: [], liftAt: () => 0, putAt: putterOn(battle, cells, span) };
}

/**
 * Where one a fighter teleports may be put (see `maySendTo`), from a cell the fighter stands on: always on the ground.
 */
function sentTo(battle: Battle, fighter: Fighter, target: Fighter, action: SmallAction, from: number): CarryChoice {
  const cells = standingAt(battle, fighter, from, () =>
    [...battle.ground.cells.keys()].filter((at) => maySendTo(battle, fighter, target, action, at))
  );
  const { span } = target;
  return { cells, span, lifts: true, weapons: [], liftAt: () => 0, putAt: putterOn(battle, cells, span) };
}

/**
 * Where one pushed as far as so many feet may be put: anywhere straight away from where they are with nothing in the
 * way (see `mayBeThrustTo`), and as high over there or over where they are as they may be put, where they may be pushed
 * up too (see `highestFlungTo`).
 */
function pushedTo(battle: Battle, target: Fighter, feet: number, up: boolean): CarryChoice {
  const liftAt = (at: number): number => (up ? highestFlungTo(battle, target, target, feet, Infinity, at) : 0);
  const cells = [...battle.ground.cells.keys()].filter(
    (at) => mayBeThrustTo(battle, target, feet, { at }) || (at === target.at && liftAt(at) > 0)
  );
  const { span } = target;
  return { cells, span, lifts: true, weapons: [], liftAt, putAt: putterOn(battle, cells, span) };
}

function putterOn(battle: Battle, cells: readonly number[], span: number): CarryChoice['putAt'] {
  const { grid } = battle.ground;
  return (cell) =>
    cells.includes(cell) ? cell : (cells.find((at) => footprintOf(grid, { at, span }).includes(cell)) ?? null);
}

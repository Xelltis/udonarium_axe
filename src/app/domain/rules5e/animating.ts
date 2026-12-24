import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { type BattleGround, feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { mayAppearAt } from '@axe/domain/rules5e/calling-ground';
import { countsFor, isBrokenBy, looseMade, type ObjectAbout, WALKING_TREE } from '@axe/domain/rules5e/loose-objects';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { type Called, calledBy, comeUp, fitsAt, mightOf, takenAbout } from '@axe/domain/rules5e/summons';
import { groundWith, groundWithout, groundWithTree, shapeOfCells } from '@axe/domain/rules5e/uprooting';

/** One of what a spell puts life into: a thing of the place, or one of the little things that lie about any. */
export interface Animated {
  readonly called: Called;
  readonly at: number;
  readonly from?: ObjectAbout;
}

/** Whether a spell puts life into things rather than calling anybody up. */
export function animates({ summon }: Spell): boolean {
  return summon?.objects === true;
}

/**
 * What of the place a spell may put life into, the nearest first: as near as it reaches with nothing in between, and by
 * the newer rules nothing that is fast to anything.
 */
export function objectsWithin(battle: Battle, caster: Fighter, { range = 0 }: Pick<Spell, 'range'>): ObjectAbout[] {
  const { edition, ground, objects = [] } = battle;
  const feet = (one: ObjectAbout): number => feetBetween(ground.grid, caster, one);
  return objects
    .filter(({ kind }) => looseMade(kind) && !(edition !== '5.1' && looseMade(kind)?.isFixed))
    .filter((one) => feet(one) <= range && isInLine(ground, caster, one))
    .sort((a, b) => feet(a) - feet(b));
}

/** Whether there is a clear line to a thing, which is itself in the way of none to it. */
function isInLine(ground: BattleGround, caster: Fighter, { cells }: ObjectAbout): boolean {
  const without = groundWithout(ground, cells);
  return cells.some((at) => hasLine(without, caster, { at, span: 1 }, { spell: true }));
}

/** The most a caster may put life into by a cast, as the little things count for it. */
export function mostAnimated(battle: Battle, caster: Fighter, cast: SpellCast): number {
  return calledBy(battle, caster, cast).length;
}

/** The thing of the place that stands on a cell, where a cast may put life into it. */
function thingOn(things: readonly ObjectAbout[], cell: number): ObjectAbout | undefined {
  return things.find(({ cells }) => cells.includes(cell));
}

/** Whether a cast may put life into anything at a cell: a thing that stands there, or what little lies there. */
export function mayAnimateAt(battle: Battle, caster: Fighter, cast: SpellCast): (cell: number) => boolean {
  const most = mostAnimated(battle, caster, cast);
  const things = objectsWithin(battle, caster, cast.spell).filter(
    ({ kind }) => countsFor(battle.edition, kind) <= most
  );
  const [little] = calledBy(battle, caster, cast);
  if (!little) return () => false;
  const taken = takenAbout(battle, caster);
  const isOne = mayAppearAt(battle, caster, cast.spell);
  return (at) =>
    thingOn(things, at) !== undefined ||
    (fitsAt(battle, caster, little.creature, { at, span: 1 }, taken) && isOne({ at, span: 1 }));
}

/**
 * Whether a cast may put life into what is at some cells, all of them at once: into one thing at the least, no thing
 * twice, and into no more than it may, each counting for as much as its size does (see `countsFor`).
 */
export function mayAnimateAll(battle: Battle, caster: Fighter, cast: SpellCast, points: readonly number[]): boolean {
  if (points.length < 1 || !points.every(mayAnimateAt(battle, caster, cast))) return false;
  const things = objectsWithin(battle, caster, cast.spell);
  const which = points.map((at) => thingOn(things, at)?.id ?? at);
  const count = points.reduce((sum, at) => sum + weightAt(battle, things, at), 0);
  return new Set(which).size === which.length && count <= mostAnimated(battle, caster, cast);
}

function weightAt({ edition }: Battle, things: readonly ObjectAbout[], at: number): number {
  const thing = thingOn(things, at);
  return thing ? countsFor(edition, thing.kind) : 1;
}

/** The cells of what a cast puts life into at a cell: those of the thing that stands there, or that one alone. */
export function animatedCells(battle: Battle, caster: Fighter, { spell }: SpellCast, at: number): number[] {
  return [...(thingOn(objectsWithin(battle, caster, spell), at)?.cells ?? [at])];
}

/**
 * What a cast puts life into at some cells: the things that stand there, and for all that is left of what it may, the
 * little things that lie at the rest of them and about them.
 */
export function animatedAt(battle: Battle, caster: Fighter, cast: SpellCast, points: readonly number[]): Animated[] {
  const little = calledBy(battle, caster, cast);
  const things = objectsWithin(battle, caster, cast.spell);
  const found = [...new Set(points.flatMap((at) => thingOn(things, at) ?? []))];
  let left = little.length;
  const chosen: Animated[] = [];
  for (const from of found) {
    const called = calledFrom(battle, caster, cast, from);
    const count = countsFor(battle.edition, from.kind);
    if (!called || count > left) continue;
    left -= count;
    chosen.push({ called, at: from.at, from });
  }
  const open = points.filter((at) => !thingOn(things, at));
  const about = open.length > 0 ? open : points;
  return [...chosen, ...little.slice(0, left).map((called, nth) => ({ called, at: about[nth % about.length] }))];
}

/** What a thing of the place is once a cast has put life into it. */
function calledFrom(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  { kind }: Pick<ObjectAbout, 'kind'>
): Called | undefined {
  const [little] = calledBy(battle, caster, cast);
  const form = looseMade(kind)?.size;
  if (!little?.called.block || !form) return undefined;
  const called = { ...little.called, block: { ...little.called.block, form, thing: kind } };
  const creature = battle.bestiary?.of(called);
  return creature && { called, creature };
}

/**
 * The things of the place one who acts by itself puts life into: those that bring more than as many little things as
 * they count for would, the best of them first and then the nearest to its foes, as many as it may.
 */
export function bestThings(battle: Battle, caster: Fighter, cast: SpellCast): ObjectAbout[] {
  const { edition, ground, fighters } = battle;
  const [little] = calledBy(battle, caster, cast);
  if (!little) return [];
  const foes = fighters.filter((one) => one.side !== caster.side && !one.dead);
  const off = (one: ObjectAbout): number => Math.min(...foes.map((foe) => feetBetween(ground.grid, one, foe)));
  const brings = (kind: string): number => {
    const creature = calledFrom(battle, caster, cast, { kind })?.creature;
    return creature && (creature.speed.walk > 0 || creature.speed.fly)
      ? mightOf(creature) / countsFor(edition, kind)
      : 0;
  };
  const worth = objectsWithin(battle, caster, cast.spell)
    .map((one) => ({ one, worth: brings(one.kind) }))
    .filter((found) => found.worth > mightOf(little.creature))
    .sort((a, b) => b.worth - a.worth || off(a.one) - off(b.one));
  let left = mostAnimated(battle, caster, cast);
  return worth.flatMap(({ one }) => {
    const count = countsFor(edition, one.kind);
    if (count > left) return [];
    left -= count;
    return [one];
  });
}

/** Puts life into what is at some cells by a cast: the things get up from where they stand and are its caster's. */
export function animate(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  points: readonly number[],
  draw: Draw
): Beat[] {
  const all = animatedAt(battle, caster, cast, points);
  for (const { from } of all) if (from) battle.ground = groundWithout(battle.ground, from.cells);
  const called = all.map((one) => one.called);
  const beats = comeUp(
    battle,
    caster,
    cast.spell,
    called,
    all.map(({ at }) => at),
    draw
  );
  let nth = 0;
  const told = beats.map((beat): Beat => {
    if (beat.is !== 'summon') return beat;
    const { from } = all[nth++];
    const made = from && fighterOf(battle, beat.as);
    if (!made) return beat;
    const { id, kind, cells, span, bars, struckAs, harm } = from;
    made.madeOf = { id, kind, cells: shapeOfCells(battle.ground, cells, from.at), span, bars, struckAs, harm };
    battle.objects = battle.objects?.filter((one) => one !== from);
    return { ...beat, thing: id };
  });
  for (const { from } of all.slice(nth)) if (from) battle.ground = groundWith(battle.ground, from.cells, from.bars);
  return told;
}

/**
 * Has the things life has gone out of stand again as what they were, where each of them was last, with what harm they
 * came to beyond their own life; one that is broken by that is gone but for what holds something (see `brokenAbout`). A
 * tree takes root where it is.
 */
export function layDown(battle: Battle): void {
  for (const one of battle.fighters) {
    const { madeOf, dead } = one;
    if (!madeOf || !dead) continue;
    delete one.madeOf;
    const { id, kind, cells, span, bars, struckAs, harm = 0 } = madeOf;
    if (struckAs && harm > 0) battle.worn = { ...battle.worn, [struckAs]: harm };
    if (isBrokenBy(kind, harm)) continue;
    const at = one.at;
    const { cols, rows } = battle.ground.grid;
    const [col, row] = [at % cols, Math.floor(at / cols)];
    const under = cells
      .filter(([across, down]) => col + across < cols && row + down < rows)
      .map(([across, down]) => (row + down) * cols + col + across);
    if (kind === WALKING_TREE) {
      battle.ground = groundWithTree(battle.ground, { id, at, span, cells: under, bars });
      continue;
    }
    const thing: ObjectAbout = { id, kind, cells: under, at, span, bars, struckAs, ...(harm > 0 ? { harm } : {}) };
    battle.objects = [...(battle.objects ?? []), thing];
    battle.ground = groundWith(battle.ground, under, bars);
  }
}

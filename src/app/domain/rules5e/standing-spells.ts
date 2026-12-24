import { addedToAll, noteAdded } from '@axe/domain/rules5e/added-once';
import { decides } from '@axe/domain/rules5e/asking';
import { forcedThrough } from '@axe/domain/rules5e/barriers';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import {
  catchesIn,
  dropStanding,
  fighterOf,
  flies,
  isStillCreature,
  isUp,
  spellLeft,
} from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  isInside,
  NEIGHBOURS,
  type Place,
  reachesUpTo,
  reachOf,
  screenedBy,
  spaceOf,
  type Stretch,
  unshutCells,
  wayTo,
  wayToward,
} from '@axe/domain/rules5e/battle-ground';
import { rollToHold } from '@axe/domain/rules5e/battle-rolls';
import {
  areaOfSpell,
  caughtIn,
  isOpenSpace,
  scaled,
  sparesFriends,
  type SpellCast,
  takesHoldOf,
} from '@axe/domain/rules5e/blows';
import { igniteTies } from '@axe/domain/rules5e/burning-webs';
import { carryAlong, isHeldIn } from '@axe/domain/rules5e/carried-along';
import { cellsOfCharge } from '@axe/domain/rules5e/charges';
import {
  allOn,
  canAct,
  canSeeAt,
  dropEffects,
  goesOverIce,
  isProofAgainst,
  stopHolding,
} from '@axe/domain/rules5e/conditions';
import { domesLeft } from '@axe/domain/rules5e/domes';
import { doubleReach, feetMoved, sendDouble } from '@axe/domain/rules5e/doubles';
import { biteWithVenom } from '@axe/domain/rules5e/envenoming';
import { isInured } from '@axe/domain/rules5e/fit-for';
import { goThroughGate } from '@axe/domain/rules5e/gates';
import { isCaster } from '@axe/domain/rules5e/gear-kit';
import { isSetOffBy } from '@axe/domain/rules5e/glyphs';
import { askSaves, grant, inflict } from '@axe/domain/rules5e/harm';
import { maySlipAt, slipOn } from '@axe/domain/rules5e/ice';
import { isInWater } from '@axe/domain/rules5e/immersion';
import { slowedByHands } from '@axe/domain/rules5e/made-hands';
import { takenForReal } from '@axe/domain/rules5e/mere-images';
import type {
  BoonGiven,
  EffectArea,
  HitEffect,
  Spell,
  StaysAsked,
  StaysMoved,
  ZoneTime,
} from '@axe/domain/rules5e/rules-data';
import { magicOf } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { burn, isFiery } from '@axe/domain/rules5e/snares';
import { soak } from '@axe/domain/rules5e/soaking';
import { empowering } from '@axe/domain/rules5e/spell-bent';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { letLoose } from '@axe/domain/rules5e/spells-kept';
import { healInLight, lightOn } from '@axe/domain/rules5e/spirit-lights';
import { withGaps } from '@axe/domain/rules5e/standing-gaps';
import { goesWithCare, isOffGround, knowsOf, learnOf } from '@axe/domain/rules5e/trodden-ground';
import { isUnbound } from '@axe/domain/rules5e/unbound';
import { glareOn, passLayers } from '@axe/domain/rules5e/wall-layers';
import { heightsIn, isAmong, openCells } from '@axe/domain/rules5e/wards';
import { isAtHomeInWebs } from '@axe/domain/rules5e/webs';
import { gasKeptIn } from '@axe/domain/rules5e/wind-walls';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** The cells of the ground a standing spell lies on, or would come over where it is to go off later. */
function cellsAtStake(battle: Battle, standing: StandingSpell): ReadonlySet<number> {
  return standing.charge ? new Set(cellsOfCharge(battle, standing)) : cellsOfStanding(battle, standing);
}

/** The spells of the other side left lying on the ground that do something to a fighter, known to it or not. */
function leftAgainst(battle: Battle, fighter: Fighter): StandingSpell[] {
  return battle.standing.filter(
    (one) =>
      fighterOf(battle, one.from)?.side !== fighter.side && one.at === undefined && isMinded(battle, one, fighter)
  );
}

/**
 * The cells of each spell left lying on the ground where a fighter would sooner not stop: those of an enemy that it
 * knows of, with all those it would come over where it is to go off later (see `cellsOfCharge`), and the images it
 * takes for something that stands there, whoever left those (see `takenForReal`).
 */
export function enemyZonesOf(battle: Battle, fighter: Fighter): ReadonlySet<number>[] {
  return leftAgainst(battle, fighter)
    .filter((one) => knowsOf(battle, one, fighter))
    .concat(takenForReal(battle, fighter))
    .map((one) => cellsAtStake(battle, one));
}

/** The cells of each spell of the other side that lies there against a fighter, whether that one knows of it or not. */
export function zonesAgainst(battle: Battle, fighter: Fighter): ReadonlySet<number>[] {
  return leftAgainst(battle, fighter).map((one) => cellsAtStake(battle, one));
}

/**
 * Whether what a spell left does anything to a fighter: not one that does no more than keep it quiet, to who casts
 * nothing, nor one that is no more than an illusion, nor ice on the water.
 */
function isMinded(battle: Battle, standing: StandingSpell, { creature }: Fighter): boolean {
  const { hushes, illusory } = spellLeft(battle.spellOf, standing) ?? {};
  return !standing.ice && !illusory && (hushes !== true || isCaster(creature));
}

/**
 * When a lasting area asks its save of a creature: as the creature enters it, starts or ends its turn in it, or as the
 * area comes over it.
 */
export type ZoneAsk = ZoneTime | 'meet';

/**
 * The cells of the ground a standing spell lies on right now, but for those its magic is kept out of (see `openCells`):
 * none for what lies nowhere, as a weapon or a storm overhead, or within something. Asked of those ending a turn, a
 * burning wall lies on the cells off its burning side as well.
 */
export function cellsOfStanding(battle: Battle, standing: StandingSpell, when?: ZoneAsk): ReadonlySet<number> {
  return withinOf(battle, standing) === undefined ? cellsLaid(battle, standing, when) : new Set();
}

/**
 * What a standing spell lies within, away from the ground (see `Footing.within`): what the caster of one about it is.
 */
function withinOf(battle: Battle, { cells, within, from }: StandingSpell): string | undefined {
  return cells ? within : fighterOf(battle, from)?.within;
}

/** The space in the middle of the area of a standing spell, as large as that says it is. */
function middleOf(battle: Battle, { centre = 0, spell }: StandingSpell): { at: number; span: number } {
  return { at: centre, span: battle.spellOf(spell)?.area?.span ?? 1 };
}

/** The cells a standing spell lies on, whatever it lies within. */
function cellsLaid(battle: Battle, standing: StandingSpell, when?: ZoneAsk): ReadonlySet<number> {
  const cells = cellsSpread(battle, standing, when);
  const isGas = battle.spellOf(standing.spell)?.blown !== undefined && standing.centre !== undefined;
  return isGas ? gasKeptIn(battle, cells, standing.centre ?? 0) : cells;
}

/**
 * The cells what a spell left lies on, a gas that wind keeps off some of them (see `gasKeptIn`) being taken to spread
 * over all of them.
 */
export function cellsSpread(battle: Battle, standing: StandingSpell, when?: ZoneAsk): ReadonlySet<number> {
  const side = when === 'end' ? standing.wall?.side : undefined;
  if (when === 'enter' && standing.centre !== undefined && battle.spellOf(standing.spell)?.stays?.intoSpace)
    return new Set(footprintOf(battle.ground.grid, middleOf(battle, standing)));
  if (standing.cells) {
    const cells = openCells(battle, standing, side ? [...standing.cells, ...side] : standing.cells);
    return new Set(unshutCells(battle.ground, cells, standing.centre));
  }
  const spell = spellLeft(battle.spellOf, standing);
  const source = fighterOf(battle, standing.from);
  const area = spell?.stays?.as === 'zone' ? areaOfSpell(spell, standing.level) : undefined;
  if (!area || !source) return new Set();
  return new Set(
    openCells(battle, standing, cellsOfArea(battle.ground, area, source, source.at, { toward: standing.toward }))
  );
}

/**
 * Whether a standing spell touches a fighter at all: one whose caster told whom it spares leaves those alone, and the
 * caster (see `StandingSpell.spares`); any other about its caster, and one that harms enemies alone, leaves its
 * caster's friends alone (see `sparesFriends`); a glyph that has not gone off touches nobody, and none one it takes no
 * hold of (see `takesHoldOf`), nor one that lies on the ground whoever is up off that, nor one that is of water whoever
 * is in none.
 */
function touches(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  if (standing.at !== undefined || standing.glyph) return false;
  const spell = spellLeft(battle.spellOf, standing);
  const source = fighterOf(battle, standing.from);
  const foesOnly = spell !== undefined && sparesFriends(spell);
  if (spell && source && !takesHoldOf(battle, source, fighter, spell)) return false;
  if (spell?.stays?.grounded && isOffGround(fighter)) return false;
  if (spell?.tide && !isInWater(battle, fighter)) return false;
  if (standing.spares) return fighter.id !== standing.from && !standing.spares.includes(fighter.id);
  return !foesOnly || source?.side !== fighter.side;
}

/** Whether what a standing spell does to those in it with no save asked, as slowing them, is done to a fighter too. */
function holdsBack(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  const { from, spell, level } = standing;
  return touches(battle, standing, fighter) && !isUnmoved(battle, fighter, from, { name: spell, level });
}

/**
 * Whether a space lies in a standing spell: any of it, or, for one asking of those wholly in it, all of it; and no
 * higher up nor lower down than its area reaches (see `reachesUpTo`), or than the wall it raised stands (see
 * `heightsIn`). One lying inside of a creature has all in it that is inside, and that creature.
 */
function liesIn(battle: Battle, standing: StandingSpell, footing: Footing, when?: ZoneAsk): boolean {
  const within = withinOf(battle, standing);
  if (within !== undefined && isInside({ ...footing, within })) return [footing.within, footing.id].includes(within);
  if (footing.within !== within) return false;
  const spell = spellLeft(battle.spellOf, standing);
  const area = spell?.area && areaOfSpell(spell, standing.level);
  const source = fighterOf(battle, standing.from);
  if (area && source && !reachesUpTo(battle.ground, area, source, standing.centre ?? source.at, footing)) return false;
  if (standing.wall && !isAmong(heightsIn(battle, standing, footing.span), footing.up)) return false;
  const cells = cellsLaid(battle, standing, when);
  const feet = spaceOf(battle.ground.grid, footing);
  return spell?.stays?.whole === true ? feet.every((cell) => cells.has(cell)) : feet.some((cell) => cells.has(cell));
}

/**
 * Whether a fighter is in what a spell left, for what it keeps on those in it while they are: one lying in its area,
 * and the caster of one about it, who takes itself in; or one as near its middle as it grants what it does, where it
 * says how near that is (see `StaysAsked.grantsWithin`).
 */
function keptIn(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  const within = battle.spellOf(standing.spell)?.stays?.grantsWithin;
  if (within !== undefined) return feetBetween(battle.ground.grid, middleOf(battle, standing), fighter) <= within;
  return (standing.from === fighter.id && !standing.cells) || liesIn(battle, standing, fighter);
}

/** Whether a lasting area asks its save at a time. */
function asksAt(stays: StaysAsked, when: ZoneAsk): boolean {
  return when === 'meet' ? stays.meets === true : (stays.on ?? []).includes(when);
}

/**
 * How slow what a spell left is to go through for a fighter: as the spell says, but for ground one that flies goes over,
 * what one is at home in, and what would halve the speed of one magic does not slow (see `BoonGiven.unbound`); and at
 * half its speed through what it goes through with care (see `goesWithCare`).
 */
function goingOf(battle: Battle, spell: Spell, standing: StandingSpell, fighter: Fighter): Spell['slows'] {
  const { slows, madeOf } = spell;
  if (goesWithCare(battle, standing, fighter)) return 'half';
  if (slows === 'ground' && flies(fighter)) return undefined;
  if (madeOf === 'webs' && isAtHomeInWebs(fighter, 'walks')) return undefined;
  if (madeOf === 'ice' && goesOverIce(fighter)) return undefined;
  return slows === 'half' && isUnbound(fighter) ? undefined : slows;
}

/**
 * How slow the spells left make a step: the feet each foot of it costs, whether it is difficult terrain besides, and
 * how many times as much all of it costs, the speed of whoever takes it being halved there.
 */
export interface Slowing {
  each: number;
  difficult: boolean;
  times: number;
}

/** The feet each foot of moving closer to the caster of a wind blowing against one costs. */
const AGAINST_THE_WIND = 2;

/**
 * How slow the spells left make a fighter's step from one space to another so high `up`, as they lie now: a step into
 * some cells, or across the walls it crosses at a corner, one from within a wind blowing from its caster that comes
 * closer to the caster, and one into the hand of a spell (see `slowedByHands`). What does not reach so high, or so low,
 * slows nobody there.
 */
export function slowingFor(battle: Battle, fighter: Fighter, up = fighter.up): (from: number, to: number) => Slowing {
  const { grid } = battle.ground;
  const { span } = fighter;
  const reached = battle.standing.filter((standing) => isAmong(heightsNow(battle, standing, span), up));
  const zones = reached.flatMap((standing) => {
    const spell = spellLeft(battle.spellOf, standing);
    const slows = spell && goingOf(battle, spell, standing, fighter);
    if (!slows || !holdsBack(battle, standing, fighter)) return [];
    return [{ standing, slows, cells: cellsOfStanding(battle, standing) }];
  });
  const winds = reached.flatMap((standing) => {
    const source = fighterOf(battle, standing.from);
    if (!battle.spellOf(standing.spell)?.headwind || !source || !holdsBack(battle, standing, fighter)) return [];
    return [{ source, cells: cellsOfStanding(battle, standing) }];
  });
  const byHands = slowedByHands(battle, fighter, up);
  return (from, to) => {
    const was = { at: from, span, up };
    const is = { at: to, span, up };
    const cells = footprintOf(grid, is);
    const crossed = wallsCrossed(battle, was, is);
    const slowing: Slowing = { each: 1, difficult: byHands(from, to), times: 1 };
    for (const { standing, slows, cells: under } of zones) {
      if (!crossed.includes(standing) && !cells.some((cell) => under.has(cell))) continue;
      if (typeof slows === 'number') slowing.each = Math.max(slowing.each, slows);
      else if (slows === 'half') slowing.times *= 2;
      else slowing.difficult = true;
    }
    for (const { source, cells: under } of winds) {
      if (!footprintOf(grid, was).some((cell) => under.has(cell))) continue;
      if (apart(grid, source, is) < apart(grid, source, was)) slowing.each = Math.max(slowing.each, AGAINST_THE_WIND);
    }
    return slowing;
  };
}

/**
 * Whether an attack with a weapon shot or thrown from one creature at another goes nowhere, for a spell left that
 * shuts its area to it lying where either of them is, or on the line between them (see `Spell.noShooting`).
 */
export function shootingStopped(battle: Battle, from: Footing, to: Footing): boolean {
  return battle.standing.some(
    (standing) =>
      spellLeft(battle.spellOf, standing)?.noShooting === true &&
      screenedBy(battle.ground.grid, from, to, cellsOfStanding(battle, standing))
  );
}

/** How far apart the middles of two spaces are, straight across, in cells. */
function apart(grid: CellGrid, one: Footing, other: Footing): number {
  const across = (one.at % grid.cols) + one.span / 2 - ((other.at % grid.cols) + other.span / 2);
  const down = Math.floor(one.at / grid.cols) + one.span / 2 - (Math.floor(other.at / grid.cols) + other.span / 2);
  return Math.hypot(across, down);
}

/**
 * The heights the foot of something of a span may be at for it to be in what a spell left, as that is now (see
 * `heightsIn`).
 */
export function heightsNow(battle: Battle, standing: StandingSpell, span: number): Stretch {
  const spell = spellLeft(battle.spellOf, standing);
  return heightsIn(battle, standing, span, spell?.area && areaOfSpell(spell, standing.level));
}

/**
 * The walls left standing that a step from one space to another crosses at a corner: a step across a corner
 * between two cells of one goes through it, though it comes into neither, where it sets out or ends as high up as that
 * stands.
 */
export function wallsCrossed(battle: Battle, from: Footing, to: Footing): StandingSpell[] {
  const { grid } = battle.ground;
  const dx = (to.at % grid.cols) - (from.at % grid.cols);
  const dy = Math.floor(to.at / grid.cols) - Math.floor(from.at / grid.cols);
  if (dx === 0 || dy === 0) return [];
  return battle.standing.filter((standing) => {
    const isLevel = [from, to].some(({ span, up }) => isAmong(heightsIn(battle, standing, span), up));
    const cells = standing.wall && standing.cells && isLevel ? new Set(openCells(battle, standing)) : undefined;
    return (
      cells !== undefined &&
      footprintOf(grid, from).some((cell) => {
        const col = cell % grid.cols;
        const row = Math.floor(cell / grid.cols);
        return cells.has(cellIndexOf(grid, col + dx, row)) && cells.has(cellIndexOf(grid, col, row + dy));
      })
    );
  });
}

/**
 * What the spells a fighter steps into do to it, or rises or sinks into: those whose area it was not in where it was a
 * step before, and those that ask of one moving about in them. A step across the corner of a wall goes into it. An area
 * that goes about with the fighter, as one emanating from it does, comes over others with the step, and asks of them
 * where it meets them. One going into a wall of layers, or across its corner, goes through each of its layers (see
 * `passLayers`), each time it goes in; one coming near a wall that glares is asked as that says (see `glareOn`). One that `skims` the ground, leaping over it or teleporting onto it, treads none
 * of it (see `StaysAsked.treads`); one teleporting `'lands'` on it all the same, where that counts. The water it goes
 * in harms it too, where any does (see `soak`), it may set off a glyph (see `isSetOffBy`), and it may slip on ice (see
 * `slipOn`). One that is `thrown` there goes through nothing with care (see `StaysAsked.careful`).
 */
export function enterStanding(
  battle: Battle,
  fighter: Fighter,
  from: Place,
  draw: Draw,
  skims: boolean | 'lands' = false,
  thrown = false
): Beat[] {
  const was = { at: from.at, up: from.up, span: fighter.span, within: fighter.within };
  const crossed = wallsCrossed(battle, was, fighter);
  return [
    ...soak(battle, fighter, 'moves', draw),
    ...pressedThrough(battle, fighter, from),
    ...leftBehind(battle, [fighter]),
    ...[...battle.standing].flatMap((standing) => {
      if (standing.glyph)
        return isSetOffBy(battle, standing, fighter, skims) ? goOff(battle, standing, fighter, draw) : [];
      const glare = glareOn(battle, standing, fighter, draw, was);
      const inAlready = liesIn(battle, standing, was, 'enter');
      const { moving, treads } = spellLeft(battle.spellOf, standing)?.stays ?? {};
      const isOver = skims === true || (skims === 'lands' && treads !== 'lands');
      const isWithCare = !thrown && !skims && goesWithCare(battle, standing, fighter);
      const asks = (!inAlready || moving === true) && !(treads && isOver) && !isWithCare;
      const across = !inAlready && crossed.includes(standing);
      const goesIn = standing.wall !== undefined && !inAlready && (across || liesIn(battle, standing, fighter));
      return [
        ...glare,
        ...(goesIn ? passLayers(battle, standing, fighter, draw) : []),
        ...(asks ? catchBy(battle, standing, fighter, draw, 'enter', across) : []),
        ...comesOver(battle, standing, fighter, from, draw),
      ];
    }),
    ...(skims === true ? [] : slipOn(battle, fighter, draw)),
  ];
}

/**
 * Whether going from one cell to another has a fighter come into something a spell left that does something to it as it
 * does, or set off a glyph (see `enterStanding`).
 */
export function comesInto(battle: Battle, fighter: Fighter, from: number, to: number): boolean {
  const [was, there] = [from, to].map((at) => ({ ...fighter, at }));
  if (maySlipAt(battle, fighter, to) && !maySlipAt(battle, fighter, from)) return true;
  return battle.standing.some((standing) => {
    if (standing.glyph) return isSetOffBy(battle, standing, there, false);
    const spell = spellLeft(battle.spellOf, standing);
    if (!saveOfArea(spell) || !spell?.stays || !asksAt(spell.stays, 'enter')) return false;
    if (standing.wall && flies(fighter)) return false;
    return (
      touches(battle, standing, there) &&
      !liesIn(battle, standing, was, 'enter') &&
      liesIn(battle, standing, there, 'enter')
    );
  });
}

/** Ends the domes whose casters have gone out of them (see `Spell.dome`). */
export function leaveDomes(battle: Battle): Beat[] {
  return domesLeft(battle).flatMap((one) => [
    { is: 'fade', who: one.from, spell: one.spell },
    ...endSpell(battle, one.from, one.spell, one),
  ]);
}

/** Ends what hedges creatures off about a fighter as its going from somewhere forces any of them over the edge of that. */
function pressedThrough(battle: Battle, fighter: Fighter, from: Place): Beat[] {
  return [...battle.standing]
    .filter(
      (standing) => battle.spellOf(standing.spell)?.hedges && forcedThrough(battle, standing, fighter, from).length
    )
    .flatMap((one) => [
      { is: 'fade', who: fighter.id, spell: one.spell },
      ...endSpell(battle, one.from, one.spell, one),
    ]);
}

/**
 * Lays what the areas that grant it give on those of their casters' side lying in them, or on all of them, that have it
 * not, or on its caster alone, kept for as long as they lie there (see `leftBehind`), with the difficulty the spell was
 * cast at. Of what an
 * area gives to all, nobody is brought under what it cannot be, and it does nothing to one it does not move (see
 * `isUnmoved`).
 */
export function grantedIn(battle: Battle, draw: Draw): Beat[] {
  return battle.standing.flatMap((standing) => {
    const spell = spellLeft(battle.spellOf, standing);
    const source = fighterOf(battle, standing.from);
    const grants = spell?.stays?.grants;
    const gives = grants ? spell?.gives : undefined;
    if (!spell || !gives || !source) return [];
    const { dc, turns, held, level } = standing;
    const from = { name: spell.id, by: source.id, turns, held, level, save: { ability: spell.save ?? 'wis', dc } };
    const has = (one: Fighter): boolean => allOn(one).some((had) => had.name === spell.id && had.from === source.id);
    const isMeant = (one: Fighter): boolean =>
      grants === 'all' || (grants === 'caster' ? one === source : one.side === source.side);
    const isFor = (one: Fighter): boolean =>
      !one.gone && isMeant(one) && !isUnmoved(battle, one, source.id, from, true);
    const suited = (one: Fighter): BoonGiven =>
      grants === 'all' && gives.conditions
        ? { ...gives, conditions: gives.conditions.filter((is) => !isProofAgainst(battle, one, is, source.id)) }
        : gives;
    return battle.fighters
      .filter((one) => isFor(one) && !has(one) && keptIn(battle, standing, one))
      .flatMap((one) => grant(battle, one, suited(one), from, draw));
  });
}

/**
 * Ends what a spell keeps on fighters only while they are in its area, on those that are in no area its caster
 * left of it: for they have gone out of it, or it has moved off them, or it is gone.
 */
export function leftBehind(battle: Battle, fighters: readonly Fighter[] = battle.fighters): Beat[] {
  return fighters.flatMap((fighter) => {
    const isIn = (name: string, from: string): boolean =>
      battle.standing.some((one) => one.spell === name && one.from === from && keptIn(battle, one, fighter));
    return dropEffects(fighter, (one) => one.until === 'leaves' && !isIn(one.name, one.from));
  });
}

/** What an area going about with a fighter does to those it comes over as the fighter goes from somewhere. */
function comesOver(battle: Battle, standing: StandingSpell, fighter: Fighter, from: Place, draw: Draw): Beat[] {
  if (standing.from !== fighter.id || standing.cells) return [];
  const { at, up } = fighter;
  Object.assign(fighter, { at: from.at, up: from.up });
  const before = battle.fighters.filter((one) => liesIn(battle, standing, one));
  Object.assign(fighter, { at, up });
  return battle.fighters
    .filter((one) => !before.includes(one))
    .flatMap((one) => catchBy(battle, standing, one, draw, 'meet'));
}

/**
 * What the spells left lying do to those that something moved otherwise than by walking, pushed or
 * pulled, stepping by magic from one place to another or put out of a way that shut, as each comes into
 * an area along the way it was moved, just as for one walking in (see `enterStanding`). One moved so into a gate to
 * another plane is through it, in the air or not (see `goThroughGate`), but for one that steps by magic.
 */
export function enterWhereMoved(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  const more: Beat[] = [];
  for (const beat of beats) {
    if (beat.is !== 'walk' || beat.how === 'walk' || beat.how === 'fly' || beat.how === 'leap') continue;
    const fighter = fighterOf(battle, beat.who);
    if (!fighter) continue;
    const end = fighter.at;
    for (let step = 1; step < beat.way.length; step++) {
      fighter.at = beat.way[step];
      if (beat.how !== 'step') more.push(...goThroughGate(battle, fighter, beat.way[step - 1]));
      if (fighter.gone) break;
      const isStep = beat.how === 'step';
      const from = { at: beat.way[step - 1], up: fighter.up };
      more.push(...enterStanding(battle, fighter, from, draw, isStep && 'lands', !isStep));
    }
    fighter.at = end;
  }
  return more;
}

/**
 * What the lasting areas a fighter is in do to it as its turn starts or ends, and the glare of a wall it starts its
 * turn near (see `glareOn`), and ice it starts that on (see `slipOn`).
 */
export function standIn(battle: Battle, fighter: Fighter, when: 'start' | 'end', draw: Draw): Beat[] {
  const beats = [...battle.standing].flatMap((standing) => [
    ...(when === 'start' ? glareOn(battle, standing, fighter, draw) : []),
    ...catchBy(battle, standing, fighter, draw, when),
  ]);
  return when === 'start' ? [...beats, ...slipOn(battle, fighter, draw)] : beats;
}

/**
 * What a standing spell does to a fighter in it at a time it asks its save (see `StaysAsked`).
 *
 * One that asks `once` asks a creature but once a turn, whatever brings it on, and any other asks as a creature enters
 * it but the first time on a turn, unless it asks at each entry. One holding a spell in an area that has it keep hold
 * rolls for that first. One that has gone `across` it asks of, though it is not in it. One that is its caster's aura
 * does nothing while the caster is incapacitated (see `Spell.aura`), and webs do nothing to those they do not bind (see
 * `CreatureTrait.webs`), nor does one do anything to those inured to it (see `SaveAsked.inures`), who are rid of what
 * it laid on them as they come to be. One that `holds` deals what that says to whoever starts a turn in it under a
 * condition of its laying, in place of the save, and one that `carries` those it has hold of asks nothing more of them.
 * Whoever lies in it with no hit points left it asks as well (see `isStillCreature`). One that heals as well shines on
 * whoever its caster has it with either of its lights (see `lightOn`).
 * One that goes off once does nothing more after that (see `StaysAsked.springs`).
 */
export function catchBy(
  battle: Battle,
  standing: StandingSpell,
  fighter: Fighter,
  draw: Draw,
  when: ZoneAsk,
  across = false
): Beat[] {
  const spell = spellLeft(battle.spellOf, standing);
  const source = fighterOf(battle, standing.from);
  const stays = spell?.stays;
  if (!saveOfArea(spell) || !source || !stays) return [];
  const isHeld = isHeldIn(standing, fighter);
  const holds = when === 'start' && isHeld ? stays.holds : undefined;
  if (!holds && !asksAt(stays, when)) return [];
  if (when === 'enter' && stays.onOwnTurn && battle.turn !== fighter.id) return [];
  if (stays.carries && isHeld && !holds) return [];
  if (standing.sprung) return [];
  if (stays.holdsOne && battle.fighters.some((one) => isHeldIn(standing, one))) return [];
  if (spell.aura && !canAct(source)) return [];
  if (!isStillCreature(fighter) || !touches(battle, standing, fighter)) return [];
  if (spell.madeOf === 'webs' && isAtHomeInWebs(fighter, 'walks', 'slips')) return [];
  const counted = !holds && (stays.once === true || (when === 'enter' && stays.eachEntry !== true));
  if (counted && standing.caught?.includes(fighter.id)) return [];
  if (spell.inures && isInured(fighter, spell.id, source)) return [];
  if (stays.notTwice && isHeld) return [];
  if (!across && !liesIn(battle, standing, fighter, when)) return [];
  const light = spell.orHeals ? lightOn(battle, source, fighter, spell.id, true) : undefined;
  if (spell.orHeals ? !light : stays.atWill && !isForced(battle, source, fighter, spell.id)) return [];
  if (counted) (standing.caught ??= []).push(fighter.id);
  if (stays.springs) standing.sprung = true;
  if (light === 'healing-light') {
    learnOf(battle, standing, fighter);
    const plus = standing.plus + (standing.gentle ?? 0);
    return healInLight(battle, source, fighter, { spell, level: standing.level, plus }, draw);
  }
  if (holds) {
    const lasting = { name: spell.id, by: source.id, level: standing.level };
    return inflict(battle, source, fighter, holds, lasting, { magical: true }, draw);
  }
  return [...keepHold(battle, standing, stays, fighter, draw), ...askOf(battle, standing, [fighter], draw)];
}

/** Whether a fighter is in the area of the spell left on the board that laid something on it. */
export function isInAreaOf(battle: Battle, fighter: Fighter, { name, from }: Pick<EffectOn, 'name' | 'from'>): boolean {
  return battle.standing.some((one) => one.spell === name && one.from === from && liesIn(battle, one, fighter));
}

/**
 * Has a glyph go off as somebody sets it off: what it does is asked of everybody in its area at once, whoever they are.
 * One that glows from then on lies there for so long, asking it of those who come into it or end a turn in it, and any
 * other is over. One that keeps another spell lets that loose at whoever set it off instead (see `letLoose`).
 */
function goOff(battle: Battle, standing: StandingSpell, by: Fighter, draw: Draw): Beat[] {
  const spell = spellLeft(battle.spellOf, standing);
  const source = fighterOf(battle, standing.from);
  const area = spell && areaOfSpell(spell, standing.level);
  const { centre } = standing;
  if (!spell || !source || !area || centre === undefined) return [];
  const keeps = standing.glyph?.keeps;
  standing.glyph = undefined;
  const told: Beat = { is: 'works', who: by.id, name: spell.id, wrought: { is: 'wentOff', at: centre } };
  if (keeps) {
    const over = endSpell(battle, source.id, spell.id, standing);
    return [told, ...over, ...letLoose(battle, standing, by, keeps, draw)];
  }
  const { cells, caught } = caughtIn(battle, source, area, centre, spell, false);
  standing.cells = cells;
  const glows = spell.works?.does === 'inscribes' ? spell.works.glows : undefined;
  if (glows !== undefined) {
    standing.turns = glows;
    standing.caught = caught.map(({ id }) => id);
  }
  return [
    told,
    ...askOf(battle, standing, caught, draw),
    ...(glows === undefined ? endSpell(battle, source.id, spell.id, standing) : []),
  ];
}

/**
 * Whether a caster has what a spell of its left ask its save of somebody (see `StaysAsked.atWill`): of a foe as it
 * likes, and of nobody of its own side.
 */
function isForced(battle: Battle, caster: Fighter, { id, side }: Fighter, name: string): boolean {
  if (side === caster.side) return false;
  return decides(battle, caster, { is: 'forces', who: id, name }, { id: 'forces', name }, () => true);
}

/** The save the area a spell left asks: its own where it says, or else the spell's. */
function saveOfArea(spell: Spell | undefined): StaysAsked['save'] {
  return spell?.stays?.save ?? spell?.save;
}

/**
 * Has some fighters roll the save of what a spell left against it, as its caster cast it, or deals them what the area
 * deals with no save. One made to flee it flees the middle of it, where it is a glyph that has gone off. What is gone
 * after dealing so much goes once the damage it has dealt comes to that.
 */
function askOf(battle: Battle, standing: StandingSpell, those: Fighter[], draw: Draw): Beat[] {
  const spell = spellLeft(battle.spellOf, standing);
  const source = fighterOf(battle, standing.from);
  const save = saveOfArea(spell);
  if (!spell || !save || !source) return [];
  for (const one of those) learnOf(battle, standing, one);
  const fail = harmOfArea(source, spell, standing.level);
  const hold = spell.hold && scaled(source, castAgain(spell, standing.level)).hold;
  const { dc, turns, held, level } = standing;
  const origin = standing.centre === undefined ? undefined : { at: standing.centre, span: 1 };
  const beats: Beat[] = [];
  const tell = (beat: Beat): void => void beats.push(beat);
  const rethrows = isUp(source) ? empowering(battle, source, castAgain(spell, level), draw, tell) : undefined;
  const adding = () => ({ plus: addedToAll(standing.adds), ...(rethrows ? { rethrows } : {}) });
  const from = { name: spell.id, ...magicOf(spell), dc, turns, held, level, along: standing.toward, origin };
  const asked = { ...spell, dc, fail, hold };
  const lasting = { name: spell.id, by: source.id, turns, held, level };
  for (const ones of save === 'none' ? those.map((one) => [one]) : [those]) {
    const dealt =
      save === 'none'
        ? inflict(battle, source, ones[0], fail ?? {}, lasting, { magical: true, ...adding() }, draw)
        : askSaves(battle, source, ones, { ...asked, save }, { ...from, ...adding() }, draw);
    noteAdded(standing.adds, spell.id, dealt);
    beats.push(...dealt);
  }
  const isOfIt = (one: EffectOn): boolean => one.name === spell.id && one.from === source.id;
  for (const one of those) {
    beats.push(...biteWithVenom(battle, source, standing, one, beats, draw));
    if (spell.inures?.after === 'made' && isInured(one, spell.id, source)) beats.push(...dropEffects(one, isOfIt));
    if (spell.namesKinds) for (const on of one.effects) if (isOfIt(on)) on.spot = standing.centre;
    if (spell.works?.does !== 'inscribes') continue;
    for (const on of one.effects) if (isOfIt(on) && on.flees) on.spot = standing.centre;
  }
  const most = spell.stays?.deals;
  if (most === undefined) return beats;
  const harm = beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.name === spell.id ? beat.amount : 0), 0);
  standing.dealt = (standing.dealt ?? 0) + harm;
  if (standing.dealt < most) return beats;
  const out = dropStanding(battle, (one) => one !== standing);
  return [...beats, { is: 'fade', who: standing.from, spell: standing.spell }, ...out, ...leftBehind(battle)];
}

/** What the area a spell left deals, cast at a level: what it deals in place of the spell's own, where it says. */
export function harmOfArea(source: Fighter, spell: Spell, level: number): HitEffect | undefined {
  const { fail, dice } = spell.stays ?? {};
  const own = fail ? { ...spell, fail, slot: { ...spell.slot, dice } } : spell;
  return scaled(source, castAgain(own, level)).fail;
}

/** A spell cast at a level, for how much its slot makes of what it does. */
function castAgain(spell: Spell, level: number): SpellCast {
  return { spell, known: { spell: spell.id }, level, dc: 0, bonus: 0, plus: 0 };
}

/**
 * Has one holding a spell in an area that asks it to keep hold roll a constitution save against the area, or let the
 * spell go.
 */
function keepHold(battle: Battle, standing: StandingSpell, stays: StaysAsked, fighter: Fighter, draw: Draw): Beat[] {
  if (stays.holdSave !== true || fighter.holding === undefined || !holdsBack(battle, standing, fighter)) return [];
  const save = rollToHold(battle, fighter, fighter.holding, standing.dc, standing.from, draw);
  return save.made ? [save.beat] : [save.beat, ...stopHolding(battle, fighter)];
}

/**
 * Rolls the areas a caster's spells leave that drift away from it as its turn starts, so many feet:
 * straight away from it, or, for one it steers, and for one whose middle it stands on, the way away
 * from it that covers the most of its foes past its friends. An area stops at a wall or the edge of the
 * ground. Those it comes over are asked its save where it meets them.
 */
export function driftStanding(battle: Battle, caster: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    const spell = spellLeft(battle.spellOf, standing);
    const feet = spell?.stays?.drifts;
    const area = spell ? areaOfSpell(spell, standing.level) : undefined;
    if (standing.from !== caster.id || !feet || !area || standing.centre === undefined || !standing.cells) continue;
    const centre = driftedTo(battle, caster, standing.centre, area, feet, spell?.stays?.steered === true);
    if (centre === standing.centre) continue;
    const moved = feetBetween(battle.ground.grid, { at: standing.centre, span: 1 }, { at: centre, span: 1 });
    beats.push({ is: 'drift', who: caster.id, spell: standing.spell, feet: moved });
    beats.push(...moveStanding(battle, standing, area, caster, centre, draw));
  }
  return beats;
}

/**
 * Puts the middle of what a spell left at a cell, taking those it has hold of along where it `carries` them, and asks
 * its save of those it comes over where it meets them.
 */
function moveStanding(
  battle: Battle,
  standing: StandingSpell,
  area: EffectArea,
  from: Footing,
  centre: number,
  draw: Draw
): Beat[] {
  const before = battle.fighters.filter((one) => liesIn(battle, standing, one));
  const carries = battle.spellOf(standing.spell)?.stays?.carries === true;
  const along = carries ? carryAlong(battle, standing, standing.centre ?? centre, centre) : [];
  const cells = cellsOfArea(battle.ground, area, from, centre);
  standing.cells = withGaps(battle.ground.grid, standing, standing.centre ?? centre, centre, cells);
  standing.centre = centre;
  return [
    ...along,
    ...leftBehind(battle),
    ...battle.fighters
      .filter((one) => !before.includes(one))
      .flatMap((one) => catchBy(battle, standing, one, draw, 'meet')),
  ];
}

/** Where a caster may move what its spell left (see `StaysMoved`), and the way it goes to each place. */
export interface ShiftReach {
  readonly cells: readonly number[];
  wayTo(cell: number): number[];
}

const NOWHERE: ShiftReach = { cells: [], wayTo: () => [] };

/** Where a caster may move what its spell left, as the spell says it is moved. */
export function shiftReachOf(battle: Battle, standing: StandingSpell): ShiftReach {
  const moves = battle.spellOf(standing.spell)?.stays?.moves;
  const { centre } = standing;
  if (!moves || centre === undefined) return NOWHERE;
  if (standing.points) return lightsReach(battle, standing, centre, moves);
  if (moves.rolls) return rollingReach(battle, centre, moves.feet);
  const caster = fighterOf(battle, standing.from);
  const { double } = standing;
  if (double) return doubleReach(battle, centre, double.span, feetMoved(battle, caster, moves));
  if (moves.barred) return barredReach(battle, centre, moves.feet);
  const { cells, wayTo } = keptTo(liftedReach(battle, centre, moves.feet), mayComeTo(battle, standing, caster));
  const { within } = moves;
  if (within === undefined || !caster) return { cells, wayTo };
  const isPast = feetBetween(battle.ground.grid, caster, { at: centre, span: 1 }) > within;
  if (moves.near && isPast) return NOWHERE;
  const near = cells.filter((at) => feetBetween(battle.ground.grid, caster, { at, span: 1 }) <= within);
  return { cells: near, wayTo: (cell) => (near.includes(cell) ? wayTo(cell) : []) };
}

/**
 * Whether what a spell left may be moved to a cell: anywhere, but for one that takes up its space, which comes to none
 * anybody stands in, and one that has to come to a space its caster sees (see `StaysMoved.seen`).
 */
function mayComeTo(battle: Battle, standing: StandingSpell, caster: Fighter | undefined): (cell: number) => boolean {
  const { area, stays } = battle.spellOf(standing.spell) ?? {};
  const span = area?.span ?? 1;
  return (at) =>
    (!area?.unoccupied || isOpenSpace(battle, { at, span })) &&
    (!stays?.moves?.seen || (caster !== undefined && canSeeAt(battle, caster, { at, span })));
}

/** What of a reach is left where some cells of it alone will do. */
function keptTo({ cells, wayTo }: ShiftReach, isOne: (cell: number) => boolean): ShiftReach {
  const kept = cells.filter(isOne);
  const within = new Set(kept);
  return { cells: kept, wayTo: (cell) => (within.has(cell) ? wayTo(cell) : []) };
}

/**
 * Every cell the first of the lights a spell put up may be moved to, the others going alongside it (see
 * `Spell.places`): up to so many feet from where it is and within the spell's range of its caster, and none of them
 * going off the board or into a wall.
 */
function lightsReach(battle: Battle, standing: StandingSpell, centre: number, moves: StaysMoved): ShiftReach {
  const { ground } = battle;
  const caster = fighterOf(battle, standing.from);
  const range = battle.spellOf(standing.spell)?.range ?? 0;
  const inRange = (cell: number): boolean =>
    caster !== undefined && feetBetween(ground.grid, caster, { at: cell, span: 1 }) <= range;
  const cells = liftedReach(battle, centre, moves.feet).cells.filter(
    (cell) =>
      inRange(cell) &&
      movedAlong(ground.grid, standing.points ?? [], centre, cell).every((at) => !groundIs(ground, at, GROUND.solid))
  );
  const within = new Set(cells);
  return { cells, wayTo: (cell) => (within.has(cell) ? [centre, cell] : []) };
}

/** Cells moved the way and as far as one cell to another: -1 for one that goes off the board. */
export function movedAlong(grid: CellGrid, cells: readonly number[], from: number, to: number): number[] {
  const across = (to % grid.cols) - (from % grid.cols);
  const down = Math.floor(to / grid.cols) - Math.floor(from / grid.cols);
  return cells.map((cell) => cellIndexOf(grid, (cell % grid.cols) + across, Math.floor(cell / grid.cols) + down));
}

/** Every cell there is a way of so many feet to through the air, round whatever is solid. */
export function barredReach({ ground }: Battle, centre: number, feet: number): ShiftReach {
  const reach = reachOf(ground, { at: centre, span: 1, flies: true }, feet);
  const cells = [...ground.cells.keys()].filter((cell) => cell !== centre && reach.feet[cell] < Infinity);
  return {
    cells,
    wayTo: (cell) => (cell !== centre && reach.feet[cell] < Infinity ? [centre, ...wayTo(reach, cell)] : []),
  };
}

/** Every cell up to so many feet from a middle that is not in a wall, gone to straight. */
function liftedReach(battle: Battle, centre: number, feet: number): ShiftReach {
  const { ground } = battle;
  const from = { at: centre, span: 1 };
  const cells = [...ground.cells.keys()].filter(
    (cell) =>
      cell !== centre &&
      !groundIs(ground, cell, GROUND.solid) &&
      feetBetween(ground.grid, from, { at: cell, span: 1 }) <= feet
  );
  const within = new Set(cells);
  return { cells, wayTo: (cell) => (within.has(cell) ? [centre, cell] : []) };
}

/** How many cells of a drop in a row a thing rolled along the ground jumps across: ten feet of it. */
const LEAP_CELLS = 2;

/**
 * Every cell a thing rolled along the ground gets to within so many feet, and the creatures it may roll into.
 * A step is five feet whichever way it goes; it keeps out of walls, shut doors and those about who are no part
 * of the fight, cuts no corner of a wall, and jumps a drop two cells across but stops over none. It rolls into
 * the first creature in its way, from a cell it could stop at, and goes no further.
 */
function rollingReach(battle: Battle, centre: number, feet: number): ShiftReach {
  const { ground } = battle;
  const { grid } = ground;
  const layers = LEAP_CELLS + 1;
  const spent = new Float64Array(ground.cells.length * layers).fill(Infinity);
  const back = new Int32Array(ground.cells.length * layers).fill(-1);
  const rams = new Map<number, number>();
  const creatures = new Set(battle.fighters.flatMap((one) => (one.dead || one.gone ? [] : footprintOf(grid, one))));
  const about = new Set((battle.about ?? []).flatMap((one) => footprintOf(grid, one)));
  const open = (cell: number): boolean =>
    cell >= 0 && !groundIs(ground, cell, GROUND.solid | GROUND.door) && !about.has(cell);
  const queue = [centre * layers];
  spent[centre * layers] = 0;
  for (let head = 0; head < queue.length; head++) {
    const state = queue[head];
    const at = Math.floor(state / layers);
    const col = at % grid.cols;
    const row = Math.floor(at / grid.cols);
    for (const [dx, dy] of NEIGHBOURS) {
      const next = cellIndexOf(grid, col + dx, row + dy);
      const cost = spent[state] + FEET_A_CELL;
      if (!open(next) || cost > feet) continue;
      if (dx !== 0 && dy !== 0 && (!open(cellIndexOf(grid, col + dx, row)) || !open(cellIndexOf(grid, col, row + dy))))
        continue;
      if (creatures.has(next)) {
        if (state % layers === 0 && !rams.has(next)) rams.set(next, state);
        continue;
      }
      const leap = groundIs(ground, next, GROUND.gap) ? (state % layers) + 1 : 0;
      const into = next * layers + leap;
      if (leap > LEAP_CELLS || spent[into] <= cost) continue;
      spent[into] = cost;
      back[into] = state;
      queue.push(into);
    }
  }
  const lastOf = (cell: number): number =>
    rams.get(cell) ?? (cell !== centre && spent[cell * layers] < Infinity ? cell * layers : -1);
  const cells = [...ground.cells.keys()].filter((cell) => lastOf(cell) >= 0);
  return {
    cells,
    wayTo: (cell) => {
      const way: number[] = [];
      for (let state = lastOf(cell); state >= 0; state = back[state]) way.unshift(Math.floor(state / layers));
      return rams.has(cell) ? [...way, cell] : way;
    },
  };
}

/** Where what a spell left comes to as its caster moves it to a cell, the way it goes, and whom it rolls into. */
export function whereShifted(
  battle: Battle,
  standing: StandingSpell,
  to: number,
  reach = shiftReachOf(battle, standing)
): { way: number[]; end: number; rammed?: Fighter } | null {
  if (battle.spellOf(standing.spell)?.stays?.moves?.turns) return turnedTo(battle, standing, to);
  const way = reach.wayTo(to);
  if (way.length < 2) return null;
  const rolls = battle.spellOf(standing.spell)?.stays?.moves?.rolls === true;
  const rammed = rolls
    ? battle.fighters.find((one) => !one.dead && !one.gone && footprintOf(battle.ground.grid, one).includes(to))
    : undefined;
  const path = rammed ? way.slice(0, -1) : way;
  return { way: path, end: path[path.length - 1], ...(rammed ? { rammed } : {}) };
}

/**
 * Moves what a spell left to a cell as its caster has it (see `StaysMoved`): what it comes over is asked
 * where it meets those, what burns sets alight what it rolls over, and one it rolls into makes its save.
 */
export function shiftStanding(
  battle: Battle,
  caster: Fighter,
  standing: StandingSpell,
  to: number,
  draw: Draw
): Beat[] {
  const spell = spellLeft(battle.spellOf, standing);
  if (spell?.stays?.moves?.turns) return veer(battle, caster, standing, to);
  const shifted = whereShifted(battle, standing, to);
  if (standing.double) return shifted ? sendDouble(battle, caster, standing, shifted.end) : [];
  if (standing.points) return shifted ? shiftLights(battle, caster, standing, standing.points, shifted) : [];
  const area = spell ? areaOfSpell(spell, standing.level) : undefined;
  if (!spell || !area || !shifted || standing.centre === undefined) return [];
  const { way, end, rammed } = shifted;
  const feet = spell.stays?.moves?.rolls
    ? (way.length - 1) * FEET_A_CELL
    : feetBetween(battle.ground.grid, { at: standing.centre, span: 1 }, { at: end, span: 1 });
  return [
    { is: 'shift', who: caster.id, spell: standing.spell, feet },
    ...(isFiery(spell.fail) ? burn(battle, way.slice(1), caster, draw) : []),
    ...(spell.ignites ? igniteTies(battle, way.slice(1)) : []),
    ...moveStanding(battle, standing, area, caster, end, draw),
    ...(rammed ? askOf(battle, standing, [rammed], draw) : []),
  ];
}

/** Moves the lights a spell put up the way the first of them goes, the others going alongside it. */
function shiftLights(
  battle: Battle,
  caster: Fighter,
  standing: StandingSpell,
  points: readonly number[],
  { way, end }: { way: number[]; end: number }
): Beat[] {
  const { grid } = battle.ground;
  standing.points = movedAlong(grid, points, way[0], end);
  standing.centre = end;
  const feet = feetBetween(grid, { at: way[0], span: 1 }, { at: end, span: 1 });
  return [{ is: 'shift', who: caster.id, spell: standing.spell, feet }];
}

/**
 * Where a line going out from its caster comes to be turned toward, as the caster turns it to a cell: any cell of the
 * board off the caster's own space.
 */
function turnedTo(battle: Battle, standing: StandingSpell, to: number): { way: number[]; end: number } | null {
  const source = fighterOf(battle, standing.from);
  const { grid, cells } = battle.ground;
  if (!source || to < 0 || to >= cells.length || footprintOf(grid, source).includes(to)) return null;
  return { way: [to], end: to };
}

/**
 * Turns a line a spell left going out from its caster toward a cell, as the caster has it: it asks nothing of those it
 * comes to lie on, but at the times its spell says.
 */
function veer(battle: Battle, caster: Fighter, standing: StandingSpell, to: number): Beat[] {
  if (!turnedTo(battle, standing, to)) return [];
  standing.toward = wayToward(battle.ground.grid, caster, to);
  return [{ is: 'veer', who: caster.id, spell: standing.spell }];
}

/** Where the middle of a drifting area comes to, rolling so many feet a cell at a time. */
function driftedTo(
  battle: Battle,
  caster: Fighter,
  centre: number,
  area: EffectArea,
  feet: number,
  steered: boolean
): number {
  const { grid } = battle.ground;
  const away = awayFrom(battle, caster, centre);
  const ways = steered || !away ? [...(away ? [away] : []), ...NEIGHBOURS] : [away];
  const far = (at: number) => feetBetween(grid, caster, { at, span: 1 });
  const going = ways
    .map((way) => roll(battle, centre, way, feet / FEET_A_CELL))
    .filter((at, index, all) => all.indexOf(at) === index && far(at) > far(centre));
  if (going.length < 2) return going[0] ?? centre;
  const worth = (at: number) =>
    coveredBy(battle, area, caster, at).reduce((sum, one) => sum + (one.side === caster.side ? -1 : 1), 0);
  let best = going[0];
  let most = worth(best);
  for (const at of going.slice(1)) {
    const gain = worth(at);
    if (gain > most) [best, most] = [at, gain];
  }
  return best;
}

/** The way straight away from a caster, a cell at a time, or nothing where it stands on the middle. */
function awayFrom(battle: Battle, caster: Fighter, centre: number): readonly [number, number] | null {
  const { cols } = battle.ground.grid;
  const dx = (centre % cols) + 0.5 - ((caster.at % cols) + caster.span / 2);
  const dy = Math.floor(centre / cols) + 0.5 - (Math.floor(caster.at / cols) + caster.span / 2);
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far < 0.5) return null;
  return [Math.round(dx / far), Math.round(dy / far)];
}

/** Where a middle comes to, rolled some cells one way, stopping short of a wall or the edge. */
function roll(battle: Battle, centre: number, [dx, dy]: readonly [number, number], cells: number): number {
  const { grid } = battle.ground;
  let at = centre;
  for (let step = 0; step < cells; step++) {
    const col = (at % grid.cols) + dx;
    const row = Math.floor(at / grid.cols) + dy;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = row * grid.cols + col;
    if (groundIs(battle.ground, next, GROUND.solid)) break;
    at = next;
  }
  return at;
}

/** The fighters still up that an area with its middle at a cell would lie on. */
function coveredBy(battle: Battle, area: EffectArea, caster: Fighter, centre: number): Fighter[] {
  const cells = new Set(cellsOfArea(battle.ground, area, caster, centre));
  return battle.fighters.filter(
    (one) => isUp(one) && catchesIn(battle, caster, cells, one) && reachesUpTo(battle.ground, area, caster, centre, one)
  );
}

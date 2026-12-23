import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { canAct, isHere, settleBack } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, hasLine } from '@axe/domain/rules5e/battle-ground';
import { crossCircles } from '@axe/domain/rules5e/circle-crossing';
import {
  canSee,
  canSeeAt,
  feetLeft,
  GONE,
  isAwayForGood,
  isUnteleported,
  recall,
} from '@axe/domain/rules5e/conditions';
import { isKeptAway } from '@axe/domain/rules5e/forbidden-ground';
import { type EffectFrom, inflict } from '@axe/domain/rules5e/harm';
import { type HitEffect, ROUNDS_WITHOUT_END, type Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { isFreeFor } from '@axe/domain/rules5e/striding';
import { stepTo } from '@axe/domain/rules5e/walking';

/**
 * How a spell takes its caster, and those who go with it, a long way at once: to a place it knows, by how well it knows
 * that; to a place it hallowed to come back to, or the hallowing of that; from a tree to another; off to another plane;
 * or back from there.
 */
export type Travel = 'teleports' | 'recalls' | 'hallows' | 'roots' | 'leaves' | 'returns';

export const TRAVELS: readonly Travel[] = ['teleports', 'recalls', 'hallows', 'roots', 'leaves', 'returns'];

/** How a teleport over a distance came out: as it was meant, off the mark, somewhere much like it, or gone wrong. */
export type Landing = 'on' | 'off' | 'similar' | 'mishap';

/** The highest face of a d100 each way of landing comes up on, by how well the place gone to is known. */
const LANDINGS: Readonly<Record<'seen' | 'visited', readonly (readonly [Landing, number])[]>> = {
  seen: [
    ['mishap', 5],
    ['similar', 13],
    ['off', 24],
    ['on', 100],
  ],
  visited: [
    ['mishap', 43],
    ['similar', 53],
    ['off', 73],
    ['on', 100],
  ],
};
const MISHAP: HitEffect = { damage: [{ dice: '3d10', type: 'force' }] };
/** The most mishaps one after another before a spell takes those it does somewhere all the same. */
const MOST_MISHAPS = 20;

/** The rounds it takes to walk a mile, at three of them an hour. */
const ROUNDS_A_MILE = 200;

/** How many go along with whoever casts each at the most, and how near they are to it. */
const COMPANY: Readonly<Record<'teleports' | 'recalls' | 'leaves', { most: number; feet: number }>> = {
  teleports: { most: 8, feet: 10 },
  recalls: { most: 5, feet: FEET_A_CELL },
  leaves: { most: 8, feet: FEET_A_CELL },
};

/** How near a tree has to be to the caster of a spell that goes by them, and the feet it takes to step into one. */
const BY_TREE_FEET = 10;
const INTO_TREE_FEET = 5;
/** The feet somebody walks in a round, with no fight on. */
const PACE_FEET = 30;
/** The seconds a round is. */
const ROUND_S = 6;
/** How near what is hallowed has to be for a place to be a temple. */
const HALLOWED_FEET = 30;

/** Whether a spell that takes its caster somewhere has anywhere to, or anything to do, where it stands now. */
export function mayTravel(battle: Battle, caster: Fighter, spell: Spell, does: Travel): boolean {
  if (does === 'returns') return caster.effects.some((one) => bringsBack(spell, one)) && !isKeptAway(battle, caster);
  if (!isHere(caster)) return false;
  if (does === 'recalls') return sanctuaryOf(battle, caster, spell) !== undefined;
  if (does === 'hallows') return !isOfTemples(spell) || isAtHallowed(battle, caster);
  if (does !== 'roots') return true;
  const steps = battle.leisure === true || feetLeft(battle, caster) >= INTO_TREE_FEET;
  return steps && treesBy(battle, caster).length > 0;
}

/** Whether a spell brings one back that an effect keeps on another plane: any does, and something magic whom it took. */
function bringsBack({ id, notSpell }: Spell, one: EffectOn): boolean {
  return isAwayForGood(one) && (!notSpell || one.ownWay === id);
}

/**
 * Whether a spell that is pointed at a place takes its caster to a cell: one with room that it knows, by itself or a
 * tree.
 */
export function mayTravelTo(battle: Battle, caster: Fighter, does: Travel, at: number): boolean {
  if (at === caster.at || !isFreeFor(battle, caster, at)) return false;
  if (battle.floor?.isKnown(at) === false && !canSeeAt(battle, caster, spotAt(caster, at))) return false;
  if (does !== 'roots') return true;
  const { grid, trees = [] } = battle.ground;
  const from = treesBy(battle, caster);
  return trees.some(
    (tree) => feetBetween(grid, tree, spotAt(caster, at)) <= FEET_A_CELL && from.some((one) => one !== tree)
  );
}

/** Has a spell take its caster, and those who go with it, where it does. */
export function travel(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  does: Travel,
  at: number | undefined,
  { from, left }: { readonly from: EffectFrom; readonly left: StandingSpell },
  draw: Draw
): Beat[] {
  if (!mayTravel(battle, caster, spell, does)) return [];
  const told = (wrought: Extract<Beat, { is: 'works' }>['wrought']): Beat => {
    return { is: 'works', who: caster.id, name: spell.id, wrought };
  };
  switch (does) {
    case 'returns': {
      const along = battle.fighters.filter((one) => one !== caster && one.effects.some(leftWith(caster)));
      caster.gone = true;
      return [told({ is: 'returned' }), ...[caster, ...along].flatMap((one) => comeHome(battle, one, draw))];
    }
    case 'hallows':
      battle.standing = battle.standing.filter((one) => one.from !== caster.id || one.spell !== spell.id);
      battle.standing.push({ ...left, centre: caster.at, turns: ROUNDS_WITHOUT_END, forGood: true });
      return [told({ is: 'hallowed' })];
    case 'recalls': {
      const to = sanctuaryOf(battle, caster, spell);
      const company = companyOf(battle, caster, COMPANY.recalls);
      return to === undefined ? [] : [told({ is: 'recalled' }), ...arrive(battle, [caster, ...company], to, draw)];
    }
    case 'roots': {
      if (at === undefined || !mayTravelTo(battle, caster, does, at)) return [];
      const those = [caster, ...thoseByTree(battle, caster, spell)];
      caster.spent.feet += INTO_TREE_FEET;
      return [told({ is: 'rooted' }), ...arrive(battle, those, at, draw)];
    }
    case 'leaves': {
      const company = spell.on === 'self' ? [] : companyOf(battle, caster, COMPANY.leaves, true);
      const away: HitEffect = { away: true };
      const by = spell.notSpell ? { ...from, ownWay: spell.id } : from;
      return [
        told({ is: 'left', many: company.length }),
        ...[caster, ...company].flatMap((one) => inflict(battle, caster, one, away, by, { magical: true }, draw)),
      ];
    }
    case 'teleports':
      return at === undefined || !mayTravelTo(battle, caster, does, at)
        ? []
        : teleport(battle, caster, spell, at, from, draw);
  }
}

/** Has somebody come back from another plane, beside whatever keeps it from where it left. */
function comeHome(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const beats = recall(battle, one);
  const { isOver, shut, beats: asked } = crossCircles(battle, one, null, one, draw);
  return [...beats, ...asked, ...(isOver ? [] : settleBack(battle, one, shut))];
}

/** Whether an effect keeps the one it is on where a caster took it along to off on another plane. */
function leftWith({ id }: Fighter): (one: EffectOn) => boolean {
  return (one) => isAwayForGood(one) && one.from === id && !one.bound;
}

/** The seconds those out of the world by a teleport off the mark take to walk back, by what came of casting it. */
export function secondsBack(beats: readonly Beat[]): number {
  const miles = beats.flatMap((beat) =>
    beat.is === 'works' && 'miles' in beat.wrought ? (beat.wrought.miles ?? 0) : 0
  );
  return Math.max(0, ...miles) * ROUNDS_A_MILE * ROUND_S;
}

/**
 * Has a spell teleport its caster and those by it to a place, by the d100 rolled for how well it knows that: harmed and
 * rolled for anew at a mishap; to the nearest place out of sight of there where that is only much like it; and off the
 * mark as each of the rules has it, by a share of the way in one of the eight ways, or miles off, to walk back from.
 */
function teleport(battle: Battle, caster: Fighter, spell: Spell, at: number, from: EffectFrom, draw: Draw): Beat[] {
  const group = [caster, ...companyOf(battle, caster, COMPANY.teleports)];
  const row = LANDINGS[canSeeAt(battle, caster, spotAt(caster, at)) ? 'seen' : 'visited'];
  const beats: Beat[] = [];
  for (let times = 0; ; times++) {
    const face = rollDie(100, draw);
    const how = times < MOST_MISHAPS ? (row.find(([, most]) => face <= most)?.[0] ?? 'on') : 'on';
    const told = (miles?: number): void => {
      const wrought = { is: 'teleported' as const, how, face, ...(miles === undefined ? {} : { miles }) };
      beats.push({ is: 'works', who: caster.id, name: spell.id, wrought });
    };
    if (how === 'mishap') {
      told();
      for (const one of group) beats.push(...inflict(battle, caster, one, MISHAP, from, { magical: true }, draw));
      continue;
    }
    if (how === 'off' && battle.edition === '5.2.1') {
      const miles = rollDie(12, draw) + rollDie(12, draw);
      told(miles);
      return [...beats, ...group.filter(({ dead }) => !dead).flatMap((one) => strand(one, from, miles))];
    }
    told();
    const to =
      how === 'on' ? at : how === 'similar' ? likeSpace(battle, caster, at) : offTheMark(battle, caster, at, draw);
    return [...beats, ...arrive(battle, group, to, draw)];
  }
}

/**
 * Has somebody be miles off, out of the adventure for as long as it takes to walk back, whatever fight ends meanwhile.
 */
function strand(one: Fighter, from: EffectFrom, miles: number): Beat[] {
  one.gone = true;
  one.effects.push({ name: GONE, from: from.by, turns: miles * ROUNDS_A_MILE, until: 'cured' });
  return [{ is: 'gone', who: one.id }];
}

/** Whether somebody has been set down miles off, and is on the way back (see `strand`). */
export function isMilesOff({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ name, turns, until }) => name === GONE && turns !== undefined && until === 'cured');
}

/** The place much like another that is nearest to it: one nobody sees from there. */
function likeSpace(battle: Battle, caster: Fighter, at: number): number {
  const there = spotAt(caster, at);
  return nearestTo(battle, caster, at, (cell) => !hasLine(battle.ground, there, spotAt(caster, cell))) ?? at;
}

/** Where one lands who comes out by so many hundredths of the way off a place, one of the eight ways off it. */
function offTheMark(battle: Battle, caster: Fighter, at: number, draw: Draw): number {
  const { cols, rows } = battle.ground.grid;
  const share = (rollDie(10, draw) * rollDie(10, draw)) / 100;
  const cells = Math.round((feetBetween(battle.ground.grid, caster, spotAt(caster, at)) / FEET_A_CELL) * share);
  const angle = ((rollDie(8, draw) - 1) * Math.PI) / 4;
  const within = (value: number, most: number): number => Math.max(0, Math.min(most - 1, value));
  const col = within((at % cols) + Math.sign(round(Math.sin(angle))) * cells, cols);
  const row = within(Math.floor(at / cols) - Math.sign(round(Math.cos(angle))) * cells, rows);
  return nearestTo(battle, caster, row * cols + col) ?? at;
}

/** A sine or a cosine without what is only the error of working it out. */
function round(value: number): number {
  return Math.abs(value) < 1e-9 ? 0 : value;
}

/** Has a caster come out at a cell, or as near as there is room, and those with it as near to it as there is. */
function arrive(battle: Battle, [caster, ...others]: readonly Fighter[], at: number, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of [caster, ...others]) {
    if (one.dead || one.gone) continue;
    const to = nearestTo(battle, one, at);
    if (to !== undefined && to !== one.at) beats.push(...stepTo(battle, one, to, draw));
  }
  return beats;
}

/** The cell nearest another where somebody has room that nobody else stands on, of those that `fits`. */
function nearestTo(
  battle: Battle,
  one: Fighter,
  at: number,
  fits: (cell: number) => boolean = () => true
): number | undefined {
  const { grid, cells } = battle.ground;
  const { cols } = grid;
  const off = (cell: number): number => {
    const apart = Math.hypot((cell % cols) - (at % cols), Math.floor(cell / cols) - Math.floor(at / cols));
    return feetBetween(grid, { at: cell, span: 1 }, { at, span: 1 }) + apart / cols;
  };
  let best: number | undefined;
  let far = Infinity;
  for (const cell of cells.keys()) {
    if (off(cell) >= far || !fits(cell) || !isFreeFor(battle, one, cell)) continue;
    far = off(cell);
    best = cell;
  }
  return best;
}

/**
 * Those of its side who go with a caster, the nearest first: those near enough it sees, or hand in hand in a circle.
 */
function companyOf(
  battle: Battle,
  caster: Fighter,
  { most, feet }: { readonly most: number; readonly feet: number },
  byHand = false
): Fighter[] {
  const { grid } = battle.ground;
  const others = battle.fighters.filter(
    (one) => one !== caster && one.side === caster.side && isHere(one) && !isUnteleported(battle, one)
  );
  if (!byHand) {
    const far = (one: Fighter): number => feetBetween(grid, caster, one);
    return others
      .filter((one) => far(one) <= feet && canSee(battle, caster, one))
      .sort((a, b) => far(a) - far(b))
      .slice(0, most);
  }
  const circle = [caster];
  for (const one of circle) {
    circle.push(...others.filter((other) => !circle.includes(other) && feetBetween(grid, one, other) <= feet));
  }
  return circle.slice(1, most + 1);
}

/**
 * Those of its side who step into the tree a caster opened too: whoever gets there on foot before it shuts, with no
 * fight on, and in one whoever is beside it already.
 */
function thoseByTree(battle: Battle, caster: Fighter, { lasts }: Spell): Fighter[] {
  const { grid } = battle.ground;
  const trees = treesBy(battle, caster);
  const reach = battle.leisure ? PACE_FEET * Math.max(1, lasts ?? 1) - INTO_TREE_FEET : FEET_A_CELL;
  return battle.fighters.filter((one) => {
    if (one === caster || one.side !== caster.side || !canAct(one)) return false;
    return trees.some((tree) => feetBetween(grid, one, tree) <= reach);
  });
}

function treesBy({ ground: { grid, trees = [] } }: Battle, caster: Fighter): Footing[] {
  return trees.filter((tree) => feetBetween(grid, caster, tree) <= BY_TREE_FEET);
}

/** Whether a spell hallows a place to come back to at a temple alone. */
function isOfTemples({ works }: Spell): boolean {
  return works?.does === 'hallows' && works.temple === true;
}

function isAtHallowed(battle: Battle, caster: Fighter): boolean {
  return (battle.floor?.things() ?? []).some(
    ({ hallowed, cells }) =>
      hallowed === true &&
      cells.some((at) => {
        const spot = { at, span: 1 };
        return feetBetween(battle.ground.grid, caster, spot) <= HALLOWED_FEET && hasLine(battle.ground, caster, spot);
      })
  );
}

function sanctuaryOf({ standing }: Battle, caster: Fighter, spell: Spell): number | undefined {
  return standing.find((one) => one.from === caster.id && one.spell === spell.id && one.forGood)?.centre;
}

function spotAt({ span }: Fighter, at: number): Footing {
  return { at, span };
}

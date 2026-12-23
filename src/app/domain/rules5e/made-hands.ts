import type { CheckAsked } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft } from '@axe/domain/rules5e/battle';
import {
  areApart,
  crowBetween,
  FEET_A_CELL,
  feetAbove,
  feetBetween,
  type Footing,
  footprintOf,
  gaitOn,
  hasLine,
  hasRoom,
  isInside,
  isUnshut,
  NEIGHBOURS,
  screenedBy,
  spaceOf,
} from '@axe/domain/rules5e/battle-ground';
import { canSeeAt, dropEffects, scoreOf } from '@axe/domain/rules5e/conditions';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { modifierOf, type Spell } from '@axe/domain/rules5e/rules-data';
import { runBetween } from '@axe/domain/rules5e/walls';
import { openCells } from '@axe/domain/rules5e/wards';

/** How many cells across a hand a spell made is, being large. */
const HAND_SPAN = 2;

const HAND_ID = /^hand:(.+)$/;

/** The name a hand somebody's spell made goes by: as a target, and as what holds the one it has hold of. */
export function handIdOf(by: string): string {
  return `hand:${by}`;
}

/** Whose spell made the hand a name is of; nothing for the name of anything else. */
export function handOwnerOf(id: string): string | undefined {
  return HAND_ID.exec(id)?.[1];
}

/** The space of a hand a spell made. */
export function handSpaceOf({ at = -1, within, hand }: StandingSpell): Footing {
  return spaceOfHand(at, hand?.up, within);
}

/**
 * The space of a hand with its first cell somewhere, so far up off the ground, within whatever its caster was within.
 */
export function spaceOfHand(at: number, up: number | undefined, within: string | undefined): Footing {
  return { at, span: HAND_SPAN, ...(up ? { up } : {}), ...(within === undefined ? {} : { within }) };
}

/**
 * The hands made by spells that are there: none that is where its magic is kept off, out of which it is gone for that.
 */
export function handsAbout(battle: Battle): StandingSpell[] {
  return battle.standing.filter((one) => {
    if (!one.hand || one.at === undefined) return false;
    const cells = spaceOf(battle.ground.grid, handSpaceOf(one));
    return openCells(battle, one, cells).length === cells.length;
  });
}

/** The hand somebody's spell made, where it is there (see {@link handsAbout}). */
export function handOf(battle: Battle, by: string): StandingSpell | undefined {
  return handsAbout(battle).find(({ from }) => from === by);
}

/** Those the hand somebody's spell made has hold of. */
export function heldByHandOf({ fighters }: Battle, by: string): Fighter[] {
  const id = handIdOf(by);
  return fighters.filter(
    (one) =>
      !one.dead && !one.gone && one.effects.some(({ from, condition }) => from === id && condition === 'grappled')
  );
}

/** Where a hand goes to: the first cell of its space, and how far up off the ground that is. */
export interface HandSpot {
  readonly at: number;
  readonly up?: number;
}

/** Where the hand a spell makes, or has made, may be had go. */
export interface MadeHandReach {
  /**
   * Where it goes to be within five feet of something that may be come at in any of some spots, with nothing between
   * them but where that is itself a wall: where it keeps hold of whoever it has hold of, where nobody else is, and as
   * near as may be, in that order; nothing where it gets nowhere near.
   */
  readonly beside: (spots: readonly Footing[], isWall?: boolean) => HandSpot | undefined;
  /** Every cell on the ground it gets to have the first of its space. */
  readonly over: () => ReadonlySet<number>;
  /** Where it goes to be between its caster and somebody, as near that one as it gets; nothing where it does not. */
  readonly before: (one: Footing) => HandSpot | undefined;
}

/**
 * Where the hand a spell makes may be had go as it is cast: from any space nobody is in that its caster sees within its
 * range, as far as it flies from there; or, once it is `standing`, from where it is.
 */
export function handReachOf(battle: Battle, caster: Fighter, spell: Spell, standing?: StandingSpell): MadeHandReach {
  const { ground } = battle;
  const { grid } = ground;
  const speed = spell.hand?.speed ?? 0;
  const within = standing ? standing.within : caster.within;
  const space = (at: number, up: number | undefined): Footing => spaceOfHand(at, up, within);
  const from = standing && handSpaceOf(standing);
  const flown = from && flownFrom(battle, from, speed);
  const others = battle.fighters.filter((one) => !one.dead && !one.gone);
  const isFree = (spot: Footing): boolean => others.every((one) => feetBetween(grid, spot, one) > 0);
  const known = new Map<string, boolean>();
  const mayAppear = (spot: Footing): boolean => {
    const key = `${spot.at}/${spot.up ?? 0}`;
    let may = known.get(key);
    if (may === undefined) {
      may =
        feetBetween(grid, caster, spot) <= (spell.range ?? 0) &&
        fits(battle, spot) &&
        isFree(spot) &&
        hasLine(ground, caster, spot, { spell: true }) &&
        canSeeAt(battle, caster, spot);
      known.set(key, may);
    }
    return may;
  };
  const flownInto = (spots: readonly Footing[]): Footing | undefined => {
    const [up] = spots.map((spot) => spot.up);
    const about = flownFrom(battle, space(-1, up), speed, new Set(spots.map(({ at }) => at)));
    let to = [...about.keys()].find((at) => mayAppear(space(at, up)));
    for (let next = to; next !== undefined; next = about.get(next)?.from) to = next;
    return to === undefined ? undefined : space(to, up);
  };
  const firstOf = (spots: readonly Footing[]): Footing | undefined => {
    const open = spots.filter((spot) => fits(battle, spot));
    if (from && flown) return open.find((spot) => flown.has(spot.at) && feetAbove(from, spot) <= speed);
    return open.length < 1 ? undefined : (open.find(mayAppear) ?? flownInto(open));
  };
  const everywhere = (): number[] => {
    const cells = [...ground.cells.keys()].filter((at) => fits(battle, space(at, 0)));
    if (from && flown) return cells.filter((at) => flown.has(at) && feetAbove(from, space(at, 0)) <= speed);
    const seen = new Set(cells.filter((at) => mayAppear(space(at, 0))));
    const about = flownFrom(battle, space(-1, 0), speed, seen);
    return cells.filter((at) => about.has(at));
  };
  const held = standing ? heldByHandOf(battle, standing.from) : [];
  const farOff = (spot: Footing): number => flown?.get(spot.at)?.feet ?? crowBetween(grid, caster, spot);
  const rankOf = (spot: Footing): number[] => [
    held.some((one) => feetBetween(grid, spot, one) > FEET_A_CELL) ? 1 : 0,
    isFree(spot) ? 0 : 1,
    farOff(spot),
  ];
  const told = ({ at, up }: Footing): HandSpot => ({ at, ...(up ? { up } : {}) });
  if (isInside({ at: 0, span: 1, within })) {
    return { beside: () => undefined, over: () => new Set(), before: () => undefined };
  }
  return {
    beside: (spots, isWall = false) => {
      const found = spots
        .flatMap((spot) => {
          const up = Math.max(0, spot.up ?? 0);
          return besideOf(battle, spot).flatMap((at) => {
            const put = space(at, up);
            const isNear = feetBetween(grid, put, spot) <= FEET_A_CELL;
            return isNear && (isWall || hasLine(ground, put, spot)) ? [{ put, rank: rankOf(put) }] : [];
          });
        })
        .sort((a, b) => byRank(a.rank, b.rank));
      const put = firstOf(found.map((one) => one.put));
      return put && told(put);
    },
    over: () => new Set(everywhere()),
    before: (one) => {
      const found = firstOf(
        spacesBetween(battle, caster, one, within).sort((a, b) => crowBetween(grid, a, one) - crowBetween(grid, b, one))
      );
      return found && told(found);
    },
  };
}

/**
 * The spaces a hand has room in that are between two others: on the straight way from the one to the other, or, where
 * they are too near one another for that, beside both; as high off the ground as the other is.
 */
function spacesBetween(battle: Battle, one: Footing, other: Footing, within: string | undefined): Footing[] {
  const { grid } = battle.ground;
  const up = Math.max(0, other.up ?? 0);
  const ends = new Set([...spaceOf(grid, one), ...spaceOf(grid, other)]);
  const way = runBetween(grid, middleOf(one, grid.cols), middleOf(other, grid.cols)).filter((cell) => !ends.has(cell));
  const on = new Set(way);
  const least = Math.min(HAND_SPAN, way.length);
  const about = way.length > 0 ? way.map((at) => ({ at, span: 1 })) : [other];
  return [...new Set(about.flatMap((spot) => besideOf(battle, spot)))]
    .map((at) => spaceOfHand(at, up, within))
    .filter((spot) => spaceOf(grid, spot).filter((cell) => on.has(cell)).length >= least && fits(battle, spot));
}

function middleOf({ at, span }: Footing, cols: number): number {
  const in_ = Math.floor((span - 1) / 2);
  return at + in_ * cols + in_;
}

function byRank(a: readonly number[], b: readonly number[]): number {
  const nth = a.findIndex((one, at) => one !== b[at]);
  return nth < 0 ? 0 : a[nth] - b[nth];
}

/** Whether a hand has room somewhere, all of it on the board. */
function fits({ ground }: Battle, spot: Footing): boolean {
  return spaceOf(ground.grid, spot).length === HAND_SPAN ** 2 && hasRoom(ground, spot, true);
}

/** The first cells of the spaces of a hand that are beside a space or over it, on the board. */
function besideOf({ ground: { grid } }: Battle, { at, span }: Footing): number[] {
  const [col, row] = [at % grid.cols, Math.floor(at / grid.cols)];
  const across = HAND_SPAN + span + 1;
  return Array.from({ length: across ** 2 }, (_, nth) => ({
    col: col - HAND_SPAN + (nth % across),
    row: row - HAND_SPAN + Math.floor(nth / across),
  }))
    .filter((one) => one.col >= 0 && one.row >= 0 && one.col < grid.cols - 1 && one.row < grid.rows - 1)
    .map((one) => one.row * grid.cols + one.col);
}

/** A cell something comes to as it flies: the feet of the way there, and the cell before it on that. */
export interface FlownTo {
  readonly feet: number;
  readonly from?: number;
}

/**
 * The cells a space may be flown to in so many feet, by the first cell of it, with the shortest way to each and the
 * nearest first: from where it is, or from any of the cells it is to `start` from.
 */
export function flownFrom(
  { ground }: Battle,
  space: Footing,
  feet: number,
  start: ReadonlySet<number> = new Set([space.at])
): ReadonlyMap<number, FlownTo> {
  const { cols } = ground.grid;
  const gait = gaitOn(ground, { ...space, flies: true });
  const found = new Map<number, FlownTo>([...start].map((at) => [at, { feet: 0 }]));
  let edge = [...start];
  for (let gone = FEET_A_CELL; gone <= feet && edge.length > 0; gone += FEET_A_CELL) {
    const next: number[] = [];
    for (const from of edge) {
      for (const [across, down] of NEIGHBOURS) {
        const to = from + across + down * cols;
        const col = (from % cols) + across;
        if (col < 0 || col >= cols || to < 0 || to >= ground.cells.length || found.has(to)) continue;
        if (!gait.mayStep(from, to)) continue;
        found.set(to, { feet: gone, from });
        next.push(to);
      }
    }
    edge = next;
  }
  return found;
}

/**
 * The check a hand's caster rolls for it, by the strength of its own the book gives it, against one it has hold of or
 * is to push or take hold of: the caster's, with whatever bears on that one's checks, and an advantage against any
 * creature no larger than it is eased against; nothing for a hand with no strength of its own.
 */
export function handCheckOf({ hand }: Spell, against: Fighter): CheckAsked | undefined {
  if (hand?.strength === undefined) return undefined;
  const isEased = hand.eased !== undefined && isNoLarger(against, hand.eased);
  return { ability: 'str', plus: modifierOf(hand.strength), isBare: true, ...(isEased ? { better: 1 } : {}) };
}

/**
 * Who rolls for the hand that has hold of somebody, and with what (see {@link handCheckOf}); nothing for any other
 * hold.
 */
export function handRollOf(battle: Battle, held: Fighter, { from }: EffectOn): [Fighter, CheckAsked] | undefined {
  const by = handOwnerOf(from);
  const caster = by === undefined ? undefined : fighterOf(battle, by);
  const spell = battle.spellOf(battle.standing.find((one) => one.hand && one.from === by)?.spell ?? '');
  const check = spell && handCheckOf(spell, held);
  return caster && check ? [caster, check] : undefined;
}

/**
 * Lets go of whoever a hand has hold of that is no more, is where its magic is kept off, or is more than five feet off
 * or shut off by force from them.
 */
export function letHandsGo(battle: Battle): Beat[] {
  const { ground, fighters } = battle;
  const held = fighters.filter((one) => one.effects.some(({ from }) => handOwnerOf(from) !== undefined));
  if (held.length < 1) return [];
  const hands = handsAbout(battle);
  return held.flatMap((one) =>
    dropEffects(one, ({ from }) => {
      const by = handOwnerOf(from);
      if (by === undefined) return false;
      const hand = hands.find((each) => each.from === by);
      const space = hand && handSpaceOf(hand);
      return !space || feetBetween(ground.grid, space, one) > FEET_A_CELL || !isUnshut(ground, space, one);
    })
  );
}

/** A hand that keeps one creature off its caster, with the two it goes between. */
interface Kept {
  readonly standing: StandingSpell;
  readonly spell: Spell;
  readonly caster: Fighter;
}

/** The hands that keep a creature off their casters by going between, on the plane that one is on. */
function handsBefore(battle: Battle, fighter: Fighter): Kept[] {
  if (!battle.standing.some(({ hand }) => hand?.guards === fighter.id)) return [];
  return handsAbout(battle).flatMap((standing) => {
    const caster = fighterOf(battle, standing.from);
    const spell = battle.spellOf(standing.spell);
    if (standing.hand?.guards !== fighter.id || !spell || !caster || caster.gone || areApart(caster, fighter))
      return [];
    return [{ standing, spell, caster }];
  });
}

/** Whether somebody is stronger than a hand, and so goes through its space, though slowly. */
function isStronger(fighter: Fighter, { hand }: Spell): boolean {
  return hand?.strength !== undefined && scoreOf(fighter, 'str') > hand.strength;
}

/**
 * Whether a step of a creature's goes into the hand that keeps it off somebody: any that brings it nearer that one than
 * the far side of the hand is, whichever way it goes about, as the hand moves with it to stay between the two.
 */
function goesIn({ ground: { grid } }: Battle, fighter: Fighter, { standing, caster }: Kept): StepAsked {
  const farOff = (at: number): number => crowBetween(grid, { at, span: fighter.span }, caster);
  const least = crowBetween(grid, handSpaceOf(standing), caster) + (HAND_SPAN + fighter.span) / 2;
  return (from, to) => farOff(to) < farOff(from) - NEARLY && farOff(to) < least - ASIDE;
}

/** What is asked of a step, from one cell to another. */
type StepAsked = (from: number, to: number) => boolean;

/** How much less than another a distance is to be, in cells, to be less at all. */
const NEARLY = 1e-6;

/**
 * How much nearer than the far side of a hand one may be and still be beyond it, the hand being as wide as two cells.
 */
const ASIDE = 0.25;

/** Whether a step of a creature's goes into a hand that keeps it off somebody, unless it is stronger than the hand. */
export function hinderedByHands(battle: Battle, fighter: Fighter): StepAsked {
  const before = handsBefore(battle, fighter)
    .filter(({ spell }) => !isStronger(fighter, spell))
    .map((one) => goesIn(battle, fighter, one));
  return (from, to) => before.some((isIn) => isIn(from, to));
}

/**
 * Whether a step of a creature's is over difficult terrain for a hand: nearer one the hand keeps it off, for one
 * stronger than the hand; and into the space of a foe's hand that goes between its caster and whoever is beyond it, so
 * high `up` as it goes.
 */
export function slowedByHands(battle: Battle, fighter: Fighter, up = fighter.up): StepAsked {
  const { grid } = battle.ground;
  if (!battle.standing.some(({ hand }) => hand)) return () => false;
  const before = handsBefore(battle, fighter)
    .filter(({ spell }) => isStronger(fighter, spell))
    .map((one) => goesIn(battle, fighter, one));
  const spaces = handsAloft(battle, fighter);
  return (from, to) =>
    before.some((isIn) => isIn(from, to)) ||
    spaces.some((space) => feetBetween(grid, { ...footingOf(fighter), at: to, up }, space) === 0);
}

/** The hands a creature that goes through the air comes through the space of, whose own heights are what tells. */
export function handsAloft(battle: Battle, fighter: Fighter): Footing[] {
  return handsBetween(battle)
    .filter(({ from }) => fighterOf(battle, from)?.side !== fighter.side)
    .map(handSpaceOf);
}

function footingOf({ at, span, up, within }: Fighter): Footing {
  return { at, span, ...(up ? { up } : {}), ...(within === undefined ? {} : { within }) };
}

/** The hands that go between their casters and whatever is on the other side of where they are put. */
function handsBetween(battle: Battle): StandingSpell[] {
  return handsAbout(battle).filter((one) => {
    const spell = spellLeft(battle.spellOf, one);
    return spell?.kind === 'guard' && spell.guards === 'space';
  });
}

/**
 * The cover the hand somebody's spell made gives that one from what comes from somewhere: half cover, from the creature
 * it keeps off, or from whatever comes from its space or through it.
 */
export function coverOfHands(battle: Battle, from: Footing, target: Fighter): 0 | 2 {
  const { grid } = battle.ground;
  if (!battle.standing.some((one) => one.hand && one.from === target.id)) return 0;
  const isBefore = handsAbout(battle).some((one) => one.from === target.id && one.hand?.guards === (from.id ?? ''));
  if (isBefore) return 2;
  const isThrough = handsBetween(battle).some((one) => {
    if (one.from !== target.id) return false;
    const space = handSpaceOf(one);
    return screenedBy(grid, from, target, new Set(footprintOf(grid, space))) && isAsHigh(battle, from, target, space);
  });
  return isThrough ? 2 : 0;
}

/** Whether a line from something to another is, where it passes a hand, as high off the ground as that is. */
function isAsHigh({ ground: { grid } }: Battle, from: Footing, to: Footing, hand: Footing): boolean {
  const whole = crowBetween(grid, from, to);
  const share = whole > 0 ? Math.min(1, crowBetween(grid, from, hand) / whole) : 0;
  const up = (from.up ?? 0) + ((to.up ?? 0) - (from.up ?? 0)) * share;
  return feetAbove({ at: 0, span: 1, up }, hand) <= FEET_A_CELL;
}

/**
 * Has each hand that keeps a creature off its caster be between the two of them as they are now, as near where it was
 * as that may be.
 */
export function followWithHands(battle: Battle): void {
  const { grid } = battle.ground;
  for (const standing of battle.standing) {
    const { hand } = standing;
    const caster = fighterOf(battle, standing.from);
    const kept = hand?.guards === undefined ? undefined : fighterOf(battle, hand.guards);
    if (!hand || !kept || kept.gone || !caster || caster.gone || areApart(caster, kept)) continue;
    const now = handSpaceOf(standing);
    const [best] = spacesBetween(battle, caster, kept, standing.within).sort(
      (a, b) => crowBetween(grid, a, now) - crowBetween(grid, b, now)
    );
    if (best) putHand(standing, best);
  }
}

/** Has a hand be somewhere. */
export function putHand(standing: StandingSpell, { at, up }: HandSpot): void {
  standing.at = at;
  if (standing.hand) standing.hand.up = up ? up : undefined;
}

/** Has a hand come along with one it pushed or dragged, to within five feet of that one, where it is farther off. */
export function bringHand(battle: Battle, standing: StandingSpell, { at, span, up, within }: Fighter): void {
  const { grid } = battle.ground;
  const one: Footing = { at, span, ...(up ? { up } : {}), ...(within === undefined ? {} : { within }) };
  const now = handSpaceOf(standing);
  if (feetBetween(grid, now, one) <= FEET_A_CELL) return;
  const [best] = besideOf(battle, one)
    .map((cell) => spaceOfHand(cell, Math.max(0, up ?? 0), standing.within))
    .filter((spot) => feetBetween(grid, spot, one) <= FEET_A_CELL && fits(battle, spot))
    .sort((a, b) => crowBetween(grid, a, now) - crowBetween(grid, b, now));
  if (best) putHand(standing, best);
}

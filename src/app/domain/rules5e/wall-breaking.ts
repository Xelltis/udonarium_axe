import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft, wallMarks } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, footprintOf, GROUND } from '@axe/domain/rules5e/battle-ground';
import { attackOfSpell, type Use } from '@axe/domain/rules5e/blows';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { fixtureOfId } from '@axe/domain/rules5e/fixture-ids';
import { fixturesAbout } from '@axe/domain/rules5e/fixtures';
import { isOnWing } from '@axe/domain/rules5e/flying';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { castsAt, ofFixture, type StruckThing, thingsOfWalls } from '@axe/domain/rules5e/struck-things';
import { outlookAtThing, turnsToBreak } from '@axe/domain/rules5e/thing-outlook';
import { reachOfOwn } from '@axe/domain/rules5e/walking';
import { cellsOff } from '@axe/domain/rules5e/wall-runs';

/** How many sections of walls a creature thinks of breaking through, those it would be through the soonest. */
const THOUGHT_OF = 10;

/** What going a foot further to strike at something counts for against a blow at it. */
const STEP_COST = 0.01;

/**
 * Whether a wall a spell left shuts the way that whoever it is in the way of has nobody to thank for of its own side.
 */
export function isWalledIn(battle: Battle, fighter: Fighter): boolean {
  return battle.standing.some(
    (one) =>
      one.wall !== undefined &&
      spellLeft(battle.spellOf, one)?.wall?.blocks === true &&
      fighterOf(battle, one.from)?.side !== fighter.side
  );
}

/**
 * The part of a wall its foes left that a creature is through the soonest to get at any of them, walking up to it and
 * striking at it, where there is no way to them round: of all it may break that open a way by themselves, or else the
 * first on the way there would be were all of them open. Nothing where there is a way, or none of it may be broken.
 */
export function sectionInWay(
  battle: Battle,
  fighter: Fighter,
  wayNow: () => readonly number[]
): StruckThing | undefined {
  if (!isWalledIn(battle, fighter)) return undefined;
  const walls = thingsOfWalls(battle).filter(
    ({ section }) =>
      section?.asked.blocks === true &&
      section.asked.sections !== undefined &&
      fighterOf(battle, section.standing.from)?.side !== fighter.side
  );
  if (walls.length < 1 || wayNow().length > 0) return undefined;
  const clear: Clearing = (cells, { section }) => {
    if (section) for (const cell of section.section.cells) cells[cell] &= ~wallMarks(section.asked, section.wall);
  };
  return soonestThrough(battle, fighter, walls, clear, wayNow);
}

/**
 * The leaf of a locked door or the lock of one that a creature is through the soonest to get at any of its foes, where
 * there is no way to them round (see `sectionInWay`); nothing where there is a way, or no such door is in it.
 */
export function doorInWay(battle: Battle, fighter: Fighter, wayNow: () => readonly number[]): StruckThing | undefined {
  const doors = fixturesAbout(battle).filter(({ sort, hp }) => hp > 0 && (sort === 'door' || sort === 'lock'));
  if (doors.length < 1 || wayNow().length > 0) return undefined;
  const clear: Clearing = (cells, { id, spots }) => {
    const isLock = fixtureOfId(id)?.sort === 'lock';
    for (const { at } of spots) {
      cells[at] = isLock
        ? (cells[at] & ~GROUND.solid) | GROUND.door
        : cells[at] & ~(GROUND.solid | GROUND.door | GROUND.opaque | GROUND.barred);
    }
  };
  return soonestThrough(battle, fighter, doors.map(ofFixture), clear, wayNow);
}

/** A blow at a thing, and where from: the cell, and how many feet up for one that goes through the air. */
interface BlowAt {
  readonly use: Use;
  readonly cell: number;
  readonly up?: number;
  readonly worth: number;
}

/** How the ground is with a thing broken that stood on it. */
type Clearing = (cells: Uint16Array, one: StruckThing) => void;

/**
 * Of some things that shut a creature's way to its foes, the one it is through the soonest, as `sectionInWay` has it.
 */
function soonestThrough(
  battle: Battle,
  fighter: Fighter,
  shut: readonly StruckThing[],
  clear: Clearing,
  wayNow: () => readonly number[]
): StruckThing | undefined {
  const { grid } = battle.ground;
  const reach = reachOfOwn(battle, fighter, Infinity, 0, 0);
  const speed = Math.max(FEET_A_CELL, speedOf(battle, fighter));
  const feetTo = (one: StruckThing): number => {
    let least = Infinity;
    for (let cell = 0; cell < reach.feet.length; cell++) {
      if (!(reach.feet[cell] < least) || (cell !== fighter.at && !reach.stops(cell))) continue;
      const own = footprintOf(grid, { at: cell, span: fighter.span });
      if (one.spots.some(({ at }) => own.some((mine) => cellsOff(grid, mine, at) <= 1))) least = reach.feet[cell];
    }
    return least;
  };
  const soonest = shut
    .map((one) => ({
      one,
      turns: feetTo(one) / speed + turnsToBreak(battle, fighter, { ...one, spots: [fighter] }),
    }))
    .filter(({ turns }) => turns < Infinity)
    .sort((a, b) => a.turns - b.turns);
  const alone = soonest.slice(0, THOUGHT_OF).find(({ one }) => withoutThem(battle, [one], clear, wayNow).length > 0);
  if (alone) return alone.one;
  const through = withoutThem(battle, shut, clear, wayNow);
  const over = new Set(through.flatMap((at) => footprintOf(grid, { at, span: fighter.span })));
  return soonest.find(({ one }) => one.spots.some(({ at }) => over.has(at)))?.one;
}

/** Looks at a fight as it would be with some things broken that stand in it. */
function withoutThem(
  battle: Battle,
  some: readonly StruckThing[],
  clear: Clearing,
  look: () => readonly number[]
): readonly number[] {
  const { ground } = battle;
  const cells = ground.cells.slice();
  for (const one of some) clear(cells, one);
  battle.ground = { ...ground, cells };
  try {
    return look();
  } finally {
    battle.ground = ground;
  }
}

/**
 * The best blow a creature has at a thing from anywhere it gets to with so many feet, and where from, on the ground or as
 * high up as it is for one that goes through the air; or nothing.
 */
export function bestBlowAt(
  battle: Battle,
  fighter: Fighter,
  uses: readonly Use[],
  struck: StruckThing,
  { feet, dread }: { feet: number; dread: number }
): BlowAt | undefined {
  const { at: here, up: now = 0 } = fighter;
  const aims = isOnWing(battle, fighter) ? new Set([now, 0]) : [undefined];
  const blows = uses.flatMap((use): { use: Use; blow: AttackAction; magical: boolean; plus: number }[] => {
    const { action, cast } = use;
    if (!cast) return action.kind === 'attack' ? [{ use, blow: action, magical: false, plus: 0 }] : [];
    if (cast.spell.kind !== 'attack' || !castsAt(cast.spell, struck)) return [];
    const plus = cast.spell.plusAbility ? cast.plus : 0;
    return [{ use, blow: attackOfSpell(fighter, cast), magical: true, plus }];
  });
  let best: BlowAt | undefined;
  for (const aim of aims) {
    const reach = reachOfOwn(battle, fighter, feet, dread, aim);
    for (let cell = 0; cell < reach.feet.length; cell++) {
      const isHere = cell === here && (aim ?? now) === now;
      if (!(reach.feet[cell] <= feet) || !(isHere || reach.stops(cell))) continue;
      const height = aim === undefined ? {} : { up: isHere ? now : reach.up(cell) };
      const origin = { ...fighter, at: cell, ...height };
      for (const { use, blow, magical, plus } of blows) {
        const { chance, harm } = outlookAtThing(battle, fighter, blow, struck, { magical, plus, origin });
        const worth = chance * harm - reach.feet[cell] * STEP_COST;
        if (chance * harm > 0 && worth > (best?.worth ?? 0)) best = { use, cell, worth, ...height };
      }
    }
  }
  return best;
}

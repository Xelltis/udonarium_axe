import type { Battle, Beat, Fighter, StandingShell, StandingSpell } from '@axe/domain/rules5e/battle';
import {
  canAct,
  groundFilledBy,
  isAble,
  markAnew,
  othersAbout,
  settleBack,
  spellLeft,
} from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  hasLine,
  type Reach,
  reachOf,
  shellsAbout,
  spaceOf,
} from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { handsLeft, hasHands } from '@axe/domain/rules5e/grappling';
import { letGoAll } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { SmallAction, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isAllIn, isInShell } from '@axe/domain/rules5e/shells';
import { moveWide, wideRollingOf, wideSphereAbout, wideSpheres } from '@axe/domain/rules5e/wide-spheres';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * What is done with a sphere of force about somebody: rolled by whoever is in it, and picked up and put down by others.
 */
const ROLLING: HouseName = 'roll-sphere';
const LIFTING: HouseName = 'lift-sphere';
const PUTTING_DOWN: HouseName = 'put-down-sphere';

/**
 * What force put up about a cell shuts in, and whom of those there: those all inside, and those in part, who go out.
 */
export interface ShutIn {
  readonly square: { readonly at: number; readonly span: number };
  readonly cells: readonly number[];
  readonly inside: readonly Fighter[];
  readonly across: readonly Fighter[];
}

/**
 * The square a cube of so many feet on a side takes up put at a cell, that cell the middle of it or next to that, on
 * the board.
 */
function squareAt({ cols, rows }: CellGrid, feet: number, at: number): { at: number; span: number } {
  const span = Math.max(1, Math.round(feet / FEET_A_CELL));
  const back = Math.floor((span - 1) / 2);
  const onto = (middle: number, most: number): number => Math.max(0, Math.min(middle - back, most - span));
  return { at: onto(Math.floor(at / cols), rows) * cols + onto(at % cols, cols), span };
}

/**
 * What a spell that shuts a cube in would shut in put at a cell, where its caster may put it there: within its range,
 * and with a clear line to the cell.
 */
export function shutInAt(battle: Battle, caster: Fighter, { shell, range = 0 }: Spell, at: number): ShutIn | undefined {
  const { ground } = battle;
  if (shell?.feet === undefined || at < 0 || at >= ground.cells.length) return undefined;
  const spot: Footing = { at, span: 1 };
  if (feetBetween(ground.grid, caster, spot) > range || !hasLine(ground, caster, spot, { spell: true }))
    return undefined;
  const { cols } = ground.grid;
  const square = squareAt(ground.grid, shell.feet, at);
  const there = battle.fighters.filter((one) => !one.gone && !one.dead && !one.within && isInShell(cols, square, one));
  const [inside, across] = [true, false].map((isIn) => there.filter((one) => isAllIn(cols, square, one) === isIn));
  return { square, cells: spaceOf(ground.grid, square), inside, across };
}

/** Leaves force standing about a square, letting go whoever it comes between of those that held them. */
function leaveShell(battle: Battle, left: StandingSpell, whom: readonly Fighter[]): Beat[] {
  battle.standing.push(left);
  battle.ground = groundFilledBy(battle.ground, [left], battle.spellOf);
  return [{ is: 'shuts', who: left.from, spell: left.spell, whom: whom.map(({ id }) => id) }, ...letGoAll(battle)];
}

/**
 * Has a spell shut in a cube at a cell with force, where it may be put there (see {@link shutInAt}): whoever is only in
 * part inside of it, or has no room in it, or got out of the way of it, is pushed out of it, and everybody else inside
 * of it is shut in.
 */
export function shutIn(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  left: StandingSpell,
  at: number,
  isOut: (one: Fighter) => boolean = () => false
): Beat[] {
  const shut = shutInAt(battle, caster, spell, at);
  if (!shut) return [];
  const cells = new Set(shut.cells);
  const out = [...shut.across, ...shut.inside.filter(isOut)];
  const pushed = out.flatMap((one) => settleBack(battle, one, cells));
  const inside = shut.inside.filter((one) => !out.includes(one));
  return [...pushed, ...leaveShell(battle, { ...left, shell: { ...shut.square } }, inside)];
}

/** Whether force that nothing at all passes stands between two spaces, one of them inside of it (see `ShellAsked`). */
export function isSealedOff(battle: Battle, one: Footing, other: Footing): boolean {
  const { cols } = battle.ground.grid;
  return battle.standing.some((left) => {
    if (!left.shell || spellLeft(battle.spellOf, left)?.shell?.sealed !== true) return false;
    return isInShell(cols, left.shell, one) !== isInShell(cols, left.shell, other);
  });
}

/** Has a spell shut somebody in with a sphere of force, as large as the space it takes up, that goes with it. */
export function shutAbout(battle: Battle, left: StandingSpell, whom: Fighter): Beat[] {
  const { at, span, up, id } = whom;
  return leaveShell(battle, { ...left, shell: { at, span, ...(up ? { up } : {}), whom: id } }, [whom]);
}

/** What a spell left shuts a fighter in with a sphere of force, where one does. */
export function sphereAbout(
  { standing }: Battle,
  { id }: Fighter
): (StandingSpell & { shell: StandingShell }) | undefined {
  return standing.find((one): one is StandingSpell & { shell: StandingShell } => one.shell?.whom === id);
}

/** The board with the sphere of force about somebody left out of it, for where that one may go with it. */
export function groundUnshut(battle: Battle, whom: Fighter): Battle['ground'] {
  const sphere = sphereAbout(battle, whom);
  if (!sphere) return battle.ground;
  const { at, span } = sphere.shell;
  const cells = battle.ground.cells.slice();
  const shells = battle.ground.shells?.filter((one) => one.at !== at || one.span !== span);
  return { ...battle.ground, cells, shells };
}

/** Has the sphere of force about somebody be where that one is, moved with it. */
export function bringSphere(battle: Battle, whom: Fighter): void {
  const sphere = sphereAbout(battle, whom);
  if (!sphere || (sphere.shell.at === whom.at && sphere.shell.up === whom.up)) return;
  sphere.shell.at = whom.at;
  sphere.shell.up = whom.up;
  markAnew(battle, [sphere]);
}

/**
 * What a fighter may do about a sphere of force as an action or for nothing: roll that it is in, or pick up one beside
 * it with somebody in it, which weighs nothing, and put down what it carries.
 */
export function sphereDeeds(battle: Battle, fighter: Fighter, as: 'action' | 'free'): SmallAction[] {
  const isWide = wideSpheres(battle).length > 0;
  if (!isWide && !battle.standing.some(({ shell }) => shell?.whom !== undefined)) return [];
  if (as === 'action') {
    return sphereAbout(battle, fighter) || (isWide && wideSphereAbout(battle, fighter))
      ? [{ kind: 'rolls', name: ROLLING, text: '' }]
      : [];
  }
  const isBorne = battle.standing.some(({ shell }) => shell?.by === fighter.id);
  if (isBorne) return [{ kind: 'lifts', name: PUTTING_DOWN, text: '', free: true }];
  const isNear = battle.fighters.some((one) => mayLift(battle, fighter, one));
  return isNear ? [{ kind: 'lifts', name: LIFTING, text: '', free: true, range: FEET_A_CELL, on: 'others' }] : [];
}

/** The sphere of force somebody is in that others may pick up with them: their own, or one with room for several. */
function sphereToLift(battle: Battle, whom: Fighter): ReturnType<typeof sphereAbout> {
  return sphereAbout(battle, whom) ?? wideSphereAbout(battle, whom);
}

/**
 * Whether a fighter may pick up the sphere of force about somebody: one beside it that nobody carries, with a hand
 * free.
 */
export function mayLift(battle: Battle, fighter: Fighter, whom: Fighter): boolean {
  const sphere = sphereToLift(battle, whom);
  if (!sphere || sphere.shell.by !== undefined || whom === fighter || sphereToLift(battle, fighter)) return false;
  const isNear = feetBetween(battle.ground.grid, fighter, sphere.shell) <= FEET_A_CELL;
  return isNear && hasHands(battle, fighter) && handsLeft(battle, fighter) > 0;
}

/** Has a fighter pick up the sphere of force about somebody, or put down the one it carries where it names nobody. */
export function liftSphere(battle: Battle, fighter: Fighter, whom: Fighter | undefined): void {
  if (whom && mayLift(battle, fighter, whom)) {
    const sphere = sphereToLift(battle, whom);
    if (sphere) sphere.shell.by = fighter.id;
    return;
  }
  for (const { shell } of battle.standing) if (shell?.by === fighter.id) shell.by = undefined;
}

/** Whether a fighter carries the sphere of force about somebody, which it does as long as it is able to. */
export function bearsSphere(battle: Battle, fighter: Fighter, whom: Fighter): boolean {
  return isAble(fighter) && sphereAbout(battle, whom)?.shell.by === fighter.id;
}

/**
 * Where a fighter may roll the sphere of force it is in to: half as far as it goes itself, over open ground, through
 * nobody.
 */
export function rollingOf(battle: Battle, fighter: Fighter): Reach | undefined {
  if (!canAct(fighter)) return undefined;
  if (!sphereAbout(battle, fighter)) return wideRollingOf(battle, fighter);
  const { grid } = battle.ground;
  const others = new Set(othersAbout(battle, fighter).flatMap((one) => footprintOf(grid, one)));
  const { at, span } = fighter;
  const feet = Math.floor(speedOf(battle, fighter) / 2);
  return reachOf(groundUnshut(battle, fighter), { at, span }, feet, { shut: others, taken: others });
}

/** Whether a fighter may roll the sphere of force it is in to a cell. */
export function mayRollTo(battle: Battle, fighter: Fighter, at: number, reach = rollingOf(battle, fighter)): boolean {
  return reach !== undefined && at !== fighter.at && reach.stops(at);
}

/** Has a fighter roll the sphere of force it is in to a cell, and itself with it. */
export function rollSphere(battle: Battle, fighter: Fighter, at: number): Beat[] {
  const reach = rollingOf(battle, fighter);
  if (!reach || !mayRollTo(battle, fighter, at, reach)) return [];
  const way = reach.way(at);
  const wide = sphereAbout(battle, fighter) ? undefined : wideSphereAbout(battle, fighter);
  if (wide) moveWide(battle, wide, wide.shell.at + at - fighter.at);
  else fighter.at = at;
  bringSphere(battle, fighter);
  return [{ is: 'walk', who: fighter.id, way, feet: reach.feet[at], how: 'along' }];
}

/**
 * Has a fighter that would teleport out of force that keeps it in make the save that takes (see `ShellAsked.holds`): it
 * goes nowhere where it fails.
 */
export function breakOut(battle: Battle, fighter: Fighter, to: number, draw: Draw): { isOut: boolean; beats: Beat[] } {
  const beats: Beat[] = [];
  const there = { ...fighter, at: to };
  for (const { at, span } of shellsAbout(battle.ground, fighter, there)) {
    const standing = battle.standing.find(({ shell }) => shell?.at === at && shell.span === span);
    const spell = standing && spellLeft(battle.spellOf, standing);
    if (spell?.shell?.sealed) return { isOut: false, beats: [{ is: 'pent', who: fighter.id, spell: spell.id }] };
    const ability = spell?.shell?.holds;
    if (!standing || !spell || !ability) continue;
    const save = rollSave(
      battle,
      fighter,
      ability,
      standing.dc,
      { name: spell.id, by: standing.from, spell: true },
      draw
    );
    beats.push(save.beat);
    if (!save.made) return { isOut: false, beats: [...beats, { is: 'pent', who: fighter.id, spell: spell.id }] };
  }
  return { isOut: true, beats };
}

/** Has the sphere of force about one that has come out of it by teleporting stay where it is, with nobody in it. */
export function leaveSphere(battle: Battle, fighter: Fighter): void {
  const sphere = sphereAbout(battle, fighter);
  if (sphere && sphere.shell.at !== fighter.at) sphere.shell.whom = undefined;
}

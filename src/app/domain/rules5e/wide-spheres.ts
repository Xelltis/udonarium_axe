import type { Battle, Fighter, StandingShell, StandingSpell } from '@axe/domain/rules5e/battle';
import { markAnew } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  hasLine,
  hasRoom,
  type Reach,
  reachOf,
} from '@axe/domain/rules5e/battle-ground';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { isAllIn } from '@axe/domain/rules5e/shells';

/** A sphere of force with room for several, which goes where those inside of it roll it (see `ShellAsked.rolls`). */
export type WideSphere = StandingSpell & { shell: StandingShell };

/** Every sphere of force there is with room for several that may be rolled along and picked up. */
export function wideSpheres({ standing, spellOf }: Battle): WideSphere[] {
  return standing.filter(
    (one): one is WideSphere => one.shell !== undefined && spellOf(one.spell)?.shell?.rolls === true
  );
}

/** Those who are inside of such a sphere, whom it takes along as it goes. */
export function thoseInside({ fighters, ground }: Battle, { shell }: WideSphere): Fighter[] {
  return fighters.filter((one) => !one.gone && isAllIn(ground.grid.cols, shell, one));
}

/** The sphere with room for several that somebody is inside of, where there is one. */
export function wideSphereAbout(battle: Battle, { id }: Pick<Fighter, 'id'>): WideSphere | undefined {
  return wideSpheres(battle).find((sphere) => thoseInside(battle, sphere).some((one) => one.id === id));
}

/** The board with a sphere left out of it, for where that may go. */
function groundWithout({ ground }: Battle, { shell }: WideSphere): Battle['ground'] {
  const shells = ground.shells?.filter((one) => one.at !== shell.at || one.span !== shell.span);
  return { ...ground, cells: ground.cells.slice(), shells };
}

/** The cells those stand on who are not inside of a sphere, of whom it goes through none. */
function takenAbout(battle: Battle, sphere: WideSphere): ReadonlySet<number> {
  const inside = new Set(thoseInside(battle, sphere).map(({ id }) => id));
  const others = [...battle.fighters, ...(battle.about ?? [])].filter(
    (one) => !inside.has(one.id) && !one.dead && !one.gone
  );
  return new Set(others.flatMap((one) => footprintOf(battle.ground.grid, one)));
}

/**
 * Where one inside of a sphere with room for several may roll it to, told by the cells it would be in itself then: half
 * as far as it goes on its own, over open ground, through nobody.
 */
export function wideRollingOf(battle: Battle, fighter: Fighter): Reach | undefined {
  const sphere = wideSphereAbout(battle, fighter);
  if (!sphere) return undefined;
  const { at, span } = sphere.shell;
  const taken = takenAbout(battle, sphere);
  const feet = Math.floor(speedOf(battle, fighter) / 2);
  const reach = reachOf(groundWithout(battle, sphere), { at, span }, feet, { shut: taken, taken });
  const off = fighter.at - at;
  const own = (cell: number): number => cell + off;
  const its = (cell: number): number => cell - off;
  const isOn = (cell: number): boolean => its(cell) >= 0 && its(cell) < reach.feet.length;
  const shifted = (all: Float64Array, none: number): Float64Array =>
    all.map((_, cell) => (isOn(cell) ? all[its(cell)] : none));
  return {
    feet: shifted(reach.feet, Infinity),
    dread: shifted(reach.dread, 0),
    stops: (cell) => isOn(cell) && reach.stops(its(cell)),
    way: (cell) => (isOn(cell) ? reach.way(its(cell)).map(own) : []),
    up: () => 0,
  };
}

/** Has a sphere be somewhere else, with all who are inside of it as they stand in it. */
export function moveWide(battle: Battle, sphere: WideSphere, to: number): void {
  const { shell } = sphere;
  if (shell.at === to) return;
  const inside = thoseInside(battle, sphere);
  const off = to - shell.at;
  for (const one of inside) one.at += off;
  shell.at = to;
  markAnew(battle, [sphere]);
}

/**
 * Has the sphere somebody carries come after it as it has gone away from that: to the nearest place beside it with room
 * for the whole of it and nobody there. Those inside of it are told of, with where each of them was.
 */
export function bringWide(battle: Battle, bearer: Fighter): { one: Fighter; from: { at: number; up?: number } }[] {
  const { grid } = battle.ground;
  return wideSpheres(battle).flatMap((sphere) => {
    const { shell } = sphere;
    if (shell.by !== bearer.id || feetBetween(grid, bearer, shell) <= FEET_A_CELL) return [];
    const ground = groundWithout(battle, sphere);
    const taken = takenAbout(battle, sphere);
    const spots = [...ground.cells.keys()].flatMap((at): { spot: Footing; far: number }[] => {
      const spot = { at, span: shell.span };
      if (feetBetween(grid, bearer, spot) > FEET_A_CELL || !hasRoom(ground, spot)) return [];
      if (footprintOf(grid, spot).some((cell) => taken.has(cell)) || !hasLine(ground, bearer, spot)) return [];
      const across = (at % grid.cols) - (shell.at % grid.cols);
      const down = Math.floor(at / grid.cols) - Math.floor(shell.at / grid.cols);
      return [{ spot, far: Math.hypot(across, down) }];
    });
    if (spots.length < 1) return [];
    const { spot } = spots.reduce((best, one) => (one.far < best.far ? one : best));
    const were = thoseInside(battle, sphere).map((one) => ({ one, from: { at: one.at, up: one.up } }));
    moveWide(battle, sphere, spot.at);
    return were;
  });
}

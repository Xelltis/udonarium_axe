import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { footprintOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects, feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { enemyZonesOf } from '@axe/domain/rules5e/standing-spells';
import { reachFor, walk } from '@axe/domain/rules5e/walking';

/** How many feet out of its way one compelled by the newer rules goes to keep from drawing a blow: any way round it. */
const COMPELLED_DREAD = 10000;

/** The eight ways there are to tell, by the heading each stands for, east first and round to the south. */
export const COMPASS = ['east', 'southEast', 'south', 'southWest', 'west', 'northWest', 'north', 'northEast'] as const;

/** One of the eight ways there are to tell (see `COMPASS`). */
export type CompassWay = (typeof COMPASS)[number];

/** The nearest of the eight ways to tell to a heading in degrees from east round to south. */
export function compassOf(heading: number): CompassWay {
  return COMPASS[((Math.round(heading / 45) % 8) + 8) % 8];
}

/**
 * The heading from where a fighter stands to a cell, in degrees from east round to south, measured from the middle of
 * the space it takes up; nothing for a cell in the middle of it.
 */
export function headingTo(battle: Battle, fighter: Pick<Fighter, 'at' | 'span'>, cell: number): number | undefined {
  const { cols } = battle.ground.grid;
  const half = (fighter.span - 1) / 2;
  const across = (cell % cols) - ((fighter.at % cols) + half);
  const down = Math.floor(cell / cols) - (Math.floor(fighter.at / cols) + half);
  return across === 0 && down === 0 ? undefined : (Math.atan2(down, across) * 180) / Math.PI;
}

/**
 * The cells on the straight line from the middle of the space a fighter takes up to a cell, that cell the last of
 * them and its own left out: the way it points, as an arrow is drawn.
 */
export function cellsToward(battle: Battle, fighter: Fighter, cell: number): number[] {
  const { grid } = battle.ground;
  const half = (fighter.span - 1) / 2;
  const [fromCol, fromRow] = [(fighter.at % grid.cols) + half, Math.floor(fighter.at / grid.cols) + half];
  const [toCol, toRow] = [cell % grid.cols, Math.floor(cell / grid.cols)];
  const own = new Set(footprintOf(grid, fighter));
  const steps = Math.ceil(Math.max(Math.abs(toCol - fromCol), Math.abs(toRow - fromRow)) * 2);
  const cells = Array.from({ length: steps + 1 }, (_, nth) => {
    const part = steps === 0 ? 1 : nth / steps;
    const col = Math.round(fromCol + (toCol - fromCol) * part);
    return Math.round(fromRow + (toRow - fromRow) * part) * grid.cols + col;
  });
  return [...new Set(cells)].filter((one) => !own.has(one));
}

/**
 * Where a fighter a spell compels comes to on its next turn, were it pointed some way: as far that way as its speed
 * takes it (see `moveCompelled`), or where it stands.
 */
export function whereCompelled(battle: Battle, fighter: Fighter, heading: number): number {
  const way = wayAlong(battle, fighter, heading, speedOf(battle, fighter));
  return way?.[way.length - 1] ?? fighter.at;
}

/**
 * What a spell compels a fighter to do on this turn of its, where it does: the effect, and the way it is pointed.
 * By the newer rules only one the spell still charms is compelled.
 */
export function compelledWay(battle: Battle, fighter: Fighter): { on: EffectOn; heading: number } | undefined {
  const on = fighter.effects.find((one) => one.boon?.compelled && one.heading !== undefined);
  if (on?.heading === undefined || !isUp(fighter)) return undefined;
  const charmed = fighter.effects.some(
    (one) => one.name === on.name && one.from === on.from && one.condition === 'charmed'
  );
  return battle.edition === '5.1' || charmed ? { on, heading: on.heading } : undefined;
}

/**
 * Points those a caster's spell compels the way of a cell from where it stands, for each to move that way on its
 * next turn. Nothing where the cell is where the caster stands, or nobody is compelled by it.
 */
export function steer(battle: Battle, caster: Fighter, cell: number | undefined): Beat[] {
  const heading = cell === undefined ? undefined : headingTo(battle, caster, cell);
  if (heading === undefined) return [];
  const led = battle.fighters.flatMap((one) =>
    one.effects.filter((effect) => effect.boon?.compelled && effect.from === caster.id)
  );
  for (const effect of led) effect.heading = heading;
  return led.length > 0 ? [{ is: 'steer', who: caster.id, name: led[0].name, heading }] : [];
}

/**
 * Moves one a spell compels as far the way its caster pointed as it can (see `compelledWay`), spending all its feet
 * so, and has it make the save again after, which ends all the spell does to it where it is made. By the newer rules
 * it takes the safest way there, of those that take it as far; by the older, any way there that brings it into no
 * harm left lying, whatever blows it draws on the way. One that is pointed no way does none of it.
 */
export function moveCompelled(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const compelled = compelledWay(battle, fighter);
  if (!compelled) return [];
  const { on, heading } = compelled;
  for (const effect of fighter.effects) if (effect.boon?.compelled) effect.heading = undefined;
  const beats: Beat[] = [{ is: 'compelled', who: fighter.id, from: on.from, name: on.name, heading }];
  const feet = feetLeft(battle, fighter);
  const way = wayAlong(battle, fighter, heading, feet);
  if (way) beats.push(...walk(battle, fighter, way, feet, draw));
  fighter.spent.feet += feetLeft(battle, fighter);
  if (on.dc === undefined || !isUp(fighter)) return beats;
  const against = { name: on.name, by: on.from, spell: true };
  const save = rollSave(battle, fighter, 'wis', on.dc, against, draw);
  beats.push(save.beat);
  if (save.made) beats.push(...dropEffects(fighter, (one) => one.name === on.name && one.from === on.from));
  return beats;
}

/** What tells whether harm lies where a fighter would stand at a cell: left there by an enemy's spell, or lying in wait. */
export function harmLying(battle: Battle, fighter: Fighter): (cell: number) => boolean {
  const zones = enemyZonesOf(battle, fighter);
  return (cell) => {
    const cells = footprintOf(battle.ground.grid, { at: cell, span: fighter.span });
    return zones.some((zone) => cells.some((one) => zone.has(one))) || battle.rouses?.(fighter, cell) === true;
  };
}

/**
 * The way to the cell a fighter gets to within so many feet that lies the farthest along a heading: by the newer
 * rules, of those as far, the one by the safest way, drawing the fewest blows and ending in no harm left lying; by
 * the older, any of those as far but where harm is left lying. Of those alike, the nearest to the line of the
 * heading, and then the nearest. Nothing where no cell lies any farther along it.
 */
function wayAlong(battle: Battle, fighter: Fighter, heading: number, feet: number): number[] | undefined {
  const { grid } = battle.ground;
  const safest = battle.edition !== '5.1';
  const reach = reachFor(battle, fighter, feet, safest ? COMPELLED_DREAD : 0);
  const harms = harmLying(battle, fighter);
  const [east, south] = [Math.cos((heading * Math.PI) / 180), Math.sin((heading * Math.PI) / 180)];
  const across = (cell: number): number => (cell % grid.cols) - (fighter.at % grid.cols);
  const down = (cell: number): number => Math.floor(cell / grid.cols) - Math.floor(fighter.at / grid.cols);
  const along = (cell: number): number => Math.round((across(cell) * east + down(cell) * south) * 1000);
  const aside = (cell: number): number => Math.abs(across(cell) * south - down(cell) * east);
  const danger = (cell: number): number => (safest ? reach.dread[cell] + (harms(cell) ? COMPELLED_DREAD : 0) : 0);
  const better = (cell: number, than: number): boolean =>
    (along(than) - along(cell) ||
      danger(cell) - danger(than) ||
      aside(cell) - aside(than) ||
      reach.feet[cell] - reach.feet[than]) < 0;
  let best: number | undefined;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] <= feet) || !reach.stops(cell) || along(cell) <= 0 || (!safest && harms(cell))) continue;
    if (best === undefined || better(cell, best)) best = cell;
  }
  return best === undefined ? undefined : wayTo(reach, best);
}

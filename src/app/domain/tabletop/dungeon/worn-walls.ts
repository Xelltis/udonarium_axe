import { ORTHOGONAL_STEPS, SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import {
  cellAt,
  DungeonCell,
  type DungeonLayout,
  type DungeonStone,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { buriedRock } from '@axe/domain/tabletop/dungeon/masonry';

/** What years, or water, have made of the stone of a place whose walls stand by themselves. */
export interface WornWalls {
  /** How much of the wall between two open cells has fallen in or been opened to be seen through, from none to 1. */
  readonly fallen: number;
  /** What such a wall is left as, one picked for each. */
  readonly looks: readonly Exclude<DungeonStone['look'], 'pier' | 'stump'>[];
  /** How many cells of open floor there are to each pillar of stone left standing in the middle of it. Left out, none stand. */
  readonly pillars?: number;
  /** How likely such a pillar is broken off, from never to 1. */
  readonly broken?: number;
  /** Whether what is left standing is rock as it lies, two or three cells of it together, and no pillar anybody raised. */
  readonly clumped?: boolean;
}

/**
 * Leaves the rock past the outer walls of a place out of it: only the stone something of the place touches is
 * built, with nothing beyond it. What lies outside a round place stays outside, and the wall round it stands.
 */
export function cutAwayRock(layout: DungeonLayout): void {
  const buried = buriedRock(layout);
  const { width, height, outside } = layout;
  if (outside) {
    const isOut = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height || outside[y * width + x] === 1;
    for (let cell = 0; cell < buried.length; cell++) {
      const [x, y] = [cell % width, Math.floor(cell / width)];
      if (isOut(x, y)) buried[cell] = 1;
      else if (SQUARE_STEPS_WITH_CORNERS.some(([dx, dy]) => isOut(x + dx, y + dy))) buried[cell] = 0;
    }
  }
  layout.outside = buried;
}

/**
 * Leaves pillars standing in the open floor of a place, or rock as it lies, each clear of its walls and of the next
 * so that it bars no way.
 */
export function leavePillars(
  layout: DungeonLayout,
  { pillars, broken = 0, clumped }: WornWalls,
  rng: () => number
): void {
  if (!pillars) return;
  const { width, cells } = layout;
  const stones: DungeonStone[] = [];
  const isClear = (x: number, y: number, own: readonly number[]) =>
    SQUARE_STEPS_WITH_CORNERS.every(
      ([dx, dy]) => own.includes((y + dy) * width + x + dx) || cellAt(layout, x + dx, y + dy) === DungeonCell.Room
    );
  for (let index = 0; index < cells.length; index++) {
    const [x, y] = [index % width, Math.floor(index / width)];
    if (cells[index] !== DungeonCell.Room || !isClear(x, y, []) || rng() >= 1 / pillars) continue;
    cells[index] = DungeonCell.Rock;
    if (!clumped) {
      stones.push({ x, y, look: rng() < broken ? 'stump' : 'pier' });
      continue;
    }
    const own = [index];
    for (const [dx, dy] of ORTHOGONAL_STEPS) {
      const next = (y + dy) * width + x + dx;
      if (rng() < 0.45 || cells[next] !== DungeonCell.Room || !isClear(x + dx, y + dy, own)) continue;
      cells[next] = DungeonCell.Rock;
      own.push(next);
    }
  }
  layout.stones = [...(layout.stones ?? []), ...stones];
}

/**
 * Has some of the walls between two open cells fallen in: those with wall going on at either end of them and
 * open floor to either side, or under the open sky the country about the place, so that what is left of one is held
 * up and is seen through from one way to the other.
 */
export function wearWalls(
  layout: DungeonLayout,
  { fallen, looks }: WornWalls,
  rng: () => number,
  underSky = false
): void {
  if (fallen <= 0 || looks.length === 0) return;
  const { width, height, cells } = layout;
  const worked = new Set((layout.stones ?? []).map(({ x, y }) => y * width + x));
  const isPast = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height || layout.outside?.[y * width + x] === 1;
  const isWall = (x: number, y: number) =>
    !isPast(x, y) && cellAt(layout, x, y) === DungeonCell.Rock && !worked.has(y * width + x);
  const isOpen = (x: number, y: number) =>
    cellAt(layout, x, y) === DungeonCell.Room ||
    cellAt(layout, x, y) === DungeonCell.Corridor ||
    (underSky && isPast(x, y));
  const stones: DungeonStone[] = [];
  for (let index = 0; index < cells.length; index++) {
    const [x, y] = [index % width, Math.floor(index / width)];
    if (!isWall(x, y)) continue;
    const across = isWall(x - 1, y) && isWall(x + 1, y) && isOpen(x, y - 1) && isOpen(x, y + 1);
    const down = isWall(x, y - 1) && isWall(x, y + 1) && isOpen(x - 1, y) && isOpen(x + 1, y);
    if ((!across && !down) || rng() >= fallen) continue;
    stones.push({ x, y, look: looks[Math.floor(rng() * looks.length)] });
  }
  layout.stones = [...(layout.stones ?? []), ...stones];
}

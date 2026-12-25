import { hexSideStepsAt } from '@axe/domain/tabletop/cell-steps';
import { DungeonCell, type DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { hexCircumradius, hexCornerOffsets, isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { GroundPatch, MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';
import { cellCentre } from '@axe/domain/tabletop/map-grid';
import { standsAlone } from '@axe/domain/tabletop/wall-look';

/** How thick a wall drawn out of a kit stands on its cell, in cells. */
const WALL_THICKNESS = 0.4;
/** How much of its cell a pier standing by itself fills. */
export const PIER_BREADTH = 0.5;
/** How far what is black past a wall on hexes reaches over the edge of its cell, so that no seam shows between two. */
const PAST_OVERLAP = 1.03;

/**
 * The ground of a place whose walls are thinner than the cells they stand on, which is painted under
 * them: what of it lies past the place's outer walls, to be left black, and where its walls and its piers
 * stand on it, which it is darkened round the foot of. Both in cells, in parts of them.
 */
export interface WallGround {
  readonly past: readonly GroundPatch[];
  readonly feet: readonly GroundPatch[];
}

/** What of a place its walls are found in: those of a dungeon, or of anything else drawn with walls as thin. */
export type WalledPlace = Pick<DungeonLayout, 'width' | 'height' | 'cells' | 'outside' | 'stones'>;

/** Works out the ground along the walls of a place whose buried rock is marked as no part of it. */
export function groundAlongWalls(layout: WalledPlace, gridType: GridType = GridType.SQUARE): WallGround {
  if (isHexGrid(gridType)) return groundAlongHexWalls(layout, gridType);
  return { past: pastWalls(layout), feet: wallFeet(layout) };
}

/**
 * The same on a board of hexes, where a wall runs from the middle of its cell to the middle of each cell of
 * wall beside it. A hex of an outer wall is black from the line the wall runs along outwards, worked out
 * in halves of its six sides: both of a side with nothing of the place across it, and of a side the wall
 * runs on through, the half next to such a side.
 */
function groundAlongHexWalls(layout: WalledPlace, gridType: GridType): WallGround {
  const { width, height } = layout;
  const grid = { type: gridType, sizePx: 1 };
  const flat = isFlatTopGrid(gridType);
  const corners = hexCornerOffsets(hexCircumradius(1) * PAST_OVERLAP, flat);
  const rim = corners.flatMap((corner, at) => {
    const next = corners[(at + 1) % 6];
    return [corner, { x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 }];
  });
  const isWall = wallsOf(layout);
  const past: GroundPatch[] = [];
  const feet: GroundPatch[] = piersOf(layout).map((cell) => squareAt(cellCentre(cell, grid), PIER_BREADTH));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWall(x, y)) continue;
      const middle = cellCentre({ x, y }, grid);
      const beside = hexSideStepsAt(flat, x, y).map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
      const gone = beside.map((cell) => isPast(layout, cell.x, cell.y));
      const walled = beside.map((cell) => isWall(cell.x, cell.y));
      const dark = beside.flatMap((_, side) => [
        gone[side] || (walled[side] && gone[(side + 5) % 6]),
        gone[side] || (walled[side] && gone[(side + 1) % 6]),
      ]);
      for (const { from, length } of runsRound(dark)) {
        const along = Array.from({ length: length + 1 }, (_, at) => rim[(from + at) % rim.length]);
        const around = along.map((point) => ({ x: middle.x + point.x, y: middle.y + point.y }));
        past.push({ corners: length < rim.length ? [middle, ...around] : around });
      }
      if (!walled.includes(true)) feet.push(squareAt(middle, WALL_THICKNESS));
      beside.forEach((cell, side) => {
        const first = y < cell.y || (y === cell.y && x < cell.x);
        if (walled[side] && first) feet.push(stripBetween(middle, cellCentre(cell, grid), WALL_THICKNESS));
      });
    }
  }
  return { past, feet };
}

/** The runs of what is true in a ring, each by where it starts and how long it is. */
function runsRound(ring: readonly boolean[]): { from: number; length: number }[] {
  if (ring.every(Boolean)) return [{ from: 0, length: ring.length }];
  const runs: { from: number; length: number }[] = [];
  ring.forEach((on, from) => {
    if (!on || ring[(from + ring.length - 1) % ring.length]) return;
    let length = 1;
    while (ring[(from + length) % ring.length]) length++;
    runs.push({ from, length });
  });
  return runs;
}

/** A square standing round a point. */
function squareAt(middle: MapPoint, breadth: number): MapRect {
  return { x: middle.x - breadth / 2, y: middle.y - breadth / 2, w: breadth, h: breadth };
}

/** A strip from one point to another, reaching past each by half its breadth. */
function stripBetween(from: MapPoint, to: MapPoint, breadth: number): GroundPatch {
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  const along = { x: (((to.x - from.x) / long) * breadth) / 2, y: (((to.y - from.y) / long) * breadth) / 2 };
  return {
    corners: [
      { x: from.x - along.x - along.y, y: from.y - along.y + along.x },
      { x: from.x - along.x + along.y, y: from.y - along.y - along.x },
      { x: to.x + along.x + along.y, y: to.y + along.y - along.x },
      { x: to.x + along.x - along.y, y: to.y + along.y + along.x },
    ],
  };
}

/** Whether a cell is none of the place: off the board, or rock nothing of the place touches. */
function isPast({ width, height, outside }: WalledPlace, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= width || y >= height || outside?.[y * width + x] === 1;
}

/** The cells of the piers standing by themselves, broken off or whole. */
function piersOf(layout: WalledPlace): MapPoint[] {
  return (layout.stones ?? []).filter((stone) => standsAlone(stone.look)).map(({ x, y }) => ({ x, y }));
}

/** Tells whether a cell is wall of the place, leaving out the piers standing by themselves. */
function wallsOf(layout: WalledPlace): (x: number, y: number) => boolean {
  const { width, cells } = layout;
  const alone = new Set(piersOf(layout).map(({ x, y }) => y * width + x));
  return (x, y) => !isPast(layout, x, y) && cells[y * width + x] === DungeonCell.Rock && !alone.has(y * width + x);
}

/**
 * The quarters of the outer walls' cells that lie past the wall's middle line, as few rectangles as cover
 * them: each quarter with nothing of the place on a side of it, or at its corner.
 */
function pastWalls(layout: WalledPlace): MapRect[] {
  const { width, height, cells } = layout;
  const gone = (x: number, y: number): boolean => isPast(layout, x, y);
  const quarters = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cells[y * width + x] !== DungeonCell.Rock || gone(x, y)) continue;
      for (const down of [0, 1]) {
        for (const right of [0, 1]) {
          const [dx, dy] = [right * 2 - 1, down * 2 - 1];
          if (!gone(x + dx, y) && !gone(x, y + dy) && !gone(x + dx, y + dy)) continue;
          quarters[(y * 2 + down) * width * 2 + x * 2 + right] = 1;
        }
      }
    }
  }
  return mergeMaskToRects(quarters, width * 2, height * 2, Math.max(width, height) * 2).map(halved);
}

function halved({ x, y, w, h }: MapRect): MapRect {
  return { x: x / 2, y: y / 2, w: w / 2, h: h / 2 };
}

/** Where the walls stand, each run of them as one strip along its middle line, and each pier by itself. */
function wallFeet(layout: WalledPlace): MapRect[] {
  const { width, height } = layout;
  const isWall = wallsOf(layout);
  const inset = (1 - WALL_THICKNESS) / 2;
  const feet: MapRect[] = piersOf(layout).map(({ x, y }) => squareAt({ x: x + 0.5, y: y + 0.5 }, PIER_BREADTH));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWall(x, y)) continue;
      let across = 1;
      let down = 1;
      if (x === 0 || !isWall(x - 1, y)) while (isWall(x + across, y)) across++;
      if (y === 0 || !isWall(x, y - 1)) while (isWall(x, y + down)) down++;
      const strip = { x: x + inset, y: y + inset, w: WALL_THICKNESS, h: WALL_THICKNESS };
      if (across > 1) feet.push({ ...strip, w: across - 1 + WALL_THICKNESS });
      if (down > 1) feet.push({ ...strip, h: down - 1 + WALL_THICKNESS });
    }
  }
  return feet;
}

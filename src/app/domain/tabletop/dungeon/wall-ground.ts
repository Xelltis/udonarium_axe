import { DungeonCell, type DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';
import { standsAlone } from '@axe/domain/tabletop/wall-look';

/** How thick a wall drawn out of a kit stands on its cell, in cells. */
const WALL_THICKNESS = 0.4;
/** How much of its cell a pier standing by itself fills. */
export const PIER_BREADTH = 0.5;

/**
 * The ground of a place whose walls are thinner than the cells they stand on, which is painted under
 * them: what of it lies past the place's outer walls, to be left black, and where its walls and its piers
 * stand on it, which it is darkened round the foot of. Both in cells, in parts of them.
 */
export interface WallGround {
  readonly past: readonly MapRect[];
  readonly feet: readonly MapRect[];
}

/** Works out the ground along the walls of a place whose buried rock is marked as no part of it. */
export function groundAlongWalls(layout: DungeonLayout): WallGround {
  return { past: pastWalls(layout), feet: wallFeet(layout) };
}

/**
 * The quarters of the outer walls' cells that lie past the wall's middle line, as few rectangles as cover
 * them: each quarter with nothing of the place on a side of it, or at its corner.
 */
function pastWalls(layout: DungeonLayout): MapRect[] {
  const { width, height, cells } = layout;
  const gone = (x: number, y: number): boolean =>
    x < 0 || y < 0 || x >= width || y >= height || layout.outside?.[y * width + x] === 1;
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
function wallFeet(layout: DungeonLayout): MapRect[] {
  const { width, height, cells } = layout;
  const alone = new Set(
    (layout.stones ?? []).filter((stone) => standsAlone(stone.look)).map((stone) => stone.y * width + stone.x)
  );
  const isWall = (x: number, y: number): boolean => {
    const index = y * width + x;
    return (
      x < width && y < height && cells[index] === DungeonCell.Rock && layout.outside?.[index] !== 1 && !alone.has(index)
    );
  };
  const inset = (1 - WALL_THICKNESS) / 2;
  const feet: MapRect[] = [...alone].map((index) => ({
    x: (index % width) + (1 - PIER_BREADTH) / 2,
    y: Math.floor(index / width) + (1 - PIER_BREADTH) / 2,
    w: PIER_BREADTH,
    h: PIER_BREADTH,
  }));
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

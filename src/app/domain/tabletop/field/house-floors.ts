import { DungeonCell } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { groundAlongWalls } from '@axe/domain/tabletop/dungeon/wall-ground';
import type { SettlementLayout } from '@axe/domain/tabletop/field/settlement-layout';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import type { GroundPatch, MapPoint, MapSize } from '@axe/domain/tabletop/map-blocks';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

/** The floor of the houses of one kind of floor, as far as it reaches in under their walls. */
export interface HouseFloor {
  /** The band of ground it is, one of `SETTLEMENT_ZONES`. */
  readonly zone: number;
  readonly patches: readonly GroundPatch[];
}

/** How many cells are laid round the board for the walls at its edge to have an outside, kept even for hexes. */
const MARGIN = 2;

/** Whether each cell is a wall of a house, or a door in one. */
export function houseWallsOf({ houses, walls, doors }: SettlementLayout, width: number): Uint8Array {
  const mask = new Uint8Array(walls.length);
  for (const { x, y, w, h } of houses) {
    for (let row = y; row < y + h; row++) {
      for (let at = x; at < x + w; at++) if (walls[row * width + at] !== 0) mask[row * width + at] = 1;
    }
  }
  for (const { x, y, kind } of doors) if (kind === 'door') mask[y * width + x] = 1;
  return mask;
}

/**
 * The floors of a settlement's houses carried in under their walls, which are drawn thinner than the cells
 * they stand on: from the middle of an outer wall inwards, and all of the cell of a wall between two rooms.
 */
export function houseFloorsOf(
  settlement: SettlementLayout,
  { width, height }: MapSize,
  gridType: GridType
): HouseFloor[] {
  const { houses, zones } = settlement;
  const walls = houseWallsOf(settlement, width);
  const wide = width + MARGIN * 2;
  const deep = height + MARGIN * 2;
  const [first, laid] = [0, MARGIN].map((cell) => cellCentre({ x: cell, y: cell }, { type: gridType, sizePx: 1 }));
  const shift = { x: first.x - laid.x, y: first.y - laid.y };
  const at = (x: number, y: number) => (y + MARGIN) * wide + x + MARGIN;
  const zoneOf = ({ x, y }: MapPoint) => zones[(y + 1) * width + x + 1];
  return [...new Set(houses.map(zoneOf))].map((zone) => {
    const cells = new Uint8Array(wide * deep).fill(DungeonCell.Room);
    const outside = new Uint8Array(wide * deep);
    for (const house of houses.filter((each) => zoneOf(each) === zone)) {
      const { x, y, w, h } = house;
      for (let row = y; row < y + h; row++) {
        for (let column = x; column < x + w; column++) {
          const isRim = row === y || column === x || row === y + h - 1 || column === x + w - 1;
          if (walls[row * width + column]) cells[at(column, row)] = DungeonCell.Rock;
          else if (!isRim) outside[at(column, row)] = 1;
        }
      }
    }
    const { past } = groundAlongWalls({ width: wide, height: deep, cells, outside }, gridType);
    return { zone, patches: past.map((patch) => movedBy(patch, shift)) };
  });
}

function movedBy(patch: GroundPatch, { x, y }: MapPoint): GroundPatch {
  if (!('corners' in patch)) return { ...patch, x: patch.x + x, y: patch.y + y };
  return { corners: patch.corners.map((corner) => ({ x: corner.x + x, y: corner.y + y })) };
}

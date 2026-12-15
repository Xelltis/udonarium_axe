import {
  HEX_SWITCH_SIDES,
  SQUARE_SWITCH_SIDES,
  SwitchFace,
  TOP_SWITCH_FACE,
  WHOLE_SWITCH_FACE,
} from '@axe/domain/tabletop/board-switch/switch-face';
import { GridType } from '@axe/domain/tabletop/game-table';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { PickPoint2, PrismFace } from '@axe/domain/tabletop/pick/pick-geometry';
import { isOffTheFloor } from '@axe/domain/tabletop/table-surface';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainTopOutline } from '@axe/domain/tabletop/terrain-slope-surface';

/** The points of the compass a face of a block is called by, as the block itself faces, or its top. */
export type SwitchFaceCompass = 'top' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/** The compass a hex block's sides face, from `h0` on, where the hexes have a flat top. */
const FLAT_HEX_COMPASS: readonly SwitchFaceCompass[] = ['n', 'ne', 'se', 's', 'sw', 'nw'];
/** The compass a hex block's sides face, from `h0` on, where the hexes have a point on top. */
const POINTED_HEX_COMPASS: readonly SwitchFaceCompass[] = ['ne', 'e', 'se', 'sw', 'w', 'nw'];

/**
 * The face of a block a press landed on, as a switch names it: its top, or the side it met, named
 * as the block itself faces, so that a block turned round names the same side the same. Its base,
 * which carries no switch, and any face of a block standing anywhere but on the floor, as one stuck
 * to a wall or a board, are the whole block.
 */
export function blockFaceOf(
  terrain: Terrain,
  gridSize: number,
  gridType: GridType,
  face: PrismFace | undefined
): SwitchFace {
  if (isOffTheFloor(terrain)) return WHOLE_SWITCH_FACE;
  if (face === 'top') return TOP_SWITCH_FACE;
  if (typeof face !== 'number') return WHOLE_SWITCH_FACE;
  const outline = terrainTopOutline(terrain, gridSize, gridType);
  if (face < 0 || face >= outline.length) return WHOLE_SWITCH_FACE;
  return sideAt(outwardAngleOf(outline, face), gridType);
}

/**
 * The side of a block turned towards one looking at it along `look` across the table: of the sides
 * it has, the one whose outside faces most straight back along the look, named as
 * {@link blockFaceOf} names it. The whole block for a look that runs nowhere across the table, and
 * for a block standing anywhere but on the floor.
 */
export function blockSideFacing(
  terrain: Terrain,
  gridSize: number,
  gridType: GridType,
  look: { readonly x: number; readonly y: number }
): SwitchFace {
  if (isOffTheFloor(terrain) || Math.hypot(look.x, look.y) < 1e-9) return WHOLE_SWITCH_FACE;
  const turn = (terrain.rotate * Math.PI) / 180;
  const across = -look.x * Math.cos(turn) - look.y * Math.sin(turn);
  const down = look.x * Math.sin(turn) - look.y * Math.cos(turn);
  const wanted = clockwiseFromNorth(across, down);
  const outline = terrainTopOutline(terrain, gridSize, gridType);
  let best: { angle: number; off: number } | null = null;
  for (let side = 0; side < outline.length; side++) {
    const angle = outwardAngleOf(outline, side);
    const off = Math.abs(((angle - wanted + 540) % 360) - 180);
    if (best === null || off < best.off) best = { angle, off };
  }
  return best ? sideAt(best.angle, gridType) : WHOLE_SWITCH_FACE;
}

/**
 * The point of the compass a face is called by on a grid of this kind, as the block itself faces:
 * a hex block's sides face a different way where its hexes have a point on top. Null for the whole
 * block.
 */
export function switchFaceCompass(face: SwitchFace, gridType: GridType): SwitchFaceCompass | null {
  if (face === WHOLE_SWITCH_FACE) return null;
  if (face === TOP_SWITCH_FACE) return 'top';
  const hex = (HEX_SWITCH_SIDES as readonly string[]).indexOf(face);
  if (hex >= 0) return (isFlatTopGrid(gridType) ? FLAT_HEX_COMPASS : POINTED_HEX_COMPASS)[hex];
  return face as SwitchFaceCompass;
}

/**
 * The side whose outside faces this way, clockwise from north in degrees: one of four on a square
 * grid, and of six on a hex one, counted from north on a grid of flat-topped hexes and from the
 * north-east on one of pointed ones.
 */
function sideAt(angle: number, gridType: GridType): SwitchFace {
  if (!isHexGrid(gridType)) return SQUARE_SWITCH_SIDES[mod(Math.round(angle / 90), 4)];
  const from = isFlatTopGrid(gridType) ? 0 : 30;
  return HEX_SWITCH_SIDES[mod(Math.round((angle - from) / 60), 6)];
}

/** Which way the outside of one side of an outline faces, clockwise from north in degrees. */
function outwardAngleOf(outline: readonly PickPoint2[], side: number): number {
  const a = outline[side];
  const b = outline[(side + 1) % outline.length];
  const across = b.x - a.x;
  const down = b.y - a.y;
  return signedAreaOf(outline) > 0 ? clockwiseFromNorth(down, -across) : clockwiseFromNorth(-down, across);
}

/** Twice the area an outline goes round, above nought one way round and below it the other. */
function signedAreaOf(outline: readonly PickPoint2[]): number {
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area;
}

/** The way a step across and down the table runs, clockwise from north in degrees, from 0 up to 360. */
function clockwiseFromNorth(across: number, down: number): number {
  return mod((Math.atan2(across, -down) * 180) / Math.PI, 360);
}

function mod(value: number, by: number): number {
  return ((value % by) + by) % by;
}

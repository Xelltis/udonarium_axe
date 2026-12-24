import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { FloorSeen, SignSeen, SpellSeen } from '@axe/domain/rules5e/standing-looks';
import { cellCenterOf, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { areaLayers } from '@axe/features/dungeon-run/area-marks';
import { signMarks } from '@axe/features/dungeon-run/standing-marks/spell-signs';
import type { Levels } from '@axe/features/dungeon-run/way-marks';
import type { FloorMarkLayer, FloorStroke } from '@axe/ui/tabletop/floor-marks';

/** How far over the ground what spells left lies, under where a hand may walk and what it points at. */
const LEFT_LIFT = 2;

const EDGE_PX = 2.5;
const FRAME_PX = 5;
const EDGE_OPACITY = 0.85;
const BROKEN: readonly number[] = [10, 7];

/** The line round the space of something that fills it. */
function frameOf(colour: string): FloorStroke {
  return { colour, widthPx: FRAME_PX, round: true };
}

function floorLayers(
  grid: CellGrid,
  { cells, colour, opacity, edge, rim }: FloorSeen,
  levels: Levels
): FloorMarkLayer[] {
  const line: FloorStroke = { colour: rim ?? colour, widthPx: EDGE_PX, opacity: EDGE_OPACITY, round: true };
  const stroke = edge === 'broken' ? { ...line, dash: BROKEN } : edge && line;
  return areaLayers(grid, cells, levels, LEFT_LIFT, stroke, { colour, opacity });
}

function signLayers(grid: CellGrid, { sign, at, span, colour, framed }: SignSeen, levels: Levels): FloorMarkLayer[] {
  const space = footprintOf(grid, { at, span });
  const middles = space.map((cell) => cellCenterOf(grid, cell));
  const middle = {
    x: middles.reduce((sum, { x }) => sum + x, 0) / middles.length,
    y: middles.reduce((sum, { y }) => sum + y, 0) / middles.length,
  };
  return [
    ...(framed ? areaLayers(grid, space, levels, LEFT_LIFT, frameOf(colour)) : []),
    { heightPx: levels(at) + LEFT_LIFT, marks: signMarks(sign, middle, span * grid.sizePx, colour) },
  ];
}

/** What the spells still going on colour on the floor, and the pictures of what of them stands or hangs somewhere. */
export function standingLayers(grid: CellGrid, spells: readonly SpellSeen[], levels: Levels): FloorMarkLayer[] {
  return [
    ...spells.flatMap(({ floors }) => floors.flatMap((one) => floorLayers(grid, one, levels))),
    ...spells.flatMap(({ signs }) => signs.flatMap((one) => signLayers(grid, one, levels))),
  ];
}

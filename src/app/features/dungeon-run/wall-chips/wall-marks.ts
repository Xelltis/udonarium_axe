import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import type { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';
import { areaLayers } from '@axe/features/dungeon-run/area-marks';
import { type Levels, POINTED_LIFT } from '@axe/features/dungeon-run/way-marks';
import { arrowMarksOf } from '@axe/ui/tabletop/arrow-marks';
import type { FloorFill, FloorMarkLayer, FloorStroke } from '@axe/ui/tabletop/floor-marks';

/** Where the wall a hand draws would stand, and where it would not, being begun at the cell pointed at. */
const WALL_FILL: FloorFill = { colour: 'rgb(255, 209, 102)', opacity: 0.4 };
const WALL_EDGE: FloorStroke = { colour: 'rgba(255, 226, 150, 0.95)', widthPx: 4, round: true };
/** The cells off the side of it that burns, or that is the front of it. */
const BAND_FILL: FloorFill = { colour: 'rgb(255, 120, 50)', opacity: 0.2 };
const BAND_EDGE: FloorStroke = { colour: 'rgba(255, 150, 90, 0.8)', widthPx: 2, round: true, dash: [8, 6] };
/** Each point of it pressed so far. */
const POINT_FILL: FloorFill = { colour: 'rgb(27, 20, 6)', opacity: 0.85 };
const POINT_EDGE: FloorStroke = { colour: 'rgb(255, 209, 102)', widthPx: 4 };
const POINT_PX = 7;
/** Where one it cuts may be pushed, and where those told of already are. */
const OFFER_COLOUR = 'rgba(255, 236, 140, 0.95)';
const TOLD_COLOUR = 'rgba(118, 232, 142, 0.95)';
const OFFER_FILL: FloorFill = { colour: 'rgb(255, 236, 140)', opacity: 0.22 };

/**
 * The wall a hand lays as it is drawn now, on the floor: the cells it would stand on, those off the side of it that
 * burns, the points pressed, and an arrow to each place the one to be pushed next may go, or those told of go to.
 */
export function wallLayersOf(
  { battle, board: { grid } }: HandTurn,
  walls: Pick<HandWallService, 'drawn' | 'pushing' | 'stage'>,
  levels: Levels
): FloorMarkLayer[] {
  const drawn = walls.drawn();
  if (!drawn) return [];
  const pushing = walls.pushing();
  const isPushed = walls.stage() === 'push';
  const arrows = (isPushed ? drawn.pushed : []).flatMap(({ who, offers, to }): FloorMarkLayer[] => {
    const one = battle.fighters.find(({ id }) => id === who);
    if (!one) return [];
    const isNext = who === pushing?.who;
    const half = ((one.span - 1) * grid.sizePx) / 2;
    const middleOf = (cell: number) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x + half, y: y + half };
    };
    const from = middleOf(one.at);
    return (isNext ? offers : [to]).map((cell) => {
      const goal = middleOf(cell);
      const length = Math.hypot(goal.x - from.x, goal.y - from.y);
      const angle = (Math.atan2(goal.y - from.y, goal.x - from.x) * 180) / Math.PI;
      const colour = isNext ? OFFER_COLOUR : TOLD_COLOUR;
      return {
        heightPx: Math.max(levels(one.at), levels(cell)) + POINTED_LIFT,
        marks: arrowMarksOf({ ...from, z: 0, length, angle }, colour),
      };
    });
  });
  return [
    ...areaLayers(grid, drawn.band, levels, POINTED_LIFT, BAND_EDGE, BAND_FILL),
    ...areaLayers(grid, drawn.cells, levels, POINTED_LIFT, WALL_EDGE, WALL_FILL),
    ...(pushing ? areaLayers(grid, pushing.offers, levels, POINTED_LIFT, WALL_EDGE, OFFER_FILL) : []),
    ...drawn.laid.points.map((cell) => ({
      heightPx: levels(cell) + POINTED_LIFT,
      marks: [
        { kind: 'circle' as const, ...cellCenterOf(grid, cell), r: POINT_PX, fill: POINT_FILL, stroke: POINT_EDGE },
      ],
    })),
    ...arrows,
  ];
}

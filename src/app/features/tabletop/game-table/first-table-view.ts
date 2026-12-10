import { isTutorialPart } from '@axe/application/tabletop/tutorial-board';
import { type TableCameraView, type TableLayout, type TablePoint } from '@axe/domain/tabletop/camera/table-camera';
import { type FrameInset, framingView } from '@axe/domain/tabletop/camera/table-framing';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { whiteBoardFrame } from '@axe/domain/tabletop/white-board-frame';
import { zoomOutLimitZ } from '@axe/features/tabletop/game-table/game-table-gesture.service';

/** How far in from the edges of the table's screen the first view keeps what it frames, in pixels. */
const EDGE_PX = 24;

/** How far in from the table's edges the first view keeps what it frames, all round. */
const FIRST_VIEW_INSET: FrameInset = { top: EDGE_PX, right: EDGE_PX, bottom: EDGE_PX, left: EDGE_PX };

/** The corners of the table's board and of the tutorial board standing on its edge, where it has one. */
export function firstViewPoints(table: GameTable): TablePoint[] {
  const width = table.width * table.gridSize;
  const height = table.height * table.gridSize;
  const points: TablePoint[] = [
    { x: 0, y: 0, z: 0 },
    { x: width, y: 0, z: 0 },
    { x: 0, y: height, z: 0 },
    { x: width, y: height, z: 0 },
  ];
  for (const board of table.whiteBoards) {
    if (!isTutorialPart(board.identifier)) continue;
    const frame = whiteBoardFrame(board, table.gridSize);
    const across = board.width * table.gridSize;
    const down = board.height * table.gridSize;
    for (const [u, v] of [
      [0, 0],
      [across, 0],
      [0, down],
      [across, down],
    ]) {
      points.push({
        x: frame.origin.x + frame.u.x * u + frame.v.x * v,
        y: frame.origin.y + frame.u.y * u + frame.v.y * v,
        z: frame.origin.z + frame.u.z * u + frame.v.z * v,
      });
    }
  }
  return points;
}

/**
 * The view a first table opens with: facing as the view given does, brought back, as far as the
 * table's zoom allows, until the whole table and the tutorial board standing on its edge are drawn on
 * the table's screen within `FIRST_VIEW_INSET` of its edges, and never nearer than the view given. A
 * large screen sees them as the view given does; a small one, as a phone's, from further back.
 */
export function firstTableView(view: TableCameraView, layout: TableLayout, table: GameTable): TableCameraView {
  return framingView(view, layout, firstViewPoints(table), FIRST_VIEW_INSET, {
    furthest: zoomOutLimitZ(table.gridSize, layout),
    nearest: view.positionZ,
  });
}

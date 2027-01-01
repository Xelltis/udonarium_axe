import type { MapScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { builtOnScene, floorsUnderWalls, type WallFloor } from '@axe/domain/map-editor/wall-floors';
import { cellsBySide } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';

/** The model of a cell of eaves, made with its back to the wall to the north. */
export const EAVES_MODEL = 'prop_tileEaves';
/** The walls of the houses that have eaves over what opens out of them, where another storey stands on them. */
const EAVED_WALLS: ReadonlySet<string> = new Set(['plaster_wall', 'plaster_ruin_wall']);
/** How far out from the middle of the walls the middle of the eaves lies, and how far under the floor over them their foot is, in cells. */
const EAVES_OUT = 0.5;
const EAVES_UNDER = 0.56;

/**
 * The eaves that run along a house of more than one storey, over its veranda and over the doors it is come into by, as
 * they hang from the storey over it: out over what they shelter, just under the floor of that. None for a house of no such kind.
 */
export function eavesOver(below: MapScene, name: string): Omit<SceneThing, 'id'>[] {
  const model = placeableModelOf(EAVES_MODEL);
  const grid = cellGridOf(below.cols, below.rows, below.cellPx, below.gridType);
  const under = floorsUnderWalls(below, grid);
  if (!model || under.size < 1) return [];
  const built = builtOnScene(below, grid);
  const isOutside = ({ looksTo }: WallFloor) => looksTo === 'outside';
  const isEaved = (cell: number) =>
    [cell, ...cellsBySide(grid, cell)].some((one) =>
      EAVED_WALLS.has(bundledNameOf(built.get(one)?.thing.look.model ?? ''))
    );
  const isSheltered = (cell: number): boolean => {
    const outside = under.get(cell)?.filter(isOutside) ?? [];
    if (outside.length < 1 || !isEaved(cell)) return false;
    return outside.every(({ rise }) => rise > 0) || built.get(cell)!.kind === 'door';
  };
  const hung = bundledThing(model, name);
  const eaves: Omit<SceneThing, 'id'>[] = [];
  for (const cell of under.keys()) {
    const at = cellCenterOf(grid, cell);
    for (const near of cellsBySide(grid, cell)) {
      if (near <= cell || !under.get(near)?.some(isOutside) || !under.get(cell)!.some(isOutside)) continue;
      if (!isSheltered(cell) && !isSheltered(near)) continue;
      const to = cellCenterOf(grid, near);
      const long = Math.hypot(to.x - at.x, to.y - at.y);
      const way = { x: (to.x - at.x) / long, y: (to.y - at.y) / long };
      for (const side of [1, -1]) {
        const out = { x: -way.y * side, y: way.x * side };
        const middle = { x: (at.x + to.x) / 2, y: (at.y + to.y) / 2 };
        // Out of doors lies a cell with nothing built on it and no floor of a room.
        const past = cellIndexAt(
          grid,
          middle.x + (out.x * 0.7 + way.x * 0.1) * grid.sizePx,
          middle.y + (out.y * 0.7 + way.y * 0.1) * grid.sizePx
        );
        const looks = [cell, near].some((one) => under.get(one)!.some((floor) => isOutside(floor)));
        if (!looks || (past >= 0 && (built.has(past) || isIndoors(below, past)))) continue;
        eaves.push({
          ...hung,
          x: middle.x / grid.sizePx + out.x * EAVES_OUT,
          y: middle.y / grid.sizePx + out.y * EAVES_OUT,
          turn: (Math.round((Math.atan2(-out.x, out.y) * 180) / Math.PI) + 360) % 360,
          lift: -EAVES_UNDER,
        });
      }
    }
  }
  return eaves;
}

/** Whether the floor of a room is laid on a cell. */
function isIndoors({ layers, cols }: MapScene, cell: number): boolean {
  const key = `${cell % cols},${Math.floor(cell / cols)}`;
  return layers.some((layer) => layer.kind === 'cell' && layer.rooms === true && key in layer.cells);
}

import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { cellCenterOf, cellCount } from '@axe/domain/tabletop/fog/cell-grid';
import { blockOrigin, mergeSpanFor } from '@axe/domain/tabletop/map-grid';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';

/** The most cells one patch of open water runs to either way. */
const MOST_A_PATCH = 10;

/** How much of the water is still ice where that has broken: floes that bear nobody, by which it is known to be cold. */
const FLOES = 0.3;

/** How much higher open water stands than the ice about it, in cells, so that it is what is there. */
const OVER_ICE = 0.02;

/**
 * The holes in ice that has broken, as patches of open water of the table like any other, with floes in them.
 *
 * Asked of the seat that runs the adventure alone, before the board is read anew.
 */
@Injectable({ providedIn: 'root' })
export class AdventureIceService {
  private readonly t = inject(TRANSLATE_FN);

  /** Has the cells the ice of a board has broken on be open water on its table from then on. */
  settle(board: AdventureBoard): void {
    const { iceBroken = [] } = board.battle;
    board.battle.iceBroken = undefined;
    const { grid } = board;
    const mask = new Uint8Array(cellCount(grid));
    for (const cell of iceBroken) mask[cell] = 1;
    if (iceBroken.length < 1) return;
    for (const rect of mergeMaskToRects(mask, grid.cols, grid.rows, mergeSpanFor(grid, MOST_A_PATCH))) {
      const { x, y } = cellCenterOf(grid, rect.y * grid.cols + rect.x);
      const ice = frozenAt(board, x, y);
      if (!ice) continue;
      const hole = TableAmbience.create(this.t('feature.ambience.kind.water'), 'water', rect.w, rect.h);
      hole.ambienceColor = ice.ambienceColor;
      hole.turbidity = ice.turbidity;
      hole.surfaceHeight = ice.surfaceHeight + OVER_ICE;
      hole.iceCover = FLOES;
      hole.isLock = true;
      hole.location = { name: 'table', ...blockOrigin(rect, grid) };
      hole.posZ = ice.posZ;
      board.table.appendChild(hole);
      hole.update();
    }
  }
}

/** The patch of ice at a point of the table of a board, the highest of those there. */
function frozenAt({ table, grid }: AdventureBoard, x: number, y: number): TableAmbience | undefined {
  const isOver = ({ location, width, height }: TableAmbience): boolean =>
    x >= location.x && y >= location.y && x < location.x + width * grid.sizePx && y < location.y + height * grid.sizePx;
  return table.ambiences
    .filter((one) => one.kind === 'water' && one.isVisibleOnTable && isOver(one))
    .sort((a, b) => b.surface - a.surface)[0];
}

import { afterNextRender, effect, Injector, untracked } from '@angular/core';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';
import { squareSpanOf } from '@axe/domain/tabletop/move/move-grid';
import { boardShapeOf } from '@axe/domain/tabletop/world/table-world';
import { GameTableGestureService } from '@axe/features/tabletop/game-table/game-table-gesture.service';
import { gridCanvasScale } from '@axe/features/tabletop/game-table/grid-canvas-scale';
import { GridLineRender } from '@axe/features/tabletop/game-table/grid-line-render';

/** What the table's grid is drawn from and handed to. */
export interface TableGridCanvasSources {
  readonly renderLite: RenderLiteService;
  readonly scene: Table3dService;
  readonly gesture: GameTableGestureService;
  readonly injector: Injector;
  /** The table in use, whose size and grid are drawn. */
  readonly table: () => GameTable;
  /** The canvas the grid is drawn on. */
  readonly canvas: () => HTMLCanvasElement;
  /** Tells the camera where the table sits and how big its board is, once the board has been sized. */
  readonly layOutCamera: () => void;
}

/**
 * The table's grid, drawn on a canvas of its own and handed to the canvas the scene is drawn on.
 *
 * A table announces every change to itself and to what stands on it, and drawing the grid over a
 * whole board is the dearest thing on that path, so the drawing is left as it stands unless one of
 * the things it is drawn from has changed.
 */
export class TableGridCanvas {
  /** What the grid on the canvas was drawn from, so it is only drawn again when one of them changes. */
  private drawnFrom: string | null = null;
  /** How many times the page has drawn its grid, so the canvas draws it again from the page's. */
  private revision = 0;
  private boardPx = { width: 0, height: 0 };

  constructor(private readonly from: TableGridCanvasSources) {}

  /** The board as wide and deep as its cells run, as last written to the table's box. */
  get boardSize(): { width: number; height: number } {
    return this.boardPx;
  }

  /** Hands the canvas the grid again whenever the grid is shown or hidden. */
  followShown(): void {
    effect(
      () => {
        this.from.gesture.gridOpacity();
        untracked(() => this.share());
      },
      { injector: this.from.injector }
    );
  }

  /** Draws the grid from the table as it stands now. */
  redraw(): void {
    const table = this.from.table();
    this.draw(
      table.width,
      table.height,
      table.gridSize,
      table.gridType,
      table.gridColor,
      table.gridFontColor,
      squareSpanOf(table)
    );
  }

  /**
   * Hands the canvas the grid: the canvas it is drawn on, where that lies on the board, which is the
   * box the board's picture is stretched over, and how opaque it is shown.
   */
  private share(): void {
    const table = this.from.table();
    this.from.scene.showGrid({
      canvas: this.from.canvas(),
      box: boardShapeOf(table.width, table.height, table.gridSize, table.gridType).box,
      opacity: this.from.gesture.gridOpacity(),
      revision: this.revision,
    });
  }

  /** Sizes the board and draws its grid, where something it is drawn from has changed. */
  private draw(
    width: number,
    height: number,
    gridSize: number,
    gridType: GridType,
    gridColor: string,
    gridFontColor: string,
    squareSpan: number
  ): void {
    const geo = computeHexMaskGeometry(width, height, gridSize, gridType);
    const boardWidthPx = geo ? geo.pixelW : width * gridSize;
    const boardHeightPx = geo ? geo.pixelH : height * gridSize;
    const scale = gridCanvasScale(boardWidthPx, boardHeightPx, this.from.renderLite.active());
    const drawnFrom = `${width}|${height}|${gridSize}|${gridType}|${gridColor}|${gridFontColor}|${scale}|${squareSpan}`;
    if (drawnFrom === this.drawnFrom) return;
    this.drawnFrom = drawnFrom;
    const canvas = this.from.canvas();
    this.boardPx = { width: width * gridSize, height: height * gridSize };
    this.from.layOutCamera();
    canvas.style.width = scale === 1 ? '' : `${boardWidthPx}px`;
    canvas.style.height = scale === 1 ? '' : `${boardHeightPx}px`;

    const render = new GridLineRender(canvas, scale);
    if (geo) {
      render.renderViewport(
        geo.pixelW,
        geo.pixelH,
        gridSize,
        gridType,
        gridColor,
        gridFontColor,
        -geo.offsetY,
        -geo.offsetX
      );
    } else {
      render.render(width, height, gridSize, gridType, gridColor, gridFontColor, false, 0, 0, squareSpan);
    }
    this.revision++;
    this.share();
    afterNextRender(() => this.share(), { injector: this.from.injector });
  }
}

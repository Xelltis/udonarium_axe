import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { clamp } from '@axe/core/util/clamp';
import { deepenedBench } from '@axe/domain/tabletop/cast-place/bench-layout';
import { isBench } from '@axe/domain/tabletop/cast-place/cast-place';
import {
  benchRect,
  CastFloor,
  DEEPEST_PLACE,
  FloorRect,
  stageRect,
} from '@axe/domain/tabletop/cast-place/cast-place-rect';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { boardExtentPx } from '@axe/domain/tabletop/map-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** The colours a place for characters is drawn in, its line and its tag alike, until another is chosen. */
const PLACE_COLOURS = { bench: '#8fb0cf', stage: '#f2a93b' } as const;

/** How opaque the face of a place for characters is out of 1, which lets the map under it be read. */
const PLACE_OPACITY = 0.16;

/**
 * Sets out places for characters on the table in view: a bench along its south edge, clear of the map,
 * for those not in the scene, and a stage on the map for those in it. Each is a white board lying
 * flat that says what it is for, so it is moved, turned, sized, locked and taken away as a board is.
 */
@Injectable({ providedIn: 'root' })
export class CastPlaceMakingService {
  private readonly t = inject(TRANSLATE_FN);

  /** Sets out a bench beside the table in view; null with no table in view. */
  makeBench(): WhiteBoard | null {
    const table = TableSelecter.instance.viewTable;
    if (!table) return null;
    return this.make(table, 'bench', benchRect(floorOf(table), lyingOn(table)));
  }

  /** Sets out a stage on the table in view from the cell of a point; null with no table in view. */
  makeStage(at: { readonly x: number; readonly y: number }): WhiteBoard | null {
    const table = TableSelecter.instance.viewTable;
    if (!table) return null;
    return this.make(table, 'stage', stageRect(floorOf(table), at));
  }

  /**
   * Makes a place so many cells deep, between one and `DEEPEST_PLACE`, its first row staying where it lies.
   * A bench is told as well, being as deep as this at the least however few wait on it.
   */
  deepen(place: WhiteBoard, rows: number): void {
    const height = clamp(Math.round(rows), 1, DEEPEST_PLACE);
    if (isBench(place)) place.benchRows = `${height}`;
    const cell = place.parent instanceof GameTable ? place.parent.gridSize : 50;
    const { x, y } = deepenedBench(place, height, cell);
    place.height = height;
    place.location = { ...place.location, x, y };
  }

  private make(
    table: GameTable,
    place: 'bench' | 'stage',
    rect: { x: number; y: number; width: number; height: number }
  ): WhiteBoard {
    const board = WhiteBoard.create(this.t(`feature.castPlace.${place}`), rect.width, rect.height, 1);
    board.opacity = PLACE_OPACITY;
    board.place = place;
    board.color = PLACE_COLOURS[place];
    board.isDropShadow = false;
    board.location = { name: 'table', x: rect.x, y: rect.y };
    table.appendChild(board);
    board.update();
    return board;
  }
}

/** The room the cells of a table take, which on hexes is not as many cells as it has across and down. */
export function floorOf(table: GameTable): CastFloor {
  const extent = boardExtentPx(
    { width: table.width, height: table.height },
    { sizePx: table.gridSize, type: table.gridType }
  );
  return { minX: 0, minY: 0, maxX: extent.widthPx, maxY: extent.heightPx, cellPx: table.gridSize };
}

/** What lies on the floor of a table that a place set out beside it keeps clear of, as it lies unturned. */
function lyingOn(table: GameTable): FloorRect[] {
  const cell = table.gridSize;
  const sided = [...table.boardsShown, ...table.masks, ...table.floorPictures].map((thing) => ({
    x: thing.location.x,
    y: thing.location.y,
    width: thing.width * cell,
    height: thing.height * cell,
  }));
  const blocks = table.terrains.map((block) => ({
    x: block.location.x,
    y: block.location.y,
    width: block.width * cell,
    height: block.depth * cell,
  }));
  return [...sided, ...blocks];
}

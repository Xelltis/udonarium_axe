import { inject, Injectable } from '@angular/core';
import type { PartySpot } from '@axe/application/tabletop/party-set-out.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { type CellGrid, forEachCell } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { blockedByTerrain } from '@axe/domain/tabletop/move/blocked-cells';
import { isDeck } from '@axe/domain/tabletop/move/deck-levels';
import { setDownHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { occupiedCells } from '@axe/domain/tabletop/move/occupied-cells';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { onStorey, storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';

/** Where a piece was found room, by its corner in table pixels. */
interface FoundSpot {
  readonly character: GameCharacter;
  readonly x: number;
  readonly y: number;
}

/**
 * Where there is room on the storeys of the table in view for pieces the table sets down by itself, as a party gathered,
 * pieces lined up or shifted apart, or copies a switch lays: which storey they go to, what of it is taken, and how high
 * they stand on it. On a table of the ground alone they stand on the board, among whatever else does.
 */
@Injectable({ providedIn: 'root' })
export class StoreyRoomService {
  private readonly storeys = inject(StoreyViewService);

  /** The storey a hand means that points at the table there, which is the one this seat sees at the point. */
  storeyAt({ x, y }: { readonly x: number; readonly y: number }): number {
    return this.storeys.storeySeenAt(x, y);
  }

  /** The storey under a point of one, for what is set down off the edge of its floor: that one, or the highest under it there. */
  storeyUnder({ x, y }: { readonly x: number; readonly y: number }, storey: number): number {
    return this.storeys.storeySeenAt(x, y, storey);
  }

  /** The storey a piece stands on. */
  storeyOf(piece: GameCharacter): number {
    return this.storeys.storeyOf(piece);
  }

  /**
   * The cells of a storey no piece is to be set down in: those that any of the pieces given stands in there, and, over
   * the ground, those with none of its floor or with something built on it.
   */
  takenOn(storey: number, table: GameTable, grid: CellGrid, standing: readonly GameCharacter[]): CellBits {
    const there = standing.filter((piece) => this.storeys.storeyOf(piece) === storey);
    const taken = occupiedCells(grid, there, '');
    if (storey < 2) return taken;
    forEachCell(grid, (cell, x, y) => {
      if (this.storeys.storeySeenAt(x, y, storey) !== storey) taken.set(cell);
    });
    const built = onStorey(table.terrains, storey).filter((terrain) => !isDeck(terrain));
    taken.or(blockedByTerrain(grid, built));
    return taken;
  }

  /** The spots pieces were found on a storey, each as high as what it is set down on there. */
  spotsOn(storey: number, table: GameTable, found: readonly FoundSpot[]): PartySpot[] {
    return found.map(({ character, x, y }) => ({
      ...{ carrier: character, x, y },
      z: this.heightOn(storey, table, character, { x, y }),
    }));
  }

  /** How high a piece stands set down on a storey with its corner at a point, as its own height is kept: on the board, for the ground. */
  heightOn(storey: number, table: GameTable, piece: GameCharacter, corner: { x: number; y: number }): number {
    if (storey < 2) return 0;
    const half = pieceCentreOffsetPx(piece, table.gridSize);
    const under = table.terrains.filter((terrain) => storeyOf(terrain) <= storey);
    return setDownHeightAt(under, table.gridSize, corner.x + half, corner.y + half, table.gridType);
  }
}

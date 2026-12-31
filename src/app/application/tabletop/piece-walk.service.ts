import { inject, Injectable } from '@angular/core';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  directionOf,
  type FirstPersonMove,
  headingVector,
  latticeOf,
  rotateOfFacing,
} from '@axe/domain/tabletop/first-person/first-person-lattice';
import { freeStepClear } from '@axe/domain/tabletop/first-person/free-step';
import { cellCenterOf, type CellGrid, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { moveNeighbourToward } from '@axe/domain/tabletop/move/move-neighbours';
import { pieceCellOf, pieceCentreOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { standsInPlay } from '@axe/domain/tabletop/tabletop-object';

/**
 * Walks a piece one step over the table, whichever way it is asked to: from its own eye, or by the keys of
 * the table. A step goes where the walls, the height of the ground and the pieces standing there let it, as a
 * reach has it, and by the way of whoever has a say in how pieces get about, as an adventure has.
 */
@Injectable({ providedIn: 'root' })
export class PieceWalkService {
  private readonly objectStore = inject(ObjectStore);
  private readonly roomRules = inject(RoomRulesService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);
  private readonly moveRange = inject(MoveRangeService);
  private readonly warden = inject(MoveWardenService);
  private readonly pieceStep = inject(PieceStepService);
  private readonly raisedGround = inject(StandingGroundService);
  private readonly triggers = inject(TriggerFireService);

  /** The pieces whose last step somebody with a say in how pieces get about took for them. */
  private readonly led = new WeakSet<GameCharacter>();

  /**
   * Walks a piece one step the way given from a bearing, clockwise from the top of the board in degrees, and
   * answers whether it went; `ending` is whether it comes to rest there. One that goes on level ground
   * stands where it stepped to as soon as this has been asked.
   */
  async step(piece: GameCharacter, bearing: number, move: FirstPersonMove, ending = true): Promise<boolean> {
    const table = TableSelecter.instance.viewTable;
    const grid = this.vision.cellGrid();
    if (!table || !grid) return false;
    const lattice = latticeOf(table.gridType);
    const facing = directionOf(lattice, bearing, move);
    if (facing === null) return false;
    return lattice.kind === 'free'
      ? this.stepFreely(piece, table, rotateOfFacing(lattice, facing), ending)
      : this.stepOntoCell(piece, table, grid, facing, ending);
  }

  /**
   * Has a piece that stepped without `ending` come to rest where it stands, which sets off the ground that
   * waits for a walk to end. One that somebody with a say in how pieces get about walked has done so already.
   */
  rest(piece: GameCharacter): void {
    const table = TableSelecter.instance.viewTable;
    const grid = this.vision.cellGrid();
    if (!table || !grid || this.led.has(piece)) return;
    const cell = pieceCellOf(grid, piece, table.gridSize);
    if (cell >= 0) this.triggers.rested(piece, grid, cell);
  }

  private async stepOntoCell(
    piece: GameCharacter,
    table: GameTable,
    grid: CellGrid,
    facing: number,
    ending: boolean
  ): Promise<boolean> {
    const from = pieceCellOf(grid, piece, table.gridSize);
    const to = moveNeighbourToward(grid, from, facing);
    if (to < 0 || !this.moveRange.canStepTo(piece, to)) return false;
    const way = [from, to].map((cell) => cellCenterOf(grid, cell));
    const led = this.warden.current?.walk(piece, way);
    if (led) {
      this.led.add(piece);
      return led;
    }
    this.led.delete(piece);
    await this.pieceStep.step(piece, table, grid, to, ending);
    return true;
  }

  private async stepFreely(piece: GameCharacter, table: GameTable, bearing: number, ending: boolean): Promise<boolean> {
    const from = pieceCentreOf(piece, table.gridSize);
    const heading = headingVector(bearing);
    const to = { x: from.x + heading.x * table.gridSize, y: from.y + heading.y * table.gridSize };
    const ground = {
      widthPx: table.width * table.gridSize,
      heightPx: table.height * table.gridSize,
      gridSize: table.gridSize,
      terrains: this.storeys.builtAround(piece, table.terrains),
      others: this.othersOf(piece, table),
      raised: this.raisedGround.surface(),
    };
    if (!freeStepClear(from, to, ground)) return false;
    await this.pieceStep.stepToPoint(piece, table, to, ending);
    return true;
  }

  /**
   * The pieces a step on a gridless table may not walk into: those standing on the floor that this
   * seat can see. A piece the dark or the fog hides does not stop a step, as on a grid, or the
   * refusal would tell of a piece nobody could see.
   */
  private othersOf(piece: GameCharacter, table: GameTable): CellPoint[] {
    if (this.roomRules.rulesFor(table).piecesShareCells) return [];
    const others: CellPoint[] = [];
    for (const other of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      if (other.identifier === piece.identifier || !other.isVisibleOnTable || !standsInPlay(other)) continue;
      if (!this.vision.isTokenVisible(other)) continue;
      if (this.storeys.storeyOf(other) !== this.storeys.storeyOf(piece)) continue;
      others.push(pieceCentreOf(other, table.gridSize));
    }
    return others;
  }
}

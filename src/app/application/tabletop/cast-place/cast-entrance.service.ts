import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { CastPlaceKeeperService } from '@axe/application/tabletop/cast-place/cast-place-keeper.service';
import { PartySetOutService } from '@axe/application/tabletop/party-set-out.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { StoreyRoomService } from '@axe/application/tabletop/storey-room.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { locationFor } from '@axe/domain/tabletop/cast-place/bench-standing';
import { isStage } from '@axe/domain/tabletop/cast-place/cast-place';
import { entranceSpots, type FloorPoint } from '@axe/domain/tabletop/cast-place/entrance-spots';
import { pointOffStage } from '@axe/domain/tabletop/cast-place/stage-ground';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { pieceCentreOf, pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { isOffTheFloor } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { tableRangeCentre } from '@axe/domain/ui/panel-dock';

/**
 * Brings pieces into the scene played on the table in view and sends them back to its benches, as their
 * menus ask: each with what it is carried off with, the mount it rides or the body it is a part of, and
 * with those that ride it, its parts and those it holds.
 *
 * A piece brought in or sent back so was not walked, so nothing on the way goes off.
 */
@Injectable({ providedIn: 'root' })
export class CastEntranceService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly castPlaces = inject(CastPlaceService);
  private readonly keeper = inject(CastPlaceKeeperService);
  private readonly setOut = inject(PartySetOutService);
  private readonly room = inject(StoreyRoomService);
  private readonly links = inject(PieceLinksService);
  private readonly tablePick = inject(TablePickService);
  private readonly dock = inject(PanelDockService);

  /** Brings pieces in as their menus ask, each this seat may move, and has it heard; see {@link bringIn}. */
  enter(pieces: readonly GameCharacter[]): GameCharacter[] {
    return this.tell(this.bringIn(pieces.filter((piece) => this.permission.canHandle(piece))));
  }

  /**
   * Stands pieces in the scene side by side, in the free cells nearest those of their side already in it,
   * or else the middle of the stage, or of the screen on a table with none. Answers every piece moved.
   */
  bringIn(coming: readonly GameCharacter[]): GameCharacter[] {
    const table = TableSelecter.instance.viewTable;
    if (!table || !(table.gridSize > 0) || coming.length < 1) return [];
    const cellPx = table.gridSize;
    const chains = this.setOut.chainsOf(coming);
    const carriers = this.setOut.carriersOf(chains);
    const moving = this.setOut.movingWith(carriers, coming);
    const staying = this.pieces().filter((piece) => !moving.has(piece));
    const stages = table.boardsShown.filter(isStage);
    const grid = moveGridOf(table);
    const { storey, ...near } = this.placeToComeIn(table, carriers[0], staying);
    const spots = entranceSpots(
      {
        grid,
        cellPx,
        taken: this.room.takenOn(storey, table, grid, staying),
        stages,
        onStages: staying.filter((piece) => this.castPlaces.isInScene(piece)).length,
      },
      carriers,
      near
    );
    return this.setOut.setOut(
      this.room.spotsOn(
        storey,
        table,
        spots.map(({ piece, ...corner }) => ({ character: piece, ...corner }))
      ),
      chains,
      cellPx
    );
  }

  /** Sends pieces back, each to the end of the bench that takes it. One no bench here takes stays. Answers every piece moved. */
  leave(pieces: readonly GameCharacter[]): GameCharacter[] {
    const leaving = pieces.filter((piece) => this.permission.canHandle(piece));
    const byBench = new Map<WhiteBoard, GameCharacter[]>();
    for (const carrier of this.setOut.carriersOf(this.setOut.chainsOf(leaving))) {
      const bench = this.castPlaces.benchFor(carrier);
      if (bench) byBench.set(bench, [...(byBench.get(bench) ?? []), carrier]);
    }
    return this.tell(GameObject.batch(() => [...byBench].flatMap(([bench, carriers]) => this.sendTo(bench, carriers))));
  }

  /**
   * Has pieces wait on a bench after those already on it, what goes with each going along and whoever
   * stays and held one of them letting go. They are carried as no other, as `PartySetOutService.carriersOf`
   * answers them. Answers every piece moved.
   */
  sendTo(bench: WhiteBoard, carriers: readonly GameCharacter[]): GameCharacter[] {
    const cellPx = bench.parent instanceof GameTable ? bench.parent.gridSize : 0;
    if (!(cellPx > 0) || carriers.length < 1) return [];
    return GameObject.batch(() => {
      this.setOut.letGoOfStaying(this.setOut.movingWith(carriers, carriers));
      for (const [order, piece] of carriers.entries()) {
        const half = pieceCentreOffsetPx(piece, cellPx);
        const last = pointOffStage(bench, { x: half, y: (bench.height + order) * cellPx + half }, cellPx);
        piece.location = locationFor({ ...piece.location, x: last.x - half, y: last.y - half }, bench);
        piece.posZ = 0;
        piece.update();
      }
      const carried = this.links.carryBoundAll(carriers, cellPx);
      this.keeper.layOut(bench);
      return [...carriers, ...carried];
    });
  }

  /** The point those coming in are gathered about; see {@link enter}. */
  private placeToComeIn(
    table: GameTable,
    piece: GameCharacter,
    staying: readonly GameCharacter[]
  ): FloorPoint & { readonly storey: number } {
    const cellPx = table.gridSize;
    const beside = staying.filter((one) => !isOffTheFloor(one) && this.castPlaces.isInScene(one));
    const own = beside.filter((one) => one.isNpc === piece.isNpc);
    const middles = (own.length > 0 ? own : beside).map((one) => ({
      ...pieceCentreOf(one, cellPx),
      storey: this.room.storeyOf(one),
    }));
    if (middles.length > 0) return nearestOf(middles, meanOf(middles));
    const [stage] = table.boardsShown.filter(isStage);
    if (stage) {
      const middle = { x: (stage.width * cellPx) / 2, y: (stage.height * cellPx) / 2 };
      return { ...pointOffStage(stage, middle, cellPx), storey: 1 };
    }
    const { x, y } = tableRangeCentre(this.dock.tableRange());
    const landing = this.tablePick.landingAt(x, y);
    return { ...landing, storey: this.room.storeyAt(landing) };
  }

  private tell(moved: readonly GameCharacter[]): GameCharacter[] {
    for (const piece of moved) this.objectChange.notifyChanged(piece.identifier);
    if (moved.length > 0) SoundEffect.play(PresetSound.piecePut);
    return [...moved];
  }

  private pieces(): GameCharacter[] {
    return this.objectStore.getObjects<GameCharacter>(GameCharacter);
  }
}

/** The point midway among some. */
function meanOf(points: readonly FloorPoint[]): FloorPoint {
  const sum = points.reduce((all, { x, y }) => ({ x: all.x + x, y: all.y + y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** The one of some points nearest another. */
function nearestOf<T extends FloorPoint>(points: readonly T[], to: FloorPoint): T {
  const apart = (point: FloorPoint) => (point.x - to.x) ** 2 + (point.y - to.y) ** 2;
  return points.reduce((nearest, point) => (apart(point) < apart(nearest) ? point : nearest));
}

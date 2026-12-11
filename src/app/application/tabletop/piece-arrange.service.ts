import { inject, Injectable } from '@angular/core';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { PartyService } from '@axe/application/party/party.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PartySetOutService } from '@axe/application/tabletop/party-set-out.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Config } from '@axe/domain/peer/config';
import { arrangeGroupsOf } from '@axe/domain/tabletop/arrange/arrange-groups';
import { ArrangeResult, arrangeSpotsFrom, inBoardOrder } from '@axe/domain/tabletop/arrange/arrange-rows';
import { PiecePlace, PlaceChange, placeChanges, placesToPutBack } from '@axe/domain/tabletop/arrange/arrange-undo';
import { piecesToShift, shiftSpotsFor } from '@axe/domain/tabletop/arrange/untangle-pieces';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { isLockedInPlace } from '@axe/domain/tabletop/lockable';
import { blockedByTerrain } from '@axe/domain/tabletop/move/blocked-cells';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { occupiedCells } from '@axe/domain/tabletop/move/occupied-cells';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { surfaceOf } from '@axe/domain/tabletop/table-surface';
import { normalizeFactionOrder, UNASSIGNED_SIDE } from '@axe/domain/tabletop/turn-side';

/** What lining pieces up or shifting them apart did. */
export interface ArrangeOutcome {
  /** How many of the pieces asked for were moved. */
  readonly moved: number;
  /** How many of them found no room and were left where they stood. */
  readonly left: number;
}

const NOTHING_DONE: ArrangeOutcome = { moved: 0, left: 0 };

/**
 * Lines pieces up on the table in view, a cell apart in rows, and shifts pieces standing on one
 * another apart; and puts them back, once, as they were.
 *
 * A piece is set down as a party gathered on a spot is: on the floor at height 0, with what rides
 * it, its parts and what it holds (`PartySetOutService`). Only the pieces this seat may move are
 * moved: on the table's floor, not locked in place, and handled by this seat. Nothing is written
 * to the chat, and nothing is kept in the room but where the pieces stand.
 */
@Injectable({ providedIn: 'root' })
export class PieceArrangeService {
  private readonly objectStore = inject(ObjectStore);
  private readonly partyService = inject(PartyService);
  private readonly setOut = inject(PartySetOutService);
  private readonly links = inject(PieceLinksService);
  private readonly permission = inject(RolePermissionService);
  private readonly vision = inject(VisionService);
  private readonly objectChange = inject(ObjectChangeService);
  private lastChanges: PlaceChange[] = [];

  /** Whether this seat may line pieces up or shift them apart at all, as every seat but a guest may. */
  canArrange(): boolean {
    return this.permission.canEditTabletop();
  }

  /** Whether this seat may line up every piece on the table by its group, as only the master may. */
  canArrangeAll(): boolean {
    return this.permission.isGameMaster();
  }

  /** Of the pieces named, those this seat may line up: pieces on the table's floor that it may move. */
  arrangeableAmong(identifiers: Iterable<string>): GameCharacter[] {
    if (!this.canArrange()) return [];
    const pieces: GameCharacter[] = [];
    for (const identifier of identifiers) {
      const piece = this.objectStore.get<GameCharacter>(identifier);
      if (piece instanceof GameCharacter && this.mayMove(piece)) pieces.push(piece);
    }
    return pieces;
  }

  /**
   * Lines up pieces in rows from the cell under a point, the cell the top left of the first row, in
   * the order they stand on the table. A piece riding another, or part of one, is lined up as that
   * one.
   */
  arrangeAt(position: PointerCoordinate, pieces: readonly GameCharacter[]): ArrangeOutcome {
    const table = this.viewTable();
    if (!table || pieces.length === 0) return NOTHING_DONE;
    const grid = moveGridOf(table);
    const start = cellIndexAt(grid, position.x, position.y);
    if (start < 0) return NOTHING_DONE;
    const chains = this.setOut.chainsOf(pieces);
    const carriers = this.setOut.carriersOf(chains).filter((carrier) => this.mayMove(carrier));
    const ordered = inBoardOrder(grid, table.gridSize, carriers);
    return this.lineUp(table, grid, start, [ordered], chains, pieces.length);
  }

  /**
   * Lines up every piece on the table's floor from the cell under a point, each party in rows of its
   * own in the order the turn order takes the sides in, then the player characters in no party, then
   * the rest, a row left empty between groups. A piece riding another, part of one or held by one
   * goes with that one; a piece locked in place, on a wall or a board, or put out of sight, stays.
   * The master's alone.
   */
  arrangeAllAt(position: PointerCoordinate): ArrangeOutcome {
    const table = this.viewTable();
    if (!table || !this.canArrangeAll()) return NOTHING_DONE;
    const grid = moveGridOf(table);
    const start = cellIndexAt(grid, position.x, position.y);
    if (start < 0) return NOTHING_DONE;
    const pieces = this.floorPieces().filter((piece) => this.mayMove(piece) && this.links.anchorOf(piece) === piece);
    if (pieces.length === 0) return NOTHING_DONE;
    const parties = this.partyService.parties();
    const order = normalizeFactionOrder(Config.instance.factionOrder, parties).filter(
      (side) => side !== UNASSIGNED_SIDE
    );
    const groups = arrangeGroupsOf(pieces, order, (loose) => inBoardOrder(grid, table.gridSize, loose));
    const chains = this.setOut.chainsOf(pieces);
    return this.lineUp(table, grid, start, groups, chains, pieces.length);
  }

  /** How many pieces shifting apart would move, as this seat may: none where none overlap. */
  shiftCount(): number {
    const table = this.viewTable();
    if (!table || !this.canArrange()) return 0;
    return this.shiftPlan(table, moveGridOf(table)).length;
  }

  /**
   * Shifts the pieces standing on others to the nearest cells with room for them, the larger of two
   * staying where it is; see `piecesToShift`. The master shifts any piece, any other seat those it
   * may move.
   */
  shiftApart(): ArrangeOutcome {
    const table = this.viewTable();
    if (!table || !this.canArrange()) return NOTHING_DONE;
    const grid = moveGridOf(table);
    const shifting = this.shiftPlan(table, grid);
    if (shifting.length === 0) return NOTHING_DONE;
    const chains = this.setOut.chainsOf(shifting);
    const taken = this.groundTaken(table, grid, this.setOut.movingWith(shifting, shifting));
    const result = shiftSpotsFor(grid, table.gridSize, shifting, taken);
    return this.settle(result, chains, shifting.length);
  }

  /**
   * Puts the pieces the last lining up or shifting moved back where they were, those somebody has
   * moved since excepted, and forgets it. Answers how many were put back.
   */
  putBack(): number {
    const back = placesToPutBack(this.lastChanges, (identifier) => {
      const piece = this.objectStore.get<GameCharacter>(identifier);
      return piece instanceof GameCharacter && piece.isVisibleOnTable ? placeOf(piece) : null;
    });
    this.lastChanges = [];
    if (back.length === 0) return 0;
    GameObject.batch(() => {
      for (const { identifier, place } of back) {
        const piece = this.objectStore.get<GameCharacter>(identifier);
        if (!(piece instanceof GameCharacter)) continue;
        piece.location = {
          name: piece.location.name,
          x: place.x,
          y: place.y,
          ...(place.surface ? { surface: place.surface } : {}),
        };
        piece.posZ = place.z;
        piece.update();
      }
    });
    for (const { identifier } of back) this.objectChange.notifyChanged(identifier);
    SoundEffect.play(PresetSound.piecePut);
    return back.length;
  }

  private lineUp(
    table: GameTable,
    grid: CellGrid,
    start: number,
    groups: readonly (readonly GameCharacter[])[],
    chains: ReadonlyMap<GameCharacter, readonly GameCharacter[]>,
    asked: number
  ): ArrangeOutcome {
    const carriers = groups.flat();
    if (carriers.length === 0) return NOTHING_DONE;
    const taken = this.groundTaken(table, grid, this.setOut.movingWith(carriers, [...chains.keys()]));
    const result = arrangeSpotsFrom(grid, table.gridSize, start, groups, taken);
    return this.settle(result, chains, asked);
  }

  /**
   * Sets the pieces down where they were found room, keeps where they and what went with them stood
   * for putting back, and answers how many of those asked for moved and how many found no room.
   */
  private settle(
    result: ArrangeResult,
    chains: ReadonlyMap<GameCharacter, readonly GameCharacter[]>,
    asked: number
  ): ArrangeOutcome {
    if (result.spots.length === 0) return { moved: 0, left: asked };
    const before = this.placesOnTable();
    const moved = this.setOut.setOut(
      result.spots.map((spot) => ({ carrier: spot.character, x: spot.x, y: spot.y })),
      chains
    );
    this.lastChanges = placeChanges(before, this.placesOnTable());
    for (const piece of moved) this.objectChange.notifyChanged(piece.identifier);
    SoundEffect.play(PresetSound.piecePut);
    const placed = new Set(result.spots.map((spot) => spot.character));
    const movedAsked = [...chains.keys()].filter((piece) => placed.has(chains.get(piece)?.at(-1) ?? piece)).length;
    return { moved: movedAsked, left: Math.max(0, asked - movedAsked) };
  }

  /** The pieces this seat would shift apart, larger staying, on the floor of the table in view. */
  private shiftPlan(table: GameTable, grid: CellGrid): GameCharacter[] {
    const seen = this.floorPieces().filter(
      (piece) =>
        this.links.anchorOf(piece) === piece && (this.permission.canSeeHidden() || this.vision.isTokenVisible(piece))
    );
    return piecesToShift(grid, table.gridSize, seen, (piece) => this.mayMove(piece));
  }

  /** The ground pieces may not be put on: under every piece on the floor that does not move, and walls. */
  private groundTaken(table: GameTable, grid: CellGrid, moving: ReadonlySet<GameCharacter>): CellBits {
    const standing = this.objectStore.getObjects<GameCharacter>(GameCharacter).filter((piece) => !moving.has(piece));
    const taken = occupiedCells(grid, standing, '');
    taken.or(blockedByTerrain(grid, table.terrains));
    return taken;
  }

  /** Whether this seat may move a piece: one on the table's floor, not locked in place, that it handles. */
  private mayMove(piece: GameCharacter): boolean {
    if (!piece.isVisibleOnTable || surfaceOf(piece) !== 'floor' || isLockedInPlace(piece)) return false;
    return this.permission.canHandle(piece);
  }

  /** The pieces on the table's floor, in the order the room holds them. */
  private floorPieces(): GameCharacter[] {
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => piece.isVisibleOnTable && surfaceOf(piece) === 'floor');
  }

  private placesOnTable(): Map<string, PiecePlace> {
    const places = new Map<string, PiecePlace>();
    for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      if (piece.isVisibleOnTable) places.set(piece.identifier, placeOf(piece));
    }
    return places;
  }

  private viewTable(): GameTable | null {
    const table = TableSelecter.instance?.viewTable ?? null;
    return table && table.gridSize > 0 ? table : null;
  }
}

function placeOf(piece: GameCharacter): PiecePlace {
  const { x, y, surface } = piece.location;
  return { x, y, z: piece.posZ, ...(surface ? { surface } : {}) };
}

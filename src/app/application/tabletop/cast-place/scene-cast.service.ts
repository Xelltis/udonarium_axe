import { inject, Injectable, Injector } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { CastEntranceService } from '@axe/application/tabletop/cast-place/cast-entrance.service';
import { CastNoticeService } from '@axe/application/tabletop/cast-place/cast-notice.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { CastPlaceKeeperService } from '@axe/application/tabletop/cast-place/cast-place-keeper.service';
import { PartySetOutService, type PartySpot } from '@axe/application/tabletop/party-set-out.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  markForScenes,
  piecesByKey,
  type SceneCastMember,
  type SceneCastPlace,
  scenePlaceOf,
} from '@axe/domain/scene/scene-cast';
import {
  isSamePlace,
  type PiecePlace,
  piecePlaceOf,
  type PlaceChange,
  placeChanges,
  placesToPutBack,
  standAtPlace,
} from '@axe/domain/tabletop/arrange/arrange-undo';
import { isPutOutOfSight, waitsOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { benchFor, castPlaceOf, isBench, isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { boardStandsOn, type GameTable } from '@axe/domain/tabletop/game-table';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { TABLE_SURFACES, type TableSurface } from '@axe/domain/tabletop/table-surface';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** Where a piece not in the scene goes on a table with no bench that takes it: the things the room shares. */
const STORE = 'common';

/** Who was in the scene and where every piece was, before a scene is put on. */
export interface CastBefore {
  readonly inScene: ReadonlySet<GameCharacter>;
  readonly places: ReadonlyMap<string, PiecePlace>;
}

/** What putting a scene's characters on did. */
export interface SceneCastOutcome {
  /** How many of the scene's characters are in it now. */
  readonly came: number;
  /** How many were sent to a bench, and how many to the things the room shares. */
  readonly benched: number;
  readonly stored: number;
}

/** A character of a scene as it is found in the room. */
interface FoundMember {
  readonly piece: GameCharacter;
  readonly place: SceneCastPlace | null;
}

/**
 * Takes down who is in the scene and where each stands, and puts them back so: those of the scene where it
 * has them, and whoever else was in the scene on to a bench, or among the things the room shares on a table
 * with none.
 *
 * Where a piece stands, how high, and which way it faces is all that is put back; what became of it since
 * is its own. Nothing on the way goes off, as nobody walked it. What the last scene put on moved can be put
 * back once.
 */
@Injectable({ providedIn: 'root' })
export class SceneCastService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly castPlaces = inject(CastPlaceService);
  private readonly keeper = inject(CastPlaceKeeperService);
  private readonly entrance = inject(CastEntranceService);
  private readonly injector = inject(Injector);
  private readonly setOut = inject(PartySetOutService);
  private readonly links = inject(PieceLinksService);
  private lastChanges: PlaceChange[] = [];

  /** The characters in the scene played on the table in view, each where it stands, marked for scenes to name them by. */
  takeDown(table: GameTable): SceneCastMember[] {
    const everyPiece = this.pieces();
    const inScene = everyPiece.filter((piece) => this.castPlaces.isInScene(piece) && !piece.isWrittenAsPart);
    const keys = markForScenes(inScene, everyPiece);
    return inScene.map((piece, index) => ({ key: keys[index], place: scenePlaceOf(piece, table.gridSize) }));
  }

  /** Looks at who is in the scene and where every piece is, for {@link putOn} to be told of. */
  look(): CastBefore {
    const pieces = this.pieces();
    return {
      inScene: new Set(pieces.filter((piece) => this.castPlaces.isInScene(piece))),
      places: placesOf(pieces),
    };
  }

  /**
   * Puts the characters of a scene on a table, the one in view by now. A piece the master put out of sight
   * by hand stays so, and one in the graveyard stays there. A seat other than the master's, as one that
   * pressed a switch in a room without a master, leaves alone who waits where only the master sees it.
   */
  putOn(members: readonly SceneCastMember[], table: GameTable, before: CastBefore): SceneCastOutcome {
    return GameObject.batch(() => {
      const found = this.findMembers(members);
      const cast = found.map(({ piece }) => piece);
      const moving = this.bringOn(found, table);
      const { benched, stored } = this.sendOff(table, before, new Set([...cast, ...moving]));
      for (const bench of table.boardsShown.filter(isBench)) this.keeper.layOut(bench);
      this.keepChanges(before.places);
      return { came: cast.length, benched, stored };
    });
  }

  /** Whether there is a move of the last scene put on to put back. */
  canPutBack(): boolean {
    return this.lastChanges.length > 0;
  }

  /**
   * Puts the pieces the last scene put on moved back where they were, those somebody has moved since
   * excepted, and forgets it. Answers how many were put back.
   */
  putBack(): number {
    const back = placesToPutBack(this.lastChanges, (identifier) => {
      const piece = this.objectStore.get(identifier);
      return piece instanceof GameCharacter ? piecePlaceOf(piece) : null;
    });
    this.lastChanges = [];
    if (back.length < 1) return 0;
    GameObject.batch(() => {
      for (const { identifier, place } of back) {
        const piece = this.objectStore.get(identifier);
        if (piece instanceof GameCharacter) standAtPlace(piece, place);
      }
      for (const bench of this.castPlaces.places().filter(isBench)) this.keeper.layOut(bench);
    });
    this.tell(back.map(({ identifier }) => identifier));
    return back.length;
  }

  /** The pieces a scene names that may come: in the room, and neither in the graveyard nor put out of sight by hand. */
  private findMembers(members: readonly SceneCastMember[]): FoundMember[] {
    const named = piecesByKey(this.pieces());
    return members.flatMap(({ key, place }) => {
      const piece = named.get(key);
      if (!piece || piece.location.name === 'graveyard' || this.isOutOfReach(piece)) return [];
      return [{ piece, place }];
    });
  }

  /**
   * Stands the characters of the scene where it has them, each carried as what it rides or is a part of, and
   * those it has no place for, or a place no longer there, where one coming in would stand. Answers all that
   * go with them.
   */
  private bringOn(found: readonly FoundMember[], table: GameTable): Set<GameCharacter> {
    const cast = found.map(({ piece }) => piece);
    const chains = this.setOut.chainsOf(cast);
    const carriers = this.setOut.carriersOf(chains);
    const moving = this.setOut.movingWith(carriers, cast);
    const riders = (carrier: GameCharacter) => cast.filter((piece) => chains.get(piece)?.at(-1) === carrier);
    const spots: PartySpot[] = [];
    const unplaced: GameCharacter[] = [];
    for (const carrier of carriers) {
      const riding = found.filter(({ piece }) => chains.get(piece)?.at(-1) === carrier);
      const own = riding.find(({ piece }) => piece === carrier);
      const led = [...(own ? [own] : []), ...riding].find(({ place }) => place && hasFace(table, place));
      if (led?.place) spots.push(spotFor(carrier, led.piece, led.place, table.gridSize));
      else unplaced.push(carrier);
    }
    const moved = spots.filter((spot) => !isAt(spot) || riders(spot.carrier).some((piece) => !piece.isSetOut));
    if (moved.length > 0) this.setOut.setOut(moved, chains, table.gridSize);
    for (const { piece, place } of found) if (place) turnAs(piece, place);
    if (unplaced.length > 0) this.entrance.bringIn(unplaced);
    return moving;
  }

  /**
   * Sends those who were in the scene and are not of it to a bench of the table, or among the things the room
   * shares where none takes them, and those waiting on a bench of another table to one of this, where one
   * takes them. One waiting where only the master sees it goes nowhere else.
   */
  private sendOff(
    table: GameTable,
    before: CastBefore,
    staying: ReadonlySet<GameCharacter>
  ): { benched: number; stored: number } {
    this.setOut.letGoOfStaying(staying);
    const leaving = this.pieces().filter((piece) => {
      if (!piece.isSetOut || staying.has(piece) || this.isOutOfReach(piece)) return false;
      return before.inScene.has(piece) || this.waitsElsewhere(piece, table);
    });
    const carriers = this.setOut.carriersOf(this.setOut.chainsOf(leaving)).filter((carrier) => !staying.has(carrier));
    const benches = this.permission.isGameMaster()
      ? table.boardsShown
      : table.boardsShown.filter((board) => !isMastersBench(board));
    const byBench = new Map<WhiteBoard, GameCharacter[]>();
    const toStore: GameCharacter[] = [];
    for (const carrier of carriers) {
      const offered = waitsOutOfSight(carrier) ? benches.filter(isMastersBench) : benches;
      const takes = benchFor(carrier, offered);
      const bench = benches.find((board) => board.identifier === takes?.identifier);
      if (bench) byBench.set(bench, [...(byBench.get(bench) ?? []), carrier]);
      else if (before.inScene.has(carrier)) toStore.push(carrier);
    }
    const benched = [...byBench].flatMap(([bench, waiting]) => this.entrance.sendTo(bench, waiting));
    const stored = this.putAway(toStore);
    const counted = (pieces: readonly GameCharacter[]) =>
      pieces.filter((piece) => before.inScene.has(piece) && !piece.isWrittenAsPart).length;
    return { benched: counted(benched), stored: counted(stored) };
  }

  /** Puts pieces among the things the room shares, what goes with each along. Answers every piece moved. */
  private putAway(carriers: readonly GameCharacter[]): GameCharacter[] {
    if (carriers.length < 1) return [];
    const moving = this.setOut.movingWith(carriers, carriers);
    this.setOut.letGoOfStaying(moving);
    for (const piece of moving) piece.setLocation(STORE);
    return [...moving];
  }

  /** Whether a piece waits on a bench that does not stand on a table (`boardStandsOn`), one of another table's own. */
  private waitsElsewhere(piece: GameCharacter, table: GameTable): boolean {
    const bench = this.castPlaces.benchOf(piece);
    return bench !== null && !boardStandsOn(bench, table);
  }

  /** Whether a scene leaves a piece out of sight alone: put so by hand, or waiting where this seat does not see it. */
  private isOutOfReach(piece: GameCharacter): boolean {
    return isPutOutOfSight(piece) && !(waitsOutOfSight(piece) && this.permission.isGameMaster());
  }

  private keepChanges(before: ReadonlyMap<string, PiecePlace>): void {
    this.lastChanges = placeChanges(before, placesOf(this.pieces()));
    this.tell(this.lastChanges.map(({ identifier }) => identifier));
  }

  private tell(identifiers: readonly string[]): void {
    for (const identifier of identifiers) this.objectChange.notifyChanged(identifier);
    if (this.castPlaces.keepsCast()) this.injector.get(CastNoticeService).startAfresh();
  }

  private pieces(): GameCharacter[] {
    return this.objectStore.getObjects<GameCharacter>(GameCharacter);
  }
}

function placesOf(pieces: readonly GameCharacter[]): Map<string, PiecePlace> {
  return new Map(pieces.map((piece) => [piece.identifier, piecePlaceOf(piece)]));
}

/**
 * Where what a character is carried as is set down for the character to stand where a scene has it, middle on
 * middle, as a mount is for its rider.
 */
function spotFor(carrier: GameCharacter, piece: GameCharacter, place: SceneCastPlace, cellPx: number): PartySpot {
  const off = pieceCentreOffsetPx(piece, cellPx) - pieceCentreOffsetPx(carrier, cellPx);
  return {
    carrier,
    x: place.x * cellPx + off,
    y: place.y * cellPx + off,
    z: place.z * cellPx,
    ...(place.surface === 'floor' ? {} : { surface: place.surface }),
  };
}

/** Whether the face a scene has a piece stand on is there: one of the table's own, or a board out on it. */
function hasFace(table: GameTable, { surface }: SceneCastPlace): boolean {
  if (TABLE_SURFACES.includes(surface as TableSurface)) return true;
  const board = table.boardsShown.find(({ identifier }) => identifier === surface);
  return board !== undefined && castPlaceOf(board) === null && !isPutOutOfSight(board);
}

/** Whether a piece stands where it is to be set down already. */
function isAt({ carrier, x, y, z, surface }: PartySpot): boolean {
  const at = piecePlaceOf(carrier);
  return isSamePlace(at, { name: 'table', x, y, z: z ?? 0, ...(surface ? { surface } : {}) });
}

/** Turns a piece and has it fly as a scene has it. */
function turnAs(piece: GameCharacter, { rotate, altitude }: SceneCastPlace): void {
  if (Number(piece.rotate) !== rotate) piece.rotate = rotate;
  if (piece.altitude !== altitude) piece.altitude = altitude;
}

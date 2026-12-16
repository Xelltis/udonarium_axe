import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  type BenchedPiece,
  benchesBehind,
  type BenchLayout,
  benchLayout,
  deepenedBench,
} from '@axe/domain/tabletop/cast-place/bench-layout';
import { locationFor } from '@axe/domain/tabletop/cast-place/bench-standing';
import { castPlaceOf, isBench, isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { isOnStage, pointOffStage, pointOnStage, type StageGround } from '@axe/domain/tabletop/cast-place/stage-ground';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { pieceCentreOf, pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { benchIdOf, boardSurfaceOf, locationOnBench } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** How near two places have to be, in pixels, to be taken for the same one. */
const SAME_SPOT_PX = 0.5;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** What a place for characters and those standing on it were like when they were last looked over. */
export interface CastPlaceRecord {
  readonly ground: StageGround;
  readonly cellPx: number;
  /** Where the middle of each piece on it was, on the floor. */
  readonly middles: ReadonlyMap<string, Point>;
}

/**
 * Keeps the places for characters in order: those waiting on a bench side by side from its top left, the
 * bench as deep as they need, and those on a place that was moved or turned brought along with it.
 *
 * Only what this seat may move is moved, and only where it does not already stand where it should, so
 * that several seats putting the same thing in order write no more than one of them would.
 */
@Injectable({ providedIn: 'root' })
export class CastPlaceKeeperService {
  private readonly objectStore = inject(ObjectStore);
  private readonly links = inject(PieceLinksService);
  private readonly permission = inject(RolePermissionService);
  private readonly castPlaces = inject(CastPlaceService);

  /**
   * Lays out those waiting on a bench, in the order they stand in on it, and has the bench as deep as they
   * need, the benches behind it moving along. `was` says where on the bench a piece is to be taken as
   * standing, as before the bench moved. Those this seat may not move are gone round where they would
   * have to make way, and a bench only the master sees is left to the master.
   */
  layOut(bench: WhiteBoard, was: ReadonlyMap<string, Point> = new Map()): void {
    const table = bench.parent;
    if (!isBench(bench) || !(table instanceof GameTable) || !(table.gridSize > 0)) return;
    if (isMastersBench(bench) && !this.permission.isGameMaster()) return;
    const cellPx = table.gridSize;
    const waiting = this.leadersOn(bench);
    const benched = waiting.map((piece) => benchedPiece(piece, bench, cellPx, was.get(piece.identifier)));
    const mine = new Set(waiting.filter((piece) => this.permission.canHandle(piece)).map((piece) => piece.identifier));
    const layout = layoutFor(benched, mine, bench.width, cellPx);
    const spots = new Map(layout.spots.map((spot) => [spot.id, spot]));
    GameObject.batch(() => {
      const moved: GameCharacter[] = [];
      for (const piece of waiting) {
        const spot = spots.get(piece.identifier);
        if (!spot || !mine.has(piece.identifier)) continue;
        const half = pieceCentreOffsetPx(piece, cellPx);
        const middle = pointOffStage(bench, { x: spot.x + half, y: spot.y + half }, cellPx);
        if (stand(piece, { x: middle.x - half, y: middle.y - half }, bench)) moved.push(piece);
      }
      this.links.carryBoundAll(moved, cellPx);
      this.deepen(bench, table, layout.rows);
    });
  }

  /** What a place and those on it are like now, for {@link keep} to read once it has been moved. */
  record(board: WhiteBoard): CastPlaceRecord {
    const cellPx = board.parent instanceof GameTable ? board.parent.gridSize : 0;
    const { width, height, rotate, posZ, location } = board;
    const middles = new Map(
      this.leadersOn(board).map((piece) => [piece.identifier, pieceCentreOf(piece, cellPx)] as const)
    );
    return { ground: { width, height, rotate, posZ, location: { x: location.x, y: location.y } }, cellPx, middles };
  }

  /**
   * Puts a place in order as it has been changed since it was looked over as `was`: those on it who still
   * stand where they stood then are brought along to where the same part of it now lies, and a bench is laid
   * out. One who has moved since came along already, or was moved by hand, and is left to it.
   */
  keep(board: WhiteBoard, was: CastPlaceRecord | undefined): void {
    const left = new Map<string, Point>();
    const cellPx = board.parent instanceof GameTable ? board.parent.gridSize : 0;
    if (was && cellPx > 0 && was.cellPx > 0 && !sameGround(was.ground, board)) {
      for (const [identifier, middle] of was.middles) {
        const piece = this.objectStore.get(identifier);
        if (!(piece instanceof GameCharacter) || !near(pieceCentreOf(piece, cellPx), middle)) continue;
        const at = pointOnStage(was.ground, middle, was.cellPx);
        left.set(identifier, { x: (at.x / was.cellPx) * cellPx, y: (at.y / was.cellPx) * cellPx });
      }
    }
    if (isBench(board)) return this.layOut(board, left);
    if (left.size < 1) return;
    GameObject.batch(() => {
      const moved: GameCharacter[] = [];
      for (const [identifier, at] of left) {
        const piece = this.objectStore.get(identifier);
        if (!(piece instanceof GameCharacter) || !this.permission.canHandle(piece)) continue;
        if (this.links.rideChainOf(piece).length > 1) continue;
        const half = pieceCentreOffsetPx(piece, cellPx);
        const middle = pointOffStage(board, at, cellPx);
        piece.location = { ...piece.location, x: middle.x - half, y: middle.y - half };
        piece.update();
        moved.push(piece);
      }
      this.links.carryBoundAll(moved, cellPx);
    });
  }

  /**
   * Sets the pieces a version before this one put on a place as on any board, as whoever plays on one may,
   * on the floor there: waiting on it where it is a bench.
   */
  takeInFromOlder(): void {
    GameObject.batch(() => {
      for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
        const board = this.objectStore.get(boardSurfaceOf(piece));
        if (!piece.isVisibleOnTable || !(board instanceof WhiteBoard) || castPlaceOf(board) === null) continue;
        if (!this.permission.canHandle(piece) || !(board.parent instanceof GameTable)) continue;
        const cellPx = board.parent.gridSize;
        const half = pieceCentreOffsetPx(piece, cellPx);
        const { x, y } = piece.location;
        const middle = pointOffStage(board, { x: x + half, y: y + half }, cellPx);
        const at = { name: 'table', x: middle.x - half, y: middle.y - half };
        piece.location = isBench(board) ? locationFor(at, board) : at;
        piece.posZ = 0;
        piece.update();
      }
    });
  }

  /**
   * Has the pieces said to wait on a bench that is no longer in the room, or that stand clear of the one
   * they are said to wait on, be off it where they stand; one only the master saw stays out of sight there.
   */
  clearStrays(): void {
    GameObject.batch(() => {
      for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
        if (!piece.isSetOut || benchIdOf(piece) === '' || !this.permission.canHandle(piece)) continue;
        const bench = this.castPlaces.benchOf(piece);
        const cellPx = bench?.parent instanceof GameTable ? bench.parent.gridSize : 0;
        if (bench && cellPx > 0 && isOnStage(bench, pieceCentreOf(piece, cellPx), cellPx)) continue;
        piece.location = locationOnBench(piece.location, '');
        piece.update();
      }
    });
  }

  /** The pieces on a place that are carried as no other: the mounts, not their riders, and the bodies, not their parts. */
  private leadersOn(board: WhiteBoard): GameCharacter[] {
    return this.castPlaces.standingOn(board).filter((piece) => this.links.rideChainOf(piece).length < 2);
  }

  /**
   * Has a bench as many rows deep as wait on it, and no fewer than it is said to keep, its first row staying
   * where it lies; the benches close behind it move by as much, with those waiting on them.
   */
  private deepen(bench: WhiteBoard, table: GameTable, rows: number): void {
    const height = Math.max(1, rows, Math.floor(Number(bench.benchRows)) || 1);
    if (height === bench.height || !this.permission.canHandle(bench)) return;
    const cellPx = table.gridSize;
    const behind = benchesBehind(bench, table.whiteBoards.filter(isBench), cellPx);
    const by = (height - bench.height) * cellPx;
    const turn = (bench.rotate * Math.PI) / 180;
    const { x, y } = deepenedBench(bench, height, cellPx);
    bench.height = height;
    bench.location = { ...bench.location, x, y };
    bench.update();
    for (const other of behind) this.shift(other, { x: -Math.sin(turn) * by, y: Math.cos(turn) * by }, cellPx);
  }

  /** Moves a bench and those waiting on it by so much. */
  private shift(bench: WhiteBoard, by: Point, cellPx: number): void {
    if (!this.permission.canHandle(bench)) return;
    const waiting = this.leadersOn(bench).filter((piece) => this.permission.canHandle(piece));
    for (const thing of [bench, ...waiting]) {
      thing.location = { ...thing.location, x: thing.location.x + by.x, y: thing.location.y + by.y };
      thing.update();
    }
    this.links.carryBoundAll(waiting, cellPx);
  }
}

/** A piece as a bench lays it out: how many cells across it is, and where its corner is on the bench as it is turned. */
function benchedPiece(piece: GameCharacter, bench: WhiteBoard, cellPx: number, middle?: Point): BenchedPiece {
  const at = middle ?? pointOnStage(bench, pieceCentreOf(piece, cellPx), cellPx);
  const half = pieceCentreOffsetPx(piece, cellPx);
  return { id: piece.identifier, size: Number(piece.size) || 0, x: at.x - half, y: at.y - half };
}

/** The layout of a bench, gone round those not in `mine` where laying everybody out would have one of them move. */
function layoutFor(
  benched: readonly BenchedPiece[],
  mine: ReadonlySet<string>,
  width: number,
  cellPx: number
): BenchLayout {
  const all = benchLayout(benched, width, cellPx);
  const staying = benched.filter((piece) => !mine.has(piece.id));
  const inPlace = staying.every((piece) => all.spots.some((spot) => spot.id === piece.id && near(spot, piece)));
  if (inPlace) return all;
  const moving = benched.filter((piece) => mine.has(piece.id));
  return benchLayout(moving, width, cellPx, staying);
}

/** Stands a piece on a bench at a place of the floor; false where it stands there already. */
function stand(piece: GameCharacter, at: Point, bench: WhiteBoard): boolean {
  const there = locationFor({ ...piece.location, x: at.x, y: at.y }, bench);
  if (piece.location.name === there.name && near(piece.location, there) && Number(piece.posZ) === 0) return false;
  piece.location = there;
  piece.posZ = 0;
  piece.update();
  return true;
}

/** Whether two places are one, but for what reckoning a turned bench leaves over. */
function near(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < SAME_SPOT_PX && Math.abs(a.y - b.y) < SAME_SPOT_PX;
}

/** Whether a place lies where it lay, as large and turned as it was. */
export function sameGround(a: StageGround, b: StageGround): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.rotate === b.rotate &&
    a.location.x === b.location.x &&
    a.location.y === b.location.y
  );
}

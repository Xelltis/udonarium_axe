import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { sameList } from '@axe/core/util/same-list';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { FLAT_GROUND, type GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { pieceGroundLiftAt } from '@axe/domain/tabletop/ground/piece-ground-lift';
import { LightSource } from '@axe/domain/tabletop/light-source';
import {
  type FloorPoint,
  floorSeenAt,
  isOverFloorSeen,
  type StoreyFloors,
  storeyStoodOn,
} from '@axe/domain/tabletop/storeys/floor-between';
import { storeyFloorsOf } from '@axe/domain/tabletop/storeys/storey-floors';
import { onStorey, storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** What a seat looks at of a building: up to a storey of it, or as far up as the piece it goes by. */
export type StoreyChoice = 'auto' | number;

/**
 * How far up the buildings on the table in view this seat is shown them: everything on a storey over that is neither
 * drawn nor pressed there, for the rooms under it to be seen into. Left to itself it goes by the storey the piece picked
 * stands on, else by the seat's own piece, and shows the whole of it where there is neither. It is this seat's alone, and
 * says nothing of what goes on on the table: a wall over the storey shown stops what it stops all the same.
 */
@Injectable({ providedIn: 'root' })
export class StoreyViewService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly selection = inject(SelectionSignalService);

  /** The table in view, told again as another comes into view, a field of it is written, or something is put on it or taken off. */
  private readonly table = computed<GameTable | null>(
    () => {
      const { identifier, viewTable } = TableSelecter.instance;
      this.objectChange.versionOf(identifier)();
      if (viewTable) this.objectChange.trackFieldsAndMembers(viewTable.identifier);
      return viewTable;
    },
    { equal: () => false }
  );

  /** The blocks on the table in view that are of a storey over the ground. */
  private readonly upper = computed<readonly Terrain[]>(
    () =>
      (this.table()?.terrains ?? []).filter((terrain) => {
        this.objectChange.versionOf(terrain.identifier)();
        return storeyOf(terrain) > 1;
      }),
    { equal: sameList }
  );

  /** The raised ground under them, read only where there are any. */
  private readonly ground = computed<GroundSurface>(() => {
    const table = this.table();
    const field = this.upper().length > 0 && table ? groundFieldOn(table) : null;
    if (!field) return FLAT_GROUND;
    this.objectChange.versionOf(field.identifier)();
    return groundSurfaceOf(field.readChunks());
  });

  /** The floors of the storeys over the ground there are; null on a table of none. */
  readonly floors = computed<StoreyFloors | null>(() => {
    const upper = this.upper();
    const table = this.table();
    if (upper.length < 1 || !table) return null;
    for (const terrain of upper) this.objectChange.versionOf(terrain.identifier)();
    return storeyFloorsOf(upper, table.gridSize, this.ground());
  });

  /** How many storeys the buildings on the table have, the ground among them. */
  readonly count = computed(() => this.floors()?.count ?? 1);

  /** The storeys by number, from the ground up. */
  readonly numbers = computed<readonly number[]>(() => Array.from({ length: this.count() }, (_, at) => at + 1));

  /** What this seat chose to look at, until another table is in view. */
  readonly choice = linkedSignal<unknown, StoreyChoice>({
    source: () => this.table()?.identifier,
    computation: () => 'auto',
  });

  /** The piece the seat looks out of, by its identifier, while it stands among the pieces instead of looking down on them. */
  readonly looksOutOf = signal<string | null>(null);

  /** The piece the seat's camera goes behind, by its identifier. */
  readonly follows = signal<string | null>(null);

  /** The piece the seat's view is bound to, which decides the storey whatever was chosen. */
  private readonly boundTo = computed(() => this.looksOutOf() ?? this.follows());

  /** The piece the seat goes by where it is left to itself: the one its view is bound to, the one picked, else its own; null for none. */
  readonly goesBy = computed<GameCharacter | null>(() => {
    if (!this.floors()) return null;
    const bound = this.objectStore.get(this.boundTo() ?? '');
    if (bound instanceof GameCharacter) return bound;
    const picked = this.selection.selectedObject();
    const chosen = picked ? this.objectStore.get(picked.identifier) : null;
    if (chosen instanceof GameCharacter && chosen.isVisibleOnTable) return chosen;
    this.objectChange.trackMyCursor();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const mine = PeerCursor.myUserId;
    const isMine = (piece: GameCharacter) => mine !== '' && piece.owner === mine && piece.isVisibleOnTable;
    return this.objectStore.getObjects<GameCharacter>(GameCharacter).find(isMine) ?? null;
  });

  /** The storey the seat is shown up to; Infinity where there is nothing to choose between, or it looks out of a piece and sees what stands over that too. */
  readonly shown = computed<number>(() => (this.looksOutOf() !== null ? Infinity : this.level()));

  /** The storey the seat looks at the table of, from above it or standing on it; Infinity where there is nothing to choose between. */
  readonly level = computed<number>(() => {
    const floors = this.floors();
    if (!floors) return Infinity;
    const choice = this.boundTo() !== null ? 'auto' : this.choice();
    if (choice !== 'auto') return Math.min(choice, floors.count);
    const piece = this.goesBy();
    if (!piece) return floors.count;
    this.objectChange.versionOf(piece.identifier)();
    // One coming up a stair sees the storey it comes up to before it is on it, to step onto it.
    return storeyStoodOn(floors, this.pointOf(piece), this.table()?.gridSize ?? 0);
  });

  /** Which storey a thing standing on the table is on, as high as it stands: the ground where nothing has more than one. */
  storeyOf(piece: TabletopObject): number {
    const floors = this.floors();
    return floors ? storeyStoodOn(floors, this.pointOf(piece), ON_IT_WITHIN_PX) : 1;
  }

  /** Which storey a point is on, as high over what is under it as a thing there is kept: that of a range laid on the table. */
  storeyAt(x: number, y: number, posZ: number): number {
    const floors = this.floors();
    return floors ? storeyStoodOn(floors, { x, y, z: posZ + this.liftAt(x, y, posZ) }, ON_IT_WITHIN_PX) : 1;
  }

  /**
   * Those of some pieces that are on a storey: what an area takes in, what is near enough to be fought or pressed, and
   * whatever else goes by how far apart things stand on the board, goes by the pieces of one storey, as a floor lies
   * between them and the rest.
   */
  onStorey<T extends TabletopObject>(pieces: readonly T[], storey: number): readonly T[] {
    return this.floors() ? pieces.filter((piece) => this.storeyOf(piece) === storey) : pieces;
  }

  /** Where the middle of a thing standing on the table is over the board, in table pixels. */
  pointOf(piece: TabletopObject & { readonly size?: number }): FloorPoint {
    const { gridSize } = this.table() ?? NO_TABLE;
    const half = (Math.max(0, Number(piece.size) || 1) * gridSize) / 2;
    const [x, y] = [piece.location.x + half, piece.location.y + half];
    // A lamp hangs as high over what it stands on as it says.
    const hung = piece instanceof LightSource ? piece.altitude * gridSize : 0;
    return { x, y, z: piece.posZ + hung + this.liftAt(x, y, piece.posZ) };
  }

  /** How far the raised ground lifts what stands at a point as high over it as told, on the floor of a storey or under it. */
  private liftAt(x: number, y: number, posZ: number): number {
    const { gridSize, gridType } = this.table() ?? NO_TABLE;
    return pieceGroundLiftAt(this.ground(), gridSize, gridType, this.upper(), x, y, posZ);
  }

  /** Whether the seat is shown the storey a block is of. */
  isBlockShown(terrain: Terrain): boolean {
    return this.shown() === Infinity || storeyOf(terrain) <= this.shown();
  }

  /** Whether the seat is shown the storey a thing stands on, which is not a block. */
  isPieceShown(piece: TabletopObject): boolean {
    return this.shown() === Infinity || this.storeyOf(piece) <= this.shown();
  }

  /**
   * Whether nothing of the building comes between the seat and a thing that is not a block: it stands on a storey the
   * seat is shown, and under no floor of one over that. What is told or pressed over the table of a thing, as its name,
   * goes by this, as it would show through the floor.
   */
  isPieceInView(piece: TabletopObject): boolean {
    if (this.shown() === Infinity) return true;
    return this.isPieceShown(piece) && this.isPointInView(this.pointOf(piece));
  }

  /** Which storey the seat sees of the table at a point of it: the highest it is shown, or no higher than told, with a floor there, else the ground. */
  storeySeenAt(x: number, y: number, upTo = this.level()): number {
    const floors = this.floors();
    return floors ? floorSeenAt(floors, x, y, upTo).storey : 1;
  }

  /** How high over the board the floor of a storey is walked, in table pixels: none for the ground. */
  floorPxOf(storey: number): number {
    return (storey > 1 && this.floors()?.storeys.get(storey)?.topPx) || 0;
  }

  /**
   * Where what is marked on the floor of a storey lies, so far over it: over the ground as it is shaped, or level over the
   * floor of one built on that.
   */
  floorOf(storey: number, overPx: number): { readonly heightPx: number; readonly isLevel?: boolean } {
    return storey > 1 ? { heightPx: this.floorPxOf(storey) + overPx, isLevel: true } : { heightPx: overPx };
  }

  /** The blocks of the storey a thing stands on. */
  builtAround(piece: TabletopObject, terrains: readonly Terrain[]): readonly Terrain[] {
    return this.floors() ? onStorey(terrains, this.storeyOf(piece)) : terrains;
  }

  /** Whether no floor lies between a point over the board and what the seat sees of the table there. */
  isPointInView(point: FloorPoint): boolean {
    const floors = this.floors();
    return !floors || isOverFloorSeen(floors, point, this.level());
  }
}

/** The grid a thing is read against where no table is in view. */
const NO_TABLE = { gridSize: 0, gridType: GridType.SQUARE };

/** How far under a floor what lies on it may stand, by the roundings of how high each is kept. */
const ON_IT_WITHIN_PX = 4;

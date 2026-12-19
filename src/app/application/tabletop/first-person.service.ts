import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { type DoorRefusal, DoorService } from '@axe/application/tabletop/door.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { FirstPersonPreferenceService } from '@axe/application/ui/first-person-preference.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Party } from '@axe/domain/party/party';
import { partyIdsOwnedBy } from '@axe/domain/party/party-membership';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { FIRST_PERSON_FOV_DEG } from '@axe/domain/tabletop/first-person/first-person-eye';
import {
  directionOf,
  eyePoseAt,
  facingIndexOf,
  FIRST_PERSON_EYE_HEIGHT_CELLS,
  FirstPersonLattice,
  FirstPersonMove,
  FirstPersonPose,
  headingVector,
  latticeOf,
  rotateOfFacing,
  snappedRotate,
  turnedRotate,
} from '@axe/domain/tabletop/first-person/first-person-lattice';
import { FirstPersonRoof, firstPersonRoofOf } from '@axe/domain/tabletop/first-person/first-person-roof';
import { FirstPersonSeat, firstPersonSeats } from '@axe/domain/tabletop/first-person/first-person-seats';
import {
  FirstPersonTarget,
  firstPersonTarget,
  sharedViewPieceOf,
} from '@axe/domain/tabletop/first-person/first-person-target';
import { FirstPersonWorld, firstPersonWorldOf } from '@axe/domain/tabletop/first-person/first-person-world';
import { freeStepClear } from '@axe/domain/tabletop/first-person/free-step';
import { minimapLookOf, sameMinimapLook } from '@axe/domain/tabletop/first-person/minimap-look';
import { MinimapView, minimapViewOf } from '@axe/domain/tabletop/first-person/minimap-view';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCenterOf, CellGrid, cellGridOf, CellPoint, forEachCellInBox } from '@axe/domain/tabletop/fog/cell-grid';
import { computeVisibleCellsFor } from '@axe/domain/tabletop/fog/visible-cells';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { pieceGroundLiftAt } from '@axe/domain/tabletop/ground/piece-ground-lift';
import { blockedByTerrain } from '@axe/domain/tabletop/move/blocked-cells';
import { moveBlockMapOn } from '@axe/domain/tabletop/move/move-block-map';
import { moveNeighbourToward } from '@axe/domain/tabletop/move/move-neighbours';
import { pieceCentreOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { boardSurfaceOf, standsInPlay, surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { SceneVisionSource } from '@axe/domain/tabletop/vision-scene';
import { facingBearing } from '@axe/domain/tabletop/vision-shape';
import { applyLightPreset, LightPreset, VisionType } from '@axe/domain/tabletop/vision-types';

/** How far the view draws, in cells. What lies past the clear distance is drawn blurred. */
export const FIRST_PERSON_DEPTH_CELLS = 12;
/** How far the view draws sharp, in cells; between here and the depth it is drawn more and more blurred. */
export const FIRST_PERSON_CLEAR_CELLS = 6;
const SIGHT_MARGIN_DEG = 40;
/**
 * How far in from its corners a cell is looked for when its middle is hidden, as a share of the way
 * to the middle: ground and walls round a corner are drawn as far as a wall's corner would really
 * leave them in view, rather than left black for want of their middles.
 */
const SIGHT_CORNER_INSET = 0.1;

/** How brightly a cell of ground is drawn: seen now, or only remembered. */
export type FirstPersonCellTier = 'lit' | 'dim';

type Action = () => Promise<boolean>;

@Injectable({ providedIn: 'root' })
export class FirstPersonService {
  private readonly objectStore = inject(ObjectStore);
  private readonly names = inject(PieceNameService);
  private readonly roomRules = inject(RoomRulesService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly objectChange = inject(ObjectChangeService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly preference = inject(FirstPersonPreferenceService);
  private readonly vision = inject(VisionService);
  private readonly moveRange = inject(MoveRangeService);
  private readonly warden = inject(MoveWardenService);
  private readonly movePlan = inject(MovePlannerService);
  private readonly pieceStep = inject(PieceStepService);
  private readonly history = inject(TableHistoryService);
  private readonly replay = inject(ReplayStateService);
  private readonly raisedGround = inject(StandingGroundService);
  private readonly links = inject(PieceLinksService);
  private readonly doors = inject(DoorService);

  private readonly worldEpoch = signal(0);

  /** Whether the screen is looking about, which needs the sight all round rather than ahead alone. */
  private readonly lookingAround = signal(false);
  private busy = false;
  private queued: Action | null = null;

  constructor() {
    this.objectChange.onObjectChangedForAlias([Terrain.aliasName, 'move-block-map'], () =>
      this.worldEpoch.update((epoch) => epoch + 1)
    );
  }

  readonly table = computed<GameTable | null>(
    () => {
      this.objectChange.versionOf(this.tableSelecter.identifier)();
      const table = this.tableSelecter.viewTable;
      if (table) this.objectChange.trackFieldsAndMembers(table.identifier);
      return table;
    },
    { equal: () => false }
  );

  readonly isGameMaster = computed(() => this.rolePermission.isGameMaster());

  readonly gmPresent = computed(() => {
    this.objectChange.collectionOf('PeerCursor')();
    let present = false;
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
      if (cursor.isGameMaster) present = true;
    }
    return present;
  });

  readonly sharedPiece = computed(() => sharedViewPieceOf(this.table()));

  readonly sharedUsable = computed(() => {
    const table = this.table();
    const piece = sharedViewPieceOf(table);
    return piece !== '' && table !== null && this.pieceOn(table, piece) !== null;
  });

  readonly target = computed<FirstPersonTarget | null>(() => {
    const table = this.table();
    if (!table) return null;
    return firstPersonTarget(
      {
        shared: sharedViewPieceOf(table),
        seat: this.preference.piece(),
        isGameMaster: this.isGameMaster(),
        gmPresent: this.gmPresent(),
      },
      (identifier) => this.pieceOn(table, identifier) !== null
    );
  });

  readonly showing = computed(() => this.target() !== null);

  readonly forced = computed(() => this.target()?.shared === true);

  readonly piece = computed<GameCharacter | null>(
    () => {
      const target = this.target();
      const table = this.table();
      return target && table ? this.pieceOn(table, target.piece) : null;
    },
    { equal: () => false }
  );

  readonly lattice = computed<FirstPersonLattice>(() => latticeOf(this.table()?.gridType ?? GridType.SQUARE));

  readonly grid = computed<CellGrid | null>(() => this.vision.cellGrid());

  readonly world = computed<FirstPersonWorld | null>(() => {
    this.worldEpoch();
    const table = this.table();
    return table ? firstPersonWorldOf(table, table.terrains) : null;
  });

  /** The terrain blocks of the table in view, gathered again only when the board changes, not as the eye turns. */
  private readonly blocks = computed<readonly Terrain[]>(() => {
    this.worldEpoch();
    return this.table()?.terrains ?? [];
  });

  /** The roof over the ground the board's walls shut in, worked out from the board, not the eye. */
  readonly roof = computed<FirstPersonRoof | null>(() => {
    this.worldEpoch();
    const table = this.table();
    const grid = this.grid();
    const world = this.world();
    return table && grid && world ? firstPersonRoofOf(grid, table.terrains, world) : null;
  });

  readonly depthPx = computed(() => FIRST_PERSON_DEPTH_CELLS * (this.table()?.gridSize ?? 0));

  /** How far the view draws sharp, in table pixels. */
  readonly clearPx = computed(() => FIRST_PERSON_CLEAR_CELLS * (this.table()?.gridSize ?? 0));

  readonly pose = computed<FirstPersonPose | null>(
    () => {
      const piece = this.piece();
      const table = this.table();
      const grid = this.grid();
      if (!piece || !table || !grid) return null;
      const standing = this.standingPoint(piece, table, grid);
      if (!standing) return null;
      const yaw = snappedRotate(this.lattice(), piece.rotate);
      const eyeZ =
        (piece.altitude + FIRST_PERSON_EYE_HEIGHT_CELLS) * table.gridSize +
        piece.posZ +
        this.groundLiftOf(piece, table);
      return eyePoseAt(standing, yaw, eyeZ, table.gridSize);
    },
    { equal: samePose }
  );

  /**
   * The ground the eye reaches by line of sight alone, with the light on the table left out.
   *
   * The game master is shown the room as it stands rather than as a lamp happens to light it,
   * and ground the party has walked before is drawn from here as well: it is remembered, so it
   * is still there to be drawn, however dark it has gone since.
   */
  private readonly reach = computed<CellBits | null>(() => this.eyeCells(true));

  readonly sight = computed<CellBits | null>(() => (this.isGameMaster() ? this.reach() : this.eyeCells(false)));

  readonly reveal = computed<CellBits | null>(() => {
    if (this.isGameMaster()) return null;
    const overlay = this.vision.overlayVision();
    if (!overlay) return null;
    const reveal = overlay.visible.copy();
    if (overlay.rememberSeen) reveal.or(overlay.explored);
    return reveal;
  });

  /** Ground the party has been shown and keeps, which the game master has no record of. */
  private readonly remembered = computed<CellBits | null>(() => {
    if (this.isGameMaster()) return null;
    const overlay = this.vision.overlayVision();
    return overlay?.rememberSeen ? overlay.explored : null;
  });

  /**
   * The cells in plain sight from the eye, cut back to what the table shows this seat. A view the
   * game master holds the room in is what the piece sees, whoever looks out of it: a seat with no
   * eyes of its own there would otherwise be held in the dark.
   */
  readonly litCells = computed<CellBits | null>(() => {
    const sight = this.sight();
    if (!sight) return null;
    const overlay = this.vision.overlayVision();
    if (this.isGameMaster() || this.forced() || !overlay || overlay.visible.count !== sight.count) return sight;
    const lit = sight.copy();
    lit.and(overlay.visible);
    return lit;
  });

  /**
   * Ground the eye reaches that the party remembers rather than sees, for drawing darker. A seat
   * that remembers nothing never asks how far the eye reaches in the dark, which is a second pass
   * over the board.
   */
  readonly dimCells = computed<CellBits | null>(() => {
    const lit = this.litCells();
    if (!lit) return null;
    const remembered = this.remembered();
    if (!remembered || remembered.count !== lit.count) return new CellBits(lit.count);
    const reach = this.reach();
    if (!reach || reach.count !== lit.count) return new CellBits(lit.count);
    const dim = reach.copy();
    dim.and(remembered);
    dim.without(lit);
    return dim;
  });

  /** Everything the scene is asked to draw: what is in sight now, and what is remembered. */
  readonly seen = computed<CellBits | null>(() => {
    const lit = this.litCells();
    if (!lit) return null;
    const dim = this.dimCells();
    if (!dim || dim.isEmpty) return lit;
    const both = lit.copy();
    both.or(dim);
    return both;
  });

  tierOfCell(cell: number): FirstPersonCellTier | null {
    if (this.litCells()?.get(cell)) return 'lit';
    if (this.dimCells()?.get(cell)) return 'dim';
    return null;
  }

  /**
   * The cells the eye has a line of sight to, looked at from the height the view is drawn from, so
   * what the eye is drawn looking over it also sees over.
   */
  private eyeCells(ignoreDarkness: boolean): CellBits | null {
    const pose = this.pose();
    const piece = this.piece();
    const built = this.vision.scene();
    const grid = this.grid();
    const indexes = this.vision.sightIndexes();
    if (!pose || !piece || !built || !grid || !indexes) return null;
    const scene = ignoreDarkness && built.darknessEnabled ? { ...built, darknessEnabled: false } : built;
    const blocking = this.vision.blockingCells();
    const own = scene.visionSources.find((source) => source.sourceId === piece.identifier);
    const depth = this.depthPx();
    const eye: SceneVisionSource = {
      ...(own ?? { type: VisionType.NORMAL, owner: piece.owner, sourceId: piece.identifier }),
      x: pose.x,
      y: pose.y,
      z: pose.z,
      rangePx:
        own && own.rangePx > 0 && !ignoreDarkness && scene.darknessEnabled ? Math.min(own.rangePx, depth) : depth,
      direction: facingBearing(pose.yaw),
      lobes: [
        { direction: 0, angle: this.lookingAround() ? 360 : FIRST_PERSON_FOV_DEG + SIGHT_MARGIN_DEG, rangeScale: 1 },
      ],
    };
    return computeVisibleCellsFor(eye, {
      scene,
      grid,
      indexes,
      blocking: blocking?.cells,
      blockingTops: blocking?.tops,
      blockingBases: blocking?.bases,
      cornerInset: SIGHT_CORNER_INSET,
    });
  }

  /**
   * The board as the minimap draws it - its walls, the ground nobody may enter and its doors -
   * worked out again only when the board changes, not at every step and turn of the eye.
   */
  private readonly minimapGround = computed(() => {
    this.worldEpoch();
    const table = this.table();
    const grid = this.grid();
    if (!table || !grid) return null;
    const doors = new Map<number, boolean>();
    for (const terrain of table.terrains) {
      if (!terrain.isDoor || surfaceOf(terrain) !== 'floor') continue;
      const box = terrainBoxOf(terrain, table.gridSize);
      forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (cell) => doors.set(cell, terrain.isDoorOpen));
    }
    return {
      grid,
      walls: blockedByTerrain(grid, table.terrains),
      noEntry: moveBlockMapOn(table)?.read(grid) ?? null,
      doors,
    };
  });

  /** How this table asks the minimap to be drawn: how far round the eye, and what it keeps apart. */
  readonly minimapLook = computed(() => minimapLookOf(this.table()), { equal: sameMinimapLook });

  /**
   * The minimap round the eye: the board as it stands, cut to what this seat has been shown and
   * drawn as the table asks. None where the table has put the minimap away.
   */
  readonly minimap = computed<MinimapView | null>(() => {
    const look = this.minimapLook();
    if (look.radiusCells < 1) return null;
    const ground = this.minimapGround();
    const pose = this.pose();
    if (!ground || !pose) return null;
    return minimapViewOf({ ...ground, reveal: this.reveal() }, pose, look);
  });

  /**
   * Whether this seat may walk the piece it looks out of. A view the game master has put up for the
   * room is for its owner and the players of its party to walk and everyone else to watch: a piece
   * nobody has claimed is anyone's on the table, but here it is the game master's, who set it out
   * in front of the room, unless its party names players.
   */
  readonly canWalk = computed(() => {
    const piece = this.piece();
    return piece ? this.mayWalk(piece, this.forced()) : false;
  });

  /**
   * Whether this seat may walk a piece about from the eye, or from behind it: a game master any, and
   * anyone else one they may take up (`RolePermissionService.canTakeUp`), or under a shared view one
   * of their own or one whose party they play. Never a locked piece, nor while a move is being
   * planned or a replay is open.
   */
  mayWalk(piece: GameCharacter, forced = false): boolean {
    this.objectChange.trackMyCursor();
    const me = PeerCursor.myCursor;
    if (!me || me.isGuest) return false;
    if (piece.isLock || this.movePlan.isPlanning() || this.replay.isOpen()) return false;
    // A part goes where its body goes, and is walked about as its body.
    if (this.links.bodyOf(piece)) return false;
    if (me.isGameMaster) return true;
    if (forced) {
      return (piece.owner.length > 0 && this.rolePermission.canTakeUp(piece)) || this.plays(piece, me.userId);
    }
    return this.rolePermission.canTakeUp(piece);
  }

  /** Whether the piece being looked out of is carrying its own light. */
  readonly torchLit = computed(() => this.piece()?.lightEnabled === true);

  /**
   * Works the sight out all round while the screen looks about, so whatever way the eye turns finds
   * the ground drawn, and back to what lies ahead once it looks where the piece faces again. The
   * sight is worked out once for each, not for every step of a look.
   */
  lookAround(on: boolean): void {
    this.lookingAround.set(on);
  }

  toggleTorch(): boolean {
    const piece = this.piece();
    if (!piece || !this.canWalk()) return false;
    if (piece.lightEnabled) {
      piece.lightEnabled = false;
      return true;
    }
    if (piece.lightBrightRadius <= 0 && piece.lightDimRadius <= 0) applyLightPreset(piece, LightPreset.TORCH);
    piece.lightEnabled = true;
    return true;
  }

  /**
   * The pieces this seat may look out of: those it may move, standing where a view can be drawn
   * from. Every piece is watched, not only those that qualify, so a piece handed over or brought
   * back onto the table joins the list as it happens.
   */
  readonly seats = computed<FirstPersonSeat[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const kept = new Map<string, Signal<FirstPersonSeat | null>>();
    const seats: FirstPersonSeat[] = [];
    for (const character of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      const identifier = character.identifier;
      const seat = kept.get(identifier) ?? this.seatOfPiece.get(identifier) ?? computed(() => this.seatOf(identifier));
      kept.set(identifier, seat);
      const taken = seat();
      if (taken) seats.push(taken);
    }
    this.seatOfPiece = kept;
    return seats;
  });

  /**
   * Each piece's seat as `seats` last worked it out, so a piece moving works out its own again and
   * leaves the rest as they were.
   */
  private seatOfPiece = new Map<string, Signal<FirstPersonSeat | null>>();

  /** The parties this seat plays, by identifier, followed as the seat and the parties change. */
  private readonly myParties = computed<ReadonlySet<string>>(() => {
    this.objectChange.trackMyCursor();
    return new Set(this.playedParties(PeerCursor.myCursor?.userId ?? ''));
  });

  /** The seat a piece gives this reader, named as they are shown it, or null where it gives none. */
  private seatOf(identifier: string): FirstPersonSeat | null {
    this.objectChange.trackMyCursor();
    this.table();
    this.objectChange.versionOf(identifier)();
    const piece = this.objectStore.get<GameCharacter>(identifier);
    if (!(piece instanceof GameCharacter)) return null;
    const [seat] = firstPersonSeats(
      [piece],
      (character) => this.rolePermission.canTakeUp(character),
      (character) => this.canLookOutOf(character),
      this.myParties()
    );
    return seat ? { ...seat, name: this.names.shown(piece) } : null;
  }

  /** Whether a user is named among the players of the party the piece is in. */
  private plays(piece: GameCharacter, userId: string): boolean {
    return userId.length > 0 && this.playedParties(userId).includes(piece.partyIdentifier);
  }

  /** The parties that name a user among their players, by identifier. */
  private playedParties(userId: string): string[] {
    this.objectChange.collectionOf(Party.aliasName)();
    const parties = this.objectStore.getObjects<Party>(Party);
    for (const party of parties) this.objectChange.versionOf(party.identifier)();
    return partyIdsOwnedBy([], userId, parties);
  }

  canLookOutOf(piece: GameCharacter): boolean {
    const table = this.table();
    return table !== null && this.pieceOn(table, piece.identifier) !== null;
  }

  enterSeat(identifier: string): void {
    this.preference.choose(identifier);
  }

  exitSeat(): void {
    this.preference.forget();
  }

  share(identifier: string | null): void {
    const table = this.table();
    if (!table || !this.isGameMaster()) return;
    table.sharedViewPiece = identifier ?? '';
  }

  walk(move: FirstPersonMove): Promise<boolean> {
    return this.enqueue(() => this.stepOnce(this.piece(), move, this.canWalk()));
  }

  turn(turn: 1 | -1): Promise<boolean> {
    return this.enqueue(async () => this.turnOnce(this.piece(), turn, this.canWalk()));
  }

  /** Walks a piece one step the way given from the way it faces, as the view walks the piece looked out of. */
  walkPiece(piece: GameCharacter, move: FirstPersonMove): Promise<boolean> {
    return this.enqueue(() => this.stepOnce(piece, move, this.mayWalk(piece)));
  }

  /** Turns a piece one facing, as the view turns the piece looked out of. */
  turnPiece(piece: GameCharacter, turn: 1 | -1): Promise<boolean> {
    return this.enqueue(async () => this.turnOnce(piece, turn, this.mayWalk(piece)));
  }

  private turnOnce(piece: GameCharacter | null, turn: 1 | -1, allowed: boolean): boolean {
    if (!piece || !allowed) return false;
    piece.rotate = turnedRotate(this.lattice(), piece.rotate, turn);
    return true;
  }

  /**
   * Opens or shuts the door just ahead of the piece looked out of, where this seat may walk it: the
   * nearest door its hand reaches (`DoorService.reaches`), so a door it is not shown is passed over as
   * though it were not there, and a locked one is reached and stays shut. Answers why no door was
   * opened or shut (`DoorService.refusalOf`), or null where one was.
   */
  toggleDoorAhead(): DoorRefusal | null {
    const table = this.table();
    if (!table || !this.canWalk()) return 'unreachable';
    for (const probe of this.handPoints()) {
      for (const terrain of table.terrains) {
        if (surfaceOf(terrain) !== 'floor' || !this.doors.reaches(terrain)) continue;
        const box = terrainBoxOf(terrain, table.gridSize);
        if (probe.x < box.minX || probe.x > box.maxX || probe.y < box.minY || probe.y > box.maxY) continue;
        return this.doors.toggle(terrain) ? null : this.doors.refusalOf(terrain);
      }
    }
    return 'unreachable';
  }

  /** The piece by that identifier on the table in view where it can be looked out of, or followed from behind. */
  usablePiece(identifier: string): GameCharacter | null {
    const table = this.table();
    return table && identifier ? this.pieceOn(table, identifier) : null;
  }

  /**
   * The piece by that identifier where it can be looked out of: on the table, standing on the
   * floor, and on a board with squares or hexes, on one of them, since the eye stands at the
   * middle of the cell under it.
   */
  private pieceOn(table: GameTable, identifier: string): GameCharacter | null {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.versionOf(identifier)();
    const piece = this.objectStore.get<GameCharacter>(identifier);
    if (!(piece instanceof GameCharacter)) return null;
    if (!piece.isVisibleOnTable || !standsInPlay(piece)) return null;
    if (table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
    if (table.gridType !== GridType.NONE) {
      const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
      if (pieceCellOf(grid, piece, table.gridSize) < 0) return null;
    }
    return piece;
  }

  /**
   * How far the raised ground lifts the piece looked out of, as the table draws it lifted
   * (`pieceGroundLiftAt`): on a block's top as far as the block, else by the ground under its middle.
   * A piece on a wall or a board is not lifted.
   */
  private groundLiftOf(piece: GameCharacter, table: GameTable): number {
    if (surfaceOf(piece) !== 'floor' || boardSurfaceOf(piece)) return 0;
    const ground = this.raisedGround.surface();
    if (ground.isFlat) return 0;
    const half = (piece.size * table.gridSize) / 2;
    const middleX = piece.location.x + half;
    const middleY = piece.location.y + half;
    return pieceGroundLiftAt(ground, table.gridSize, table.gridType, this.blocks(), middleX, middleY, piece.posZ);
  }

  private standingPoint(piece: GameCharacter, table: GameTable, grid: CellGrid): CellPoint | null {
    if (table.gridType === GridType.NONE) {
      return pieceCentreOf(piece, table.gridSize);
    }
    const cell = pieceCellOf(grid, piece, table.gridSize);
    return cell >= 0 ? cellCenterOf(grid, cell) : null;
  }

  /**
   * The points of the board the hand of the piece looked out of reaches for, nearest the way it faces
   * first: just ahead of it, then where it stands. On a board without cells, half a cell ahead and a
   * cell ahead come before where it stands. None before there is a piece to look out of.
   */
  readonly handPoints = computed<readonly CellPoint[]>(() => {
    const piece = this.piece();
    const table = this.table();
    const grid = this.grid();
    return piece && table && grid ? this.handPointsOf(piece, table, grid) : [];
  });

  private handPointsOf(piece: GameCharacter, table: GameTable, grid: CellGrid): CellPoint[] {
    const lattice = this.lattice();
    const standing = this.standingPoint(piece, table, grid);
    if (!standing) return [];
    if (lattice.kind === 'free') {
      const heading = headingVector(snappedRotate(lattice, piece.rotate));
      const reach = (cells: number) => ({
        x: standing.x + heading.x * table.gridSize * cells,
        y: standing.y + heading.y * table.gridSize * cells,
      });
      return [reach(0.5), reach(1), standing];
    }
    const cell = pieceCellOf(grid, piece, table.gridSize);
    const ahead = moveNeighbourToward(grid, cell, facingIndexOf(lattice, piece.rotate));
    return ahead >= 0 ? [cellCenterOf(grid, ahead), standing] : [standing];
  }

  /**
   * The pieces a step on a gridless table may not walk into: those standing on the floor that this
   * seat can see. A piece the dark or the fog hides does not stop a step, as on a grid, or the
   * refusal would tell of a piece nobody could see.
   */
  private othersOf(piece: GameCharacter, table: GameTable): CellPoint[] {
    const rules = this.roomRules.rulesFor(table);
    if (rules.piecesShareCells) return [];
    const others: CellPoint[] = [];
    for (const other of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      if (other.identifier === piece.identifier || !other.isVisibleOnTable || !standsInPlay(other)) continue;
      if (!this.vision.isTokenVisible(other)) continue;
      others.push(pieceCentreOf(other, table.gridSize));
    }
    return others;
  }

  private async stepOnce(piece: GameCharacter | null, move: FirstPersonMove, allowed: boolean): Promise<boolean> {
    const table = this.table();
    const grid = this.grid();
    if (!piece || !table || !grid || !allowed || this.movePlan.isWalking) return false;
    const lattice = this.lattice();
    const direction = directionOf(lattice, piece.rotate, move);
    if (direction === null) return false;
    if (lattice.kind === 'free') {
      const from = this.standingPoint(piece, table, grid);
      if (!from) return false;
      const heading = headingVector(rotateOfFacing(lattice, direction));
      const to = { x: from.x + heading.x * table.gridSize, y: from.y + heading.y * table.gridSize };
      const ground = {
        widthPx: table.width * table.gridSize,
        heightPx: table.height * table.gridSize,
        gridSize: table.gridSize,
        terrains: table.terrains,
        others: this.othersOf(piece, table),
        raised: this.raisedGround.surface(),
      };
      if (!freeStepClear(from, to, ground)) return this.blocked();
      return this.walkOnto(piece, () => this.pieceStep.stepToPoint(piece, table, to, true));
    }
    const from = pieceCellOf(grid, piece, table.gridSize);
    const to = moveNeighbourToward(grid, from, direction);
    if (to < 0 || !this.moveRange.canStepTo(piece, to)) return this.blocked();
    const way = [from, to].map((cell) => cellCenterOf(grid, cell));
    return this.walkOnto(
      piece,
      () => this.warden.current?.walk(piece, way) ?? this.pieceStep.step(piece, table, grid, to, true)
    );
  }

  /**
   * Takes a step, then brings what goes where the piece goes along to where it stepped, its parts,
   * riders and those it holds. Each step is taken back as one; one that answers false was not taken.
   */
  private async walkOnto(piece: GameCharacter, step: () => Promise<unknown>): Promise<boolean> {
    const followed = this.history.follow(piece);
    let went: unknown;
    try {
      went = await step();
      if (went !== false) followed.include(() => this.links.carryBound(piece));
    } finally {
      followed.end();
    }
    if (went === false) return this.blocked();
    SoundEffect.play(PresetSound.piecePut);
    return true;
  }

  private blocked(): false {
    SoundEffect.play(PresetSound.blockPut);
    return false;
  }

  private enqueue(action: Action): Promise<boolean> {
    if (this.busy) {
      this.queued = action;
      return Promise.resolve(false);
    }
    return this.run(action);
  }

  private async run(action: Action): Promise<boolean> {
    this.busy = true;
    try {
      return await action();
    } finally {
      this.busy = false;
      const next = this.queued;
      this.queued = null;
      if (next) void this.run(next);
    }
  }
}

function samePose(a: FirstPersonPose | null, b: FirstPersonPose | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.z === b.z && a.yaw === b.yaw;
}

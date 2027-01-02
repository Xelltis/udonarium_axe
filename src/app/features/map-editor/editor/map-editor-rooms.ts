import { computed, inject, Injectable, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { clamp } from '@axe/core/util/clamp';
import { doorTurnedRound } from '@axe/domain/map-editor/doors';
import { withDoorwaysKept } from '@axe/domain/map-editor/doorways';
import { isGardenGround } from '@axe/domain/map-editor/garden-floor';
import { raisedCellsOf } from '@axe/domain/map-editor/raised-floor';
import { type Fitter, roomBared, roomFitted } from '@axe/domain/map-editor/room-fitting';
import {
  hasRoomFloor,
  layRoomFloor,
  liftRoomFloor,
  moveRoomFloor,
  raiseRoomFloor,
  type RoomFloor,
  roomFloorOf,
} from '@axe/domain/map-editor/room-floor';
import {
  doorKindAt,
  openedAt,
  type Opening,
  openingAt,
  openingsOf,
  roomBuilt,
  type RoomMove,
  roomMoved,
  roomRemoved,
  roomRestyled,
  roomStep,
  wallOfStyle,
  wallsOver,
  withoutBuilt,
} from '@axe/domain/map-editor/room-making';
import {
  type BuiltAnew,
  type Partition,
  partitionedBetween,
  partitionsOf,
  riseOf,
  risesOfBorder,
  stoodOnFeet,
  type WallsStanding,
  wallsStanding,
} from '@axe/domain/map-editor/room-rise';
import { roomRuined } from '@axe/domain/map-editor/room-ruins';
import {
  floorOfKind,
  livedStyleOf,
  ROOM_STYLES,
  type RoomKind,
  type RoomStyle,
  roomStyleOf,
  ruinedStyleOf,
  styleOfWall,
} from '@axe/domain/map-editor/room-styles';
import { windowsClosedUp, windowsTurnedToGarden } from '@axe/domain/map-editor/room-windows';
import {
  boxBetween,
  boxLeantOn,
  boxOfRoom,
  type BuiltCells,
  builtKindOf,
  builtOn,
  type CellBox,
  cellsOfBox,
  cellsUnderThing,
  type MapRoom,
  roomAt,
  wallPath,
  wallStraight,
} from '@axe/domain/map-editor/rooms';
import { newId } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { cellsClearForStairs } from '@axe/domain/map-editor/storeys';
import { bundledNameOf, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { builtOnScene, footingsOf, isOfRooms, ON_GROUND } from '@axe/domain/map-editor/wall-floors';
import {
  DUNGEON_PROP_ASSET_URLS,
  TEXTURE_ASSET_URLS,
  type TextureId,
  WALL_TEXTURE_ASSET_URLS,
  WALL_TOP_TEXTURE,
} from '@axe/domain/media/texture-catalog';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import type { DoorKind } from '@axe/domain/tabletop/dungeon/furnishing-models';
import {
  cellCenterOf,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  nearestCellIndexAt,
} from '@axe/domain/tabletop/fog/cell-grid';
import { type PlaceableModel, placeableModelLabelKey } from '@axe/domain/tabletop/placeable-models';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** The least a room is across, its walls among it, in cells. */
export const LEAST_ROOM = 3;
/** How low and how tall walls may be built, in cells. */
export const LOWEST_WALL = 0.5;
export const HIGHEST_WALL = 9;
/** From how many cells of floor a room is taken for a large one, for a kind picked for it by lot. */
const LARGE_FROM = 48;
/** The parts large rooms play, for the same. */
const PARTS_OF_LARGE: ReadonlySet<string> = new Set(['hall', 'boss', 'treasure']);

/** What is picked with the tools that build: a room, by a cell of its floor, or a cell of what is built. */
interface RoomPick {
  readonly kind: 'room' | 'wall';
  readonly cell: number;
}

/** What is held down along with the pointer over the map. */
export interface BuildKeys {
  /** Draws where a room would be taken hold of, and keeps a wall straight. */
  readonly shift: boolean;
  /** Takes walls away rather than building them. */
  readonly alt: boolean;
}

/** What a press on the map has begun: a room drawn corner to corner, one moved about, or a wall drawn or taken away. */
type Hold =
  | { readonly kind: 'draw'; readonly from: number }
  | {
      readonly kind: 'move';
      readonly room: MapRoom;
      readonly cell: number;
      readonly from: MapSpot;
      readonly things: readonly SceneThing[];
      readonly floor: RoomFloor;
      cols: number;
      rows: number;
    }
  | {
      readonly kind: 'wall';
      readonly from: number;
      readonly clears: boolean;
      readonly things: readonly SceneThing[];
      readonly passed: Set<number>;
      last: number;
    };

/** What comes of letting go: whether a room was drawn too small to be one. */
export type BuildEnd = 'done' | 'tooSmall';

/**
 * Building on the map: rooms drawn corner to corner, walls drawn along the way of a hand, and what is done to a room
 * or to a cell of wall once it is picked. A room is no thing of its own but whatever floor walls close off, so one
 * of a generated dungeon is taken hold of as one drawn here is. Every deed is one step of the map's history.
 */
@Injectable()
export class MapEditorRooms {
  private readonly state = inject(MapEditorState);
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly t = inject(TRANSLATE_FN);

  /** The style rooms and walls are built in from now on. */
  private readonly styleId = signal(ROOM_STYLES[0].id);
  /** Whether they are built as they are once nobody has lived in them for long, where the style is known so too. */
  readonly isRuin = signal(false);
  /** The style taken, as it is while it is lived in, and as it is built from now on. */
  readonly livedStyle = computed(() => roomStyleOf(this.styleId()));
  readonly style = computed(() => (this.isRuin() && ruinedStyleOf(this.livedStyle())) || this.livedStyle());
  /** How tall walls are built from now on, in cells; as the style has them while null. */
  private readonly height = signal<number | null>(null);
  readonly wallHeight = computed(() => this.height() ?? this.style().height);
  /** Whether a room drawn is given the floor of its style. */
  readonly laysFloor = signal(true);
  /**
   * Whether a hand with the tool that builds walls takes them away rather than building them, as Alt has it do the
   * other way round.
   */
  readonly clearsWalls = signal(false);
  /** The style last built out of walls of a model, for several are built of the same. */
  private readonly builtIn = signal<ReadonlyMap<string, string>>(new Map());

  /** The kind the room picked is fitted out as, or empty for one picked by lot; and the one it was given last by lot. */
  readonly kindId = signal('');
  readonly kindByLot = signal<RoomKind | null>(null);

  private readonly pick = signal<RoomPick | null>(null);
  private hold: Hold | null = null;
  /** The room being drawn, corner to corner, its walls among it; null for none. */
  readonly draft = signal<CellBox | null>(null);
  readonly isDraftTooSmall = computed(() => {
    const draft = this.draft();
    return draft !== null && (draft.width < LEAST_ROOM || draft.height < LEAST_ROOM);
  });
  /** The cell a hand is over with nothing begun; null for none. */
  readonly over = signal<number | null>(null);

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });
  private readonly things = computed<readonly SceneThing[]>(() => {
    this.state.sceneTick();
    return this.state.current.things ?? [];
  });
  private readonly built = computed<BuiltCells>(() => builtOn(this.things(), this.grid()));

  /** The room picked, as it is now; null for none, or once nothing closes it off any more. */
  readonly room = computed<MapRoom | null>(() => {
    const pick = this.pick();
    return pick?.kind === 'room' ? roomAt(this.built(), this.grid(), pick.cell) : null;
  });
  /** The cell of wall picked, what it is and what it may be made; null for none, or once nothing is built there. */
  readonly wall = computed<{ cell: number; opening: Opening; openings: readonly Opening[] } | null>(() => {
    const pick = this.pick();
    const opening = pick?.kind === 'wall' ? openingAt(this.built(), pick.cell) : null;
    if (!pick || !opening) return null;
    return { cell: pick.cell, opening, openings: openingsOf(this.wallModelAt(pick.cell)) };
  });
  readonly isPicked = computed(() => this.room() !== null || this.wall() !== null);

  /** What a press where the hand is now would take hold of: a room, a cell of wall, or nothing. */
  readonly under = computed<'room' | 'wall' | null>(() => {
    const over = this.over();
    if (over === null || over < 0) return null;
    if (this.built().has(over)) return 'wall';
    return this.state.tool() === 'room' && roomAt(this.built(), this.grid(), over) ? 'room' : null;
  });

  /** The style the room picked is built in, told by most of its walls. */
  readonly roomStyle = computed<RoomStyle>(() => {
    const models = new Map<string, number>();
    for (const cell of this.room()?.border ?? []) {
      const model = this.wallModelAt(cell);
      models.set(model, (models.get(model) ?? 0) + 1);
    }
    const [most] = [...models].sort(([, a], [, b]) => b - a);
    if (!most) return this.style();
    const known = this.builtIn().get(most[0]);
    return known ? roomStyleOf(known) : (styleOfWall(most[0]) ?? this.style());
  });
  /**
   * How far over its own floor the lowest of the floors under each cell of the walls of the room picked lies, in cells,
   * where any lies on posts.
   */
  private readonly footings = computed<ReadonlyMap<number, number>>(() => {
    const room = this.room();
    this.state.sceneTick();
    const footings = footingsOf(this.state.current, this.grid());
    if (!room || footings.size < 1) return new Map();
    const own = this.levelOf(room);
    return new Map([...room.border].map((cell) => [cell, (footings.get(cell) ?? ON_GROUND).lowest - own]));
  });
  /** How tall the walls of the room picked stand over its floor, in cells. */
  readonly roomHeight = computed(() => {
    const cells = [...(this.room()?.border ?? [])];
    const tops = cells.map((cell) => heightOf(this.built().get(cell)!.thing) + (this.footings().get(cell) ?? 0));
    return Math.max(0, ...tops) || this.wallHeight();
  });
  /** How tall what is picked stands, the room or the cell of wall, in cells. */
  readonly pickedHeight = computed(() => {
    const wall = this.wall();
    return wall ? heightOf(this.built().get(wall.cell)!.thing) : this.roomHeight();
  });
  /** The box the room picked lies in, its walls among it. */
  readonly roomBox = computed(() => {
    const room = this.room();
    return room && boxOfRoom(room, this.grid());
  });
  /** Whether the room picked holds anything it was fitted out with, and whether a floor of its own is laid in it. */
  readonly isFitted = computed(() => {
    const room = this.room();
    return room !== null && roomBared(this.things(), room, this.grid()).length < this.things().length;
  });
  readonly hasFloor = computed(() => {
    this.state.sceneTick();
    const room = this.room();
    return room !== null && hasRoomFloor(this.state.current, room.cells, this.grid());
  });

  /** The model of the wall at a cell, by its own name, or of the wall beside it for a door drawn as its own. */
  private wallModelAt(cell: number): string {
    const built = this.built();
    const near = [cell, ...besideCell(this.grid(), cell)].map((one) => built.get(one));
    const wall = near.find((one) => one?.kind === 'wall') ?? near[0];
    return bundledNameOf(wall?.thing.look.model ?? '');
  }

  private readonly nameOfModel = ({ id }: PlaceableModel) => this.t(placeableModelLabelKey(id));

  /** What builds: names in the reader's language, and pictures the room holds from now on. */
  readonly builder = computed<Fitter>(() => {
    const piece = (id: string) => this.t(`feature.tabletop.dungeonGenerator.piece.${id}`);
    const held = (url: string) => this.dungeonBuild.registerAsset(url);
    return {
      grid: this.grid(),
      newId,
      nameOf: piece,
      nameOfPiece: piece,
      nameOfLight: (light) => this.t(`feature.mapEditor.shelf.${light}`),
      pictures: {
        wall: (texture) => ({
          side: held(WALL_TEXTURE_ASSET_URLS[texture]),
          top: held(TEXTURE_ASSET_URLS[WALL_TOP_TEXTURE[texture]]),
        }),
        door: (prop) => held(DUNGEON_PROP_ASSET_URLS[prop]),
      },
      isStepped: (cell) => this.partitions().get(cell) === 'window',
      isGarden: (cell) => isGardenGround(this.state.current, cell, this.grid()),
      isLeftClear: (cell) => this.clearForStairs().has(cell),
    };
  });

  /** The cells of the storey in hand where stairs come up through its floor, and where whoever climbs them steps off. */
  private readonly clearForStairs = computed<ReadonlySet<number>>(() => {
    this.state.sceneTick();
    const { whole } = this.state;
    return this.state.storey() > 1 ? cellsClearForStairs(whole, this.state.storey(), sceneGroundOf(whole)) : new Set();
  });

  /** What closes two rooms off from one another on the map in hand as it is now, by the cells of wall between them. */
  private partitions(): Map<number, Partition> {
    return partitionsOf(this.state.current, this.grid(), this.state.storey() > 1);
  }

  private cellAt({ x, y }: MapSpot): number {
    const grid = this.grid();
    return cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  }

  /** The cell under a point, or the nearest one to it for a hand gone off the board. */
  private nearestCell({ x, y }: MapSpot): number {
    const grid = this.grid();
    return nearestCellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  }

  private pickUp(pick: RoomPick | null): void {
    this.pick.set(pick);
    this.kindId.set('');
    this.kindByLot.set(null);
  }

  /** Lets go of what is picked. */
  unpick(): void {
    this.pickUp(null);
  }

  /** The thing the cell of wall picked is of, for its details to be asked for. */
  pickedThing(): SceneThing | null {
    const wall = this.wall();
    return wall ? (this.built().get(wall.cell)?.thing ?? null) : null;
  }

  /**
   * Where a hand is on a thing it touched, seen aslant: over the cell it is built on, which its face may stand just
   * outside of.
   */
  spotOn(thing: SceneThing, at: MapSpot): MapSpot {
    if (!builtKindOf(thing)) return at;
    const grid = this.grid();
    const cells = cellsUnderThing(thing, grid);
    if (cells.length < 1 || cells.includes(this.cellAt(at))) return at;
    const middles = cells.map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / grid.sizePx, y: y / grid.sizePx };
    });
    const far = ({ x, y }: MapSpot) => Math.hypot(x - at.x, y - at.y);
    return middles.reduce((near, middle) => (far(middle) < far(near) ? middle : near));
  }

  /** Whether what was begun goes on as high as it was begun at, rather than over the ground. */
  goesLevel(): boolean {
    return this.hold?.kind === 'move' || (this.hold?.kind === 'wall' && this.hold.clears);
  }

  /** Tells where a hand is that has nothing begun; null once it has left the map. */
  hover(at: MapSpot | null): void {
    const cell = at ? this.cellAt(at) : -1;
    this.over.set(cell < 0 ? null : cell);
  }

  /**
   * Begins what a press at a point asks for. With the tool that builds rooms, it takes hold of the room there, to be
   * moved or only picked, or starts one; started on a wall, it leans on that wall, and is no more than a pick of
   * the cell where the hand does not go on. With the tool that builds walls, it starts a wall, or taking some away.
   */
  down(at: MapSpot, keys: BuildKeys): void {
    const cell = this.cellAt(at);
    this.over.set(null);
    if (cell < 0) return this.unpick();
    if (this.state.tool() === 'wall') {
      this.unpick();
      this.hold = {
        kind: 'wall',
        from: cell,
        clears: keys.alt !== this.clearsWalls(),
        things: this.things(),
        passed: new Set(),
        last: cell,
      };
      this.wallTo(this.hold, cell, false);
      return;
    }
    const room = keys.shift ? null : roomAt(this.built(), this.grid(), cell);
    if (!room) {
      this.unpick();
      this.hold = { kind: 'draw', from: cell };
      return;
    }
    if (!this.room()?.cells.has(cell)) this.pickUp({ kind: 'room', cell });
    const [things, floor] = [this.things(), roomFloorOf(this.state.current)];
    this.hold = { kind: 'move', room, cell, from: at, things, floor, cols: 0, rows: 0 };
  }

  /** Goes on with what was begun, as the hand comes to a point; answers whether anything was. */
  move(at: MapSpot, keys: BuildKeys): boolean {
    const { hold } = this;
    if (!hold) return false;
    if (hold.kind === 'move') this.moveTo(hold, at.x - hold.from.x, at.y - hold.from.y);
    else {
      const cell = this.nearestCell(at);
      if (hold.kind === 'wall') this.wallTo(hold, cell, keys.shift);
      else this.draft.set(cell === hold.from ? null : this.drawnTo(hold.from, cell, keys.alt));
    }
    return true;
  }

  /** The room drawn from one cell to another, leaning on the walls it runs right beside unless the hand is free. */
  private drawnTo(from: number, to: number, isFree: boolean): CellBox {
    const box = boxBetween(this.grid(), from, to);
    return isFree ? box : boxLeantOn(box, this.built(), this.grid());
  }

  /** Ends what was begun: builds the room drawn, or leaves what was moved or walled as it is; null where nothing was begun. */
  up(): BuildEnd | null {
    const { hold } = this;
    const [draft, isTooSmall] = [this.draft(), this.isDraftTooSmall()];
    this.hold = null;
    this.draft.set(null);
    if (!hold) return null;
    if (hold.kind === 'draw') {
      if (isTooSmall) return 'tooSmall';
      if (draft) this.build(draft);
      else if (this.built().has(hold.from)) this.pickUp({ kind: 'wall', cell: hold.from });
    } else if (this.things() !== hold.things) this.state.endGesture();
    return 'done';
  }

  /** Calls off what was begun, the map as it was before it; answers whether there was anything begun or picked. */
  callOff(): boolean {
    const { hold } = this;
    const had = hold !== null || this.isPicked();
    this.hold = null;
    this.draft.set(null);
    this.unpick();
    if (hold && hold.kind !== 'draw' && this.things() !== hold.things) {
      this.state.current.things = hold.things;
      if (hold.kind === 'move') moveRoomFloor(this.state.current, hold.floor, null, this.grid());
      this.state.bump();
    }
    return had;
  }

  private moveTo(hold: Hold & { kind: 'move' }, dx: number, dy: number): void {
    const grid = this.grid();
    const { cols, rows } = roomStep(grid, Math.round(dx), Math.round(dy));
    if (cols === hold.cols && rows === hold.rows) return;
    const move = roomMoved(hold.things, hold.room, cols, rows, this.builder());
    if (!move && (cols !== 0 || rows !== 0)) return;
    [hold.cols, hold.rows] = [cols, rows];
    this.state.current.things = move?.things ?? hold.things;
    moveRoomFloor(this.state.current, hold.floor, move, grid);
    if (move) this.settleMoved(hold, move);
    this.pick.set({ kind: 'room', cell: move ? move.to(hold.cell) : hold.cell });
    this.state.bump();
  }

  /** Has the walls of a room that is moved, and those it leaves or comes to, stand on their feet where they are now. */
  private settleMoved({ things, floor }: Hold & { kind: 'move' }, { floor: moved, to }: RoomMove): void {
    if (!floor.raised) return;
    const scene = this.state.current;
    const grid = this.grid();
    const layers = scene.layers.map((layer) => (isOfRooms(layer) ? { ...layer, ...floor } : layer));
    const was = { things, layers };
    const [before, built] = [footingsOf(was, grid), builtOnScene(was, grid)];
    const footings = new Map(before);
    const stood = new Map(built);
    // What stood on a cell of the room stands on the one it came to, unless something stood there already.
    for (const cell of moved) {
      const there = to(cell);
      if (!built.has(cell) || built.has(there)) continue;
      stood.set(there, built.get(cell)!);
      const footing = before.get(cell);
      if (footing) footings.set(there, footing);
    }
    this.settle({ built: stood, footings, between: new Map() });
  }

  private wallTo(hold: Hold & { kind: 'wall' }, cell: number, straight: boolean): void {
    const grid = this.grid();
    for (const one of wallPath(hold.last, cell, grid)) hold.passed.add(one);
    hold.last = cell;
    const cells = new Set(straight ? wallStraight(hold.from, cell, grid) : hold.passed);
    const builder = this.builder();
    const built = builtOn(hold.things, grid);
    const changes = [...cells].filter((one) => built.has(one) === hold.clears);
    const wall = () => wallsOver(changes, wallOfStyle(this.style(), builder, this.wallHeight()), builder);
    const changed = hold.clears ? withoutBuilt(hold.things, new Set(changes), builder) : [...hold.things, ...wall()];
    if (!hold.clears) this.remember(this.style());
    this.state.current.things = hold.things;
    const before = this.standing();
    if (changes.length > 0) {
      this.state.current.things = changed;
      this.settle(before);
    }
    this.state.bump();
  }

  private remember(style: RoomStyle): void {
    if (this.builtIn().get(style.wall) !== style.id) {
      this.builtIn.update((known) => new Map(known).set(style.wall, style.id));
    }
  }

  private build(box: CellBox): void {
    const style = this.style();
    const { inside, edge } = cellsOfBox(box, this.grid(), style.wall);
    const room = { cells: new Set(inside), border: new Set(edge) };
    this.remember(style);
    this.write(
      roomBuilt(this.things(), box, style, this.wallHeight(), this.builder()),
      () => {
        if (this.laysFloor()) this.floorRoom(room, style, null);
      },
      { isPanelled: true }
    );
    this.pickUp({ kind: 'room', cell: inside[Math.floor(inside.length / 2)] });
  }

  /** How far over the ground the floor of a room lies, in cells. */
  private levelOf(room: MapRoom): number {
    const [cell] = room.cells;
    return raisedCellsOf(this.state.current.layers, this.grid()).get(cell) ?? 0;
  }

  /** Which kind of its style a room was fitted out as last, by lot or as chosen; null for none that is known of. */
  private kindOf(room: MapRoom): RoomKind | null {
    const known = this.kindByLot() ?? this.roomStyle().kinds.find(({ id }) => id === this.kindId());
    return this.room()?.cells === room.cells ? (known ?? null) : null;
  }

  /** Lays floors over cells of the map in hand, as part of what is written of it. */
  layFloors(floors: ReadonlyMap<number, TextureId>): void {
    const byFloor = new Map<TextureId, number[]>();
    for (const [cell, floor] of floors) byFloor.set(floor, [...(byFloor.get(floor) ?? []), cell]);
    for (const [floor, cells] of byFloor) this.pave(cells, floor);
  }

  /** Writes what another tool built on the map in hand and the ground it laid there, as what this one builds is written. */
  rebuild(things: readonly SceneThing[], lay: () => void): void {
    this.unpick();
    this.write(things, lay, { isPanelled: true });
  }

  /**
   * Writes the things of the map, and what else goes with them, as one step of its history, all that is built standing
   * on its foot after it.
   */
  private write(things: readonly SceneThing[], also: () => void = () => {}, settling: Settling = {}): void {
    const before = this.standing();
    const had = this.things();
    this.state.applyCommitted((scene) => {
      scene.things = things;
      also();
      this.settle(before, settling.anew?.() ?? {}, settling.isPanelled ? had : null);
      scene.things = withDoorwaysKept(scene, before, { grid: this.grid(), newId, nameOf: this.nameOfModel });
    });
  }

  /**
   * Lays the floors of a room of a style: its own, on posts where the style has them so, and the same under its walls
   * for where one is taken away.
   */
  private floorRoom(room: MapRoom, style: RoomStyle, kind: RoomKind | null): void {
    const scene = this.state.current;
    const grid = this.grid();
    const floor = floorOfKind(style, kind);
    // Only the ground is built up from: over it, a floor is that of the storey.
    const rise = this.state.storey() > 1 ? 0 : riseOf(style, kind?.role ?? null);
    this.pave(room.cells, floor, rise);
    if (kind === null) this.pave(room.border, floor);
    const raised = raisedCellsOf(scene.layers, grid);
    raiseRoomFloor(scene, risesOfBorder(room.border, raised, builtOnScene(scene, grid), grid), grid);
  }

  /** How what is built on the map in hand stands as it is now, and which of its walls lie between two rooms of one floor. */
  private standing(): Standing {
    return { ...wallsStanding(this.state.current, this.grid()), between: this.partitions() };
  }

  /**
   * Has all that is built on the map in hand stand on its foot, as the floors beside it have come to lie since `before`,
   * those cells `anew` as high over the floor told as they were made; and between two rooms that have come to lie side by
   * side, or no longer do, where what the map held before is told, sliding panels take the place of plaster, or plaster of
   * them, and the windows that looked out there are wall.
   */
  private settle(before: Standing, anew: Partial<BuiltAnew> = {}, had: readonly SceneThing[] | null = null): void {
    const scene = this.state.current;
    const builder = this.builder();
    if (had) {
      const { between } = this.standing();
      const panelled = partitionedBetween(scene.things ?? [], before.between, between, builder);
      scene.things = windowsClosedUp(panelled, had, between, builder);
    }
    scene.things = stoodOnFeet(scene, before, anew, builder);
  }

  private pave(cells: Iterable<number>, textureId: TextureId, rise = 0): void {
    const fill = { type: 'texture', textureId, scale: 1, rotation: 0 } as const;
    const name = this.t('feature.mapEditor.room.floorLayer');
    // What is painted next goes over the floor just laid, rather than under it on the layer that was in hand.
    this.state.activeLayerId.set(layRoomFloor(this.state.current, cells, fill, name, this.grid(), rise).id);
  }

  /**
   * Takes up a style to build in from now on, as tall as it has its walls, with nothing picked for it to be taken as
   * changing.
   */
  takeStyle(id: string): void {
    this.styleId.set(id);
    this.height.set(null);
    this.unpick();
  }

  /** Has walls built as tall as this from now on. */
  setHeight(typed: number): void {
    if (Number.isFinite(typed)) this.height.set(clamp(typed, LOWEST_WALL, HIGHEST_WALL));
  }

  /**
   * Builds the room picked again in another style, its windows and its ways through where they were. One left to itself
   * stays so where the style is known so too, and is lived in again where it is not.
   */
  restyle(id: string): void {
    const room = this.room();
    if (!room) return;
    const [lived, isRuined] = [roomStyleOf(id), !!this.roomStyle().ruinOf];
    const style = (isRuined && ruinedStyleOf(lived)) || lived;
    const isPaved = this.hasFloor();
    this.remember(style);
    this.write(
      isRuined && !style.ruinOf
        ? roomRuined(this.things(), room, style, null, style.height, 0, this.builder())
        : roomRestyled(this.things(), room, style, style.height, this.builder()),
      () => {
        if (isPaved) this.floorRoom(room, style, null);
      },
      { isPanelled: true, anew: () => ({ cells: room.border, level: this.levelOf(room) }) }
    );
    this.kindId.set('');
    this.kindByLot.set(null);
  }

  /** Turns the room picked into what it is once left to itself, or back into what it was, all in it staying where it stands. */
  ruin(isRuin: boolean): void {
    const room = this.room();
    const lived = livedStyleOf(this.roomStyle());
    const to = isRuin ? ruinedStyleOf(lived) : lived;
    if (!room || !to || to === this.roomStyle()) return;
    const isPaved = this.hasFloor();
    const chosen = this.kindOf(room);
    const kind = to.kinds.find(({ id }) => id === chosen?.id) ?? null;
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.remember(to);
    this.write(
      roomRuined(this.things(), room, to, kind, this.roomHeight(), seed, this.builder()),
      () => {
        if (isPaved) this.floorRoom(room, to, kind);
      },
      { isPanelled: true, anew: () => ({ cells: room.border, level: this.levelOf(room) }) }
    );
    if (kind) this.kindByLot.set(kind);
  }

  /** Has the walls of the room picked stand as tall as this over its floor, their tops level wherever they stand. */
  raise(typed: number): void {
    const room = this.room();
    if (!room || !Number.isFinite(typed)) return;
    const height = clamp(typed, LOWEST_WALL, HIGHEST_WALL);
    this.write(roomRestyled(this.things(), room, this.roomStyle(), height, this.builder()), undefined, {
      anew: () => ({ cells: room.border, level: this.levelOf(room) }),
    });
  }

  /** Lays the floor of its style in the room picked, or takes the one laid up again for what is under it to show. */
  toggleFloor(): void {
    const room = this.room();
    if (!room) return;
    const cells = [...room.cells, ...room.border];
    const isPaved = this.hasFloor();
    this.write(this.things(), () => {
      if (isPaved) return liftRoomFloor(this.state.current, cells, this.grid());
      this.floorRoom(room, this.roomStyle(), this.kindOf(room));
    });
  }

  /** The kind of door at the cell of wall picked, null for one as its walls have theirs; undefined where there is no door. */
  readonly doorKind = computed(() => {
    const wall = this.wall();
    return wall ? doorKindAt(this.built(), wall.cell) : undefined;
  });

  /** The style of the walls beside the cell of wall picked; null for none, or for walls of no style. */
  readonly wallStyle = computed(() => {
    const wall = this.wall();
    return wall && styleOfWall(this.wallModelAt(wall.cell));
  });

  /** Hangs another kind of door at the cell of wall picked, or the one its walls have for null. */
  hang(kind: DoorKind | null): void {
    const wall = this.wall();
    if (!wall || this.doorKind() === kind) return;
    const beside = besideCell(this.grid(), wall.cell).filter((cell) => cell >= 0);
    this.write(openedAt(this.things(), wall.cell, 'door', beside, this.builder(), kind));
  }

  /** Hangs the door at the cell of wall picked the other way round, for it to open to the other side. */
  turnDoorRound(): void {
    const door = this.pickedThing();
    if (!door || !isWallDoor(door)) return;
    this.write(this.things().map((thing) => (thing === door ? doorTurnedRound(door) : thing)));
  }

  /** Makes the cell of wall picked something else. */
  open(opening: Opening): void {
    const wall = this.wall();
    if (!wall || opening === wall.opening) return;
    const beside = besideCell(this.grid(), wall.cell).filter((cell) => cell >= 0);
    this.write(openedAt(this.things(), wall.cell, opening, beside, this.builder()));
  }

  /**
   * The kinds the room picked may be fitted out as now, the first to be tried first: the one chosen for it, or all of
   * them by lot.
   */
  private kindsNow(style: RoomStyle, room: MapRoom): RoomKind[] {
    const chosen = style.kinds.find(({ id }) => id === this.kindId());
    if (chosen) return [chosen];
    const isLarge = room.cells.size >= LARGE_FROM;
    const goesWell = ({ role }: RoomKind) => PARTS_OF_LARGE.has(role) === isLarge;
    return style.kinds
      .filter(({ role }) => role !== 'entrance')
      .map((kind) => ({ kind, at: Math.random() + (goesWell(kind) ? 0 : 1) }))
      .sort((a, b) => a.at - b.at)
      .map(({ kind }) => kind);
  }

  /** Fits the room picked out, or sets it out anew; answers whether anything of the kind goes in it. */
  fit(): boolean {
    const room = this.room();
    if (!room) return false;
    const style = this.roomStyle();
    for (const kind of this.kindsNow(style, room)) {
      const seed = Math.floor(Math.random() * 1e9);
      const things = roomFitted(this.things(), room, style, kind, this.roomHeight(), seed, this.builder());
      if (!things) continue;
      const isPaved = this.hasFloor();
      this.write(
        things,
        () => {
          if (isPaved) this.floorRoom(room, style, kind);
        },
        { isPanelled: true }
      );
      this.kindByLot.set(kind);
      return true;
    }
    return false;
  }

  /**
   * Turns the windows of the rooms beside a garden laid just now to look out on it, with the veranda before them. It
   * goes with whatever laid the garden, and is no step of the history by itself.
   */
  lookOnto(garden: ReadonlySet<number>): void {
    const [grid, built, builder] = [this.grid(), this.built(), this.builder()];
    const seen = new Set<number>();
    const before = this.standing();
    let things = this.things();
    for (const cell of garden) {
      for (const wall of besideCell(grid, cell).filter((near) => built.has(near))) {
        for (const past of besideCell(grid, wall)) {
          if (past < 0 || garden.has(past) || seen.has(past)) continue;
          const room = roomAt(built, grid, past);
          for (const one of room?.cells ?? [past]) seen.add(one);
          if (room) things = windowsTurnedToGarden(things, room, builder);
        }
      }
    }
    if (things === this.things()) return;
    this.state.current.things = things;
    this.settle(before);
    this.state.bump();
  }

  /** Takes what the room picked was fitted out with out of it again. */
  bare(): void {
    const room = this.room();
    if (room && this.isFitted()) this.write(roomBared(this.things(), room, this.grid()));
  }

  /** Moves the room picked by so many cells, as one step; answers whether one is picked. */
  nudge(cols: number, rows: number): boolean {
    const room = this.room();
    const pick = this.pick();
    if (!room || !pick) return false;
    const [things, floor] = [this.things(), roomFloorOf(this.state.current)];
    // On hexes a room goes two cells at a time across them, for its walls to keep their shape.
    const step = roomStep(this.grid(), cols, rows);
    const by = step.cols === 0 && step.rows === 0 ? { cols: cols * 2, rows: rows * 2 } : step;
    const hold: Hold = { kind: 'move', room, cell: pick.cell, from: { x: 0, y: 0 }, things, floor, cols: 0, rows: 0 };
    this.moveTo(hold, by.cols, by.rows);
    if (this.things() !== things) this.state.endGesture();
    return true;
  }

  /** Takes the room picked off the map with all that stands in it, or the cell of wall picked; answers whether either was. */
  remove(): boolean {
    if (this.wall()) {
      this.open('gap');
      this.unpick();
      return true;
    }
    const room = this.room();
    if (!room) return false;
    const { things, floor } = roomRemoved(this.things(), room, this.builder());
    this.write(things, () => liftRoomFloor(this.state.current, floor, this.grid()), { isPanelled: true });
    this.unpick();
    return true;
  }
}

/** How the walls of a map stand at a moment, and what closes two rooms off where they lie side by side. */
interface Standing extends WallsStanding {
  readonly between: ReadonlyMap<number, Partition>;
}

/**
 * What is done to walls once a map is changed: which count as built anew, told after the change, and whether panels are
 * put between rooms.
 */
interface Settling {
  readonly anew?: () => BuiltAnew;
  readonly isPanelled?: boolean;
}

/** How high the top of what is built stands, in cells. */
function heightOf({ look, lift }: SceneThing): number {
  return look.height + lift;
}

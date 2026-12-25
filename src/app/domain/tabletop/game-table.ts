import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { type SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_AMBIENCE_DENSITY } from '@axe/domain/effect/ambience/ambience-kind';
import { CutInMultiDirectionMode } from '@axe/domain/tabletop/cut-in-multi-direction';
import { MINIMAP_RADIUS_CELLS } from '@axe/domain/tabletop/first-person/minimap-look';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { DEFAULT_FOG_COLOR, DEFAULT_FOG_MODE, FogMode } from '@axe/domain/tabletop/fog/fog-mode';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GridSnapStyle } from '@axe/domain/tabletop/grid-snap-style';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { HoverDetailPlacement } from '@axe/domain/tabletop/hover-detail-placement';
import { LightSource } from '@axe/domain/tabletop/light-source';
import {
  DEFAULT_CELL_DISTANCE,
  DEFAULT_CELL_DISTANCE_UNIT,
  DEFAULT_MOVE_RANGE_ELEMENT_NAMES,
} from '@axe/domain/tabletop/move/move-cells';
import { DEFAULT_PIECE_PASSAGE_COST } from '@axe/domain/tabletop/move/piece-passage';
import {
  DEFAULT_HOSTILITY_BY,
  DEFAULT_ZOC_EXTRA_COST,
  DEFAULT_ZOC_MODE,
  DEFAULT_ZOC_RANGE,
} from '@axe/domain/tabletop/move/zone-of-control';
import { MultiAngleMotionMode } from '@axe/domain/tabletop/multi-angle';
import { MultiAngleFontScale } from '@axe/domain/tabletop/multi-angle-font-scale';
import { DEFAULT_CELL_MM } from '@axe/domain/tabletop/physical-scale';
import { ROOM_RULE_DEFAULTS } from '@axe/domain/tabletop/room-rules';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { DEFAULT_TABLE_FACING_MARK, TableFacingMark } from '@axe/domain/tabletop/table-facing-mark';
import {
  DEFAULT_TABLETOP_DISPLAY_SETTINGS as DISPLAY_DEFAULTS,
  TabletopDisplaySettings,
} from '@axe/domain/tabletop/tabletop-display';
import { TabletopMenuStyle } from '@axe/domain/tabletop/tabletop-menu-style';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { DEFAULT_AMBIENT_COLOR } from '@axe/domain/tabletop/vision-types';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { DEFAULT_WEATHER_GROUND, DEFAULT_WEATHER_WIND } from '@axe/domain/tabletop/world/weather/weather-laid';

export { GridSnapStyle, keepsPiecesOnCells } from '@axe/domain/tabletop/grid-snap-style';
export { GridType } from '@axe/domain/tabletop/grid-type';

export enum FilterType {
  NONE = '',
  WHITE = 'white',
  BLACK = 'black',
}

@SyncObject('game-table')
export class GameTable extends ObjectNode {
  @SyncVar() name: string = 'テーブル';
  @SyncVar() width: number = 20;
  @SyncVar() height: number = 20;
  @SyncVar() gridSize: number = 50;
  @SyncVar() imageIdentifier: string = 'imageIdentifier';
  @SyncVar() backgroundImageIdentifier: string = 'imageIdentifier';
  @SyncVar() backgroundFilterType: FilterType = FilterType.NONE;
  /**
   * The picture laid over the whole view, in front of the board and everything on it, such as a
   * window frame or mist; empty for none. Read it, with the two after it, through
   * `tableForegroundOf`, as a peer that has never heard of it sends none of the three.
   */
  @SyncVar() foregroundImageIdentifier: string = '';
  /** How opaque the picture in front is, from 0 to 1. */
  @SyncVar() foregroundOpacity: number = 1;
  /** How the picture in front is fitted to the screen: `cover`, `contain` or `fill`. */
  @SyncVar() foregroundFit: string = '';
  /**
   * What the table shows past its board where the camera looks over it: empty for its background
   * picture, `clock` for a sky that turns with the story's clock, or `dark` for nothing at all. Read through
   * `tableSkyKindOf`.
   */
  @SyncVar() skyKind: string = '';
  @SyncVar() selected: boolean = false;
  @SyncVar() gridType: GridType = GridType.SQUARE;
  @SyncVar() lightSnapToGrid: boolean = false;
  @SyncVar() gridColor: string = '#000000e6';
  @SyncVar() gridFontColor: string = '#000000e6';
  @SyncVar() gridShow: boolean = false;
  @SyncVar() gridSnap: boolean = true;
  @SyncVar() gridSnapStyle: GridSnapStyle = GridSnapStyle.CENTER;
  /**
   * How many cells across one square is, for moving pieces and counting ranges: 1 counts every
   * cell, and 2 to 4 put that many cells across together into one square. Square grids only.
   */
  @SyncVar() squareSpan: number = 1;
  @SyncVar() imageBillboard: boolean = false;
  @SyncVar() mode2d: boolean = false;
  /**
   * How the master advises the seats looking at this table from straight above to show it, as the
   * words `topDownLookOfWords` reads; read and written through `topDownAdviceOf` and
   * `adviseTopDownLook`. It has no default, so a table that advises nothing, one saved before there
   * was any such advice among them, carries no attribute for it.
   */
  @SyncVar() topDownLook: string;
  /**
   * The piece whose first-person view the master is sharing with everyone, or nothing.
   *
   * It holds only while the master is there sharing it, so a save leaves it out and a load leaves
   * it off: a room opened from a file never starts with every player held in a view.
   */
  @SyncVar() sharedViewPiece: string = '';
  /**
   * How the flat table is drawn and reached; see {@link TabletopDisplaySettings}.
   *
   * The room answers for these now. A table still carries them so that a room saved before the
   * room was asked keeps looking the way it did.
   */
  @SyncVar() orthographicProjection: boolean = DISPLAY_DEFAULTS.orthographicProjection;
  @SyncVar() pieceImageInCell: boolean = ROOM_RULE_DEFAULTS.pieceImageInCell;
  @SyncVar() tabletopMenuStyle: TabletopMenuStyle = DISPLAY_DEFAULTS.tabletopMenuStyle;
  /** What the style was chosen by before it had a name. Read only where no style is written. */
  @SyncVar() radialMenuEnabled: boolean = false;
  @SyncVar() radialMenuRotationSpeed: number = DISPLAY_DEFAULTS.radialMenuRotationSpeed;
  @SyncVar() hoverDetailPlacement: HoverDetailPlacement = DISPLAY_DEFAULTS.hoverDetailPlacement;
  @SyncVar() multiAngleEnabled: boolean = DISPLAY_DEFAULTS.multiAngleEnabled;
  @SyncVar() multiAngleResourceBuffEnabled: boolean = DISPLAY_DEFAULTS.multiAngleResourceBuffEnabled;
  @SyncVar() multiAngleMotionMode: MultiAngleMotionMode = DISPLAY_DEFAULTS.multiAngleMotionMode;
  @SyncVar() multiAngleRevolutionSeconds: number = DISPLAY_DEFAULTS.multiAngleRevolutionSeconds;
  @SyncVar() multiAnglePauseSeconds: number = DISPLAY_DEFAULTS.multiAnglePauseSeconds;
  @SyncVar() multiAnglePieceRevolutionSeconds: number = DISPLAY_DEFAULTS.multiAnglePieceRevolutionSeconds;
  @SyncVar() multiAngleFontScale: MultiAngleFontScale = DISPLAY_DEFAULTS.multiAngleFontScale;
  @SyncVar() multiAngleTickerEnabled: boolean = DISPLAY_DEFAULTS.multiAngleTickerEnabled;
  @SyncVar() multiAngleTickerPixelsPerSecond: number = DISPLAY_DEFAULTS.multiAngleTickerPixelsPerSecond;
  @SyncVar() cutInMultiDirectionMode: CutInMultiDirectionMode = DISPLAY_DEFAULTS.cutInMultiDirectionMode;
  /** How a piece shows which way it faces; see {@link TableFacingMark}. */
  @SyncVar() facingMark: TableFacingMark = DEFAULT_TABLE_FACING_MARK;
  /** How wide one square is meant to measure on the glass, for a screen laid flat under miniatures. */
  @SyncVar() cellMm: number = DEFAULT_CELL_MM;
  /**
   * Whether the needle of a compass wanders on this table rather than finding north.
   *
   * A table of its own, since a lodestone cavern is one room of a dungeon rather than a rule of
   * the room: a party that walks out of it should get their bearings back.
   */
  @SyncVar() magneticAnomaly: boolean = false;
  /**
   * Whether the clear parts of this table's floor picture are cut out of the floor, so that what lies
   * under the floor - a door sunk into it, a block let down below it - shows through them. Only how
   * the floor is drawn: a piece stands and walks as it did.
   */
  @SyncVar() seesUnderFloor: boolean = false;
  /**
   * How many cells round the eye the first-person minimap reaches on this table, 0 putting it
   * away. Read through `minimapLookOf`, which keeps it in range and reads a field with no number
   * in it as the default.
   */
  @SyncVar() minimapRadius: number = MINIMAP_RADIUS_CELLS;
  /** Whether the first-person minimap draws this table's doors as wall, so it does not give them away. */
  @SyncVar() minimapDoorsAsWalls: boolean = false;
  /** Whether the first-person minimap draws ground nobody may enter as floor, so it does not give it away. */
  @SyncVar() minimapNoEntryAsFloor: boolean = false;
  @SyncVar() wallHeight: number = 10;
  @SyncVar() northWallImageIdentifier: string = 'imageIdentifier';
  @SyncVar() eastWallImageIdentifier: string = 'imageIdentifier';
  @SyncVar() southWallImageIdentifier: string = 'imageIdentifier';
  @SyncVar() westWallImageIdentifier: string = 'imageIdentifier';
  @SyncVar() showNorthWall: boolean = false;
  @SyncVar() showEastWall: boolean = false;
  @SyncVar() showSouthWall: boolean = false;
  @SyncVar() showWestWall: boolean = false;
  /** Whether the grid shown on the table lies on the north wall too, and on what is hung on it. */
  @SyncVar() northWallGrid: boolean = true;
  /** Whether the grid shown on the table lies on the east wall too, and on what is hung on it. */
  @SyncVar() eastWallGrid: boolean = true;
  /** Whether the grid shown on the table lies on the south wall too, and on what is hung on it. */
  @SyncVar() southWallGrid: boolean = true;
  /** Whether the grid shown on the table lies on the west wall too, and on what is hung on it. */
  @SyncVar() westWallGrid: boolean = true;

  @SyncVar() darknessEnabled: boolean = false;
  @SyncVar() darknessLevel: number = 0.92;
  @SyncVar() ambientColor: string = DEFAULT_AMBIENT_COLOR;
  @SyncVar() globalIllumination: number = 0;

  @SyncVar() fogEnabled: boolean = false;
  @SyncVar() fogMode: FogMode = DEFAULT_FOG_MODE;
  @SyncVar() fogColor: string = DEFAULT_FOG_COLOR;

  @SyncVar() moveRangeEnabled: boolean = true;
  @SyncVar() moveRangeElementNames: string = DEFAULT_MOVE_RANGE_ELEMENT_NAMES;
  /** Whether a piece on squares may step across a corner. A hex board has none to cut. */
  @SyncVar() moveDiagonally: boolean = true;
  /** Whether two pieces may stand on one cell. Left off, a piece walks past rather than onto. */
  @SyncVar() piecesShareCells: boolean = true;
  /**
   * What the ground a piece of one's own party holds does to a piece walking into it, as one of
   * PIECE_PASSAGE_MODES. Empty leaves it to whatever piecesShareCells says.
   */
  @SyncVar() samePartyPassage: string = '';
  /** The same, for the ground some other party holds. */
  @SyncVar() otherPartyPassage: string = '';
  /** The same, for the ground a piece in no party holds. */
  @SyncVar() noPartyPassage: string = '';
  /** What crossing somebody costs on top of the one step, where the table charges for it. */
  @SyncVar() piecePassageCost: number = DEFAULT_PIECE_PASSAGE_COST;
  /** Whether a piece squeezes past somebody two cells or more apart from it in size. */
  @SyncVar() sizeSlipsPast: boolean = false;
  /** Whether a piece too big for a gap folds itself through it at a price. */
  @SyncVar() squeezes: boolean = false;
  /** How far one leap carries, in cells. Nought carries as far as the move has left. */
  @SyncVar() jumpCells: number = 0;
  /** Whether the ground between a piece's two ends goes off when a hand moves it. */
  @SyncVar() handTracesWay: boolean = false;
  /** Whether the piece a reader has picked keeps showing its reach, not only while carried. */
  @SyncVar() moveRangeAlways: boolean = false;
  /** Whether the ground held against the piece a reader has picked keeps showing. */
  @SyncVar() zocAlways: boolean = false;
  @SyncVar() cellDistance: number = DEFAULT_CELL_DISTANCE;
  @SyncVar() cellDistanceUnit: string = DEFAULT_CELL_DISTANCE_UNIT;

  /** What the ground around an enemy does to a piece walking into it. One of ZOC_MODES. */
  @SyncVar() zocMode: string = DEFAULT_ZOC_MODE;
  /** How the table tells its two sides apart, as one of HOSTILITY_BY. */
  @SyncVar() hostilityBy: string = DEFAULT_HOSTILITY_BY;
  /** How many cells out from an enemy that ground reaches. */
  @SyncVar() zocRange: number = DEFAULT_ZOC_RANGE;
  /** What entering it costs on top of the one step, where the table charges for it. */
  @SyncVar() zocExtraCost: number = DEFAULT_ZOC_EXTRA_COST;

  /** The weather over the whole map. Empty for none. */
  @SyncVar() weatherKind: string = '';
  @SyncVar() weatherColor: string = '';
  @SyncVar() weatherDensity: number = DEFAULT_AMBIENCE_DENSITY;
  /** How much the weather changes the ground, from 0 to 1, and which way its wind blows, in degrees clockwise from the top. */
  @SyncVar() weatherGround: number = DEFAULT_WEATHER_GROUND;
  @SyncVar() weatherWind: number = DEFAULT_WEATHER_WIND;

  /** Cut-ins to play when this table is chosen. Several are separated by commas, and one is drawn. */
  @SyncVar() cutInIdentifiers: string = '';
  /**
   * What the music does when the table is switched to: `''` leaves it, `'stop'` stops it, and
   * `'play'` puts on {@link tableBgmIdentifier}.
   */
  @SyncVar() tableBgm: string = '';
  /** The track put on when the table is switched to, while {@link tableBgm} is `'play'`. */
  @SyncVar() tableBgmIdentifier: string = '';

  /** The terrain pieces on this table. */
  get terrains(): Terrain[] {
    return this.children.filter((o): o is Terrain => o instanceof Terrain);
  }

  /** The light sources placed on this table. */
  get lightSources(): LightSource[] {
    return this.children.filter((o): o is LightSource => o instanceof LightSource);
  }

  /**
   * The boards this table holds: those made on it, and one set to stand on every table that came to it
   * when the table it was made on was taken away. They are saved, copied and taken away with the table;
   * what the table shows is {@link boardsShown}.
   */
  get whiteBoards(): WhiteBoard[] {
    return this.children.filter((o): o is WhiteBoard => o instanceof WhiteBoard);
  }

  /**
   * The boards that stand on this table while it is in view: its own ({@link whiteBoards}), then those
   * the room's other tables hold that are set to stand on every table (`WhiteBoard.standsOnEveryTable`).
   * Whatever looks for a board on the table in view, a bench, a stage or a free spot, looks among these,
   * the table's own first. A board put out of sight is held by no table, and stands on none.
   */
  get boardsShown(): WhiteBoard[] {
    const others = ObjectStore.instance
      .getObjects(WhiteBoard)
      .filter((board) => board.parent !== this && boardStandsOn(board, this));
    return others.length > 0 ? [...this.whiteBoards, ...others] : this.whiteBoards;
  }

  /** The area effects, such as a marsh or a vent in the ground, laid over this table. */
  get ambiences(): TableAmbience[] {
    return this.children.filter((o): o is TableAmbience => o instanceof TableAmbience);
  }

  /**
   * What drifts under the board, furthest back first.
   *
   * A table drawn on a transparent picture shows these through it; one drawn on an opaque one
   * hides them, and the room pays nothing for layers nobody can see.
   */
  get backgroundLayers(): TableBackgroundLayer[] {
    return this.children
      .filter((o): o is TableBackgroundLayer => o instanceof TableBackgroundLayer)
      .sort((a, b) => a.order - b.order);
  }

  /** The masks covering parts of this table. */
  get masks(): GameTableMask[] {
    return this.children.filter((o): o is GameTableMask => o instanceof GameTableMask);
  }

  /**
   * Every picture hanging under this table to lie on its floor, in the order the table holds them, but
   * none put out of sight. Where more than a table may hold came to hang here, it lays those in front
   * alone (`laidFloorPicturesOf`).
   */
  get floorPictures(): FloorPicture[] {
    return this.children.filter((o): o is FloorPicture => o instanceof FloorPicture);
  }

  // GameObject Lifecycle
  /**
   * When the table is brought in here already selected, as a saved room is read in, announces it as
   * the table being viewed. One arriving from elsewhere, or put back as it was, leaves the view to the
   * room's table selecter, which says which table everyone views: a table a joining seat had in view
   * would otherwise take everyone to it.
   */
  override onStoreAdded() {
    super.onStoreAdded();
    if (this.selected && ObjectStore.instance.addsOwn) emitSelectGameTable({ identifier: this.identifier });
  }

  /** What a save writes of the table: everything it holds but the view the master is sharing. */
  override toAttributes(): Attributes {
    const attributes = super.toAttributes();
    delete attributes[SHARED_VIEW_ATTRIBUTE];
    return attributes;
  }

  /** Reads the table back from a save, with no view shared whatever the file says. */
  override parseAttributes(attributes: SavedAttributes) {
    super.parseAttributes(attributes);
    this.attributes[SHARED_VIEW_ATTRIBUTE] = '';
  }
}

const SHARED_VIEW_ATTRIBUTE = 'sharedViewPiece';

/**
 * Whether a board stands on a table, as `GameTable.boardsShown` lists them: held by the table, or set to
 * stand on every table (`WhiteBoard.standsOnEveryTable`) and held by one. A board put out of sight is held
 * by no table and stands on none.
 */
export function boardStandsOn(board: WhiteBoard, table: GameTable | null): boolean {
  if (table === null) return false;
  return board.parent === table || (board.standsOnEveryTable && board.parent instanceof GameTable);
}

import { isFaceDownState } from '@axe/domain/card/card-front';
import { shownImageIdentifier } from '@axe/domain/character/shown-image';
import { isFormattedText } from '@axe/domain/data/formatted-text';
import { canRoleSeeHidden, PeerRole } from '@axe/domain/peer/peer-role';
import {
  groupReplayChildren,
  replayDataElementOf,
  replayElementOfNamed,
  replayIndexOf,
  replayValueOfNamed,
} from '@axe/domain/replay/replay-data-tree';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayViewer } from '@axe/domain/replay/replay-event';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { visibilityOfDisclosure } from '@axe/domain/replay/replay-visibility';
import {
  isReplayCarriedAway,
  type ReplayFog,
  type ReplaySight,
  replaySightOf,
} from '@axe/domain/replay/replay-vision-scene';
import { isPutOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import {
  floorPictureOpacityOf,
  floorPictureOrder,
  floorPictureSideOf,
  laidFloorPicturesOf,
} from '@axe/domain/tabletop/floor-picture-look';
import { cellCount, type CellPoint, cellPolygonOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isTurnedBoxUnexplored, isUnexploredAt } from '@axe/domain/tabletop/fog/fog-cover';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { pieceCentreOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { pieceVisibleTo } from '@axe/domain/tabletop/piece-sight';
import { isPartOf } from '@axe/domain/tabletop/ride/ride-rules';
import { hasTerrainFaceImage } from '@axe/domain/tabletop/terrain-image-slots';
import { eyeHeightPx, type OverlayPlan } from '@axe/domain/tabletop/vision-scene';

/** How a piece is drawn: as a standing figure, a card, a die and so on. */
export const ReplayPieceShape = {
  Figure: 'figure',
  Card: 'card',
  Die: 'die',
  Coin: 'coin',
  Terrain: 'terrain',
  Mask: 'mask',
  Note: 'note',
  Light: 'light',
  FloorPicture: 'floor-picture',
} as const;

export type ReplayPieceShape = (typeof ReplayPieceShape)[keyof typeof ReplayPieceShape];

export interface ReplayBoardPiece {
  identifier: string;
  aliasName: string;
  x: number;
  y: number;
  /** How high it stands; for a picture laid on the floor, the order it says it lies in among those of its table. */
  z: number;
  size: number;
  rotate: number;
  name: string;
  /** The picture it shows now: the face up of a card or a coin, the face rolled of a die, the top card of a pile. */
  imageIdentifier: string;
  shape: ReplayPieceShape;
  /** How many cells across it covers. */
  width: number;
  /** How many cells down it covers. For a card, 0: its picture decides. */
  height: number;
  /** Whether its name is written under it. */
  showsName: boolean;
  /** Whether what it shows is kept from the viewer, as a die rolled in secret is. */
  isConcealed: boolean;
  /** The fill of a mask. Empty for anything else. */
  color: string;
  /** The title of a note. */
  title: string;
  /** The text of a note, the words on a card's face, or the face a die shows. */
  text: string;
  /** Whether a note's text is drawn with formatting rather than as typed. False for anything else. */
  formatted: boolean;
  /** How many cards a pile holds. 0 for anything but a pile. */
  count: number;
  /** The cells of a mask scratched open, each as `column:row` within the mask. */
  openCells: readonly string[];
  /** Whether its picture is laid a cell to a tile rather than stretched over it, as dungeon walls are. */
  tiled: boolean;
  /** How many cells tall it stands, for a block of terrain. */
  elevation: number;
  /** Which faces of a block of terrain are shown (`TerrainViewState`): 3 all, 1 the floor, 2 the walls, 0 none. */
  view: number;
  /** How a door opens and whether it stands open. Null for anything that is not a door. */
  door: { style: string; open: boolean; mirrored: boolean } | null;
  /** The picture on the sides of a block of terrain, such as the bricks of a wall. */
  sideImageIdentifier: string;
  /** How opaque it is drawn, from 0 to 1: a picture laid on the floor as it says, anything else wholly. */
  opacity: number;
}

export interface ReplayBoardScene {
  width: number;
  height: number;
  gridSize: number;
  /** The kind of grid: square, hexagonal either way, or none (`GridType`). */
  gridType: number;
  /** Whether the grid is drawn over the table, and in what colour. */
  gridShow: boolean;
  gridColor: string;
  imageIdentifier: string;
  backgroundImageIdentifier: string;
  /** What stands on the board, lowest first: everything the camera frames. */
  pieces: readonly ReplayBoardPiece[];
  /**
   * The pictures laid on the floor, back to front, which lie over the table's picture and under the grid
   * and everything on the board. They are ground rather than pieces, so the camera frames none of them,
   * and a picture as large as the board does not draw it out to the whole board.
   */
  floorPictures: readonly ReplayBoardPiece[];
  /** The darkness, the sight and the lights of that moment. Null for a table that uses no darkness. */
  overlay: OverlayPlan | null;
  /**
   * The fog over the ground nobody has walked to yet, as the seat is kept from it: each stretch of it
   * by its outline, in table pixels. Null where the fog keeps nothing from the seat.
   */
  fog: { readonly color: string; readonly shapes: readonly (readonly CellPoint[])[] } | null;
  /**
   * The characters the seat may be told of by name just then, as a notice of whose turn it is names
   * them: those the board draws, and those off the table that the table does not keep from the seat.
   */
  named: ReadonlySet<string>;
}

const TABLE_ALIAS = 'game-table';
const SELECTER_ALIAS = 'TableSelecter';
const TABLE_PLACE = 'table';
const CHARACTER_ALIAS = 'character';

/** What the board is read against for which of its pieces a seat is shown. */
interface BoardSight {
  readonly viewer: ReplayViewer;
  /** The seat and what it sees through the dark and the fog, as the live table's own rules take them. */
  readonly sees: ReplaySight;
  readonly gridSize: number;
  readonly childrenOf: Map<string, ReplayObjectSnapshot[]>;
  readonly snapshotOf: (identifier: string) => ReplayObjectSnapshot | undefined;
}

/**
 * What a piece may be held in and still stand on the board: anything; its table alone, as what hangs
 * under its table does, so that one moved under anything else, as into the place a table keeps what
 * is out of sight, is drawn for nobody; or nothing in the recording, as a card lies loose, one held in
 * a pile being drawn only as the pile shows it.
 */
type ReplayBoardHolder = 'anything' | 'its table' | 'nothing';

/** A kind of piece the board draws. */
interface ReplayBoardKind {
  readonly shape: ReplayPieceShape;
  readonly heldIn: ReplayBoardHolder;
  /**
   * Whether it is laid into the floor under everything that stands on the board, as a picture laid on
   * the floor is, rather than standing on it: it goes among the scene's pictures laid on the floor,
   * which the camera does not frame, rather than among its pieces.
   */
  readonly laidOnFloor?: boolean;
  /**
   * Whether a seat is shown one standing on the table in view, as it is drawn, beyond what every kind
   * is kept by, as the live table shows it to that seat: through stealth, the dark and the fog.
   */
  readonly shownTo: (sight: BoardSight, snapshot: ReplayObjectSnapshot, piece: ReplayBoardPiece) => boolean;
}

const SHOWN_TO_ANY = (): boolean => true;

/** Shown where the fog does not keep from the seat the ground under the middle of a piece of this many cells across. */
const OUT_OF_THE_FOG =
  (cells: (piece: ReplayBoardPiece) => number) =>
  (sight: BoardSight, snapshot: ReplayObjectSnapshot, piece: ReplayBoardPiece): boolean =>
    !isUnderFogAtMiddle(sight, snapshot, piece, cells(piece));

/**
 * The kinds the board draws, each with how it is drawn, what it may be held in and who is shown it.
 * Nothing of a kind not listed is drawn for anybody, so a kind is drawn only once it says who sees it.
 */
const BOARD_KINDS: ReadonlyMap<string, ReplayBoardKind> = new Map<string, ReplayBoardKind>([
  [CHARACTER_ALIAS, { shape: ReplayPieceShape.Figure, heldIn: 'anything', shownTo: (s, one) => figureSeenBy(s, one) }],
  ['card', { shape: ReplayPieceShape.Card, heldIn: 'nothing', shownTo: OUT_OF_THE_FOG((piece) => piece.size) }],
  ['card-stack', { shape: ReplayPieceShape.Card, heldIn: 'anything', shownTo: OUT_OF_THE_FOG((piece) => piece.size) }],
  [
    'terrain',
    {
      shape: ReplayPieceShape.Terrain,
      heldIn: 'its table',
      shownTo: (s, one, piece) => blockShownTo(s, one) && !isFootprintUnderFog(s, one, piece),
    },
  ],
  ['table-mask', { shape: ReplayPieceShape.Mask, heldIn: 'its table', shownTo: SHOWN_TO_ANY }],
  ['text-note', { shape: ReplayPieceShape.Note, heldIn: 'anything', shownTo: OUT_OF_THE_FOG(() => 1) }],
  ['dice-symbol', { shape: ReplayPieceShape.Die, heldIn: 'anything', shownTo: OUT_OF_THE_FOG((piece) => piece.size) }],
  ['coin', { shape: ReplayPieceShape.Coin, heldIn: 'anything', shownTo: OUT_OF_THE_FOG((piece) => piece.size) }],
  ['light-source', { shape: ReplayPieceShape.Light, heldIn: 'its table', shownTo: OUT_OF_THE_FOG(() => 1) }],
  [
    'floor-picture',
    {
      shape: ReplayPieceShape.FloorPicture,
      heldIn: 'its table',
      laidOnFloor: true,
      shownTo: (s, one, piece) => !isFootprintUnderFog(s, one, piece),
    },
  ],
]);

/**
 * The kinds the board is read against besides those it draws: the table, for its size, its grid, its
 * pictures, its dark and its fog; the parties, for who sees through whose eyes; and the record of
 * where the party has walked. Who is in the room as what, and which table is in view, come with events
 * of their own that carry their changes (`peer.role`, `table.change`).
 */
const BOARD_CONTEXT_KINDS: ReadonlySet<string> = new Set([TABLE_ALIAS, 'party', 'fog-memory']);

/** Whether objects of this kind are pieces drawn on the board. */
export function isReplayBoardPieceAlias(aliasName: string): boolean {
  return BOARD_KINDS.has(aliasName);
}

/**
 * Whether the board of a recording is rebuilt from objects of this kind: a kind it draws, or one it
 * is read against. A change to one of these, or to a part of one, has to reach the recording for the
 * board to stand as it did.
 */
export function isReplayBoardSourceAlias(aliasName: string): boolean {
  return BOARD_KINDS.has(aliasName) || BOARD_CONTEXT_KINDS.has(aliasName);
}

/** Every kind of object the board draws. */
export function replayBoardKinds(): readonly string[] {
  return [...BOARD_KINDS.keys()];
}

const CARD_ALIAS = 'card';
const CARD_STACK_ALIAS = 'card-stack';
const CARD_ROOT_NAME = 'cardRoot';
const SQUARE_GRID = 0;

export interface ReplayBoardSceneOptions {
  /**
   * Whether to work the darkness, the lights and the fog out.
   *
   * It is expensive, and is left out where it is not wanted, such as a pass that only counts the pictures.
   */
  withOverlay?: boolean;
}

/**
 * The board as it stood at one moment of a recording, seen from above.
 *
 * The table is the one being viewed at the time, or the first there is. Only pieces out on that table
 * are drawn, lowest first, each as its kind is: a figure by the picture its sheet picks, a card by the
 * face it lies on, a die by the face rolled, a pile by its top card. The pictures laid on its floor are
 * kept apart from the pieces, back to front, as large, turned and opaque as each says. What follows a
 * piece that is off the table is off it too. Given a viewer, nothing the live table would keep from them
 * is drawn: a piece kept to others, one in stealth they do not see through, a part of such a body, a
 * figure they could not see in the dark, a block of glass, and anything on ground the fog keeps from
 * them, a picture laid on the floor only where the fog lies over the whole of it; a die
 * someone else rolled in secret keeps its face hidden, a light they do not see casts no glow, and the
 * darkness and the fog are worked out unless that has been turned off. Null when the recording holds
 * no table.
 */
export function buildReplayBoardScene(
  snapshots: readonly ReplayObjectSnapshot[],
  viewer?: ReplayViewer,
  options?: ReplayBoardSceneOptions
): ReplayBoardScene | null {
  const table = viewTableOf(snapshots);
  if (!table) return null;

  const childrenOf = groupReplayChildren(snapshots);
  const gridSize = Math.max(1, numberOf(syncValueOf(table.syncData, 'gridSize'), 50));
  const byIdentifier = new Map(snapshots.map((one) => [one.identifier, one]));
  const sight: BoardSight | null = viewer
    ? {
        viewer,
        sees: replaySightOf(snapshots, viewer, options?.withOverlay !== false),
        gridSize,
        childrenOf,
        snapshotOf: (identifier) => byIdentifier.get(identifier),
      }
    : null;
  const reading: PieceReading = {
    childrenOf,
    snapshots,
    viewer,
    cardsOf: null,
    shines: (identifier) => sight?.sees.shines(identifier) ?? true,
  };
  const otherTables = new Set(
    snapshots
      .filter((one) => one.aliasName === TABLE_ALIAS && one.identifier !== table.identifier)
      .map((one) => one.identifier)
  );
  const pieces: ReplayBoardPiece[] = [];
  const laid: ReplayBoardPiece[] = [];
  const laysOnFloor = floorPicturesTheTableLays(snapshots, table);
  for (const snapshot of snapshots) {
    const kind = BOARD_KINDS.get(snapshot.aliasName);
    if (!kind) continue;
    if (kind.laidOnFloor && !laysOnFloor.has(snapshot.identifier)) continue;

    const location = syncValueOf(snapshot.syncData, 'location') as Record<string, unknown> | undefined;
    if (!location || String(location['name'] ?? '') !== TABLE_PLACE) continue;
    const parent = String(snapshot.syncData['parentIdentifier'] ?? '');
    if (otherTables.has(parent) || !isHeldAsItMayBe(kind.heldIn, parent, table, byIdentifier)) continue;
    if (isReplayCarriedAway(snapshot, snapshots)) continue;
    if (sight && !isDisclosedTo(snapshot, sight.viewer)) continue;

    const piece = readPiece(snapshot, kind.shape, numberOf(location['x']), numberOf(location['y']), reading);
    if (sight && !kind.shownTo(sight, snapshot, piece)) continue;
    (kind.laidOnFloor ? laid : pieces).push(piece);
  }

  pieces.sort((a, b) => a.z - b.z || a.y - b.y);

  return {
    width: Math.max(1, numberOf(syncValueOf(table.syncData, 'width'), 20)),
    height: Math.max(1, numberOf(syncValueOf(table.syncData, 'height'), 20)),
    gridSize,
    gridType: numberOf(syncValueOf(table.syncData, 'gridType'), SQUARE_GRID),
    gridShow: booleanOf(syncValueOf(table.syncData, 'gridShow')),
    gridColor: String(syncValueOf(table.syncData, 'gridColor') ?? '') || '#000000e6',
    imageIdentifier: String(syncValueOf(table.syncData, 'imageIdentifier') ?? ''),
    backgroundImageIdentifier: String(syncValueOf(table.syncData, 'backgroundImageIdentifier') ?? ''),
    pieces,
    floorPictures: laidBackToFront(laid),
    overlay: sight?.sees.plan ?? null,
    fog: fogOver(sight?.sees.fog ?? null),
    named: namedTo(snapshots, viewer, pieces, byIdentifier),
  };
}

/**
 * Which of the pictures laid on the floor of a table the table lays at all, before any seat's fog keeps
 * one from it, as the table lays those it holds (`laidFloorPicturesOf`): no more than a table lays,
 * those in front kept. One held by no table is laid on none.
 */
function floorPicturesTheTableLays(
  snapshots: readonly ReplayObjectSnapshot[],
  table: ReplayObjectSnapshot
): ReadonlySet<string> {
  const onTable = snapshots
    .filter((one) => BOARD_KINDS.get(one.aliasName)?.laidOnFloor === true)
    .filter((one) => String(one.syncData['parentIdentifier'] ?? '') === table.identifier)
    .map((one) => ({ identifier: one.identifier, zindex: syncValueOf(one.syncData, 'zindex') }));
  return new Set(laidFloorPicturesOf(onTable).map((one) => one.identifier));
}

/**
 * The pictures laid on the floor as the table draws them (`floorPicturesOf`): back to front by the order
 * each says it lies in, those that show nothing left out.
 */
function laidBackToFront(laid: readonly ReplayBoardPiece[]): ReplayBoardPiece[] {
  const inOrder = (piece: ReplayBoardPiece) => ({ identifier: piece.identifier, zindex: piece.z });
  return laid
    .filter((piece) => piece.imageIdentifier.length > 0 && piece.opacity > 0)
    .sort((a, b) => floorPictureOrder(inOrder(a), inOrder(b)));
}

/**
 * The characters a seat may be told of by name on a recorded board, as the table lists them for it:
 * every one for a seat that sees what is kept back; otherwise those the board draws for it, and those
 * off the table that are not put out of sight and that it may see (see `buildReplayBoardScene`).
 */
export function replayCharactersNamedTo(
  snapshots: readonly ReplayObjectSnapshot[],
  viewer?: ReplayViewer
): ReadonlySet<string> {
  const scene = buildReplayBoardScene(snapshots, viewer);
  if (scene) return scene.named;
  return namedTo(snapshots, viewer, [], new Map(snapshots.map((one) => [one.identifier, one])));
}

function namedTo(
  snapshots: readonly ReplayObjectSnapshot[],
  viewer: ReplayViewer | undefined,
  drawn: readonly ReplayBoardPiece[],
  byIdentifier: ReadonlyMap<string, ReplayObjectSnapshot>
): ReadonlySet<string> {
  const named = new Set(drawn.filter((piece) => piece.aliasName === CHARACTER_ALIAS).map((piece) => piece.identifier));
  for (const snapshot of snapshots) {
    if (snapshot.aliasName !== CHARACTER_ALIAS || named.has(snapshot.identifier)) continue;
    if (!viewer || canRoleSeeHidden(viewer.role)) {
      named.add(snapshot.identifier);
      continue;
    }
    const location = syncValueOf(snapshot.syncData, 'location') as { name?: unknown } | undefined;
    if (String(location?.name ?? '') === TABLE_PLACE) continue;
    const parent = byIdentifier.get(String(snapshot.syncData['parentIdentifier'] ?? ''));
    if (isPutOutOfSight({ location, parent }) || !isDisclosedTo(snapshot, viewer)) continue;
    named.add(snapshot.identifier);
  }
  return named;
}

/**
 * The fog over the ground nobody has walked to, by the outline of each stretch of it: a run of squares
 * along a row as one, and each hex on its own.
 */
function fogOver(fog: ReplayFog | null): ReplayBoardScene['fog'] {
  if (!fog) return null;
  const { grid, explored } = fog;
  const shapes: CellPoint[][] = [];
  const count = cellCount(grid);
  if (isHexGrid(grid.type)) {
    for (let index = 0; index < count; index++) if (!explored.get(index)) shapes.push(cellPolygonOf(grid, index));
    return { color: fog.color, shapes };
  }
  for (let row = 0; row < grid.rows; row++) {
    let from = -1;
    for (let col = 0; col <= grid.cols; col++) {
      const index = row * grid.cols + col;
      const open = col === grid.cols || explored.get(index);
      if (!open && from < 0) from = index;
      if (!open || from < 0) continue;
      const first = cellPolygonOf(grid, from);
      const last = cellPolygonOf(grid, index - 1);
      shapes.push([first[0], last[1], last[2], first[3]]);
      from = -1;
    }
  }
  return { color: fog.color, shapes };
}

interface PieceReading {
  childrenOf: Map<string, ReplayObjectSnapshot[]>;
  snapshots: readonly ReplayObjectSnapshot[];
  viewer: ReplayViewer | undefined;
  /** The cards under each pile's card root, top first, worked out the first time a pile asks. */
  cardsOf: Map<string, ReplayObjectSnapshot[]> | null;
  /** Whether the light a thing gives is shown to the seat, as the table cuts a light back to what the seat sees. */
  shines: (identifier: string) => boolean;
}

function readPiece(
  snapshot: ReplayObjectSnapshot,
  shape: ReplayPieceShape,
  x: number,
  y: number,
  reading: PieceReading
): ReplayBoardPiece {
  const common = (name: string): string =>
    replayValueOfNamed(reading.childrenOf, snapshot.identifier, ['common', name]);
  const image = (name: string): string => replayValueOfNamed(reading.childrenOf, snapshot.identifier, ['image', name]);
  const attribute = (name: string): unknown => syncValueOf(snapshot.syncData, name);
  const size = Math.max(0.25, numberOf(common('size'), shape === ReplayPieceShape.Card ? 2 : 1));

  const piece: ReplayBoardPiece = {
    identifier: snapshot.identifier,
    aliasName: snapshot.aliasName,
    x,
    y,
    z: numberOf(attribute('posZ')),
    size,
    rotate: numberOf(attribute('rotate')),
    name: common('name'),
    imageIdentifier: image('imageIdentifier'),
    shape,
    width: size,
    height: size,
    showsName: shape === ReplayPieceShape.Figure && !booleanOf(attribute('hideName')),
    isConcealed: false,
    color: '',
    title: '',
    text: '',
    formatted: false,
    count: 0,
    openCells: [],
    tiled: false,
    elevation: 0,
    view: 3,
    door: null,
    sideImageIdentifier: '',
    opacity: 1,
  };

  switch (shape) {
    case ReplayPieceShape.Figure:
      return { ...piece, imageIdentifier: replayShownPictureOf(reading.childrenOf, snapshot) };
    case ReplayPieceShape.Card:
      return snapshot.aliasName === CARD_STACK_ALIAS
        ? readPile(piece, snapshot, reading)
        : readCard(piece, snapshot, reading);
    case ReplayPieceShape.Die: {
      const face = String(attribute('face') ?? '');
      const owner = String(attribute('owner') ?? '');
      const section = replayElementOfNamed(reading.childrenOf, snapshot.identifier, ['image']);
      const faces = reading.childrenOf.get(section?.identifier ?? '') ?? [];
      const shown = faces.find((one) => nameOf(one) === face) ?? faces[0];
      const isConcealed = owner.length > 0 && !canSeeOwned(owner, reading.viewer);
      return {
        ...piece,
        imageIdentifier: shown && !isConcealed ? String(shown.syncData['value'] ?? '') : '',
        text: isConcealed ? '' : face,
        isConcealed,
      };
    }
    case ReplayPieceShape.Coin:
      return { ...piece, imageIdentifier: image(attribute('face') === 'back' ? 'back' : 'front') };
    case ReplayPieceShape.Terrain: {
      const doorStyle = String(attribute('doorStyle') ?? '');
      return {
        ...piece,
        width: Math.max(0.25, numberOf(common('width'), 1)),
        height: Math.max(0.25, numberOf(common('depth'), 1)),
        imageIdentifier: image('top') || image('floor') || image('imageIdentifier'),
        sideImageIdentifier: image('south') || image('wall'),
        tiled: booleanOf(attribute('isTiledTexture')),
        elevation: Math.max(0, numberOf(common('height'), 1)),
        z: piece.z + numberOf(common('altitude')),
        view: numberOf(attribute('mode'), 3),
        door:
          doorStyle.length > 0 && doorStyle !== 'none'
            ? {
                style: doorStyle,
                open: booleanOf(attribute('isDoorOpen')),
                mirrored: booleanOf(attribute('doorMirrored')),
              }
            : null,
      };
    }
    case ReplayPieceShape.Light:
      return {
        ...piece,
        showsName: false,
        color: String(attribute('lightColor') ?? ''),
        isConcealed: !booleanOf(attribute('lightEnabled') ?? true) || !reading.shines(snapshot.identifier),
      };
    case ReplayPieceShape.Mask:
      return {
        ...piece,
        width: Math.max(0.25, numberOf(common('width'), 1)),
        height: Math.max(0.25, numberOf(common('height'), 1)),
        color: maskColorOf(snapshot, reading),
        openCells: String(attribute('scratchedGrids') ?? '')
          .split(',')
          .filter((cell) => /^\d+:\d+$/.test(cell)),
      };
    case ReplayPieceShape.Note:
      return {
        ...piece,
        width: Math.max(0.25, numberOf(common('width'), 1)),
        height: Math.max(0.25, numberOf(common('height'), 1)),
        title: common('title'),
        text: common('text'),
        formatted: isFormattedText(attribute('textFormat')),
      };
    case ReplayPieceShape.FloorPicture: {
      const opacity = replayElementOfNamed(reading.childrenOf, snapshot.identifier, ['common', 'opacity']);
      return {
        ...piece,
        z: numberOf(attribute('zindex')),
        width: floorPictureSideOf(common('width')),
        height: floorPictureSideOf(common('height')),
        showsName: false,
        opacity: opacity
          ? floorPictureOpacityOf(opacity.syncData['value'], syncValueOf(opacity.syncData, 'currentValue'))
          : 1,
      };
    }
    default:
      return piece;
  }
}

/**
 * A card as it lies: its front, with the words and the name on it, while it lies face up, and its back
 * alone while it lies face down, as the front's picture, name and words are its front's to show.
 */
function readCard(piece: ReplayBoardPiece, snapshot: ReplayObjectSnapshot, reading: PieceReading): ReplayBoardPiece {
  const faceUp = !isFaceDownState(syncValueOf(snapshot.syncData, 'state'));
  const image = (name: string): string => replayValueOfNamed(reading.childrenOf, snapshot.identifier, ['image', name]);
  return {
    ...piece,
    height: 0,
    name: faceUp ? piece.name : '',
    imageIdentifier: faceUp ? image('front') : image('back'),
    text: faceUp ? replayValueOfNamed(reading.childrenOf, snapshot.identifier, ['common', 'text']) : '',
  };
}

/** A pile by its own name, showing its top card as that card lies. */
function readPile(piece: ReplayBoardPiece, snapshot: ReplayObjectSnapshot, reading: PieceReading): ReplayBoardPiece {
  reading.cardsOf ??= cardsByPile(reading.snapshots);
  const cards = reading.cardsOf.get(snapshot.identifier) ?? [];
  const top = cards[0];
  if (!top) return { ...piece, height: 0, imageIdentifier: '', count: 0 };
  const card = readCard(piece, top, reading);
  const size = Math.max(0.25, numberOf(replayValueOfNamed(reading.childrenOf, top.identifier, ['common', 'size']), 2));
  return { ...card, name: piece.name, size, width: size, count: cards.length };
}

/**
 * The picture a recorded character shows on the table, as its sheet picks it, by the rule the live piece
 * is drawn by (`shownImageIdentifier`).
 */
export function replayShownPictureOf(
  childrenOf: Map<string, ReplayObjectSnapshot[]>,
  snapshot: ReplayObjectSnapshot
): string {
  const element = (name: string) => {
    const found = replayElementOfNamed(childrenOf, snapshot.identifier, [name]);
    return found ? replayDataElementOf(childrenOf, found) : null;
  };
  return shownImageIdentifier(element('image'), element('detail'));
}

/** The cards of every pile on the board, top card first as the pile orders them. */
function cardsByPile(snapshots: readonly ReplayObjectSnapshot[]): Map<string, ReplayObjectSnapshot[]> {
  const pileOfRoot = new Map<string, string>();
  for (const snapshot of snapshots) {
    if (nameOf(snapshot) !== CARD_ROOT_NAME) continue;
    pileOfRoot.set(snapshot.identifier, String(snapshot.syncData['parentIdentifier'] ?? ''));
  }
  const piles = new Map<string, ReplayObjectSnapshot[]>();
  for (const snapshot of snapshots) {
    if (snapshot.aliasName !== CARD_ALIAS) continue;
    const pile = pileOfRoot.get(String(snapshot.syncData['parentIdentifier'] ?? ''));
    if (!pile) continue;
    const cards = piles.get(pile);
    if (cards) cards.push(snapshot);
    else piles.set(pile, [snapshot]);
  }
  for (const cards of piles.values()) cards.sort((a, b) => replayIndexOf(a) - replayIndexOf(b));
  return piles;
}

/** A mask's fill, kept as the current value of its colour element, as the table draws it. */
function maskColorOf(snapshot: ReplayObjectSnapshot, reading: PieceReading): string {
  const color = replayElementOfNamed(reading.childrenOf, snapshot.identifier, ['common', 'color']);
  const current = color ? String(syncValueOf(color.syncData, 'currentValue') ?? '') : '';
  return current.length > 0 ? current : '#0a0a0a';
}

/** Whether a piece is held as its kind may be and still stand on the board (see {@link ReplayBoardHolder}). */
function isHeldAsItMayBe(
  heldIn: ReplayBoardHolder,
  parent: string,
  table: ReplayObjectSnapshot,
  byIdentifier: ReadonlyMap<string, ReplayObjectSnapshot>
): boolean {
  if (parent.length < 1 || heldIn === 'anything') return true;
  if (heldIn === 'its table') return parent === table.identifier;
  return !byIdentifier.has(parent);
}

/**
 * Whether a seat is shown a figure, by the rule the live table judges a piece's token by
 * (`pieceVisibleTo`): not one in stealth the seat does not see through, and not one standing where the
 * seat could not see it in the dark or under the fog. A part of a body is judged as its body, so a body
 * in stealth, in the dark or under the fog keeps its parts with it.
 */
function figureSeenBy(sight: BoardSight, snapshot: ReplayObjectSnapshot): boolean {
  const judged = bodyOf(snapshot, sight) ?? snapshot;
  const attribute = (name: string): unknown => syncValueOf(judged.syncData, name);
  const location = (attribute('location') ?? {}) as Record<string, unknown>;
  const placed = {
    location: { x: numberOf(location['x']), y: numberOf(location['y']) },
    size: numberOf(replayValueOfNamed(sight.childrenOf, judged.identifier, ['common', 'size']), 1),
  };
  const { sees } = sight;
  return pieceVisibleTo(
    {
      scene: sees.scene,
      viewer: sees.seat,
      found: () => sees.fog?.found ?? NOTHING_FOUND,
      fog: () => sees.fog ?? undefined,
      pointVisible: (x, y, z) => sees.sees(x, y, z),
    },
    {
      identifier: judged.identifier,
      stealth: String(attribute('stealth') ?? ''),
      owner: String(attribute('owner') ?? ''),
      partyIdentifier: String(attribute('partyIdentifier') ?? ''),
      onFloor: standsOnFloor(judged),
      centreOf: (gridSize) => pieceCentreOf(placed, gridSize),
      eyeHeightOf: (gridSize) => eyeHeightPx(numberOf(attribute('altitude')), numberOf(attribute('posZ')), gridSize),
    }
  );
}

const NOTHING_FOUND: ReadonlySet<string> = new Set();

/** Whether a thing stands on the floor of the table, where the dark and the fog can keep it from sight, rather than on a wall. */
function standsOnFloor(snapshot: ReplayObjectSnapshot): boolean {
  const location = (syncValueOf(snapshot.syncData, 'location') ?? {}) as Record<string, unknown>;
  return String(location['surface'] || 'floor') === 'floor';
}

/**
 * Whether the fog keeps from a seat the ground under the middle of a thing standing on the floor, of
 * this many cells across, as the live table hides such a thing: the dice, the cards, the notes, the
 * coins and the lights.
 */
function isUnderFogAtMiddle(
  sight: BoardSight,
  snapshot: ReplayObjectSnapshot,
  piece: ReplayBoardPiece,
  cells: number
): boolean {
  const fog = sight.sees.fog;
  if (!fog || !standsOnFloor(snapshot)) return false;
  const half = (sight.gridSize * Math.max(cells, 0.25)) / 2;
  return isUnexploredAt(fog, piece.x + half, piece.y + half);
}

/**
 * Whether the fog keeps from a seat the whole of the ground a thing laid on the floor covers, turned as
 * it is about its middle, as the live table hides a block of terrain or a picture laid on the floor
 * (`isTurnedBoxUnexplored`).
 */
function isFootprintUnderFog(sight: BoardSight, snapshot: ReplayObjectSnapshot, piece: ReplayBoardPiece): boolean {
  const fog = sight.sees.fog;
  if (!fog || !standsOnFloor(snapshot)) return false;
  const box = { x: piece.x, y: piece.y, width: piece.width * sight.gridSize, height: piece.height * sight.gridSize };
  return isTurnedBoxUnexplored(fog, box, piece.rotate);
}

/**
 * The body a figure is a part of, as the live table finds it: written down as a part of a piece out on
 * the table that is no part itself. Null for a figure that is no part, or whose body is not there.
 */
function bodyOf(snapshot: ReplayObjectSnapshot, sight: BoardSight): ReplayObjectSnapshot | null {
  const written = (one: ReplayObjectSnapshot) => ({
    id: one.identifier,
    ridingOn: String(syncValueOf(one.syncData, 'ridingOn') ?? ''),
    rideSeat: String(syncValueOf(one.syncData, 'rideSeat') ?? ''),
  });
  const part = written(snapshot);
  if (!isPartOf(part)) return null;
  const body = sight.snapshotOf(part.ridingOn);
  if (!body || isPartOf(written(body))) return null;
  const location = syncValueOf(body.syncData, 'location') as Record<string, unknown> | undefined;
  return String(location?.['name'] ?? '') === TABLE_PLACE ? body : null;
}

/**
 * Whether a seat is shown a block: any seat one given a picture on any face or a model to be drawn as,
 * and only one that sees what is kept back a block given neither, which is glass the game master
 * walls a room in with unseen.
 */
function blockShownTo(sight: BoardSight, snapshot: ReplayObjectSnapshot): boolean {
  if (canRoleSeeHidden(sight.viewer.role)) return true;
  if (String(syncValueOf(snapshot.syncData, 'modelIdentifier') ?? '').trim().length > 0) return true;
  return hasTerrainFaceImage((slot) => replayValueOfNamed(sight.childrenOf, snapshot.identifier, ['image', slot]));
}

/** Whether a viewer may see a piece kept to the game master or to chosen users. */
function isDisclosedTo(snapshot: ReplayObjectSnapshot, viewer: ReplayViewer): boolean {
  if (viewer.role === PeerRole.GameMaster) return true;
  const visibility = visibilityOfDisclosure(
    syncValueOf(snapshot.syncData, 'disclosureMode'),
    syncValueOf(snapshot.syncData, 'disclosureUserIds')
  );
  if (visibility.kind === 'public') return true;
  if (visibility.kind === 'gm-only') return false;
  if (visibility.kind === 'players') return viewer.role !== PeerRole.Guest;
  return visibility.to.includes(viewer.userId);
}

/** Whether a viewer may read what a piece owned by someone shows: its owner can, and so can the game master. */
function canSeeOwned(owner: string, viewer: ReplayViewer | undefined): boolean {
  if (!viewer) return true;
  return viewer.role === PeerRole.GameMaster || viewer.userId === owner;
}

function nameOf(snapshot: ReplayObjectSnapshot): string {
  return String(syncValueOf(snapshot.syncData, 'name') ?? '');
}

/** Cards stand half as tall again as they are wide when their picture is not to hand to say. */
export const REPLAY_CARD_ASPECT = 1.5;

/**
 * How much of the table a piece covers, in pixels. A card whose picture decides its height is
 * given the usual card shape.
 */
export function footprintOf(piece: ReplayBoardPiece, gridSize: number): { width: number; height: number } {
  const width = piece.width * gridSize;
  const height = piece.height > 0 ? piece.height * gridSize : width * REPLAY_CARD_ASPECT;
  return { width, height };
}

/**
 * The pictures a board scene draws: the table, its background, every piece and every picture laid on
 * the floor. Entries can be empty strings.
 */
export function collectBoardAssetIds(scene: ReplayBoardScene | null): string[] {
  if (!scene) return [];
  return [
    scene.imageIdentifier,
    scene.backgroundImageIdentifier,
    ...scene.pieces.map((piece) => piece.imageIdentifier),
    ...scene.pieces.map((piece) => piece.sideImageIdentifier),
    ...scene.floorPictures.map((picture) => picture.imageIdentifier),
  ];
}

function viewTableOf(snapshots: readonly ReplayObjectSnapshot[]): ReplayObjectSnapshot | null {
  const tables = snapshots.filter((snapshot) => snapshot.aliasName === TABLE_ALIAS);
  if (tables.length < 1) return null;

  const selecter = snapshots.find((snapshot) => snapshot.aliasName === SELECTER_ALIAS);
  const wanted = selecter ? String(syncValueOf(selecter.syncData, 'viewTableIdentifier') ?? '') : '';
  return tables.find((table) => table.identifier === wanted) ?? tables[0];
}

function booleanOf(value: unknown): boolean {
  return value === true || value === 'true';
}

function numberOf(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

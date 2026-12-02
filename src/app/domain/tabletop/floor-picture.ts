import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import {
  FLOOR_PICTURE_FULL_OPACITY,
  floorPictureOpacityOf,
  floorPictureSideOf,
  MAX_FLOOR_PICTURES,
} from '@axe/domain/tabletop/floor-picture-look';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { appendPieceDataElements } from '@axe/domain/tabletop/piece-data-elements';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

export { laidFloorPicturesOf, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture-look';

/** How many cells the longer side of a picture runs as it is first laid. */
export const FLOOR_PICTURE_LONG_CELLS = 4;

/** The fewest cells a side of a picture laid on the floor is set to, however it is sized. */
export const FLOOR_PICTURE_LEAST_CELLS = 0.1;

/**
 * A picture laid on the floor of a table, as large, where and turned as the room likes: a map of one
 * room on a board of many, a rug, a pool of blood. It lies on the board under the grid and under
 * everything standing on the board, lit and shaded as the board is, and goes with its table.
 *
 * It holds its name, its size in cells and how opaque it is in its common data and its picture in its
 * image data, as a mask does. Where it lies is its corner at the north-west before it is turned, and it
 * turns about its middle. It has no height of its own, falls nowhere and lies on the floor alone.
 */
@SyncObject('floor-picture')
export class FloorPicture extends TabletopObject {
  /** Whether it is held where it lies, which keeps hands off it. */
  @SyncVar() isLock: boolean = false;
  /** How far it is turned about its middle, in degrees, clockwise on the table. */
  @SyncVar() rotate: number = 0;
  /** Where it lies among the pictures of its table: one with a larger number lies over one with a smaller. */
  @SyncVar() zindex: number = 0;

  /**
   * How many cells wide it is, kept in its common data; one for anything that is not a size, as an empty
   * value or nought. Setting it does nothing on a picture without the element.
   */
  get width(): number {
    return floorPictureSideOf(this.getCommonValue('width', Number.NaN));
  }
  set width(width: number) {
    this.setCommonValue('width', width);
  }

  /**
   * How many cells it runs from north to south, kept in its common data; one for anything that is not a
   * size. Setting it does nothing on a picture without the element.
   */
  get height(): number {
    return floorPictureSideOf(this.getCommonValue('height', Number.NaN));
  }
  set height(height: number) {
    this.setCommonValue('height', height);
  }

  /** The identifier of the picture laid, empty for none. Setting it does nothing on one without the element. */
  get imageIdentifier(): string {
    return this.readImageIdentifier();
  }
  set imageIdentifier(identifier: string) {
    this.writeImageIdentifier(identifier);
  }

  /**
   * How opaque it is, from 0 to 1: the current value of its opacity over the maximum, held to the range.
   * One with no opacity, or one whose current value is empty or no number, is wholly opaque, as is
   * nought counted up to nothing: a picture nobody has made see-through is not taken for an invisible one.
   */
  override get opacity(): number {
    const element = this.getElement('opacity', this.commonDataElement);
    return element ? floorPictureOpacityOf(element.value, element.currentValue) : 1;
  }

  /**
   * How opaque it is, from 0 to 100. Setting it writes that share of the maximum, held to the range;
   * something that is no number is left alone.
   */
  get opacityPercent(): number {
    return Math.round(this.opacity * 100);
  }
  set opacityPercent(percent: number) {
    this.writeOpacityPercent(percent);
  }

  /**
   * Makes a picture of a size in cells, wholly opaque, laying the picture an identifier names, and
   * registers it for sync. Without an identifier of its own a new one is generated.
   */
  static create(
    name: string,
    imageIdentifier: string,
    width: number,
    height: number,
    identifier?: string
  ): FloorPicture {
    const picture = identifier ? new FloorPicture(identifier) : new FloorPicture();
    picture.createDataElements();
    appendPieceDataElements(picture, name, { width, height }, FLOOR_PICTURE_FULL_OPACITY);
    picture.imageIdentifier = imageIdentifier;
    picture.initialize();
    return picture;
  }
}

/** A picture's box on the board before it is turned, in table pixels: its corner at the north-west and its size. */
export interface FloorPictureBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where a picture lies on the board before it is turned, in table pixels, on a table of cells as large as given. */
export function floorPictureBoxOf(picture: FloorPicture, gridSize: number): FloorPictureBox {
  const x = Number(picture.location?.x);
  const y = Number(picture.location?.y);
  return {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    width: picture.width * gridSize,
    height: picture.height * gridSize,
  };
}

/**
 * How many cells a picture of a size in pixels is laid as at first: its longer side
 * {@link FLOOR_PICTURE_LONG_CELLS} long and the other in proportion; square where its size is not known.
 */
export function floorPictureCellsOf(size: { readonly width: number; readonly height: number } | null): {
  width: number;
  height: number;
} {
  const long = FLOOR_PICTURE_LONG_CELLS;
  if (!size || !(size.width > 0) || !(size.height > 0)) return { width: long, height: long };
  const longer = Math.max(size.width, size.height);
  return { width: (size.width / longer) * long, height: (size.height / longer) * long };
}

/** The name a picture is laid on the floor under: the name of its file, without the kind the file is of. */
export function floorPictureNameOf(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
}

/**
 * The pictures a table holds for its floor: those laid on it, and those the master has put out of sight
 * in its stash, which come back to it.
 */
export function floorPicturesHeldBy(table: ObjectNode): FloorPicture[] {
  const stash = stashOf(table);
  return [...table.children, ...(stash ? stash.children : [])].filter(
    (child): child is FloorPicture => child instanceof FloorPicture
  );
}

/**
 * Whether a table has room for one more picture on its floor: it holds fewer than
 * {@link MAX_FLOOR_PICTURES}, counting those put out of sight, so that every one of them may come back.
 * Whatever lays, copies or brings in a picture asks this first.
 */
export function hasRoomForFloorPicture(table: ObjectNode): boolean {
  return floorPicturesHeldBy(table).length < MAX_FLOOR_PICTURES;
}

/**
 * Whether a picture put out of sight may come back to a table's floor: one that lays fewer than
 * {@link MAX_FLOOR_PICTURES} now. Always so on a table holding no more than it may, as the picture is
 * counted among those it holds; not so on one that came to hold more, as two seats laying one at once.
 */
export function hasRoomToBringBackFloorPicture(table: ObjectNode): boolean {
  return table.children.filter((child) => child instanceof FloorPicture).length < MAX_FLOOR_PICTURES;
}

/**
 * Where a picture laid on the floor lies once it is let go of with its corner at the north-west, before
 * it is turned, at a point, in table pixels. On a square table, while the picture lies square to it, the
 * corner it shows at the top left is put on the nearest crossing of the grid's lines; on a table of
 * hexes or of no grid, or turned off the square, it lies where it was let go of.
 */
export function floorPictureLetGoAt(
  at: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  rotateDeg: number,
  grid: { readonly gridType: GridType; readonly gridSize: number }
): { x: number; y: number } {
  const quarter = (((Math.round(rotateDeg) % 360) + 360) % 360) / 90;
  if (grid.gridType !== GridType.SQUARE || !(grid.gridSize > 0) || !Number.isInteger(quarter)) return { ...at };
  const across = quarter % 2 === 0 ? size.width : size.height;
  const down = quarter % 2 === 0 ? size.height : size.width;
  const middleX = at.x + size.width / 2;
  const middleY = at.y + size.height / 2;
  const left = Math.round((middleX - across / 2) / grid.gridSize) * grid.gridSize;
  const top = Math.round((middleY - down / 2) / grid.gridSize) * grid.gridSize;
  return { x: left + across / 2 - size.width / 2, y: top + down / 2 - size.height / 2 };
}

/** How many cells a picture of a size in pixels covers, drawn at so many of its pixels to a cell; null for a size or a scale that is none. */
export function floorPictureCellsAtScale(
  size: { readonly width: number; readonly height: number } | null,
  pixelsPerCell: number
): { width: number; height: number } | null {
  if (!size || !(size.width > 0) || !(size.height > 0) || !(pixelsPerCell > 0)) return null;
  return { width: size.width / pixelsPerCell, height: size.height / pixelsPerCell };
}

/**
 * The size a picture laid on the floor takes when one of its sides is set and it keeps the proportions
 * of its picture, in cells: the other side follows in the picture's proportions, or in the proportions
 * it lies in now where its picture's size is not known.
 */
export function floorPictureSizeKeptInProportion(
  side: 'width' | 'height',
  cells: number,
  now: { readonly width: number; readonly height: number },
  picture: { readonly width: number; readonly height: number } | null
): { width: number; height: number } {
  const known = picture && picture.width > 0 && picture.height > 0;
  const across = known ? picture.width : now.width;
  const down = known ? picture.height : now.height;
  return side === 'width'
    ? { width: cells, height: across > 0 ? (cells * down) / across : cells }
    : { width: down > 0 ? (cells * across) / down : cells, height: cells };
}

import type { ModelMotionFile } from '@axe/domain/media/model-motion-files';
import type { ModelAct } from '@axe/domain/tabletop/model-motions';
import type { PieceModel } from '@axe/domain/tabletop/piece-model';
import type { WallGap } from '@axe/domain/tabletop/wall-look';
import type { WaterCurrent } from '@axe/domain/tabletop/water/water-current';
import type { WallJoinCell } from '@axe/domain/tabletop/world/wall-joins';

/**
 * A piece or a block drawn as a 3D model: the model, from where its bytes are read, stood with its
 * foot at a point of the table (x to the east, y to the south and z up, in table pixels), fitted
 * inside a box so wide across and so tall, turned as the piece is turned and as far again as the
 * model is, and tipped over and lifted as the piece's picture is.
 */
export interface TableWorldModel {
  /** The identifier of the piece or block it is drawn for. */
  readonly owner: string;
  /** What kind of object that is, as its alias names it. */
  readonly kind: string;
  /** Where the model's bytes are read from: an object URL for bytes held here. */
  readonly url: string;
  readonly model: PieceModel;
  /**
   * The motions for VRM models its model is given, as the list of models was made, which are part of
   * how it is read: a change of them is a change of the list. Left out, as for a figure on a stage,
   * they are read where the list is taken in.
   */
  readonly motions?: readonly ModelMotionFile[];
  readonly foot: { readonly x: number; readonly y: number; readonly z: number };
  readonly footprintPx: number;
  /** How tall the box is that the model is fitted inside, in table pixels. */
  readonly heightPx: number;
  /**
   * How wide and deep a block's own box is, in table pixels, before it is turned: what a model made to
   * be stretched to its box, as a door or a stair is, fills. Left out for a piece.
   */
  readonly boxPx?: {
    readonly widthPx: number;
    readonly depthPx: number;
    /** How wide a cell of the table is: what a building's kit, made a cell to a piece, is repeated by. */
    readonly cellPx?: number;
  };
  /** How far the piece is turned, in degrees clockwise. */
  readonly rotateDeg: number;
  /** How far the piece is tipped over sideways, in degrees, as its picture is. */
  readonly rollDeg: number;
  /** How high over its foot, at its altitude, the piece is tipped over about, as its picture is, in table pixels. */
  readonly pivotPx: number;
  /** How high the piece floats over its foot, in table pixels. */
  readonly altitudePx: number;
  /**
   * Whether the model is drawn as a copy of its own, though it plays no motion: as one a part of the
   * piece is painted over, which is picked by its faces.
   */
  readonly ownCopy?: boolean;
  /** The faces the copy leaves out, as `writePartFaces` writes them: those of the piece's lost parts. */
  readonly cutFaces?: string;
  /** Whether the piece is being moved now, which plays its walk. */
  readonly walking: boolean;
  /**
   * What the piece's model is asked to act now, as a blow in a fight or its going down; left out
   * where it only stands or walks.
   */
  readonly act?: ModelAct;
  /** Whether the piece is speaking now, which moves the mouth of a model that has a shape for one. */
  readonly speaking?: boolean;
  /**
   * Whether it throws no shadow in the light, as a piece's model on a table seen from straight above
   * that leaves the pieces' shadows out. It throws one where not given.
   */
  readonly throwsNoShadow?: boolean;
  /**
   * For a piece's model, the effects laid on the piece's picture, which its model shows as the picture
   * would: their code as `writePictureEffects` writes it, never empty. Drawn as it is where not given.
   */
  readonly pictureEffects?: string;
  /**
   * For a piece's model, whether it is the piece pointed out to this seat, the piece a press would take
   * up: an edge those effects make glow then glows at its rim alone, not over all of it, so that it is
   * told from a model lit warm by the table's lights. As any where not given.
   */
  readonly pointedOut?: boolean;
  /**
   * How opaque a piece's model is drawn apart from those effects, as less for a piece in stealth, the
   * same as its picture would be; whole where not given.
   */
  readonly opacity?: number;
  /**
   * For a piece's model, whether how opaque it is drawn may change at any moment, as of the piece a camera follows, which
   * is looked through as the camera comes near: it is then drawn from the first as one that may be thinned is, for
   * thinning it to take nothing but a number. As any where not given.
   */
  readonly mayFade?: boolean;
  /**
   * For a door: whether it stands open, and where its opening has taken it from where it stands shut,
   * on the board, as its faces are taken. A model whose own parts open, as leaves on their hinges do, opens by
   * them instead.
   */
  readonly door?: TableWorldModelDoor;
  /**
   * For a block drawn as a wall that joins the walls beside it: the middle of each of its cells and the
   * arms it reaches out to them with. Left out for a block that reaches out to nothing.
   */
  readonly joins?: readonly WallJoinCell[];
  /**
   * For a door or an arch drawn out of the same kit as the walls it stands between: which of the two it
   * is, how many cells of open floor lie between the walls at its ends, and the way it runs from one to
   * the other, in degrees clockwise from east. Left out for anything else.
   */
  readonly gap?: TableWorldModelGap;
  /**
   * For a block standing in flowing water: the current under it, which turns a part of its model
   * that dips into it, as a watermill's wheel, the way it runs. Left out where none flows under it.
   */
  readonly current?: WaterCurrent;
  /**
   * For a light drawn as a model with a fire in it: whether it is put out, which leaves out its flames
   * and the glow it was made to give off. It burns where not given.
   */
  readonly putOut?: boolean;
}

/** A gap in a wall drawn out of the wall's own kit; see {@link TableWorldModel.gap}. */
export interface TableWorldModelGap {
  readonly look: WallGap;
  readonly cells: number;
  readonly deg: number;
}

/** Where an open door has gone from where it stands shut, on the board. */
export interface TableWorldModelDoor {
  readonly open: boolean;
  /** How far it has opened as it is drawn, from 0 shut to 1, while it is on its way; all the way or not at all where left out. */
  readonly share?: number;
  readonly shiftX: number;
  readonly shiftY: number;
  /** How far it has turned, in degrees clockwise. */
  readonly turnDeg: number;
  readonly liftPx: number;
}

/** How many times its width the box a character's model is fitted inside stands, as a picture of a figure does. */
const CHARACTER_MODEL_HEIGHT_CELLS = 2;

/**
 * The box a character's model is fitted inside: as wide as its cell and twice as tall, or as tall as
 * its picture is asked to be, and as wide as that is asked to be apart from it or else keeping the
 * box's own shape.
 */
export function characterModelBox(
  sizePx: number,
  pictureHeightPx: number | null,
  pictureWidthPx: number | null
): { readonly widthPx: number; readonly heightPx: number } {
  if (pictureHeightPx === null) return { widthPx: sizePx, heightPx: sizePx * CHARACTER_MODEL_HEIGHT_CELLS };
  return { widthPx: pictureWidthPx ?? pictureHeightPx / CHARACTER_MODEL_HEIGHT_CELLS, heightPx: pictureHeightPx };
}

import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import type { TableWorldBoard } from '@axe/domain/tabletop/world/table-world';
import { letGoOfPixelsOnceSent } from '@axe/infrastructure/table-3d/canvas-picture';
import { type FloorPull, LAYERS_OVER_BOARD, PICTURES_OVER_BOARD } from '@axe/infrastructure/table-3d/floor-order';
import { floorPictureShape } from '@axe/infrastructure/table-3d/floor-picture-geometry';
import { TABLE_3D_QUALITY } from '@axe/infrastructure/table-3d/table-3d-quality';
import { float, step, texture, uniform, uv, vec4 } from 'three/tsl';
import {
  BufferGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshLambertNodeMaterial,
  type Texture,
} from 'three/webgpu';

/**
 * Where the pictures laid on the floor come in the order things are drawn: just after the board, and
 * before the faces of the blocks and everything standing on the board; one after another from the
 * back, the steps between them small enough that as many as a table may hold all come before the blocks.
 */
const FLOOR_PICTURE_ORDER = -1.9;
const ORDER_STEP = 0.001;

/** A picture read for the pictures laid on the floor, and how many of them wear it. */
interface Worn {
  readonly texture: Texture;
  users: number;
  /** Whether its picture has come, read: what the card is sent, after which the picture holds none. */
  came: boolean;
}

/** A picture laid on the floor, as it was last laid. */
interface Laid {
  readonly url: string;
  readonly mesh: Mesh;
  readonly material: MeshLambertNodeMaterial;
  readonly opacity: ReturnType<typeof opacityUniform>;
  /** Whether the material keeps it ahead of the board over the board's own triangles, or over a shape of its own. */
  readonly onBoardsOwn: boolean;
  /** Where its triangles were last laid, and over what board; empty while it has none. */
  shapeKey: string;
  /** Whether it has triangles to be drawn over. */
  shaped: boolean;
}

/**
 * The pictures laid on the floor of the table, each over the part of the board it lies on: lit, shaded
 * and veiled as the board is, following the ground, cut to the board, and drawn over the board and
 * under the grid without leaving any depth of their own, one over another in the order they lie in,
 * whichever way the camera looks. A picture is not drawn until it has come, and is read no longer than
 * the quality the table is drawn at lets it (`floorPicturePx`), its file left as it is; it is let go of
 * once no picture laid wears it. The pixels it is read into are let go of once the card holds them, as
 * a map a few thousand points across would otherwise be held twice, a second time in the page.
 */
export class FloorPictureLayer {
  /** What the pictures are drawn in, which the scene holds. */
  readonly group = new Group();
  private readonly laid = new Map<string, Laid>();
  private readonly worn = new Map<string, Worn>();
  private longestPx = TABLE_3D_QUALITY.standard.floorPicturePx;
  private last: { pictures: readonly TableWorldFloorPicture[]; board: TableWorldBoard | null; key: string } = {
    pictures: [],
    board: null,
    key: '',
  };
  private changed = false;

  /**
   * @param read reads the picture at a URL brought down to a longest side, and calls back once it has
   * come with the pixels it was read into (see `takeInReadPicture`)
   * @param dress has a material lit, shaded and veiled as the board is
   */
  constructor(
    private readonly read: (url: string, longestPx: number, came: (read: unknown) => void) => Texture,
    private readonly dress: (material: Material) => void
  ) {}

  /** How many pictures are drawn, which is those whose pictures have come and that lie on the board. */
  get shown(): number {
    let shown = 0;
    for (const laid of this.laid.values()) if (laid.mesh.visible) shown++;
    return shown;
  }

  /**
   * Reads the pictures no longer than a side from now on: those read longer or shorter are read again,
   * where the quality the table is drawn at changes.
   */
  setLongest(px: number): void {
    if (px === this.longestPx) return;
    this.longestPx = px;
    for (const [id, laid] of this.laid) this.drop(id, laid);
    this.letGoOfUnworn();
    this.place(this.last.pictures, this.last.board, this.last.key);
  }

  /**
   * Lays the pictures over the board, back to front, the board given with a key that changes as its
   * shape or its ground does: each laid again only where it moved, turned or was resized, or the board
   * changed, and every picture taken away with no board.
   */
  place(pictures: readonly TableWorldFloorPicture[], board: TableWorldBoard | null, key: string): void {
    this.last = { pictures, board, key };
    const wanted = new Set<string>();
    if (board) {
      pictures.forEach((picture, index) => {
        wanted.add(picture.id);
        this.lay(picture, board, key, index);
      });
    }
    for (const [id, laid] of this.laid) if (!wanted.has(id)) this.drop(id, laid);
    this.letGoOfUnworn();
  }

  /** Shows the pictures whose pictures have come since they were laid. */
  picturesCame(): void {
    for (const laid of this.laid.values()) this.show(laid);
  }

  /** Whether anything was laid, moved or came since this was last asked, which wants drawing. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** Lets go of every picture laid and of every picture read for them. */
  dispose(): void {
    for (const [id, laid] of this.laid) this.drop(id, laid);
    this.letGoOfUnworn();
  }

  private lay(picture: TableWorldFloorPicture, board: TableWorldBoard, boardKey: string, index: number): void {
    let laid = this.laid.get(picture.id);
    if (laid && laid.url !== picture.pictureUrl) {
      this.drop(picture.id, laid);
      laid = undefined;
    }
    const shapeKey = JSON.stringify([
      picture.x,
      picture.y,
      picture.widthPx,
      picture.depthPx,
      picture.rotateDeg,
      boardKey,
    ]);
    if (laid?.shapeKey !== shapeKey) {
      const shape = floorPictureShape(picture, board);
      if (laid && shape && shape.boardsOwn !== laid.onBoardsOwn) {
        this.drop(picture.id, laid);
        laid = undefined;
      }
      laid ??= this.made(picture, shape?.boardsOwn ?? true);
      laid.mesh.geometry.dispose();
      laid.mesh.geometry = shape?.geometry ?? new BufferGeometry();
      laid.shapeKey = shapeKey;
      laid.shaped = shape !== null;
      this.changed = true;
    }
    if (laid.opacity.value !== picture.opacity) {
      laid.opacity.value = picture.opacity;
      this.changed = true;
    }
    const order = FLOOR_PICTURE_ORDER + ORDER_STEP * index;
    if (laid.mesh.renderOrder !== order) {
      laid.mesh.renderOrder = order;
      this.changed = true;
    }
    this.show(laid);
  }

  /** A picture laid afresh, wearing its picture, kept ahead of the board as the triangles it is drawn over need. */
  private made(picture: TableWorldFloorPicture, onBoardsOwn: boolean): Laid {
    const worn = this.wear(picture.pictureUrl);
    const pull: FloorPull = onBoardsOwn ? LAYERS_OVER_BOARD : PICTURES_OVER_BOARD;
    const material = new MeshLambertNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, ...pull });
    const opacity = opacityUniform(picture.opacity);
    const at = uv();
    const within = step(float(0), at.x)
      .mul(step(at.x, float(1)))
      .mul(step(float(0), at.y))
      .mul(step(at.y, float(1)));
    const sampled = texture(worn.texture, at);
    material.colorNode = vec4(sampled.rgb, sampled.a.mul(opacity).mul(within));
    this.dress(material);
    const mesh = new Mesh(new BufferGeometry(), material);
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.group.add(mesh);
    const laid: Laid = { url: picture.pictureUrl, mesh, material, opacity, onBoardsOwn, shapeKey: '', shaped: false };
    this.laid.set(picture.id, laid);
    return laid;
  }

  /** Shows a picture that lies on the board once its picture has come. */
  private show(laid: Laid): void {
    const visible = laid.shaped && this.worn.get(laid.url)?.came === true;
    if (laid.mesh.visible === visible) return;
    laid.mesh.visible = visible;
    this.changed = true;
  }

  /** The picture at a URL, read once for every picture laid that wears it. */
  private wear(url: string): Worn {
    let worn = this.worn.get(url);
    if (!worn) {
      const reading: Worn = {
        texture: this.read(url, this.longestPx, (read) => this.came(reading, read)),
        users: 0,
        came: false,
      };
      worn = reading;
      this.worn.set(url, worn);
    }
    worn.users++;
    return worn;
  }

  /**
   * Takes in a picture read that has come, read or not, and shows what wears it; the pixels it was read
   * into are let go of once sent, and a frame of a moving picture it wears by then is not.
   */
  private came(worn: Worn, read: unknown): void {
    const image = worn.texture.image as { width?: number } | null | undefined;
    worn.came = (image?.width ?? 0) > 0;
    if (worn.came) letGoOfPixelsOnceSent(worn.texture, read);
    this.picturesCame();
  }

  private drop(id: string, laid: Laid): void {
    this.group.remove(laid.mesh);
    laid.mesh.geometry.dispose();
    laid.material.dispose();
    const worn = this.worn.get(laid.url);
    if (worn) worn.users--;
    this.laid.delete(id);
    this.changed = true;
  }

  /** Lets go of the pictures no picture laid wears any more. */
  private letGoOfUnworn(): void {
    for (const [url, worn] of this.worn) {
      if (worn.users > 0) continue;
      worn.texture.dispose();
      this.worn.delete(url);
    }
  }
}

/** How opaque a picture is drawn, told to its material without building it again. */
function opacityUniform(opacity: number) {
  return uniform(opacity);
}

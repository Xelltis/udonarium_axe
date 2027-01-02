import { DestroyRef, DOCUMENT, effect, EffectRef, inject, Injectable, Injector, untracked } from '@angular/core';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { tableEyeMatrix } from '@axe/domain/tabletop/camera/table-camera';
import { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import {
  blockPageBoxes,
  drawnRanks,
  KeptPieceBoxes,
  lyingFarOff,
  PageBox,
  PagePart,
  PagePoint,
  partOutlineBox,
  PiecePageBoxes,
  piecePageBoxes,
  quadMatrix,
} from '@axe/domain/tabletop/world/page-boxes';
import { eyeAxesOf } from '@axe/domain/tabletop/world/table-sprites';

/**
 * Where an element of the screen over a table drawn on a canvas is put against the part of the piece
 * it goes with: over the part, stretched to its box; above or below its middle, at the size the part
 * is drawn at, as a name hangs over a piece; laid on the part itself, its own box drawn onto the
 * part's corners in perspective, as a note's text is laid on the note while it is written; or laid
 * so at the size the part is on the table, to cover the part, as a card is pointed at by its face.
 */
export type HudPlace = 'box' | 'above' | 'below' | 'face' | 'cover';

/** What an element is put against: a piece, and a part of it, or the whole piece where none is named. */
export interface HudAnchor {
  readonly owner: string;
  readonly part?: string;
  readonly place?: HudPlace;
  /**
   * A point of a face, in the face's own pixels and lifted some way off it, to put the element's
   * middle on, rather than a part: as a handle that turns a piece about a point of its own.
   */
  readonly at?: { readonly surface: string; readonly x: number; readonly y: number; readonly height: number };
  /** Whether an element put on a point is drawn at the size the table is drawn at there, as one lying on the face. */
  readonly scaled?: boolean;
  /**
   * Another point of a face, for an element laid from the point `at` to it as a line: its top left on
   * the one, running down its height to the other, as the guide down from a piece raised off the floor.
   */
  readonly reach?: { readonly surface: string; readonly x: number; readonly y: number; readonly height: number };
  /**
   * A corner of the part, round from its top left as a picture on it is read, to put the element's
   * middle on: as the handles at a board's foot.
   */
  readonly corner?: 0 | 1 | 2 | 3;
  /**
   * The middle of an edge of the part, as a picture on it is read, to put the element's middle on:
   * as the handles at the head and the foot of a character's picture.
   */
  readonly edge?: 'top' | 'right' | 'bottom' | 'left';
  /**
   * For a root of a piece holding its controls rather than the piece, as the handle that turns a
   * range: drawn over the roots of every piece, those raised so among themselves as their pieces, so
   * that no piece drawn over its own covers a control of it.
   */
  readonly raised?: boolean;
  /**
   * A rectangle lying on a face, its corners round from its top left in the face's own pixels and
   * lifted some way off it, to lay the element on in perspective at the size given in those pixels,
   * rather than a part: as the frame round the foot of a thing that turns it, which none of the
   * thing's own parts lies on.
   */
  readonly lay?: HudLay;
  /**
   * For an element put below a part, points of another part drawn with one sprite, in that part's own
   * pixels off its top left, to put the element below as well and in the middle under: as a name hung
   * under a piece seen from above clears the outline of the cells its pedestal stands on as well as
   * its picture. The part alone where the other is not drawn so.
   */
  readonly clears?: HudClearance;
  /**
   * For an element of a piece of which nothing is seen and which no press reaches, as the top of a wall locked in place.
   * Where a piece has none but such, they and its root are put where it is drawn once the view rests, and not in every
   * picture it turns in: a dungeon explored has hundreds of them in view.
   */
  readonly inert?: boolean;
  /**
   * For an element of a piece of which nothing is seen though a press reaches it, as the top of a door the canvas draws.
   * Where a piece has none but such, they and its root stay where they are while a hand turns or slides the table, as
   * nothing can be pressed by that hand, and are put where it is drawn as the hand lets go (see {@link HudFrameService.hold}).
   */
  readonly unseen?: boolean;
}

/** Points of a part an element put below another clears; see {@link HudAnchor.clears}. */
export interface HudClearance {
  readonly part: string;
  readonly points: readonly FacePoint[];
}

/** A rectangle lying on a face for an element to be laid on; see {@link HudAnchor.lay}. */
export interface HudLay {
  readonly surface: string;
  readonly corners: readonly [FacePoint, FacePoint, FacePoint, FacePoint];
  readonly height: number;
  readonly width: number;
  readonly depth: number;
}

/** A point of a face, in the face's own pixels. */
interface FacePoint {
  readonly x: number;
  readonly y: number;
}

/** The corners an edge of a part runs between, round from its top left. */
const EDGE_CORNERS = { top: [0, 1], right: [1, 2], bottom: [2, 3], left: [3, 0] } as const;

interface Placed {
  anchor: HudAnchor;
  written: string | null;
  /** What its style against the piece was last worked out from, while it is put against the piece's boxes. */
  styledFrom: StyledFrom | null;
  /** How large the page last laid it out, read while its piece may lie far off the view. */
  laidSize: LaidSize | null;
  /** How large the page lays it out now, for one laid on a face at its own size; read anew only once that changes. */
  ownSize: LaidSize | null;
}

/** How large the page lays an element out, in pixels, before it is drawn anywhere else or at another size. */
interface LaidSize {
  readonly width: number;
  readonly height: number;
}

/** Where on the page the points an element is put on or laid on are drawn; null for one not drawn. */
interface Aim {
  readonly point: PagePoint | null;
  /** How large the table is drawn at the point, for an element drawn at that size. */
  readonly scale: number | null;
  readonly end: PagePoint | null;
  readonly corners: readonly (PagePoint | null)[] | null;
}

/** How long nothing has to have moved for the inert elements to be put where their pieces are drawn, in milliseconds. */
const REST_MS = 120;

/** What in a root of a piece left out of the page is watched for a change that may make it larger. */
const WATCHED_CHANGES: MutationObserverInit = {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: ['class', 'src'],
};

/** What an element's style against a piece's boxes is worked out from. */
interface StyledFrom {
  readonly piece: PiecePageBoxes;
  readonly rank: number;
  readonly width: number | undefined;
  readonly height: number | undefined;
  readonly left: number;
  readonly top: number;
  readonly largest: number;
}

/**
 * The boxes worked out for the pieces and the blocks, kept for a later working out through the same
 * camera over the same ground to hand back for what has not moved.
 */
interface KeptBoxes {
  readonly camera: number;
  readonly ground: GroundSurface;
  readonly pieces: Map<string, KeptPieceBoxes>;
  readonly blocks: WeakMap<PickTarget, PiecePageBoxes | null>;
}

/**
 * How much larger than life what is told about a piece may be drawn while the table's camera
 * follows a piece about, standing near the pieces round it.
 */
const FOLLOWING_LARGEST_SCALE = 1.25;

/**
 * Puts the elements of the screen over a table drawn on a canvas where the pieces they go with are
 * drawn, in the frame after the camera or the pieces move, by writing their styles rather than
 * through change detection.
 *
 * The element put against a whole piece is its root, put on the page; it is drawn over the root of
 * a piece drawn further off. Every other element of a piece lies in that root and is put against it.
 * A piece may have a second root raised over every piece's, for controls no other piece is to cover.
 * An element whose piece or part is not drawn is hidden, as is all of the piece the table's camera
 * follows from behind. What is neither seen nor pressed is put once the view rests (see {@link HudAnchor.inert}), and
 * what is only pressed waits for a hand turning the table to let go (see {@link hold}).
 *
 * What lies within the roots of a piece is left out of the page while all of it lies far off the
 * view and nothing in it has the focus: the page neither lays it out nor paints it, nor looks through
 * it for what the pointer is over. How far its elements reach past the piece is read while the page
 * lays them out, and read again once something within them changes or a font comes in.
 */
@Injectable({ providedIn: 'root' })
export class HudFrameService {
  private readonly camera = inject(TableCameraService);
  private readonly eyes = inject(TableEyeService);
  private readonly pieces = inject(TablePiecesService);
  private readonly pick = inject(TablePickService);
  private readonly scene = inject(Table3dService);
  private readonly surfaces = inject(TableSurfaceService);
  private readonly standing = inject(StandingGroundService);
  private readonly tabletop = inject(TabletopService);
  private readonly selection = inject(SelectionSignalService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly placed = new Map<HTMLElement, Placed>();
  /** How many elements each piece has but its roots, and how many of them are inert, and seen nothing of at all. */
  private readonly within = new Map<string, { all: number; inert: number; unseen: number }>();
  /** Whether a hand has hold of the table (see {@link hold}). */
  private isHeld = false;
  /** The roots left out of the page, each with the piece it is of. */
  private readonly farRoots = new Map<Node, string>();
  /** The pieces left out of the page that something within has changed in since they were read. */
  private readonly changedFar = new Set<string>();
  private watching: MutationObserver | null = null;
  /** Watches how large the elements laid on a face at their own size are; null in a browser that cannot. */
  private readonly ownSizes =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => this.noteOwnSizes(entries));
  private following: EffectRef | null = null;
  private frame: number | null = null;
  private resting: ReturnType<typeof setTimeout> | null = null;
  private movedAt = 0;
  private kept: KeptBoxes | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopFollowing();
      this.ownSizes?.disconnect();
    });
  }

  /**
   * Puts an element against a piece from now on. Hands back the way to stop. An element not put
   * anywhere yet is hidden until it is, rather than shown for a frame where it was laid out.
   */
  place(element: HTMLElement, anchor: HudAnchor): () => void {
    if (!element.style.transform) element.style.visibility = 'hidden';
    const placed: Placed = { anchor, written: null, styledFrom: null, laidSize: null, ownSize: null };
    const before = this.placed.get(element);
    if (before) this.count(before.anchor, -1);
    this.count(anchor, 1);
    this.placed.set(element, placed);
    if (anchor.place === 'face') this.ownSizes?.observe(element, { box: 'border-box' });
    else this.ownSizes?.unobserve(element);
    this.follow();
    this.writeSoon();
    return () => {
      if (this.placed.get(element) !== placed) return;
      this.placed.delete(element);
      this.count(anchor, -1);
      this.ownSizes?.unobserve(element);
      if (this.farRoots.delete(element)) element.style.contentVisibility = '';
      if (this.placed.size === 0) this.stopFollowing();
    };
  }

  /** Counts an element in among those of its piece, or out again. */
  private count(anchor: HudAnchor, by: 1 | -1): void {
    if (isRoot(anchor)) return;
    const { all, inert, unseen } = this.within.get(anchor.owner) ?? { all: 0, inert: 0, unseen: 0 };
    if (all + by < 1) this.within.delete(anchor.owner);
    else
      this.within.set(anchor.owner, {
        all: all + by,
        inert: inert + (anchor.inert ? by : 0),
        unseen: unseen + (anchor.inert || anchor.unseen ? by : 0),
      });
  }

  /**
   * Whether what a piece has on the screen may wait for the view to rest, its roots holding nothing else: as nothing of
   * it is seen or pressed, or, while a hand has hold of the table, as nothing of it is seen. What is selected is drawn
   * an outline round its root, and goes with every picture.
   */
  private isInert(owner: string): boolean {
    const held = this.within.get(owner);
    if (held === undefined || (this.isHeld ? held.unseen : held.inert) !== held.all) return false;
    return !untracked(this.selection.selectedObjects).has(owner);
  }

  /**
   * Has what is only pressed stay where it is from now on, as a hand turns or slides the table and presses nothing else
   * till it lets go (see {@link HudAnchor.unseen}). It is put where it goes all the same whenever the view rests.
   */
  hold(): void {
    this.isHeld = true;
  }

  /** Puts what stayed where it was for a hand on the table where it goes, at once, for the next press to reach it there. */
  letGo(): void {
    if (!this.isHeld) return;
    this.isHeld = false;
    if (this.resting === null && this.frame === null) return;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.writeMoving();
  }

  /**
   * Where every piece drawn on the table, and every block something is put against, shows on the
   * page now, or null before the camera is set. The other blocks, which a table of a great many
   * has, are left out, and so are those with nothing but inert elements where they are not asked for.
   */
  boxesNow(withInert = true): Map<string, PiecePageBoxes> | null {
    const scene = this.camera.sceneMatrix();
    const view = this.camera.view;
    const layout = this.camera.layout;
    if (!scene || !view || !layout) return null;
    const eye = eyeAxesOf(tableEyeMatrix(view, layout));
    const ground = untracked(this.standing.surface);
    const groundAt = ground.isFlat ? undefined : (x: number, y: number) => this.standing.heightPxAt(x, y);
    const kept = this.keptFor(untracked(this.camera.version), ground);
    const sprites = untracked(this.pieces.sprites);
    const boxes = piecePageBoxes(sprites, untracked(this.pieces.coins), scene, eye, groundAt, kept.pieces);
    const owners = new Set<string>();
    for (const { anchor } of this.placed.values()) {
      if (!boxes.has(anchor.owner) && (withInert || !this.isInert(anchor.owner))) owners.add(anchor.owner);
    }
    const blocks = blockPageBoxes(this.pick.targetsOf(owners), scene, eye, groundAt, kept.blocks);
    for (const [id, block] of blocks) boxes.set(id, block);
    return boxes;
  }

  /** The boxes kept for this version of the camera and this ground, kept afresh once either is another. */
  private keptFor(camera: number, ground: GroundSurface): KeptBoxes {
    const kept = this.kept;
    if (kept && kept.camera === camera && kept.ground === ground) return kept;
    return (this.kept = { camera, ground, pieces: new Map(), blocks: new WeakMap() });
  }

  /** Puts every element where it goes now, rather than in the next frame. */
  writeNow(): void {
    this.dropFrame();
    this.write(true);
  }

  /**
   * Writes again whenever the camera, the pieces or the blocks move. Started by the first element
   * put, which may be put from within an effect, out of which an effect cannot be made.
   */
  private follow(): void {
    if (this.following) return;
    this.following = untracked(() =>
      effect(
        () => {
          this.camera.version();
          this.scene.world();
          untracked(() => this.writeSoon());
        },
        { injector: this.injector }
      )
    );
  }

  /** Stops writing once nothing is put against a piece, and forgets what was left out of the page. */
  private stopFollowing(): void {
    this.dropFrame();
    this.following?.destroy();
    this.following = null;
    this.watching?.disconnect();
    this.watching = null;
    this.document.fonts?.removeEventListener('loadingdone', this.fontsCameIn);
    this.farRoots.clear();
    this.changedFar.clear();
  }

  /**
   * Takes in how large elements laid on a face at their own size are now, and has them laid on it anew. Read here, where the
   * page has just been laid out; to read it as they are written, each time the table turns, has the page laid out once more.
   */
  private noteOwnSizes(entries: readonly ResizeObserverEntry[]): void {
    for (const { target } of entries) {
      const placed = this.placed.get(target as HTMLElement);
      if (!placed) continue;
      const size = laidSizeOf(target as HTMLElement);
      if (placed.ownSize?.width === size.width && placed.ownSize.height === size.height) continue;
      placed.ownSize = size;
      this.writeSoon();
    }
  }

  /** How large an element laid on a face at its own size is: as last taken in, or read now where nothing tells of it. */
  private ownSizeOf(element: HTMLElement, placed: Placed): LaidSize {
    if (!this.ownSizes) return laidSizeOf(element);
    return (placed.ownSize ??= laidSizeOf(element));
  }

  /** Has every piece left out of the page read again, as a font come in may make its elements larger. */
  private readonly fontsCameIn = () => {
    for (const owner of this.farRoots.values()) this.changedFar.add(owner);
    this.writeSoon();
  };

  /** Watches the roots left out of the page for a change within them, from the first one left out. */
  private watcher(): MutationObserver {
    if (this.watching) return this.watching;
    this.document.fonts?.addEventListener('loadingdone', this.fontsCameIn);
    return (this.watching = new MutationObserver((records) => this.noteChanges(records)));
  }

  /** Has the pieces left out of the page that something within has changed in read again. */
  private noteChanges(records: readonly MutationRecord[]): void {
    let noted = false;
    for (const record of records) {
      for (let node: Node | null = record.target; node; node = node.parentNode) {
        const owner = this.farRoots.get(node);
        if (owner === undefined) continue;
        this.changedFar.add(owner);
        noted = true;
        break;
      }
    }
    if (noted) this.writeSoon();
  }

  /** Gives up the frame the next writing waits for, and the rest the inert elements wait for. */
  private dropFrame(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    if (this.resting !== null) clearTimeout(this.resting);
    this.frame = this.resting = null;
  }

  private writeSoon(): void {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.writeMoving();
    });
  }

  /** Puts the elements that go with every picture where they go, and the rest of them once nothing has moved for a while. */
  private writeMoving(): void {
    this.movedAt = performance.now();
    if (this.write(false)) this.restSoon(REST_MS);
  }

  /** Puts the inert elements where they go once nothing has moved for a while. */
  private restSoon(ms: number): void {
    this.resting ??= setTimeout(() => {
      this.resting = null;
      const left = this.movedAt + REST_MS - performance.now();
      if (left > 0) this.restSoon(left);
      else this.write(true);
    }, ms);
  }

  /** Puts the elements where they go, the inert ones with them or not; whether any was left where it is. */
  private write(withInert: boolean): boolean {
    const boxes = this.boxesNow(withInert);
    if (!boxes) return false;
    const isLeft = withInert ? () => false : ({ owner }: HudAnchor) => this.isInert(owner);
    let isAnyLeft = false;
    const ranks = drawnRanks(boxes);
    const layout = this.camera.layout;
    const origin = layout ?? { left: 0, top: 0 };
    const followed = this.eyes.followed()?.owner;
    const largest = this.camera.view?.perspectivePx ? FOLLOWING_LARGEST_SCALE : Infinity;
    const aims = new Map<HTMLElement, Aim>();
    for (const [element, placed] of this.placed) {
      if (placed.anchor.at || placed.anchor.lay) aims.set(element, this.aimOf(placed.anchor, largest));
    }
    const far = layout ? this.farOff(boxes, aims, layout, followed, largest, isLeft) : new Map<string, HTMLElement[]>();
    this.leaveOut(far, isLeft);
    const sizes = new Map<HTMLElement, LaidSize>();
    for (const [element, placed] of this.placed) {
      if (placed.anchor.place === 'face' && !isLeft(placed.anchor) && !leftOut(element, placed.anchor, far))
        sizes.set(element, this.ownSizeOf(element, placed));
    }
    for (const [element, placed] of this.placed) {
      if (isLeft(placed.anchor)) {
        isAnyLeft = true;
        continue;
      }
      if (leftOut(element, placed.anchor, far)) continue;
      const piece = placed.anchor.owner === followed ? undefined : boxes.get(placed.anchor.owner);
      const at = placed.anchor.at;
      const lay = placed.anchor.lay;
      let style: HudStyle | null;
      if (piece && !lay && !at) {
        const size = sizes.get(element);
        const from: StyledFrom = {
          piece,
          rank: (ranks.get(placed.anchor.owner) ?? 0) + (placed.anchor.raised ? ranks.size : 0),
          width: size?.width,
          height: size?.height,
          left: origin.left,
          top: origin.top,
          largest,
        };
        if (placed.styledFrom && sameStyledFrom(placed.styledFrom, from)) continue;
        placed.styledFrom = from;
        style = styleOf(placed.anchor, piece, from.rank, size, origin, largest);
      } else {
        placed.styledFrom = null;
        const aim = aims.get(element);
        style =
          !piece || !aim
            ? null
            : lay
              ? laidOn(lay, aim.corners ?? [], piece)
              : at && placed.anchor.reach
                ? aim.point && aim.end && laidBetween(aim.point, aim.end, piece)
                : aim.point && centredOn(aim.point, piece, aim.scale);
      }
      const written = style ? JSON.stringify(style) : '';
      if (written === placed.written) continue;
      placed.written = written;
      element.style.visibility = style ? '' : 'hidden';
      if (!style) continue;
      element.style.transform = style.transform;
      if (style.width !== null) element.style.width = style.width;
      if (style.height !== null) element.style.height = style.height;
      element.style.zIndex = style.zIndex;
      if (style.clipPath !== undefined || element.dataset['hudClipped'] !== undefined) {
        element.style.clipPath = style.clipPath ?? '';
        if (style.clipPath !== undefined) element.dataset['hudClipped'] = '';
        else delete element.dataset['hudClipped'];
      }
    }
    return isAnyLeft;
  }

  /** Where on the page the points an element put on a point or laid on a rectangle is put by are drawn. */
  private aimOf(anchor: HudAnchor, largest: number): Aim {
    const { at, reach, lay } = anchor;
    if (lay) {
      const corners = lay.corners.map((corner) => this.surfaces.pageOf(lay.surface, corner.x, corner.y, lay.height));
      return { point: null, scale: null, end: null, corners };
    }
    const point = at ? this.surfaces.pageOf(at.surface, at.x, at.y, at.height) : null;
    const beside = at && anchor.scaled ? this.surfaces.pageOf(at.surface, at.x + 1, at.y, at.height) : null;
    const scale = point && beside ? Math.min(largest, Math.hypot(beside.x - point.x, beside.y - point.y)) : null;
    const end = point && reach ? this.surfaces.pageOf(reach.surface, reach.x, reach.y, reach.height) : null;
    return { point, scale, end, corners: null };
  }

  /**
   * The pieces all of which lies far off the view now, each with its roots: by its box, the points its
   * elements are put on, and the boxes its elements reaching past it are drawn over, at the sizes they
   * were last laid out at, read again where the page lays them out now or something within them has
   * changed since. Those left where they are for now are not told of.
   */
  private farOff(
    boxes: ReadonlyMap<string, PiecePageBoxes>,
    aims: ReadonlyMap<HTMLElement, Aim>,
    view: PageBox,
    followed: string | undefined,
    largest: number,
    isLeft: (anchor: HudAnchor) => boolean
  ): Map<string, HTMLElement[]> {
    const groups = new Map<string, { roots: HTMLElement[]; members: [HTMLElement, Placed][] }>();
    for (const [element, placed] of this.placed) {
      if (isLeft(placed.anchor)) continue;
      const owner = placed.anchor.owner;
      let group = groups.get(owner);
      if (!group) groups.set(owner, (group = { roots: [], members: [] }));
      if (isRoot(placed.anchor)) group.roots.push(element);
      else group.members.push([element, placed]);
    }
    const focused = this.document.activeElement;
    const far = new Map<string, HTMLElement[]>();
    for (const [owner, { roots, members }] of groups) {
      const piece = owner === followed ? undefined : boxes.get(owner);
      if (!piece || roots.length === 0) continue;
      if (focused && roots.some((root) => root.contains(focused))) continue;
      const points = members.flatMap(([element]) => pointsOf(aims.get(element)));
      if (!lyingFarOff(piece.whole, points, view)) continue;
      const readAgain = this.changedFar.has(owner) || roots.some((root) => !this.farRoots.has(root));
      for (const [element, placed] of members) {
        if (!reachesPast(placed.anchor)) continue;
        if (readAgain || !placed.laidSize) placed.laidSize = laidSizeOf(element);
        const box = reachedBox(placed.anchor, piece, aims.get(element), placed.laidSize, largest);
        if (box) points.push({ x: box.left, y: box.top }, { x: box.left + box.width, y: box.top + box.height });
      }
      if (lyingFarOff(piece.whole, points, view)) far.set(owner, roots);
    }
    for (const owner of this.changedFar) if (!isLeft({ owner })) this.changedFar.delete(owner);
    return far;
  }

  /**
   * Leaves out of the page what lies within the roots of the pieces far off, and brings back the rest but those left as
   * they are.
   */
  private leaveOut(far: ReadonlyMap<string, readonly HTMLElement[]>, isLeft: (anchor: HudAnchor) => boolean): void {
    for (const [root, owner] of this.farRoots) {
      if (far.get(owner)?.includes(root as HTMLElement)) continue;
      const placed = this.placed.get(root as HTMLElement);
      if (placed && isLeft(placed.anchor)) continue;
      (root as HTMLElement).style.contentVisibility = '';
      this.farRoots.delete(root);
    }
    for (const [owner, roots] of far) {
      for (const root of roots) {
        if (this.farRoots.has(root)) continue;
        root.style.contentVisibility = 'hidden';
        this.farRoots.set(root, owner);
        this.watcher().observe(root, WATCHED_CHANGES);
      }
    }
  }
}

/** Reads how large the page lays an element out, which has the page laid out first where anything was written since. */
function laidSizeOf(element: HTMLElement): LaidSize {
  return { width: element.offsetWidth, height: element.offsetHeight };
}

/** Whether an element is put against a whole piece, as a root of it. */
function isRoot(anchor: HudAnchor): boolean {
  return anchor.part === undefined && !anchor.at && !anchor.lay;
}

/** Whether an element lies within a root of its piece that is left out of the page now. */
function leftOut(element: HTMLElement, anchor: HudAnchor, far: ReadonlyMap<string, readonly HTMLElement[]>): boolean {
  const roots = far.get(anchor.owner);
  return !!roots && !isRoot(anchor) && roots.some((root) => root.contains(element));
}

/** The points of the page an element is put on or laid on. */
function pointsOf(aim: Aim | undefined): PagePoint[] {
  if (!aim) return [];
  return [aim.point, aim.end, ...(aim.corners ?? [])].filter((point): point is PagePoint => point !== null);
}

/**
 * Whether an element may reach past its piece's box by as much as it is large, being put by a point
 * rather than laid on the piece: hung over or under a part, or put on a point, a corner or an edge.
 */
function reachesPast(anchor: HudAnchor): boolean {
  if (anchor.lay || anchor.reach) return false;
  if (anchor.at || anchor.corner !== undefined || anchor.edge !== undefined) return true;
  return anchor.part !== undefined && (anchor.place === 'above' || anchor.place === 'below');
}

/**
 * The box of the page an element reaching past its piece's box is drawn over, at a size it is laid
 * out at, by the point it is put by; null for one not drawn.
 */
function reachedBox(
  anchor: HudAnchor,
  piece: PiecePageBoxes,
  aim: Aim | undefined,
  size: LaidSize,
  largest: number
): PageBox | null {
  if (anchor.at) return aim?.point ? boxCentredOn(aim.point, size, aim.scale ?? 1) : null;
  const part = anchor.part === undefined ? undefined : piece.parts.get(anchor.part);
  if (!part) return null;
  if (anchor.corner !== undefined || anchor.edge !== undefined) {
    const point = pointOfPart(anchor, part);
    return point ? boxCentredOn(point, size, 1) : null;
  }
  const hung = hangingPoint(anchor, piece, part);
  const scale = Math.min(largest, part.scale);
  const width = size.width * scale;
  const height = size.height * scale;
  return { left: hung.x - width / 2, top: anchor.place === 'above' ? hung.y - height : hung.y, width, height };
}

/** The box of the page an element of a size, drawn at a scale, covers with its middle on a point. */
function boxCentredOn(point: PagePoint, size: LaidSize, scale: number): PageBox {
  const width = size.width * scale;
  const height = size.height * scale;
  return { left: point.x - width / 2, top: point.y - height / 2, width, height };
}

/** The point of the page on a corner of a part, or on the middle of an edge of it, an element is put on. */
function pointOfPart(anchor: HudAnchor, part: PagePart): PagePoint | null {
  if (anchor.corner !== undefined) return part.corners?.[anchor.corner] ?? null;
  if (anchor.edge === undefined || !part.corners) return null;
  const [from, to] = EDGE_CORNERS[anchor.edge].map((corner) => part.corners![corner]);
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}

/**
 * The point of the page an element hung over or under a part hangs from by the middle of its edge:
 * the middle of the part's top, or of its foot, or of the foot of the outline it is to clear where that
 * reaches lower.
 */
function hangingPoint(anchor: HudAnchor, piece: PiecePageBoxes, part: PagePart): PagePoint {
  const clearsPart = anchor.place === 'below' && anchor.clears ? piece.parts.get(anchor.clears.part) : undefined;
  const cleared = clearsPart && anchor.clears ? partOutlineBox(clearsPart, anchor.clears.points) : null;
  const x = cleared ? cleared.left + cleared.width / 2 : part.left + part.width / 2;
  if (anchor.place === 'above') return { x, y: part.top };
  return { x, y: Math.max(part.top + part.height, cleared ? cleared.top + cleared.height : -Infinity) };
}

/** Whether an element's style is worked out from the very same as before. */
function sameStyledFrom(a: StyledFrom, b: StyledFrom): boolean {
  return (
    a.piece === b.piece &&
    a.rank === b.rank &&
    a.width === b.width &&
    a.height === b.height &&
    a.left === b.left &&
    a.top === b.top &&
    a.largest === b.largest
  );
}

/**
 * The style an element is put with; a size of null leaves the element's own size alone. An element
 * put over a part drawn smaller than its box is cut to the outline of where the part is drawn.
 */
interface HudStyle {
  readonly transform: string;
  readonly width: string | null;
  readonly height: string | null;
  readonly zIndex: string;
  readonly clipPath?: string;
}

/** The CSS that cuts an element laid over a box to an outline of the page, as a polygon within the box. */
function outlineClip(outline: readonly { x: number; y: number }[], box: PageBox): string {
  return `polygon(${outline.map((point) => `${px(point.x - box.left)} ${px(point.y - box.top)}`).join(', ')})`;
}

function px(value: number): string {
  return `${Math.round(value * 100) / 100}px`;
}

/**
 * The style that puts an element's middle on a point of the page, within the root of a piece drawn
 * in these boxes, and draws it at a scale where one is given.
 */
function centredOn(point: { x: number; y: number }, piece: PiecePageBoxes, scale: number | null = null): HudStyle {
  const scaled = scale === null ? '' : ` scale(${Math.round(scale * 1000) / 1000})`;
  return {
    transform: `translate(${px(point.x - piece.whole.left)}, ${px(point.y - piece.whole.top)})${scaled} translate(-50%, -50%)`,
    width: null,
    height: null,
    zIndex: '',
  };
}

/**
 * The style that lays an element on a rectangle lying on a face, within the root of a piece drawn in
 * these boxes, its own box drawn onto where the rectangle's corners are drawn; none where a corner is
 * not drawn.
 */
function laidOn(lay: HudLay, corners: readonly (PagePoint | null)[], piece: PiecePageBoxes): HudStyle | null {
  if (corners.length !== 4 || corners.some((corner) => corner === null)) return null;
  const [a, b, c, d] = corners.map((corner) => ({ x: corner!.x - piece.whole.left, y: corner!.y - piece.whole.top }));
  const matrix = quadMatrix(lay.width, lay.depth, [a, b, c, d]);
  if (!matrix) return null;
  return {
    transform: `matrix3d(${matrix.map((value) => Math.round(value * 1e6) / 1e6).join(', ')})`,
    width: px(lay.width),
    height: px(lay.depth),
    zIndex: '',
  };
}

/**
 * The style that lays an element as a line from one point of the page to another, within the root of a
 * piece drawn in these boxes: its top left on the first, turned so that its height runs to the second.
 */
function laidBetween(from: { x: number; y: number }, to: { x: number; y: number }, piece: PiecePageBoxes): HudStyle {
  const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI - 90;
  return {
    transform: `translate(${px(from.x - piece.whole.left)}, ${px(from.y - piece.whole.top)}) rotate(${Math.round(turn * 100) / 100}deg)`,
    width: null,
    height: px(Math.hypot(to.x - from.x, to.y - from.y)),
    zIndex: '',
  };
}

/**
 * The style that puts an element of a size against a piece drawn in these boxes, the root of a piece
 * within the screen that lies over the table from the origin given, on the page.
 */
function styleOf(
  anchor: HudAnchor,
  piece: PiecePageBoxes,
  rank: number,
  size: LaidSize | undefined,
  origin: { left: number; top: number },
  largest = Infinity
): HudStyle | null {
  const whole = piece.whole;
  if (anchor.part === undefined) {
    return {
      transform: `translate(${px(whole.left - origin.left)}, ${px(whole.top - origin.top)})`,
      width: px(whole.width),
      height: px(whole.height),
      zIndex: String(rank),
    };
  }
  const part = piece.parts.get(anchor.part);
  if (!part) return null;
  if (anchor.corner !== undefined || anchor.edge !== undefined) {
    const point = pointOfPart(anchor, part);
    return point ? centredOn(point, piece) : null;
  }
  const within: PageBox = { ...part, left: part.left - whole.left, top: part.top - whole.top };
  const place = anchor.place ?? 'box';
  if (place === 'box') {
    return {
      transform: `translate(${px(within.left)}, ${px(within.top)})`,
      width: px(within.width),
      height: px(within.height),
      zIndex: '',
      ...(part.outline ? { clipPath: outlineClip(part.outline, part) } : {}),
    };
  }
  if (place === 'face' || place === 'cover') {
    const laid = place === 'cover' ? part.size : size;
    if (!part.corners || !laid) return null;
    const [a, b, c, d] = part.corners.map((corner) => ({ x: corner.x - whole.left, y: corner.y - whole.top }));
    const matrix = quadMatrix(laid.width, laid.height, [a, b, c, d]);
    if (!matrix) return null;
    return {
      transform: `matrix3d(${matrix.map((value) => Math.round(value * 1e6) / 1e6).join(', ')})`,
      width: place === 'cover' ? px(laid.width) : null,
      height: place === 'cover' ? px(laid.height) : null,
      zIndex: '',
    };
  }
  const hung = hangingPoint(anchor, piece, part);
  const shift = place === 'above' ? '-100%' : '0';
  return {
    transform: `translate(${px(hung.x - whole.left)}, ${px(hung.y - whole.top)}) scale(${Math.round(Math.min(largest, part.scale) * 1000) / 1000}) translate(-50%, ${shift})`,
    width: null,
    height: null,
    zIndex: '',
  };
}

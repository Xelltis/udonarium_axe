import { cornerToward } from '@axe/domain/tabletop/cell-sides';
import { cutTo, isWithin, lineWithin } from '@axe/domain/tabletop/convex-outline';
import { GROUND_SAMPLES_PER_CELL } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { type GroundSurface, steppedHeightAt, TOLD_CELLS } from '@axe/domain/tabletop/ground/ground-surface';
import {
  FLOOR_FACES,
  GROUND_TREADS_PER_CELL,
  type GroundFace,
  heightAcross,
  type TreadCorners,
} from '@axe/domain/tabletop/ground/ground-treads';
import { HEX_CUT_OVERLAP_PX } from '@axe/domain/tabletop/hex-geometry';

/** A point of the board, in table pixels. */
interface Point {
  readonly x: number;
  readonly y: number;
}

interface Box extends Point {
  readonly width: number;
  readonly height: number;
}

/**
 * What of levelled ground is drawn as its own stuff rather than as the board: the upright faces it drops by, and the
 * tops of what is dressed, as the treads of a stair. Its points in table pixels, three to a point, which way each
 * looks, where its picture lies there, in cells along and up, or across the board for a top, two to a point, how light
 * it is there, out of one, and the triangles between them, wound for each to be seen from outside.
 */
export interface GroundFaceMesh {
  readonly face: GroundFace;
  readonly points: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly tones: Float32Array;
  readonly triangles: Uint32Array;
}

/**
 * A tread or a run of them as it lies, seen from above: its corners in table pixels, how high it is in cells, and what
 * it is made of.
 */
export interface StepTop {
  readonly corners: readonly Point[];
  readonly height: number;
  readonly face: GroundFace;
  readonly dressed: boolean;
  /** Whether it leans, as a part of a slope. */
  readonly sloped: boolean;
}

/**
 * A drop seen from above: the line it stands along, left to right from below it, and the heights of its top and its
 * foot, in cells.
 */
export interface StepEdge {
  readonly from: Point;
  readonly to: Point;
  readonly top: number;
  readonly foot: number;
  /** Whether it is but a riser of a stair, from one step of it to the next. */
  readonly isRiser: boolean;
}

/** Levelled ground as meshes: the board's own shape over it, as `GroundMesh` tells it, and the faces besides. */
export interface SteppedMesh {
  readonly points: Float32Array;
  readonly uvs: Float32Array;
  /** Every top of the ground, for what is laid over the floor. */
  readonly triangles: Uint32Array;
  /** The tops that wear the board's picture, all but those of what is dressed. */
  readonly bare: Uint32Array;
  /** How light each point is, out of one: darker at the foot of a drop. */
  readonly shade: Float32Array;
  /** Which way the ground looks at each point, three to a point, for a slope to be told from level ground by its light. */
  readonly normals: Float32Array;
  readonly faces: readonly GroundFaceMesh[];
  readonly tops: readonly StepTop[];
  readonly edges: readonly StepEdge[];
}

/** Levelled ground as it is drawn from straight above: its tops and its drops, with nothing for the table to raise. */
export type SteppedPlan = Pick<SteppedMesh, 'tops' | 'edges'>;

/** How much darker ground is at the foot of a drop, and how high a drop has to be for all of it, in cells. */
const FOOT_SHADE = 0.42;
const FOOT_CELLS = 0.9;
/** How light a face is at its foot and at its top, and how far up it the dark of the foot reaches, in cells. */
const FACE_FOOT = 0.58;
const FACE_TOP = 1;
const FACE_RISE_CELLS = 0.5;
/** How light the top of a step is at its edge, in its middle and at its back, and how light what rises between two steps is. */
const STEP_EDGE = 1.22;
const STEP_TOP = 1.02;
const STEP_BACK = 0.7;
const STEP_RISER = 0.55;
/**
 * Where in the picture of its stuff a step of a stair lies, in cells of it: the course its top wears, from its back to
 * its edge, and the one it rises by, from its foot. So each step is a row of stones, or a board, of its own. The boards
 * stand upright in their picture, and are laid across the stair by reading it turned.
 */
const STEP_COURSES: Readonly<
  Record<
    GroundFace,
    { readonly top: readonly [number, number]; readonly rise: readonly [number, number]; readonly isTurned?: true }
  >
> = {
  rock: { top: [0.1, 0.35], rise: [0.75, 1] },
  earth: { top: [0.1, 0.35], rise: [0.75, 1] },
  masonry: { top: [0.28, 0.49], rise: [1.06, 1.29] },
  rampart: { top: [0.02, 0.48], rise: [1.02, 1.48] },
  timber: { top: [0.01, 0.24], rise: [0.51, 0.74], isTurned: true },
  concrete: { top: [0.05, 0.45], rise: [1.05, 1.45] },
  ice: { top: [0.1, 0.35], rise: [0.75, 1] },
  plating: { top: [0.06, 0.4], rise: [1.6, 1.94] },
  underfloor: { top: [1.95, 2], rise: [1.75, 2] },
  footing: { top: [0.02, 0.48], rise: [1.02, 1.48] },
  mossy: { top: [0.28, 0.49], rise: [1.06, 1.29] },
};
/**
 * The stuffs whose pictures hang from the top of a drop, as the posts under a floor do, rather than standing up from
 * the board.
 */
const HUNG_FACES: ReadonlySet<GroundFace> = new Set(['underfloor']);
/** How far round a step the next one up or down is looked for, in treads, to tell which way the stair climbs. */
const CLIMB_REACH = 6;
/** Two heights this near, in cells, are one. */
const LEVEL_CELLS = 1e-4;

/**
 * What a place of the board is, as the mesh sees it: a tread, lying flat or leaning in a slope, or ground as its
 * samples have it.
 */
interface Patch {
  readonly height: number | null;
  readonly face: GroundFace;
  readonly dressed: boolean;
  /** Where a tread of a slope lies, by its place among the treads, and how high its corners stand. */
  readonly slope?: { readonly a: number; readonly b: number; readonly corners: TreadCorners };
}

const BARE: Patch = { height: null, face: 'rock', dressed: false };

function patchOf(ground: GroundSurface, a: number, b: number): Patch {
  const tread = ground.treads?.at(a, b);
  if (!tread) return BARE;
  const { height, face, dressed } = tread;
  const corners = tread.sloped ? ground.treads!.cornersAt(a, b) : null;
  return corners ? { height, face, dressed, slope: { a, b, corners } } : { height, face, dressed };
}

/** Whether a patch is of a stair or of a slope. */
function isFlight({ dressed, slope }: Patch): boolean {
  return dressed || !!slope;
}

/** Whether two patches lie flat alike, in the same stuff. */
function isAlike(one: Patch, other: Patch): boolean {
  if (one.slope || other.slope) return false;
  return one.height === other.height && one.face === other.face && one.dressed === other.dressed;
}

/** What lies flat at a height in the stuff of a patch. */
function levelled({ face, dressed }: Patch, height: number): Patch {
  return { height, face, dressed };
}

/** What gathers the points and the triangles of a face's stuff. */
class FaceMaker {
  private readonly points: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly tones: number[] = [];
  private readonly triangles: number[] = [];

  /** Lays a flat polygon, its corners in turn; the first, second and third say which way round it is to be wound. */
  lay(
    corners: readonly (readonly [x: number, y: number, z: number])[],
    normal: readonly [number, number, number],
    uvs: readonly (readonly [number, number])[],
    tones: readonly number[]
  ): void {
    const first = this.points.length / 3;
    corners.forEach((corner, at) => {
      this.points.push(...corner);
      this.normals.push(...normal);
      this.uvs.push(...uvs[at]);
      this.tones.push(tones[at]);
    });
    for (let k = 1; k < corners.length - 1; k++) this.triangles.push(first, first + k, first + k + 1);
  }

  made(face: GroundFace): GroundFaceMesh {
    return {
      face,
      points: new Float32Array(this.points),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      tones: new Float32Array(this.tones),
      triangles: new Uint32Array(this.triangles),
    };
  }
}

/**
 * The board over ground some of which is levelled, a cell at a time: a square board as one box, a hex one by the
 * outlines of its cells. Each quarter of a cell lies flat where it is a tread and follows the samples elsewhere, and
 * where two side by side do not meet the ground drops sheer between them, as it does from a tread at the edge of the
 * board. The notches a line drawn aslant over the treads leaves are cut across, for the edge to run on as one.
 */
export function steppedGroundMesh(...of: SteppedGround): SteppedMesh {
  const made = blocksOf('mesh', ...of);
  return made.length === 1 ? made[0] : joined(made);
}

/**
 * The same ground for a map drawn from straight above, over and over as a hand shapes it: the tops and the drops alone,
 * those of one height side by side as one, which is laid many times sooner than the mesh.
 */
export function steppedGroundPlan(...of: SteppedGround): SteppedPlan {
  const made = blocksOf('plan', ...of);
  return { tops: made.flatMap(({ tops }) => tops), edges: made.flatMap(({ edges }) => edges) };
}

/** Which block a place along the board lies in; whatever lies off it to its top or its left with the first there. */
function blockOfPx(blockPx: number): (at: number) => number {
  return (at) => Math.max(0, Math.floor(at / blockPx));
}

type SteppedGround = [hexes: readonly (readonly Point[])[] | null, box: Box, ground: GroundSurface, gridSize: number];
/** What levelled ground is laid for: to stand on the table, or to be drawn from straight above. */
type LaidFor = 'mesh' | 'plan';

/** Levelled ground laid block by block, those the ground is as it was in taken as they were laid before. */
function blocksOf(laidFor: LaidFor, ...[hexes, box, ground, gridSize]: SteppedGround): SteppedMesh[] {
  const blockPx = gridSize * BLOCK_CELLS;
  const blockAt = blockOfPx(blockPx);
  const { byBlock, told } = hexes ? hexBoardOf(hexes, gridSize) : NO_HEXES;
  const patches = new Map<HexShape, HexPatches>();
  const patchesOf = (shape: HexShape): HexPatches => {
    const held = patches.get(shape) ?? new HexPatches(shape, ground);
    patches.set(shape, held);
    return held;
  };
  const board = `${laidFor}|${box.x}|${box.y}|${box.width}|${box.height}|${gridSize}|${hexes ? 'hex' : 'square'}`;
  const made: SteppedMesh[] = [];
  for (let by = blockAt(box.y); by * blockPx < box.y + box.height; by++) {
    for (let bx = blockAt(box.x); bx * blockPx < box.x + box.width; bx++) {
      const shapedBy: string[] = [];
      for (const [dx, dy] of WITH_BESIDE) {
        shapedBy.push(ground.shapeTold?.(bx + dx, by + dy) ?? '', told.get(`${bx + dx},${by + dy}`) ?? '');
      }
      const lay = () => {
        const cornerOf = (block: number) => block * BLOCK_CELLS * GROUND_TREADS_PER_CELL - KEPT_ROUND;
        const maker = new SteppedMaker(laidFor, box, ground, gridSize, { a: cornerOf(bx), b: cornerOf(by) });
        if (hexes) maker.layHexes(byBlock.get(`${bx},${by}`) ?? [], patchesOf);
        else maker.laySquares(bx, by, blockPx);
        return maker.made();
      };
      made.push(ground.shapeTold ? blockKept(`${board}|${bx},${by}`, shapedBy, lay) : lay());
    }
  }
  return made;
}

/**
 * How many cells either way are laid as one, those the ground is told by, for ground shaped by hand to be laid anew
 * only where it changed.
 */
const BLOCK_CELLS = TOLD_CELLS;
/** A block and those round it, none of which any of it is shaped by lies beyond. */
const WITH_BESIDE = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy] as const));

/** How many treads round a block are kept once looked at, and how many come to a row of them. */
const KEPT_ROUND = 8;
const KEPT_ACROSS = BLOCK_CELLS * GROUND_TREADS_PER_CELL + KEPT_ROUND * 2;

interface BlockLaid {
  readonly shapedBy: readonly string[];
  readonly mesh: SteppedMesh;
}

/**
 * The blocks laid last, by the board and their place on it, each as the ground was of late: as it is, and as it was
 * before a hand began on it.
 */
const blocksLaid = new Map<string, BlockLaid[]>();
const MOST_BLOCKS = 1500;
const KEPT_OF_BLOCK = 3;

/** A block as it was laid before where the ground in it and round it is shaped as it was, and else laid anew. */
function blockKept(place: string, shapedBy: readonly string[], lay: () => SteppedMesh): SteppedMesh {
  const before = blocksLaid.get(place) ?? [];
  const same = before.find((one) => one.shapedBy.every((told, at) => told === shapedBy[at]));
  const now = same ?? { shapedBy, mesh: lay() };
  // Laid or looked at just now, it is the last to be let go of.
  blocksLaid.delete(place);
  blocksLaid.set(place, [now, ...before.filter((one) => one !== same)].slice(0, KEPT_OF_BLOCK));
  if (blocksLaid.size > MOST_BLOCKS) blocksLaid.delete(blocksLaid.keys().next().value!);
  return now.mesh;
}

/** Lists of numbers one after another as one. */
function floatsOf(lists: readonly Float32Array[]): Float32Array {
  const all = new Float32Array(lists.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const list of lists) {
    all.set(list, at);
    at += list.length;
  }
  return all;
}

/** The triangles of lists of points laid one after another as one, each told by the points as they are then counted. */
function trianglesOf(
  lists: readonly { readonly triangles: Uint32Array; readonly points: Float32Array }[]
): Uint32Array {
  const all = new Uint32Array(lists.reduce((sum, { triangles }) => sum + triangles.length, 0));
  let [at, first] = [0, 0];
  for (const { triangles, points } of lists) {
    for (const point of triangles) all[at++] = point + first;
    first += points.length / 3;
  }
  return all;
}

/** Levelled ground laid block by block as one. */
function joined(blocks: readonly SteppedMesh[]): SteppedMesh {
  const byFace = new Map<GroundFace, GroundFaceMesh[]>();
  for (const face of blocks.flatMap(({ faces }) => faces)) {
    const held = byFace.get(face.face);
    if (held) held.push(face);
    else byFace.set(face.face, [face]);
  }
  return {
    points: floatsOf(blocks.map(({ points }) => points)),
    uvs: floatsOf(blocks.map(({ uvs }) => uvs)),
    triangles: trianglesOf(blocks),
    bare: trianglesOf(blocks.map(({ bare, points }) => ({ triangles: bare, points }))),
    shade: floatsOf(blocks.map(({ shade }) => shade)),
    normals: floatsOf(blocks.map(({ normals }) => normals)),
    faces: [...byFace].map(([face, of]) => ({
      face,
      points: floatsOf(of.map(({ points }) => points)),
      normals: floatsOf(of.map(({ normals }) => normals)),
      uvs: floatsOf(of.map(({ uvs }) => uvs)),
      tones: floatsOf(of.map(({ tones }) => tones)),
      triangles: trianglesOf(of),
    })),
    tops: blocks.flatMap(({ tops }) => tops),
    edges: blocks.flatMap(({ edges }) => edges),
  };
}

class SteppedMaker {
  private readonly points: number[] = [];
  private readonly uvs: number[] = [];
  private readonly shade: number[] = [];
  private readonly normals: number[] = [];
  private readonly triangles: number[] = [];
  private readonly bare: number[] = [];
  private readonly faces = new Map<GroundFace, FaceMaker>();
  private readonly tops: StepTop[] = [];
  private readonly edges: StepEdge[] = [];
  /** The points of ground as its samples have it, shared by the squares that meet there. */
  private readonly shared = new Map<number, number>();
  /** The places looked at so far, row by row from the corner they are kept from: each is looked at for all that lie round it. */
  private readonly patches: (Patch | undefined)[] = [];
  /** Which way the stair climbs at the treads looked at so far, by the place of each: one lies in more than one cell. */
  private readonly climbs = new Map<number, Point | null>();
  private readonly between: (x: number, y: number) => number;
  private readonly step: number;

  /** The top a row of treads alike goes on in, as it is drawn from above. */
  private row: { corners: Point[]; readonly height: number; readonly face: GroundFace } | null = null;

  constructor(
    private readonly laidFor: LaidFor,
    private readonly box: Box,
    private readonly ground: GroundSurface,
    private readonly gridSize: number,
    /** The place the treads looked at are kept from: the corner of the block being laid, and what lies round it. */
    private readonly keptFrom: { readonly a: number; readonly b: number }
  ) {
    this.between = steppedHeightAt(ground.sampleAt, null);
    this.step = gridSize / GROUND_TREADS_PER_CELL;
  }

  made(): SteppedMesh {
    return {
      points: new Float32Array(this.points),
      uvs: new Float32Array(this.uvs),
      triangles: new Uint32Array(this.triangles),
      bare: new Uint32Array(this.bare),
      shade: new Float32Array(this.shade),
      normals: new Float32Array(this.normals),
      faces: [...this.faces].map(([face, maker]) => maker.made(face)),
      tops: this.tops,
      edges: this.edges,
    };
  }

  /** Lays what of a square board lies in one of its blocks. */
  laySquares(bx: number, by: number, blockPx: number): void {
    const { x, y, width, height } = this.box;
    const [right, foot] = [x + width, y + height];
    // Whatever lies off the board to its top or its left is laid with the first block there.
    const across = stops(bx > 0 ? Math.max(x, bx * blockPx) : x, Math.min(right, (bx + 1) * blockPx), this.step);
    const down = stops(by > 0 ? Math.max(y, by * blockPx) : y, Math.min(foot, (by + 1) * blockPx), this.step);
    for (let j = 0; j + 1 < down.length; j++) {
      for (let i = 0; i + 1 < across.length; i++) {
        this.laySquare(across[i], down[j], across[i + 1], down[j + 1], {
          right: across[i + 1] === right,
          foot: down[j + 1] === foot,
          left: across[i] === x,
          head: down[j] === y,
        });
      }
    }
  }

  layHexes(shapes: readonly HexShape[], patchesOf: (shape: HexShape) => HexPatches): void {
    for (const shape of shapes) {
      const cell = patchesOf(shape);
      this.layHex(cell);
      shape.outline.forEach((from, k) => {
        const other = shape.across[k];
        this.layHexEdge(cell, other && patchesOf(other), from, shape.outline[(k + 1) % shape.outline.length]);
      });
    }
  }

  /** What lies at a place of a square board, told by a point in it, in table pixels. */
  private patchAt(x: number, y: number): Patch {
    return this.patchOn(Math.floor(x / this.step), Math.floor(y / this.step));
  }

  private patchOn(a: number, b: number): Patch {
    const [i, j] = [a - this.keptFrom.a, b - this.keptFrom.b];
    if (i < 0 || j < 0 || i >= KEPT_ACROSS || j >= KEPT_ACROSS) return patchOf(this.ground, a, b);
    return (this.patches[j * KEPT_ACROSS + i] ??= patchOf(this.ground, a, b));
  }

  /** Whether a tread is one with all that lie round it: bare as they are, or lying as level, with nothing of any stair. */
  private isCalm(a: number, b: number, patch: Patch): boolean {
    if (patch.dressed || patch.slope) return false;
    for (let j = b - 1; j <= b + 1; j++) {
      for (let i = a - 1; i <= a + 1; i++) {
        const beside = this.patchOn(i, j);
        if (beside.height !== patch.height || beside.dressed || beside.slope) return false;
      }
    }
    return true;
  }

  /** Lays the top of a tread nothing rises or drops beside, for which there is nothing to work out. */
  private layCalm(corners: readonly Point[], patch: Patch): void {
    const { height } = patch;
    if (height === null) {
      this.layTop(corners, patch);
      return;
    }
    if (this.laidFor === 'plan') {
      this.layRow(corners, height, patch.face);
      return;
    }
    const { box, gridSize } = this;
    const first = this.points.length / 3;
    for (const { x, y } of corners) {
      this.points.push(x, y, height * gridSize);
      this.uvs.push((x - box.x) / box.width, 1 - (y - box.y) / box.height);
      this.shade.push(1);
      this.normals.push(0, 0, 1);
    }
    for (const list of [this.triangles, this.bare]) list.push(first, first + 1, first + 2, first, first + 2, first + 3);
    this.tops.push({ corners, height, face: patch.face, dressed: false, sloped: false });
  }

  /** Lays a cell of ground as its samples have it that is level all over and has nothing beside it that rises or drops. */
  private layLevel({ outline, middle }: HexShape): void {
    const { box, gridSize } = this;
    const height = this.between(middle.x / gridSize, middle.y / gridSize) * gridSize;
    const first = this.points.length / 3;
    for (const { x, y } of outline) {
      this.points.push(x, y, height);
      this.uvs.push((x - box.x) / box.width, 1 - (y - box.y) / box.height);
      this.shade.push(1);
      this.normals.push(0, 0, 1);
    }
    for (let k = 1; k < outline.length - 1; k++) {
      this.triangles.push(first, first + k, first + k + 1);
      this.bare.push(first, first + k, first + k + 1);
    }
  }

  /** Lays the top of a tread as it is drawn from above: as one with the tread to its left where that lies alike. */
  private layRow(corners: readonly Point[], height: number, face: GroundFace): void {
    const { row } = this;
    const goesOn = row?.height === height && row.face === face;
    if (goesOn && row.corners[1].x === corners[0].x && row.corners[1].y === corners[0].y) {
      row.corners = [row.corners[0], corners[1], corners[2], row.corners[3]];
      return;
    }
    const begun = { corners: [...corners], height, face, dressed: false, sloped: false };
    this.row = begun;
    this.tops.push(begun);
  }

  /** How high the ground of a patch stands at a point, in cells. */
  private heightOf(patch: Patch, x: number, y: number): number {
    const { slope } = patch;
    if (slope) return heightAcross(slope.corners, x / this.step - slope.a, y / this.step - slope.b);
    return patch.height ?? this.between(x / this.gridSize, y / this.gridSize);
  }

  /** A quarter of a cell of a square board, and the drops from it on each of its sides. */
  private laySquare(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    edge: { readonly left: boolean; readonly right: boolean; readonly head: boolean; readonly foot: boolean }
  ): void {
    const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    const patch = this.patchAt(middle.x, middle.y);
    const corners: Point[] = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const isRim = edge.left || edge.right || edge.head || edge.foot;
    const [a, b] = [Math.floor(middle.x / this.step), Math.floor(middle.y / this.step)];
    if (!isRim && this.isCalm(a, b, patch)) {
      this.layCalm(corners, patch);
      return;
    }
    const nearby = (dx: number, dy: number) => this.patchAt(middle.x + dx * this.step, middle.y + dy * this.step);
    const cut = patch.height !== null && !patch.dressed && !patch.slope ? this.cutCornerOf(patch.height, middle) : null;
    if (cut) {
      const [before, corner, after] = [corners[(cut.at + 3) % 4], corners[cut.at], corners[(cut.at + 1) % 4]];
      const opposite = corners[(cut.at + 2) % 4];
      this.layTop([opposite, before, after], patch);
      this.layTop([before, corner, after], levelled(patch, cut.height));
      this.layFace(after, before, patch, levelled(patch, cut.height));
    } else this.layTop(corners, patch);
    // The sides in turn: the way each looks, the corners it runs between as it is seen from outside, and the board's edge.
    const sides = [
      { dx: 0, dy: -1, from: 1, to: 0, isEdge: edge.head },
      { dx: 1, dy: 0, from: 2, to: 1, isEdge: edge.right },
      { dx: 0, dy: 1, from: 3, to: 2, isEdge: edge.foot },
      { dx: -1, dy: 0, from: 0, to: 3, isEdge: edge.left },
    ];
    for (const { dx, dy, from, to, isEdge } of sides) {
      if (cut && (from === cut.at || to === cut.at)) continue;
      this.layFace(corners[from], corners[to], patch, isEdge ? levelled(patch, 0) : nearby(dx, dy));
    }
  }

  /**
   * The corner of a tread cut across, by its place among the corners, clockwise from the top left, and how high the
   * ground lies past the cut: one with the ground lower on both its sides, where the edge it stands on goes on aslant.
   * The corner of a terrace squared off, with nothing of it beyond either side, is left as it is.
   */
  private cutCornerOf(height: number, middle: Point): { readonly at: number; readonly height: number } | null {
    const levelAt = (dx: number, dy: number): number | null => {
      const x = middle.x + dx * this.step;
      const y = middle.y + dy * this.step;
      const { box } = this;
      if (x < box.x || y < box.y || x > box.x + box.width || y > box.y + box.height) return null;
      const patch = this.patchAt(x, y);
      return patch.dressed || patch.slope ? null : this.heightOf(patch, x, y);
    };
    const ways = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [at, [dx, dy]] of ways.entries()) {
      const [aside, along] = [levelAt(dx, 0), levelAt(0, dy)];
      if (aside === null || along === null) continue;
      if (aside > height - LEVEL_CELLS || Math.abs(aside - along) > 0.05) continue;
      const goesOn = [levelAt(dx, -dy), levelAt(-dx, dy)].some(
        (level) => level !== null && Math.abs(level - height) < LEVEL_CELLS
      );
      const back = [levelAt(-dx, 0), levelAt(0, -dy)];
      if (goesOn && back.every((level) => level !== null && level > height - LEVEL_CELLS)) {
        return { at, height: Math.min(aside, along) };
      }
    }
    return null;
  }

  /** Lays a top of the ground: on the board, and where it is dressed as its own stuff besides. */
  private layTop(corners: readonly Point[], patch: Patch): void {
    const { height, face, dressed } = patch;
    if (height !== null) this.tops.push({ corners, height, face, dressed, sloped: !!patch.slope });
    if (this.laidFor === 'plan') return;
    const at = corners.map((corner) => this.pointOf(corner, patch));
    const into = dressed ? [this.triangles] : [this.triangles, this.bare];
    for (const list of into) for (let k = 1; k < at.length - 1; k++) list.push(at[0], at[k], at[k + 1]);
    if (!dressed) return;
    const { gridSize } = this;
    this.facesOf(patch.face).lay(
      [...corners].reverse().map(({ x, y }) => [x, y, this.heightOf(patch, x, y) * gridSize]),
      this.normalOf(patch, corners[0]),
      patch.slope
        ? [...corners].reverse().map(({ x, y }) => [x / gridSize, -y / gridSize])
        : this.treadUvsOf([...corners].reverse(), patch),
      [...corners]
        .reverse()
        .map((corner) => (patch.slope ? STEP_TOP : this.treadToneAt(corner, this.heightOf(patch, corner.x, corner.y))))
    );
  }

  /** A point of the board: one of its own on a tread, and one shared with the ground round it elsewhere. */
  private pointOf(corner: Point, patch: Patch): number {
    const key = patch.height === null ? Math.round(corner.x * 64) * 2 ** 26 + Math.round(corner.y * 64) : null;
    const kept = key === null ? undefined : this.shared.get(key);
    if (kept !== undefined) return kept;
    const height = this.heightOf(patch, corner.x, corner.y);
    const { box, gridSize } = this;
    this.points.push(corner.x, corner.y, height * gridSize);
    this.uvs.push((corner.x - box.x) / box.width, 1 - (corner.y - box.y) / box.height);
    this.shade.push(this.shadeAt(corner, height));
    this.normals.push(...this.normalOf(patch, corner));
    const at = this.points.length / 3 - 1;
    if (key !== null) this.shared.set(key, at);
    return at;
  }

  /** Which way the ground of a patch looks at a point: across, down and up, of unit length. */
  private normalOf(patch: Patch, { x, y }: Point): [number, number, number] {
    if (patch.height !== null && !patch.slope) return [0, 0, 1];
    const reach = this.gridSize / 4;
    const heightAt = (dx: number, dy: number) => this.heightOf(patch, x + dx, y + dy);
    const across = (heightAt(reach, 0) - heightAt(-reach, 0)) / 0.5;
    const down = (heightAt(0, reach) - heightAt(0, -reach)) / 0.5;
    const length = Math.hypot(across, down, 1);
    return [-across / length, -down / length, 1 / length];
  }

  /** How light ground is at a point a height stands at: darker the higher what rises beside it does. */
  private shadeAt({ x, y }: Point, height: number): number {
    let over = 0;
    const reach = this.step / 2;
    for (const [dx, dy] of [
      [-reach, -reach],
      [reach, -reach],
      [-reach, reach],
      [reach, reach],
    ]) {
      const patch = this.patchAt(x + dx, y + dy);
      if (patch.height !== null) over = Math.max(over, this.heightOf(patch, x, y) - height);
    }
    return 1 - FOOT_SHADE * Math.min(1, over / FOOT_CELLS);
  }

  /** Where the picture of a step's stuff lies at the corners of a tread of it: a course of it across the stair, back to edge. */
  private treadUvsOf(corners: readonly Point[], patch: Patch): [number, number][] {
    const { gridSize, step } = this;
    const middle = {
      x: corners.reduce((sum, { x }) => sum + x, 0) / corners.length,
      y: corners.reduce((sum, { y }) => sum + y, 0) / corners.length,
    };
    const climb = this.climbAt(middle, patch.height!);
    if (!climb) return corners.map(({ x, y }) => [x / gridSize, -y / gridSize]);
    const { top, isTurned } = STEP_COURSES[patch.face];
    return corners.map((corner) => {
      const [along, aside] = climb.x !== 0 ? [corner.x * climb.x, corner.y] : [corner.y * climb.y, corner.x];
      const share = along / step - Math.floor((climb.x !== 0 ? middle.x * climb.x : middle.y * climb.y) / step);
      const across = top[1] + (top[0] - top[1]) * Math.min(1, Math.max(0, share));
      return isTurned ? [across, aside / gridSize] : [aside / gridSize, across];
    });
  }

  /** Which way a stair climbs at a point of it, along the rows or the columns; null where it goes on level all round. */
  private climbAt(at: Point, height: number): Point | null {
    const place = Math.floor(at.y / this.step) * 2 ** 16 + Math.floor(at.x / this.step);
    const kept = this.climbs.get(place);
    if (kept !== undefined) return kept;
    const climb = this.climbFrom(at, height);
    this.climbs.set(place, climb);
    return climb;
  }

  private climbFrom({ x, y }: Point, height: number): Point | null {
    let best: { readonly way: Point; readonly slope: number } | null = null;
    for (const way of [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]) {
      for (const sign of [1, -1]) {
        for (let far = 1; far <= CLIMB_REACH; far++) {
          const patch = this.patchAt(x + way.x * sign * far * this.step, y + way.y * sign * far * this.step);
          if (!patch.dressed || patch.slope || patch.height === null) break;
          const rise = patch.height - height;
          if (Math.abs(rise) <= LEVEL_CELLS) continue;
          const up = Math.sign(rise) * sign;
          const slope = Math.abs(rise) / far;
          if (!best || slope > best.slope) best = { way: { x: way.x * up, y: way.y * up }, slope };
          break;
        }
      }
    }
    return best?.way ?? null;
  }

  /** How light the top of a step is at a point: worn pale along its edge, and dark where the next one rises from it. */
  private treadToneAt({ x, y }: Point, height: number): number {
    const reach = this.step / 2;
    let [over, under] = [0, 0];
    for (const [dx, dy] of [
      [-reach, -reach],
      [reach, -reach],
      [-reach, reach],
      [reach, reach],
    ]) {
      const beside = this.heightOf(this.patchAt(x + dx, y + dy), x, y) - height;
      over = Math.max(over, beside);
      under = Math.max(under, -beside);
    }
    if (over > LEVEL_CELLS) return STEP_BACK;
    return under > LEVEL_CELLS ? STEP_EDGE : STEP_TOP;
  }

  private facesOf(face: GroundFace): FaceMaker {
    const kept = this.faces.get(face);
    if (kept) return kept;
    const made = new FaceMaker();
    this.faces.set(face, made);
    return made;
  }

  /**
   * The drop from one patch to another along a line between them, from left to right as it is seen from below; nothing
   * where the first does not stand over the second. Two patches of ground as the samples have it meet without one.
   */
  private layFace(from: Point, to: Point, upper: Patch, lower: Patch): void {
    if (upper.height === null && lower.height === null) return;
    const tops = [from, to].map(({ x, y }) => this.heightOf(upper, x, y));
    const feet = [from, to].map(({ x, y }, at) => Math.min(tops[at], this.heightOf(lower, x, y)));
    if (tops.every((top, at) => top - feet[at] <= LEVEL_CELLS)) return;
    const isRiser = upper.dressed && lower.dressed && !upper.slope && !lower.slope;
    this.edges.push({ from, to, top: Math.max(...tops), foot: Math.min(...feet), isRiser });
    if (this.laidFor === 'plan') return;
    const { gridSize } = this;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const normal = [-(to.y - from.y) / length, (to.x - from.x) / length, 0] as const;
    // The picture runs on along whichever way the face mostly does, for one face to go on in the next.
    const isAcross = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
    const along = ({ x, y }: Point) =>
      (isAcross ? x * Math.sign(to.x - from.x) : y * Math.sign(to.y - from.y)) / gridSize;
    // The stuff of a drop is that of the tread it is the drop of: the one above, or, where bare ground falls to a
    // tread sunk in it, the one below.
    const face = upper.height === null ? lower.face : upper.face;
    const maker = this.facesOf(face);
    const isHung = HUNG_FACES.has(face);
    const toneOf = (height: number, foot: number) =>
      isRiser ? STEP_RISER : FACE_FOOT + (FACE_TOP - FACE_FOOT) * Math.min(1, (height - foot) / FACE_RISE_CELLS + 0.35);
    const strip = (low: readonly number[], high: readonly number[]) => {
      if (high.every((height, at) => height - low[at] <= LEVEL_CELLS)) return;
      const corners = [
        { at: from, height: low[0], foot: feet[0], top: tops[0] },
        { at: to, height: low[1], foot: feet[1], top: tops[1] },
        { at: to, height: high[1], foot: feet[1], top: tops[1] },
        { at: from, height: high[0], foot: feet[0], top: tops[0] },
      ];
      maker.lay(
        corners.map(({ at, height }) => [at.x, at.y, height * gridSize]),
        normal,
        corners.map(({ at, height, foot, top }) => {
          if (!isRiser) return [along(at), isHung ? height - top : height];
          const { rise, isTurned } = STEP_COURSES[upper.face];
          const up = rise[0] + (rise[1] - rise[0]) * Math.min(1, (height - foot) / 0.25);
          return isTurned ? [up, along(at)] : [along(at), up];
        }),
        corners.map(({ height, foot }) => toneOf(height, foot))
      );
    };
    const middle = feet.map((foot, at) => Math.min(tops[at], foot + FACE_RISE_CELLS));
    strip(feet, middle);
    strip(middle, tops);
  }

  /** The top of a cell of a hex board: whole where one tread lies all over it, and else quarter by quarter, cut to it. */
  private layHex(cell: HexPatches): void {
    // From above nothing is drawn of ground that is not levelled.
    if (cell.isBare && this.laidFor === 'plan') return;
    const whole = cell.whole();
    if (whole) {
      if (whole.height === null) this.layLevel(cell.shape);
      else this.layTop(cell.shape.outline, whole);
      return;
    }
    if (cell.sides()) {
      this.layParted(cell.shape, cell.sides()!, cell.meet());
      return;
    }
    const { step } = this;
    const { a0, b0, a1, b1, outline } = cell.shape;
    for (let b = b0; b <= b1; b++) {
      for (let a = a0; a <= a1; a++) {
        const [x0, y0, x1, y1] = [a * step, b * step, (a + 1) * step, (b + 1) * step];
        const square = [
          { x: x0, y: y0 },
          { x: x1, y: y0 },
          { x: x1, y: y1 },
          { x: x0, y: y1 },
        ];
        const patch = cell.at(a, b);
        const isInside = square.every((corner) => isWithin(outline, corner));
        const cut = isInside ? square : cutTo(outline, square);
        if (cut.length > 2) this.layTop(cut, patch);
        if (cell.isBare) continue;
        for (const [da, db, from, to] of [
          [1, 0, { x: x1, y: y1 }, { x: x1, y: y0 }],
          [0, 1, { x: x0, y: y1 }, { x: x1, y: y1 }],
        ] as const) {
          const side = lineWithin(outline, from, to);
          if (!side) continue;
          const other = cell.at(a + da, b + db);
          this.layFace(side[0], side[1], patch, other);
          this.layFace(side[1], side[0], other, patch);
        }
      }
    }
  }

  /**
   * A cell of a hex board parted along the walls on it, the part before each of its corners lying as that is told to,
   * and the drops between them.
   */
  private layParted({ outline }: HexShape, sides: readonly Patch[], middle: Point): void {
    const count = outline.length;
    const between = outline.map((from, k) => {
      const to = outline[(k + 1) % count];
      return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    });
    outline.forEach((corner, k) => {
      const [before, after] = [between[(k + count - 1) % count], between[k]];
      this.layTop([middle, before, corner, after], sides[k]);
      const next = sides[(k + 1) % count];
      this.layFace(after, middle, next, sides[k]);
      this.layFace(middle, after, sides[k], next);
    });
  }

  /** The drops from a cell of a hex board to the cell across one of its sides, or to the board's edge. */
  private layHexEdge(cell: HexPatches, other: HexPatches | null, from: Point, to: Point): void {
    // Ground as its samples have it goes on from cell to cell without a drop.
    if (cell.isBare && other?.isBare) return;
    // An outline runs clockwise on the screen, and a face is laid from left to right as it is seen from below it.
    const [start, end] = [to, from];
    const { step } = this;
    const at = (t: number): Point => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
    // One parted along its walls is so in the middle of its sides.
    const cuts = new Set(cell.sides() || other?.sides() ? [0, 0.5, 1] : [0, 1]);
    for (const [a, b] of [
      [start.x, end.x],
      [start.y, end.y],
    ]) {
      if (Math.abs(b - a) < 1e-6) continue;
      for (let k = Math.ceil(Math.min(a, b) / step); k * step < Math.max(a, b); k++) {
        const t = (k * step - a) / (b - a);
        if (t > 1e-3 && t < 1 - 1e-3) cuts.add(t);
      }
    }
    const stopsAt = [...cuts].sort((a, b) => a - b);
    const isPlain = cell.whole() && (!other || other.whole());
    const spans = isPlain ? [[0, 1]] : stopsAt.slice(1).map((t, k) => [stopsAt[k], t]);
    for (const [t0, t1] of spans) {
      const middle = at((t0 + t1) / 2);
      const upper = cell.near(middle);
      this.layFace(at(t0), at(t1), upper, other ? other.near(middle) : levelled(upper, 0));
    }
  }
}

/** A cell of a hex board as it lies, whatever ground is under it. */
class HexShape {
  readonly middle: Point;
  /** Its corners, clockwise on the screen. */
  readonly outline: readonly Point[];
  /** The cell across each of its sides, or null at the edge of the board. */
  across: readonly (HexShape | null)[] = [];
  /** The treads it reaches over, from the first column and row of them to the last. */
  readonly a0: number;
  readonly b0: number;
  readonly a1: number;
  readonly b1: number;
  readonly step: number;
  constructor(outline: readonly Point[], gridSize: number) {
    const area = outline.reduce((sum, a, k) => {
      const b = outline[(k + 1) % outline.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0);
    this.outline = area < 0 ? [...outline].reverse() : outline;
    this.middle = {
      x: outline.reduce((sum, { x }) => sum + x, 0) / outline.length,
      y: outline.reduce((sum, { y }) => sum + y, 0) / outline.length,
    };
    this.step = gridSize / GROUND_TREADS_PER_CELL;
    const xs = outline.map(({ x }) => x);
    const ys = outline.map(({ y }) => y);
    [this.a0, this.b0] = [xs, ys].map((of) => Math.floor(Math.min(...of) / this.step));
    [this.a1, this.b1] = [xs, ys].map((of) => Math.ceil(Math.max(...of) / this.step) - 1);
  }
}

/** The cells of a hex board as they lie, by the block each is laid in, and what those of a block are told by. */
interface HexBoard {
  readonly gridSize: number;
  readonly byBlock: ReadonlyMap<string, readonly HexShape[]>;
  readonly told: ReadonlyMap<string, string>;
}

const NO_HEXES: Omit<HexBoard, 'gridSize'> = { byBlock: new Map(), told: new Map() };
/** The boards laid out so far, by the very outlines of their cells: the ground of one is shaped over and over. */
const hexBoards = new WeakMap<readonly (readonly Point[])[], HexBoard>();

function hexBoardOf(hexes: readonly (readonly Point[])[], gridSize: number): HexBoard {
  const before = hexBoards.get(hexes);
  if (before?.gridSize === gridSize) return before;
  const blockAt = blockOfPx(gridSize * BLOCK_CELLS);
  const shapes = hexes.map((outline) => new HexShape(outline, gridSize));
  const beside = cellsByMiddle(shapes, gridSize);
  const byBlock = new Map<string, HexShape[]>();
  for (const shape of shapes) {
    const { outline, middle } = shape;
    // The cell across a side lies as far beyond it as this one lies within it.
    shape.across = outline.map((from, k) => {
      const to = outline[(k + 1) % outline.length];
      return beside({ x: from.x + to.x - middle.x, y: from.y + to.y - middle.y });
    });
    const key = `${blockAt(middle.x)},${blockAt(middle.y)}`;
    byBlock.set(key, [...(byBlock.get(key) ?? []), shape]);
  }
  const told = new Map(
    [...byBlock].map(([key, of]) => [key, of.map(({ middle }) => `${middle.x},${middle.y}`).join()])
  );
  const board = { gridSize, byBlock, told };
  hexBoards.set(hexes, board);
  return board;
}

/**
 * How far out towards a corner of a hex the tread lies that tells of all before it: clear of the walls on either side
 * as of the next cell.
 */
const PART_AT = 0.62;

/**
 * The treads lying in a cell of a hex board. Those of its rim that belong to the next cell are read as the nearest of its
 * own, for ground levelled cell by cell to end at the sides of its cells; but where a line goes across the cells, as the
 * edge of a terrace drawn free of them does, as what lies there, for it to go straight on from one cell to the next.
 */
class HexPatches {
  private readonly known: (Patch | undefined)[] = [];
  private one: Patch | null | undefined;
  private bare: boolean | undefined;
  private parted: readonly Patch[] | null | undefined;
  private met: Point | undefined;

  constructor(
    readonly shape: HexShape,
    private readonly ground: GroundSurface
  ) {}

  /** Whether nothing in it or right by it is levelled, all of it being ground as its samples have it. */
  get isBare(): boolean {
    return (this.bare ??= this.findsNoTread());
  }

  private findsNoTread(): boolean {
    const { treads } = this.ground;
    if (!treads) return true;
    const { a0, b0, a1, b1 } = this.shape;
    for (let b = b0 - 1; b <= b1 + 1; b++) {
      for (let a = a0 - 1; a <= a1 + 1; a++) if (treads.at(a, b)) return false;
    }
    return true;
  }

  /** Whether the ground its samples have lies level all over it. */
  private liesLevel(): boolean {
    const perTread = GROUND_SAMPLES_PER_CELL / GROUND_TREADS_PER_CELL;
    const { a0, b0, a1, b1 } = this.shape;
    const [i0, j0] = [a0, b0].map((at) => Math.floor(at * perTread) - 1);
    const [i1, j1] = [a1, b1].map((at) => Math.ceil((at + 1) * perTread) + 1);
    const level = this.ground.sampleAt(i0, j0);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) if (this.ground.sampleAt(i, j) !== level) return false;
    }
    return true;
  }

  /** What lies at a place among the quarters of a cell, as this cell has it. */
  at(a: number, b: number): Patch {
    const { a0, b0, a1, b1 } = this.shape;
    const place = (b - b0 + 1) * (a1 - a0 + 3) + (a - a0 + 1);
    const isKept = a >= a0 - 1 && a <= a1 + 1 && b >= b0 - 1 && b <= b1 + 1;
    const kept = isKept ? this.known[place] : undefined;
    if (kept) return kept;
    const patch = this.ownAt(a, b);
    if (isKept) this.known[place] = patch;
    return patch;
  }

  private ownAt(a: number, b: number): Patch {
    const { shape } = this;
    const { step, middle } = shape;
    const here = patchOf(this.ground, a, b);
    // An outline is cut a little larger than its cell, for no gap to show between two: a tread by its rim is the next one's.
    const margin = HEX_CUT_OVERLAP_PX + step * 0.02;
    const [x, y] = [(a + 0.5) * step, (b + 0.5) * step];
    // A stair or a slope runs across the cells rather than along them, and lies where it is.
    if (isFlight(here) || isWithin(shape.outline, { x, y }, margin)) return here;
    const [towardX, towardY] = [(middle.x - x) / 8, (middle.y - y) / 8];
    for (let k = 1; k <= 8; k++) {
      const [i, j] = [Math.floor((x + towardX * k) / step), Math.floor((y + towardY * k) / step)];
      if (!isWithin(shape.outline, { x: (i + 0.5) * step, y: (j + 0.5) * step }, margin)) continue;
      const own = patchOf(this.ground, i, j);
      if (!isFlight(own)) return isAlike(here, own) || this.goesOn(here, a, b, margin) ? here : own;
    }
    return here;
  }

  /** Whether the nearest tread of its own in the row, or in the column, of one past its rim lies as that does. */
  private goesOn(here: Patch, a: number, b: number, margin: number): boolean {
    const { outline, middle, step } = this.shape;
    const [x, y] = [(a + 0.5) * step, (b + 0.5) * step];
    for (const [da, db] of [
      [Math.sign(middle.x - x), 0],
      [0, Math.sign(middle.y - y)],
    ]) {
      if (da === 0 && db === 0) continue;
      for (let k = 1; k <= GROUND_TREADS_PER_CELL; k++) {
        if (!isWithin(outline, { x: x + da * k * step, y: y + db * k * step }, margin)) continue;
        if (isAlike(here, patchOf(this.ground, a + da * k, b + db * k))) return true;
        break;
      }
    }
    return false;
  }

  /**
   * What lies before each of its corners, for one a floor on posts lies over a part of: such a floor ends within a cell
   * at walls alone, which run from where they meet in it to the middles of its sides, and is cut along them as the walls
   * run rather than as its treads lie. Null for any other.
   */
  sides(): readonly Patch[] | null {
    if (this.parted === undefined) this.parted = this.isBare || this.whole() ? null : this.partsOf();
    return this.parted;
  }

  private partsOf(): readonly Patch[] | null {
    const { a0, b0, a1, b1, outline, middle, step } = this.shape;
    let isFloored = false;
    for (let b = b0; b <= b1; b++) {
      for (let a = a0; a <= a1; a++) {
        const patch = this.at(a, b);
        if (isFlight(patch)) return null;
        isFloored ||= patch.height !== null && FLOOR_FACES.has(patch.face);
      }
    }
    if (!isFloored) return null;
    return outline.map(({ x, y }) => {
      const [inX, inY] = [middle.x + (x - middle.x) * PART_AT, middle.y + (y - middle.y) * PART_AT];
      return this.at(Math.floor(inX / step), Math.floor(inY / step));
    });
  }

  /**
   * Where the walls meet that a cell parted along them is parted by: in its middle, or for walls that run straight along
   * the way no line of hexes goes a quarter of a cell to either side of that, whichever its treads lie by.
   */
  meet(): Point {
    return (this.met ??= this.findsMeeting());
  }

  private findsMeeting(): Point {
    const { a0, b0, a1, b1, outline, middle, step } = this.shape;
    const sides = this.sides();
    if (!sides) return middle;
    const isLevel = outline.some(({ y }) => Math.abs(y - middle.y) < step * 0.1);
    const aside = (by: number) => ({ x: middle.x + (isLevel ? 0 : by), y: middle.y + (isLevel ? by : 0) });
    const treads: { readonly at: Point; readonly height: Patch['height'] }[] = [];
    for (let b = b0; b <= b1; b++) {
      for (let a = a0; a <= a1; a++) {
        const at = { x: (a + 0.5) * step, y: (b + 0.5) * step };
        if (isWithin(outline, at)) treads.push({ at, height: this.at(a, b).height });
      }
    }
    const offBy = (meet: Point) =>
      treads.filter(({ at, height }) => sides[cornerToward(outline, meet, at)].height !== height).length;
    return [middle, aside(-step), aside(step)].reduce((best, one) => (offBy(one) < offBy(best) ? one : best));
  }

  /** What lies by a point of its rim. */
  near({ x, y }: Point): Patch {
    const { middle, outline, step } = this.shape;
    const sides = this.sides();
    if (sides) {
      const far = outline.map((corner) => Math.hypot(corner.x - x, corner.y - y));
      return sides[far.indexOf(Math.min(...far))];
    }
    // Just within the rim, and no further: what its top wears there is to be what the drop beside it is of.
    const k = Math.min(1, (step * 0.02) / Math.max(1e-6, Math.hypot(middle.x - x, middle.y - y)));
    return this.at(Math.floor((x + (middle.x - x) * k) / step), Math.floor((y + (middle.y - y) * k) / step));
  }

  /**
   * What lies all over the cell, one tread or ground that is level there; null where more than one tread does or some
   * of it is bare.
   */
  whole(): Patch | null {
    if (this.one === undefined) this.one = this.isBare ? (this.liesLevel() ? BARE : null) : this.oneTread();
    return this.one;
  }

  private oneTread(): Patch | null {
    const { a0, b0, a1, b1 } = this.shape;
    let one: Patch | null = null;
    for (let b = b0; b <= b1; b++) {
      for (let a = a0; a <= a1; a++) {
        const patch = this.at(a, b);
        one ??= patch;
        if (patch.height === null || !isAlike(patch, one)) return null;
      }
    }
    return one;
  }
}

/** Finds the cell of a hex board whose middle lies by a point, or null where none does, as past the edge of the board. */
function cellsByMiddle(cells: readonly HexShape[], gridSize: number): (point: Point) => HexShape | null {
  const reach = gridSize / 2;
  const placeOf = ({ x, y }: Point) => [Math.floor(x / reach), Math.floor(y / reach)];
  const byPlace = new Map(cells.map((cell) => [placeOf(cell.middle).join(), cell]));
  return (point) => {
    const [a, b] = placeOf(point);
    for (const i of [a, a - 1, a + 1]) {
      for (const j of [b, b - 1, b + 1]) {
        const cell = byPlace.get(`${i},${j}`);
        if (cell && Math.hypot(cell.middle.x - point.x, cell.middle.y - point.y) < reach / 2) return cell;
      }
    }
    return null;
  };
}

/** The places from one end to another a multiple of a step from nought, and both ends. */
function stops(from: number, to: number, step: number): number[] {
  const at = [from];
  for (let k = Math.floor(from / step) + 1; k * step < to - 1e-6; k++) if (k * step > from + 1e-6) at.push(k * step);
  at.push(to);
  return at;
}

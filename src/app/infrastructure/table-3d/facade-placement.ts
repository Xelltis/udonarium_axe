import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { Matrix4, type Object3D } from 'three/webgpu';

/*
 * How a building is made of its kit: a set of parts, each a cell wide and a storey tall, laid round and
 * up a block however many cells it is and however tall. Its lowest storey, where it stands on the
 * ground, and its topmost may be parts of their own, so that a building has a street door and a cornice;
 * its corners may be, so that its walls do not merely meet; and any part may come in several looks, dealt
 * out bay by bay, so that no two buildings and hardly two bays are the same.
 */

/**
 * The parts of a building's kit: its wall; its lowest storey where it stands on the ground, and its
 * topmost, each a wall where the kit has none; what stands up its corners, which may be of its own at the
 * lowest storey and the topmost; its roof and its parapet, and what turns the corner of each, where its
 * corners are round; and a lid, a roof in one piece stretched over the whole of it, as a hut's of tin is.
 */
const KIT_ROLES = [
  'wall',
  'base',
  'crown',
  'corner',
  'baseCorner',
  'crownCorner',
  'roof',
  'roofCorner',
  'cap',
  'capCorner',
  'lid',
] as const;
export type KitRole = (typeof KIT_ROLES)[number];

/** Which look of its part a mesh belongs to, how often it is dealt out against the others, and where. */
export interface KitLook {
  readonly face: number;
  readonly odds: number;
  /** Whether it is the door, which stands once in the middle of each side. */
  readonly isDoor: boolean;
  /** Whether a bay that wears a look of this sort wears one of them up every storey, as one hung with signs does. */
  readonly runsUp: boolean;
}

/** A mesh of a kit: which part it is of, the look of it where it has several, and where it stands in the part. */
export interface FacadePart {
  readonly within: Matrix4;
  readonly role?: KitRole;
  readonly look?: KitLook;
}

/** The look of a part that comes in one alone. */
const ONLY_LOOK: KitLook = { face: 0, odds: 1, isDoor: false, runsUp: false };

/** The nearest of a node and those it hangs from whose extras name a part of a kit, or null. */
function kitNodeOf(object: Object3D): Object3D | null {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if ((KIT_ROLES as readonly unknown[]).includes((node.userData as { part?: unknown }).part)) return node;
  }
  return null;
}

/**
 * Which part of a building's kit a mesh is and which look of it, as its node (or one it hangs from) says in
 * its extras: `{ "part": "wall", "look": 1, "odds": 2 }`, with `"door": true` for the look that is the door
 * and `"runs": "up"` for one a bay wears up every storey. A wall, and its only look, where it says nothing.
 */
export function facadePartOf(object: Object3D): { readonly role: KitRole; readonly look: KitLook } {
  const extras = (kitNodeOf(object)?.userData ?? {}) as Record<string, unknown>;
  const number = (value: unknown, otherwise: number) => (typeof value === 'number' ? value : otherwise);
  return {
    role: (extras['part'] as KitRole | undefined) ?? 'wall',
    look: {
      face: number(extras['look'], 0),
      odds: Math.max(0, number(extras['odds'], 1)),
      isDoor: extras['door'] === true,
      runsUp: extras['runs'] === 'up',
    },
  };
}

/** The four sides of a block, each as the turn that faces a part made facing south out of it. */
const SIDES = [
  { turn: 0, along: 'x', out: [0, 1] },
  { turn: Math.PI, along: 'x', out: [0, -1] },
  { turn: Math.PI / 2, along: 'z', out: [1, 0] },
  { turn: -Math.PI / 2, along: 'z', out: [-1, 0] },
] as const;

/** The four corners of a block, each as the turn that stands there a part made for the south-east one. */
const CORNERS = [
  { turn: 0, x: 1, z: 1 },
  { turn: Math.PI / 2, x: 1, z: -1 },
  { turn: Math.PI, x: -1, z: -1 },
  { turn: -Math.PI / 2, x: -1, z: 1 },
] as const;

/** What tells the draws for the corners, the roof and the lid from those for the sides, which are 0 to 3. */
const CORNER_DRAWS = 4;
const ROOF_DRAWS = 8;
const LID_DRAWS = 12;

/** A chance from 0 to 1 for one place of one building: the same on every seat, as its identifier is. */
function chanceAt(seed: number, ...place: readonly number[]): number {
  let mixed = seed;
  for (const at of place) mixed = Math.imul(mixed ^ (at + 0x9e37), 0x5bd1e995) ^ (mixed >>> 15);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 0x1_0000_0000;
}

/** A number of a text, for its chances to be drawn from. */
function seedOf(text: string): number {
  let seed = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) seed = Math.imul(seed ^ text.charCodeAt(at), 0x01000193);
  return seed;
}

/** One of several looks by its odds, for a chance from 0 to 1. */
function drawn(looks: readonly KitLook[], chance: number): number {
  let left = chance * looks.reduce((sum, { odds }) => sum + odds, 0);
  for (const { face, odds } of looks) {
    left -= odds;
    if (left < 0) return face;
  }
  return looks[looks.length - 1]?.face ?? 0;
}

/** Which look of its parts each place of one building wears. */
class Dealer {
  private readonly looks = new Map<KitRole, readonly KitLook[]>();
  private readonly seed: number;

  constructor(parts: readonly FacadePart[], owner: string) {
    this.seed = seedOf(owner);
    for (const { role = 'wall', look = ONLY_LOOK } of parts) {
      const known = this.looks.get(role) ?? [];
      if (!known.some(({ face }) => face === look.face)) this.looks.set(role, [...known, look]);
    }
  }

  has(role: KitRole): boolean {
    return this.looks.has(role);
  }

  /** A chance from 0 to 1 of the building's own. */
  chance(draws: number, place: number): number {
    return chanceAt(this.seed, draws, place);
  }

  /** The look at a place, told by the column it is in and how far up that, the door standing where it is asked for. */
  faceAt(role: KitRole, draws: number, column: number, up: number, isDoorway = false): number {
    const looks = this.looks.get(role) ?? [];
    const door = looks.find(({ isDoor }) => isDoor);
    if (isDoorway && door) return door.face;
    const plain = looks.filter(({ isDoor }) => !isDoor);
    const running = plain.filter(({ runsUp }) => runsUp);
    const others = plain.filter(({ runsUp }) => !runsUp);
    const total = plain.reduce((sum, { odds }) => sum + odds, 0) || 1;
    const share = running.reduce((sum, { odds }) => sum + odds, 0) / total;
    const isRun = others.length === 0 || chanceAt(this.seed, draws, column) < share;
    return drawn(isRun ? running : others, chanceAt(this.seed, draws, column, up + 1));
  }
}

/** One copy of a part: the part it is of, the look of it worn there, and where it stands. */
interface Laid {
  readonly role: KitRole;
  readonly face: number;
  readonly at: Matrix4;
}

/**
 * How much of its height a building may stand lower than its block: two of one height side by side would have
 * their cornices and parapets lie in one plane, each showing through the other.
 */
const SETTLES = 0.008;

/** How near the ground a block's foot is, in cells, for its lowest storey to be the one people walk in by. */
const ON_THE_GROUND = 0.25;

/**
 * Where the parts of a building's kit stand to make the building of a block. Its wall, one cell wide and one
 * storey tall facing out, is repeated round all four sides and up every storey, with the kit's own lowest
 * storey where the block stands on the ground and its own topmost where it is more than a storey tall. A
 * part for a corner, made for the south-east one, stands up each; the roof, one cell square, is laid over
 * the top, and the parapet, one cell long, along every edge of it. Each side takes as many whole cells as
 * fit it and each storey as much of the height as its share, so the kit fills the block however many cells
 * it is and however tall. A lid is laid over the whole of it once, turned one way or another. A kit with round corners, `round` cells in radius, keeps its walls, its roof and
 * its parapet clear of them and has parts of their own go round.
 */
export function facadePlacementsOf(
  model: TableWorldModel,
  kit: { readonly parts?: readonly FacadePart[]; readonly round?: number },
  frame: Matrix4
): Matrix4[][] {
  const box = model.boxPx!;
  const cell = Math.max(1, box.cellPx ?? box.widthPx);
  const parts = kit.parts ?? [];
  const dealer = new Dealer(parts, model.owner);
  const { widthPx: width, depthPx: depth } = box;
  const height = Math.max(1e-6, model.heightPx * (1 - SETTLES * dealer.chance(ROOF_DRAWS, 0)));
  const storeys = Math.max(1, Math.round(height / cell));
  const storey = height / storeys;
  const round = Math.max(0, kit.round ?? 0);
  const radius = Math.min(round * cell, width / 2, depth / 2);
  /** How large the parts made for a corner are drawn: smaller where the block is too narrow for the corners as made. */
  const cornerScale = round > 0 ? radius / round : cell;
  const onGround = model.altitudePx < cell * ON_THE_GROUND;
  const laid: Laid[] = [];
  const lay = (
    role: KitRole,
    face: number,
    [x, y, z]: readonly [number, number, number],
    turn: number,
    [sx, sy, sz]: readonly [number, number, number]
  ) =>
    laid.push({
      role,
      face,
      at: frame
        .clone()
        .multiply(new Matrix4().makeTranslation(x, y, z))
        .multiply(new Matrix4().makeRotationY(turn))
        .multiply(new Matrix4().makeScale(sx, sy, sz)),
    });
  const along = (length: number) => (length < cell * 0.2 ? 0 : Math.max(1, Math.round(length / cell)));
  const storeyRole = (up: number, plain: KitRole, lowest: KitRole, topmost: KitRole): KitRole => {
    if (up === 0 && onGround && dealer.has(lowest)) return lowest;
    return up === storeys - 1 && (storeys > 1 || !onGround) && dealer.has(topmost) ? topmost : plain;
  };

  SIDES.forEach((side, draws) => {
    const length = (side.along === 'x' ? width : depth) - radius * 2;
    const count = along(length);
    const step = length / Math.max(1, count);
    for (let bay = 0; bay < count; bay++) {
      const offset = -length / 2 + step * (bay + 0.5);
      const x = side.along === 'x' ? (side.out[1] > 0 ? offset : -offset) : (side.out[0] * width) / 2;
      const z = side.along === 'z' ? (side.out[0] > 0 ? -offset : offset) : (side.out[1] * depth) / 2;
      lay('cap', dealer.faceAt('cap', draws, bay, storeys), [x, height, z], side.turn, [step, cell, cell]);
      for (let up = 0; up < storeys; up++) {
        const role = storeyRole(up, 'wall', 'base', 'crown');
        const isDoorway = role === 'base' && bay === Math.floor(count / 2);
        lay(role, dealer.faceAt(role, draws, bay, up, isDoorway), [x, storey * up, z], side.turn, [step, storey, cell]);
      }
    }
  });
  CORNERS.forEach((corner, index) => {
    const [x, z] = [(corner.x * width) / 2, (corner.z * depth) / 2];
    for (let up = 0; up < storeys; up++) {
      const role = storeyRole(up, 'corner', 'baseCorner', 'crownCorner');
      const face = dealer.faceAt(role, CORNER_DRAWS, index, up);
      lay(role, face, [x, storey * up, z], corner.turn, [cornerScale, storey, cornerScale]);
    }
    lay('capCorner', 0, [x, height, z], corner.turn, [cornerScale, cell, cornerScale]);
    lay('roofCorner', 0, [x, height, z], corner.turn, [cornerScale, cell, cornerScale]);
  });
  const isAthwart = dealer.chance(LID_DRAWS, 0) < 0.5;
  const lidTurn = (Math.PI / 2) * ((isAthwart ? 1 : 0) + (dealer.chance(LID_DRAWS, 1) < 0.5 ? 2 : 0));
  const lidSize = isAthwart ? ([depth, cell, width] as const) : ([width, cell, depth] as const);
  lay('lid', dealer.faceAt('lid', LID_DRAWS, 2, 0), [0, height, 0], lidTurn, lidSize);
  const roofs = [
    { from: -width / 2, wide: width, top: -depth / 2 + radius, deep: depth - radius * 2 },
    { from: -width / 2 + radius, wide: width - radius * 2, top: -depth / 2, deep: radius },
    { from: -width / 2 + radius, wide: width - radius * 2, top: depth / 2 - radius, deep: radius },
  ];
  roofs.forEach(({ from, wide, top, deep }, index) => {
    const [across, down] = [along(wide), along(deep)];
    for (let i = 0; i < across; i++) {
      for (let j = 0; j < down; j++) {
        const at = [from + (wide / across) * (i + 0.5), height, top + (deep / down) * (j + 0.5)] as const;
        lay('roof', dealer.faceAt('roof', ROOF_DRAWS + index, i, j), at, 0, [wide / across, cell, deep / down]);
      }
    }
  });
  return parts.map(({ within, role = 'wall', look = ONLY_LOOK }) =>
    laid.filter((one) => one.role === role && one.face === look.face).map(({ at }) => at.clone().multiply(within))
  );
}

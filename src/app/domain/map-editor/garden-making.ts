import { seededRandom } from '@axe/core/util/seeded-random';
import { doorAcross } from '@axe/domain/map-editor/doors';
import { wallsOver } from '@axe/domain/map-editor/room-making';
import { aroundCell, type BuiltCells, type CellBox, cellsOfBox, roomAt } from '@axe/domain/map-editor/rooms';
import type { FillStyle, SoftStroke } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import { type MapSpot, wholeTurn } from '@axe/domain/map-editor/thing-hands';
import type { TextureId } from '@axe/domain/media/texture-catalog';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { type Side, SIDE_STEPS, SIDES, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';

/**
 * The gardens a stretch of ground may be laid out as: white gravel raked round stones, looked at from a veranda and
 * walked in by nobody; one of moss walked through to a tea house, the hands washed on the way; and the ground of a
 * shrine, a paved way straight from its gate to the hall. And one nobody laid out: a jungle with a path through it.
 */
export const GARDEN_KINDS = ['raked', 'roji', 'shrine', 'jungle'] as const;
export type GardenKind = (typeof GARDEN_KINDS)[number];

/** A garden as it was asked for, which it is laid out by all over again: the same from the same. */
export interface GardenPlan {
  readonly kind: GardenKind;
  /** The side it is looked at from, or come into by. */
  readonly front: Side;
  readonly seed: number;
  readonly box: CellBox;
  /** How thickly it is grown, for a jungle; as most are where it is not told. */
  readonly thickness?: Thickness;
}

/** How thickly a jungle grows: thinly, as most do, or so that little is seen through it. */
export const THICKNESSES = [1, 2, 3] as const;
export type Thickness = (typeof THICKNESSES)[number];

/** What laying a garden out needs of whoever asks for it. */
export interface Gardener {
  readonly grid: CellGrid;
  readonly newId: () => string;
  readonly nameOf: (model: PlaceableModel) => string;
  /** The gate of a garden walked through, as it is taken in hand. */
  readonly gate: ThingInHand;
  /** Whether a cell lies on ground built up of stone or boards, which a jungle grows round as it does round a house. */
  readonly isBuiltUp?: (cell: number) => boolean;
}

/** A garden laid out: what stands in it, and what each of its cells is laid with. */
export interface GardenLaid {
  readonly things: SceneThing[];
  readonly floors: ReadonlyMap<number, FillStyle>;
  /** The path through it, where that is trodden rather than laid: painted over its cells and free of them. */
  readonly path: SoftStroke | null;
}

/** The least a garden of a kind may be: how wide along the side it is looked at from, and how deep past it, in cells. */
export const LEAST_GARDEN: Readonly<Record<GardenKind, { readonly wide: number; readonly deep: number }>> = {
  raked: { wide: 5, deep: 5 },
  roji: { wide: 7, deep: 7 },
  shrine: { wide: 9, deep: 11 },
  jungle: { wide: 5, deep: 5 },
};

function isAcross(front: Side): boolean {
  return front === 'n' || front === 's';
}

/** Whether there is room in a box for a garden of a kind that is looked at from a side. */
export function isRoomForGarden({ width, height }: CellBox, kind: GardenKind, front: Side): boolean {
  const { wide, deep } = LEAST_GARDEN[kind];
  return isAcross(front) ? width >= wide && height >= deep : height >= wide && width >= deep;
}

/** What of a map a garden leaves as it is: the walls of the houses there and all that is within them. */
function takenIn(box: CellBox, built: BuiltCells, grid: CellGrid): ReadonlySet<number> {
  const taken = new Set<number>();
  const weighed = new Set<number>();
  const { edge, inside } = cellsOfBox(box, grid);
  for (const cell of [...edge, ...inside]) {
    if (built.has(cell)) taken.add(cell);
    if (built.size < 1 || weighed.has(cell)) continue;
    const room = roomAt(built, grid, cell);
    for (const one of room?.cells ?? [cell]) {
      weighed.add(one);
      if (room) taken.add(one);
    }
  }
  return taken;
}

/** How many cells of a house lie along each side of a box, in it or right past it. */
function housesAlong(box: CellBox, built: BuiltCells, grid: CellGrid): Readonly<Record<Side, number>> {
  const along = { n: 0, e: 0, s: 0, w: 0 };
  for (const side of SIDES) {
    const { dx, dy } = SIDE_STEPS[side];
    const count = dx === 0 ? box.width : box.height;
    for (let at = 0; at < count; at++) {
      const col = dx === 0 ? box.col + at : dx > 0 ? box.col + box.width - 1 : box.col;
      const row = dy === 0 ? box.row + at : dy > 0 ? box.row + box.height - 1 : box.row;
      if ([0, 1].some((past) => built.has(cellIndexOf(grid, col + dx * past, row + dy * past)))) along[side]++;
    }
  }
  return along;
}

const ACROSS_FROM: Readonly<Record<Side, Side>> = { n: 's', s: 'n', e: 'w', w: 'e' };

/**
 * The side a garden is best laid out from. One of raked gravel is looked at from the house beside it, and one walked
 * through is come into from across the house it leads to; by itself on the ground it is from the side nearest whoever
 * looks at the map, or from whichever it has room for.
 */
export function frontOf(box: CellBox, kind: GardenKind, built: BuiltCells, grid: CellGrid): Side {
  const along = housesAlong(box, built, grid);
  const most = SIDES.reduce((best, side) => (along[side] > along[best] ? side : best));
  const ways: Side[] = ['s', 'w', 'e', 'n'];
  if (along[most] > 1) ways.unshift(kind === 'raked' ? most : ACROSS_FROM[most]);
  return ways.find((side) => isRoomForGarden(box, kind, side)) ?? ways[0];
}

/**
 * The ground of a garden as whoever stands at its front sees it: `u` to the right from its left side, `v` away from
 * them, in cells.
 */
class Ground {
  readonly wide: number;
  readonly deep: number;
  private readonly left: number;
  private readonly top: number;
  private readonly right: number;
  private readonly foot: number;

  constructor(
    cells: readonly number[],
    private readonly front: Side,
    private readonly grid: CellGrid
  ) {
    const middles = cells.map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / grid.sizePx, y: y / grid.sizePx };
    });
    const [xs, ys] = [middles.map(({ x }) => x), middles.map(({ y }) => y)];
    [this.left, this.right] = [Math.min(...xs) - 0.5, Math.max(...xs) + 0.5];
    [this.top, this.foot] = [Math.min(...ys) - 0.5, Math.max(...ys) + 0.5];
    const [width, height] = [this.right - this.left, this.foot - this.top];
    [this.wide, this.deep] = isAcross(front) ? [width, height] : [height, width];
  }

  at(u: number, v: number): MapSpot {
    const { left, right, top, foot } = this;
    if (this.front === 's') return { x: left + u, y: foot - v };
    if (this.front === 'n') return { x: right - u, y: top + v };
    return this.front === 'e' ? { x: right - v, y: foot - u } : { x: left + v, y: top + u };
  }

  /** Where the middle of a cell lies, seen so. */
  of(cell: number): { readonly u: number; readonly v: number } {
    const { x: px, y: py } = cellCenterOf(this.grid, cell);
    const [x, y] = [px / this.grid.sizePx, py / this.grid.sizePx];
    const { left, right, top, foot } = this;
    if (this.front === 's') return { u: x - left, v: foot - y };
    if (this.front === 'n') return { u: right - x, v: y - top };
    return this.front === 'e' ? { u: foot - y, v: right - x } : { u: y - top, v: x - left };
  }

  /**
   * How far what faces whoever stands at the front is turned, in degrees, and the picture of a floor made to be seen
   * from there.
   */
  get turn(): number {
    return TURN_TO_FACE[this.front];
  }
}

/**
 * Something that stands in a garden: where, how much ground it takes to the side and to the back of its middle, and how
 * far it is turned from facing the front.
 */
interface Stand {
  readonly model: string;
  readonly u: number;
  readonly v: number;
  readonly turn?: number;
}

/** Sets out a garden, keeping what stands in it clear of all else there. */
class Layout {
  readonly stands: Stand[] = [];
  /** Where the cells lie that are taken by the houses there. */
  readonly houses: readonly { readonly u: number; readonly v: number }[];
  private readonly round: { readonly u: number; readonly v: number; readonly a: number; readonly b: number }[] = [];

  constructor(
    readonly ground: Ground,
    taken: ReadonlySet<number>,
    cells: readonly number[],
    readonly random: () => number
  ) {
    this.houses = cells.filter((cell) => taken.has(cell)).map((cell) => ground.of(cell));
    for (const at of this.houses) this.round.push({ ...at, a: 0.45, b: 0.45 });
  }

  /** Keeps a stretch of the ground bare, round a point of it. */
  keep(u: number, v: number, a: number, b = a): void {
    this.round.push({ u, v, a, b });
  }

  /** How much room there is between a stand of such a reach at a point and all that is there; under nothing where they meet. */
  roomAt(u: number, v: number, a: number, b: number): number {
    return this.round.reduce((least, one) => {
      const far = Math.hypot((u - one.u) / (a + one.a), (v - one.v) / (b + one.b));
      return Math.min(least, far - 1);
    }, Infinity);
  }

  put(model: string, u: number, v: number, turn = 0): void {
    const { a, b } = reachOf(model);
    const aslant = Math.abs(turn % 180) > 45 && Math.abs(turn % 180) < 135;
    this.stands.push({ model, u, v, turn });
    this.round.push({ u, v, a: aslant ? b : a, b: aslant ? a : b });
  }

  between(least: number, most: number): number {
    return least + (most - least) * this.random();
  }

  /**
   * Puts a model where there is most room for it out of several places come upon by chance within bounds, or nowhere
   * where there is none.
   */
  putWithin(model: string, us: readonly [number, number], vs: readonly [number, number], apart = 0.06): boolean {
    const { a, b } = reachOf(model);
    if (us[1] < us[0] || vs[1] < vs[0]) return false;
    let best: { readonly u: number; readonly v: number; readonly worth: number } | null = null;
    for (let tries = 0; tries < 48; tries++) {
      const [u, v] = [this.between(...us), this.between(...vs)];
      const room = this.roomAt(u, v, a, b);
      // Room enough is worth no more than enough, for what stands there to be apart and yet not evenly spread.
      const worth = Math.min(room, 0.55) + 0.35 * this.random();
      if (room >= apart && (!best || worth > best.worth)) best = { u, v, worth };
    }
    if (!best) return false;
    this.put(model, best.u, best.v);
    return true;
  }
}

/** Half of how much ground a model takes to the side of its middle, and to the front of it, in cells. */
function reachOf(model: string): { readonly a: number; readonly b: number } {
  const made = placeableModelOf(model);
  if (!made) return { a: 0.5, b: 0.5 };
  const scale = made.size / Math.max(made.made.wide, made.made.deep);
  return { a: (made.made.wide * scale) / 2, b: (made.made.deep * scale) / 2 };
}

/** The wall along the edge of a garden is as thick as this from the edge of it, and what stands within keeps so far from it. */
const WITHIN = 0.85;

const [STONES, PINE] = [['prop_stonesThree', 'prop_stonesLow', 'prop_stonesPair'], 'prop_pineIsland'];
/** How many cells of gravel there are to an island in it, and the most of them there are. */
const CELLS_TO_AN_ISLAND = 24;
const MOST_ISLANDS = 5;

/**
 * Sets the islands of moss and stones out in raked gravel: an odd number of them where there are several, never evenly
 * spread, the greatest off to one side; an old pine far back in one that is deep.
 */
function setStones(layout: Layout): void {
  const { ground, random } = layout;
  const { wide, deep } = ground;
  const inner = (wide - 2 * WITHIN) * (deep - 1 - WITHIN);
  let count = Math.min(MOST_ISLANDS, Math.max(1, Math.round(inner / CELLS_TO_AN_ISLAND)));
  if (count > 2 && count % 2 === 0) count--;
  const within = (model: string): [readonly [number, number], readonly [number, number]] => {
    const { a, b } = reachOf(model);
    return [
      [WITHIN + a, wide - WITHIN - a],
      [1.1 + b, deep - WITHIN - b],
    ];
  };
  const isLeft = random() < 0.5;
  for (let at = 0; at < count; at++) {
    const model = at === 1 && deep >= 9 ? PINE : STONES[at % STONES.length];
    const [us, vs] = within(model);
    const middle = (us[0] + us[1]) / 2;
    const aside: readonly [number, number] = isLeft ? [us[0], middle * 0.8] : [us[1] - (middle * 0.8 - us[0]), us[1]];
    const back: readonly [number, number] = [vs[0] + (vs[1] - vs[0]) * 0.55, vs[1]];
    const far: readonly [number, number] = isLeft ? [middle * 1.1, us[1]] : [us[0], middle * 0.9];
    const tried =
      (at === 0 && layout.putWithin(model, aside, vs)) ||
      (model === PINE && layout.putWithin(model, far, back)) ||
      layout.putWithin(model, us, vs);
    // Where the one meant has no room, a smaller one may have.
    if (!tried) layout.putWithin('prop_stonesPair', ...within('prop_stonesPair'));
  }
}

/** How long a run of stepping stones is, and how far to the side of their middle they keep all else, in cells. */
const STEPS_LONG = 3;
const STEPS_ASIDE = 0.8;

/** The points of a way that bends from one to the next, close together, and how far along it each lies. */
function wayThrough(points: readonly { readonly u: number; readonly v: number }[]) {
  const along: { readonly u: number; readonly v: number; readonly far: number }[] = [];
  const at = (index: number) => points[Math.max(0, Math.min(points.length - 1, index))];
  let far = 0;
  for (let leg = 0; leg + 1 < points.length; leg++) {
    const [a, b, c, d] = [at(leg - 1), at(leg), at(leg + 1), at(leg + 2)];
    for (let step = leg === 0 ? 0 : 1; step <= 24; step++) {
      const t = step / 24;
      const bend = (p: number, q: number, r: number, s: number) =>
        0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
      const spot = { u: bend(a.u, b.u, c.u, d.u), v: bend(a.v, b.v, c.v, d.v) };
      const last = along[along.length - 1];
      if (last) far += Math.hypot(spot.u - last.u, spot.v - last.v);
      along.push({ ...spot, far });
    }
  }
  return {
    long: far,
    spotAt: (wanted: number) =>
      along.reduce((best, one) => (Math.abs(one.far - wanted) < Math.abs(best.far - wanted) ? one : best)),
  };
}

/**
 * How far a thing is turned from facing the front to face a way, told to the right of whoever stands there and away
 * from them.
 */
function turnTowards(du: number, dv: number): number {
  return (Math.atan2(-du, -dv) * 180) / Math.PI;
}

const TREES_OF_ROJI = ['tree_maple', 'prop_bamboo', 'tree_maple'];
const BUSHES = ['bush_round', 'bush_leafy', 'bush_round', 'bush_wide'];
const TEA_HOUSE = 'prop_teaHouse';

/** Which cells of the edge of a garden walked through are left open for its gate, and where the way through it begins. */
function gateOf({ wide }: Ground, isLeft: boolean): number {
  return isLeft ? Math.floor(wide * 0.27) + 0.5 : wide - Math.floor(wide * 0.27) - 0.5;
}

/**
 * Sets out a garden walked through: a way of stepping stones that winds from the gate to the tea house, or to the
 * house past it, a basin to wash the hands at by it with a lantern behind, and maples and low bushes in the moss.
 */
function setRoji(layout: Layout, isLeft: boolean, isByHouse: boolean): void {
  const { ground } = layout;
  const { wide, deep } = ground;
  const gate = gateOf(ground, isLeft);
  const side = isLeft ? 1 : -1;
  const hut = reachOf(TEA_HOUSE);
  const isHoused = !isByHouse && wide >= 9 && deep >= 9;
  const hutAt = { u: isLeft ? wide - WITHIN - hut.a - 0.1 : WITHIN + hut.a + 0.1, v: deep - WITHIN - hut.b - 0.1 };
  if (isHoused) layout.put(TEA_HOUSE, hutAt.u, hutAt.v);
  const end = isHoused
    ? { u: hutAt.u + 0.45, v: hutAt.v - hut.b - 0.1 }
    : { u: isLeft ? wide * 0.68 : wide * 0.32, v: deep - (isByHouse ? 0.6 : 1.6) };
  // Straight in at the gate for one run of stones, and only then aside.
  const goIn = Math.min(STEPS_LONG, end.v - 1);
  const run = (from: { u: number; v: number }, to: { u: number; v: number }, middle: { u: number; v: number }) =>
    layout.stands.push({
      model: 'prop_steppingStones',
      u: middle.u,
      v: middle.v,
      turn: turnTowards(to.u - from.u, to.v - from.v),
    });
  run({ u: gate, v: 0 }, { u: gate, v: goIn }, { u: gate, v: goIn - STEPS_LONG / 2 });
  for (let v = 0; v < goIn; v += 0.5) layout.keep(gate, v, STEPS_ASIDE);
  const way = wayThrough([
    { u: gate, v: goIn },
    { u: (gate + end.u) / 2 - side * 0.3, v: goIn + (end.v - goIn) * 0.4 },
    end,
  ]);
  for (let far = 0; far < way.long; far += 0.5) {
    const { u, v } = way.spotAt(far);
    layout.keep(u, v, STEPS_ASIDE);
  }
  const runs = Math.max(1, Math.round(way.long / STEPS_LONG));
  for (let at = 0; at < runs; at++) {
    const [from, to] = [at, at + 1].map((one) => way.spotAt((way.long * one) / runs));
    run(from, to, way.spotAt((way.long * (at + 0.5)) / runs));
  }
  // The basin is stooped to from the way, on whichever side of it there is more room.
  const by = [0.5, 0.42, 0.6, 0.34].flatMap((share) => {
    const [at, on] = [way.spotAt(way.long * share), way.spotAt(way.long * share + 0.6)];
    const long = Math.hypot(on.u - at.u, on.v - at.v) || 1;
    const across = { u: -(on.v - at.v) / long, v: (on.u - at.u) / long };
    return [1, -1].map((hand) => ({ at, across: { u: across.u * hand, v: across.v * hand } }));
  });
  const basin = reachOf('prop_tsukubai');
  const clear = by.map(({ at, across }) => {
    const [u, v] = [at.u + across.u * 1.62, at.v + across.v * 1.62];
    const isIn = u > WITHIN + 0.8 && u < wide - WITHIN - 0.8 && v > 2 && v < deep - WITHIN - 0.8;
    return { u, v, across, room: isIn ? layout.roomAt(u, v, basin.a * 0.7, basin.b * 0.7) : -1 };
  });
  const place = clear.reduce((best, one) => (one.room > best.room + 0.05 ? one : best));
  if (place.room > -0.2) {
    layout.put('prop_tsukubai', place.u, place.v, turnTowards(-place.across.u, -place.across.v));
    const lamp = { u: place.u + place.across.u * 1.15, v: place.v + place.across.v * 1.15 };
    const isIn = lamp.u > WITHIN + 0.3 && lamp.u < wide - WITHIN - 0.3 && lamp.v < deep - WITHIN - 0.3 && lamp.v > 1.5;
    const spot = isIn ? lamp : { u: place.u + place.across.v * 1.2, v: place.v - place.across.u * 1.2 };
    layout.put('prop_stoneLantern', spot.u, spot.v);
  }
  const trees = Math.min(4, Math.max(1, Math.round((wide * deep) / 45)));
  for (let at = 0; at < trees; at++) {
    layout.putWithin(TREES_OF_ROJI[at % 3], [WITHIN + 0.7, wide - WITHIN - 0.7], [1.5, deep - WITHIN - 0.7], 0);
  }
  const bushes = Math.min(9, Math.round((wide * deep) / 16));
  for (let at = 0; at < bushes; at++) {
    layout.putWithin(BUSHES[at % 4], [WITHIN + 0.35, wide - WITHIN - 0.35], [1.2, deep - WITHIN - 0.35], 0.02);
  }
}

const TREES_OF_SHRINE = ['tree_spruce', 'tree_oak', 'tree_spruce', 'tree_fir'];
const HALL = 'prop_haiden';

/** How wide the way up to a shrine is paved, in cells: for its middle to be the middle of the ground. */
function paved({ wide }: Ground): number {
  return Math.round(wide) % 2 === 0 ? 2 : 3;
}

/**
 * Sets out the ground of a shrine: the gate over a paved way that runs straight to the hall, a box for offerings
 * before the hall, lanterns in pairs along the way, a trough to wash the hands at to one side of it, and old trees round
 * the edge.
 */
function setShrine(layout: Layout): void {
  const { ground, random } = layout;
  const { wide, deep } = ground;
  const middle = wide / 2;
  const half = paved(ground) / 2;
  const hall = reachOf(HALL);
  const hallAt = deep - 0.9 - hall.b;
  const before = hallAt - hall.b;
  layout.put(HALL, middle, hallAt);
  layout.stands.push({ model: 'prop_offertoryBox', u: middle, v: before + 0.13 });
  layout.stands.push({ model: 'prop_torii', u: middle, v: 1.5 });
  for (let v = 0; v < before; v += 0.5) layout.keep(middle, v, half + 0.15, 0.4);
  layout.keep(middle, 1.5, 1.7, 0.6);
  const pairs = Math.max(1, Math.floor((before - 1.2 - 3) / 3) + 1);
  for (let pair = 0; pair < pairs; pair++) {
    const v = 3 + (pair * Math.max(0, before - 1.2 - 3)) / Math.max(1, pairs - 1);
    for (const at of [-1, 1]) {
      const u = middle + at * (half + 0.62);
      if (u > 0.6 && u < wide - 0.6) layout.put('prop_stoneLantern', u, v);
    }
  }
  // The trough stands off the way, before the hall, clear of the lanterns along it.
  const basin = reachOf('prop_chozuya');
  const aside = half + 1.35 + basin.b;
  const hand = random() < 0.5 ? 1 : -1;
  if (middle - aside - basin.b > 0.2 && before > 5) {
    const u = middle + hand * aside;
    const v = Math.min(4.6, before - 1.5);
    layout.stands.push({ model: 'prop_chozuya', u, v, turn: turnTowards(-hand, 0) });
    layout.keep(u, v, basin.b, basin.a);
  }
  const rim: { u: number; v: number }[] = [];
  for (let v = 0.9; v < deep - 0.5; v += 2.3) rim.push({ u: 0.9, v }, { u: wide - 0.9, v });
  for (let u = 3; u < wide - 2.4; u += 2.4) rim.push({ u, v: deep - 0.6 });
  rim.forEach(({ u, v }, at) => {
    const [x, y] = [u + layout.between(-0.25, 0.25), v + layout.between(-0.4, 0.4)];
    // The crown of a tree reaches over what is by it; only its trunk is kept clear of that.
    if (layout.roomAt(x, y, 0.55, 0.55) < 0) return;
    layout.stands.push({ model: TREES_OF_SHRINE[at % 4], u: x, v: y, turn: Math.floor(random() * 12) * 30 });
    layout.keep(x, y, 0.8);
  });
}

/** What grows in a jungle besides its trees, the first the most often. */
const UNDERGROWTH = [
  ...['prop_fernClump', 'prop_broadLeaves', 'bush_leafy', 'prop_fernClump', 'prop_tangledVines', 'prop_broadLeaves'],
];
const [JUNGLE_TREE, JUNGLE_LOG] = ['prop_buttressTree', 'prop_jungleLog'];
/** How many cells of a jungle there are to a tree, by how thickly it grows, and to what grows under them. */
const CELLS_TO_A_TREE: Readonly<Record<Thickness, number>> = { 1: 22, 2: 13, 3: 8 };
const CELLS_TO_A_BUSH: Readonly<Record<Thickness, number>> = { 1: 9, 2: 5, 3: 3 };
/**
 * How far to either side of the middle of its path a jungle is kept from it, and how far out the path itself goes, in
 * cells: wide enough for a piece to go along it, its edges worn.
 */
const PATH_CLEAR = 0.85;
/**
 * How far what has to be walked round keeps from the middle of the path, for no cell that runs through to be covered by
 * it, in cells.
 */
const PIECE_HALF = 0.62;
/**
 * How far what has to be walked round keeps from the middle of a cell of a house or of what is built up: a cell is left
 * to walk along it, past its doors.
 */
const PAST_HOUSE = 1.45;
const PATH_HALF = 0.7;
const PATH_ROUGH = 0.55;

/** The path through a jungle, from the side it is come into by to the one across, bending to one side and then the other. */
function jungleWay({ ground: { wide, deep }, random }: Layout) {
  const within = (share: number) => 1.2 + (wide - 2.4) * share;
  const isLeft = random() < 0.5;
  const aside = (share: number) => within(isLeft ? share : 1 - share);
  return wayThrough([
    { u: aside(0.3 + 0.2 * random()), v: -0.5 },
    { u: aside(0.12 + 0.2 * random()), v: deep * 0.33 },
    { u: aside(0.68 + 0.2 * random()), v: deep * 0.68 },
    { u: aside(0.45 + 0.25 * random()), v: deep + 0.5 },
  ]);
}

/**
 * Sets out a jungle: a path that bends through it, wide enough to walk, tall trees on buttresses, a trunk fallen here and there,
 * and ferns, creepers and leaves as long as an arm wherever there is ground left.
 */
function setJungle(layout: Layout, way: ReturnType<typeof wayThrough>, thickness: Thickness): void {
  const { ground, random, houses } = layout;
  const { wide, deep } = ground;
  const path = Array.from({ length: Math.floor(way.long / 0.3) + 1 }, (_, at) => way.spotAt(at * 0.3));
  for (const { u, v } of path) layout.keep(u, v, PATH_CLEAR);
  /** Whether a piece goes past something in the way that takes so much ground to either side of its middle. */
  const isPassed = (u: number, v: number, half: number) => {
    const isApart = (least: number) => (at: { readonly u: number; readonly v: number }) =>
      Math.max(Math.abs(at.u - u), Math.abs(at.v - v)) >= half + least;
    return path.every(isApart(PIECE_HALF)) && houses.every(isApart(PAST_HOUSE));
  };
  const area = wide * deep;
  const grow = (model: string, room: number, edge: number, turnStep: number): void => {
    const made = placeableModelOf(model);
    const half = made?.blocksMove ? made.size / 2 : 0;
    let best: { readonly u: number; readonly v: number; readonly worth: number } | null = null;
    for (let tries = 0; tries < 24; tries++) {
      const [u, v] = [layout.between(edge, wide - edge), layout.between(edge, deep - edge)];
      const free = layout.roomAt(u, v, room, room);
      const worth = Math.min(free, 0.8) + 0.5 * random();
      if (free >= 0 && (half === 0 || isPassed(u, v, half)) && (!best || worth > best.worth)) best = { u, v, worth };
    }
    if (!best) return;
    layout.stands.push({ model, u: best.u, v: best.v, turn: Math.floor(random() * (360 / turnStep)) * turnStep });
    layout.keep(best.u, best.v, room);
  };
  // The crown of a tree reaches over what is by it; only its foot is kept clear of that. Trees stand square, for the ground they take to be told.
  for (let at = 0; at < Math.round(area / CELLS_TO_A_TREE[thickness]); at++) grow(JUNGLE_TREE, 0.75, 0.8, 90);
  for (let at = 0; at < Math.round(area / 70); at++) grow(JUNGLE_LOG, 1, 1.1, 15);
  for (let at = 0; at < Math.round(area / CELLS_TO_A_BUSH[thickness]); at++)
    grow(UNDERGROWTH[at % UNDERGROWTH.length], 0.42, 0.5, 15);
}

function fillOf(textureId: TextureId, rotation = 0): FillStyle {
  return { type: 'texture', textureId, scale: 1, rotation };
}

/**
 * Whether a cell lies along the side of a box a garden is looked at from, the two corners of it aside, which its walls
 * run on to.
 */
function isAlongFront(cell: number, { box, front }: GardenPlan, grid: CellGrid): boolean {
  const { col, row } = cellColRow(grid, cell);
  const [left, top] = [col - box.col, row - box.row];
  const [right, foot] = [box.width - 1 - left, box.height - 1 - top];
  if (isAcross(front)) return (front === 's' ? foot : top) === 0 && left > 0 && right > 0;
  return (front === 'e' ? right : left) === 0 && top > 0 && foot > 0;
}

/** The walls a garden is closed in by, or none for the ground of a shrine, which trees stand round. */
const ROUND: Readonly<Record<GardenKind, string | null>> = {
  raked: 'clay_fence',
  roji: 'bamboo_fence',
  shrine: null,
  jungle: null,
};

/** Lays a garden out on a map, over everything but the houses there: the very same from the same plan. */
export function gardenLaid(plan: GardenPlan, built: BuiltCells, gardener: Gardener): GardenLaid {
  const { kind, front, seed, box } = plan;
  const { grid, newId, nameOf, gate: wicket, isBuiltUp } = gardener;
  const { edge, inside } = cellsOfBox(box, grid);
  const cells = [...edge, ...inside];
  const isGrown = kind === 'jungle' && isBuiltUp !== undefined;
  const taken = new Set([...takenIn(box, built, grid), ...(isGrown ? cells.filter(isBuiltUp) : [])]);
  const ground = new Ground(cells, front, grid);
  const layout = new Layout(ground, taken, cells, seededRandom(seed));
  const isLeft = layout.random() < 0.5;
  const isByHouse = kind === 'roji' && housesAlong(box, built, grid)[ACROSS_FROM[front]] > 1;
  const way = kind === 'jungle' ? jungleWay(layout) : null;
  if (way) setJungle(layout, way, plan.thickness ?? 2);
  else if (kind === 'raked') setStones(layout);
  else if (kind === 'roji') setRoji(layout, isLeft, isByHouse);
  else setShrine(layout);

  const floors = new Map<number, FillStyle>();
  const lay = ground.turn;
  const isHex = isHexGrid(grid.type);
  for (const cell of cells) {
    if (taken.has(cell)) continue;
    const at = ground.of(cell);
    if (way) floors.set(cell, fillOf('root_litter'));
    else if (kind === 'roji') floors.set(cell, fillOf('moss_ground'));
    else if (kind === 'shrine') {
      const isWay = Math.abs(at.u - ground.wide / 2) < paved(ground) / 2;
      const isBefore = at.v < ground.deep - 0.9 - reachOf(HALL).b * 1.5;
      floors.set(cell, isWay && isBefore ? fillOf('shrine_paving', lay % 180) : fillOf('fine_gravel'));
    } else if (isAlongFront(cell, plan, grid))
      floors.set(cell, isHex ? fillOf('black_pebbles') : fillOf('garden_gutter', lay));
    else floors.set(cell, fillOf('raked_gravel', lay % 180));
  }

  // The ground runs on up to the walls of a house it lies by, half of whose cells are out of doors.
  const last = new Map(floors);
  for (const [cell, fill] of last) {
    for (const near of aroundCell(grid, cell)) {
      if (built.has(near) && !floors.has(near)) floors.set(near, kind === 'raked' ? fillOf('black_pebbles') : fill);
    }
  }

  const round = placeableModelOf(ROUND[kind] ?? '');
  const gate = gateOf(ground, isLeft);
  const alongFront = edge.filter((cell) => isAlongFront(cell, plan, grid));
  const offGate = (cell: number) => Math.abs(ground.of(cell).u - gate);
  const opened = kind === 'raked' ? alongFront : [...alongFront].sort((a, b) => offGate(a) - offGate(b)).slice(0, 1);
  const isOpen = (cell: number) => opened.includes(cell);
  // By a house its own wall closes the garden off, and nothing is put up against that.
  const isByWall = (cell: number) => kind === 'roji' && besideCell(grid, cell).some((near) => built.has(near));
  const walled = edge.filter((cell) => !taken.has(cell) && !isOpen(cell) && !isByWall(cell));
  const walls = round ? wallsOver(walled, bundledThing(round, nameOf(round)).look, { grid, newId }) : [];
  const stood = layout.stands.flatMap(({ model, u, v, turn = 0 }): SceneThing[] => {
    const made = placeableModelOf(model);
    if (!made) return [];
    const spot = ground.at(u, v);
    return [{ ...bundledThing(made, nameOf(made)), id: newId(), ...spot, turn: wholeTurn(ground.turn + turn) }];
  });
  const gates = opened
    .filter((cell) => kind === 'roji' && !taken.has(cell))
    .map((cell) => doorAcross(cell, isAcross(front) ? 0 : 90, wicket.look, { grid, newId }));
  const group = groupOf(plan, newId);
  const things = [...walls, ...gates, ...stood].map((thing) => ({ ...thing, group }));
  return { things, floors, path: way && trodden(way, ground, group) };
}

/** The path of a jungle as it is painted, under the id of the garden it goes through, from one edge of that to the other. */
function trodden(way: ReturnType<typeof wayThrough>, ground: Ground, id: string): SoftStroke {
  const points = Array.from({ length: Math.ceil(way.long / 0.25) + 1 }, (_, at) => way.spotAt(at * 0.25))
    .filter(({ v }) => v > 0.1 && v < ground.deep - 0.1)
    .flatMap(({ u, v }) => {
      const { x, y } = ground.at(u, v);
      return [x, y];
    });
  return { id, fill: fillOf('jungle_soil'), radius: PATH_HALF, rough: PATH_ROUGH, points };
}

const GROUP = 'garden';

/** What the things of a garden are grouped as: all it was laid out by, for it to be laid out anew however long after. */
function groupOf({ kind, front, seed, box, thickness }: GardenPlan, newId: () => string): string {
  const grown = thickness === undefined ? [] : [thickness];
  return [GROUP, kind, front, seed, box.col, box.row, box.width, box.height, ...grown, newId()].join(':');
}

/** The plan of the garden a group of things is, or null for any other. */
export function gardenOf(group: string | undefined): GardenPlan | null {
  const [head, kind, front, ...told] = (group ?? '').split(':');
  if (head !== GROUP || !GARDEN_KINDS.includes(kind as GardenKind) || !SIDES.includes(front as Side)) return null;
  const [seed, col, row, width, height] = told.map(Number);
  if (![seed, col, row, width, height].every(Number.isSafeInteger) || width < 1 || height < 1) return null;
  const thickness = told.length > 6 ? THICKNESSES.find((one) => one === Number(told[5])) : undefined;
  const plan = { kind: kind as GardenKind, front: front as Side, seed, box: { col, row, width, height } };
  return thickness ? { ...plan, thickness } : plan;
}

/** What the things of a garden are grouped as once it was moved by so many cells. */
export function gardenMovedTo(group: string, cols: number, rows: number): string {
  const plan = gardenOf(group);
  if (!plan) return group;
  const { box } = plan;
  return groupOf({ ...plan, box: { ...box, col: box.col + cols, row: box.row + rows } }, () =>
    group.split(':').at(-1)!
  );
}

/** The cells of a garden that lie on a map. */
export function cellsOfGarden({ box }: Pick<GardenPlan, 'box'>, grid: CellGrid): Set<number> {
  const { edge, inside } = cellsOfBox(box, grid);
  return new Set([...edge, ...inside]);
}

/** Whether a cell lies within the box a garden was laid out in. */
export function isInGarden({ box }: Pick<GardenPlan, 'box'>, cell: number, grid: CellGrid): boolean {
  const { col, row } = cellColRow(grid, cell);
  return col >= box.col && row >= box.row && col < box.col + box.width && row < box.row + box.height;
}

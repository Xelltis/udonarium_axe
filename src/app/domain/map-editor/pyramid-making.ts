import { clamp } from '@axe/core/util/clamp';
import { type Flight, stairsLaid } from '@axe/domain/map-editor/ground-shapes';
import { type Fitter, roomFitted } from '@axe/domain/map-editor/room-fitting';
import { openedAt, roomBuilt, withoutBuilt } from '@axe/domain/map-editor/room-making';
import { floorOfKind, roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtKindOf, builtOn, type CellBox, cellsOfBox, cellsUnderThing, roomAt } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import type { TextureId } from '@axe/domain/media/texture-catalog';
import { type Side, SIDE_STEPS, SIDES } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL } from '@axe/domain/tabletop/ground/ground-treads';
import { layTreads, overlaid, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import { boardExtentPx } from '@axe/domain/tabletop/map-grid';

/** How many steps of stone a pyramid may be built of, one upon the other. */
export const PYRAMID_TIERS = [3, 5, 7, 9] as const;
export type PyramidTiers = (typeof PYRAMID_TIERS)[number];

/** A pyramid as it was asked for: round which cell, how many cells out from that its foot goes, which way its stair lies, of how many steps, and whether a shrine stands on it. */
export interface PyramidPlan {
  readonly middle: number;
  readonly reach: number;
  readonly toward: MapSpot;
  readonly tiers: PyramidTiers;
  readonly hasShrine: boolean;
  readonly seed: number;
}

/** The least and the most each step of it is high, in cells, and how far in from the one under it each stands at least. */
const TIER_TALL = { least: 0.5, most: 1 } as const;
const LEAST_IN = 0.5;
/** How much of the top is left to walk round the shrine on, and how far out a top with none goes from its middle, in cells. */
const ROUND_SHRINE = 0.75;
const BARE_TOP = 1.5;
/** How far in each step stands at least for a pyramid to have the larger shrine on it, with room for a pedestal. */
const GREAT_IN = 0.6;
/** From how far out at its foot a pyramid has the wider stair, in cells. */
const WIDE_STAIR_FROM = 7;
const TREAD = 1 / GROUND_TREADS_PER_CELL;

const STONE: TextureId = 'temple_paving';

/** How far out the foot of a pyramid of so many steps goes at least, in cells. */
export function leastReach(tiers: PyramidTiers, hasShrine: boolean): number {
  return Math.ceil(topOf(hasShrine ? 3 : null) + (tiers - 1) * LEAST_IN - 0.5);
}

/** How wide the shrine of a pyramid is, its walls among it, in cells: as large as its steps leave room for; null for none. */
function shrineWide({ reach, tiers, hasShrine }: PyramidPlan): number | null {
  if (!hasShrine) return null;
  return reach + 0.5 - topOf(5) >= (tiers - 1) * GREAT_IN ? 5 : 3;
}

/** How far out from its middle the top of a pyramid goes, in cells, for a shrine so wide or none to stand on it. */
function topOf(shrine: number | null): number {
  return shrine === null ? BARE_TOP : shrine / 2 + ROUND_SHRINE;
}

/** How a pyramid lies over a board: how far out each of its steps goes, and the stair up it. */
export class PyramidShape {
  readonly middle: MapSpot;
  readonly side: Side;
  /** How far out from the middle each step goes, from the lowest, in cells. */
  readonly outs: readonly number[];
  /** How high each step is, in cells: the higher the further in it stands, for the stair to climb as steeply as may be walked. */
  readonly tierTall: number;

  constructor(
    private readonly grid: CellGrid,
    private readonly plan: PyramidPlan
  ) {
    const { x, y } = cellCenterOf(grid, plan.middle);
    this.middle = { x: x / grid.sizePx, y: y / grid.sizePx };
    const { toward, tiers, reach } = plan;
    this.side = SIDES.reduce((best, one) => {
      const along = (side: Side) => toward.x * SIDE_STEPS[side].dx + toward.y * SIDE_STEPS[side].dy;
      return along(one) > along(best) + 1e-6 ? one : best;
    });
    const foot = reach + 0.5;
    const into = Math.floor((foot - topOf(shrineWide(plan))) / (tiers - 1) / TREAD) * TREAD;
    this.outs = Array.from({ length: tiers }, (_, tier) => foot - tier * into);
    this.tierTall = clamp(Math.floor(into / (TREAD / 2)) * (TREAD / 2), TIER_TALL.least, TIER_TALL.most);
  }

  /** The stair up it, from the ground before it straight to the top, passing each step at its edge. */
  flight(low: number): Flight {
    const { dx, dy } = SIDE_STEPS[this.side];
    const [foot, top] = [this.outs[0], this.outs.at(-1)!];
    const out = foot + (this.outs[0] - this.outs[1]) + 2 * TREAD;
    return {
      foot: { x: this.middle.x + dx * out, y: this.middle.y + dy * out },
      way: { x: -dx, y: -dy },
      length: out - top,
      width: this.plan.reach >= WIDE_STAIR_FROM ? 3 : 2,
      low,
      high: low + this.plan.tiers * this.tierTall,
    };
  }

  /** How many steps of it a point of the board lies on; none off it. */
  tierAt({ x, y }: MapSpot): number {
    const far = Math.max(Math.abs(x - this.middle.x), Math.abs(y - this.middle.y));
    return this.outs.filter((out) => far < out).length;
  }

  /** Whether all of it, its stair as well, lies on the board. */
  isOnBoard(): boolean {
    const { cols, rows, type } = this.grid;
    const { widthPx, heightPx } = boardExtentPx({ width: cols, height: rows }, { type, sizePx: 1 });
    const { foot } = this.flight(0);
    const reaches = (at: 'x' | 'y') => [this.middle[at] - this.outs[0], this.middle[at] + this.outs[0], foot[at]];
    const isIn = (all: readonly number[], far: number) => all.every((one) => one >= -1e-6 && one <= far + 1e-6);
    return isIn(reaches('x'), widthPx) && isIn(reaches('y'), heightPx);
  }

  /** The cells any of it lies on: those of hexes round its foot are only part under it. */
  cells(): Set<number> {
    const { grid, middle, outs } = this;
    const cells = new Set<number>();
    const first = (at: number) => Math.floor((at - outs[0]) / TREAD);
    const last = (at: number) => Math.ceil((at + outs[0]) / TREAD);
    for (let b = first(middle.y); b < last(middle.y); b++) {
      for (let a = first(middle.x); a < last(middle.x); a++) {
        const [x, y] = [(a + 0.5) * TREAD, (b + 0.5) * TREAD];
        const cell = this.tierAt({ x, y }) > 0 ? cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx) : -1;
        if (cell >= 0) cells.add(cell);
      }
    }
    return cells;
  }

  /** The cells of the shrine on top of it, walls and all; null for one with none. */
  shrineBox(): CellBox | null {
    const wide = shrineWide(this.plan);
    if (wide === null) return null;
    const { col, row } = cellColRow(this.grid, this.plan.middle);
    return { col: col - (wide - 1) / 2, row: row - (wide - 1) / 2, width: wide, height: wide };
  }
}

/** The chunks of the ground that change where a pyramid is built on it, every step level on the height of the ground under its middle. */
export function pyramidGround(
  plan: PyramidPlan,
  chunks: readonly GroundChunkData[],
  under: number,
  grid: CellGrid
): GroundChunkData[] {
  const shape = new PyramidShape(grid, plan);
  const { middle, outs } = shape;
  const low = Math.round(under / TREAD) * TREAD;
  const places: TreadPlace[] = [];
  const first = (at: number) => Math.max(0, Math.floor((at - outs[0]) / TREAD));
  const last = (at: number) => Math.ceil((at + outs[0]) / TREAD);
  const spotOf = (a: number, b: number): MapSpot => ({ x: (a + 0.5) * TREAD, y: (b + 0.5) * TREAD });
  for (let b = first(middle.y); b < last(middle.y); b++) {
    for (let a = first(middle.x); a < last(middle.x); a++) {
      const { x, y } = spotOf(a, b);
      if (cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx) >= 0 && shape.tierAt({ x, y }) > 0) places.push([a, b]);
    }
  }
  const stepped = layTreads(chunks, places, (a, b) => ({
    height: low + shape.tierAt(spotOf(a, b)) * shape.tierTall,
    ...{ face: 'mossy' as const, dressed: false },
  }));
  const built = overlaid(chunks, stepped);
  const climbed = stairsLaid(built, groundSurfaceOf(built), grid, shape.flight(low), 'mossy');
  return overlaid(stepped, climbed);
}

/** What stands on a map once a pyramid is built there, and what its cells are laid with: a shrine on its top come into from the stair, and nothing of what was built or fitted out where it lies. */
export function pyramidStood(
  plan: PyramidPlan,
  things: readonly SceneThing[],
  fitter: Fitter
): { readonly things: SceneThing[]; readonly floors: ReadonlyMap<number, TextureId> } {
  const { grid } = fitter;
  const shape = new PyramidShape(grid, plan);
  const cells = shape.cells();
  const isGone = (thing: SceneThing) =>
    thing.fitting === true &&
    !builtKindOf(thing) &&
    cellsUnderThing({ ...thing, width: 1, depth: 1 }, grid).some((cell) => cells.has(cell));
  const rest = withoutBuilt(things, cells, fitter).filter((thing) => !isGone(thing));
  const floors = new Map<number, TextureId>([...cells].map((cell) => [cell, STONE]));
  const box = shape.shrineBox();
  if (!box) return { things: rest, floors };
  const style = roomStyleOf('templeGallery');
  const walled = roomBuilt(rest, box, style, style.height, fitter);
  const { inside } = cellsOfBox(box, grid, style.wall);
  const entered = withWayIn(walled, plan, shape, box, fitter);
  const room = roomAt(builtOn(entered, grid), grid, inside[Math.floor(inside.length / 2)]);
  const kind = style.kinds.find(({ id }) => id === 'shrineCell');
  const fitted = room && kind && roomFitted(entered, room, style, kind, style.height, plan.seed, fitter);
  for (const cell of inside) floors.set(cell, floorOfKind(style, kind ?? null));
  return { things: fitted ?? entered, floors };
}

/** The shrine with its doorway in the middle of the wall the stair comes up to. */
function withWayIn(
  things: readonly SceneThing[],
  { middle }: PyramidPlan,
  { side }: PyramidShape,
  { width }: CellBox,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const { dx, dy } = SIDE_STEPS[side];
  const built = builtOn(things, grid);
  const at = cellCenterOf(grid, middle);
  const before = [...built.keys()].map((cell) => {
    const { x, y } = cellCenterOf(grid, cell);
    const [across, down] = [(x - at.x) / grid.sizePx, (y - at.y) / grid.sizePx];
    return { cell, out: across * dx + down * dy, aside: Math.abs(across * dy - down * dx) };
  });
  const facing = before.filter(({ out, aside }) => out > 0.5 && out <= width && aside < 0.6);
  if (facing.length < 1) return [...things];
  const { cell } = facing.reduce((best, one) => (one.aside < best.aside - 1e-6 ? one : best));
  return openedAt(things, cell, 'door', [], fitter, 'door_templeway');
}

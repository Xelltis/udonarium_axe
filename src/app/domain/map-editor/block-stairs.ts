import type { Flight } from '@axe/domain/map-editor/ground-shapes';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import type { StepMark } from '@axe/domain/map-editor/step-marks';
import { type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import type { GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';

/*
 * The ground has stairs cut into it. Over a storey there is no ground to cut, and a stair is built there of blocks, one to
 * a step, that are picked and moved as one.
 */

/** What a stair of blocks may be built of. */
export const STAIR_FACES = [
  'timber',
  'masonry',
  'rampart',
  'concrete',
  'plating',
] as const satisfies readonly GroundFace[];

/** How far each step of a stair of blocks goes in, in cells, and how many cells the picture of what it is made of spans. */
const GOING_CELLS = 0.5;
const TILE_CELLS = 2;

/** The steps a stair is built of from the floor up, as wide as the flight, each a block as high as it is stepped onto. */
export function stepsOfFlight(
  { foot, way, length, width, low, high }: Flight,
  {
    group,
    name,
    picture,
    idOf,
  }: {
    readonly group: string;
    readonly name: string;
    /** What the steps are made of, as the room holds the picture of it. */
    readonly picture: string;
    readonly idOf: () => string;
  }
): SceneThing[] {
  const count = Math.max(1, Math.round(length / GOING_CELLS));
  const going = length / count;
  const turn = (Math.round((Math.atan2(way.y, way.x) * 180) / Math.PI) + 360) % 360;
  return Array.from({ length: count }, (_, at): SceneThing => {
    const far = (at + 0.5) * going;
    return {
      id: idOf(),
      ...{ x: foot.x + way.x * far, y: foot.y + way.y * far },
      ...{ width: going, depth: width, turn, lift: low },
      look: stepLook(name, ((high - low) * (at + 1)) / (count + 1), picture),
      ...{ group, step: true as const },
    };
  });
}

function stepLook(name: string, height: number, picture: string): ThingLook {
  const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
  return {
    ...plain,
    ...{ name, height, mode: TerrainViewState.ALL, locked: true },
    ...{ blocksSight: false, blocksLight: false, blocksClimb: false },
    images: { ...plain.images, wall: picture, floor: picture },
    ...{ tiledTexture: true, tileCellsWide: TILE_CELLS, tileCellsHigh: TILE_CELLS },
  };
}

/** The cells the steps of stairs lie in, each of them wherever any of it does. */
export function cellsUnderSteps(steps: readonly SceneThing[], grid: CellGrid): Set<number> {
  const cells = new Set<number>();
  for (const { x, y, width, depth, turn } of steps) {
    const angle = (turn * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const across = Math.max(1, Math.ceil(depth * 4));
    for (let at = 0; at < across; at++) {
      const aside = ((at + 0.5) / across - 0.5) * depth;
      for (const along of [-width / 4, width / 4]) {
        const [px, py] = [x + along * cos - aside * sin, y + along * sin + aside * cos];
        const cell = cellIndexAt(grid, px * grid.sizePx, py * grid.sizePx);
        if (cell >= 0) cells.add(cell);
      }
    }
  }
  return cells;
}

/** The stairs among things, each of its steps from the foot up, and the way it climbs as it is marked on the map. */
export function stairsAmong(
  things: readonly SceneThing[]
): { readonly steps: readonly SceneThing[]; readonly mark: StepMark }[] {
  const gathered = new Map<string, SceneThing[]>();
  for (const thing of things) {
    if (!thing.step) continue;
    const of = thing.group ?? thing.id;
    gathered.set(of, [...(gathered.get(of) ?? []), thing]);
  }
  return [...gathered.values()].map((found) => {
    const steps = found.sort((a, b) => a.look.height - b.look.height);
    const [foot, head] = [steps[0], steps[steps.length - 1]];
    const angle = (foot.turn * Math.PI) / 180;
    const length = Math.hypot(head.x - foot.x, head.y - foot.y) + foot.width;
    const middle = { x: (foot.x + head.x) / 2, y: (foot.y + head.y) / 2 };
    return { steps, mark: { kind: 'climb', ...middle, way: { x: Math.cos(angle), y: Math.sin(angle) }, length } };
  });
}

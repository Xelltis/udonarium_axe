import { type Flight, type FlightLook, lineBetween } from '@axe/domain/map-editor/ground-shapes';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { modelledLook, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { groundLiftOfBlock, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL, type GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import { isSpanModel, SPAN_THICK, spanModelOf } from '@axe/domain/tabletop/span-models';

/** A bridge as it is drawn out: a flight that climbs nothing, how high over the board it is walked, and how low the ground under it is. */
export interface Span extends Omit<Flight, 'low' | 'high'> {
  readonly top: number;
  readonly under: number;
}

const STEP = 1 / GROUND_TREADS_PER_CELL;
/** Ground less far apart than this, in cells, is of one height to whoever draws a bridge between. */
const LEVEL_WITHIN = 0.1;
/** How much higher one bank may be than the other for the bridge to come in level with it, a step down to the other, in cells. */
const STEP_UP = 1;
/** The least a bridge goes over, in cells. */
const SHORTEST = 0.5;

/**
 * The bridge drawn from one point of the ground to another, whichever way: from bank to bank over what lies lower between
 * them, no further, level with the banks. Drawn over ground that is nowhere lower, it is laid as high over it as told,
 * from end to end of what was drawn. Null where there is no room for one.
 */
export function spanBetween(
  ground: GroundSurface,
  grid: CellGrid,
  from: MapSpot,
  to: MapSpot,
  look: FlightLook
): Span | null {
  const line = lineBetween(grid, from, to, look);
  if (!line) return null;
  const heightAt = (far: number) => ground.heightAt(line.foot.x + line.way.x * far, line.foot.y + line.way.y * far);
  const inset = Math.min(0.5, line.length / 2);
  const banks = [heightAt(inset), heightAt(line.length - inset)];
  const between: number[] = [];
  for (let far = STEP / 2; far < line.length; far += STEP) between.push(heightAt(far));
  const under = Math.min(...between);
  const [low, high] = [Math.min(...banks), Math.max(...banks)];
  const isFlat = high - under <= LEVEL_WITHIN;
  // Both ends on banks are joined; from one bank out over what is lower it is a landing stage, level with that bank.
  const top = isFlat ? under + look.rise : low - under > LEVEL_WITHIN && high - low > STEP_UP ? low : high;
  const open = between.map((height) => height < top - LEVEL_WITHIN);
  const [first, last] = [open.indexOf(true), open.lastIndexOf(true)];
  const length = (last - first + 1) * STEP;
  if (first < 0 || length < SHORTEST) return null;
  const foot = { x: line.foot.x + line.way.x * first * STEP, y: line.foot.y + line.way.y * first * STEP };
  return { foot, way: line.way, length, width: look.width, top, under };
}

/** How far the ground lifts what stands on a map, in cells. */
function liftUnder(ground: GroundSurface, grid: CellGrid, { x, y, width, depth, turn }: SceneThing): number {
  const { sizePx } = grid;
  const location = { x: (x - width / 2) * sizePx, y: (y - depth / 2) * sizePx };
  return groundLiftOfBlock(ground, sizePx, { location, width, depth, rotate: turn }) / sizePx;
}

/** The thing a bridge stands on the map as, called by a name. */
export function thingOfSpan(
  span: Span,
  ground: GroundSurface,
  grid: CellGrid,
  { id, face, name }: { readonly id: string; readonly face: GroundFace; readonly name: string }
): SceneThing {
  const { foot, way, length, width, top } = span;
  const thing: ThingInHand = {
    width: length,
    depth: width,
    turn: (Math.round((Math.atan2(way.y, way.x) * 180) / Math.PI) + 360) % 360,
    lift: 0,
    look: modelledLook(spanModelOf(face), name, SPAN_THICK, false, false),
  };
  const middle = { x: foot.x + (way.x * length) / 2, y: foot.y + (way.y * length) / 2 };
  const laid = { ...thing, ...middle, id };
  return { ...laid, lift: top - SPAN_THICK - liftUnder(ground, grid, laid) };
}

export function isSpan({ look }: Pick<SceneThing, 'look'>): boolean {
  return isSpanModel(bundledNameOf(look.model));
}

/**
 * The things of a map once the ground under them is shaped otherwise: a bridge stays as high as it was over the board,
 * however deep the ground is dug under it, where anything else goes up and down with the ground it stands on.
 */
export function spansHeld(
  things: readonly SceneThing[],
  before: GroundSurface,
  after: GroundSurface,
  grid: CellGrid
): readonly SceneThing[] {
  let isChanged = false;
  const held = things.map((thing) => {
    if (!isSpan(thing)) return thing;
    const sunk = liftUnder(before, grid, thing) - liftUnder(after, grid, thing);
    if (Math.abs(sunk) < 1e-6) return thing;
    isChanged = true;
    return { ...thing, lift: thing.lift + sunk };
  });
  return isChanged ? held : things;
}

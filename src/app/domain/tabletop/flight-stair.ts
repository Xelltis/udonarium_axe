import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import type { DrawnBlock } from '@axe/domain/tabletop/drawn-block';

/** The stairs of one straight flight with a handrail over them, by the names of their models. */
const FLIGHTS: ReadonlySet<string> = new Set(['prop_grandStair', 'aged_grandStair']);

/** How many treads such a stair has from one floor up to the next, the last of them level with that. */
const TREADS = 14;
/** How high it leads, as a share of all its height, the handrail at its head being the rest. */
export const FLIGHT_SHARE = 2 / 2.78;

type Flight = Pick<DrawnBlock, 'depth' | 'height' | 'location' | 'modelIdentifier' | 'modelTurn' | 'rotate' | 'width'>;

/** Whether a model, by its name, is a stair of one straight flight. */
export function isFlightModel(name: string): boolean {
  return FLIGHTS.has(name);
}

/** Whether a block is a stair of one straight flight, each tread of it stood on as high as it is. */
export function climbsFlight({ modelIdentifier }: Pick<DrawnBlock, 'modelIdentifier'>): boolean {
  return !!modelIdentifier && isFlightModel(bundledMapModelName(modelIdentifier) ?? modelIdentifier);
}

/**
 * How high the tread under a point of a straight flight is over the foot of the stair, in table pixels: it is come onto
 * from the side its model faces, which is the south as made.
 */
export function flightHeightPxAt(stair: Flight, cellPx: number, x: number, y: number): number {
  const { location, width, depth, rotate, modelTurn, height } = stair;
  const [dx, dy] = [x - (location.x + (width * cellPx) / 2), y - (location.y + (depth * cellPx) / 2)];
  const turn = ((rotate + Number(modelTurn || 0)) * Math.PI) / 180;
  const long = Math.max(1, depth * cellPx);
  const climbed = 0.5 - (dy * Math.cos(turn) - dx * Math.sin(turn)) / long;
  const tread = Math.min(TREADS, Math.max(1, Math.ceil(climbed * TREADS - 1e-6)));
  return (tread / TREADS) * FLIGHT_SHARE * height * cellPx;
}

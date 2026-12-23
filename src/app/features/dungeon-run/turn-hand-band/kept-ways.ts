import type { HandUse } from '@axe/domain/rules5e/hand';
import { readKeptWay } from '@axe/domain/rules5e/spells-kept';

/** Whether a way of casting a spell keeps another in it, whose name tells it from the rest. */
export function isKeptWay({ way }: Pick<HandUse, 'way'>): boolean {
  return readKeptWay(way) !== undefined;
}

/**
 * The ways to choose from as chips of a spell that may keep another: all the others there are, and one for keeping one,
 * whichever that is, the spell itself being chosen out of a list.
 */
export function keptChipsOf(ways: readonly HandUse[], armed: HandUse): HandUse[] {
  const one = isKeptWay(armed) ? armed : ways.find(isKeptWay);
  return [...ways.filter((way) => !isKeptWay(way)), ...(one ? [one] : [])];
}

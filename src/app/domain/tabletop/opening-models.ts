import { DoorStyle } from '@axe/domain/tabletop/terrain';

/** The bundled models that open and shut as a door does, though they hang in no wall, and how each is told to open. */
const OPENING_BY_THEMSELVES: ReadonlyMap<string, DoorStyle> = new Map([['prop_floorHatch', DoorStyle.LIFT]]);

/** How a bundled model opens, for one that is opened and shut where it stands. */
export function openingStyleOf(model: string): DoorStyle {
  return OPENING_BY_THEMSELVES.get(model) ?? DoorStyle.NONE;
}

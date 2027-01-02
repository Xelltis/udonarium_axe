import { ROOM_STYLES } from '@axe/domain/map-editor/room-styles';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';

/** How near a door its steps stand, from the middle of the one to that of the other, in cells. */
const STEPS_WITHIN = 1.3;

/** The models of the steps houses have before their doors. */
const DOORSTEPS: ReadonlySet<string> = new Set(ROOM_STYLES.flatMap(({ doorstep }) => doorstep ?? []));

/** Whether a thing is the steps before a door that hangs at a point. */
export function isStepsTo(thing: SceneThing, door: MapSpot): boolean {
  const isNear = Math.hypot(thing.x - door.x, thing.y - door.y) < STEPS_WITHIN;
  return isNear && DOORSTEPS.has(bundledNameOf(thing.look.model));
}

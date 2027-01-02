import { seededRandom } from '@axe/core/util/seeded-random';
import { type Fitter, furnitureLaid } from '@axe/domain/map-editor/room-fitting';
import { roomRestyled, thingsInRoom } from '@axe/domain/map-editor/room-making';
import { cellsOn } from '@axe/domain/map-editor/room-sills';
import { ROOM_STYLES, type RoomKind, type RoomStyle } from '@axe/domain/map-editor/room-styles';
import type { MapRoom } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { streetLaid } from '@axe/domain/map-editor/street-side';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { wornAs } from '@axe/domain/map-editor/worn-things';
import { DungeonRoomRole } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';

/** The models of what lies about in a place left to itself, and of nothing else a room is fitted out with. */
const DEBRIS: ReadonlySet<string> = new Set(
  ROOM_STYLES.flatMap(({ debris = [], overgrowth = [] }) =>
    [...debris, ...overgrowth].flatMap(({ piece }) => FURNISHING_MODELS[piece] ?? [])
  )
);

/**
 * The things of a map with a room turned into what it is once nobody has lived in it for long, or back into what it was: its
 * walls and doors built again as `to` has them, what it was fitted out with where it stands, long used or new, and what
 * came down and blew in lying about in it, or none of that. What was put there by hand stays as it is.
 */
export function roomRuined(
  things: readonly SceneThing[],
  room: MapRoom,
  to: RoomStyle,
  kind: RoomKind | null,
  height: number,
  seed: number,
  fitter: Fitter
): SceneThing[] {
  const { grid } = fitter;
  const walled = roomRestyled(things, room, to, height, fitter);
  const own = new Set(thingsInRoom(walled, room, grid).filter(({ fitting, pinned }) => fitting && !pinned));
  const kept = walled
    .filter((thing) => !own.has(thing) || !DEBRIS.has(bundledNameOf(thing.look.model)))
    .map((thing) => (own.has(thing) ? wornAs(thing, to.aged) : thing));
  if (!to.debris) return kept;
  const standing = thingsInRoom(kept, room, grid).filter(({ lift }) => lift < 1);
  const random = seededRandom(seed);
  const taken = new Set(standing.flatMap((thing) => cellsOn(thing, grid)));
  const { furniture } = furnitureLaid(
    kept,
    room,
    kind ?? { role: DungeonRoomRole.Chamber },
    to,
    to.debris,
    { kept: taken, sills: standing },
    height,
    seed,
    random,
    fitter
  );
  const grown = to.overgrowth ? streetLaid(kept, room, { stands: to.overgrowth }, height, random, fitter) : [];
  return [...kept, ...furniture, ...grown];
}

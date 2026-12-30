import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { DUNGEON_KIT_IDS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import type { TerrainLightSpec } from '@axe/domain/tabletop/function-paint';
import { LIGHT_PRESETS, LightPreset } from '@axe/domain/tabletop/vision-types';
import { WALL_LOOKS_SEEN_THROUGH, type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** The looks a wall of a kit may be given by hand; a secret one is a door's, worn as the door is made. */
export const WALL_DRESSES = ['', 'window', 'grate', 'ruin', 'pier', 'stump', 'arch'] as const satisfies readonly (
  WallLook | ''
)[];

/** What all of several things are alike in, or null where they differ or there is none. */
export function alikeIn<T>(things: readonly SceneThing[], read: (thing: SceneThing) => T): T | null {
  if (things.length < 1) return null;
  const first = read(things[0]);
  return things.every((thing) => read(thing) === first) ? first : null;
}

/** Whether a thing is a wall drawn out of a kit of parts, which may be dressed as a window or a grate. */
export function isKitWall({ look: { model } }: Pick<SceneThing, 'look'>): boolean {
  return (DUNGEON_KIT_IDS as readonly string[]).includes(bundledMapModelName(model) ?? model);
}

/** The walls of a village made to join those beside them, as the walls of a kit do. */
export const VILLAGE_WALLS = ['timber_frame_wall', 'stone_room_wall', 'log_wall', 'plank_wall', 'hide_wall'] as const;

/** Whether a thing is a wall drawn joined to the walls beside it, of a kit or of a village. */
export function isJoinedWall(thing: Pick<SceneThing, 'look'>): boolean {
  return isKitWall(thing) || (VILLAGE_WALLS as readonly string[]).includes(bundledNameOf(thing.look.model));
}

/** What a wall wears dressed another way: one seen through no longer stops sight or light, and an arch is walked under. */
export function wallDressed(look: ThingLook, dress: WallLook | ''): ThingLook {
  const wasThrough = WALL_LOOKS_SEEN_THROUGH.includes(wallLookOf(look.wallLook) || 'pier');
  const through = dress !== '' && WALL_LOOKS_SEEN_THROUGH.includes(dress);
  const passage = dress === 'arch' ? 'open' : look.wallLook === 'arch' ? 'auto' : look.passage;
  if (through === wasThrough) return { ...look, wallLook: dress, passage };
  return { ...look, wallLook: dress, passage, blocksSight: !through, blocksLight: !through };
}

/** The light of a lamp of a kind, lit. */
export function lightOfPreset(preset: LightPreset, was: TerrainLightSpec): TerrainLightSpec {
  if (preset === LightPreset.CUSTOM) return { ...was, enabled: true, preset };
  const { brightRadius, dimRadius, color, angle, pitch, animation } = LIGHT_PRESETS[preset];
  return { ...was, enabled: true, preset, brightRadius, dimRadius, color, angle, pitch, animation };
}

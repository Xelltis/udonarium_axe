import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { DUNGEON_KIT_IDS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { isFrontLook, WALL_LOOKS_SEEN_THROUGH, type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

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
export const VILLAGE_WALLS = [
  ...(['timber_frame_wall', 'stone_room_wall', 'log_wall', 'plank_wall', 'hide_wall'] as const),
  ...(['plaster_wall', 'plaster_ruin_wall', 'shoji_wall', 'school_wall', 'school_ruin_wall', 'ship_wall'] as const),
  ...([
    'ship_rail_wall',
    'ship_baluster_wall',
    'mud_wall',
    'izba_wall',
    'amakan_wall',
    'shop_wall',
    'conv_wall',
    'tower_wall',
    'tower_parapet',
    'arcade_wall',
    'cafe_wall',
    'mansion_wall',
    'mansion_ruin_wall',
    'hospital_wall',
    'temple_wall',
    'temple_ruin_wall',
  ] as const),
] as const;

/** The walls and the fences round a garden, made to join in the same way, which close no room off. */
const GARDEN_WALLS: readonly string[] = ['clay_fence', 'bamboo_fence'];

/** Whether a thing is a wall or a fence round a garden. */
export function isGardenWall({ look }: Pick<SceneThing, 'look'>): boolean {
  return GARDEN_WALLS.includes(bundledNameOf(look.model));
}

/** Whether a thing is a wall drawn joined to the walls beside it, of a kit, of a village or round a garden. */
export function isJoinedWall(thing: Pick<SceneThing, 'look'>): boolean {
  if (isKitWall(thing) || isGardenWall(thing)) return true;
  return (VILLAGE_WALLS as readonly string[]).includes(bundledNameOf(thing.look.model));
}

/** The walls of a village that may have windows let into them, their model holding a part for one. */
const WINDOWED_WALLS: ReadonlySet<string> = new Set([
  'plaster_wall',
  'plaster_ruin_wall',
  'school_wall',
  'school_ruin_wall',
  'ship_wall',
  'mud_wall',
  'izba_wall',
  'amakan_wall',
  'shop_wall',
  'conv_wall',
  'tower_wall',
  'arcade_wall',
  'cafe_wall',
  'mansion_wall',
  'mansion_ruin_wall',
  'hospital_wall',
  'temple_wall',
]);
/** Those that may have a lattice let into them, as large as a door, for a side nobody passes by. */
const LATTICED_WALLS: ReadonlySet<string> = new Set(['mud_wall']);
/** Those that may have sliding panels in place of plaster, as between two rooms. */
const PANELLED_WALLS: ReadonlySet<string> = new Set(['plaster_wall', 'plaster_ruin_wall']);
/** Those that may have ports let into them for guns. */
const PORTED_WALLS: ReadonlySet<string> = new Set(['ship_wall', 'ship_rail_wall']);
/** Those that may be open to the street over a counter, as the front of a shop. */
const STALLED_WALLS: ReadonlySet<string> = new Set(['shop_wall', 'arcade_wall']);
/** Those of them whose windows are of paper, which lets the light through and nobody's eyes. */
const PAPERED_WALLS: ReadonlySet<string> = new Set(['plaster_wall', 'plaster_ruin_wall']);

/**
 * Whether a wall of a model may be dressed so, its model holding the part: every way but panels, ports and the fronts
 * of shops for the walls of a kit, and with windows, lattices, panels or ports for some of a village's.
 */
export function mayWear(model: string, dress: WallLook | ''): boolean {
  if (dress === '') return true;
  if ((DUNGEON_KIT_IDS as readonly string[]).includes(model))
    return dress !== 'panel' && dress !== 'port' && !isFrontLook(dress);
  if (isFrontLook(dress)) return STALLED_WALLS.has(model);
  if (dress === 'port') return PORTED_WALLS.has(model);
  if (dress === 'grate') return LATTICED_WALLS.has(model);
  return (dress === 'window' && WINDOWED_WALLS.has(model)) || (dress === 'panel' && PANELLED_WALLS.has(model));
}

/**
 * What a wall wears dressed another way: one seen through no longer stops sight or light, one of paper stops sight
 * alone, and an arch is walked under.
 */
export function wallDressed(look: ThingLook, dress: WallLook | ''): ThingLook {
  if (dress === 'window' && PAPERED_WALLS.has(bundledNameOf(look.model))) {
    return { ...look, wallLook: dress, blocksSight: true, blocksLight: false };
  }
  const wasThrough = WALL_LOOKS_SEEN_THROUGH.includes(wallLookOf(look.wallLook) || 'pier');
  const through = dress !== '' && WALL_LOOKS_SEEN_THROUGH.includes(dress);
  const passage = dress === 'arch' ? 'open' : look.wallLook === 'arch' ? 'auto' : look.passage;
  if (through === wasThrough) return { ...look, wallLook: dress, passage };
  return { ...look, wallLook: dress, passage, blocksSight: !through, blocksLight: !through };
}

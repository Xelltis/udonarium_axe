/** The bundled 3D models the walls, the arches and the doors of a place are drawn out of. */
export const DUNGEON_KIT_IDS = ['wall_cathedral'] as const;

export type DungeonKitId = (typeof DUNGEON_KIT_IDS)[number];

/** The stairs of a stone place, made facing the side they are climbed from to the south. */
export const DUNGEON_STAIR_IDS = ['stone_stairsUp', 'stone_stairsDown'] as const;

export type DungeonStairId = (typeof DUNGEON_STAIR_IDS)[number];

export type DungeonModelId = DungeonKitId | DungeonStairId;

/** The 3D models bundled with the app for the dungeons alone. */
export const DUNGEON_MODEL_IDS: readonly DungeonModelId[] = [...DUNGEON_KIT_IDS, ...DUNGEON_STAIR_IDS];

/** Whether a bundled model's name is one of a dungeon's. */
export function isDungeonModel(id: string): id is DungeonModelId {
  return (DUNGEON_MODEL_IDS as readonly string[]).includes(id);
}

/** Where a bundled model of a dungeon is served from, beside the page. */
export function dungeonModelUrl(id: DungeonModelId): string {
  return `assets/models/dungeon/${id}.glb`;
}

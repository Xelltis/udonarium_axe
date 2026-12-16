/** The 3D models bundled with the app that the walls of a dungeon to be explored are drawn as. */
export const DUNGEON_MODEL_IDS = ['wall_cathedral'] as const;

export type DungeonModelId = (typeof DUNGEON_MODEL_IDS)[number];

/** Whether a bundled model's name is one of a dungeon's. */
export function isDungeonModel(id: string): id is DungeonModelId {
  return (DUNGEON_MODEL_IDS as readonly string[]).includes(id);
}

/** Where a bundled model of a dungeon is served from, beside the page. */
export function dungeonModelUrl(id: DungeonModelId): string {
  return `assets/models/dungeon/${id}.glb`;
}

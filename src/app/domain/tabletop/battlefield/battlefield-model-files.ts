import type { BattlefieldModelId } from '@axe/domain/tabletop/battlefield/battlefield-models';

/** The groves of a season and of a land, each made to the ground of the ordinary grove it is named after. */
type GroveFile =
  `${Extract<BattlefieldModelId, `grove_${string}`>}${'Spring' | 'Autumn' | 'Winter' | 'Desert' | 'Marsh' | 'Burnt'}`;

/** The mountains of a land, each made to the measures of the one of green country it is named after. */
type MountainFile = `${Extract<BattlefieldModelId, `mount_${string}`>}${'Snow' | 'Desert' | 'Volcano'}`;

/** The name of a 3D model bundled with the app for a battlefield, which its file is named by. */
export type BattlefieldModelFile = BattlefieldModelId | GroveFile | MountainFile;

/**
 * The 3D models bundled with the app for a battlefield, a unit of each to the cell: the houses, the
 * shop, the inn and the church of a tiled town, stretched to the lots they stand on with their fronts
 * to the south; the groves of the woods, for the year round, for each season that turns them and for the
 * lands whose woods are others; the planks of a bridge and of a pier, laid from west to east; and the
 * mountains of green country, of snow, of desert and of a volcano, on squares of one to four cells, their
 * feet running out to nothing inside their boxes so that one runs into the next. A grove keeps its trees to
 * the north of its cells, so that the face of a piece standing in the middle of one is seen.
 */
export const BATTLEFIELD_MODEL_FILES = [
  'house_small',
  'house_long',
  'house_large',
  'shop_front',
  'inn_house',
  'church_steeple',
  'grove_single',
  'grove_singleSpring',
  'grove_singleAutumn',
  'grove_singleWinter',
  'grove_singleDesert',
  'grove_singleMarsh',
  'grove_singleBurnt',
  'grove_quad',
  'grove_quadSpring',
  'grove_quadAutumn',
  'grove_quadWinter',
  'grove_quadDesert',
  'grove_quadMarsh',
  'grove_quadBurnt',
  'bridge_wood',
  'pier_wood',
  'mount_crag',
  'mount_cragSnow',
  'mount_cragDesert',
  'mount_cragVolcano',
  'mount_low',
  'mount_lowSnow',
  'mount_lowDesert',
  'mount_lowVolcano',
  'mount_high',
  'mount_highSnow',
  'mount_highDesert',
  'mount_highVolcano',
  'mount_great',
  'mount_greatSnow',
  'mount_greatDesert',
  'mount_greatVolcano',
] as const satisfies readonly BattlefieldModelFile[];

/** Whether a bundled model's name is one of a battlefield's. */
export function isBattlefieldModel(id: string): id is BattlefieldModelFile {
  return (BATTLEFIELD_MODEL_FILES as readonly string[]).includes(id);
}

/** Where a bundled model of a battlefield is served from, beside the page. */
export function battlefieldModelUrl(id: BattlefieldModelFile): string {
  return `assets/models/battlefield/${id}.glb`;
}

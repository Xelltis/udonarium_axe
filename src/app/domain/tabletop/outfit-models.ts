/** A model a map is set out with: how wide, deep and tall it was made, how many cells across it stands, and whether it is walked round and hides what is behind it. */
export type OutfitRow = readonly [
  id: string,
  wide: number,
  deep: number,
  tall: number,
  size: number,
  blocksMove: boolean,
  blocksSight: boolean,
];

/** The 3D models bundled with the app for whoever sets a map out by hand; no generator stands any of them. */
export const OUTFIT_MODELS: readonly OutfitRow[] = [
  ['prop_tent', 2, 2.009, 1.48, 2, true, true],
  ['prop_bedroll', 1, 2, 0.27, 2, false, false],
  ['prop_woodpile', 1.2, 0.918, 0.98, 1.2, true, false],
  ['prop_stump', 1.146, 1.03, 0.657, 1.15, true, false],
  ['prop_fallenLog', 2.02, 1, 0.66, 2, true, false],
  ['prop_noticeBoard', 1.4, 0.8, 1.58, 1.4, true, false],
  ['prop_gravestone', 1, 2, 0.88, 2, true, false],
  ['prop_rowboat', 2.029, 1, 0.56, 2, true, false],
  ['prop_throne', 1, 1, 1.825, 1, true, false],
  ['prop_banquetTable', 3, 1, 1.017, 3, true, false],
  ['prop_cage', 1, 1, 1.42, 1, true, false],
  ['prop_treasurePile', 1.382, 1.255, 0.809, 1.38, true, false],
  ['prop_rugMedallion', 3, 2, 0.03, 3, false, false],
  ['prop_redCarpet', 1, 2, 0.03, 2, false, false],
  ['prop_fallenLeaves', 2, 2, 0.03, 2, false, false],
  ['prop_floorCracks', 2, 2, 0.03, 2, false, false],
  ['span_rock', 1, 1, 0.25, 1, false, false],
  ['span_masonry', 1, 1, 0.25, 1, false, false],
  ['span_rampart', 1, 1, 0.25, 1, false, false],
  ['span_timber', 1, 1, 0.25, 1, false, false],
  ['span_concrete', 1, 1, 0.25, 1, false, false],
  ['span_ice', 1, 1, 0.25, 1, false, false],
  ['span_plating', 1, 1, 0.25, 1, false, false],
];

const OUTFIT_IDS: ReadonlySet<string> = new Set(OUTFIT_MODELS.map(([id]) => id));

export function isOutfitModel(id: string): boolean {
  return OUTFIT_IDS.has(id);
}

/** Where the file of a model a map is set out with is served from, beside the page. */
export function outfitModelUrl(id: string): string {
  return `assets/models/outfit/${id}.glb`;
}

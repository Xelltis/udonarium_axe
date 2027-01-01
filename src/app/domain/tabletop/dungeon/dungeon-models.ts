import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';

/** The bundled 3D models the walls, the arches and the doors of a place are drawn out of. */
export const DUNGEON_KIT_IDS = [
  'wall_cathedral',
  'wall_ossuary',
  'wall_lavaMine',
  'wall_abyssKeep',
  'wall_stoneDungeon',
  'wall_crypt',
  'wall_ruins',
  'wall_cavern',
  'wall_iceCave',
  'wall_sandTomb',
  'wall_illegalBar',
  'wall_neonBar',
  'wall_starship',
  'wall_abandonedBuilding',
  'wall_containerWarehouse',
  'wall_sewer',
] as const;

export type DungeonKitId = (typeof DUNGEON_KIT_IDS)[number];

const DUNGEON_KIT_PICTURES = 'assets/images/dungeon-kits';

/** A picture of the walls a kit stands, seen from above at a slant, for choosing them by. */
export function dungeonKitPictureUrl(kit: DungeonKitId): string {
  return `${DUNGEON_KIT_PICTURES}/${kit}.webp`;
}

/** The furniture that has stood long in the dark: each of these is bundled a second time, dirty and dark. */
export const AGED_FURNISHINGS = [
  'alchemyTable',
  'altar',
  'anvil',
  'barrel',
  'bookPile',
  'bookshelf',
  'bunkBed',
  'candelabra',
  'cauldron',
  'chairWood',
  'crate',
  'forge',
  'gargoyle',
  'lectern',
  'pew',
  'potionShelf',
  'storageJars',
  'tableWood',
  'treasureChest',
  'wardrobe',
  'weaponRack',
  'writingDesk',
  'grandStair',
  'mirrorMantel',
  'chandelier',
  'tallClock',
  'longTable',
  'highChair',
  'landscapePicture',
  'billiardTable',
  'portico',
  'kitchenRange',
  'parlourPalm',
  'tansu',
  'zataku',
  'byobu',
  'tokonoma',
  'futon',
  'irori',
  'kamado',
  'schoolDesk',
  'teacherDesk',
  'blackboard',
  'shoeLockers',
  'scienceTable',
  'grandPiano',
  'vaultingBox',
  'ballCart',
  'canopyBed',
  'chestWood',
  'cupboard',
  'shelfGoods',
  'flourSacks',
  'handWash',
] as const satisfies readonly FurnishingId[];

export type AgedFurnishing = (typeof AGED_FURNISHINGS)[number];

/** The stairs of a stone place, made facing the side they are climbed from to the south. */
export const DUNGEON_STAIR_IDS = ['stone_stairsUp', 'stone_stairsDown'] as const;

export type DungeonStairId = (typeof DUNGEON_STAIR_IDS)[number];

/** How tall the model of each stair stands, in cells: a flight up, and the kerb round a well in the floor. */
export const STAIR_HEIGHTS: Readonly<Record<DungeonStairId, number>> = { stone_stairsUp: 1.12, stone_stairsDown: 0.2 };

/** The furniture of an old dark place that is bundled again as it is once somebody has been at it. */
export const OPENED_FURNISHINGS = [
  'barrel',
  'bookshelf',
  'coffin',
  'crate',
  'holyFountain',
  'lever',
  'mineCart',
  'powderKeg',
  'sarcophagus',
  'shrine',
  'storageJars',
  'treasureChest',
  'wardrobe',
] as const satisfies readonly FurnishingId[];

export type OpenedFurnishing = (typeof OPENED_FURNISHINGS)[number];

export type DungeonModelId = DungeonKitId | DungeonStairId | `aged_${AgedFurnishing}` | `aged_${OpenedFurnishing}_open`;

function agedModelId(piece: AgedFurnishing): DungeonModelId {
  return `aged_${piece}`;
}

/** The model a piece of furniture is stood as in an old dark place, where there is one of it so. */
export const AGED_MODELS: Readonly<Partial<Record<FurnishingId, DungeonModelId>>> = Object.fromEntries(
  AGED_FURNISHINGS.map((piece) => [piece, agedModelId(piece)])
);

/** How a piece of furniture stands once it has been opened or broken open, drunk dry, prayed at or thrown over. */
export interface OpenedLook {
  readonly model: DungeonModelId;
  /** How tall it stands then, in cells. */
  readonly height: number;
  /** Whether it is only a wreck by then, for anybody to walk over. */
  readonly isWreck: boolean;
}

/** How the furniture that may be opened stands once it has been, of what is bundled so, and what is used up with it. */
export const OPENED_LOOKS: Readonly<Partial<Record<FurnishingId, OpenedLook>>> = {
  barrel: { model: 'aged_barrel_open', height: 0.29, isWreck: true },
  bookshelf: { model: 'aged_bookshelf_open', height: 1.8, isWreck: false },
  coffin: { model: 'aged_coffin_open', height: 0.62, isWreck: false },
  crate: { model: 'aged_crate_open', height: 0.25, isWreck: true },
  holyFountain: { model: 'aged_holyFountain_open', height: 0.9, isWreck: false },
  lever: { model: 'aged_lever_open', height: 0.84, isWreck: false },
  mineCart: { model: 'aged_mineCart_open', height: 0.63, isWreck: false },
  powderKeg: { model: 'aged_powderKeg_open', height: 0.29, isWreck: true },
  sarcophagus: { model: 'aged_sarcophagus_open', height: 0.75, isWreck: false },
  shrine: { model: 'aged_shrine_open', height: 1.9, isWreck: false },
  storageJars: { model: 'aged_storageJars_open', height: 0.34, isWreck: true },
  treasureChest: { model: 'aged_treasureChest_open', height: 0.65, isWreck: false },
  wardrobe: { model: 'aged_wardrobe_open', height: 1.7, isWreck: false },
} satisfies Record<OpenedFurnishing, OpenedLook>;

/** The 3D models bundled with the app for the dungeons alone. */
export const DUNGEON_MODEL_IDS: readonly DungeonModelId[] = [
  ...DUNGEON_KIT_IDS,
  ...DUNGEON_STAIR_IDS,
  ...AGED_FURNISHINGS.map(agedModelId),
  ...OPENED_FURNISHINGS.map((piece): DungeonModelId => `aged_${piece}_open`),
];

/** Whether a bundled model's name is one of a dungeon's. */
export function isDungeonModel(id: string): id is DungeonModelId {
  return (DUNGEON_MODEL_IDS as readonly string[]).includes(id);
}

/** Where a bundled model of a dungeon is served from, beside the page. */
export function dungeonModelUrl(id: DungeonModelId): string {
  return `assets/models/dungeon/${id}.glb`;
}

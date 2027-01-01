import type { DungeonPropId } from '@axe/domain/media/texture-catalog';
import type { DungeonDoorStyle } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { FURNISHING_IDS, type FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';

/** The 3D models bundled with the app that the furniture and the doors of a dungeon can be stood as. */
export const FURNISHING_MODEL_IDS = [
  'prop_crate',
  'prop_stool',
  'prop_desk',
  'prop_gamingTable',
  'prop_rubble',
  'prop_containerRed',
  'prop_containerBlue',
  'prop_containerGreen',
  'prop_counter',
  'prop_shopCounter',
  'prop_barTable',
  'prop_drainPipe',
  'prop_barrel',
  'prop_ladder',
  'prop_pipe',
  'prop_pipeValve',
  'prop_pipeElbow',
  'prop_pipeEnd',
  'prop_neonCocktail',
  'prop_neonDice',
  'prop_neonHeart',
  'prop_backBar',
  'prop_boothSofa',
  'prop_lowTable',
  'prop_jukebox',
  'prop_slotMachine',
  'prop_arcadeCabinet',
  'prop_rouletteTable',
  'prop_vendingMachine',
  'prop_goodsShelf',
  'prop_safe',
  'prop_executiveDesk',
  'prop_still',
  'prop_speaker',
  'prop_aquarium',
  'prop_plant',
  'prop_barCounter',
  'prop_tavernCounter',
  'prop_bookshelf',
  'prop_lectern',
  'prop_bookPile',
  'prop_alchemyTable',
  'prop_cauldron',
  'prop_potionShelf',
  'prop_magicCircle',
  'prop_crystalPedestal',
  'prop_orrery',
  'prop_telescope',
  'prop_canopyBed',
  'prop_wardrobe',
  'prop_treasureChest',
  'prop_candelabra',
  'prop_gargoyle',
  'prop_writingDesk',
  'prop_storageJars',
  'prop_bed',
  'prop_tableWood',
  'prop_chairWood',
  'prop_cupboard',
  'prop_fireplace',
  'prop_anvil',
  'prop_forge',
  'prop_weaponRack',
  'prop_breadOven',
  'prop_flourSacks',
  'prop_pew',
  'prop_altar',
  'prop_bunkBed',
  'prop_chestWood',
  'prop_shelfGoods',
  'prop_fallenPillar',
  'prop_sarcophagus',
  'prop_shrine',
  'prop_holyFountain',
  'prop_boneHeap',
  'prop_skeleton',
  'prop_stoneHeap',
  'prop_powderKeg',
  'prop_lever',
  'prop_coffin',
  'prop_stalagmites',
  'prop_mineCart',
  'prop_oreVein',
  'prop_tortureRack',
  'prop_hangingChains',
  'prop_bloodSigil',
  'prop_throneSigil',
  'prop_cryoPod',
  'prop_controlConsole',
  'prop_pilotSeat',
  'prop_holoTable',
  'prop_serverRacks',
  'prop_reactorCore',
  'prop_specimenTank',
  'prop_cargoPod',
  'prop_fuelCanisters',
  'prop_robotArm',
  'prop_labBench',
  'prop_hydroponics',
  'prop_crewBunks',
  'prop_shipTerminal',
  'door_wood',
  'door_steel',
  'door_iron_grate',
  'door_stone',
  'door_shutter',
  'door_saloon',
  'door_bulkhead',
  'door_pressure',
  'door_iris',
  'door_segment',
  'prop_tansu',
  'prop_zataku',
  'prop_byobu',
  'prop_tokonoma',
  'prop_futon',
  'prop_irori',
  'prop_kamado',
  'prop_andon',
  'prop_schoolDesk',
  'prop_teacherDesk',
  'prop_blackboard',
  'prop_shoeLockers',
  'prop_scienceTable',
  'prop_vaultingBox',
  'prop_ballCart',
  'prop_grandPiano',
  'prop_handWash',
  'door_fusuma',
  'door_classroom',
  'door_lattice',
  'door_wicket',
  'prop_cannon',
  'prop_hammock',
  'prop_sternBench',
  'prop_chartTable',
  'prop_netsBarrels',
  'door_cabin',
  'prop_divan',
  'prop_brassTray',
  'prop_rugStack',
  'prop_waterJars',
  'prop_clayOven',
  'door_horseshoe',
  'door_mudlow',
  'prop_whiteStove',
  'prop_wallBench',
  'prop_woodRack',
  'prop_sledge',
  'door_izba',
  'prop_bambooBed',
  'prop_bambooTable',
  'prop_clayStove',
  'door_bamboo',
  'prop_drawerWall',
  'prop_scaleCounter',
  'prop_paperCounter',
  'prop_openTubs',
  'prop_clothShelf',
  'prop_hangingMeat',
  'prop_plateDresser',
  'prop_bellowsForge',
  'prop_slackTub',
  'prop_joinersBench',
  'prop_pottersWheel',
  'prop_potteryKiln',
  'prop_potteryShelf',
  'prop_printingPress',
  'prop_typeCase',
  'prop_dryingSheets',
  'prop_glassFurnace',
  'prop_tailorsTable',
  'door_shop',
  'prop_goodsGondola',
  'prop_drinkCooler',
  'prop_chilledCase',
  'prop_checkout',
  'prop_checkoutBack',
  'prop_magazineRack',
  'prop_cashMachine',
  'door_auto',
  'prop_spiralStair',
  'prop_ladderShelf',
  'prop_scrollRack',
  'prop_floatingCrystal',
  'prop_greatTelescope',
  'door_tower',
  'prop_tatamiCounter',
  'prop_awningGreen',
  'prop_awningStripe',
  'prop_awningNavy',
  'prop_vegetableCrates',
  'prop_hangingBaskets',
  'prop_paperbackShelf',
  'prop_bookIsland',
  'prop_bookWagon',
  'prop_candyCases',
  'prop_hangingSweets',
  'prop_bottleCooler',
  'prop_sampleCase',
  'prop_coffeeBooth',
  'prop_coffeeCounter',
  'prop_cupShelf',
  'door_arcade',
  'door_cafe',
  'prop_grandStair',
  'prop_mirrorMantel',
  'prop_chandelier',
  'prop_tallClock',
  'prop_longTable',
  'prop_highChair',
  'prop_landscapePicture',
  'prop_billiardTable',
  'prop_portico',
  'prop_fallenCeiling',
  'prop_floorHole',
  'prop_leafDrift',
  'prop_glassShards',
  'prop_toppledShelf',
  'prop_wallIvy',
  'door_mansion',
  'door_parlour',
  'door_bookcase',
  'prop_kitchenRange',
  'prop_parlourPalm',
  'door_mansion_ruin',
  'door_parlour_ruin',
  'prop_piledDesks',
  'prop_fallenTiles',
  'door_classroom_ruin',
  'door_fusuma_ruin',
] as const;

export type FurnishingModelId = (typeof FURNISHING_MODEL_IDS)[number];

/** Whether a bundled model's name is one of the furniture's. */
export function isFurnishingModel(id: string): id is FurnishingModelId {
  return (FURNISHING_MODEL_IDS as readonly string[]).includes(id);
}

/** Where a bundled piece of furniture's bytes are served from, beside the page. */
export function furnishingModelUrl(id: FurnishingModelId): string {
  return `assets/models/props/${id}.glb`;
}

/**
 * The pieces of furniture stood as a model named otherwise than `prop_` and the piece's own name, as
 * the bar's table is stood as the model it was made as, and a summoning circle as a magic circle drawn larger.
 */
const MODELS_NAMED_OTHERWISE: Readonly<Partial<Record<FurnishingId, FurnishingModelId>>> = {
  table: 'prop_barTable',
  summoningCircle: 'prop_magicCircle',
};

/**
 * The model each piece of furniture is stood as: the bundled one named `prop_` and the piece's name,
 * or as `MODELS_NAMED_OTHERWISE` says. A piece no bundled model is named for has none, as a pillar,
 * which is of the walls' own stone and as tall as they are, both of which the generator lets be
 * chosen, so it is built of its blocks as ever.
 */
export const FURNISHING_MODELS: Readonly<Partial<Record<FurnishingId, FurnishingModelId>>> = Object.fromEntries(
  FURNISHING_IDS.flatMap((piece) => {
    const named = MODELS_NAMED_OTHERWISE[piece] ?? `prop_${piece}`;
    return isFurnishingModel(named) ? [[piece, named]] : [];
  })
);

/** The pieces whose model is one cell of a run: a counter of any length is a row of them, ends meeting. */
export const FURNISHING_SEGMENT_MODELS: readonly FurnishingId[] = [
  'counter',
  'shopCounter',
  'barCounter',
  'tavernCounter',
];

/**
 * The model each kind of door is stood as: a leaf one wide, two tall and a quarter deep, hinged at
 * its west end, which the table stretches to the door's own size and swings, slides or lifts with it, or one made
 * in parts that part, turn or gather up by themselves, which stands as it is while they do.
 */
export const DOOR_MODELS: Readonly<Partial<Record<DungeonPropId, FurnishingModelId>>> = {
  door_wood: 'door_wood',
  door_steel: 'door_steel',
  door_iron_grate: 'door_iron_grate',
  door_stone: 'door_stone',
  door_shutter: 'door_shutter',
  door_saloon: 'door_saloon',
  door_bulkhead: 'door_bulkhead',
  door_pressure: 'door_pressure',
  door_iris: 'door_iris',
  door_segment: 'door_segment',
  door_fusuma: 'door_fusuma',
  door_classroom: 'door_classroom',
  door_lattice: 'door_lattice',
  door_wicket: 'door_wicket',
  door_cabin: 'door_cabin',
  door_horseshoe: 'door_horseshoe',
  door_mudlow: 'door_mudlow',
  door_izba: 'door_izba',
  door_bamboo: 'door_bamboo',
  door_arcade: 'door_arcade',
  door_cafe: 'door_cafe',
  door_auto: 'door_auto',
  door_shop: 'door_shop',
  door_tower: 'door_tower',
  door_classroom_ruin: 'door_classroom_ruin',
  door_fusuma_ruin: 'door_fusuma_ruin',
  door_mansion: 'door_mansion',
  door_parlour: 'door_parlour',
  door_bookcase: 'door_bookcase',
  door_mansion_ruin: 'door_mansion_ruin',
  door_parlour_ruin: 'door_parlour_ruin',
};

/**
 * How far a door's model is turned to stand in its leaf: along the leaf, its hinge at the end the
 * door turns on, the other end for a leaf hung the other way round.
 */
export function doorModelTurn(across: 'x' | 'y', mirrored: boolean): number {
  if (across === 'x') return mirrored ? 270 : 90;
  return mirrored ? 180 : 0;
}

/** The kinds of door the generator lets be hung in place of the one a place hangs. */
export const DOOR_KINDS = [
  'door_wood',
  'door_steel',
  'door_iron_grate',
  'door_stone',
  'door_shutter',
  'door_saloon',
  'door_bulkhead',
  'door_pressure',
  'door_iris',
  'door_segment',
  'door_fusuma',
  'door_classroom',
  'door_lattice',
  'door_wicket',
  'door_cabin',
  'door_horseshoe',
  'door_mudlow',
  'door_izba',
  'door_bamboo',
  'door_shop',
  'door_auto',
  'door_tower',
  'door_arcade',
  'door_cafe',
  'door_mansion',
  'door_parlour',
  'door_bookcase',
  'door_mansion_ruin',
  'door_parlour_ruin',
  'door_classroom_ruin',
  'door_fusuma_ruin',
] as const;

export type DoorKind = (typeof DOOR_KINDS)[number];

/** The gates hung in a fence rather than in a wall, each as tall as it is made, in cells. */
export const GATES_TALL: Readonly<Partial<Record<DoorKind, number>>> = { door_wicket: 0.8 };

/** The doors made for walls thicker than most, each as thick as it is made, in cells. */
export const DOORS_THICK: Readonly<Partial<Record<DoorKind, number>>> = {
  door_horseshoe: 0.44,
  door_mudlow: 0.4,
  door_izba: 0.32,
  door_shop: 0.39,
  door_auto: 0.29,
  door_tower: 0.49,
  door_arcade: 0.3,
  door_cafe: 0.3,
  door_mansion: 0.37,
  door_parlour: 0.3,
  door_bookcase: 0.3,
  door_mansion_ruin: 0.37,
  door_parlour_ruin: 0.3,
};

/** The doors hung in the walls of rooms. */
export const WALL_DOOR_KINDS: readonly DoorKind[] = DOOR_KINDS.filter((kind) => !(kind in GATES_TALL));

/** How each kind of door opens when it is chosen: a grate and a shutter go up, a slab of stone sinks, the rest swing. */
export const DOOR_KIND_STYLES: Readonly<Record<DoorKind, DungeonDoorStyle>> = {
  door_wood: 'swing',
  door_steel: 'swing',
  door_iron_grate: 'lift',
  door_stone: 'sink',
  door_shutter: 'lift',
  door_saloon: 'swing',
  door_bulkhead: 'slide',
  door_pressure: 'swing',
  door_iris: 'slide',
  door_segment: 'lift',
  door_fusuma: 'slide',
  door_classroom: 'slide',
  door_lattice: 'slide',
  door_wicket: 'swing',
  door_cabin: 'swing',
  door_horseshoe: 'swing',
  door_mudlow: 'swing',
  door_izba: 'swing',
  door_bamboo: 'slide',
  door_arcade: 'slide',
  door_cafe: 'swing',
  door_auto: 'slide',
  door_shop: 'swing',
  door_tower: 'swing',
  door_classroom_ruin: 'slide',
  door_fusuma_ruin: 'slide',
  door_mansion: 'swing',
  door_parlour: 'swing',
  door_bookcase: 'swing',
  door_mansion_ruin: 'swing',
  door_parlour_ruin: 'swing',
};

/**
 * The doors that open from the middle, or up into what is over them, within a frame of their own: one fills a doorway
 * however wide, as two side by side would run into one another.
 */
export const DOORS_HUNG_WHOLE: readonly DungeonPropId[] = [
  'door_bulkhead',
  'door_iris',
  'door_segment',
  'door_fusuma',
  'door_fusuma_ruin',
  'door_classroom',
  'door_classroom_ruin',
  'door_lattice',
  'door_arcade',
  'door_mansion',
  'door_mansion_ruin',
];

/** The doors that hang at waist height, which what stands on either side sees over. */
export const DOORS_SEEN_OVER: readonly DungeonPropId[] = ['door_saloon', 'door_wicket'];

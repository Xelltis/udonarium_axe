import { BUNDLED_LIGHT_MODELS } from '@axe/core/storage/bundled-models';
import { bundledModelUrl } from '@axe/domain/tabletop/bundled-model-url';
import { DUNGEON_KIT_IDS, DUNGEON_MODEL_IDS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { DOOR_KINDS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { OUTFIT_MODELS } from '@axe/domain/tabletop/outfit-models';

/** The shelves the bundled models that may be painted onto a map are kept on, in the order offered. */
export const PLACEABLE_MODEL_GROUPS = ['nature', 'furnishing', 'settlement', 'town', 'battlefield'] as const;

export type PlaceableModelGroup = (typeof PLACEABLE_MODEL_GROUPS)[number];

/** A bundled 3D model that may be painted onto a map, and how it stands there unless told otherwise. */
export interface PlaceableModel {
  readonly id: string;
  readonly group: PlaceableModelGroup;
  /** How wide, deep and tall it was made, in its own units: only the proportions are read. */
  readonly made: { readonly wide: number; readonly deep: number; readonly tall: number };
  /** How many cells across it stands unless told otherwise. */
  readonly size: number;
  /** Whether a piece has to walk round it, rather than over it. */
  readonly blocksMove: boolean;
  /** Whether nobody sees past it; only a thing that stands in the way can. */
  readonly blocksSight: boolean;
}

type Row = readonly [
  id: string,
  wide: number,
  deep: number,
  tall: number,
  size: number,
  blocksMove: boolean,
  blocksSight: boolean,
];

/**
 * A size given as how tall a thing of open country stands, in cells, read back as how many cells
 * across that makes it: the models of open country are made to a scale of their own.
 */
function acrossAtTall(wide: number, deep: number, tall: number, tallCells: number): number {
  return Math.round(((tallCells * Math.max(wide, deep)) / tall) * 100) / 100;
}

function grown(
  id: string,
  wide: number,
  deep: number,
  tall: number,
  tallCells: number,
  move: boolean,
  sight: boolean
): Row {
  return [id, wide, deep, tall, acrossAtTall(wide, deep, tall, tallCells), move, sight];
}

/** How tall a tree of open country stands, in cells, as a field grows it. */
const TREE_CELLS = 3.4;

/**
 * The models of open country, measured from their files. Trees, rocks and cacti stand in the way;
 * a bush, a slab of rock and a heap of junk are walked over. Only the trees and an outcrop hide
 * what is behind them.
 */
const NATURE: readonly Row[] = [
  grown('tree_oak', 11.134, 10.014, 15.173, TREE_CELLS, true, true),
  grown('tree_beech', 10.171, 9.205, 16.666, TREE_CELLS, true, true),
  grown('tree_birch', 8.129, 8.639, 15.431, TREE_CELLS, true, true),
  grown('tree_poplar', 4.247, 3.625, 18.437, TREE_CELLS, true, true),
  grown('tree_willow', 6.107, 7.866, 10.077, TREE_CELLS, true, true),
  grown('tree_pine', 10.792, 9.047, 18.33, TREE_CELLS, true, true),
  grown('tree_fir', 7.011, 8.226, 13.998, TREE_CELLS, true, true),
  grown('tree_spruce', 6.057, 7.326, 12.995, TREE_CELLS, true, true),
  grown('tree_dead', 8.399, 8.175, 11.147, TREE_CELLS, true, true),
  grown('tree_cherry', 8.225, 6.467, 11.605, TREE_CELLS, true, true),
  grown('tree_maple', 7.652, 7.095, 9.416, TREE_CELLS, true, true),
  grown('tree_ginkgo', 10.673, 10.399, 17.218, TREE_CELLS, true, true),
  grown('tree_mangrove', 7.4, 6.695, 9.348, TREE_CELLS, true, true),
  grown('tree_oakAutumn', 11.134, 10.014, 15.173, TREE_CELLS, true, true),
  grown('tree_beechAutumn', 10.171, 9.205, 16.666, TREE_CELLS, true, true),
  grown('tree_birchAutumn', 8.129, 8.639, 15.431, TREE_CELLS, true, true),
  grown('tree_oakBare', 7.489, 8.686, 14.346, TREE_CELLS, true, true),
  grown('tree_birchBare', 6.14, 5.663, 14.601, TREE_CELLS, true, true),
  grown('tree_snowFir', 7.011, 8.226, 13.998, TREE_CELLS, true, true),
  grown('tree_snowSpruce', 6.057, 7.326, 12.995, TREE_CELLS, true, true),
  grown('tree_giant', 19.196, 22.935, 21.355, 6, true, true),
  grown('bush_round', 1.657, 1.848, 1.08, 0.6, false, false),
  grown('bush_wide', 2.188, 2.395, 1.632, 0.7, false, false),
  grown('bush_leafy', 1.992, 2.184, 1.297, 0.6, false, false),
  grown('rock_boulder', 1.356, 1.132, 0.73, 0.7, true, false),
  grown('rock_angular', 1.146, 1.029, 0.697, 0.6, true, false),
  grown('rock_slab', 1.342, 1.125, 0.518, 0.45, false, false),
  grown('rock_outcrop', 1.282, 1.097, 1.064, 1.2, true, true),
  grown('cactus_saguaro', 0.755, 0.432, 1.498, 1.5, true, false),
  grown('cactus_tall', 0.365, 0.458, 1.598, 1.5, true, false),
  grown('junk_heap', 1.233, 1.14, 0.357, 0.4, false, false),
  grown('junk_drums', 1.024, 1.075, 0.568, 0.6, true, false),
];

/**
 * The furniture, made a unit to the cell. The doors are left to the terrain's own doors, which open;
 * the shipping containers alone are tall enough to hide behind, rubble is walked over, and a drain
 * pipe or a ladder on the wall at one edge of its cell is walked past. Those two are made as wide and
 * deep as the whole cell, so that they stay at its edge; so are the parts of a pipe run, each of
 * which meets the next at the middle of an edge of its cell.
 */
const FURNISHING: readonly Row[] = [
  ['prop_crate', 1.002, 1.002, 0.78, 1, true, false],
  ['prop_stool', 0.47, 0.47, 0.752, 0.47, true, false],
  ['prop_desk', 1.2, 0.684, 0.74, 1.2, true, false],
  ['prop_gamingTable', 1.3, 0.9, 0.83, 1.3, true, false],
  ['prop_counter', 1, 0.8, 0.55, 1, true, false],
  ['prop_shopCounter', 1, 0.8, 0.55, 1, true, false],
  ['prop_barTable', 0.844, 0.844, 0.582, 0.84, true, false],
  ['prop_rubble', 0.627, 1.074, 0.354, 1.07, false, false],
  ['prop_containerRed', 4.012, 2.004, 1.7, 4, true, true],
  ['prop_containerBlue', 4.012, 2.004, 1.7, 4, true, true],
  ['prop_containerGreen', 4.012, 2.004, 1.7, 4, true, true],
  ['prop_drainPipe', 1, 1, 2.005, 1, false, false],
  ['prop_barrel', 0.66, 0.687, 0.9, 0.69, true, false],
  ['prop_ladder', 1, 1, 2.515, 1, false, false],
  ['prop_pipe', 1, 1, 0.7, 1, true, false],
  ['prop_pipeValve', 1, 1, 1.1, 1, true, false],
  ['prop_pipeElbow', 1, 1, 0.7, 1, true, false],
  ['prop_pipeEnd', 1, 1, 0.7, 1, true, false],
  ['prop_neonCocktail', 1, 1, 0.6, 1, false, false],
  ['prop_neonDice', 1, 1, 0.6, 1, false, false],
  ['prop_neonHeart', 1, 1, 0.6, 1, false, false],
  ['prop_backBar', 1, 1, 1.35, 1, true, false],
  ['prop_boothSofa', 1, 1, 0.65, 1, true, false],
  ['prop_lowTable', 0.8, 0.6, 0.431, 0.8, true, false],
  ['prop_jukebox', 1, 1, 1.2, 1, true, false],
  ['prop_slotMachine', 1, 1, 1.25, 1, true, false],
  ['prop_arcadeCabinet', 1, 1, 1.35, 1, true, false],
  ['prop_rouletteTable', 2, 1, 0.471, 2, true, false],
  ['prop_vendingMachine', 1, 1, 1.5, 1, true, false],
  ['prop_goodsShelf', 1, 1, 1.4, 1, true, false],
  ['prop_safe', 0.55, 0.606, 0.6, 0.61, true, false],
  ['prop_executiveDesk', 1.6, 0.802, 0.765, 1.6, true, false],
  ['prop_still', 0.757, 0.7, 0.893, 0.76, true, false],
  ['prop_speaker', 1, 1, 1.3, 1, true, false],
  ['prop_aquarium', 1, 1, 1.2, 1, true, false],
  ['prop_plant', 0.72, 0.715, 1.073, 0.72, true, false],
  ['prop_barCounter', 1.0, 1.0, 0.62, 1.0, true, false],
  ['prop_tavernCounter', 1.0, 1.0, 0.62, 1.0, true, false],
  ['prop_bookshelf', 1.0, 1.0, 1.8, 1.0, true, false],
  ['prop_lectern', 0.49, 0.461, 0.756, 0.49, true, false],
  ['prop_bookPile', 0.591, 0.562, 0.456, 0.59, true, false],
  ['prop_alchemyTable', 1.0, 1.0, 0.95, 1.0, true, false],
  ['prop_cauldron', 0.815, 0.813, 0.669, 0.81, true, false],
  ['prop_potionShelf', 1.0, 1.0, 1.5, 1.0, true, false],
  ['prop_magicCircle', 3.0, 3.0, 0.03, 3.0, false, false],
  ['prop_crystalPedestal', 0.48, 0.48, 1.093, 0.48, true, false],
  ['prop_orrery', 0.824, 0.824, 1.152, 0.82, true, false],
  ['prop_telescope', 0.565, 0.632, 1.024, 0.63, true, false],
  ['prop_canopyBed', 1.0, 2.0, 1.4, 2.0, true, false],
  ['prop_wardrobe', 1.0, 1.0, 1.7, 1.0, true, false],
  ['prop_treasureChest', 0.692, 0.681, 0.645, 0.69, true, false],
  ['prop_candelabra', 0.384, 0.38, 1.21, 0.38, true, false],
  ['prop_gargoyle', 0.585, 0.549, 1.071, 0.58, true, false],
  ['prop_writingDesk', 1.0, 1.0, 1.0, 1.0, true, false],
  ['prop_storageJars', 0.843, 0.766, 0.664, 0.84, true, false],
  ['prop_bed', 1.0, 2.0, 0.6, 2.0, true, false],
  ['prop_tableWood', 1.2, 0.732, 0.615, 1.2, true, false],
  ['prop_chairWood', 0.36, 0.384, 0.584, 0.38, true, false],
  ['prop_cupboard', 1.0, 1.0, 1.5, 1.0, true, false],
  ['prop_fireplace', 1.0, 1.0, 1.6, 1.0, true, false],
  ['prop_anvil', 0.581, 0.412, 0.42, 0.58, true, false],
  ['prop_forge', 1.0, 1.0, 1.5, 1.0, true, false],
  ['prop_weaponRack', 1.0, 1.0, 1.5, 1.0, true, false],
  ['prop_breadOven', 1.0, 1.0, 1.3, 1.0, true, false],
  ['prop_flourSacks', 0.816, 0.584, 0.476, 0.82, true, false],
  ['prop_pew', 0.995, 0.44, 0.575, 0.99, true, false],
  ['prop_altar', 1.0, 1.0, 1.2, 1.0, true, false],
  ['prop_bunkBed', 1.0, 2.0, 1.3, 2.0, true, false],
  ['prop_chestWood', 0.711, 0.432, 0.446, 0.71, true, false],
  ['prop_shelfGoods', 1.0, 1.0, 1.5, 1.0, true, false],
  ['prop_fallenPillar', 1.888, 0.842, 0.489, 1.89, true, false],
  ['prop_sarcophagus', 1.0, 2.0, 0.656, 2.0, true, false],
  ['prop_shrine', 1.0, 1.0, 1.72, 1.0, true, false],
  ['prop_holyFountain', 0.983, 0.983, 0.853, 0.98, true, false],
  ['prop_boneHeap', 0.799, 0.867, 0.296, 0.87, false, false],
  ['prop_skeleton', 0.661, 0.961, 0.188, 0.96, false, false],
  ['prop_stoneHeap', 0.841, 0.862, 0.265, 0.86, false, false],
  ['prop_powderKeg', 0.747, 0.72, 0.893, 0.89, true, false],
  ['prop_lever', 1.0, 1.0, 0.84, 1.0, true, false],
  ['prop_coffin', 1.0, 2.0, 0.42, 2.0, true, false],
  ['prop_stalagmites', 0.889, 0.843, 1.441, 0.89, true, false],
  ['prop_mineCart', 0.696, 0.852, 0.82, 0.85, true, false],
  ['prop_oreVein', 0.894, 0.922, 0.949, 0.92, true, false],
  ['prop_tortureRack', 1.0, 2.0, 0.86, 2.0, true, false],
  ['prop_hangingChains', 0.958, 0.431, 2.16, 0.96, true, false],
  ['prop_bloodSigil', 7.0, 7.0, 0.03, 7.0, false, false],
  ['prop_throneSigil', 5.0, 5.0, 0.03, 5.0, false, false],
  ['prop_cryoPod', 1.01, 2.13, 0.835, 1, true, true],
  ['prop_controlConsole', 2.516, 1.371, 1.08, 2.5, true, false],
  ['prop_pilotSeat', 1, 1, 1.24, 1.24, true, false],
  ['prop_holoTable', 1.6, 1.6, 1.52, 1.6, true, false],
  ['prop_serverRacks', 1.25, 0.75, 1.894, 1.25, true, true],
  ['prop_reactorCore', 2, 2.027, 2.23, 2, true, true],
  ['prop_specimenTank', 0.9, 0.957, 2.009, 0.96, true, false],
  ['prop_cargoPod', 1, 1.033, 0.87, 1, true, false],
  ['prop_fuelCanisters', 1.15, 0.6, 1.56, 1.15, true, false],
  ['prop_robotArm', 1, 1.4, 1.66, 1.4, true, false],
  ['prop_labBench', 1.8, 0.85, 1.32, 1.8, true, false],
  ['prop_hydroponics', 1.85, 0.65, 1.742, 1.85, true, false],
  ['prop_crewBunks', 1.15, 2, 1.78, 2, true, false],
  ['prop_shipTerminal', 0.62, 0.553, 1.362, 0.62, true, false],
  ['prop_tansu', 1.204, 0.6, 1.26, 1.2, true, false],
  ['prop_zataku', 2, 1.6, 0.4, 2, true, false],
  ['prop_byobu', 2, 0.3, 1.24, 2, true, true],
  ['prop_tokonoma', 2, 0.9, 1.88, 2, true, true],
  ['prop_futon', 1.067, 1.94, 0.25, 1.94, false, false],
  ['prop_irori', 2, 2, 0.483, 2, true, false],
  ['prop_kamado', 2, 0.9, 0.827, 2, true, false],
  ['prop_andon', 0.36, 0.36, 0.67, 0.36, true, false],
  ['prop_schoolDesk', 1, 1, 0.69, 1, true, false],
  ['prop_teacherDesk', 1, 0.6, 1.04, 1, true, false],
  ['prop_blackboard', 2, 0.5, 1.45, 2, true, true],
  ['prop_shoeLockers', 2, 0.7, 1.16, 2, true, false],
  ['prop_scienceTable', 2, 1.6, 0.904, 2, true, false],
  ['prop_vaultingBox', 1, 1.7, 0.93, 1.7, true, false],
  ['prop_ballCart', 1, 0.7, 0.77, 1, true, false],
  ['prop_grandPiano', 1.2, 2, 1.36, 2, true, false],
  ['prop_handWash', 2, 0.746, 1, 2, true, false],
  ['prop_cannon', 1.183, 2.026, 0.9, 2.03, true, false],
  ['prop_hammock', 1.98, 0.62, 1.42, 1.98, true, false],
  ['prop_sternBench', 2, 0.501, 0.72, 2, true, false],
  ['prop_chartTable', 1.7, 1.75, 0.74, 1.75, true, false],
  ['prop_netsBarrels', 1.158, 1.195, 0.68, 1.2, true, false],
  ['prop_divan', 2, 0.62, 0.56, 2, true, false],
  ['prop_brassTray', 2.073, 1.62, 0.54, 2.06, true, false],
  ['prop_rugStack', 1, 0.66, 0.66, 1, true, false],
  ['prop_waterJars', 1.34, 0.6, 0.965, 1.34, true, false],
  ['prop_clayOven', 1.26, 1.342, 0.86, 1.34, true, false],
  ['prop_whiteStove', 1.98, 1.006, 1.57, 1.98, true, false],
  ['prop_wallBench', 2, 0.44, 0.48, 2, true, false],
  ['prop_woodRack', 1.9, 0.56, 1.2, 1.9, true, false],
  ['prop_sledge', 2.321, 0.62, 0.844, 2.3, true, false],
  ['prop_bambooBed', 1.98, 0.96, 0.52, 1.98, true, false],
  ['prop_bambooTable', 1.78, 1.6, 0.74, 1.78, true, false],
  ['prop_clayStove', 1.32, 0.92, 1.04, 1.32, true, false],
  ['prop_drawerWall', 2, 0.467, 1.86, 2, true, true],
  ['prop_scaleCounter', 1.98, 0.7, 1.34, 1.98, true, false],
  ['prop_paperCounter', 1.98, 0.72, 1.38, 1.98, true, false],
  ['prop_openTubs', 1.318, 0.98, 0.66, 1.32, true, false],
  ['prop_clothShelf', 1.68, 0.4, 1.7, 1.68, true, true],
  ['prop_hangingMeat', 1.8, 0.617, 1.64, 1.8, true, false],
  ['prop_plateDresser', 1.62, 0.52, 1.64, 1.62, true, true],
  ['prop_bellowsForge', 2.215, 1.189, 2.1, 2.21, true, true],
  ['prop_slackTub', 1.14, 0.727, 1.04, 1.14, true, false],
  ['prop_joinersBench', 2.405, 0.94, 0.86, 2.4, true, false],
  ['prop_pottersWheel', 1.16, 1.22, 0.8, 1.22, true, false],
  ['prop_potteryKiln', 1.576, 1.635, 1.6, 1.64, true, true],
  ['prop_potteryShelf', 1.84, 0.42, 1.7, 1.84, true, false],
  ['prop_printingPress', 1.188, 2.17, 1.7, 2.17, true, true],
  ['prop_typeCase', 1.16, 0.62, 1.06, 1.16, true, false],
  ['prop_dryingSheets', 2, 0.52, 1.74, 2, true, false],
  ['prop_glassFurnace', 2.079, 1.726, 1.66, 2.08, true, true],
  ['prop_tailorsTable', 1.96, 0.88, 1.3, 1.96, true, false],
  ['prop_goodsGondola', 1.3, 0.64, 1.04, 1.3, true, false],
  ['prop_drinkCooler', 1.08, 0.652, 1.62, 1.08, true, true],
  ['prop_chilledCase', 1.3, 0.62, 1.46, 1.3, true, true],
  ['prop_checkout', 2, 0.66, 1.08, 2, true, false],
  ['prop_checkoutBack', 1.6, 0.43, 1.38, 1.6, true, false],
  ['prop_magazineRack', 1.3, 0.44, 0.92, 1.3, true, false],
  ['prop_cashMachine', 0.46, 0.507, 1.12, 0.51, true, false],
  ['prop_spiralStair', 2.54, 2.54, 2, 2.54, false, false],
  ['prop_ladderShelf', 2, 1.141, 1.9, 2, true, true],
  ['prop_scrollRack', 1.36, 0.425, 1.38, 1.36, true, false],
  ['prop_floatingCrystal', 0.86, 0.86, 1.6, 0.86, true, false],
  ['prop_greatTelescope', 1.6, 2.155, 2.524, 1.98, true, true],
  ['prop_tatamiCounter', 1.92, 1.12, 0.86, 1.92, true, false],
  ['prop_awningGreen', 1, 0.8, 0.27, 1, false, false],
  ['prop_awningStripe', 1, 0.8, 0.27, 1, false, false],
  ['prop_awningNavy', 1, 0.8, 0.27, 1, false, false],
  ['prop_vegetableCrates', 1.3, 1.052, 0.78, 1.3, true, false],
  ['prop_hangingBaskets', 1.3, 0.46, 1.69, 1.3, true, false],
  ['prop_paperbackShelf', 1.3, 0.32, 1.92, 1.3, true, true],
  ['prop_bookIsland', 1.303, 0.927, 0.84, 1.3, true, false],
  ['prop_bookWagon', 1.1, 0.605, 0.8, 1.1, true, false],
  ['prop_candyCases', 1.3, 1.02, 0.62, 1.3, true, false],
  ['prop_hangingSweets', 1.3, 0.36, 1.76, 1.3, true, false],
  ['prop_bottleCooler', 0.8, 0.53, 0.74, 0.8, true, false],
  ['prop_sampleCase', 1.1, 0.44, 0.98, 1.1, true, false],
  ['prop_coffeeBooth', 1.92, 0.992, 0.996, 1.92, true, false],
  ['prop_coffeeCounter', 2, 0.88, 1.08, 2, true, false],
  ['prop_cupShelf', 2, 0.36, 1.63, 2, true, true],
  ['prop_grandStair', 1.98, 3.261, 2.78, 3.26, false, false],
  ['prop_mirrorMantel', 1.4, 0.46, 1.935, 1.4, true, true],
  ['prop_chandelier', 0.92, 0.92, 0.92, 0.92, false, false],
  ['prop_tallClock', 0.483, 0.34, 1.74, 0.48, true, false],
  ['prop_longTable', 2.62, 1.6, 1.018, 2.62, true, false],
  ['prop_highChair', 0.46, 0.46, 1.07, 0.46, true, false],
  ['prop_landscapePicture', 0.96, 0.055, 0.66, 0.96, false, false],
  ['prop_billiardTable', 2, 1.1, 0.675, 2, true, false],
  ['prop_portico', 2.94, 1.497, 2, 2.94, false, false],
  ['prop_fallenCeiling', 1.3, 1.208, 0.3, 1.3, false, false],
  ['prop_floorHole', 1.105, 1, 0.055, 1.06, false, false],
  ['prop_leafDrift', 1.174, 0.95, 0.3, 1.16, false, false],
  ['prop_glassShards', 0.929, 0.667, 0.06, 0.92, false, false],
  ['prop_toppledShelf', 1.56, 2.038, 0.4, 2, true, false],
  ['prop_wallIvy', 1.034, 0.208, 1.944, 1.03, false, false],
  ['prop_kitchenRange', 1.38, 0.705, 1.75, 1.38, true, false],
  ['prop_parlourPalm', 1.04, 1.04, 1.18, 1.04, true, false],
  ['prop_piledDesks', 1.6, 1.2, 1.36, 1.6, true, false],
  ['prop_fallenTiles', 1.86, 1.26, 0.74, 1.86, false, false],
  ['prop_ironBed', 0.837, 1.47, 0.8, 1.47, true, false],
  ['prop_wheelchair', 0.6, 0.86, 0.92, 0.92, true, false],
  ['prop_theatreLamp', 1.29, 1.44, 1.88, 1.44, true, false],
  ['prop_medicineCabinet', 1, 0.78, 1.54, 1, true, false],
  ['prop_receptionDesk', 2.03, 0.652, 1.44, 2.03, true, false],
  ['prop_morgueDrawers', 1.52, 1.334, 1.5, 1.52, true, true],
  ['prop_dripScreen', 1.44, 0.899, 1.42, 1.44, true, false],
  ['prop_waitingBench', 1.9, 0.604, 0.774, 1.9, true, false],
  ['prop_fallenBlocks', 1.799, 1.48, 0.96, 1.75, true, false],
  ['prop_carvedStele', 0.84, 0.83, 1.5, 0.84, true, true],
  ['prop_roundAltar', 1.12, 1.12, 0.4, 1.12, true, false],
  ['prop_censerStand', 0.5, 0.5, 0.86, 0.5, true, false],
  ['prop_fallenPilaster', 2, 0.798, 0.4, 2, true, false],
  ['prop_poolEdge', 1, 0.66, 0.24, 1, false, false],
  ['prop_bathPool', 3, 2, 0.27, 3, false, false],
  ['prop_shrineBase', 1, 1.06, 0.76, 1.07, true, false],
  ['prop_brokenJar', 1.02, 1.124, 0.72, 1.02, true, false],
  ['prop_wallTree', 2.157, 2.396, 3.966, 2.1, false, false],
  ['prop_fernClump', 1.329, 1.462, 0.325, 1.3, false, false],
  ['prop_tangledVines', 1.317, 0.97, 0.55, 1.3, false, false],
  ['prop_floweringVine', 1, 0.275, 1.955, 1, false, false],
];

/**
 * The walls, the fences and the things of a village or a fort, made a unit to the cell. A wall joins
 * the walls beside it and a crop fills its cell, so each of those stands a whole cell across; crops
 * and a hearth are walked over, and a fence is seen over.
 */
const SETTLEMENT: readonly Row[] = [
  ['log_wall', 1, 1, 1, 1, true, true],
  ['plank_wall', 1, 1, 1.016, 1, true, true],
  ['timber_frame_wall', 1, 1, 1, 1, true, true],
  ['hide_wall', 1, 1, 1.077, 1, true, true],
  ['stone_room_wall', 1, 1, 1, 1, true, true],
  ['rail_fence', 1, 1, 1, 1, true, false],
  ['palisade_spikes', 1, 1, 1.014, 1, true, true],
  ['stone_wall_battlement', 1, 1, 1, 1, true, true],
  ['stone_tower_round', 3.029, 3.024, 5, 3, true, true],
  ['stone_tower_square', 2.002, 3.002, 5, 3, true, true],
  ['watchtower_wood', 2.488, 2.488, 4.003, 2.5, true, true],
  ['windmill', 3, 3, 5.6, 3, true, true],
  ['watermill', 3, 2, 2.8, 3, true, true],
  ['totem', 0.855, 0.4, 2.45, 0.86, true, false],
  ['well', 0.92, 0.84, 1.08, 0.92, true, false],
  ['cart', 1.396, 0.801, 0.56, 1.4, true, false],
  ['hay', 0.66, 0.76, 0.66, 0.76, true, false],
  ['hearth', 0.885, 0.848, 0.167, 0.88, false, false],
  ['crop_wheat', 1, 1, 0.739, 1, false, false],
  ['crop_rice', 1, 1, 0.571, 1, false, false],
  ['crop_corn', 1, 1, 1.523, 1, false, false],
  ['crop_vegetable', 1, 1, 0.218, 1, false, false],
  ['fountain', 3.0, 3.0, 1.62, 3.0, true, false],
  ['market_stall_fruit', 2.0, 1.0, 1.4, 2.0, true, false],
  ['market_stall_cloth', 2.0, 1.0, 1.4, 2.0, true, false],
  ['market_stall_pottery', 2.0, 1.0, 1.4, 2.0, true, false],
  ['lamp_post', 0.374, 0.32, 1.995, 0.37, true, false],
  ['bench', 0.98, 0.392, 0.468, 0.98, true, false],
  ['planter', 0.844, 0.428, 0.461, 0.84, true, false],
  ['banner', 1.0, 1.0, 3.5, 1.0, false, false],
  ['sign_inn', 1.0, 1.0, 2.0, 1.0, false, false],
  ['sign_tavern', 1.0, 1.0, 2.0, 1.0, false, false],
  ['sign_smithy', 1.0, 1.0, 2.0, 1.0, false, false],
  ['sign_bakery', 1.0, 1.0, 2.0, 1.0, false, false],
  ['sign_shop', 1.0, 1.0, 2.0, 1.0, false, false],
  ['plaster_wall', 1, 1, 1, 1, true, true],
  ['shoji_wall', 1, 1, 1, 1, true, true],
  ['school_wall', 1, 1, 1, 1, true, true],
  ['clay_fence', 1, 1, 1.36, 1, true, true],
  ['bamboo_fence', 1, 1, 0.8, 1, true, false],
  ['ship_wall', 1, 1, 1, 1, true, true],
  ['ship_rail_wall', 1, 1, 1, 1, true, false],
  ['ship_baluster_wall', 1, 1, 1, 1, true, false],
  ['mud_wall', 1, 1, 1, 1, true, true],
  ['izba_wall', 1, 1, 1, 1, true, true],
  ['amakan_wall', 1, 1, 1, 1, true, true],
  ['shop_wall', 1, 1, 1, 1, true, true],
  ['conv_wall', 1, 1, 1, 1, true, true],
  ['tower_wall', 1, 1, 1, 1, true, true],
  ['tower_parapet', 1, 1, 1, 1, true, false],
  ['arcade_wall', 1, 1, 1, 1, true, true],
  ['cafe_wall', 1, 1, 1, 1, true, true],
  ['mansion_wall', 1, 1, 1, 1, true, true],
  ['mansion_ruin_wall', 1, 1, 1, 1, true, true],
  ['school_ruin_wall', 1, 1, 1, 1, true, true],
  ['plaster_ruin_wall', 1, 1, 1, 1, true, true],
  ['hospital_wall', 1, 1, 1, 1, true, true],
  ['temple_wall', 1, 1, 1, 1, true, true],
  ['temple_ruin_wall', 1, 1, 1, 1, true, true],
];

/** What stands on the roofs of a town; its buildings are built of their facades, not painted cell by cell. */
const TOWN: readonly Row[] = [
  ['roof_plant', 1, 1, 0.56, 1, true, false],
  ['roof_tank', 0.571, 0.58, 0.7, 0.58, true, false],
  ['roof_stair', 1, 1, 0.82, 1, true, false],
  ['roof_cistern', 1, 1, 0.95, 1, true, false],
  ['roof_antenna', 1, 1, 1.8, 1, true, false],
  ['roof_chiller', 2, 1, 0.5, 2, true, false],
  ['roof_solar', 2, 1, 0.5, 2, false, false],
  ['roof_billboard', 2, 1, 1.32, 2, true, true],
  ['roof_billboardCoffee', 2, 1, 1.32, 2, true, true],
  ['roof_hologram', 2, 1, 1.32, 2, true, false],
  ['roof_helipad', 3, 3, 0.33, 3, false, false],
  ['roof_garden', 2, 2, 0.9, 2, false, false],
];

/**
 * What stands on a battlefield, where a cell is half a house. The buildings stand in the way and hide
 * what is behind them; a grove of one cell, a bridge and a pier are walked onto. The groves of four
 * cells are left to the generator: a grove is laid a copy to every cell of its block, so one painted
 * four cells large would have four copies standing through each other.
 */
const BATTLEFIELD: readonly Row[] = [
  ['house_small', 2, 2, 1.9, 2, true, true],
  ['house_long', 3, 2, 1.9, 3, true, true],
  ['house_large', 3, 3, 2.4, 3, true, true],
  ['shop_front', 2, 2, 2, 2, true, true],
  ['inn_house', 3, 3, 2.8, 3, true, true],
  ['church_steeple', 3, 3, 3.8, 3, true, true],
  ['grove_single', 1, 1, 1.3, 1, false, false],
  ['grove_singleSpring', 1, 1, 1.3, 1, false, false],
  ['grove_singleAutumn', 1, 1, 1.3, 1, false, false],
  ['grove_singleWinter', 1, 1, 1.3, 1, false, false],
  ['grove_singleDesert', 1, 1, 1.016, 1, false, false],
  ['grove_singleMarsh', 1, 1, 1.215, 1, false, false],
  ['grove_singleBurnt', 1, 1, 1.3, 1, false, false],
  ['bridge_wood', 1, 1, 0.35, 1, false, false],
  ['pier_wood', 1, 1, 0.3, 1, false, false],
  ['mount_crag', 1, 1, 0.95, 1, true, true],
  ['mount_cragSnow', 1, 1, 0.95, 1, true, true],
  ['mount_cragDesert', 1, 1, 0.95, 1, true, true],
  ['mount_cragVolcano', 1, 1, 0.95, 1, true, true],
  ['mount_low', 2, 2, 1.6, 2, true, true],
  ['mount_lowSnow', 2, 2, 1.6, 2, true, true],
  ['mount_lowDesert', 2, 2, 1.6, 2, true, true],
  ['mount_lowVolcano', 2, 2, 1.6, 2, true, true],
  ['mount_high', 3, 3, 2.5, 3, true, true],
  ['mount_highSnow', 3, 3, 2.5, 3, true, true],
  ['mount_highDesert', 3, 3, 2.5, 3, true, true],
  ['mount_highVolcano', 3, 3, 2.5, 3, true, true],
  ['mount_great', 4, 4, 3.4, 4, true, true],
  ['mount_greatSnow', 4, 4, 3.4, 4, true, true],
  ['mount_greatDesert', 4, 4, 3.4, 4, true, true],
  ['mount_greatVolcano', 4, 4, 3.4, 4, true, true],
];

function shelved(group: PlaceableModelGroup, rows: readonly Row[]): PlaceableModel[] {
  return rows.map(([id, wide, deep, tall, size, blocksMove, blocksSight]) => ({
    id,
    group,
    made: { wide, deep, tall },
    size,
    blocksMove,
    blocksSight,
  }));
}

/** Every bundled model that may be painted onto a map, shelf by shelf. */
export const PLACEABLE_MODELS: readonly PlaceableModel[] = [
  ...shelved('nature', NATURE),
  ...shelved('furnishing', FURNISHING),
  ...shelved('furnishing', OUTFIT_MODELS),
  ...shelved('settlement', SETTLEMENT),
  ...shelved('town', TOWN),
  ...shelved('battlefield', BATTLEFIELD),
];

const BY_ID = new Map(PLACEABLE_MODELS.map((model) => [model.id, model]));

/** Where the pictures the bundled models are shown by are served from, beside the page. */
const MODEL_PICTURES = 'assets/images/model-pictures';

/** The bundled model of a name that may be painted onto a map, or null for any other name. */
export function placeableModelOf(id: string): PlaceableModel | null {
  return BY_ID.get(id) ?? null;
}

/** Whether a name is one of the bundled models, rather than a model held in the room. */
export function isBundledModelName(id: string): boolean {
  return bundledModelUrl(id) !== null;
}

/**
 * The models pictured though they are not on the shelf themselves: a dungeon's own furniture and stairs, the groves of
 * a battlefield, the lights, the doors.
 */
const PICTURED_BESIDES: ReadonlySet<string> = new Set([
  ...DUNGEON_MODEL_IDS.filter((id) => !(DUNGEON_KIT_IDS as readonly string[]).includes(id)),
  ...Object.keys(BUNDLED_LIGHT_MODELS),
  ...DOOR_KINDS,
  ...['', 'Autumn', 'Burnt', 'Desert', 'Marsh', 'Spring', 'Winter'].map((season) => `grove_quad${season}`),
]);

function isPictured(id: string): boolean {
  return BY_ID.has(id) || PICTURED_BESIDES.has(id);
}

/**
 * Where the picture of a bundled model seen from straight above is served from, as wide and deep as
 * the model is, which a map shows it by; null for a name no bundled model has.
 */
export function placeableModelTopUrl(id: string): string | null {
  return isPictured(id) ? `${MODEL_PICTURES}/${id}.top.webp` : null;
}

/** Where the picture of a bundled model seen from above and aside is served from, which a list shows it by. */
export function placeableModelIconUrl(id: string): string | null {
  return isPictured(id) ? `${MODEL_PICTURES}/${id}.icon.webp` : null;
}

/** The walls whose tops are pictured: those of a dungeon's kits, and those of a village made to join as they do. */
const CAPPED: ReadonlySet<string> = new Set([
  ...DUNGEON_KIT_IDS,
  ...['timber_frame_wall', 'stone_room_wall', 'log_wall', 'plank_wall', 'hide_wall'],
  ...[
    'plaster_wall',
    'plaster_ruin_wall',
    'shoji_wall',
    'school_wall',
    'school_ruin_wall',
    'clay_fence',
    'bamboo_fence',
    'ship_wall',
    'mud_wall',
    'izba_wall',
    'amakan_wall',
    'shop_wall',
    'conv_wall',
    'arcade_wall',
    'cafe_wall',
    'mansion_wall',
    'mansion_ruin_wall',
    'hospital_wall',
    'temple_wall',
    'temple_ruin_wall',
    'tower_wall',
    'tower_parapet',
    'ship_rail_wall',
    'ship_baluster_wall',
  ],
]);

/**
 * Where the top of the stone or the wood of walls that join is served from, which they are filled with on a map; null
 * for any other name.
 */
export function wallCapUrl(kit: string): string | null {
  return CAPPED.has(kit) ? `${MODEL_PICTURES}/${kit}.cap.webp` : null;
}

/** The i18n key naming a bundled model that may be painted onto a map. */
export function placeableModelLabelKey(id: string): string {
  return `feature.mapEditor.object.model_${id}`;
}

/** The i18n key naming a shelf of the bundled models. */
export function placeableModelGroupLabelKey(group: PlaceableModelGroup): string {
  return `feature.mapEditor.object.group_${group}`;
}

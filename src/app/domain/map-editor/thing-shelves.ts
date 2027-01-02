import { BUNDLED_LIGHT_MODELS, type BundledLightModel } from '@axe/core/storage/bundled-models';
import { doorInHand } from '@axe/domain/map-editor/doors';
import { bundledThing, modelledLook, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import { lightOfPreset } from '@axe/domain/map-editor/thing-light';
import { WALL_TEXTURE_IDS, type WallTextureId } from '@axe/domain/media/texture-catalog';
import {
  AGED_FURNISHINGS,
  DUNGEON_KIT_IDS,
  DUNGEON_STAIR_IDS,
  type DungeonKitId,
  type DungeonStairId,
  OPENED_FURNISHINGS,
  OPENED_LOOKS,
  STAIR_HEIGHTS,
} from '@axe/domain/tabletop/dungeon/dungeon-models';
import { DOOR_KINDS, type DoorKind } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { PLACEABLE_MODELS, type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { LightPreset } from '@axe/domain/tabletop/vision-types';

/** The shelves what a map is set out with is kept on, in the order they are offered. */
export const THING_SHELVES = [
  'wall',
  'houseWall',
  'door',
  'block',
  'light',
  'tree',
  'plant',
  'rock',
  'furniture',
  'laid',
  'storage',
  'magic',
  'cellar',
  'grave',
  'aged',
  'derelict',
  'tavern',
  'camp',
  'village',
  'trade',
  'shopping',
  'mansion',
  'war',
  'ruin',
  'jungle',
  'dig',
  'bridge',
  'building',
  'street',
  'office',
  'home',
  'modern',
  'space',
  'wafu',
  'school',
  'sea',
  'desert',
  'snow',
  'south',
] as const;

export type ThingShelf = (typeof THING_SHELVES)[number];

/** Which shelf a bundled model is kept on, told by its name; the first that takes it has it. */
const SHELVED: readonly (readonly [ThingShelf, RegExp])[] = [
  ['bridge', /^(span|bridge|pier)_|^prop_vineBridge$/],
  ['jungle', /^prop_(buttressTree|wallTree|rootCurtain|fernClump|broadLeaves|tangledVines|jungleLog|floweringVine)$/],
  [
    'dig',
    /^prop_(greatBoulder|dartWall|sinkingSlab|jewelPedestal|stonePortcullis|digTrench|digScaffold|siftingTable|diggersBarrow|findsTable|ropeLadder)$/,
  ],
  ['door', /^prop_floorHatch$/],
  ['light', /^prop_(andon|stoneLantern|sternLantern)$/],
  ['houseWall', /_(wall|parapet)$/],
  ['wall', /_wall(_|$)|_fence$|^palisade_spikes$/],
  [
    'laid',
    /^prop_(rugMedallion|modernRug|redCarpet|blueCarpet|furPelt|fallenLeaves|petals|strawLitter|mossPatch|cobweb|floorCracks|scorchMark|bloodSplatter|footprints|cartRuts|puddle|hazardStripes|landingPad|guideLights|floorVent|cableRun|coolantSpill|scatteredPapers|crosswalk|roadArrow|parkingBay|manhole|oilStain|tyreMarks|steppingStones|talismans|courtLines|hopscotch)$/,
  ],
  [
    'street',
    /^prop_(car|policeCar|taxi|bicycle|trafficLight|streetLamp|trashBags|dumpster|trafficCones|roadBarrier|jerseyBarrier|sandbags|oilDrums|generator|ironManhole)$/,
  ],
  [
    'office',
    /^prop_(lockers|officeDesk|officeChair|whiteboard|fileCabinets|copier|hospitalBed|operatingTable|ironBed|wheelchair|theatreLamp|medicineCabinet|receptionDesk|morgueDrawers|dripScreen|waitingBench)$/,
  ],
  [
    'space',
    /^prop_(cryoPod|controlConsole|pilotSeat|holoTable|serverRacks|reactorCore|specimenTank|cargoPod|fuelCanisters|robotArm|sentryGun|energyGate|transporter|dishAntenna|shuttle|rover|labBench|hydroponics|crewBunks|shipTerminal|energyCover|workLight|fuelSphere)$/,
  ],
  [
    'wafu',
    /^prop_(tansu|zataku|byobu|tokonoma|futon|irori|kamado|torii|stepStone|tileEaves|offertoryBox|waterBasin|bambooFence|taiko|foodStall|stonesThree|stonesLow|stonesPair|pineIsland|tsukubai|teaHouse|chozuya|haiden)$/,
  ],
  [
    'school',
    /^prop_(schoolDesk|teacherDesk|blackboard|shoeLockers|scienceTable|vaultingBox|ballCart|grandPiano|handWash|basketballHoop|soccerGoal|swing|slide|ironBars)$/,
  ],
  [
    'sea',
    /^prop_(cannon|hammock|sternBench|chartTable|netsBarrels|mast|shrouds|pinRail|grating|helm|capstan|belfry|bowsprit|anchor|boatChocks|flag)/,
  ],
  ['south', /^prop_(bamboo(Bed|Table|Ladder)|clayStove|palmRoof|outriggerBoat|coconutPalm|shellsCoral|lighthouse)$/],
  ['snow', /^prop_(whiteStove|wallBench|woodRack|sledge|kamakura|snowLamp|snowman|snowDrift|porchSteps)$/],
  ['desert', /^prop_(divan|brassTray|rugStack|waterJars|clayOven|ropeWell|blackTent|shadeCloth|buriedColumns)$/],
  [
    'trade',
    /^prop_(drawerWall|scaleCounter|paperCounter|openTubs|clothShelf|hangingMeat|plateDresser|bellowsForge|slackTub|joinersBench|pottersWheel|potteryKiln|potteryShelf|printingPress|typeCase|dryingSheets|glassFurnace|tailorsTable)$/,
  ],
  [
    'shopping',
    /^prop_(goodsGondola|drinkCooler|chilledCase|checkout|checkoutBack|magazineRack|cashMachine|tatamiCounter|vegetableCrates|hangingBaskets|paperbackShelf|bookIsland|bookWagon|candyCases|hangingSweets|bottleCooler|sampleCase|coffeeBooth|coffeeCounter|cupShelf|awning(Green|Stripe|Navy))$/,
  ],
  [
    'mansion',
    /^prop_(grandStair|mirrorMantel|chandelier|tallClock|longTable|highChair|landscapePicture|billiardTable|portico|fallenCeiling|floorHole|leafDrift|glassShards|toppledShelf|wallIvy|kitchenRange|parlourPalm|piledDesks|fallenTiles)$/,
  ],
  ['magic', /^prop_(ladderShelf|scrollRack|floatingCrystal|greatTelescope)$/],
  ['cellar', /^prop_(spiralStair|sluiceGate|brickWeir|plankBridge|rungShaft)$/],
  ['home', /^prop_(sofa|television|refrigerator|kitchenCounter|washingMachine)$/],
  ['war', /^prop_(ballista|catapult|trainingDummy|archeryTarget|pillory|gallows|warTable)$/],
  [
    'ruin',
    /^prop_(runestone|trilithon|obelisk|marbleColumn|brokenColumn|fallenPillar|stoneRail|fallenBlocks|carvedStele|roundAltar|censerStand|fallenPilaster|poolEdge|bathPool|mossySteps|shrineBase|brokenJar)$/,
  ],
  ['tree', /^(tree|grove)_|^prop_bamboo$/],
  ['plant', /^(bush|cactus|crop)_|^(hay|planter|prop_plant|prop_stump|prop_fallenLog|prop_giantMushrooms)$/],
  ['camp', /^prop_(tent|bedroll|campPot|woodpile|noticeBoard|signpost|rowboat|sailboat)$/],
  ['grave', /^prop_(gravestone|woodenGraves|mausoleum|graveyardGate|sarcophagus|coffin|boneHeap|skeleton)/],
  ['rock', /^(rock|mount)_|^prop_(stalagmites|oreVein|rubble|stoneHeap)$/],
  ['modern', /^(roof|junk)_|^prop_(vendingMachine|speaker|aquarium|container|pipe|drainPipe)/],
  [
    'tavern',
    /^prop_(neon|barTable|barCounter|barrelRack|roundTable|harp$|tavern|gaming|slot|arcade|roulette|backBar|boothSofa|jukebox|counter|shopCounter|still)/,
  ],
  [
    'magic',
    /^prop_(alchemy|cauldron|magicCircle|portal|crystal|eggNest|pipeOrgan|greatBell|orrery|telescope|altar|shrine|holy|lectern|gargoyle)|Sigil$|^totem$/,
  ],
  ['cellar', /^prop_(lever|torture|cage|hangingChains|ladder|mineCart|anvil|forge)/],
  [
    'storage',
    /^prop_(crate|barrel|book|cupboard|wardrobe|treasure|chest|shelf|goodsShelf|storageJars|flourSacks|safe|potionShelf|powderKeg|weaponRack)/,
  ],
  ['village', /^prop_(coveredWagon|loom|spinningWheel|trough|laundryLine|beehives|scarecrow)$/],
  ['furniture', /^prop_|^(bench|hearth)$/],
  ['building', /^(house|shop|inn|church|stone_tower|watchtower|windmill|watermill)/],
  ['village', /./],
];

export function shelfOfModel(id: string): ThingShelf {
  return SHELVED.find(([, takes]) => takes.test(id))![0];
}

/** How tall a wall set down off the shelf stands, in cells, as those of a generated dungeon do. */
const WALL_TALL = 2;
/** How high over the floor a lamp made to hang on a wall hangs, in cells. */
const SCONCE_LIFT = 1.1;

/** The lamps on the shelf: how each burns, and how wide, deep and tall it stands, in cells. */
export const SHELF_LIGHTS: Readonly<
  Record<BundledLightModel, { readonly preset: LightPreset; readonly made: readonly [number, number, number] }>
> = {
  light_torch: { preset: LightPreset.TORCH, made: [0.24, 0.24, 1] },
  light_sconce: { preset: LightPreset.SCONCE, made: [0.35, 0.22, 0.55] },
  light_brazier: { preset: LightPreset.BRAZIER, made: [0.7, 0.7, 0.51] },
  light_campfire: { preset: LightPreset.CAMPFIRE, made: [0.8, 0.8, 0.98] },
};

/** One thing that may be taken off the shelf. */
export type ShelfThing =
  | {
      readonly kind: 'model';
      readonly id: string;
      readonly shelf: ThingShelf;
      readonly model: PlaceableModel;
      /** For furniture as it is in an old dark place: which it is of, and what has become of it. */
      readonly worn?: { readonly of: string; readonly as: 'aged' | 'opened' | 'wrecked' };
    }
  | { readonly kind: 'stair'; readonly id: DungeonStairId; readonly shelf: 'cellar' }
  | { readonly kind: 'wall'; readonly id: DungeonKitId; readonly shelf: 'wall' }
  | { readonly kind: 'door'; readonly id: DoorKind; readonly shelf: 'door' }
  | { readonly kind: 'block'; readonly id: WallTextureId | 'clear'; readonly shelf: 'block' }
  | { readonly kind: 'light'; readonly id: BundledLightModel; readonly shelf: 'light' };

/** The shelves of what stands in houses lived in, whose furniture long left to itself has a shelf of its own. */
const LIVED_IN: readonly ThingShelf[] = ['mansion', 'school', 'wafu', 'office'];

/** The furniture of old dark places, that long stood there and that somebody has been at, each as large as it is new. */
const AGED_THINGS: readonly ShelfThing[] = [
  ...AGED_FURNISHINGS.map((piece) => agedThing(piece, `aged_${piece}`, 'aged')),
  ...OPENED_FURNISHINGS.map((piece) => {
    const { model, height, isWreck } = OPENED_LOOKS[piece]!;
    return agedThing(piece, model, isWreck ? 'wrecked' : 'opened', height);
  }),
];

function agedThing(piece: string, id: string, as: 'aged' | 'opened' | 'wrecked', tall?: number): ShelfThing {
  const of = `prop_${piece}`;
  const shelf = LIVED_IN.includes(shelfOfModel(of)) ? 'derelict' : 'aged';
  const made = placeableModelOf(of)!;
  // How tall it is told in is the size of the one it is of, by which the model is scaled when it is set down.
  const scale = made.size / Math.max(made.made.wide, made.made.deep);
  const model: PlaceableModel = {
    ...made,
    id,
    made: { ...made.made, tall: tall === undefined ? made.made.tall : tall / scale },
    blocksMove: made.blocksMove && as !== 'wrecked',
  };
  return { kind: 'model', id, shelf, model, worn: { of, as } };
}

/** Everything the app offers a map to be set out with, shelf by shelf. */
export const SHELF_THINGS: readonly ShelfThing[] = [
  ...DUNGEON_KIT_IDS.map((id): ShelfThing => ({ kind: 'wall', id, shelf: 'wall' })),
  ...DOOR_KINDS.map((id): ShelfThing => ({ kind: 'door', id, shelf: 'door' })),
  ...(['clear', ...WALL_TEXTURE_IDS] as const).map((id): ShelfThing => ({ kind: 'block', id, shelf: 'block' })),
  ...(Object.keys(SHELF_LIGHTS) as BundledLightModel[]).map((id): ShelfThing => ({
    kind: 'light',
    id,
    shelf: 'light',
  })),
  ...PLACEABLE_MODELS.map((model): ShelfThing => ({
    kind: 'model',
    id: model.id,
    shelf: shelfOfModel(model.id),
    model,
  })),
  ...AGED_THINGS,
  ...DUNGEON_STAIR_IDS.map((id): ShelfThing => ({ kind: 'stair', id, shelf: 'cellar' })),
].sort((a, b) => THING_SHELVES.indexOf(a.shelf) - THING_SHELVES.indexOf(b.shelf));

/**
 * The pictures the faces of a block or a door off the shelf wear, by the identifiers the room holds them under; empty
 * for clear glass.
 */
export interface BlockPictures {
  readonly wall: string;
  readonly top: string;
}

/**
 * A thing off the shelf as it is taken in hand, called by a name. A block and a door are given their pictures, which
 * the room is to hold.
 */
export function thingOffShelf(thing: ShelfThing, name: string, pictures: BlockPictures | null): ThingInHand {
  if (thing.kind === 'model') return bundledThing(thing.model, name);
  if (thing.kind === 'stair') {
    // Climbed from the front, as a generated one is, and drawn as what a piece walks up rather than against.
    const look = modelledLook(thing.id, name, STAIR_HEIGHTS[thing.id], false, false);
    return { width: 1, depth: 1, turn: 0, lift: 0, look: { ...look, slope: true, slopeSides: 's', slopeDirection: 2 } };
  }
  if (thing.kind === 'light') {
    const { preset, made } = SHELF_LIGHTS[thing.id];
    const [width, depth, tall] = made;
    const look = modelledLook(BUNDLED_LIGHT_MODELS[thing.id], name, tall, false, false);
    return {
      width,
      depth,
      turn: 0,
      lift: thing.id === 'light_sconce' ? SCONCE_LIFT : 0,
      look: { ...look, passage: 'open', light: lightOfPreset(preset, look.light) },
    };
  }
  if (thing.kind === 'door') return doorInHand(thing.id, name, pictures?.wall ?? '');
  if (thing.kind === 'wall') {
    return { width: 1, depth: 1, turn: 0, lift: 0, look: modelledLook(thing.id, name, WALL_TALL, true, true) };
  }
  const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
  const images = { ...plain.images, wall: pictures?.wall ?? '', floor: pictures?.top ?? '' };
  return {
    ...{ width: 1, depth: 1, turn: 0, lift: 0 },
    look: { ...plain, name, height: WALL_TALL, blocksClimb: true, tiledTexture: true, locked: true, images },
  };
}

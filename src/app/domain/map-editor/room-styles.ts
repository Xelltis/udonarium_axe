import type { AtWindows } from '@axe/domain/map-editor/room-sills';
import type { TextureId, WallTextureId } from '@axe/domain/media/texture-catalog';
import type { DungeonPropId } from '@axe/domain/media/texture-catalog';
import {
  DUNGEON_ATMOSPHERE_IDS,
  DUNGEON_ATMOSPHERES,
  type DungeonAtmosphere,
  type DungeonDoorStyle,
} from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import {
  DUNGEON_ROOM_ROLES,
  DungeonRoomRole,
  type DungeonRoomRoleValue,
  type FurnishingId,
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type DungeonKitId, dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import type { FurnishingPlan } from '@axe/domain/tabletop/dungeon/room-furnishing';
import type { MapLighting } from '@axe/domain/tabletop/map-blocks';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import type { WallLook } from '@axe/domain/tabletop/wall-look';

/** What a room of a style may be: the part it plays, and which of the kinds of room kept for that part. */
export interface RoomKind {
  readonly id: string;
  readonly role: DungeonRoomRoleValue;
  readonly set?: string;
  readonly labelKey: string;
}

/** What is let into the walls of a room that looks out: which look, whether in every other cell, and whether along both the sides of it, as those of a ship are. */
export interface Openings {
  readonly look: WallLook;
  readonly isApart?: boolean;
  readonly isAlongBoth?: boolean;
}

/** How a room is built and what it is furnished with. */
export interface RoomStyle {
  readonly id: string;
  readonly labelKey: string;
  /** The model its walls are drawn as. */
  readonly wall: string;
  /** What its walls are faced with where no model is drawn. */
  readonly face: WallTextureId;
  readonly floor: TextureId;
  /** What the rooms playing a part are paved with, where not with that. */
  readonly partFloors: Readonly<Partial<Record<DungeonRoomRoleValue, TextureId>>>;
  /** How far over the ground its floors lie, on posts, in cells; left out for a place whose floors lie on it. */
  readonly rise?: number;
  /** The parts whose rooms have their floor on the ground even where the others lie over it. */
  readonly onGround?: readonly DungeonRoomRoleValue[];
  /** What a kind of its rooms is paved with, where not as the others of its part are. */
  readonly kindFloors?: Readonly<Record<string, TextureId>>;
  /** The model of the steps that stand before a door of it that leads up to a floor on posts. */
  readonly doorstep?: string;
  /** The door it is come into by from out of doors, where that is another than hangs between its rooms. */
  readonly outerDoor?: Pick<RoomStyle, 'door' | 'doorStyle' | 'hangsOwnDoors'>;
  /** The kinds of its rooms that look out, by windows in the wall across from the one they are come into by. */
  readonly windowed?: readonly string[];
  /** What is let into those walls for a kind of its rooms, where not windows along the one that looks out. */
  readonly openings?: Readonly<Record<string, Openings>>;
  /** What is let into its walls on the side of a garden, where that is not what they have elsewhere. */
  readonly ontoGarden?: Openings;
  /** What stands at the windows of a kind of its rooms. */
  readonly atWindows?: Readonly<Record<string, AtWindows>>;
  /** How tall its walls stand, in cells. */
  readonly height: number;
  readonly door: DungeonPropId;
  readonly doorStyle: DungeonDoorStyle;
  /** Whether its doors are drawn as doors of their own rather than out of the parts of its walls. */
  readonly hangsOwnDoors: boolean;
  /** Whether its furniture has stood long in the dark. */
  readonly aged: boolean;
  readonly plans: readonly FurnishingPlan[];
  readonly lighting?: MapLighting;
  /** The furniture its lamps are, standing on its floor by the walls, where it is lit by none of those of a generated place. */
  readonly lamp?: FurnishingId;
  readonly kinds: readonly RoomKind[];
}

const GENERATOR = 'feature.tabletop.dungeonGenerator';

/** The kinds of room a place furnishes, each once, those it keeps for a part named by themselves. */
function kindsOf(
  { furnishings = [], roomSets }: Pick<DungeonAtmosphere, 'furnishings' | 'roomSets'>,
  labelKeyOf: (id: string) => string
): RoomKind[] {
  const kinds = new Map<string, RoomKind>();
  for (const role of DUNGEON_ROOM_ROLES) {
    if (role === DungeonRoomRole.Entrance && !furnishings.some(({ roles }) => roles.includes(role))) continue;
    for (const set of new Set<string | undefined>(roomSets?.[role] ?? [undefined])) {
      const goesIn = furnishings.some(
        (plan) =>
          plan.roles.includes(role) &&
          (plan.set === undefined || (set !== undefined && [plan.set].flat().includes(set)))
      );
      const id = set ?? role;
      if (goesIn && !kinds.has(id)) kinds.set(id, { id, role, ...(set ? { set } : {}), labelKey: labelKeyOf(id) });
    }
  }
  return [...kinds.values()];
}

function doorOf({ door, algorithm, id }: DungeonAtmosphere): DungeonPropId {
  return door ?? (algorithm === 'cave' ? 'door_stone' : id === 'crypt' ? 'door_iron_grate' : 'door_wood');
}

function styleOfPlace(place: DungeonAtmosphere, wall: string): RoomStyle {
  const named = place.roleNames ? `${GENERATOR}.roleIn.${place.roleNames}` : `${GENERATOR}.role`;
  return {
    id: place.id,
    labelKey: `${GENERATOR}.atmosphere.${place.id}`,
    wall,
    face: place.defaultWall,
    floor: place.defaultFloor,
    partFloors: place.roleFloors ?? {},
    height: place.wallHeight,
    door: doorOf(place),
    doorStyle: place.doorStyle,
    hangsOwnDoors: place.ownDoors === true,
    aged: place.aged === true,
    plans: place.furnishings ?? [],
    ...(place.lighting ? { lighting: place.lighting } : {}),
    kinds: kindsOf(place, (id) => `${named}.${id}`),
  };
}

const { Hall, Chamber, DeadEnd } = DungeonRoomRole;

/** What the rooms of a house are furnished with: one to live in, one to cook in, one to sleep in and one to keep things in. */
const HOUSE_PLANS: readonly FurnishingPlan[] = [
  { piece: 'fireplace', arrangement: 'wall', farFirst: true, roles: [Hall], every: 40, most: 1 },
  { piece: 'tableWood', arrangement: 'scatter', roles: [Hall], every: 22 },
  { piece: 'chairWood', arrangement: 'scatter', roles: [Hall], every: 12 },
  { piece: 'bookshelf', arrangement: 'wall', farFirst: true, roles: [Hall], every: 26, most: 1 },
  { piece: 'cupboard', arrangement: 'wall', farFirst: true, roles: [Hall], every: 30, most: 1 },
  { piece: 'breadOven', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 40, most: 1, set: 'kitchen' },
  { piece: 'cupboard', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 16, most: 2, set: 'kitchen' },
  { piece: 'shelfGoods', arrangement: 'wall', roles: [Chamber], every: 20, most: 1, set: 'kitchen' },
  { piece: 'tableWood', arrangement: 'scatter', roles: [Chamber], every: 24, set: 'kitchen' },
  { piece: 'storageJars', arrangement: 'corners', roles: [Chamber], every: 14, set: 'kitchen' },
  { piece: 'bed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 14, most: 2, set: 'bedroom' },
  { piece: 'wardrobe', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 26, most: 1, set: 'bedroom' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 26, most: 1, set: 'bedroom' },
  { piece: 'chairWood', arrangement: 'scatter', roles: [Chamber], every: 26, set: 'bedroom' },
  { piece: 'barrel', arrangement: 'corners', roles: [DeadEnd], every: 4, pieces: ['barrel', 'crate', 'flourSacks'] },
  { piece: 'shelfGoods', arrangement: 'wall', roles: [DeadEnd], every: 10, most: 2 },
];

/**
 * What a house with mats on its floors is furnished with: a room to receive guests in before the alcove, one round a
 * hearth, one to sleep in, and those whose floor is earth, to cook in and to keep things in.
 */
const MATTED_PLANS: readonly FurnishingPlan[] = [
  { piece: 'tokonoma', arrangement: 'wall', farFirst: true, roles: [Hall], every: 60, most: 1, set: 'parlour' },
  { piece: 'zataku', arrangement: 'centre', roles: [Hall], every: 0, set: 'parlour' },
  { piece: 'byobu', arrangement: 'wall', farFirst: true, roles: [Hall], every: 50, most: 1, set: 'parlour' },
  { piece: 'irori', arrangement: 'centre', roles: [Hall], every: 0, set: 'hearthside' },
  { piece: 'tansu', arrangement: 'wall', farFirst: true, roles: [Hall], every: 34, most: 1, set: 'hearthside' },
  { piece: 'storageJars', arrangement: 'corners', roles: [Hall], every: 24, set: 'hearthside' },
  { piece: 'futon', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 12, most: 3, set: 'bedroom' },
  { piece: 'tansu', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 26, most: 1, set: 'bedroom' },
  { piece: 'byobu', arrangement: 'wall', roles: [Chamber], every: 50, most: 1, set: 'bedroom' },
  { piece: 'kamado', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 40, most: 1, set: 'kitchen' },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 22, most: 1, set: 'kitchen' },
  { piece: 'storageJars', arrangement: 'corners', roles: [DeadEnd], every: 12, set: 'kitchen' },
  { piece: 'tansu', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 14, most: 2, set: 'storeroom' },
  {
    ...{ piece: 'barrel', arrangement: 'corners', roles: [DeadEnd], every: 6, set: 'storeroom' },
    pieces: ['barrel', 'crate', 'storageJars', 'flourSacks'],
  },
];

/** What the rooms of a school are furnished with, those a class sits in facing the blackboard and the desk before it. */
const SCHOOL_PLANS: readonly FurnishingPlan[] = [
  {
    ...{ piece: 'schoolDesk', arrangement: 'rows', roles: [Hall], every: 0, set: 'classroom' },
    ...{ back: 'blackboard', lead: 'teacherDesk' },
  },
  { piece: 'bookshelf', arrangement: 'wall', roles: [Hall], every: 60, most: 1, set: 'classroom' },
  {
    ...{ piece: 'scienceTable', arrangement: 'rows', roles: [Hall], every: 0, set: 'science' },
    ...{ back: 'blackboard', lead: 'teacherDesk' },
  },
  { piece: 'potionShelf', arrangement: 'wall', roles: [Hall], every: 34, most: 2, set: 'science' },
  { piece: 'grandPiano', arrangement: 'centre', roles: [Chamber], every: 0, set: 'music' },
  { piece: 'blackboard', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 60, most: 1, set: 'music' },
  { piece: 'chairWood', arrangement: 'scatter', roles: [Chamber], every: 12, set: 'music' },
  { piece: 'shoeLockers', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 12, most: 3, set: 'doorway' },
  { piece: 'handWash', arrangement: 'wall', roles: [Chamber], every: 50, most: 1, set: 'doorway' },
  { piece: 'vaultingBox', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 20, most: 2, set: 'gymStore' },
  { piece: 'ballCart', arrangement: 'wall', roles: [DeadEnd], every: 14, most: 2, set: 'gymStore' },
  { piece: 'crate', arrangement: 'corners', roles: [DeadEnd], every: 14, set: 'gymStore' },
];

/** What there is aboard a ship: a cabin for whoever commands her, the deck her guns are fought from, where her crew sleeps, and her hold. */
const SHIP_PLANS: readonly FurnishingPlan[] = [
  { piece: 'chartTable', arrangement: 'centre', roles: [Hall], every: 0, set: 'captain' },
  { piece: 'bed', arrangement: 'wall', farFirst: true, roles: [Hall], every: 60, most: 1, set: 'captain' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Hall], every: 40, most: 1, set: 'captain' },
  {
    piece: 'netsBarrels',
    arrangement: 'corners',
    roles: [Hall],
    every: 30,
    set: 'gunDeck',
    pieces: ['barrel', 'crate'],
  },
  { piece: 'powderKeg', arrangement: 'scatter', roles: [Hall], every: 30, set: 'gunDeck' },
  { piece: 'hammock', arrangement: 'scatter', roles: [Chamber], every: 6, set: 'berth' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 20, most: 2, set: 'berth' },
  {
    ...{ piece: 'netsBarrels', arrangement: 'corners', roles: [DeadEnd], every: 4, set: 'hold' },
    pieces: ['netsBarrels', 'barrel', 'crate', 'barrel', 'flourSacks'],
  },
  { piece: 'crate', arrangement: 'scatter', roles: [DeadEnd], every: 14, set: 'hold' },
];

/**
 * What a house of mud brick is furnished with: a room to receive guests in with seats along its walls round a tray for
 * tea, one to sleep in, one to bake and cook in, and one where water and grain are kept.
 */
const MUD_PLANS: readonly FurnishingPlan[] = [
  { piece: 'brassTray', arrangement: 'centre', roles: [Hall], every: 0, set: 'salon' },
  { piece: 'divan', arrangement: 'wall', farFirst: true, roles: [Hall], every: 9, most: 4, set: 'salon' },
  { piece: 'rugStack', arrangement: 'wall', roles: [Hall], every: 60, most: 1, set: 'salon' },
  { piece: 'bed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 14, most: 2, set: 'bedroom' },
  { piece: 'rugStack', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'bedroom' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 26, most: 1, set: 'bedroom' },
  { piece: 'clayOven', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 40, most: 1, set: 'kitchen' },
  { piece: 'waterJars', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 20, most: 1, set: 'kitchen' },
  { piece: 'storageJars', arrangement: 'corners', roles: [DeadEnd], every: 12, set: 'kitchen' },
  { piece: 'waterJars', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 12, most: 2, set: 'storeroom' },
  {
    ...{ piece: 'flourSacks', arrangement: 'corners', roles: [DeadEnd], every: 6, set: 'storeroom' },
    pieces: ['flourSacks', 'storageJars', 'crate', 'rugStack'],
  },
];

/**
 * What a house of logs in a country of snow is furnished with: a room to live in round its great stove, benches built in
 * along its walls, one to sleep in, the cold porch it is come into by, and one where the winter's stores are kept.
 */
const SNOW_PLANS: readonly FurnishingPlan[] = [
  { piece: 'whiteStove', arrangement: 'wall', farFirst: true, roles: [Hall], every: 60, most: 1, set: 'living' },
  { piece: 'wallBench', arrangement: 'wall', roles: [Hall], every: 16, most: 3, set: 'living' },
  { piece: 'tableWood', arrangement: 'scatter', roles: [Hall], every: 40, set: 'living' },
  { piece: 'chairWood', arrangement: 'scatter', roles: [Hall], every: 24, set: 'living' },
  { piece: 'cupboard', arrangement: 'wall', farFirst: true, roles: [Hall], every: 50, most: 1, set: 'living' },
  { piece: 'bed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 16, most: 2, set: 'bedroom' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 26, most: 1, set: 'bedroom' },
  { piece: 'wallBench', arrangement: 'wall', roles: [Chamber], every: 30, most: 1, set: 'bedroom' },
  { piece: 'woodRack', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 12, most: 2, set: 'porch' },
  { piece: 'sledge', arrangement: 'wall', roles: [DeadEnd], every: 20, most: 1, set: 'porch' },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 16, most: 1, set: 'storeroom' },
  {
    ...{ piece: 'barrel', arrangement: 'corners', roles: [DeadEnd], every: 5, set: 'storeroom' },
    pieces: ['barrel', 'flourSacks', 'crate', 'storageJars'],
  },
];

/** What a hut of bamboo on posts is furnished with: a room everyone eats and sits in, one to sleep in, and one for what is caught and grown. */
const STILT_PLANS: readonly FurnishingPlan[] = [
  { piece: 'bambooTable', arrangement: 'centre', roles: [Hall], every: 0, set: 'commonRoom' },
  { piece: 'clayStove', arrangement: 'wall', farFirst: true, roles: [Hall], every: 60, most: 1, set: 'commonRoom' },
  { piece: 'storageJars', arrangement: 'corners', roles: [Hall], every: 30, set: 'commonRoom' },
  { piece: 'hammock', arrangement: 'wall', roles: [Hall], every: 50, most: 1, set: 'commonRoom' },
  { piece: 'bambooBed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 14, most: 3, set: 'bedroom' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 26, most: 1, set: 'bedroom' },
  {
    ...{ piece: 'netsBarrels', arrangement: 'corners', roles: [DeadEnd], every: 7, set: 'storeroom' },
    pieces: ['netsBarrels', 'storageJars', 'flourSacks', 'barrel'],
  },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 16, most: 1, set: 'storeroom' },
];

/** The kinds of room a dwelling of today or of a village keeps for each part, and what they are furnished with. */
type Dwelling = Pick<RoomStyle, 'id' | 'wall' | 'face' | 'floor'> &
  Partial<RoomStyle> &
  Required<Pick<DungeonAtmosphere, 'roomSets'>>;

function dwelling({ roomSets, plans = HOUSE_PLANS, ...told }: Dwelling): RoomStyle {
  return {
    labelKey: `feature.mapEditor.room.style_${told.id}`,
    partFloors: {},
    height: 2,
    door: 'door_wood',
    doorStyle: 'swing',
    hangsOwnDoors: true,
    aged: false,
    ...told,
    plans,
    kinds: kindsOf({ furnishings: plans, roomSets }, (kind) => `feature.mapEditor.room.kind_${kind}`),
  };
}

function house(id: string, wall: string, face: WallTextureId, floor: TextureId): RoomStyle {
  return dwelling({ id, wall, face, floor, roomSets: { chamber: ['bedroom', 'kitchen'] } });
}

/** The styles a room may be built in: those of every place built out of a kit of walls, the houses of a village, one with mats on its floors, and a school. */
export const ROOM_STYLES: readonly RoomStyle[] = [
  ...DUNGEON_ATMOSPHERE_IDS.flatMap((id) => {
    const place = DUNGEON_ATMOSPHERES[id];
    return place.wallKit ? [styleOfPlace(place, place.wallKit)] : [];
  }),
  house('timberHouse', 'timber_frame_wall', 'wall_timber', 'oak_parquet'),
  house('stoneHouse', 'stone_room_wall', 'wall_rubble', 'wood_plank'),
  house('logHouse', 'log_wall', 'wall_timber', 'wood_plank'),
  dwelling({
    ...{ id: 'mattedHouse', wall: 'plaster_wall', face: 'wall_plaster', floor: 'tatami' },
    ...{ rise: 0.5, onGround: [DeadEnd], partFloors: { [DeadEnd]: 'school_yard' } },
    // The hearth is let into the boards of the room next to the earth floor, and mats are laid in the ones beyond.
    kindFloors: { hearthside: 'home_planks' },
    windowed: ['parlour', 'hearthside', 'bedroom'],
    ...{ door: 'door_fusuma', doorStyle: 'slide', plans: MATTED_PLANS, lamp: 'andon' },
    outerDoor: { door: 'door_lattice', doorStyle: 'slide', hangsOwnDoors: true },
    roomSets: {
      hall: ['parlour', 'hearthside'],
      chamber: ['bedroom'],
      deadEnd: ['kitchen', 'storeroom'],
    },
  }),
  dwelling({
    ...{ id: 'school', wall: 'school_wall', face: 'wall_concrete', floor: 'home_planks' },
    windowed: ['classroom', 'science', 'music'],
    partFloors: { [Chamber]: 'school_corridor', [DeadEnd]: 'concrete_floor' },
    ...{ door: 'door_classroom', doorStyle: 'slide', plans: SCHOOL_PLANS },
    outerDoor: { door: 'door_steel', doorStyle: 'swing', hangsOwnDoors: true },
    lighting: { wall: ['fluorescent'], open: [], colors: ['#f4f7ff'] },
    roomSets: { hall: ['classroom', 'science'], chamber: ['music', 'doorway'], deadEnd: ['gymStore'] },
  }),
  dwelling({
    ...{ id: 'sailingShip', wall: 'ship_wall', face: 'wall_timber', floor: 'ship_planks', height: 1.5 },
    windowed: ['captain', 'gunDeck'],
    openings: { gunDeck: { look: 'port', isApart: true, isAlongBoth: true } },
    atWindows: { captain: { piece: 'sternBench', looksOut: false }, gunDeck: { piece: 'cannon', looksOut: true } },
    ...{ door: 'door_cabin', doorStyle: 'swing', plans: SHIP_PLANS },
    lighting: { wall: ['lantern'], open: [] },
    roomSets: { hall: ['captain', 'gunDeck'], chamber: ['berth'], deadEnd: ['hold'] },
  }),
  dwelling({
    ...{ id: 'mudHouse', wall: 'mud_wall', face: 'wall_plaster', floor: 'terracotta_tiles' },
    partFloors: { [DeadEnd]: 'earth_floor' },
    windowed: ['salon', 'bedroom'],
    openings: { salon: { look: 'window', isApart: true }, bedroom: { look: 'window', isApart: true } },
    // Its small windows look out on the street, and the large ones on the court alone.
    ontoGarden: { look: 'grate', isApart: true },
    ...{ door: 'door_mudlow', doorStyle: 'swing', plans: MUD_PLANS },
    outerDoor: { door: 'door_horseshoe', doorStyle: 'swing', hangsOwnDoors: true },
    lighting: { wall: ['sconce'], open: [] },
    roomSets: { hall: ['salon'], chamber: ['bedroom'], deadEnd: ['kitchen', 'storeroom'] },
  }),
  dwelling({
    ...{ id: 'snowHouse', wall: 'izba_wall', face: 'wall_timber', floor: 'raw_planks' },
    // Its rooms lie over a cellar as high as half a cell, and are stepped up into from the cold of the porch.
    ...{ rise: 0.5, onGround: [DeadEnd], doorstep: 'prop_porchSteps' },
    windowed: ['living', 'bedroom'],
    openings: { living: { look: 'window', isApart: true }, bedroom: { look: 'window', isApart: true } },
    ...{ door: 'door_izba', doorStyle: 'swing', plans: SNOW_PLANS },
    lighting: { wall: ['lantern'], open: [] },
    roomSets: { hall: ['living'], chamber: ['bedroom'], deadEnd: ['porch', 'storeroom'] },
  }),
  dwelling({
    ...{ id: 'stiltHut', wall: 'amakan_wall', face: 'wall_timber', floor: 'split_bamboo' },
    ...{ rise: 0.5, doorstep: 'prop_bambooLadder' },
    windowed: ['commonRoom', 'bedroom'],
    openings: { commonRoom: { look: 'window', isApart: true }, bedroom: { look: 'window', isApart: true } },
    ...{ door: 'door_bamboo', doorStyle: 'slide', plans: STILT_PLANS },
    lighting: { wall: ['lantern'], open: [] },
    roomSets: { hall: ['commonRoom'], chamber: ['bedroom'], deadEnd: ['storeroom'] },
  }),
];

/** What a room of a style is paved with, for the kind it is fitted out as; null for one of none yet. */
export function floorOfKind(style: RoomStyle, kind: RoomKind | null): TextureId {
  if (!kind) return style.floor;
  return style.kindFloors?.[kind.id] ?? style.partFloors[kind.role] ?? style.floor;
}

export function roomStyleOf(id: string): RoomStyle {
  return ROOM_STYLES.find((style) => style.id === id) ?? ROOM_STYLES[0];
}

/** Where the picture of the walls of a style is served from. */
export function wallsPictureUrl({ wall }: Pick<RoomStyle, 'wall'>): string {
  return placeableModelIconUrl(wall) ?? dungeonKitPictureUrl(wall as DungeonKitId);
}

/** The style walls of a model are first found in, or null for a wall of none. */
export function styleOfWall(model: string): RoomStyle | null {
  return ROOM_STYLES.find(({ wall }) => wall === model) ?? null;
}

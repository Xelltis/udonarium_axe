import type { AtWindows } from '@axe/domain/map-editor/room-sills';
import type { SalesFloor } from '@axe/domain/map-editor/sales-floor';
import type { StreetSide } from '@axe/domain/map-editor/street-side';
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

/**
 * What is let into the walls of a room that looks out: which look, whether in every other cell, and whether along both the
 * sides of it, as those of a ship are, or spaced out along every side nothing lies past, as those of a house standing by
 * itself are; or as what front of a shop, on the side of the street with its door in it: `arched`,
 * counters under arches of stone, or `glazed`, panes of glass all along it, or in every other cell from the door on.
 */
export interface Openings {
  readonly look: WallLook;
  readonly front?: 'arched' | 'glazed';
  /** How far along a front of glass its door is, as a share of it, where that is not by one end of it. */
  readonly doorAt?: number;
  readonly isApart?: boolean;
  readonly isAlongBoth?: boolean;
  readonly isAllRound?: boolean;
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
  /** The door that hangs beside the front of a shop let into its walls, under the end of its arch. */
  readonly frontDoor?: Pick<RoomStyle, 'door' | 'doorStyle' | 'hangsOwnDoors'>;
  /** The door a room of it is come into by where a piece of furniture stands in it, which that door is made for. */
  readonly doorsBy?: Readonly<Partial<Record<FurnishingId, Pick<RoomStyle, 'door' | 'doorStyle' | 'hangsOwnDoors'>>>>;
  /** The kinds of its rooms that look out, by windows in the wall across from the one they are come into by. */
  readonly windowed?: readonly string[];
  /** What is let into those walls for a kind of its rooms, where not windows along the one that looks out. */
  readonly openings?: Readonly<Record<string, Openings>>;
  /** What is let into its walls on the side of a garden, where that is not what they have elsewhere. */
  readonly ontoGarden?: Openings;
  /** What stands at the windows of a kind of its rooms. */
  readonly atWindows?: Readonly<Record<string, AtWindows>>;
  /** How the floors of its kinds of room that are walked round and bought from are set out. */
  readonly salesFloors?: Readonly<Record<string, SalesFloor>>;
  /** What its kinds of room that sell to the street have out on it. */
  readonly onStreet?: Readonly<Record<string, StreetSide>>;
  /** What hangs on the walls of a kind of its rooms, one to so many cells of floor; and what hangs over the middle of it. */
  readonly hangings?: Readonly<Record<string, { readonly piece: FurnishingId; readonly every: number }>>;
  readonly overhead?: Readonly<Record<string, FurnishingId>>;
  /** For what a style is once nobody has lived in it for long, which style that is of; and what lies about in it then. */
  readonly ruinOf?: string;
  readonly debris?: readonly FurnishingPlan[];
  /** What has grown up its walls out of doors by then, the most of each to a room. */
  readonly overgrowth?: StreetSide['stands'];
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

/**
 * The kinds of room a place furnishes, each once, those it keeps for a part named by themselves; those set out some
 * other way among them.
 */
function kindsOf(
  { furnishings = [], roomSets }: Pick<DungeonAtmosphere, 'furnishings' | 'roomSets'>,
  labelKeyOf: (id: string) => string,
  setOut: readonly string[] = []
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
      if ((goesIn || setOut.includes(id)) && !kinds.has(id))
        kinds.set(id, { id, role, ...(set ? { set } : {}), labelKey: labelKeyOf(id) });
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
    // Its floors lie over its water, which stands on the board and no lower.
    ...(place.waterways ? { rise: place.waterways.walkway } : {}),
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

/**
 * What there is aboard a ship: a cabin for whoever commands her, the deck her guns are fought from, where her crew
 * sleeps, and her hold.
 */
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

/**
 * What a hut of bamboo on posts is furnished with: a room everyone eats and sits in, one to sleep in, and one for what
 * is caught and grown.
 */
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

/**
 * What is sold in a street and made there: a shop of pots and pans, one of food, one of herbs, one of cloth, and where a
 * smith, a potter, a maker of glass, a printer and a joiner work, with a room to sleep in and one for their stock.
 */
const SHOP_PLANS: readonly FurnishingPlan[] = [
  { piece: 'scaleCounter', arrangement: 'centre', roles: [Hall], every: 0, set: 'store' },
  { piece: 'plateDresser', arrangement: 'wall', farFirst: true, roles: [Hall], every: 14, most: 2, set: 'store' },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [Hall], every: 16, most: 2, set: 'store' },
  { piece: 'potteryShelf', arrangement: 'wall', roles: [Hall], every: 22, most: 1, set: 'store' },
  { piece: 'barrel', arrangement: 'corners', roles: [Hall], every: 24, set: 'store', pieces: ['barrel', 'crate'] },
  { piece: 'scaleCounter', arrangement: 'centre', roles: [Hall], every: 0, set: 'grocery' },
  { piece: 'openTubs', arrangement: 'wall', farFirst: true, roles: [Hall], every: 10, most: 3, set: 'grocery' },
  { piece: 'hangingMeat', arrangement: 'wall', farFirst: true, roles: [Hall], every: 24, most: 1, set: 'grocery' },
  {
    ...{ piece: 'flourSacks', arrangement: 'corners', roles: [Hall], every: 16, set: 'grocery' },
    pieces: ['flourSacks', 'barrel', 'storageJars'],
  },
  { piece: 'paperCounter', arrangement: 'centre', roles: [Hall], every: 0, set: 'apothecary' },
  { piece: 'drawerWall', arrangement: 'wall', farFirst: true, roles: [Hall], every: 10, most: 3, set: 'apothecary' },
  { piece: 'potionShelf', arrangement: 'wall', roles: [Hall], every: 14, most: 2, set: 'apothecary' },
  { piece: 'storageJars', arrangement: 'corners', roles: [Hall], every: 24, set: 'apothecary' },
  { piece: 'tailorsTable', arrangement: 'centre', roles: [Hall], every: 0, set: 'clothier' },
  { piece: 'clothShelf', arrangement: 'wall', farFirst: true, roles: [Hall], every: 10, most: 3, set: 'clothier' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Hall], every: 24, most: 1, set: 'clothier' },
  { piece: 'bellowsForge', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 90, most: 1, set: 'smithy' },
  { piece: 'anvil', arrangement: 'before', of: 'bellowsForge', roles: [Chamber], every: 0, set: 'smithy' },
  { piece: 'slackTub', arrangement: 'wall', roles: [Chamber], every: 50, most: 1, set: 'smithy' },
  { piece: 'weaponRack', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'smithy' },
  { piece: 'barrel', arrangement: 'corners', roles: [Chamber], every: 20, set: 'smithy' },
  { piece: 'potteryKiln', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 90, most: 1, set: 'pottery' },
  { piece: 'pottersWheel', arrangement: 'scatter', roles: [Chamber], every: 26, set: 'pottery' },
  { piece: 'potteryShelf', arrangement: 'wall', roles: [Chamber], every: 13, most: 3, set: 'pottery' },
  { piece: 'storageJars', arrangement: 'corners', roles: [Chamber], every: 18, set: 'pottery' },
  { piece: 'glassFurnace', arrangement: 'centre', roles: [Chamber], every: 0, set: 'glasshouse' },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 26, most: 1, set: 'glasshouse' },
  { piece: 'crate', arrangement: 'corners', roles: [Chamber], every: 18, set: 'glasshouse' },
  { piece: 'printingPress', arrangement: 'centre', roles: [Chamber], every: 0, set: 'printshop' },
  { piece: 'typeCase', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 12, most: 3, set: 'printshop' },
  { piece: 'dryingSheets', arrangement: 'wall', roles: [Chamber], every: 26, most: 1, set: 'printshop' },
  { piece: 'bookPile', arrangement: 'corners', roles: [Chamber], every: 20, set: 'printshop' },
  { piece: 'joinersBench', arrangement: 'centre', roles: [Chamber], every: 0, set: 'joinery' },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 20, most: 2, set: 'joinery' },
  { piece: 'chairWood', arrangement: 'scatter', roles: [Chamber], every: 20, set: 'joinery' },
  { piece: 'woodRack', arrangement: 'wall', roles: [Chamber], every: 30, most: 1, set: 'joinery' },
  { piece: 'crate', arrangement: 'corners', roles: [Chamber], every: 20, set: 'joinery' },
  ...HOUSE_PLANS.filter(({ set }) => set === 'bedroom'),
  {
    ...{ piece: 'barrel', arrangement: 'corners', roles: [DeadEnd], every: 5, set: 'storeroom' },
    pieces: ['barrel', 'crate', 'flourSacks', 'storageJars'],
  },
  { piece: 'shelfGoods', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 12, most: 2, set: 'storeroom' },
];

/**
 * What the rooms of a shop that never closes behind its floor are furnished with: one for whoever works there, and one
 * for its stock.
 */
const CONVENIENCE_PLANS: readonly FurnishingPlan[] = [
  { piece: 'goodsShelf', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 12, most: 2, set: 'backRoom' },
  { piece: 'desk', arrangement: 'wall', roles: [Chamber], every: 30, most: 1, set: 'backRoom' },
  { piece: 'safe', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'backRoom' },
  { piece: 'crate', arrangement: 'corners', roles: [Chamber], every: 14, set: 'backRoom' },
  { piece: 'goodsShelf', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 8, most: 3, set: 'storeroom' },
  { piece: 'crate', arrangement: 'corners', roles: [DeadEnd], every: 5, set: 'storeroom' },
];

/**
 * What the houses in a street of shops are furnished with besides what their floors are set out with (see {@link
 * SalesFloor}): what is left in the corners, and where whoever keeps the shop lives over it or behind.
 */
const ARCADE_PLANS: readonly FurnishingPlan[] = [
  {
    ...{ piece: 'crate', arrangement: 'corners', roles: [Hall], every: 14, set: 'greengrocer' },
    pieces: ['crate', 'flourSacks'],
  },
  { piece: 'bookPile', arrangement: 'corners', roles: [Hall], every: 12, set: 'bookshop' },
  { piece: 'zataku', arrangement: 'centre', roles: [Chamber], every: 0, set: 'upstairs' },
  { piece: 'tansu', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 20, most: 2, set: 'upstairs' },
  { piece: 'futon', arrangement: 'wall', roles: [Chamber], every: 24, most: 1, set: 'upstairs' },
  ...MATTED_PLANS.filter(({ roles }) => roles.includes(DeadEnd)),
];

/** What a coffee house is furnished with, but for its booths, which stand at its windows. */
const COFFEE_PLANS: readonly FurnishingPlan[] = [
  { piece: 'cupShelf', arrangement: 'wall', farFirst: true, roles: [Hall], every: 30, most: 2, set: 'coffeeRoom' },
  { piece: 'coffeeCounter', arrangement: 'before', of: 'cupShelf', out: 1, roles: [Hall], every: 0, set: 'coffeeRoom' },
  { piece: 'coffeeBooth', arrangement: 'wall', roles: [Hall], every: 24, most: 2, set: 'coffeeRoom' },
  { piece: 'jukebox', arrangement: 'wall', roles: [Hall], every: 99, most: 1, set: 'coffeeRoom' },
  { piece: 'plant', arrangement: 'corners', roles: [Hall], every: 20, set: 'coffeeRoom' },
  { piece: 'goodsShelf', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 12, most: 2, set: 'kitchen' },
  { piece: 'cupboard', arrangement: 'wall', roles: [Chamber], every: 20, most: 1, set: 'kitchen' },
  { piece: 'tableWood', arrangement: 'scatter', roles: [Chamber], every: 24, set: 'kitchen' },
  {
    ...{ piece: 'crate', arrangement: 'corners', roles: [Chamber, DeadEnd], every: 8, set: ['kitchen', 'storeroom'] },
    pieces: ['crate', 'flourSacks', 'storageJars'],
  },
  { piece: 'goodsShelf', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 8, most: 3, set: 'storeroom' },
];

/**
 * What a house built in the western way is furnished with: a hall, rooms to receive guests, to dine and to play billiards in,
 * one to read, to sleep and to cook in, one for what is put away, and a small one behind a case of books.
 */
const MANSION_PLANS: readonly FurnishingPlan[] = [
  { piece: 'tallClock', arrangement: 'wall', farFirst: true, roles: [Hall], every: 99, most: 1, set: 'entranceHall' },
  { piece: 'highChair', arrangement: 'wall', roles: [Hall], every: 24, most: 2, set: 'entranceHall' },
  { piece: 'parlourPalm', arrangement: 'corners', roles: [Hall], every: 30, set: ['entranceHall', 'drawingRoom'] },
  { piece: 'mirrorMantel', arrangement: 'wall', farFirst: true, roles: [Hall], every: 99, most: 1, set: 'drawingRoom' },
  { piece: 'grandPiano', arrangement: 'scatter', roles: [Hall], every: 60, set: 'drawingRoom' },
  { piece: 'highChair', arrangement: 'scatter', roles: [Hall], every: 12, set: 'drawingRoom' },
  { piece: 'bookshelf', arrangement: 'wall', roles: [Hall], every: 50, most: 1, set: 'drawingRoom' },
  { piece: 'longTable', arrangement: 'centre', roles: [Hall], every: 0, set: 'diningRoom' },
  { piece: 'mirrorMantel', arrangement: 'wall', farFirst: true, roles: [Hall], every: 99, most: 1, set: 'diningRoom' },
  { piece: 'cupboard', arrangement: 'wall', roles: [Hall], every: 30, most: 2, set: 'diningRoom' },
  { piece: 'billiardTable', arrangement: 'centre', roles: [Hall], every: 0, set: 'billiardRoom' },
  { piece: 'highChair', arrangement: 'wall', roles: [Hall], every: 14, most: 3, set: 'billiardRoom' },
  { piece: 'cupboard', arrangement: 'wall', farFirst: true, roles: [Hall], every: 60, most: 1, set: 'billiardRoom' },
  { piece: 'writingDesk', arrangement: 'centre', roles: [Chamber], every: 0, set: 'study' },
  { piece: 'bookshelf', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 6, most: 6, set: 'study' },
  { piece: 'highChair', arrangement: 'scatter', roles: [Chamber], every: 22, set: 'study' },
  { piece: 'bookPile', arrangement: 'corners', roles: [Chamber], every: 16, set: ['study', 'secretRoom'] },
  { piece: 'canopyBed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 60, most: 1, set: 'bedroom' },
  { piece: 'wardrobe', arrangement: 'wall', roles: [Chamber], every: 30, most: 1, set: 'bedroom' },
  { piece: 'writingDesk', arrangement: 'wall', roles: [Chamber], every: 50, most: 1, set: 'bedroom' },
  { piece: 'highChair', arrangement: 'scatter', roles: [Chamber], every: 30, set: 'bedroom' },
  { piece: 'kitchenRange', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 60, most: 1, set: 'kitchen' },
  { piece: 'cupboard', arrangement: 'wall', roles: [Chamber], every: 20, most: 2, set: 'kitchen' },
  { piece: 'shelfGoods', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'kitchen' },
  { piece: 'tableWood', arrangement: 'centre', roles: [Chamber], every: 0, set: 'kitchen' },
  { piece: 'storageJars', arrangement: 'corners', roles: [Chamber], every: 30, set: 'kitchen' },
  { piece: 'chestWood', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 9, most: 2, set: 'secretRoom' },
  { piece: 'writingDesk', arrangement: 'wall', roles: [DeadEnd], every: 30, most: 1, set: 'secretRoom' },
  { piece: 'bookPile', arrangement: 'corners', roles: [DeadEnd], every: 6, set: 'secretRoom' },
  { piece: 'wardrobe', arrangement: 'wall', farFirst: true, roles: [DeadEnd], every: 12, most: 1, set: 'storeroom' },
  {
    ...{ piece: 'crate', arrangement: 'corners', roles: [DeadEnd], every: 5, set: 'storeroom' },
    pieces: ['crate', 'barrel', 'chestWood'],
  },
];

/**
 * What a hospital nobody has worked in for long is still furnished with: where whoever came was put down and waited, the
 * corridor its rooms are along, those of the sick, where they were operated on, where medicines were given out, and its
 * mortuary.
 */
const HOSPITAL_PLANS: readonly FurnishingPlan[] = [
  { piece: 'waitingBench', arrangement: 'rows', roles: [Hall], every: 0, set: 'reception', back: 'receptionDesk' },
  {
    piece: 'medicineCabinet',
    arrangement: 'wall',
    farFirst: true,
    roles: [Hall],
    every: 40,
    most: 1,
    set: 'reception',
  },
  { piece: 'wheelchair', arrangement: 'corners', roles: [Hall], every: 40, set: ['reception', 'hospitalCorridor'] },
  { piece: 'waitingBench', arrangement: 'wall', roles: [Hall], every: 14, most: 4, set: 'hospitalCorridor' },
  { piece: 'ironBed', arrangement: 'wall', roles: [Hall], every: 40, most: 1, set: 'hospitalCorridor' },
  { piece: 'ironBed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 8, most: 6, set: 'ward' },
  { piece: 'dripScreen', arrangement: 'scatter', roles: [Chamber], every: 20, set: 'ward' },
  { piece: 'medicineCabinet', arrangement: 'wall', roles: [Chamber], every: 60, most: 1, set: 'ward' },
  { piece: 'wheelchair', arrangement: 'scatter', roles: [Chamber], every: 50, set: 'ward' },
  { piece: 'theatreLamp', arrangement: 'centre', roles: [Chamber], every: 0, set: 'theatre' },
  {
    piece: 'medicineCabinet',
    arrangement: 'wall',
    farFirst: true,
    roles: [Chamber],
    every: 16,
    most: 3,
    set: 'theatre',
  },
  { piece: 'dripScreen', arrangement: 'scatter', roles: [Chamber], every: 26, set: 'theatre' },
  {
    piece: 'medicineCabinet',
    arrangement: 'wall',
    farFirst: true,
    roles: [Chamber],
    every: 7,
    most: 5,
    set: 'pharmacy',
  },
  { piece: 'receptionDesk', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'pharmacy' },
  {
    piece: 'morgueDrawers',
    arrangement: 'wall',
    farFirst: true,
    roles: [DeadEnd],
    every: 10,
    most: 4,
    set: 'mortuary',
  },
  { piece: 'ironBed', arrangement: 'scatter', roles: [DeadEnd], every: 24, set: 'mortuary' },
];

/**
 * What there is in a temple of stone galleries the jungle has had: in the galleries themselves and where one has come down,
 * a shrine round its pedestal, a store of what was written, and a pool to bathe in.
 */
const TEMPLE_PLANS: readonly FurnishingPlan[] = [
  { piece: 'carvedStele', arrangement: 'wall', farFirst: true, roles: [Hall], every: 40, most: 2, set: 'gallery' },
  { piece: 'censerStand', arrangement: 'wall', roles: [Hall], every: 26, most: 3, set: 'gallery' },
  { piece: 'brokenJar', arrangement: 'corners', roles: [Hall], every: 40, set: 'gallery' },
  { piece: 'fallenBlocks', arrangement: 'scatter', roles: [Hall], every: 14, set: 'fallenHall' },
  { piece: 'fallenPilaster', arrangement: 'scatter', roles: [Hall], every: 34, set: 'fallenHall' },
  { piece: 'tangledVines', arrangement: 'scatter', roles: [Hall], every: 26, set: 'fallenHall' },
  { piece: 'shrineBase', arrangement: 'centre', roles: [Chamber], every: 0, set: 'shrineCell' },
  { piece: 'censerStand', arrangement: 'corners', roles: [Chamber], every: 20, set: 'shrineCell' },
  { piece: 'brokenJar', arrangement: 'wall', roles: [Chamber], every: 30, most: 1, set: 'shrineCell' },
  {
    piece: 'scrollRack',
    arrangement: 'wall',
    farFirst: true,
    roles: [Chamber],
    every: 9,
    most: 4,
    set: 'stoneLibrary',
  },
  { piece: 'carvedStele', arrangement: 'wall', roles: [Chamber], every: 30, most: 2, set: 'stoneLibrary' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'stoneLibrary' },
  { piece: 'bathPool', arrangement: 'centre', roles: [DeadEnd], every: 0, set: 'bathingPool' },
  { piece: 'brokenJar', arrangement: 'corners', roles: [DeadEnd], every: 24, set: 'bathingPool' },
  { piece: 'censerStand', arrangement: 'wall', roles: [DeadEnd], every: 30, most: 2, set: 'bathingPool' },
];

/** What the jungle has sent into a temple. */
const JUNGLE_DEBRIS: readonly FurnishingPlan[] = [
  { piece: 'fernClump', arrangement: 'corners', roles: [Hall, Chamber, DeadEnd], every: 22 },
  { piece: 'leafDrift', arrangement: 'scatter', roles: [Hall, Chamber, DeadEnd], every: 30 },
];

/**
 * What lies about in a house left to itself: what came down of its ceilings, where its floors gave way, and what the
 * wind brought in.
 */
const RUIN_DEBRIS: readonly FurnishingPlan[] = [
  { piece: 'fallenCeiling', arrangement: 'scatter', roles: [Hall, Chamber, DeadEnd], every: 18 },
  { piece: 'floorHole', arrangement: 'scatter', roles: [Hall, Chamber], every: 46 },
  { piece: 'leafDrift', arrangement: 'corners', roles: [Hall, Chamber, DeadEnd], every: 16 },
  { piece: 'glassShards', arrangement: 'scatter', roles: [Hall, Chamber], every: 30 },
  { piece: 'toppledShelf', arrangement: 'scatter', roles: [Chamber], every: 60 },
];

/**
 * What the floors of a tower are furnished with: a hall to come into, where a wizard sleeps, reads, brews and watches
 * the stars, and what one kept by soldiers has.
 */
const TOWER_PLANS: readonly FurnishingPlan[] = [
  { piece: 'fireplace', arrangement: 'wall', farFirst: true, roles: [Hall], every: 60, most: 1, set: 'greatHall' },
  { piece: 'tableWood', arrangement: 'scatter', roles: [Hall], every: 22, set: 'greatHall' },
  { piece: 'chairWood', arrangement: 'scatter', roles: [Hall], every: 12, set: 'greatHall' },
  { piece: 'cupboard', arrangement: 'wall', roles: [Hall], every: 40, most: 1, set: 'greatHall' },
  { piece: 'candelabra', arrangement: 'scatter', roles: [Hall], every: 30, set: 'greatHall' },
  { piece: 'greatTelescope', arrangement: 'centre', roles: [Hall], every: 0, set: 'observatory' },
  { piece: 'scrollRack', arrangement: 'wall', farFirst: true, roles: [Hall], every: 24, most: 2, set: 'observatory' },
  { piece: 'writingDesk', arrangement: 'wall', roles: [Hall], every: 40, most: 1, set: 'observatory' },
  { piece: 'orrery', arrangement: 'scatter', roles: [Hall], every: 44, set: 'observatory' },
  { piece: 'canopyBed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 60, most: 1, set: 'bedroom' },
  { piece: 'wardrobe', arrangement: 'wall', roles: [Chamber], every: 40, most: 1, set: 'bedroom' },
  { piece: 'chestWood', arrangement: 'wall', roles: [Chamber], every: 30, most: 1, set: 'bedroom' },
  { piece: 'writingDesk', arrangement: 'wall', roles: [Chamber], every: 50, most: 1, set: 'bedroom' },
  { piece: 'ladderShelf', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 8, most: 5, set: 'library' },
  { piece: 'scrollRack', arrangement: 'wall', roles: [Chamber], every: 26, most: 2, set: 'library' },
  { piece: 'lectern', arrangement: 'centre', roles: [Chamber], every: 0, set: 'library' },
  { piece: 'bookPile', arrangement: 'corners', roles: [Chamber], every: 16, set: 'library' },
  { piece: 'cauldron', arrangement: 'centre', roles: [Chamber], every: 0, set: 'laboratory' },
  {
    piece: 'alchemyTable',
    arrangement: 'wall',
    farFirst: true,
    roles: [Chamber],
    every: 16,
    most: 2,
    set: 'laboratory',
  },
  { piece: 'potionShelf', arrangement: 'wall', roles: [Chamber], every: 20, most: 2, set: 'laboratory' },
  { piece: 'floatingCrystal', arrangement: 'scatter', roles: [Chamber], every: 40, set: 'laboratory' },
  { piece: 'bunkBed', arrangement: 'wall', farFirst: true, roles: [Chamber], every: 16, most: 3, set: 'guardroom' },
  { piece: 'weaponRack', arrangement: 'wall', roles: [Chamber], every: 20, most: 2, set: 'guardroom' },
  { piece: 'tableWood', arrangement: 'scatter', roles: [Chamber], every: 30, set: 'guardroom' },
  {
    ...{ piece: 'barrel', arrangement: 'corners', roles: [DeadEnd], every: 5, set: 'storeroom' },
    pieces: ['barrel', 'crate', 'flourSacks', 'storageJars'],
  },
];

/** The front every kind of room that sells to the street has. */
const SHOP_FRONT: Openings = { look: 'stall', front: 'arched' };
/** The front of a shop under a row of roofs: sliding doors of glass from one wall to the other. */
const GLASS_DOORS: Openings = { look: 'stall', front: 'glazed' };
/** The cloths hung over a front, one of them to a shop. */
const AWNINGS: readonly FurnishingId[] = ['awningGreen', 'awningStripe', 'awningNavy'];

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
    kinds: kindsOf(
      { furnishings: plans, roomSets },
      (kind) => `feature.mapEditor.room.kind_${kind}`,
      Object.keys(told.salesFloors ?? {})
    ),
  };
}

function house(id: string, wall: string, face: WallTextureId, floor: TextureId): RoomStyle {
  return dwelling({ id, wall, face, floor, roomSets: { chamber: ['bedroom', 'kitchen'] } });
}

/**
 * What any house is like once it is left to itself: its furniture long used, no light in it, what fell and blew in
 * lying about, and ivy up its walls.
 */
const LEFT_TO_RUIN = {
  aged: true,
  debris: RUIN_DEBRIS,
  overgrowth: [{ piece: 'wallIvy', most: 2 }],
  lighting: { wall: [], open: [] },
} as const satisfies Partial<RoomStyle>;

/** A house with mats on its floors, as it is while it is lived in. */
const MATTED: Omit<Dwelling, 'id'> = {
  ...{ wall: 'plaster_wall', face: 'wall_plaster', floor: 'tatami' },
  ...{ rise: 0.5, onGround: [DeadEnd], partFloors: { [DeadEnd]: 'school_yard' } },
  // The hearth is let into the boards of the room next to the earth floor, and mats are laid in the ones beyond.
  kindFloors: { hearthside: 'home_planks' },
  windowed: ['parlour', 'hearthside', 'bedroom'],
  ...{ door: 'door_fusuma', doorStyle: 'slide', plans: MATTED_PLANS, lamp: 'andon' },
  outerDoor: { door: 'door_lattice', doorStyle: 'slide', hangsOwnDoors: true },
  roomSets: { hall: ['parlour', 'hearthside'], chamber: ['bedroom'], deadEnd: ['kitchen', 'storeroom'] },
};

/** A school, as it is while classes are held in it. */
const SCHOOL: Omit<Dwelling, 'id'> = {
  ...{ wall: 'school_wall', face: 'wall_concrete', floor: 'home_planks' },
  windowed: ['classroom', 'science', 'music'],
  partFloors: { [Chamber]: 'school_corridor', [DeadEnd]: 'concrete_floor' },
  ...{ door: 'door_classroom', doorStyle: 'slide', plans: SCHOOL_PLANS },
  outerDoor: { door: 'door_steel', doorStyle: 'swing', hangsOwnDoors: true },
  lighting: { wall: ['fluorescent'], open: [], colors: ['#f4f7ff'] },
  roomSets: { hall: ['classroom', 'science'], chamber: ['music', 'doorway'], deadEnd: ['gymStore'] },
};

/** The rooms of a temple with windows of turned stone in their walls. */
const TEMPLE_WINDOWS = ['gallery', 'stoneLibrary', 'bathingPool'] as const;

/** The rooms of a hospital daylight comes into, as it does on every side of them that is out of doors. */
const HOSPITAL_WINDOWS = ['reception', 'hospitalCorridor', 'ward', 'pharmacy'] as const;

/** A hospital nobody has worked in for long: it is built as it stands now, and was never anything else here. */
const HOSPITAL: Dwelling = {
  ...{ ...LEFT_TO_RUIN, id: 'derelictHospital', wall: 'hospital_wall', face: 'wall_concrete' },
  ...{ floor: 'chipped_checker', partFloors: { [DeadEnd]: 'concrete_floor' }, plans: HOSPITAL_PLANS },
  // Its floors are of stone over concrete, which no hole is worn through.
  debris: RUIN_DEBRIS.filter(({ piece }) => piece !== 'floorHole' && piece !== 'toppledShelf'),
  windowed: HOSPITAL_WINDOWS,
  openings: Object.fromEntries(HOSPITAL_WINDOWS.map((kind) => [kind, { look: 'window', isAllRound: true } as const])),
  ...{ door: 'door_ward', doorStyle: 'slide' },
  doorsBy: { theatreLamp: { door: 'door_theatre', doorStyle: 'swing', hangsOwnDoors: true } },
  outerDoor: { door: 'door_steel', doorStyle: 'swing', hangsOwnDoors: true },
  roomSets: {
    hall: ['reception', 'hospitalCorridor'],
    chamber: ['ward', 'theatre', 'pharmacy'],
    deadEnd: ['mortuary'],
  },
};

/** What each room of a house built in the western way has over the middle of it, and on its walls. */
const LIT_FROM_OVER = ['entranceHall', 'drawingRoom', 'diningRoom', 'billiardRoom'] as const;
const WITH_WINDOWS = ['drawingRoom', 'diningRoom', 'billiardRoom', 'study', 'bedroom', 'kitchen'] as const;
const WITH_PICTURES = [...LIT_FROM_OVER, 'bedroom', 'study'] as const;

/** A house built in the western way, as it is while it is lived in. */
const MANSION: Omit<Dwelling, 'id'> = {
  ...{ wall: 'mansion_wall', face: 'wall_plaster', floor: 'lozenge_parquet', plans: MANSION_PLANS },
  kindFloors: {
    ...{ entranceHall: 'crimson_carpet', diningRoom: 'crimson_carpet', kitchen: 'checker_tiles' },
    ...{ storeroom: 'home_planks', secretRoom: 'home_planks' },
  },
  windowed: WITH_WINDOWS,
  openings: {
    ...Object.fromEntries(WITH_WINDOWS.map((kind) => [kind, { look: 'window', isAllRound: true } as const])),
    entranceHall: { look: 'window', front: 'glazed', isApart: true, doorAt: 0.5 },
  },
  salesFloors: { entranceHall: { end: 'grandStair', endOut: 1.1 } },
  onStreet: { entranceHall: { porch: 'portico', stands: [] } },
  overhead: Object.fromEntries(LIT_FROM_OVER.map((kind) => [kind, 'chandelier' as const])),
  hangings: Object.fromEntries(WITH_PICTURES.map((kind) => [kind, { piece: 'landscapePicture', every: 22 } as const])),
  ...{ door: 'door_parlour', doorStyle: 'swing' },
  outerDoor: { door: 'door_mansion', doorStyle: 'swing', hangsOwnDoors: true },
  lighting: { wall: ['sconce'], open: [] },
  roomSets: {
    hall: ['entranceHall', 'drawingRoom', 'diningRoom', 'billiardRoom'],
    chamber: ['study', 'bedroom', 'kitchen'],
    deadEnd: ['storeroom', 'secretRoom'],
  },
};

/**
 * The styles a room may be built in: those of every place built out of a kit of walls, the houses of a village, one
 * with mats on its floors, and a school.
 */
export const ROOM_STYLES: readonly RoomStyle[] = [
  ...DUNGEON_ATMOSPHERE_IDS.flatMap((id) => {
    const place = DUNGEON_ATMOSPHERES[id];
    return place.wallKit ? [styleOfPlace(place, place.wallKit)] : [];
  }),
  house('timberHouse', 'timber_frame_wall', 'wall_timber', 'oak_parquet'),
  house('stoneHouse', 'stone_room_wall', 'wall_rubble', 'wood_plank'),
  house('logHouse', 'log_wall', 'wall_timber', 'wood_plank'),
  dwelling({ ...MATTED, id: 'mattedHouse' }),
  dwelling({
    ...{ ...MATTED, ...LEFT_TO_RUIN, id: 'mattedHouseRuin', ruinOf: 'mattedHouse' },
    ...{ wall: 'plaster_ruin_wall', floor: 'worn_tatami', door: 'door_fusuma_ruin', lamp: undefined },
    kindFloors: { hearthside: 'rotten_planks' },
    debris: [{ piece: 'fallenTiles', arrangement: 'scatter', roles: [Hall, Chamber], every: 40 }, ...RUIN_DEBRIS],
  }),
  dwelling({ ...SCHOOL, id: 'school' }),
  dwelling({
    ...{ ...SCHOOL, ...LEFT_TO_RUIN, id: 'schoolRuin', ruinOf: 'school' },
    // What was in the jars of its laboratory has long dried up.
    plans: SCHOOL_PLANS.map((plan) => (plan.piece === 'potionShelf' ? { ...plan, piece: 'medicineCabinet' } : plan)),
    ...{ wall: 'school_ruin_wall', floor: 'rotten_planks', door: 'door_classroom_ruin' },
    partFloors: { [DeadEnd]: 'concrete_floor' },
    debris: [{ piece: 'piledDesks', arrangement: 'wall', roles: [Hall, Chamber], every: 60, most: 1 }, ...RUIN_DEBRIS],
  }),
  dwelling(HOSPITAL),
  dwelling({
    ...{ id: 'templeGallery', wall: 'temple_wall', face: 'wall_ashlar', floor: 'temple_paving', plans: TEMPLE_PLANS },
    debris: JUNGLE_DEBRIS,
    overgrowth: [
      { piece: 'wallTree', most: 1, foot: { wide: 1.2, deep: 0.24 } },
      { piece: 'floweringVine', most: 1 },
    ],
    windowed: TEMPLE_WINDOWS,
    openings: Object.fromEntries(TEMPLE_WINDOWS.map((kind) => [kind, { look: 'window', isAllRound: true } as const])),
    ...{ door: 'door_templeway', doorStyle: 'swing' },
    outerDoor: { door: 'door_temple', doorStyle: 'slide', hangsOwnDoors: true },
    lighting: { wall: ['sconce'], open: ['brazier'] },
    roomSets: {
      hall: ['gallery', 'fallenHall'],
      chamber: ['shrineCell', 'stoneLibrary'],
      deadEnd: ['bathingPool'],
    },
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
  dwelling({
    ...{ id: 'shopHouse', wall: 'shop_wall', face: 'wall_rubble', floor: 'shop_flags' },
    kindFloors: {
      ...{ clothier: 'lozenge_parquet', printshop: 'home_planks', joinery: 'home_planks', bedroom: 'home_planks' },
      ...{ smithy: 'sooty_floor', pottery: 'sooty_floor', glasshouse: 'sooty_floor' },
    },
    windowed: ['bedroom'],
    openings: {
      ...{ store: SHOP_FRONT, grocery: SHOP_FRONT, apothecary: SHOP_FRONT, clothier: SHOP_FRONT },
      ...{ smithy: SHOP_FRONT, pottery: SHOP_FRONT, glasshouse: SHOP_FRONT, printshop: SHOP_FRONT },
      ...{ joinery: SHOP_FRONT, bedroom: { look: 'window', isApart: true } },
    },
    ...{ door: 'door_wood', doorStyle: 'swing', plans: SHOP_PLANS },
    frontDoor: { door: 'door_shop', doorStyle: 'swing', hangsOwnDoors: true },
    lighting: { wall: ['lantern'], open: [] },
    roomSets: {
      hall: ['store', 'grocery', 'apothecary', 'clothier'],
      chamber: ['smithy', 'pottery', 'glasshouse', 'printshop', 'joinery', 'bedroom'],
      deadEnd: ['storeroom'],
    },
  }),
  dwelling({
    ...{ id: 'convenienceStore', wall: 'conv_wall', face: 'wall_concrete', floor: 'white_shopfloor' },
    partFloors: { [DeadEnd]: 'concrete_floor' },
    openings: { salesFloor: { look: 'window', front: 'glazed' } },
    salesFloors: {
      salesFloor: {
        ...{ back: 'drinkCooler', flank: 'chilledCase', windows: 'magazineRack', rows: 'goodsGondola' },
        ...{ besideDoor: 'cashMachine', till: 'checkout', behindTill: 'checkoutBack' },
      },
    },
    ...{ door: 'door_steel', doorStyle: 'swing', plans: CONVENIENCE_PLANS },
    frontDoor: { door: 'door_auto', doorStyle: 'slide', hangsOwnDoors: true },
    lighting: { wall: ['fluorescent'], open: [], colors: ['#f4f7ff'] },
    roomSets: { hall: ['salesFloor'], chamber: ['backRoom'], deadEnd: ['storeroom'] },
  }),
  dwelling({
    ...{ id: 'shoppingStreet', wall: 'arcade_wall', face: 'wall_timber', floor: 'earth_floor' },
    kindFloors: { bookshop: 'home_planks', upstairs: 'tatami' },
    windowed: ['upstairs'],
    openings: {
      ...{ greengrocer: GLASS_DOORS, bookshop: GLASS_DOORS, candyShop: GLASS_DOORS },
      upstairs: { look: 'window', isApart: true },
    },
    salesFloors: {
      greengrocer: { end: 'tatamiCounter', sides: [['vegetableCrates'], ['vegetableCrates', 'hangingBaskets']] },
      bookshop: { end: 'tatamiCounter', sides: [['paperbackShelf'], ['paperbackShelf']], middle: 'bookIsland' },
      candyShop: { end: 'tatamiCounter', sides: [['candyCases'], ['hangingSweets']], middle: 'candyCases' },
    },
    onStreet: {
      greengrocer: { awnings: AWNINGS, stands: [{ piece: 'vegetableCrates', most: 2 }] },
      bookshop: { awnings: AWNINGS, stands: [{ piece: 'bookWagon', most: 2 }] },
      candyShop: { awnings: AWNINGS, stands: [{ piece: 'bottleCooler', most: 1 }] },
    },
    ...{ door: 'door_fusuma', doorStyle: 'slide', plans: ARCADE_PLANS },
    outerDoor: { door: 'door_lattice', doorStyle: 'slide', hangsOwnDoors: true },
    frontDoor: { door: 'door_arcade', doorStyle: 'slide', hangsOwnDoors: true },
    lighting: { wall: ['lantern'], open: [] },
    roomSets: {
      hall: ['greengrocer', 'bookshop', 'candyShop'],
      chamber: ['upstairs'],
      deadEnd: ['kitchen', 'storeroom'],
    },
  }),
  dwelling({
    ...{ id: 'coffeeHouse', wall: 'cafe_wall', face: 'wall_brick', floor: 'lozenge_parquet' },
    partFloors: { [Chamber]: 'checker_tiles', [DeadEnd]: 'concrete_floor' },
    openings: { coffeeRoom: { look: 'window', front: 'glazed', isApart: true } },
    atWindows: { coffeeRoom: { piece: 'coffeeBooth', looksOut: false } },
    onStreet: { coffeeRoom: { stands: [{ piece: 'sampleCase', most: 1 }] } },
    ...{ door: 'door_wood', doorStyle: 'swing', plans: COFFEE_PLANS },
    outerDoor: { door: 'door_cafe', doorStyle: 'swing', hangsOwnDoors: true },
    lighting: { wall: ['lantern'], open: [] },
    roomSets: { hall: ['coffeeRoom'], chamber: ['kitchen'], deadEnd: ['storeroom'] },
  }),
  dwelling({ ...MANSION, id: 'mansion' }),
  dwelling({
    ...{ ...MANSION, ...LEFT_TO_RUIN, id: 'mansionRuin', ruinOf: 'mansion' },
    ...{ wall: 'mansion_ruin_wall', floor: 'rotten_planks', kindFloors: {}, partFloors: {} },
    door: 'door_parlour_ruin',
    outerDoor: { door: 'door_mansion_ruin', doorStyle: 'swing', hangsOwnDoors: true },
  }),
  dwelling({
    ...{ id: 'stoneTower', wall: 'tower_wall', face: 'wall_rubble', floor: 'castle_flags' },
    kindFloors: { library: 'lozenge_parquet', bedroom: 'oak_parquet', observatory: 'star_mosaic' },
    ...{ door: 'door_tower', doorStyle: 'swing', plans: TOWER_PLANS },
    lighting: { wall: ['sconce'], open: [] },
    roomSets: {
      hall: ['greatHall', 'observatory'],
      chamber: ['library', 'laboratory', 'bedroom', 'guardroom'],
      deadEnd: ['storeroom'],
    },
  }),
];

/** What a room of a style is paved with, for the kind it is fitted out as; null for one of none yet. */
export function floorOfKind(style: RoomStyle, kind: RoomKind | null): TextureId {
  if (!kind) return style.floor;
  return style.kindFloors?.[kind.id] ?? style.partFloors[kind.role] ?? style.floor;
}

/** What a style is once nobody has lived in it for long, or what it was before; null for one that stands as it is. */
export function ruinedStyleOf({ id }: Pick<RoomStyle, 'id'>): RoomStyle | null {
  return ROOM_STYLES.find(({ ruinOf }) => ruinOf === id) ?? null;
}

/** The style a style is a ruin of, or itself. */
export function livedStyleOf(style: RoomStyle): RoomStyle {
  return style.ruinOf ? roomStyleOf(style.ruinOf) : style;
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

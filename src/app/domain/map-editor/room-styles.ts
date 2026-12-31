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
} from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type DungeonKitId, dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import type { FurnishingPlan } from '@axe/domain/tabletop/dungeon/room-furnishing';
import type { MapLighting } from '@axe/domain/tabletop/map-blocks';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';

/** What a room of a style may be: the part it plays, and which of the kinds of room kept for that part. */
export interface RoomKind {
  readonly id: string;
  readonly role: DungeonRoomRoleValue;
  readonly set?: string;
  readonly labelKey: string;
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

const HOUSE_NAMES = 'feature.mapEditor.room.kind_';

function house(id: string, wall: string, face: WallTextureId, floor: TextureId): RoomStyle {
  const kinds = kindsOf(
    { furnishings: HOUSE_PLANS, roomSets: { chamber: ['bedroom', 'kitchen'] } },
    (kind) => `${HOUSE_NAMES}${kind}`
  );
  return {
    ...{ id, wall, face, floor, kinds },
    labelKey: `feature.mapEditor.room.style_${id}`,
    partFloors: {},
    height: 2,
    door: 'door_wood',
    doorStyle: 'swing',
    hangsOwnDoors: true,
    aged: false,
    plans: HOUSE_PLANS,
  };
}

/** The styles a room may be built in: those of every place built out of a kit of walls, and the houses of a village. */
export const ROOM_STYLES: readonly RoomStyle[] = [
  ...DUNGEON_ATMOSPHERE_IDS.flatMap((id) => {
    const place = DUNGEON_ATMOSPHERES[id];
    return place.wallKit ? [styleOfPlace(place, place.wallKit)] : [];
  }),
  house('timberHouse', 'timber_frame_wall', 'wall_timber', 'oak_parquet'),
  house('stoneHouse', 'stone_room_wall', 'wall_rubble', 'wood_plank'),
  house('logHouse', 'log_wall', 'wall_timber', 'wood_plank'),
];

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

import { BUNDLED_LIGHT_MODELS, type BundledLightModel } from '@axe/core/storage/bundled-models';
import { bundledThing, modelledLook, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import { lightOfPreset } from '@axe/domain/map-editor/thing-look';
import { WALL_TEXTURE_IDS, type WallTextureId } from '@axe/domain/media/texture-catalog';
import { DUNGEON_KIT_IDS, type DungeonKitId } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { PLACEABLE_MODELS, type PlaceableModel } from '@axe/domain/tabletop/placeable-models';
import { LightPreset } from '@axe/domain/tabletop/vision-types';

/** The shelves what a map is set out with is kept on, in the order they are offered. */
export const THING_SHELVES = [
  'wall',
  'block',
  'light',
  'plant',
  'rock',
  'furniture',
  'storage',
  'magic',
  'cellar',
  'tavern',
  'village',
  'building',
  'modern',
] as const;

export type ThingShelf = (typeof THING_SHELVES)[number];

/** Which shelf a bundled model is kept on, told by its name; the first that takes it has it. */
const SHELVED: readonly (readonly [ThingShelf, RegExp])[] = [
  ['wall', /_wall(_|$)|^rail_fence$|^palisade_spikes$/],
  ['plant', /^(tree|bush|cactus|grove|crop)_|^(hay|planter|prop_plant)$/],
  ['rock', /^(rock|mount)_|^prop_(stalagmites|oreVein|rubble|stoneHeap|fallenPillar)$/],
  ['modern', /^(roof|junk)_|^prop_(vendingMachine|speaker|aquarium|container|pipe|drainPipe)/],
  [
    'tavern',
    /^prop_(neon|barTable|barCounter|tavern|gaming|slot|arcade|roulette|backBar|boothSofa|jukebox|counter|shopCounter|still)/,
  ],
  [
    'magic',
    /^prop_(alchemy|cauldron|magicCircle|crystal|orrery|telescope|altar|shrine|holy|lectern|gargoyle)|Sigil$|^totem$/,
  ],
  ['cellar', /^prop_(sarcophagus|coffin|boneHeap|skeleton|lever|torture|hangingChains|ladder|mineCart|anvil|forge)/],
  [
    'storage',
    /^prop_(crate|barrel|book|cupboard|wardrobe|treasure|chest|shelf|goodsShelf|storageJars|flourSacks|safe|potionShelf|powderKeg|weaponRack)/,
  ],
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
  | { readonly kind: 'model'; readonly id: string; readonly shelf: ThingShelf; readonly model: PlaceableModel }
  | { readonly kind: 'wall'; readonly id: DungeonKitId; readonly shelf: 'wall' }
  | { readonly kind: 'block'; readonly id: WallTextureId | 'clear'; readonly shelf: 'block' }
  | { readonly kind: 'light'; readonly id: BundledLightModel; readonly shelf: 'light' };

/** Everything the app offers a map to be set out with, shelf by shelf. */
export const SHELF_THINGS: readonly ShelfThing[] = [
  ...DUNGEON_KIT_IDS.map((id): ShelfThing => ({ kind: 'wall', id, shelf: 'wall' })),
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
].sort((a, b) => THING_SHELVES.indexOf(a.shelf) - THING_SHELVES.indexOf(b.shelf));

/** The pictures the faces of a block off the shelf wear, by the identifiers the room holds them under; empty for clear glass. */
export interface BlockPictures {
  readonly wall: string;
  readonly top: string;
}

/** A thing off the shelf as it is taken in hand, called by a name. A block is given its pictures, which the room is to hold. */
export function thingOffShelf(thing: ShelfThing, name: string, pictures: BlockPictures | null): ThingInHand {
  if (thing.kind === 'model') return bundledThing(thing.model, name);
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
  if (thing.kind === 'wall') {
    return { width: 1, depth: 1, turn: 0, lift: 0, look: modelledLook(thing.id, name, WALL_TALL, true, true) };
  }
  const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
  const images = { ...plain.images, wall: pictures?.wall ?? '', floor: pictures?.top ?? '' };
  return {
    ...{ width: 1, depth: 1, turn: 0, lift: 0 },
    look: { ...plain, name, height: WALL_TALL, blocksClimb: true, tiledTexture: true, locked: true, images },
  };
}

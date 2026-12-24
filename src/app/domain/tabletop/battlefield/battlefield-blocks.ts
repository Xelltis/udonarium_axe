import { groundRuleOf } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import type { BattlefieldFort, BattlefieldRampart } from '@axe/domain/tabletop/battlefield/battlefield-fort';
import {
  BATTLEFIELD_GROUND_IDS,
  type BattlefieldGroundId,
  battlefieldTexture,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  type BattlefieldFluid,
  type BattlefieldGroves,
  battlefieldGroves,
  type BattlefieldLook,
  battlefieldLookOf,
} from '@axe/domain/tabletop/battlefield/battlefield-look';
import {
  BATTLEFIELD_BUILDING_LOOKS,
  BATTLEFIELD_MODEL_SIZES,
} from '@axe/domain/tabletop/battlefield/battlefield-models';
import { mountainLookOf } from '@axe/domain/tabletop/battlefield/battlefield-mountains';
import { battlefieldRelief, isPaintedGround } from '@axe/domain/tabletop/battlefield/battlefield-paint';
import type { BattlefieldPlan } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import type { BattlefieldCrossing } from '@axe/domain/tabletop/battlefield/battlefield-roads';
import type { BattlefieldSide } from '@axe/domain/tabletop/battlefield/battlefield-sites';
import type { BattlefieldBuilding, BattlefieldFixture } from '@axe/domain/tabletop/battlefield/battlefield-town';
import type { BattlefieldGrove } from '@axe/domain/tabletop/battlefield/battlefield-woods';
import { TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { patchesOver } from '@axe/domain/tabletop/field/ambience-patches';
import { FIELD_ATMOSPHERES, FIELD_PROP_SHAPES } from '@axe/domain/tabletop/field/field-atmosphere';
import { FIXTURES, THINGS, WALLS } from '@axe/domain/tabletop/field/settlement-blocks';
import { SETTLEMENT_WALL_HEIGHTS } from '@axe/domain/tabletop/field/settlement-layout';
import { outwardTurn } from '@axe/domain/tabletop/field/settlement-models';
import { TOWN_KITS } from '@axe/domain/tabletop/field/town-models';
import { areasOver, watersInLots, watersOver } from '@axe/domain/tabletop/field/water-areas';
import { blockLiftsTo } from '@axe/domain/tabletop/ground/block-lift';
import type { GroundRaster } from '@axe/domain/tabletop/ground/ground-raster';
import { hazardPresetOf } from '@axe/domain/tabletop/hazard-presets';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import {
  MAP_HEAVY_TERRAINS,
  MAP_MAX_TERRAINS,
  type MapAmbience,
  type MapBlock,
  type MapBlocks,
  type MapHarm,
  type MapMood,
  type MapPaint,
  type MapRect,
  type MapSize,
  type MapSlowGround,
  type MapTint,
} from '@axe/domain/tabletop/map-blocks';
import { isBundledModelName } from '@axe/domain/tabletop/placeable-models';
import { mixHex } from '@axe/domain/tabletop/world/sky-dome';

/** How a planned battlefield is to be built. */
export interface BattlefieldBuildOptions {
  /**
   * Whether what stands on it is drawn as the bundled 3D models, where there are any. Left out, it is
   * built of blocks.
   */
  readonly models?: boolean;
  /** Whether what is slow to cross costs a piece more, and lava burns whoever is in it. Left out, they do. */
  readonly costs?: boolean;
  /** Whether where the two sides come up is shown on the ground. Left out, it is. */
  readonly zones?: boolean;
  /** Whether there is a model of a name. Left out, asked of the models bundled with the app. */
  readonly hasModel?: (model: string) => boolean;
}

/** Where a side comes up, as the colour of that side laid thinly over the ground. */
export interface BattlefieldZoneTint extends MapTint {
  readonly side: BattlefieldSide;
}

/** Everything a battlefield comes to on the table, in the shapes every generated map is laid from. */
export interface BattlefieldBuild {
  readonly size: MapSize;
  readonly mood: MapMood;
  readonly blocks: MapBlocks;
  /** The ground as it is raised and dug, or null where the board is flat. */
  readonly ground: GroundRaster | null;
}

/** What things of a battlefield are called on the table that no other generated map names already. */
export const BATTLEFIELD_THING_IDS = ['house', 'shop', 'inn', 'church', 'bridge', 'jetty', 'lava'] as const;

/** A battlefield is fought on by day and in the open, with its cells drawn, under the weather of its land. */
const DAYLIGHT = { darkness: 0, gridShow: true, torches: 0 };

/** The colour of each side, laid so thickly on the ground it comes up on that it is told for itself on any of it. */
export const BATTLEFIELD_SIDE_COLORS: Readonly<Record<BattlefieldSide, string>> = {
  ally: '#2f6fe0',
  enemy: '#d33b3b',
};
const ZONE_OPACITY = 0.8;

/** Where the two sides come up, as it is shown on the ground and on a plan of the board alike. */
export function battlefieldZoneTints(plan: BattlefieldPlan): BattlefieldZoneTint[] {
  return plan.zones.map(({ side, rect }) => ({
    side,
    rect,
    color: BATTLEFIELD_SIDE_COLORS[side],
    opacity: ZONE_OPACITY,
  }));
}

/**
 * Turns a planned battlefield into the blocks, the paint, the water and the slow ground a table is built
 * from. Its trees are built as fully as leaves the table light, plainer where there are more of them, and
 * thinned out only where the table could not carry one to every stand.
 */
export function buildBattlefield(plan: BattlefieldPlan, options: BattlefieldBuildOptions = {}): BattlefieldBuild {
  const { models = false, costs = true, zones = true, hasModel = isBundledModelName } = options;
  const has = (model: string) => models && hasModel(model);
  const ground = battlefieldRelief(plan, zones);
  const look = battlefieldLookOf(plan.request.makeup.climate, plan.request.season);
  const harms = costs ? harmfulGround(plan, look) : [];
  return {
    size: { width: plan.width, height: plan.height },
    mood: { ...DAYLIGHT, ...look.weather },
    blocks: {
      blocks: standing(plan, look, ground, has),
      paint: painted(plan, look),
      tints: [...washed(plan, look), ...(zones ? battlefieldZoneTints(plan) : [])],
      ambiences: [...fluidsOf(plan, look), ...dressed(plan, look)],
      ...(costs ? { slows: slowGround(plan, look) } : {}),
      ...(harms.length > 0 ? { harms } : {}),
      traps: [],
      torchRooms: [],
      torchSpots: [],
      lights: [],
    },
    ground,
  };
}

function maskOf(plan: BattlefieldPlan, grounds: readonly BattlefieldGroundId[]): Uint8Array {
  const wanted = new Set(grounds);
  return plan.ground.map((ground) => (wanted.has(BATTLEFIELD_GROUND_IDS[ground]) ? 1 : 0));
}

function rectsOf(plan: BattlefieldPlan, grounds: readonly BattlefieldGroundId[]): MapRect[] {
  return mergeMaskToRects(maskOf(plan, grounds), plan.width, plan.height, Math.max(plan.width, plan.height));
}

/** The ground painted a picture at a time, in as few rectangles as cover it. */
function painted(plan: BattlefieldPlan, look: BattlefieldLook): MapPaint[] {
  const kinds = new Map<string, BattlefieldGroundId[]>();
  for (const ground of BATTLEFIELD_GROUND_IDS) {
    const texture = battlefieldTexture(ground, plan.request.townStyle, look.textures);
    kinds.set(texture, [...(kinds.get(texture) ?? []), ground]);
  }
  return [...kinds].flatMap(([texture, grounds]) =>
    rectsOf(plan, grounds).map((rect): MapPaint => ({
      kind: 'floor',
      rect,
      material: { kind: 'texture', id: texture },
    }))
  );
}

/**
 * What the land and its season lay over the ground, in as few rectangles as cover each kind of it. A road of
 * tarmac wears what the streets do.
 */
function washed(plan: BattlefieldPlan, { washes, wear }: BattlefieldLook): MapTint[] {
  return BATTLEFIELD_GROUND_IDS.flatMap((ground) => {
    const isPaved = ground === 'road' && !isPaintedGround(ground, wear, plan.request.townStyle);
    const wash = washes[isPaved ? 'street' : ground];
    return wash ? rectsOf(plan, [ground]).map((rect) => ({ rect, ...wash })) : [];
  });
}

/** How much of the colour of the snow is in the colour ground slow to cross is shown in under it. */
const SNOWED_OVER = 0.6;

/**
 * What is slow to cross, a kind of ground at a time, each shown in its own colour of the legend, and
 * under snow in a paler one.
 */
function slowGround(plan: BattlefieldPlan, { washes }: BattlefieldLook): MapSlowGround[] {
  const { makeup, season } = plan.request;
  return BATTLEFIELD_GROUND_IDS.flatMap((ground) => {
    const { extraCost, color } = groundRuleOf(ground, makeup.climate);
    if (extraCost === 0) return [];
    const wash = season === 'winter' ? washes[ground] : undefined;
    const shown = wash ? mixHex(color, wash.color, SNOWED_OVER) : color;
    return rectsOf(plan, [ground]).map((rect) => ({ rect, extraCost, color: shown }));
  });
}

/**
 * What lies in every bed of water, its surface at the board: water of the kind's own look, a river's running
 * the way it runs where it runs at all, and in place of it lava.
 */
function fluidsOf(plan: BattlefieldPlan, { fluids, runs }: BattlefieldLook): MapAmbience[] {
  const { width, height, request, rivers } = plan;
  const lying = new Map<BattlefieldFluid, BattlefieldGroundId[]>();
  for (const ground of BATTLEFIELD_GROUND_IDS) {
    const fluid = fluids[ground];
    if (fluid && !(ground === 'river' && runs > 0)) lying.set(fluid, [...(lying.get(fluid) ?? []), ground]);
  }
  const still = [...lying].flatMap(([fluid, grounds]) => {
    const mask = maskOf(plan, grounds);
    if ('water' in fluid) return watersOver(mask, width, height, request.gridType, fluid.water);
    return areasOver(mask, width, height, request.gridType).map((rect): MapAmbience => ({
      rect,
      kind: 'lava',
      density: fluid.lava,
      name: 'lava',
    }));
  });
  const river = fluids.river;
  if (!river || !('water' in river) || runs === 0) return still;
  const running = rivers.flatMap(({ cells, flows }) =>
    cells.flatMap((index, at) =>
      BATTLEFIELD_GROUND_IDS[plan.ground[index]] === 'river' ? [{ index, lot: String(flows[at]) }] : []
    )
  );
  return [
    ...still,
    ...watersInLots(running, width, height, request.gridType, (flow) => ({
      ...river.water,
      flowSpeed: runs,
      flowDirection: Number(flow),
    })),
  ];
}

/** The ground that burns whoever is in it: wherever there is lava, as a pool of it laid by hand does. */
function harmfulGround(plan: BattlefieldPlan, { fluids }: BattlefieldLook): MapHarm[] {
  const burning = BATTLEFIELD_GROUND_IDS.filter((ground) => fluids[ground] && 'lava' in fluids[ground]);
  const { amount, ailment, moment, color } = hazardPresetOf('lava');
  return rectsOf(plan, burning).map((rect) => ({ rect, thing: 'lava', amount, ailment, moment, color }));
}

/** What grows, blows and smokes on the ground, in patches clear of where the sides come up. */
function dressed(plan: BattlefieldPlan, { dressings }: BattlefieldLook): MapAmbience[] {
  const { width, height, request, zones } = plan;
  const inZone = (index: number) =>
    zones.some(({ rect: { x, y, w, h } }) => {
      const column = (index % width) - x;
      const row = Math.floor(index / width) - y;
      return column >= 0 && row >= 0 && column < w && row < h;
    });
  return dressings.flatMap((dressing, at) => {
    const mask = maskOf(plan, dressing.on);
    const cells = Array.from(mask.keys()).filter((index) => mask[index] && !inZone(index));
    return patchesOver(dressing, cells, { width, height }, 1, request.gridType, request.seed + 9973 + at * 131);
  });
}

type HasModel = (model: string) => boolean;

/** Everything that stands on a battlefield, the trees last and as many blocks to each as the table has room for. */
function standing(
  plan: BattlefieldPlan,
  look: BattlefieldLook,
  ground: GroundRaster | null,
  has: HasModel
): MapBlock[] {
  const isHex = isHexGrid(plan.request.gridType);
  const built = [
    ...plan.towns.flatMap((town, at) => [
      ...town.buildings.map((building) => buildingBlock(building, plan, at, isHex, has)),
      ...town.fixtures.map((fixture) => fixtureBlock(fixture, isHex, has)),
    ]),
    ...plan.forts.flatMap((fort) => fort.ramparts.map((rampart) => rampartBlock(rampart, fort, isHex, has))),
    ...plan.crossings.flatMap((crossing) => crossingBlocks(crossing, isHex, has)),
  ];
  const grown = battlefieldGroves(look, has);
  const leastTrees = plan.groves.length;
  const courses = built.length + plan.peaks.length * MOUNTAIN_COURSES.length + leastTrees <= MAP_HEAVY_TERRAINS;
  const peaks = mountainBlocks(plan, look, ground, courses ? MOUNTAIN_COURSES : [MOUNTAIN_WHOLE], has);
  const others = built.length + peaks.length;
  const parts = grown ? 1 : partsWithin(MAP_HEAVY_TERRAINS - others, plan.groves.length);
  const groves = thinned(plan.groves, Math.floor((MAP_MAX_TERRAINS - others) / parts));
  const trees = groves.flatMap((grove) => (grown ? [groveBlock(grove, grown)] : treeBlocks(grove, parts, look.crown)));
  return [...built, ...peaks, ...trees];
}

/** So many of a list spread evenly along it, or all of it where there are no more. */
function thinned<T>(list: readonly T[], most: number): readonly T[] {
  if (list.length <= most) return list;
  const left = Math.max(0, most);
  return list.filter((_, at) => Math.floor(((at + 1) * left) / list.length) > Math.floor((at * left) / list.length));
}

/** What a thing is where it is a box no piece gets past or onto. */
function shutBox(rect: MapRect, thing: string, height: number, side: string, top: string): MapBlock {
  return {
    kind: 'prop',
    rect,
    blocksSight: true,
    blocksClimb: true,
    locked: false,
    rooms: [],
    skin: { side: { kind: 'texture', id: side }, top: { kind: 'texture', id: top } },
    height,
    thing,
  };
}

/** How far the walls of a building stand in from the edges of its lot, taken over both sides, in cells. */
const LOT_MARGIN = 0.1;
/**
 * How much of the hexes round its middle one a house standing on seven takes, as a box: as wide and deep
 * as a model may be and cover no middle of a hex past them, and as the table draws the seven where it
 * draws no model.
 */
const SEVEN_HEXES = { drawn: { w: 2.7, d: 2.6 }, built: { w: 2, d: 2 } };

/**
 * Where a block of several cells stands: over its rectangle on squares, and on hexes over the middle
 * one and the six round it.
 */
function stoodOver(rect: MapRect, isHex: boolean, isDrawn: boolean): Partial<MapBlock> {
  if (!isHex) return { footprint: { w: rect.w - LOT_MARGIN, d: rect.h - LOT_MARGIN } };
  if (rect.w === 1 && rect.h === 1) return { footprint: { w: 1 - LOT_MARGIN, d: 1 - LOT_MARGIN } };
  return {
    footprint: isDrawn ? SEVEN_HEXES.drawn : SEVEN_HEXES.built,
    standsOn: { x: rect.x + 1, y: rect.y + 1 },
  };
}

/** How tall the buildings of a town of tarmac or of the future stand, in cells: a house, and one of the larger. */
const BLOCK_HEIGHTS = { small: { least: 2, most: 3.5 }, large: { least: 3, most: 5.5 } };

function buildingBlock(
  building: BattlefieldBuilding,
  plan: BattlefieldPlan,
  town: number,
  isHex: boolean,
  has: HasModel
): MapBlock {
  const { kind, rect, faces } = building;
  const { townStyle, seed } = plan.request;
  if (townStyle !== 'tiled') {
    const skins = FIELD_ATMOSPHERES[townStyle === 'modern' ? 'city' : 'sfCity'].town?.skins ?? [];
    const drawn = (rect.x * 73 + rect.y * 151 + seed * 31 + town * 17) >>> 0;
    const skin = skins[drawn % skins.length];
    const kit = isHex ? undefined : TOWN_KITS[skin.side];
    const { least, most } = BLOCK_HEIGHTS[rect.w * rect.h >= 9 ? 'large' : 'small'];
    const height = least + ((drawn >>> 3) % (Math.round((most - least) * 2) + 1)) / 2;
    return {
      ...shutBox(rect, 'building', height, skin.side, skin.top),
      ...stoodOver(rect, isHex, false),
      ...(kit && has(kit) ? { model: kit } : {}),
    };
  }
  const look = BATTLEFIELD_BUILDING_LOOKS[kind];
  const isDrawn = has(look.model);
  const thing = kind === 'shop' || kind === 'inn' || kind === 'church' ? kind : 'house';
  return {
    ...shutBox(rect, thing, look.tall, look.side, look.roof),
    ...stoodOver(rect, isHex, isDrawn),
    ...(isDrawn ? { model: look.model, modelTurn: TURN_TO_FACE[faces] } : {}),
  };
}

/** The stalls of a market, one after another by where they stand. */
const STALLS = ['marketStallFruit', 'marketStallCloth', 'marketStallPottery'] as const;

function fixtureBlock({ kind, rect, faces }: BattlefieldFixture, isHex: boolean, has: HasModel): MapBlock {
  if (kind === 'well') {
    const { skin, height } = THINGS.well;
    return {
      ...shutBox(rect, 'well', height, skin.side, skin.top),
      blocksSight: false,
      ...stoodOver(rect, isHex, false),
      ...(has('well') ? { model: 'well' } : {}),
    };
  }
  const thing = kind === 'fountain' ? 'fountain' : STALLS[(rect.x + rect.y) % STALLS.length];
  const { model, skin, height } = FIXTURES[thing];
  const isDrawn = has(model);
  const tall = kind === 'fountain' ? (height * Math.min(rect.w, rect.h)) / 3 : height;
  return {
    ...shutBox(rect, thing, tall, skin.side, skin.top),
    blocksSight: false,
    ...stoodOver(rect, isHex, isDrawn),
    ...(isDrawn ? { model, modelTurn: TURN_TO_FACE[faces] } : {}),
  };
}

/** How tall a keep stands over the towers round it, in cells. */
const KEEP_OVER_TOWERS = 1;

function rampartBlock(
  { kind, rect }: BattlefieldRampart,
  fort: BattlefieldFort,
  isHex: boolean,
  has: HasModel
): MapBlock {
  const wall = kind === 'wall' ? 'stoneWall' : 'tower';
  const { skin, thing } = WALLS[wall];
  const height = SETTLEMENT_WALL_HEIGHTS[wall] + (kind === 'keep' ? KEEP_OVER_TOWERS : 0);
  const box = shutBox(rect, thing, height, skin.side, skin.top);
  if (kind === 'wall') {
    const middle = { x: fort.rect.x + fort.rect.w / 2, y: fort.rect.y + fort.rect.h / 2 };
    const turn = outwardTurn(rect, middle, { x: fort.rect.w / 2, y: fort.rect.h / 2 });
    return has('stone_wall_battlement') ? { ...box, model: 'stone_wall_battlement', modelTurn: turn } : box;
  }
  return {
    ...box,
    ...(isHex && rect.w > 1 ? stoodOver(rect, isHex, false) : {}),
    ...(!isHex && has('stone_tower_round') ? { model: 'stone_tower_round' } : {}),
  };
}

/**
 * How thick the block of something laid flat on the ground is, in cells: what is drawn on it stands as
 * tall as it was made.
 */
const FLAT = 0.02;

/**
 * A block laid flat on the ground for a model to be drawn on a copy to a cell, which stops nobody and
 * hides nothing.
 */
function flatBlock(rect: MapRect, thing: string, model: string, top: string): MapBlock {
  return {
    ...shutBox(rect, thing, FLAT, top, top),
    blocksSight: false,
    blocksClimb: false,
    floorOnly: true,
    model,
  };
}

/**
 * The planks and rails of a bridge or a pier, a piece to a cell: nothing where there is no model of
 * one, its ground being painted as planks.
 */
function crossingBlocks({ kind, rect, along }: BattlefieldCrossing, isHex: boolean, has: HasModel): MapBlock[] {
  const model = kind === 'bridge' ? 'bridge_wood' : 'pier_wood';
  if (!has(model)) return [];
  const rects = isHex
    ? Array.from({ length: rect.w * rect.h }, (_, at) => ({
        x: rect.x + (at % rect.w),
        y: rect.y + Math.floor(at / rect.w),
        w: 1,
        h: 1,
      }))
    : [rect];
  return rects.map((run) => ({
    ...flatBlock(run, kind === 'bridge' ? 'bridge' : 'jetty', model, 'wood_plank'),
    ...(along === 'y' ? { modelTurn: 90 } : {}),
  }));
}

/**
 * A stand of trees as its model: one laid on a single cell is a copy to that cell, and one on four a
 * block of one cell in the middle of them, on which the one copy, made two cells across, covers all four.
 */
function groveBlock({ rect }: BattlefieldGrove, { single, quad }: BattlefieldGroves): MapBlock {
  const model = rect.w > 1 ? quad : single;
  return { ...flatBlock(rect, 'tree', model, 'forest'), footprint: { w: 1, d: 1 } };
}

/**
 * How wide and tall a tree of blocks is, in cells, and how far back in its cells it stands, clear of
 * whoever stands on them.
 */
const TREE_SIZES = {
  single: { wide: 0.8, deep: 0.44, back: 0.27, tall: BATTLEFIELD_MODEL_SIZES.grove_single.tall },
  quad: { wide: 0.92, deep: 0.92, back: 0, tall: BATTLEFIELD_MODEL_SIZES.grove_quad.tall },
};

/** The most blocks a tree is built of: its trunk and each course of its crown. */
const MOST_TREE_PARTS = 1 + (FIELD_PROP_SHAPES.tree.layers?.length ?? 0);

/** How many blocks each of so many trees may be built of for all of them to come within a number: one at the least. */
function partsWithin(most: number, trees: number): number {
  if (trees === 0) return MOST_TREE_PARTS;
  return Math.min(MOST_TREE_PARTS, Math.max(1, Math.floor(most / trees)));
}

/**
 * A tree built of blocks: the field's own tree made small, its trunk under as many courses of its crown
 * as it may be built of, wearing the leaves of the season. A single one stands at the back of its cell
 * and one on four cells where they meet, so that no middle of a cell lies under it and whoever stands
 * there stands on the ground.
 */
function treeBlocks({ rect }: BattlefieldGrove, parts: number, crown: string): MapBlock[] {
  const { layers = [], trunk, altitude = 0 } = FIELD_PROP_SHAPES.tree;
  const { wide, deep, back, tall } = TREE_SIZES[rect.w > 1 ? 'quad' : 'single'];
  const leaves = layers.reduce((total, layer) => total + layer.height, 0);
  const scale = tall / (altitude + leaves);
  const widest = layers[0]?.spread ?? 1;
  const part = (height: number, share: number, from: number, side: string, top: string): MapBlock => ({
    kind: 'prop',
    rect,
    blocksSight: false,
    locked: false,
    rooms: [],
    skin: { side: { kind: 'texture', id: side }, top: { kind: 'texture', id: top } },
    height,
    footprint: { w: wide * share, d: deep * share },
    ...(from > 0 ? { altitude: from } : {}),
    ...(back > 0 ? { offset: { x: 0, y: -back } } : {}),
    thing: 'tree',
  });
  if (parts < 2 || !trunk) return [part(tall, SOLID_CROWN, 0, crown, crown)];
  const blocks = [part(altitude * scale, TRUNK_SHARE, 0, trunk.side, trunk.top)];
  const courses = parts - 1;
  for (let course = 0; course < courses; course++) {
    const from = Math.floor((course * layers.length) / courses);
    const to = Math.floor(((course + 1) * layers.length) / courses);
    const below = layers.slice(0, from).reduce((total, layer) => total + layer.height, 0);
    const height = layers.slice(from, to).reduce((total, layer) => total + layer.height, 0);
    blocks.push(part(height * scale, layers[from].spread / widest, (altitude + below) * scale, crown, crown));
  }
  return blocks;
}

/** How much of its width a tree's trunk is, and how much of it a tree of one block, which is all crown. */
const TRUNK_SHARE = 0.22;
const SOLID_CROWN = 0.72;

/** How much of a mountain is let into the ground it stands on, in cells, so that it rises out of the slope. */
const MOUNTAIN_SUNK = 0.3;
/**
 * How far the foot of a mountain reaches past its cells, taken over both sides, in cells: into the foot of
 * the next, so that they make one range, but over the middle of no cell that is not its own.
 */
const MOUNTAIN_REACH = 0.8;
/** The same on a hex alone, whose neighbours lie nearer. */
const LONE_HEX_REACH = 0.6;
/** The courses a mountain is built of without a model, each by how much of its width and of its height it is. */
const MOUNTAIN_COURSES = [
  { share: 1, tall: 0.42 },
  { share: 0.66, tall: 0.33 },
  { share: 0.36, tall: 0.25 },
];
/** A mountain built of one block, where a table has many. */
const MOUNTAIN_WHOLE = { share: 0.9, tall: 0.6 };

/** How tall a mountain stands against how it was made, by how high the board was asked to be raised, in cells. */
function mountainRise(relief: number): number {
  return 0.7 + relief * 0.15;
}

/**
 * The mountains on the peaks, which no piece gets past or onto, each its model or its courses of rock,
 * turned and steep by where it stands, and as much taller or lower than it was made as it is wider or
 * narrower.
 */
function mountainBlocks(
  plan: BattlefieldPlan,
  { rock, summit, mountains }: BattlefieldLook,
  ground: GroundRaster | null,
  courses: readonly { share: number; tall: number }[],
  has: HasModel
): MapBlock[] {
  const { gridType, relief, seed } = plan.request;
  const isHex = isHexGrid(gridType);
  const lifts = new Map<number, ReturnType<typeof blockLiftsTo>>();
  const liftTo = (level: number) => {
    let lift = lifts.get(level);
    if (!lift) lifts.set(level, (lift = blockLiftsTo(level, ground, gridType)));
    return lift;
  };
  return plan.peaks.flatMap((rect) => {
    const { model, side, turn, steep } = mountainLookOf(rect, seed, plan.width);
    const ofSeven = isHex && rect.w > 1;
    const middle = ofSeven ? { x: rect.x + 1, y: rect.y + 1 } : rect;
    const over = ground ? plan.levels[middle.y * plan.width + middle.x] - MOUNTAIN_SUNK : 0;
    const sunk = ground ? MOUNTAIN_SUNK : 0;
    const drawn = [`${model}${mountains}`, model].find(has);
    const seven = drawn ? SEVEN_HEXES.drawn : SEVEN_HEXES.built;
    const reach = isHex ? LONE_HEX_REACH : MOUNTAIN_REACH;
    const across = ofSeven ? seven : { w: rect.w + reach, d: rect.h + reach };
    const slope = (steep * Math.sqrt(across.w * across.d)) / (side + MOUNTAIN_REACH);
    const tall = BATTLEFIELD_MODEL_SIZES[model].tall * slope * mountainRise(relief);
    const standsOn = ofSeven ? { standsOn: middle } : {};
    if (drawn) {
      const stand = { rect, footprint: across, ...standsOn };
      const altitude = liftTo(over)(stand);
      return [
        {
          ...shutBox(rect, 'outcrop', tall + sunk, rock, rock),
          ...stand,
          ...(altitude ? { altitude } : {}),
          model: drawn,
          modelTurn: turn,
        },
      ];
    }
    let from = 0;
    return courses.map((course, at) => {
      const top = side > 1 && at === MOUNTAIN_COURSES.length - 1 ? summit : rock;
      const height = course.tall * tall + (from === 0 ? sunk : 0);
      const foot = ofSeven ? seven : { w: rect.w - LOT_MARGIN, d: rect.h - LOT_MARGIN };
      const footprint = { w: foot.w * course.share, d: foot.d * course.share };
      const stand = { rect, footprint, ...standsOn };
      const altitude = (liftTo(over)(stand) ?? 0) + from;
      from += height;
      return { ...shutBox(rect, 'outcrop', height, rock, top), ...stand, ...(altitude ? { altitude } : {}) };
    });
  });
}

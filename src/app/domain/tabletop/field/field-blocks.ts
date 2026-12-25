import { seededRandom } from '@axe/core/util/seeded-random';
import { thinned } from '@axe/core/util/thinned';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import {
  FIELD_PROP_IDS,
  FIELD_PROP_SHAPES,
  FieldAtmosphere,
  FieldPropId,
  isOwnGround,
  TownPlan,
} from '@axe/domain/tabletop/field/field-atmosphere';
import { FieldLayout, FieldObject } from '@axe/domain/tabletop/field/field-layout';
import {
  FIELD_PROP_MODELS,
  fieldModelAt,
  fieldModelDrawnSize,
  type FieldModelId,
  type FieldSeason,
} from '@axe/domain/tabletop/field/field-models';
import { houseFloorsOf } from '@axe/domain/tabletop/field/house-floors';
import { settlementBlocks } from '@axe/domain/tabletop/field/settlement-blocks';
import { heightOverCell, type RoofThing } from '@axe/domain/tabletop/field/town-buildings';
import { FieldBuilding } from '@axe/domain/tabletop/field/town-layout';
import { ROOF_THING_LOOKS, TOWN_KITS } from '@axe/domain/tabletop/field/town-models';
import { roadMarkingsOf } from '@axe/domain/tabletop/field/town-roads';
import { watersOver } from '@axe/domain/tabletop/field/water-areas';
import { GridType } from '@axe/domain/tabletop/grid-type';
import {
  MAP_MAX_TERRAINS,
  MapAmbience,
  MapBlock,
  MapBlocks,
  type MapInlay,
  MapLight,
  MapLightKind,
  MapPaint,
  MapRect,
  MapTint,
} from '@axe/domain/tabletop/map-blocks';

/**
 * How wide a clump of the same thing is allowed to grow before it is broken in two.
 *
 * A wood merged without limit becomes one canopy the size of the board, which reads as a
 * plateau rather than trees. Four cells is a stand of trees.
 */
export const FIELD_MERGE_SPAN = 4;

const OPEN_FIRES: readonly MapLightKind[] = ['campfire', 'stand', 'brazier'];

/** What a town is built of, besides what grows in it: the buildings and what stands on their roofs. */
export const TOWN_PIECE_IDS = ['building', 'roofUnit'] as const;

/**
 * A standing thing drawn as a bundled 3D model: one block as wide and as tall as the model is drawn
 * standing as large as it may within the cells the thing spreads over and the height it reaches from
 * the ground to its crown, in the middle of those cells. It stops sight, takes a piece put on it and
 * stands in the way where the model does, rather than over all the ground its crown would cover; the
 * model is drawn in place of it.
 */
function modelledThing(
  object: {
    readonly x: number;
    readonly y: number;
    readonly span: number;
    readonly lift: number;
    readonly spin: number;
    readonly prop: FieldPropId;
  },
  shape: (typeof FIELD_PROP_SHAPES)[FieldPropId],
  skin: { side: string; top: string },
  rect: { x: number; y: number; w: number; h: number },
  model: FieldModelId
): MapBlock {
  const layers = shape.layers ?? [{ spread: object.span, height: shape.height }];
  const crown = (shape.altitude ?? 0) + object.lift + layers.reduce((total, layer) => total + layer.height, 0);
  const height = Math.max(crown, shape.trunk ? shape.trunk.height + object.lift : 0, shape.height);
  const drawn = fieldModelDrawnSize(model, Math.min(rect.w, rect.h), height);
  return {
    kind: 'prop',
    rect,
    blocksSight: shape.blocksSight,
    locked: false,
    rooms: [],
    skin: { side: { kind: 'texture', id: skin.side }, top: { kind: 'texture', id: skin.top } },
    height: drawn.tall,
    footprint: { w: drawn.across, d: drawn.across },
    rotate: object.spin,
    thing: object.prop,
    model,
  };
}

function maskOfBand(layout: FieldLayout, band: number): Uint8Array {
  const mask = new Uint8Array(layout.width * layout.height);
  for (let i = 0; i < mask.length; i++) mask[i] = layout.ground[i] === band ? 1 : 0;
  return mask;
}

function maskOfProp(layout: FieldLayout, prop: FieldPropId): Uint8Array {
  const mask = new Uint8Array(layout.width * layout.height);
  for (let i = 0; i < mask.length; i++) mask[i] = layout.props[i] === prop ? 1 : 0;
  return mask;
}

/**
 * Somewhere out in the open, well away from anything already lit.
 *
 * A place that says what it is lit by and where - street lamps on the pavement, drums in the
 * lanes - gets those; anywhere else gets fires wherever there is open ground.
 */
function findFires(layout: FieldLayout, atmosphere: FieldAtmosphere, seed: number): MapLight[] {
  const lights: MapLight[] = [];
  if (atmosphere.torches < 1) return lights;
  const kinds = atmosphere.fires?.kinds ?? OPEN_FIRES;
  const bands = atmosphere.fires?.bands;
  const rng = seededRandom(seed + 3301);
  const apart = Math.max(6, Math.round(Math.min(layout.width, layout.height) / 3));

  for (let tries = 0; tries < 400 && lights.length < atmosphere.torches; tries++) {
    const x = 1 + Math.floor(rng() * (layout.width - 2));
    const y = 1 + Math.floor(rng() * (layout.height - 2));
    const index = y * layout.width + x;
    if (layout.props[index]) continue;
    if (atmosphere.bands[layout.ground[index]].bare) continue;
    if (bands && !bands.includes(layout.ground[index])) continue;
    if (lights.some((light) => Math.abs(light.x - x) < apart && Math.abs(light.y - y) < apart)) continue;
    const color = atmosphere.fires?.colors?.[lights.length % atmosphere.fires.colors.length];
    const light: MapLight = { x, y, kind: kinds[lights.length % kinds.length], facing: 0, room: lights.length };
    lights.push(color ? { ...light, color } : light);
  }

  return lights;
}

/**
 * The water lying over the bands that have any, as few areas as cover each band: the surface at the
 * board, which on raised ground is dug down under it.
 */
function watersOf(layout: FieldLayout, atmosphere: FieldAtmosphere, gridType: GridType): MapAmbience[] {
  const waters: MapAmbience[] = [];
  atmosphere.bands.forEach((band, index) => {
    if (!band.water) return;
    const { color, turbidity, dirt, leaves, ice } = band.water;
    const water = { surface: 0, color, turbidity, dirt, leaves, ice };
    waters.push(...watersOver(maskOfBand(layout, index), layout.width, layout.height, gridType, water));
  });
  return waters;
}

/**
 * The blocks one building is built of: on squares a block to each of the boxes it is massed of, and on a
 * board whose cells will not gather into rectangles a column to a cell, each as tall as the building
 * stands over it.
 */
function buildingBlocks(building: FieldBuilding, plan: TownPlan, span: number, models: boolean): MapBlock[] {
  const skin = plan.skins[building.skin] ?? plan.skins[0];
  // A building built of a block a cell, as on a board of hexes, is built of its blocks all the same.
  const gathers = span > 1;
  const kit = models && gathers ? TOWN_KITS[skin.side] : undefined;
  const standing = (rect: MapRect, height: number): MapBlock => ({
    kind: 'prop',
    rect,
    height,
    blocksSight: true,
    locked: false,
    rooms: [],
    skin: { side: { kind: 'texture', id: skin.side }, top: { kind: 'texture', id: skin.top } },
    thing: 'building',
    ...(kit ? { model: kit } : {}),
  });
  const { x, y, w, h, masses } = building;
  const things = building.roof.filter((thing) => gathers || (thing.w === 1 && thing.h === 1));
  const roof = things.map((thing) => roofThingBlock(thing, models));
  if (!gathers) {
    const columns = Array.from({ length: w * h }, (_unused, at) => {
      const cell = { x: x + (at % w), y: y + Math.floor(at / w) };
      return standing({ ...cell, w: 1, h: 1 }, heightOverCell(masses, cell));
    });
    return [...columns, ...roof];
  }
  const rotate = building.spin || undefined;
  const inset = plan.inset ?? 0;
  const boxes = masses.map(({ foot, top, ...rect }) => ({
    ...standing({ x: rect.x, y: rect.y, w: rect.w, h: rect.h }, top - foot),
    footprint: inset > 0 ? { w: rect.w - inset * 2, d: rect.h - inset * 2 } : undefined,
    rotate,
    ...(foot > 0 ? { altitude: foot } : {}),
  }));
  return [...boxes, ...roof];
}

/** What stands on a roof, as a block over the cells it covers: its model over the whole of them, or a box of its own stuff. */
function roofThingBlock({ kind, foot, turn, x, y, w, h }: RoofThing, models: boolean): MapBlock {
  const { models: drawn, height, asBlock = height, fill, skin } = ROOF_THING_LOOKS[kind];
  const model = drawn[(x * 5 + y * 3) % drawn.length];
  const share = models ? 1 : fill;
  return {
    kind: 'prop',
    rect: { x, y, w, h },
    blocksSight: false,
    locked: false,
    rooms: [],
    skin: { side: { kind: 'texture', id: skin }, top: { kind: 'texture', id: skin } },
    height: models ? height : asBlock,
    footprint: { w: w * share, d: h * share },
    altitude: foot,
    thing: 'roofUnit',
    ...(models ? { model, ...(turn ? { modelTurn: turn } : {}) } : {}),
  };
}

/**
 * Turns a laid-out field into the map blocks, paint, ambiences and lights a table is built from.
 *
 * Each band of ground is painted as merged rectangles of its texture, cell-marked props become
 * merged blocks, pools become hazard paint with an ambience over each, and standing things become
 * layered props with any trunk and arms. Open fires go on open ground well apart, as many as the
 * mood asks for. `mergeSpan` caps how wide a merged rectangle grows. Where a table could not hold all of it, the
 * standing things are thinned out until it can.
 */
export function fieldToBlocks(
  layout: FieldLayout,
  atmosphere: FieldAtmosphere,
  seed: number,
  mergeSpan: number = FIELD_MERGE_SPAN,
  models = false,
  season: FieldSeason = '',
  gridType: GridType = GridType.SQUARE
): MapBlocks {
  const span = mergeSpan;
  const blocks: MapBlock[] = [];
  const paint: MapPaint[] = [...bandPaint(layout, atmosphere, span)];

  blocks.push(...markedPropBlocks(layout, atmosphere, seed, span, models, season));
  if (atmosphere.town) {
    for (const building of layout.buildings) blocks.push(...buildingBlocks(building, atmosphere.town, span, models));
  }

  const settled = layout.settlement
    ? settlementBlocks(
        layout.settlement,
        layout.width,
        layout.height,
        span,
        models,
        gridType,
        layout.settlementLevel ?? 0,
        layout.relief ?? null
      )
    : null;
  if (settled) {
    blocks.push(...settled.blocks);
    paint.push(...settled.paint);
  }

  paint.push(...poolPaint(layout));
  const standing = layout.objects.map((object) => standingThingBlocks(object, atmosphere, seed, models, season));
  blocks.push(...withinRoom(standing, MAP_MAX_TERRAINS - blocks.length).flat());

  const lights = [...findFires(layout, atmosphere, seed), ...(settled?.lights ?? [])].map((light, room) => ({
    ...light,
    room,
  }));

  const washes = washesOver(layout, atmosphere, season);
  const floors = models && layout.settlement ? houseFloorsOf(layout.settlement, layout, gridType) : [];
  const markings = atmosphere.town?.markings;
  const inlays: MapInlay[] = [
    ...floors.map(({ zone, patches }) => {
      const { texture, floor = texture } = atmosphere.bands[zone];
      return { patches, of: { material: { kind: 'texture' as const, id: floor } } };
    }),
    ...(markings && layout.streets
      ? [{ patches: roadMarkingsOf(layout.streets, layout, gridType), of: { color: markings } }]
      : []),
  ];
  return {
    blocks,
    paint,
    ...(washes.length > 0 ? { tints: washes } : {}),
    ...(inlays.length > 0 ? { inlays } : {}),
    ambiences: [
      ...watersOf(layout, atmosphere, gridType),
      ...layout.pools.map((pool) => ({
        rect: { x: pool.x, y: pool.y, w: pool.w, h: pool.h },
        kind: pool.kind,
        density: pool.density,
        name: pool.name,
      })),
      ...layout.dressings,
      ...(settled?.ambiences ?? []),
    ],
    ...(settled && settled.slows.length > 0 ? { slows: settled.slows } : {}),
    traps: [],
    torchRooms: lights.map((light) => light.room),
    torchSpots: lights.map((light) => ({ x: light.x, y: light.y })),
    lights,
  };
}

/** As many of what stands as there is room for the blocks of, thinned out evenly where that is not all of them. */
function withinRoom(standing: readonly (readonly MapBlock[])[], room: number): readonly (readonly MapBlock[])[] {
  const total = standing.reduce((sum, parts) => sum + parts.length, 0);
  if (total <= room) return standing;
  let left = Math.floor((standing.length * Math.max(0, room)) / total);
  while (left > 0 && thinned(standing, left).reduce((sum, parts) => sum + parts.length, 0) > room) left--;
  return thinned(standing, left);
}

/** The snow lying over the pictures of the land in winter, and the withered leaf of autumn over what is green of it. */
const SNOW_COLOR = '#eef3fa';
const WINTER_SNOW = 0.86;
const AUTUMN_LEAF = { color: '#c98f3f', opacity: 0.5 };
/** How much grass a band wears to be green, out of what ground may be painted. */
const GREEN = 5;

/**
 * What a season lays over the pictures of the land of a field, where it is painted over them at all: snow in
 * winter, or all the year round where it is that cold, over the land and whatever water of it is frozen, and
 * in autumn the colour of dry leaf over the bands that are green. A place people have built is snowed on band by
 * band, thinly where it is trodden and nowhere under a roof.
 */
function washesOver(layout: FieldLayout, atmosphere: FieldAtmosphere, season: FieldSeason): MapTint[] {
  const { bands, wear, built, snow } = atmosphere;
  const { width, height, ground } = layout;
  const over = (lies: (band: number) => boolean, wash: Omit<MapTint, 'rect'>): MapTint[] => {
    const mask = ground.map((band) => (lies(band) ? 1 : 0));
    return mergeMaskToRects(mask, width, height, Math.max(width, height)).map((rect) => ({ rect, ...wash }));
  };
  if (built && season === 'winter') {
    const depths = [...new Set(built.snow)].filter((depth) => depth > 0);
    return depths.flatMap((opacity) => over((band) => built.snow[band] === opacity, { color: SNOW_COLOR, opacity }));
  }
  if (built) {
    return season === 'autumn' ? over((band) => (built.grounds[band]?.[0] ?? 0) >= GREEN, AUTUMN_LEAF) : [];
  }
  if (!wear) return [];
  const opacity = snow ?? (season === 'winter' ? WINTER_SNOW : 0);
  if (opacity > 0) return over((band) => (bands[band].water?.ice ?? 1) === 1, { color: SNOW_COLOR, opacity });
  return season === 'autumn' ? over((band) => !bands[band].water && wear.bands[band][0] >= GREEN, AUTUMN_LEAF) : [];
}

/** Each band of ground, painted as merged rectangles of its floor texture. */
function bandPaint(layout: FieldLayout, atmosphere: FieldAtmosphere, span: number): MapPaint[] {
  const paint: MapPaint[] = [];
  atmosphere.bands.forEach((band, index) => {
    const mask = maskOfBand(layout, index);
    const own = isOwnGround(atmosphere, index) ? { isOwnGround: true } : {};
    for (const rect of mergeMaskToRects(mask, layout.width, layout.height, span)) {
      paint.push({ kind: 'floor', rect, material: { kind: 'texture', id: band.floor ?? band.texture }, ...own });
    }
  });
  return paint;
}

/**
 * The things laid flat on the ground, marked cell by cell: a model to a cell where the field has
 * models for them, merged blocks of the mood's skin otherwise.
 */
function markedPropBlocks(
  layout: FieldLayout,
  atmosphere: FieldAtmosphere,
  seed: number,
  span: number,
  models: boolean,
  season: FieldSeason
): MapBlock[] {
  const blocks: MapBlock[] = [];
  for (const prop of FIELD_PROP_IDS) {
    if (FIELD_PROP_SHAPES[prop].layers) continue;
    const shape = FIELD_PROP_SHAPES[prop];
    // A thing laid flat on the ground is kept as a bare mark per cell, with no room on it for
    // what it is made of, so what the mood asked for is looked up here instead of being lost.
    const asked = atmosphere.props.find((plan) => plan.prop === prop && plan.skin)?.skin;
    const side = asked?.side ?? shape.side;
    const top = asked?.top ?? shape.top;
    const mask = maskOfProp(layout, prop);
    if (models && FIELD_PROP_MODELS[prop]?.length) {
      for (let index = 0; index < mask.length; index++) {
        if (!mask[index]) continue;
        const x = index % layout.width;
        const y = Math.floor(index / layout.width);
        const model = fieldModelAt(prop, x, y, seed, atmosphere.id, season)!;
        const cell = { x, y, span: 1, lift: 0, spin: 0, prop };
        blocks.push(modelledThing(cell, shape, { side, top }, { x, y, w: 1, h: 1 }, model));
      }
      continue;
    }
    for (const rect of mergeMaskToRects(mask, layout.width, layout.height, span)) {
      blocks.push({
        kind: 'prop',
        rect,
        blocksSight: shape.blocksSight,
        locked: false,
        rooms: [],
        skin: { side: { kind: 'texture', id: side }, top: { kind: 'texture', id: top } },
        height: shape.height,
        thing: prop,
      });
    }
  }
  return blocks;
}

/** The pools as hazard paint. Last laid wins where two patches cover one cell, so a pool goes down over the band it lies in. */
function poolPaint(layout: FieldLayout): MapPaint[] {
  return layout.pools.map((pool) => ({
    kind: 'hazard',
    rect: { x: pool.x, y: pool.y, w: pool.w, h: pool.h },
    material: { kind: 'texture', id: pool.texture },
    hazard: pool.hazard,
  }));
}

/**
 * One standing thing: its model where the field has one, else its trunk, its layers and its arms.
 *
 * Layer on layer, each narrower than the one under it and each sitting a little off it. They share
 * the one turn: a layer turned past the one below makes a screw, not a rock. Only what hangs is
 * lifted. A rock or a hill starts on the earth: carrying its own variation upward would leave it
 * floating a fraction of a cell above the ground it sits on.
 */
export function standingThingBlocks(
  object: FieldObject,
  atmosphere: FieldAtmosphere,
  seed: number,
  models: boolean,
  season: FieldSeason
): MapBlock[] {
  const shape = FIELD_PROP_SHAPES[object.prop];
  const skin = object.skin ?? { side: shape.side, top: shape.top };
  const reach = (object.span - 1) / 2;
  const rect = { x: object.x - reach, y: object.y - reach, w: object.span, h: object.span };
  const model = models ? fieldModelAt(object.prop, object.x, object.y, seed, atmosphere.id, season) : null;
  if (model) return [modelledThing(object, shape, skin, rect, model)];

  const blocks: MapBlock[] = [];
  if (shape.trunk) {
    const trunk = shape.trunk;
    blocks.push({
      kind: 'prop',
      rect: { x: object.x, y: object.y, w: 1, h: 1 },
      blocksSight: false,
      locked: false,
      rooms: [],
      skin: { side: { kind: 'texture', id: trunk.side }, top: { kind: 'texture', id: trunk.top } },
      height: trunk.height + object.lift,
      footprint: { w: trunk.width, d: trunk.width },
      rotate: object.spin,
      thing: object.prop,
    });
  }

  let standing = shape.altitude != null ? shape.altitude + object.lift : 0;
  const layers = shape.layers ?? [{ spread: object.span, height: shape.height }];
  layers.forEach((layer, index) => {
    const spread = Math.min(layer.spread, object.span);
    const squash = 1 + object.squash * (index % 2 === 0 ? 1 : -1);
    blocks.push({
      kind: 'prop',
      rect,
      blocksSight: shape.blocksSight && spread > 1,
      locked: false,
      rooms: [],
      skin: { side: { kind: 'texture', id: skin.side }, top: { kind: 'texture', id: skin.top } },
      height: layer.height,
      footprint: { w: spread * squash, d: spread / squash },
      altitude: standing,
      rotate: object.spin,
      offset: object.drift[index],
      thing: object.prop,
    });
    standing += layer.height;
  });

  for (const arm of shape.arms ?? []) {
    blocks.push({
      kind: 'prop',
      rect: { x: object.x, y: object.y, w: 1, h: 1 },
      blocksSight: false,
      locked: false,
      rooms: [],
      skin: { side: { kind: 'texture', id: skin.side }, top: { kind: 'texture', id: skin.top } },
      height: arm.height,
      footprint: { w: arm.size, d: arm.size },
      altitude: (shape.altitude ?? 0) + object.lift + arm.at,
      rotate: object.spin,
      offset: { x: arm.reach, y: 0 },
      thing: object.prop,
    });
  }
  return blocks;
}

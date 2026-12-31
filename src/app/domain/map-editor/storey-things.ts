import {
  type CellLayer,
  createLayer,
  type FillStyle,
  type FunctionLayer,
  type MapLayer,
  type MapScene,
  sceneWidthPx,
} from '@axe/domain/map-editor/scene';
import { caughtUp, type LaidThings, type SceneThing } from '@axe/domain/map-editor/scene-things';
import { groundLiftOfThing, sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import {
  addStorey,
  floorAtOf,
  gridOfScene,
  type Slab,
  SLAB_COLOUR,
  SLAB_THICK,
  type StoreyLaid,
  storeysLaid,
  storeysOf,
} from '@axe/domain/map-editor/storeys';
import { IMAGE_TILE_CELLS, imageTextureId } from '@axe/domain/map-editor/textures';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexAt, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';

/** How much higher than the tops of the walls under it the floor of a storey is drawn, in cells, for the two not to be one face. */
const OVER_WALLS = 0.015;

/** What the things of upper storeys were as they stand on the table, kept by the thing for one unchanged to be the same again. */
const stoodBefore = new WeakMap<SceneThing, { readonly of: string; readonly made: SceneThing }>();

/**
 * A thing of a storey as the table holds it. One on the ground is as it is; one on a storey over it is told how high it
 * is over the ground under it, as every block of the table is, and which storey it is of.
 */
export function stoodOnTable(thing: SceneThing, storey: number, floorAt: number, ground: GroundSurface): SceneThing {
  if (storey < 2) return thing;
  const lift = floorAt + thing.lift - groundLiftOfThing(thing, ground);
  const of = `${storey}|${lift}`;
  const before = stoodBefore.get(thing);
  if (before?.of === of) return before.made;
  const made = { ...thing, lift, storey };
  stoodBefore.set(thing, { of, made });
  return made;
}

/** A thing as the table holds it, told again as its storey has it: how high it is over the floor of that. */
export function liftedOffTable(thing: SceneThing, scene: MapScene, ground: GroundSurface): SceneThing {
  const { storey = 1, slab: _slab, ...own } = thing;
  if (storey < 2) return own;
  const lift = thing.lift + groundLiftOfThing(thing, ground) - floorAtOf(scene, storey);
  return { ...own, lift: roundOff(lift) };
}

/** The things of all the storeys of a map, up to one of them where told, as the table holds them. */
export function thingsOfStoreys(scene: MapScene, ground: GroundSurface, upTo = Infinity): SceneThing[] {
  return storeysOf(scene).flatMap(({ things = [] }, at) =>
    at < upTo ? things.map((thing) => stoodOnTable(thing, at + 1, floorAtOf(scene, at + 1), ground)) : []
  );
}

const FLOOR_ID = /^floor (\d+) \d+,\d+ \d+x\d+(?: part \d+)?$/;

/** What a piece of the floor of a storey goes by among the things of the table, the same for as long as it covers the same cells. */
export function slabIdOf(storey: number, { col, row, width, height, beside }: Slab): string {
  return `floor ${storey} ${col},${row} ${width}x${height}${beside ? ` part ${beside.part}` : ''}`;
}

/** Which storey a piece of a floor is of, by what it goes by; none for a thing set down. */
export function storeyOfSlab(id: string): number | null {
  const told = FLOOR_ID.exec(id);
  return told ? Number(told[1]) : null;
}

/** What a piece of the floor of a storey is drawn with, and called. */
export interface SlabLook {
  readonly name: string;
  /** The picture of the whole floor, which lies over all of the map, and the one round the edges and on the underside. */
  readonly top: string;
  readonly side: string;
}

/** Where on the map a piece of a floor lies by the middle of its box, and how large that is, in cells. */
function placeOfSlab(
  { col, row, width, height, inset, beside }: Slab,
  grid: CellGrid
): Pick<SceneThing, 'x' | 'y' | 'width' | 'depth'> {
  if (beside) {
    const { width: across, depth: down } = beside;
    return { x: beside.x + across / 2, y: beside.y + down / 2, width: across, depth: down };
  }
  if (isHexGrid(grid.type)) {
    const { x, y } = cellCenterOf(grid, cellIndexOf(grid, col, row));
    return { x: x / grid.sizePx, y: y / grid.sizePx, width, depth: height };
  }
  const [across, down] = [width - inset.left - inset.right, height - inset.top - inset.bottom];
  return { x: col + inset.left + across / 2, y: row + inset.top + down / 2, width: across, depth: down };
}

/** The pieces of floors as things of the table, by how each was drawn last: one laid and drawn as it was is the same again. */
const slabThings = new WeakMap<Slab, { readonly of: string; readonly thing: SceneThing }>();

/** A piece of the floor of a storey as the table holds it: a slab walked over and under, that neither sight nor light goes through. */
function thingOfSlab(slab: Slab, storey: number, scene: MapScene, { name, top, side }: SlabLook): SceneThing {
  const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
  const { cols, rows } = scene;
  const cut = slab.beside?.cut;
  return {
    id: slabIdOf(storey, slab),
    ...placeOfSlab(slab, gridOfScene(scene)),
    ...{ turn: 0, lift: OVER_WALLS - SLAB_THICK, slab: { cols, rows, ...(cut ? { cut } : {}) } },
    look: {
      ...plain,
      name,
      height: SLAB_THICK,
      mode: TerrainViewState.ALL,
      blocksSight: false,
      blocksLight: false,
      blocksClimb: false,
      locked: true,
      showsGrid: true,
      images: { ...plain.images, wall: side, floor: top, bottom: side },
      ...{ tiledTexture: true, tileCellsWide: 1, tileCellsHigh: 1 },
    },
  };
}

/** All the pieces the floors of storeys are laid in, as the table holds them, each floor drawn with what `lookOf` says. */
export function slabThingsOf(
  storeys: readonly StoreyLaid[],
  ground: GroundSurface,
  lookOf: (storey: number) => SlabLook
): SceneThing[] {
  return storeys.flatMap((laid) => {
    if (laid.slabs.length < 1) return [];
    const { storey, floorAt, scene } = laid;
    const look = lookOf(storey);
    const of = JSON.stringify([storey, scene.cols, scene.rows, scene.cellPx, scene.gridType, look]);
    return laid.slabs.map((slab) => {
      const before = slabThings.get(slab);
      const thing = before?.of === of ? before.thing : thingOfSlab(slab, storey, scene, look);
      if (thing !== before?.thing) slabThings.set(slab, { of, thing });
      return stoodOnTable(thing, storey, floorAt, ground);
    });
  });
}

/** The cells a piece of a floor read off the table lies over, one cut along a stair over the one it is what is left of. */
function cellsOfSlab({ x, y, width, depth, slab }: SceneThing, grid: CellGrid): number[] {
  if (slab?.cut) {
    const { cut } = slab;
    const [left, top] = [x - width / 2, y - depth / 2];
    const [inX, inY] = [
      cut.reduce((sum, corner) => sum + corner.x, 0) / cut.length,
      cut.reduce((sum, corner) => sum + corner.y, 0) / cut.length,
    ];
    return [cellIndexAt(grid, (left + inX) * grid.sizePx, (top + inY) * grid.sizePx)];
  }
  if (isHexGrid(grid.type)) return [cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx)];
  const near = 1e-3;
  const cells: number[] = [];
  for (let row = Math.floor(y - depth / 2 + near); row < y + depth / 2 - near; row++) {
    for (let col = Math.floor(x - width / 2 + near); col < x + width / 2 - near; col++) {
      cells.push(cellIndexOf(grid, col, row));
    }
  }
  return cells;
}

/** The floor of a storey as it is read off the table: the cells of it painted with the picture it wears, which lies over all of the map. */
function floorLayerOf(slabs: readonly SceneThing[], scene: MapScene): CellLayer {
  const layer = createLayer('cell', '') as CellLayer;
  const grid = gridOfScene(scene);
  // A picture is laid so many cells wide, twice over at a scale of one.
  const scale = sceneWidthPx(scene) / (scene.cellPx * IMAGE_TILE_CELLS);
  for (const slab of slabs) {
    const picture = slab.look.images.floor;
    const fill: FillStyle = picture
      ? { type: 'texture', textureId: imageTextureId(picture), scale, rotation: 0 }
      : { type: 'solid', color: SLAB_COLOUR };
    for (const cell of cellsOfSlab(slab, grid)) {
      const { col, row } = cellColRow(grid, cell);
      if (cell >= 0) layer.cells[`${col},${row}`] = fill;
    }
  }
  return layer;
}

/**
 * A map read off a table, with what is of a storey over the ground told by the storey of it: the things of it as high as
 * they are over its floor, and its floor painted where the pieces of it lie, `over` being its ground where the map does
 * not say it. A map with nothing of another storey is answered as it is.
 */
export function storeysOffTable(scene: MapScene, over?: GroundSurface): MapScene {
  const upper = (scene.things ?? []).filter(({ storey = 1 }) => storey > 1);
  const isOver = (layer: MapLayer): layer is FunctionLayer =>
    layer.kind === 'function' && storeyOf(layer.spec.trigger) > 1;
  const painted = scene.layers.filter(isOver);
  if (upper.length + painted.length < 1) return scene;
  const ground = over ?? sceneGroundOf(scene);
  const count =
    Math.max(...upper.map(({ storey }) => storey!), ...painted.map(({ spec }) => storeyOf(spec.trigger))) - 1;
  const things = (scene.things ?? []).filter(({ storey = 1 }) => storey < 2);
  const whole: MapScene = { ...scene, layers: scene.layers.filter((layer) => !isOver(layer)), things };
  delete whole.upper;
  const heightOf = (thing: SceneThing) => thing.lift + groundLiftOfThing(thing, ground);
  for (let storey = 2; storey <= count + 1; storey++) {
    const of = upper.filter((thing) => thing.storey === storey);
    const slabs = of.filter(({ slab }) => slab);
    addStorey(whole);
    const made = whole.upper![storey - 2];
    if (slabs.length > 0) {
      made.floorAt = roundOff(heightOf(slabs[0]) + SLAB_THICK - OVER_WALLS);
      made.layers.push(floorLayerOf(slabs, scene));
    } else if (of.length > 0) made.floorAt = roundOff(Math.min(...of.map(heightOf)));
    made.layers.push(...painted.filter(({ spec }) => storeyOf(spec.trigger) === storey).map(ownTrigger));
    made.things = of.filter(({ slab }) => !slab).map((thing) => liftedOffTable(thing, whole, ground));
  }
  return { ...whole, laid: slabsNamed(scene.laid ?? {}, whole, ground) };
}

/** A layer painted to go off underfoot as the storey it is of has it, which tells of no storey. */
function ownTrigger(layer: FunctionLayer): FunctionLayer {
  return { ...layer, spec: { ...layer.spec, trigger: { ...layer.spec.trigger, storey: '' } } };
}

/** Which blocks a map answers for, each piece of a floor among them by what a piece lying over the same cells goes by. */
function slabsNamed(laid: LaidThings, whole: MapScene, ground: GroundSurface): LaidThings {
  const placeOf = ({ storey, x, y, width, depth, slab }: SceneThing) =>
    JSON.stringify([storey, [x, y, width, depth].map((value) => Math.round(value * 100)), slab?.cut ?? []]);
  const plain: SlabLook = { name: '', top: '', side: '' };
  const pieces = new Map(
    slabThingsOf(storeysLaid(whole, ground), ground, () => plain).map((one) => [placeOf(one), one.id])
  );
  return Object.fromEntries(
    Object.entries(laid).map(([id, held]) => {
      const named = held.as.slab ? (pieces.get(placeOf(held.as)) ?? id) : id;
      return [named, named === id ? held : { ...held, as: { ...held.as, id: named } }];
    })
  );
}

function roundOff(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

/** A map put by, brought up to how the table stands now, storey by storey, as {@link caughtUp} brings up the things of one. */
export function caughtUpWithTable(
  scene: MapScene,
  laid: LaidThings,
  standing: { readonly things: readonly SceneThing[]; readonly laid: LaidThings }
): MapScene {
  const ground = sceneGroundOf(scene);
  const now = { things: standing.things.filter(({ slab }) => !slab), laid: standing.laid };
  const up = caughtUp(thingsOfStoreys(scene, ground), laid, now);
  return { ...withTableThings(scene, up.things, ground), laid: up.laid };
}

/** A map with its things as a table has them, each told by the storey of it; what is of a storey the map has not stays with the topmost. */
function withTableThings(scene: MapScene, things: readonly SceneThing[], ground: GroundSurface): MapScene {
  const storeys = storeysOf(scene);
  const of = (storey: number) =>
    things
      .filter((thing) => !thing.slab && Math.min(storeys.length, thing.storey ?? 1) === storey)
      .map((thing) => liftedOffTable(thing, scene, ground));
  const upper = scene.upper?.map((storey, at) => ({ ...storey, things: of(at + 2) }));
  return { ...scene, things: of(1), ...(upper ? { upper } : {}) };
}

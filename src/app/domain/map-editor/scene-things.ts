import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import { sameList } from '@axe/core/util/same-list';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import {
  type KnownBlocksPlan,
  sanitizeFunctionSpec,
  type TerrainBlock,
  type TerrainPaintSpec,
} from '@axe/domain/tabletop/function-paint';
import { blockOrigin } from '@axe/domain/tabletop/map-grid';
import { paintedBlockFootprintOf } from '@axe/domain/tabletop/painted-block-footprint';
import {
  type FloorCut,
  storeyFloorOf,
  type StoreyFloorPiece,
  storeyOf,
  storeyStairOf,
  storeyStepTold,
  storeyTold,
} from '@axe/domain/tabletop/storeys/storey-tag';

/**
 * What a thing set down on a map is, apart from where it stands: everything a block of the table is,
 * its height, its model and what it does to a piece among them.
 */
export type ThingLook = Omit<TerrainPaintSpec, 'placement' | 'altitude' | 'storey'>;

/**
 * One thing set down on a map, picked and moved by itself: a tree, a table, a stretch of wall.
 *
 * It is told in cells of the board rather than in pixels, so that a map keeps its things where they
 * are on a board whose cells are of another size. A thing is never changed once made: a change makes
 * another in its place, so that every step of the history can hold the same ones.
 */
export interface SceneThing {
  readonly id: string;
  /** Its middle, in cells from the top left corner of the board. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
  /** How far it is turned about its middle, in degrees clockwise. */
  readonly turn: number;
  /** How high over the floor its foot is, in cells. */
  readonly lift: number;
  readonly look: ThingLook;
  /** The wall of the table it is put on, for one that does not stand on the floor. */
  readonly surface?: string;
  /** What the things moved together with it share. */
  readonly group?: string;
  /** Whether it is held where it stands while the map is made: picked, but neither moved, turned nor taken away. */
  readonly pinned?: true;
  /** Whether it came as its room was fitted out, and goes again as the room is fitted out anew. */
  readonly fitting?: true;
  /** Whether it is a step of a stair, which the floor over it is left open for. */
  readonly step?: true;
  /**
   * Which storey it is of, for one told as the table holds it (see `stoodOnTable`); a thing kept by a storey says none.
   */
  readonly storey?: number;
  /** What it is as a piece of the floor of a storey, which the table alone holds as a thing. */
  readonly slab?: StoreyFloorPiece;
}

/** A thing as it was when it was last read from the table or laid on it, and the block it is there. */
export interface LaidThing {
  readonly identifier: string;
  readonly as: SceneThing;
}

/** The blocks of the table a map answers for, by the thing each was read as or laid from. */
export type LaidThings = Readonly<Record<string, LaidThing>>;

/** What has to be done to the table for the things of a map to stand on it. */
export interface ThingsPlan extends KnownBlocksPlan {
  readonly add: readonly { readonly key: string; readonly thing: SceneThing; readonly block: TerrainBlock }[];
  readonly change: readonly {
    readonly thing: SceneThing;
    readonly identifier: string;
    readonly block: TerrainBlock;
  }[];
  /** The things found standing on the table already, though the map did not know which block each is. */
  readonly found: readonly { readonly thing: SceneThing; readonly identifier: string }[];
}

/** How finely two places are told apart, in table pixels or in cells. */
const TOLD_APART = 100;

/** A number carried to cells and back without the hair it comes out off by, which would keep a block off its cells. */
function trued(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** What two values that are the same are both written as, however the parts of either are ordered. */
function written(value: unknown): string {
  return JSON.stringify(value, (_, part: unknown) => {
    if (typeof part === 'number') return Math.round(trued(part * TOLD_APART)) / TOLD_APART;
    const held = record(part);
    return held ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : 1))) : part;
  });
}

/**
 * What a model is told apart by: a map tells a bundled one by its name, and a block of the table by the file the room
 * holds it as.
 */
function modelTold(model: string): string {
  return bundledMapModelName(model) ?? model;
}

/** What a block is known by where the block it is on the table is not known: where it stands and how it looks. */
function likenessOf({ col, row, width, height, surface, spec }: TerrainBlock): string {
  const storey = storeyStairOf(spec) === null ? spec.storey : storeyTold(storeyOf(spec));
  return written([col, row, width, height, surface ?? '', { ...spec, storey, model: modelTold(spec.model) }]);
}

/** Whether two things would be the same block of the table, whatever each is grouped with. */
function sameOnTable(a: SceneThing, b: SceneThing): boolean {
  if (a === b) return true;
  const told = ({ x, y, width, depth, turn, lift, surface, storey, slab, look }: SceneThing) =>
    written([
      ...[x, y, width, depth, turn, lift, surface ?? '', storey ?? 0, slab ?? null],
      { ...look, model: modelTold(look.model) },
    ]);
  return told(a) === told(b);
}

/** Whether two lots of things stand and look alike, one for one, whichever each of them is and whatever it goes along with. */
export function standAlike(some: readonly SceneThing[], others: readonly SceneThing[]): boolean {
  if (some.length !== others.length) return false;
  const told = (things: readonly SceneThing[]) =>
    things.map(({ id: _id, group: _group, ...thing }) => written(thing)).sort();
  return sameList(told(some), told(others));
}

/** Whether the table has a thing as it is now, by which block it was last laid as. */
export function isAsLaid(thing: SceneThing, laid: LaidThings | undefined): boolean {
  const was = laid?.[thing.id];
  return was !== undefined && sameOnTable(was.as, thing);
}

/** The thing a block of the table is read as. */
export function thingOfBlock(block: TerrainBlock, grid: CellGrid, id: string): SceneThing {
  const { placement, altitude, storey: _storey, ...look } = block.spec;
  const [slab, stair] = [storeyFloorOf(block.spec), storeyStairOf(block.spec)];
  const corner = placement ?? blockOrigin({ x: block.col, y: block.row, w: block.width, h: block.height }, grid);
  const width = placement ? placement.width : block.width;
  const depth = placement ? placement.depth : block.height;
  return {
    id,
    x: corner.x / grid.sizePx + width / 2,
    y: corner.y / grid.sizePx + depth / 2,
    width,
    depth,
    turn: placement?.rotate ?? 0,
    lift: altitude / grid.sizePx,
    look,
    ...(storeyOf(block.spec) > 1 ? { storey: storeyOf(block.spec) } : {}),
    ...(slab ? { slab } : {}),
    ...(stair === null ? {} : { step: true, group: stair }),
    ...(block.surface ? { surface: block.surface } : {}),
  };
}

/**
 * The block a thing is laid on the table as, or null for one that stands off the board. A model
 * bundled with the app is named in a map, and is laid by the identifier the room holds it under,
 * which `modelOf` turns its name into.
 */
export function blockOfThing(
  thing: SceneThing,
  grid: CellGrid,
  modelOf: (model: string) => string = (model) => model
): TerrainBlock | null {
  const location = {
    x: trued((thing.x - thing.width / 2) * grid.sizePx),
    y: trued((thing.y - thing.depth / 2) * grid.sizePx),
  };
  const stood = paintedBlockFootprintOf({ location, rotate: thing.turn }, thing.width, thing.depth, grid);
  if (!stood) return null;
  return {
    ...stood.rect,
    spec: {
      ...thing.look,
      model: modelOf(thing.look.model),
      altitude: trued(thing.lift * grid.sizePx),
      storey: thing.step
        ? storeyStepTold(thing.storey ?? 1, thing.group ?? thing.id)
        : storeyTold(thing.storey ?? 1, thing.slab),
      placement: stood.placement,
    },
    ...(thing.surface ? { surface: thing.surface } : {}),
  };
}

/** The things the blocks of a table are read as, and which block each of them is. */
export function thingsOfBlocks(
  blocks: readonly TerrainBlock[],
  grid: CellGrid,
  idOf: () => string
): { things: SceneThing[]; laid: LaidThings } {
  const things: SceneThing[] = [];
  const laid: Record<string, LaidThing> = {};
  for (const block of blocks) {
    const thing = thingOfBlock(block, grid, idOf());
    things.push(thing);
    if (block.identifier) laid[thing.id] = { identifier: block.identifier, as: thing };
  }
  return { things, laid };
}

/**
 * What would make the table hold the things of a map.
 *
 * Only what was changed in the map since it was last read or laid is written: a door opened on the
 * table meanwhile stays open, and a thing nobody touched keeps the very block it is. A block is taken
 * away only where the map answered for it and no longer holds the thing it was. One the map never knew
 * is left alone, unless a thing of the map is found to be it, standing there just so, as where a map
 * kept in a file is laid again on the table it was made for.
 */
export function planThings(
  things: readonly SceneThing[],
  laid: LaidThings,
  blocks: readonly TerrainBlock[],
  grid: CellGrid,
  modelOf?: (model: string) => string
): ThingsPlan {
  const onTable = new Set(blocks.flatMap(({ identifier }) => (identifier ? [identifier] : [])));
  const known = new Set(Object.values(laid).map(({ identifier }) => identifier));
  const strangers = new Map<string, string[]>();
  for (const block of blocks) {
    if (!block.identifier || known.has(block.identifier)) continue;
    const alike = likenessOf(block);
    strangers.set(alike, [...(strangers.get(alike) ?? []), block.identifier]);
  }

  const add: ThingsPlan['add'][number][] = [];
  const change: ThingsPlan['change'][number][] = [];
  const found: ThingsPlan['found'][number][] = [];
  const kept = new Set<string>();
  for (const thing of things) {
    const was = laid[thing.id];
    const standing = was !== undefined && onTable.has(was.identifier);
    if (standing) kept.add(was.identifier);
    if (standing && sameOnTable(was.as, thing)) continue;
    const block = blockOfThing(thing, grid, modelOf);
    if (!block) {
      if (standing) kept.delete(was.identifier);
      continue;
    }
    if (standing) {
      change.push({ thing, identifier: was.identifier, block });
      continue;
    }
    const identifier = strangers.get(likenessOf(block))?.shift();
    if (identifier) found.push({ thing, identifier });
    else add.push({ key: thing.id, thing, block });
  }
  return { add, change, found, remove: [...known].filter((one) => onTable.has(one) && !kept.has(one)) };
}

/**
 * Which blocks a map answers for once a plan of its things is laid, `made` naming the block each
 * thing added was made as.
 */
export function laidByPlan(
  things: readonly SceneThing[],
  laid: LaidThings,
  plan: ThingsPlan,
  made: ReadonlyMap<string, string>
): LaidThings {
  const now: Record<string, LaidThing> = {};
  const gone = new Set(plan.remove);
  for (const { id } of things) if (laid[id] && !gone.has(laid[id].identifier)) now[id] = laid[id];
  for (const { thing, identifier } of [...plan.change, ...plan.found]) now[thing.id] = { identifier, as: thing };
  for (const { thing } of plan.add) {
    const identifier = made.get(thing.id);
    if (identifier) now[thing.id] = { identifier, as: thing };
    else delete now[thing.id];
  }
  return now;
}

/**
 * How many things of a map the table does not have as they are now, counting those taken off the map that
 * stand there yet. One standing off a board of hexes, which can hold it nowhere, is not waited for.
 */
export function thingsWaiting(
  things: readonly SceneThing[],
  laid: LaidThings,
  grid: CellGrid,
  stands: (identifier: string) => boolean
): number {
  const ids = new Set(things.map(({ id }) => id));
  const changed = things.filter((thing) => {
    const was = laid[thing.id];
    const standing = was !== undefined && stands(was.identifier);
    return !(standing && sameOnTable(was.as, thing)) && (standing || blockOfThing(thing, grid) !== null);
  });
  const gone = Object.entries(laid).filter(([id, { identifier }]) => !ids.has(id) && stands(identifier));
  return changed.length + gone.length;
}

/**
 * Which blocks a map answers for on a table read again since, as from a saved room, where every block goes by
 * another identifier: one still standing is the block it was, and any other is known by standing where the
 * thing was laid and looking as it did. A thing whose block is nowhere to be found is answered for no longer.
 */
export function laidFoundAgain(laid: LaidThings, blocks: readonly TerrainBlock[], grid: CellGrid): LaidThings {
  const onTable = new Set(blocks.map(({ identifier }) => identifier));
  const known = new Set(Object.values(laid).map(({ identifier }) => identifier));
  const strangers = new Map<string, string[]>();
  for (const block of blocks) {
    if (!block.identifier || known.has(block.identifier)) continue;
    const likeness = likenessOf(block);
    strangers.set(likeness, [...(strangers.get(likeness) ?? []), block.identifier]);
  }
  const found: Record<string, LaidThing> = {};
  for (const [id, was] of Object.entries(laid)) {
    const block = onTable.has(was.identifier) ? null : blockOfThing(was.as, grid);
    const identifier = block ? strangers.get(likenessOf(block))?.shift() : was.identifier;
    if (identifier && onTable.has(identifier)) found[id] = { ...was, identifier };
  }
  return found;
}

/** What a thing has as its map has it, whatever the block it is on the table tells. */
function ownOf({ group, pinned, fitting, step }: SceneThing): Partial<SceneThing> {
  return {
    ...(group ? { group } : {}),
    ...(pinned ? { pinned } : {}),
    ...(fitting ? { fitting } : {}),
    ...(step ? { step } : {}),
  };
}

/**
 * The things of a map put by, brought up to how the table stands now, `standing` being those it is read as.
 *
 * What nobody changed in the map is as it stands on the table by now, or gone where it is gone from there,
 * and what came to the table since comes into the map. What was changed in the map stays as it was changed.
 */
export function caughtUp(
  things: readonly SceneThing[],
  laid: LaidThings,
  standing: { readonly things: readonly SceneThing[]; readonly laid: LaidThings }
): { things: SceneThing[]; laid: LaidThings } {
  const now = new Map(Object.values(standing.laid).map(({ identifier, as }) => [identifier, as]));
  const ids = new Set(things.map(({ id }) => id));
  const known = new Set(Object.values(laid).map(({ identifier }) => identifier));
  const kept: SceneThing[] = [];
  const answered: Record<string, LaidThing> = {};
  for (const thing of things) {
    const was = laid[thing.id];
    const stands = was && now.get(was.identifier);
    const touched = !was || !sameOnTable(was.as, thing);
    if (!stands) {
      if (touched) kept.push(thing);
      continue;
    }
    const { group: _group, step: _step, ...stood } = stands;
    const as: SceneThing = { ...stood, id: thing.id, ...ownOf(thing) };
    answered[thing.id] = { identifier: was.identifier, as };
    kept.push(touched ? thing : as);
  }
  for (const [id, { identifier }] of Object.entries(laid)) {
    const stands = now.get(identifier);
    if (stands && !ids.has(id)) answered[id] = { identifier, as: { ...stands, id } };
  }
  for (const thing of standing.things) {
    const block = standing.laid[thing.id];
    if (!block || known.has(block.identifier)) continue;
    kept.push(thing);
    answered[thing.id] = block;
  }
  return { things: kept, laid: answered };
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** The furthest off the board a thing read from a file may stand, and the largest it may be, in cells. */
const FARTHEST = 1000;

function numberIn(held: Record<string, unknown>, key: string, fallback: number, least: number): number {
  const value = held[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(FARTHEST, Math.max(least, value));
}

/** Reads one thing from loose saved data, or null for what is none: every part missing takes its default. */
export function sanitizeThing(value: unknown): SceneThing | null {
  const held = record(value);
  if (!held || typeof held['id'] !== 'string' || !held['id']) return null;
  if (typeof held['x'] !== 'number' || typeof held['y'] !== 'number') return null;
  const {
    placement: _placement,
    altitude: _altitude,
    storey: _storey,
    ...look
  } = sanitizeFunctionSpec({ terrain: held['look'] }).terrain;
  return {
    id: held['id'],
    x: numberIn(held, 'x', 0, -FARTHEST),
    y: numberIn(held, 'y', 0, -FARTHEST),
    width: numberIn(held, 'width', 1, 0),
    depth: numberIn(held, 'depth', 1, 0),
    turn: numberIn(held, 'turn', 0, -FARTHEST),
    lift: numberIn(held, 'lift', 0, -FARTHEST),
    look,
    ...(typeof held['surface'] === 'string' && held['surface'] ? { surface: held['surface'] } : {}),
    ...(typeof held['group'] === 'string' && held['group'] ? { group: held['group'] } : {}),
    ...(held['pinned'] === true ? { pinned: true } : {}),
    ...(held['fitting'] === true ? { fitting: true } : {}),
    ...(held['step'] === true ? { step: true } : {}),
    ...(typeof held['storey'] === 'number' && held['storey'] > 1
      ? { storey: storeyOf({ storey: `${held['storey']}` }) }
      : {}),
    ...slabIn(held['slab']),
  };
}

/** Reads which map's floor a thing is a piece of; nothing for a thing that is none. */
function slabIn(value: unknown): Pick<SceneThing, 'slab'> {
  const { cols, rows, cut } = record(value) ?? {};
  if (typeof cols !== 'number' || typeof rows !== 'number') return {};
  // Read as the table would read it, which takes nothing for a cut that is none.
  const corners = Array.isArray(cut) ? cut.map((corner) => record(corner) ?? {}) : [];
  const isCut = corners.length > 2 && corners.every(({ x, y }) => typeof x === 'number' && typeof y === 'number');
  const told = storeyTold(2, { cols, rows, ...(isCut ? { cut: corners as unknown as FloorCut } : {}) });
  const slab = storeyFloorOf({ storey: told });
  return slab ? { slab } : {};
}

/** Reads the things of a saved map, leaving out what is none and any whose id is taken already. */
export function sanitizeThings(value: unknown): SceneThing[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const byId = new Map<string, SceneThing>();
  for (const raw of value) {
    const thing = sanitizeThing(raw);
    if (thing && !byId.has(thing.id)) byId.set(thing.id, thing);
  }
  return byId.size > 0 ? [...byId.values()] : undefined;
}

/**
 * Which blocks a map answers for, as it is written in a file: the identifier alone for a thing that
 * is as it was laid, and with what it was laid as for one changed or taken away since.
 */
export function writeLaid(things: readonly SceneThing[], laid: LaidThings): Record<string, string | LaidThing> {
  const byId = new Map(things.map((thing) => [thing.id, thing]));
  return Object.fromEntries(
    Object.entries(laid).map(([id, held]) => [id, byId.get(id) === held.as ? held.identifier : held])
  );
}

/** Reads back which blocks a saved map answers for, as {@link writeLaid} wrote it. */
export function sanitizeLaid(value: unknown, things: readonly SceneThing[]): LaidThings | undefined {
  const held = record(value);
  if (!held) return undefined;
  const byId = new Map(things.map((thing) => [thing.id, thing]));
  const laid: Record<string, LaidThing> = {};
  for (const [id, raw] of Object.entries(held)) {
    const told = record(raw);
    const identifier = typeof raw === 'string' ? raw : told?.['identifier'];
    const as = typeof raw === 'string' ? byId.get(id) : sanitizeThing(told?.['as']);
    if (typeof identifier === 'string' && identifier && as) laid[id] = { identifier, as };
  }
  return Object.keys(laid).length > 0 ? laid : undefined;
}

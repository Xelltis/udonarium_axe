import { Injectable } from '@angular/core';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { clamp } from '@axe/core/util/clamp';
import { ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import { parseCellKey } from '@axe/domain/tabletop/cell-key';
import { cellKeyOf, CellRect } from '@axe/domain/tabletop/cell-rectangles';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellColRow, CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import {
  AmbienceBlock,
  ambienceLaid,
  AmbiencePaintSpec,
  blockKey,
  BlockPlacement,
  FunctionPaintPlan,
  KnownBlocksPlan,
  MaskBlock,
  MaskPaintSpec,
  MoveCostPaintSpec,
  NO_FACE_IMAGES,
  TERRAIN_FACE_KEYS,
  TerrainBlock,
  TerrainPaintSpec,
  TriggerPaintSpec,
  waterDepthOf,
  waterDirtOf,
  waterFlowDirectionOf,
  waterFlowSpeedOf,
  waterIceOf,
  waterLeavesOf,
  waterTurbidityOf,
} from '@axe/domain/tabletop/function-paint';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { ensureGroundFieldOn, groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { blockOrigin as gridBlockOrigin } from '@axe/domain/tabletop/map-grid';
import { ensureMoveBlockMapOn, moveBlockMapOn } from '@axe/domain/tabletop/move/move-block-map';
import { encodeTerrainPassage, terrainPassageOf } from '@axe/domain/tabletop/move/terrain-passage';
import { paintedBlockFootprintOf } from '@axe/domain/tabletop/painted-block-footprint';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { moveCostsOn, TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';
import { surfaceKeyOf } from '@axe/domain/tabletop/table-surface';
import { TableTrigger, triggersOn } from '@axe/domain/tabletop/table-trigger';
import { Terrain, TERRAIN_FACES } from '@axe/domain/tabletop/terrain';
import { encodeSlopeSides, parseSlopeSides } from '@axe/domain/tabletop/terrain-slope';
import { readTileCells } from '@axe/domain/tabletop/terrain-tile';
import { isPressMoment } from '@axe/domain/tabletop/trigger-event';

/**
 * What hangs under a table, together with what the master has put out of sight on it.
 *
 * A block put out of sight is still part of the map: an editor that could not see it would lay it
 * again, in plain view, the next time the painting was put on the table, and would never take it
 * away when the painting stopped holding it.
 */
function laidOn(table: GameTable): readonly ObjectNode[] {
  const stash = stashOf(table);
  return stash ? [...table.children, ...stash.children] : table.children;
}

function terrainsOn(table: GameTable): Terrain[] {
  return laidOn(table).filter((child): child is Terrain => child instanceof Terrain);
}

function masksOn(table: GameTable): GameTableMask[] {
  return laidOn(table).filter((child): child is GameTableMask => child instanceof GameTableMask);
}

/** Builds one block of terrain wearing everything the block carries. */
function layTerrainBlock(
  spec: TerrainPaintSpec,
  width: number,
  depth: number,
  placed: BlockPlacement | null,
  gridSize: number
): Terrain {
  const terrain = Terrain.create(
    spec.name,
    placed ? placed.width : width,
    placed ? placed.depth : depth,
    Math.max(0, spec.height),
    spec.images.wall,
    spec.images.floor
  );
  // The height a block was built at is its altitude; posZ is whatever it later came to rest
  // on, which gravity writes and would overwrite a height kept there.
  terrain.altitude = gridSize > 0 ? spec.altitude / gridSize : 0;
  terrain.rotate = placed ? placed.rotate : 0;
  if (spec.imageIdentifier.length > 0) terrain.setFaceImage('imageIdentifier', spec.imageIdentifier);
  for (const face of TERRAIN_FACES) {
    const held = spec.images[face];
    if (held.length > 0) terrain.setFaceImage(face, held);
  }
  wearSettings(terrain, spec);
  return terrain;
}

/**
 * Makes a block standing on the table the one it is to be, where it hangs: what is hidden in it, what
 * pressing it does and what is written on it all stay with it. Only its height over the floor is left
 * as gravity keeps it, unless that was changed.
 */
function changeTerrainBlock(terrain: Terrain, block: TerrainBlock, grid: CellGrid): void {
  const { spec } = block;
  const placed = spec.placement;
  const was = terrainSpecOf(terrain, null, grid.sizePx);
  terrain.name = spec.name;
  terrain.width = placed ? placed.width : block.width;
  terrain.depth = placed ? placed.depth : block.height;
  terrain.height = Math.max(0, spec.height);
  terrain.rotate = placed ? placed.rotate : 0;
  if (Math.abs(was.altitude - spec.altitude) > LIFT_SLACK_PX) {
    terrain.altitude = spec.altitude / grid.sizePx;
    terrain.posZ = 0;
  }
  if (was.imageIdentifier !== spec.imageIdentifier) terrain.setFaceImage('imageIdentifier', spec.imageIdentifier);
  for (const face of TERRAIN_FACE_KEYS) {
    if (was.images[face] !== spec.images[face]) terrain.setFaceImage(face, spec.images[face]);
  }
  wearSettings(terrain, spec);
  const { x, y } = blockOrigin(placed, block, grid);
  const { surface: _surface, ...place } = terrain.location;
  terrain.location = { ...place, x, y, ...(block.surface ? { surface: block.surface } : {}) };
}

/** How far a block's height over the floor may be off and still be the same, as numbers carried to cells and back are. */
const LIFT_SLACK_PX = 0.01;

/** Sets everything about a block that is neither its size and place nor its pictures. */
function wearSettings(terrain: Terrain, spec: TerrainPaintSpec): void {
  terrain.mode = spec.mode;
  terrain.blocksSight = spec.blocksSight;
  terrain.blocksLight = spec.blocksLight;
  terrain.blocksClimb = spec.blocksClimb;
  terrain.passage = encodeTerrainPassage(spec.passage);
  terrain.isTiledTexture = spec.tiledTexture;
  terrain.tileCellsWide = readTileCells(spec.tileCellsWide);
  terrain.tileCellsHigh = readTileCells(spec.tileCellsHigh);
  terrain.isGrid = spec.showsGrid;
  terrain.isDropShadow = spec.dropShadow;
  terrain.isSurfaceShading = spec.surfaceShading;
  terrain.isLocked = spec.locked;
  terrain.isAltitudeIndicate = spec.showsAltitude;
  terrain.setDoor(spec.doorStyle, spec.doorOpen);
  terrain.doorMirrored = spec.doorMirrored;
  terrain.isDoorLocked = spec.doorLocked;
  // The sides come first, so a brush saved before there were any still tips the block the one
  // way it knew.
  const slopeSides = parseSlopeSides(spec.slopeSides, spec.slopeDirection);
  terrain.slopeSides = spec.slope ? slopeSides : [];
  // A brush that names no side the block still has keeps its slope on all the same, which is
  // read as running down to the south wherever the block is drawn.
  terrain.isSlope = spec.slope;
  terrain.lightEnabled = spec.light.enabled;
  terrain.lightPreset = spec.light.preset;
  terrain.lightBrightRadius = spec.light.brightRadius;
  terrain.lightDimRadius = spec.light.dimRadius;
  terrain.lightColor = spec.light.color;
  terrain.lightAngle = spec.light.angle;
  terrain.lightDirection = spec.light.direction;
  terrain.lightPitch = spec.light.pitch;
  terrain.lightAnimation = spec.light.animation;
  terrain.modelIdentifier = spec.model;
  terrain.modelScale = spec.modelScale;
  terrain.modelTurn = spec.modelTurn;
  terrain.modelIdle = spec.modelIdle;
  terrain.modelWalk = spec.modelWalk;
  terrain.modelLook = spec.modelLook;
  terrain.modelMotions = spec.modelMotions;
  terrain.modelFace = spec.modelFace;
  terrain.wallLook = spec.wallLook;
  terrain.paintedObject = spec.paintedObject ? '1' : '';
  terrain.storey = spec.storey;
}

/**
 * The exact placement a block is to wear, where this is the very cell it was read from.
 *
 * A placement belongs to one block standing on one cell, but it is carried on the spec, and a
 * spec is what tells one painted layer from another. Handed on as it stands, every cell painted
 * into the layer an imported wall made would take that wall's own position, stacking the new
 * cells on top of it and leaving nothing at all where the brush went.
 */
function placementFor(
  spec: { placement: BlockPlacement | null },
  rect: CellRect,
  grid: CellGrid
): BlockPlacement | null {
  const placed = spec.placement;
  if (!placed) return null;
  const stood = paintedBlockFootprintOf(
    { location: { x: placed.x, y: placed.y }, rotate: placed.rotate },
    placed.width,
    placed.depth,
    grid
  );
  if (!stood) return null;
  return stood.rect.col === rect.col && stood.rect.row === rect.row ? placed : null;
}

/** Where a block goes: exactly where it was, or the corner of the cell the brush painted. */
function blockOrigin(placed: BlockPlacement | null, rect: CellRect, grid: CellGrid) {
  if (placed) return { name: 'table', x: placed.x, y: placed.y };
  const corner = gridBlockOrigin({ x: rect.col, y: rect.row, w: rect.width, h: rect.height }, grid);
  return { name: 'table', x: corner.x, y: corner.y };
}

/** A mask counts its opacity out of this, so the fraction it shows is the current value over it. */
const MASK_OPACITY_FULL = 100;

function setMaskOpacity(mask: GameTableMask, fraction: number): void {
  const element = mask.commonDataElement?.getFirstElementByName('opacity');
  if (!element) return;
  element.currentValue = Math.round(clamp(fraction, 0, 1) * MASK_OPACITY_FULL);
}

/** The cells a table is closed on, in the editor's own way of naming them. */
export function blockedCellKeysOn(table: GameTable, grid: CellGrid): string[] {
  const map = moveBlockMapOn(table);
  if (!map) return [];
  const bits = map.read(grid);
  const keys: string[] = [];
  for (let index = 0; index < grid.cols * grid.rows; index++) {
    if (!bits.get(index)) continue;
    const { col, row } = cellColRow(grid, index);
    keys.push(cellKeyOf(col, row));
  }
  return keys;
}

/**
 * Everything one terrain is, read off the terrain itself.
 *
 * All of it, so that laying the block back down returns what was there rather than an
 * upright rectangle wearing its colours.
 */
export function terrainSpecOf(terrain: Terrain, placement: BlockPlacement | null, gridSize: number): TerrainPaintSpec {
  const images = { ...NO_FACE_IMAGES };
  for (const face of TERRAIN_FACE_KEYS) images[face] = terrain.faceImageIdentifier(face);
  return {
    name: terrain.name,
    imageIdentifier: terrain.faceImageIdentifier('imageIdentifier'),
    altitude: terrain.altitude * gridSize + terrain.posZ,
    storey: terrain.storey,
    showsAltitude: terrain.isAltitudeIndicate,
    height: terrain.height,
    mode: terrain.mode,
    blocksSight: terrain.blocksSight,
    blocksLight: terrain.blocksLight,
    blocksClimb: terrain.blocksClimb,
    passage: terrainPassageOf(terrain),
    tiledTexture: terrain.isTiledTexture,
    tileCellsWide: readTileCells(terrain.tileCellsWide),
    tileCellsHigh: readTileCells(terrain.tileCellsHigh),
    showsGrid: terrain.isGrid,
    dropShadow: terrain.isDropShadow,
    surfaceShading: terrain.isSurfaceShading,
    locked: terrain.isLocked,
    doorStyle: terrain.doorStyle,
    doorOpen: terrain.isDoorOpen,
    doorMirrored: terrain.doorMirrored,
    doorLocked: terrain.isDoorLocked,
    slope: terrain.isSlope,
    slopeDirection: terrain.slopeDirection,
    slopeSides: encodeSlopeSides(terrain.slopeSides),
    light: {
      enabled: terrain.lightEnabled,
      preset: terrain.lightPreset,
      brightRadius: terrain.lightBrightRadius,
      dimRadius: terrain.lightDimRadius,
      color: terrain.lightColor,
      angle: terrain.lightAngle,
      direction: terrain.lightDirection,
      pitch: terrain.lightPitch,
      animation: terrain.lightAnimation,
    },
    images,
    model: `${terrain.modelIdentifier ?? ''}`,
    modelScale: `${terrain.modelScale ?? ''}`,
    modelTurn: `${terrain.modelTurn ?? ''}`,
    modelIdle: `${terrain.modelIdle ?? ''}`,
    modelWalk: `${terrain.modelWalk ?? ''}`,
    modelLook: `${terrain.modelLook ?? ''}`,
    modelMotions: `${terrain.modelMotions ?? ''}`,
    modelFace: `${terrain.modelFace ?? ''}`,
    wallLook: `${terrain.wallLook ?? ''}`,
    paintedObject: terrain.paintedObject === '1',
    placement,
  };
}

/** What a mask is painted as, so the map editor can tell one mask from another and lay it down again as it was. */
export function maskSpecOf(mask: GameTableMask, placement: BlockPlacement | null): MaskPaintSpec {
  return {
    name: mask.name,
    // What the mask is filled with, which is what a reader would call its colour.
    color: mask.bgcolor,
    opacity: mask.opacity,
    altitude: mask.posZ,
    locked: mask.isLock,
    showsLockMark: mask.dispLockMark,
    owner: mask.owner,
    scratchedGrids: mask.scratchedGrids,
    scratchingGrids: mask.scratchingGrids,
    preview: mask.isPreview,
    placement,
  };
}

/**
 * Writes pressed ground down as a trap already spent, for the versions that have never heard of
 * pressing.
 *
 * Such a version reads the moment it does not know as the end of a walk, and would spring the
 * ground under every piece that stopped on it. Spent, it has nothing left to spring. This version
 * asks the ground's own switch instead.
 */
export function guardPressedGround(trigger: TableTrigger): void {
  trigger.once = true;
  trigger.repeat = 'once';
  trigger.spent = true;
}

/** What one piece of trigger ground looks like to the editor, which is everything but its state. */
function triggerSpecOf(trigger: TableTrigger): TriggerPaintSpec {
  return {
    name: trigger.name,
    moment: trigger.firesOn,
    targets: trigger.catches,
    once: trigger.once,
    // The written answer rather than the resolved one: ground painted before there was a finer
    // answer carries none, and reading one back would make it look like a different painting.
    repeat: trigger.repeat,
    open: trigger.open,
    shownTo: trigger.shownTo,
    reveals: trigger.reveals,
    say: trigger.say,
    ailment: trigger.ailment,
    ailmentRounds: trigger.ailmentRounds,
    check: trigger.check,
    checkTarget: trigger.checkTarget,
    checkRoll: trigger.checkRoll,
    passAmount: trigger.passAmount,
    silent: trigger.silent,
    color: trigger.color,
    element: trigger.element,
    amount: trigger.amount,
    effect: trigger.effect,
    sound: trigger.sound,
    cutIn: trigger.cutIn,
    warps: trigger.warps,
    warpCol: trigger.warpCol,
    warpRow: trigger.warpRow,
    warpTable: trigger.warpTable,
    warpHeight: trigger.warpHeight,
    tookSay: trigger.tookSay,
    rules: trigger.rules,
    storey: trigger.storey,
    ...(trigger.pressSwitch ? { once: false, repeat: '', press: trigger.pressSwitch.definition } : { press: '' }),
  };
}

/**
 * Whether a look over the ground is the editor's to take away again.
 *
 * The editor lays its looks nameless, and everything else that lays one - the table's own menu,
 * the map generator - names it after what it is. So a named look is somebody else's: it is left
 * where it was put, and is not counted against what the dangerous-ground brush has painted.
 */
function isEditorsOwnLook(area: TableAmbience): boolean {
  return area.name.trim().length < 1;
}

/**
 * The cells a look over the ground covers, or null for one standing off them. On hexes it is told from the cell its
 * corner is at the middle of, as it was laid by, however many it reaches over.
 */
function lookRectOf(area: TableAmbience, grid: CellGrid): CellRect | null {
  if (!isHexGrid(grid.type)) return paintedBlockFootprintOf(area, area.width, area.height, grid)?.rect ?? null;
  const first = paintedBlockFootprintOf(area, 1, 1, grid);
  return first && { ...first.rect, width: Math.max(1, area.width), height: Math.max(1, area.height) };
}

/** What one look laid over the ground is, which is everything the editor put into it. */
function ambienceSpecOf(area: TableAmbience): AmbiencePaintSpec {
  return ambienceLaid({
    kind: area.ambienceKind,
    color: area.ambienceColor,
    density: area.ambienceDensity,
    blocksSight: area.blocksSight,
    surfaceHeight: waterDepthOf(area.surfaceHeight),
    turbidity: waterTurbidityOf(area.turbidity),
    dirt: waterDirtOf(area.dirtiness),
    leaves: waterLeavesOf(area.floatingLeaves),
    flowSpeed: waterFlowSpeedOf(area.flowSpeed),
    flowDirection: waterFlowDirectionOf(area.flowDirection),
    ice: waterIceOf(area.iceCover),
  });
}

/** What one stretch of dear ground looks like to the editor, which is all of what it is. */
function moveCostSpecOf(area: TableMoveCost): MoveCostPaintSpec {
  // Nothing on the table is dear and shut at once: the shut cells are a map of their own, and
  // what is read back from here always has a price rather than a bar.
  return { blocks: false, halves: area.halves, extraCost: area.charge, color: area.color };
}

@Injectable({ providedIn: 'root' })
export class FunctionalPaintService {
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }

  /**
   * Lays what was painted on the table, making and unmaking only the blocks the plan names. Whether it can
   * be taken back is for whoever has it done to say (`TableHistoryService`).
   *
   * Answers which block each of the things added was made as, by the key it was asked for under, or
   * null where there is no table to lay anything on.
   */
  apply(plan: FunctionPaintPlan): ReadonlyMap<string, string> | null {
    const table = this.tableSelecter.viewTable;
    if (!table) return null;
    if (table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
    const made = new Map<string, string>();
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);

    GameObject.batch(() => {
      this.closeCells(table, grid, plan.blocked);
      this.layTerrain(table, grid, plan);
      this.layThings(table, grid, plan, made);
      this.layMasks(table, grid, plan);
      this.layTriggers(table, plan);
      this.layMoveCosts(table, plan);
      this.layAmbiences(table, grid, plan);
      this.layGround(table, plan);
    });
    return made;
  }

  /**
   * Sets things down on the table in view, and takes others off it, with the rest of it left as it is. Answers which
   * block each was made as, by the key it was asked for under, or null where there is no table to set them down on.
   */
  setDown(things: KnownBlocksPlan): ReadonlyMap<string, string> | null {
    const table = this.tableSelecter.viewTable;
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;
    const made = new Map<string, string>();
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    GameObject.batch(() => this.layThings(table, grid, { things }, made));
    return made;
  }

  /** Builds, changes and takes away the things set down one by one, each known by its block. */
  private layThings(
    table: GameTable,
    grid: CellGrid,
    plan: Pick<FunctionPaintPlan, 'things'>,
    made: Map<string, string>
  ): void {
    const { things } = plan;
    if (!things) return;
    const standing = new Map(terrainsOn(table).map((terrain) => [terrain.identifier, terrain]));
    for (const identifier of things.remove) standing.get(identifier)?.destroy();
    for (const { identifier, block } of things.change) {
      const terrain = standing.get(identifier);
      if (terrain) changeTerrainBlock(terrain, block, grid);
    }
    for (const { key, block } of things.add) {
      const placed = block.spec.placement;
      const terrain = layTerrainBlock(block.spec, block.width, block.height, placed, table.gridSize);
      terrain.location = { ...blockOrigin(placed, block, grid), ...(block.surface ? { surface: block.surface } : {}) };
      table.appendChild(terrain);
      made.set(key, terrain.identifier);
    }
  }

  /** Writes the chunks of the raised ground the plan names, each in place of the one kept there. */
  private layGround(table: GameTable, plan: FunctionPaintPlan): void {
    const chunks = plan.ground ?? [];
    if (chunks.length < 1) return;
    const field = ensureGroundFieldOn(table);
    for (const chunk of chunks) field.writeChunk(chunk);
  }

  private closeCells(table: GameTable, grid: CellGrid, blocked: readonly string[]): void {
    const bits = new CellBits(grid.cols * grid.rows);
    for (const key of blocked) {
      const cell = parseCellKey(key);
      if (!cell) continue;
      const index = cellIndexOf(grid, cell.col, cell.row);
      if (index >= 0) bits.set(index);
    }
    if (bits.isEmpty && !moveBlockMapOn(table)) return;
    ensureMoveBlockMapOn(table).write(grid, bits);
  }

  private layTerrain(table: GameTable, grid: CellGrid, plan: FunctionPaintPlan): void {
    this.takeAway(
      terrainsOn(table).map((held) => {
        const stood = paintedBlockFootprintOf(held, held.width, held.depth, grid);
        return {
          object: held,
          key: stood ? blockKey(stood.rect, terrainSpecOf(held, stood.placement, table.gridSize)) : null,
        };
      }),
      plan.terrain.remove
    );

    for (const block of plan.terrain.add) {
      const placed = placementFor(block.spec, block, grid);
      const terrain = layTerrainBlock(block.spec, block.width, block.height, placed, table.gridSize);
      terrain.location = blockOrigin(placed, block, grid);
      table.appendChild(terrain);
    }
  }

  private layMasks(table: GameTable, grid: CellGrid, plan: FunctionPaintPlan): void {
    this.takeAway(
      masksOn(table).map((held) => {
        const stood = paintedBlockFootprintOf(held, held.width, held.height, grid);
        return { object: held, key: stood ? blockKey(stood.rect, maskSpecOf(held, stood.placement)) : null };
      }),
      plan.mask.remove
    );

    for (const block of plan.mask.add) {
      const placed = placementFor(block.spec, block, grid);
      const mask = GameTableMask.create(
        block.spec.name,
        placed ? placed.width : block.width,
        placed ? placed.depth : block.height,
        MASK_OPACITY_FULL
      );
      mask.paintColor(block.spec.color);
      setMaskOpacity(mask, block.spec.opacity);
      mask.isLock = block.spec.locked;
      mask.dispLockMark = block.spec.showsLockMark;
      mask.owner = block.spec.owner;
      mask.scratchedGrids = block.spec.scratchedGrids;
      mask.scratchingGrids = block.spec.scratchingGrids;
      mask.isPreview = block.spec.preview;
      mask.posZ = block.spec.altitude;
      mask.location = blockOrigin(placed, block, grid);
      table.appendChild(mask);
    }
  }

  /**
   * Takes away what the plan is clearing, by where it stands and by what it looks like.
   *
   * Where alone would take down the whole pile: a floor with a wall on it shares a
   * footprint with it, and only one of the two is being cleared.
   */
  private takeAway(
    held: readonly { object: { destroy(): void }; key: string | null }[],
    going: readonly (CellRect & { spec: unknown })[]
  ): void {
    const keys = new Set(going.map((block) => blockKey(block, block.spec)));
    for (const entry of held) {
      if (entry.key && keys.has(entry.key)) entry.object.destroy();
    }
  }

  /**
   * Lays the ground that goes off under a piece, which is the table's rather than the drawing's.
   *
   * A trigger already sprung stays sprung when it is painted over with the same look: the
   * blocks are told apart by where they are and what they do, and being spent is neither.
   */
  private layTriggers(table: GameTable, plan: FunctionPaintPlan): void {
    this.takeAway(
      triggersOn(table).map((held) => ({ object: held, key: blockKey(held.rect, triggerSpecOf(held)) })),
      plan.trigger.remove
    );

    for (const block of plan.trigger.add) {
      const trigger = new TableTrigger();
      trigger.col = block.col;
      trigger.row = block.row;
      trigger.width = block.width;
      trigger.height = block.height;
      trigger.name = block.spec.name;
      trigger.moment = block.spec.moment;
      trigger.targets = block.spec.targets;
      trigger.once = block.spec.once;
      trigger.repeat = block.spec.repeat;
      trigger.open = block.spec.open;
      trigger.shownTo = block.spec.shownTo;
      trigger.reveals = block.spec.reveals;
      trigger.say = block.spec.say;
      trigger.ailment = block.spec.ailment;
      trigger.ailmentRounds = block.spec.ailmentRounds;
      trigger.check = block.spec.check;
      trigger.checkTarget = block.spec.checkTarget;
      trigger.silent = block.spec.silent;
      trigger.color = block.spec.color;
      trigger.element = block.spec.element;
      trigger.amount = block.spec.amount;
      trigger.effect = block.spec.effect;
      trigger.sound = block.spec.sound;
      trigger.cutIn = block.spec.cutIn;
      trigger.checkRoll = block.spec.checkRoll;
      trigger.passAmount = block.spec.passAmount;
      trigger.warps = block.spec.warps;
      trigger.warpCol = block.spec.warpCol;
      trigger.warpRow = block.spec.warpRow;
      trigger.warpTable = block.spec.warpTable;
      trigger.warpHeight = block.spec.warpHeight;
      trigger.tookSay = block.spec.tookSay;
      trigger.rules = block.spec.rules;
      trigger.storey = block.spec.storey;
      if (isPressMoment(block.spec.moment)) guardPressedGround(trigger);
      trigger.initialize();
      table.appendChild(trigger);
      if (isPressMoment(block.spec.moment)) {
        const held = new BoardSwitch();
        held.definition = block.spec.press;
        held.initialize();
        trigger.appendChild(held);
      }
    }
  }

  /** Lays the ground that costs more to cross, which the table carries as it was painted. */
  private layMoveCosts(table: GameTable, plan: FunctionPaintPlan): void {
    this.takeAway(
      moveCostsOn(table).map((held) => ({ object: held, key: blockKey(held.rect, moveCostSpecOf(held)) })),
      plan.moveCost.remove
    );

    for (const block of plan.moveCost.add) {
      const area = new TableMoveCost();
      area.col = block.col;
      area.row = block.row;
      area.width = block.width;
      area.height = block.height;
      area.extraCost = block.spec.extraCost;
      area.halves = block.spec.halves;
      area.color = block.spec.color;
      area.initialize();
      table.appendChild(area);
    }
  }

  /**
   * Lays water and the looks that go over the ground, dangerous or not.
   *
   * Only the brushes of the editor lay these, and a scene that never picks one up asks for
   * none, so an area a master dropped on the table by hand is left exactly where they put it.
   */
  private layAmbiences(table: GameTable, grid: CellGrid, plan: FunctionPaintPlan): void {
    this.takeAway(
      table.ambiences.filter(isEditorsOwnLook).map((held) => {
        const rect = lookRectOf(held, grid);
        return { object: held, key: rect && blockKey(rect, ambienceSpecOf(held)) };
      }),
      plan.ambience.remove
    );

    for (const block of plan.ambience.add) {
      const area = TableAmbience.create('', ambienceKindOf(block.spec.kind, 'swamp'), block.width, block.height);
      area.ambienceColor = block.spec.color;
      area.ambienceDensity = block.spec.density;
      area.blocksSight = block.spec.blocksSight;
      area.surfaceHeight = block.spec.surfaceHeight;
      area.turbidity = block.spec.turbidity;
      area.dirtiness = block.spec.dirt;
      area.floatingLeaves = block.spec.leaves;
      area.flowSpeed = block.spec.flowSpeed;
      area.flowDirection = block.spec.flowDirection;
      area.iceCover = block.spec.ice;
      area.location = blockOrigin(null, block, grid);
      table.appendChild(area);
    }
  }

  /** The table the editor would be reading, or nothing where none is out. */
  snapshot(): TableSnapshot | null {
    const table = this.tableSelecter.viewTable;
    if (!table) return null;
    if (table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return null;

    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    return {
      cols: grid.cols,
      rows: grid.rows,
      cellPx: table.gridSize,
      gridType: table.gridType,
      floorImageIdentifier: table.imageIdentifier,
      blockedCells: blockedCellKeysOn(table, grid),
      terrainBlocks: terrainsOn(table)
        .map((held) => {
          const stood = paintedBlockFootprintOf(held, held.width, held.depth, grid);
          if (!stood) return null;
          const surface = surfaceKeyOf(held);
          return {
            ...stood.rect,
            spec: terrainSpecOf(held, stood.placement, table.gridSize),
            identifier: held.identifier,
            ...(surface === 'floor' ? {} : { surface }),
          };
        })
        .filter((block): block is NonNullable<typeof block> => block !== null),
      maskBlocks: masksOn(table)
        .map((held) => {
          const stood = paintedBlockFootprintOf(held, held.width, held.height, grid);
          return stood ? { ...stood.rect, spec: maskSpecOf(held, stood.placement) } : null;
        })
        .filter((block): block is MaskBlock => block !== null),
      triggerBlocks: triggersOn(table).map((held) => ({ ...held.rect, spec: triggerSpecOf(held) })),
      moveCostBlocks: moveCostsOn(table).map((held) => ({ ...held.rect, spec: moveCostSpecOf(held) })),
      ambienceBlocks: table.ambiences
        .filter(isEditorsOwnLook)
        .map((held) => {
          const rect = lookRectOf(held, grid);
          return rect && { ...rect, spec: ambienceSpecOf(held) };
        })
        .filter((block): block is AmbienceBlock => block !== null),
      groundChunks: groundFieldOn(table)?.readChunks() ?? [],
    };
  }
}

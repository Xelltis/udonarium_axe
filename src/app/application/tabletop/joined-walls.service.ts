import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { sameSet } from '@axe/core/util/same-set';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  type CellPoint,
  sameCellGrid,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { LightSource } from '@axe/domain/tabletop/light-source';
import type { Doorway } from '@axe/domain/tabletop/pick/doorway-pick';
import type { LoweredBlock } from '@axe/domain/tabletop/pick/lowered-pick';
import { type PieceModel, pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { forEachCellUnder, terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { blockFootprintOf } from '@axe/domain/tabletop/terrain-footprint';
import { standsAlone, type WallGap, wallLookOf } from '@axe/domain/tabletop/wall-look';
import {
  cellsHungOn,
  hidesWhatIsBehind,
  LOW_WALL_CELLS,
  type LowWalls,
  nearWallsOf,
  standsInFront,
  towardEyeOf,
} from '@axe/domain/tabletop/world/near-walls';
import type { TableWorldModelGap } from '@axe/domain/tabletop/world/table-models';
import type { JoinableBlock } from '@axe/domain/tabletop/world/wall-joins';

/** A block drawn as a 3D model, with the model and where it is fetched from. */
export interface ModelledTerrain {
  readonly terrain: Terrain;
  readonly model: PieceModel;
  readonly url: string;
}

/** How far a view has to be tilted, in degrees, for a wall to hide anything behind it. */
const LEAST_ASLANT_DEG = 15;

/**
 * How far inside a block's edges the middle of a cell has to stand, in table pixels, to be one of the
 * cells a block narrower than a cell stands on, and how far the middle of the block may stand from the
 * middle of those.
 */
const ON_CELLS_PX = 1;

/**
 * The walls on the table in view drawn as models made to be joined, with the doors and the arches they
 * run on into, and which of them this seat has drawn low now, for what stands behind them to be seen.
 * What is drawn and what a press lands on both read it here, so that a wall is pressed where it is seen.
 */
@Injectable({ providedIn: 'root' })
export class JoinedWallsService {
  private readonly tabletop = inject(TabletopService);
  private readonly camera = inject(TableCameraService);
  private readonly eyes = inject(TableEyeService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly vision = inject(VisionService);
  private readonly pieces = inject(TablePiecesService);
  private readonly modelFits = inject(ModelFitService);
  private readonly held = inject(HeldPlacesService);

  /**
   * The blocks this seat may see that are drawn as 3D models, each with its model and where the model
   * is fetched from: all the table's blocks are read through once here, and what is worked out of the
   * models afterwards reads these alone. Each model is followed alone (`TablePiecesService.modelUrlOf`),
   * so these are read again as one of them comes, and not as each of the other files does.
   */
  readonly modelled = computed<readonly ModelledTerrain[]>(() => {
    this.objectChange.collectionOf(Terrain.aliasName)();
    this.tabletop.currentTableMembers();
    const drawn: ModelledTerrain[] = [];
    for (const terrain of this.tabletop.terrains) {
      this.objectChange.versionOf(terrain.identifier)();
      const model = pieceModelOf(terrain);
      const url = model ? this.pieces.modelUrlOf(model.identifier) : '';
      if (model && url && !this.vision.isTerrainHiddenByFog(terrain)) drawn.push({ terrain, model, url });
    }
    return drawn;
  });

  /**
   * The walls on the table drawn as models made to be joined, and the doors and the arches they are
   * joined to, each with the cells it stands on, on the cells of the table; null where there are no
   * such walls.
   */
  readonly joined = computed<{ grid: CellGrid; blocks: readonly JoinableBlock[] } | null>(() => {
    const table = this.tabletop.currentTableMembers();
    const walls = this.modelled()
      .filter(({ url }) => this.modelFits.isJoined(url))
      .map(({ terrain }) => terrain);
    if (walls.length < 1) return null;
    const gaps = this.tabletop.terrains.filter((terrain) => {
      this.objectChange.versionOf(terrain.identifier)();
      return gapLookOf(terrain) !== null && !this.vision.isTerrainHiddenByFog(terrain);
    });
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    return { grid, blocks: joinableBlocksOf([...walls.filter((wall) => !gapLookOf(wall)), ...gaps], grid) };
  });

  /**
   * The walls drawn low for what stands behind them to be seen, with the doors among them that a piece
   * in a hand stands behind, or null for a view no wall is lowered in.
   */
  readonly low = computed<LowWalls | null>(() => {
    const toward = this.towardEye();
    const joined = toward ? this.joined() : null;
    if (!toward || !joined) return null;
    const walls = new Set<number>();
    const gaps = new Set<number>();
    const posts = new Set<number>();
    const doors = new Set<number>();
    for (const block of joined.blocks) {
      const kind = block.gap ? gaps : standsAlone(block.look) ? posts : walls;
      for (const cell of block.cells) kind.add(cell);
      if (block.gap === 'door') for (const cell of block.cells) doors.add(cell);
    }
    const { grid } = joined;
    const isShown = (cell: number) => this.vision.isCellShown(grid, cell);
    const cells = nearWallsOf(grid, walls, gaps, posts, this.standingCells(), toward, isShown);
    const carried = this.carriedCells();
    if (carried.length < 1 || doors.size < 1) return { grid, cells };
    const opened = [...nearWallsOf(grid, walls, gaps, posts, carried, toward, isShown)].filter((cell) =>
      doors.has(cell)
    );
    return opened.length > 0 ? { grid, cells, doors: new Set(opened) } : { grid, cells };
  });

  /**
   * The blocks drawn as models of their own, rather than joined into walls, that stand right in front of
   * a piece in a hand as the eye looks down aslant and are tall enough to hide it: drawn faint while it is
   * carried, for where it is put down to be seen.
   */
  readonly seenThrough = computed<ReadonlySet<string>>(
    () => {
      const carried = this.carriedCells();
      const toward = carried.length > 0 ? this.towardEye() : null;
      const through = new Set<string>();
      if (!toward) return through;
      const grid = this.board();
      for (const { terrain, url } of this.modelled()) {
        if (this.modelFits.isJoined(url) || !hidesWhatIsBehind(terrain.height)) continue;
        const box = terrainBoxOf(terrain, grid.sizePx);
        const middle = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
        const reach = Math.max(terrain.width, terrain.depth) / 2;
        if (standsInFront(grid, middle, reach, carried, toward)) through.add(terrain.identifier);
      }
      return through;
    },
    { equal: sameSet }
  );

  /** The blocks any cell of which is drawn low now, each by which of its cells are: never a door, which stands to be opened. */
  readonly lowered = computed<ReadonlyMap<string, LoweredBlock>>(() => {
    const low = this.low();
    const lowered = new Map<string, LoweredBlock>();
    if (!low || low.cells.size < 1) return lowered;
    const blocks = new Map(this.joined()?.blocks.map((block) => [block.owner, block]));
    for (const terrain of this.tabletop.terrains) {
      const block = blocks.get(terrain.identifier);
      if (!block || block.gap === 'door' || !block.cells.some((cell) => low.cells.has(cell))) continue;
      const away = block.gap === 'arch';
      if (!hidesWhatIsBehind(away ? terrain.altitude + terrain.height : terrain.height)) continue;
      lowered.set(terrain.identifier, {
        grid: low.grid,
        cells: block.cells,
        low: new Set(block.cells.filter((cell) => low.cells.has(cell))),
        away,
      });
    }
    return lowered;
  });

  /**
   * The lights hung on the part of a wall that is not drawn now, as the wall is drawn low: they go with
   * it, for they would hang in the air over what is left of it. They light the board all the same.
   */
  readonly goneLights = computed<ReadonlySet<string>>(
    () => {
      const low = new Set([...this.lowered().values()].flatMap((block) => [...block.low]));
      const gone = new Set<string>();
      if (low.size < 1) return gone;
      for (const { owner, cells } of this.hungLights()) if (cells.some((cell) => low.has(cell))) gone.add(owner);
      return gone;
    },
    { equal: sameSet }
  );

  /** The lights held up over where a wall drawn low ends, each with the cells of the walls it may hang on. */
  private readonly hungLights = computed<readonly { owner: string; cells: readonly number[] }[]>(() => {
    const grid = this.joined()?.grid;
    if (!grid) return [];
    this.objectChange.collectionOf(LightSource.aliasName)();
    const half = grid.sizePx / 2;
    return this.tabletop.lightSources.flatMap((light) => {
      this.objectChange.versionOf(light.identifier)();
      if (surfaceOf(light) !== 'floor' || light.altitude + light.posZ / grid.sizePx < LOW_WALL_CELLS) return [];
      const { x, y } = light.location;
      return [{ owner: light.identifier, cells: cellsHungOn(grid, { x: x + half, y: y + half }) }];
    });
  });

  /** The doors drawn as whole doorways out of the kit the walls round them are, each with where it stands and what is hung in it. */
  readonly doorways = computed<ReadonlyMap<string, Doorway>>(() => {
    const doorways = new Map<string, Doorway>();
    const cellPx = this.tabletop.currentTableMembers().gridSize;
    for (const drawn of this.modelled()) {
      const { terrain, url } = drawn;
      const leaves = terrain.isDoor ? this.modelFits.doorLeavesOf(url) : [];
      const gap = leaves.length > 0 ? this.gapOf(drawn) : undefined;
      if (!gap) continue;
      const box = terrainBoxOf(terrain, cellPx);
      const middle = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
      doorways.set(terrain.identifier, { gap, middle, cellPx, open: terrain.isDoorOpen, leaves });
    }
    return doorways;
  });

  /** The cells of the board the characters this seat is shown stand on. */
  private readonly standingCells = computed<readonly number[]>(
    () => {
      const grid = this.joined()?.grid;
      return grid ? this.cellsStoodOn(grid, this.tabletop.characters) : [];
    },
    { equal: sameNumbers }
  );

  /** The cells of the board the pieces in a hand stand on now, as they are carried about (see `HeldPlacesService`). */
  private readonly carriedCells = computed<readonly number[]>(
    () => {
      const held = this.held.held();
      if (held.size < 1) return [];
      const carried = this.tabletop.characters.filter(({ identifier }) => held.has(identifier));
      return this.cellsStoodOn(this.board(), carried);
    },
    { equal: sameNumbers }
  );

  /** The cells of the table in view. */
  private readonly board = computed<CellGrid>(
    () => {
      const table = this.tabletop.currentTableMembers();
      return cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    },
    { equal: sameCellGrid }
  );

  /**
   * The way across the board towards the eye, for a view of the table seen square-on and aslant, from
   * which the near walls of a room would hide what stands in it; null for any other view.
   */
  private readonly towardEye = computed<CellPoint | null>(
    () => {
      this.camera.version();
      const view = this.eyes.eye() ? null : this.camera.view;
      return view?.orthographic && Math.abs(view.rotateX) >= LEAST_ASLANT_DEG ? towardEyeOf(view.rotateZ) : null;
    },
    { equal: (a, b) => a?.x === b?.x && a?.y === b?.y }
  );

  /**
   * The gap a door or an arch drawn out of a wall's parts fills: which way it runs, along the longer
   * side of its block, or for a block as deep as it is wide the way its model is turned, and over how
   * many cells. The leaves of a door hang on the side of it to the south or the east as the board lies,
   * which a table is first looked at from, or on the other for a door that opens the other way. None for a block that is wall, or drawn as a model of its own.
   */
  gapOf({ terrain, model, url }: ModelledTerrain): TableWorldModelGap | undefined {
    const look = gapLookOf(terrain);
    if (!look || !this.modelFits.isJoined(url)) return undefined;
    const { width, depth } = terrain;
    return {
      look,
      cells: Math.max(1, Math.round(Math.max(width, depth))),
      deg:
        terrain.rotate +
        (depth > width ? 270 : depth < width ? 0 : model.turnDeg) +
        (look === 'door' && terrain.doorMirrored ? 180 : 0),
    };
  }

  /** The cells of a board some characters this seat is shown stand on, on the floor. */
  private cellsStoodOn(grid: CellGrid, characters: readonly GameCharacter[]): number[] {
    const cells = new Set<number>();
    for (const character of characters) {
      this.objectChange.versionOf(character.identifier)();
      if (surfaceOf(character) !== 'floor' || !this.pieces.isShown(character)) continue;
      const half = (Math.max(1, character.size) * grid.sizePx) / 2;
      cells.add(cellIndexAt(grid, character.location.x + half, character.location.y + half));
    }
    return [...cells].filter((cell) => cell >= 0).sort((a, b) => a - b);
  }
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * What a block fills a gap left in a wall with, a door or an arch walked under, or null for one that is wall, as a
 * secret door is until it is opened.
 */
function gapLookOf(terrain: Terrain): WallGap | null {
  const look = wallLookOf(terrain.wallLook);
  if (terrain.isDoor) return look === 'secret' && !terrain.isDoorOpen ? null : 'door';
  return look === 'arch' ? 'arch' : null;
}

/**
 * The blocks a wall may be joined to, with the cells each stands on: the walls drawn as a joined
 * model, and the doors whether drawn as one or not. A wall is drawn on the middles of its cells, so
 * only a block lying square on the grid is joined: one whole cells across with its corners on cell
 * corners, or on a board of hexes its middle on a hex's and turned by whole steps of it, stands on
 * the cells of its footprint; one narrower than a cell, as a fence or a door is, on the cells whose
 * middles stand well inside it, so long as it stands over the middle of those. Any other block, set
 * off its cells or turned off the grid's lines, is left out and drawn where it stands.
 */
function joinableBlocksOf(terrains: readonly Terrain[], grid: CellGrid): JoinableBlock[] {
  const blocks: JoinableBlock[] = [];
  for (const terrain of terrains) {
    const flower = !isHexGrid(grid.type) || terrain.width === terrain.depth;
    const cells = (flower ? blockFootprintOf(terrain, grid) : null) ?? narrowCellsOf(terrain, grid);
    if (cells.length < 1) continue;
    const look = wallLookOf(terrain.wallLook);
    blocks.push({
      owner: terrain.identifier,
      model: pieceModelOf(terrain)?.identifier ?? '',
      gap: gapLookOf(terrain),
      cells,
      ...(look ? { look } : {}),
    });
  }
  return blocks;
}

/**
 * The cells a block not whole cells across stands on, as {@link joinableBlocksOf} has them: those whose
 * middles stand well inside it, none for a block turned off the grid's lines or not over their middle.
 */
function narrowCellsOf(terrain: Terrain, grid: CellGrid): number[] {
  const step = isHexGrid(grid.type) ? 60 : 90;
  if (terrain.rotate % step !== 0) return [];
  const box = terrainBoxOf(terrain, grid.sizePx);
  const cells: number[] = [];
  let sumX = 0;
  let sumY = 0;
  forEachCellUnder(grid, terrain, (index, cx, cy) => {
    const inside =
      cx > box.minX + ON_CELLS_PX &&
      cx < box.maxX - ON_CELLS_PX &&
      cy > box.minY + ON_CELLS_PX &&
      cy < box.maxY - ON_CELLS_PX;
    if (!inside) return;
    cells.push(index);
    sumX += cx;
    sumY += cy;
  });
  if (cells.length < 1) return [];
  const off = Math.hypot(
    sumX / cells.length - (box.minX + box.maxX) / 2,
    sumY / cells.length - (box.minY + box.maxY) / 2
  );
  return off > ON_CELLS_PX ? [] : cells;
}

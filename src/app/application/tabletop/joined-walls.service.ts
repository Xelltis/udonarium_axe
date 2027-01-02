import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { sameList } from '@axe/core/util/same-list';
import { sameSet } from '@axe/core/util/same-set';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  type CellPoint,
  sameCellGrid,
} from '@axe/domain/tabletop/fog/cell-grid';
import { LightSource } from '@axe/domain/tabletop/light-source';
import type { Doorway } from '@axe/domain/tabletop/pick/doorway-pick';
import type { LoweredBlock } from '@axe/domain/tabletop/pick/lowered-pick';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { standsAlone } from '@axe/domain/tabletop/wall-look';
import { gapLookOf, joinableBlocksOf, type ModelledBlock, wallGapOf } from '@axe/domain/tabletop/world/block-models';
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

/** How far a view has to be tilted, in degrees, for a wall to hide anything behind it. */
const LEAST_ASLANT_DEG = 15;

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
  private readonly storeys = inject(StoreyViewService);
  private readonly held = inject(HeldPlacesService);

  /**
   * The blocks this seat may see that are drawn as 3D models, each with its model and where the model
   * is fetched from: all the table's blocks are read through once here, and what is worked out of the
   * models afterwards reads these alone. Each model is followed alone (`TablePiecesService.modelUrlOf`),
   * so these are read again as one of them comes, and not as each of the other files does.
   *
   * The very list handed back before is handed back for as long as the same blocks are seen and none of them has changed:
   * what this seat sees is worked out anew with every step a piece takes, and every wall of the table with it.
   */
  readonly modelled = computed<readonly ModelledBlock<Terrain>[]>(() => this.modelledNow().map(({ drawn }) => drawn));

  private readonly modelledNow = computed<readonly { drawn: ModelledBlock<Terrain>; version: number }[]>(
    () => {
      this.objectChange.collectionOf(Terrain.aliasName)();
      this.tabletop.currentTableMembers();
      const seen: { drawn: ModelledBlock<Terrain>; version: number }[] = [];
      for (const terrain of this.tabletop.terrains) {
        const version = this.objectChange.versionOf(terrain.identifier)();
        const model = pieceModelOf(terrain);
        const url = model ? this.pieces.modelUrlOf(model.identifier) : '';
        if (!model || !url || !this.storeys.isBlockShown(terrain)) continue;
        if (!this.vision.isTerrainHiddenByFog(terrain)) seen.push({ drawn: { terrain, model, url }, version });
      }
      return seen;
    },
    {
      equal: (a, b) =>
        sameList(
          a,
          b,
          (x, y) => x.version === y.version && x.drawn.terrain === y.drawn.terrain && x.drawn.url === y.drawn.url
        ),
    }
  );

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
    const gaps = this.gapsNow().map(({ terrain }) => terrain);
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    return { grid, blocks: joinableBlocksOf([...walls.filter((wall) => !gapLookOf(wall)), ...gaps], grid) };
  });

  /** The doors and the arches this seat may see, which walls are joined to, handed back as they were as {@link modelled} is. */
  private readonly gapsNow = computed<readonly { terrain: Terrain; version: number }[]>(
    () => {
      this.objectChange.collectionOf(Terrain.aliasName)();
      this.tabletop.currentTableMembers();
      return this.tabletop.terrains.flatMap((terrain) => {
        const version = this.objectChange.versionOf(terrain.identifier)();
        if (gapLookOf(terrain) === null || !this.storeys.isBlockShown(terrain)) return [];
        return this.vision.isTerrainHiddenByFog(terrain) ? [] : [{ terrain, version }];
      });
    },
    { equal: (a, b) => sameList(a, b, (x, y) => x.version === y.version && x.terrain === y.terrain) }
  );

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

  /**
   * The doors drawn as whole doorways out of the kit the walls round them are, each with where it stands and what is
   * hung in it.
   */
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

  /** The gap a door or an arch drawn out of a wall's parts fills; see `wallGapOf`. */
  gapOf(drawn: ModelledBlock): TableWorldModelGap | undefined {
    return wallGapOf(drawn, this.modelFits.isJoined(drawn.url));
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

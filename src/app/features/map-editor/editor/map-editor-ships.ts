import { computed, inject, Injectable, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { heightsOnMap, layBuilding } from '@axe/domain/map-editor/building-laying';
import { boxBetween, type CellBox } from '@axe/domain/map-editor/rooms';
import { ShipHull } from '@axe/domain/map-editor/ship-hull';
import {
  bowToward,
  DECK_CELLS,
  isRoomForShip,
  shipLaid,
  type ShipPlan,
  type Shipwright,
} from '@axe/domain/map-editor/ship-making';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { TEXTURE_ASSET_URLS, tileCellsOf } from '@axe/domain/media/texture-catalog';
import {
  cellCenterOf,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  nearestCellIndexAt,
} from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelLabelKey } from '@axe/domain/tabletop/placeable-models';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** What came of a ship drawn: it was built, there was no room for one, or nothing was begun. */
export type ShipEnd = 'done' | 'tooSmall' | null;

/** How far over the water the open deck of a ship lies that is built no further down, in cells. */
const FREEBOARD = 0.5;

/**
 * A ship as it would be built where it is being drawn: the cells of its side and within it, and whether there is room
 * for one.
 */
export interface ShipDraft {
  readonly edge: readonly number[];
  readonly inside: readonly number[];
  readonly box: CellBox;
  readonly isTooSmall: boolean;
}

/**
 * Builds ships: one is drawn from its stern to its bow over the cells it is to take, and built with all its decks, a
 * storey of the map to each, as one step of the history. What is built is walls, floors and things as any other, and is
 * changed by the tools for those. It is laid by the editor's own panel, whose map it works on.
 */
@Injectable()
export class MapEditorShips {
  private readonly state = inject(MapEditorState);
  private readonly rooms = inject(MapEditorRooms);
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether the next ship is built below its open deck as well, and whether anything is set out in it. */
  readonly hasHold = signal(true);
  readonly isFitted = signal(true);

  /** The cells a ship is being drawn from and to; null for none. */
  private readonly drawn = signal<{ readonly from: number; readonly to: number } | null>(null);

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The ship being drawn, as it would be built; null for none. */
  private readonly plan = computed<ShipPlan | null>(() => {
    const drawn = this.drawn();
    if (!drawn || drawn.from === drawn.to) return null;
    const grid = this.grid();
    const box = boxBetween(grid, drawn.from, drawn.to);
    const bow = bowToward(cellCenterOf(grid, drawn.from), cellCenterOf(grid, drawn.to), box);
    return { box, bow, hasHold: this.hasHold(), isFitted: this.isFitted(), seed: 1 };
  });

  readonly draft = computed<ShipDraft | null>(() => {
    const plan = this.plan();
    if (!plan) return null;
    if (!isRoomForShip(plan.box, plan.bow)) return { edge: [], inside: [], box: plan.box, isTooSmall: true };
    const hull = new ShipHull(plan.box, plan.bow, this.grid());
    return { edge: [...hull.side], inside: [...hull.within], box: plan.box, isTooSmall: false };
  });

  /** What builds: as the rooms of the map are built, with what a ship has besides. */
  private readonly wright = computed<Shipwright>(() => ({
    ...this.rooms.builder(),
    isGarden: undefined,
    isLeftClear: undefined,
    nameOfModel: ({ id }) => this.t(placeableModelLabelKey(id)),
    stairs: {
      name: this.t('feature.mapEditor.steps.shape_stairs'),
      picture: this.dungeonBuild.registerAsset(TEXTURE_ASSET_URLS.deck_planks),
      tileCells: tileCellsOf('deck_planks'),
    },
  }));

  /** Begins a ship at a point of the map. */
  down(at: MapSpot): void {
    const grid = this.grid();
    const cell = cellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
    this.drawn.set(cell < 0 ? null : { from: cell, to: cell });
  }

  /** Draws the ship begun to where the hand has come. */
  move(at: MapSpot): void {
    const drawn = this.drawn();
    if (!drawn) return;
    const grid = this.grid();
    const to = nearestCellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
    if (to !== drawn.to) this.drawn.set({ ...drawn, to });
  }

  /** Builds the ship drawn. */
  up(): ShipEnd {
    const plan = this.plan();
    this.drawn.set(null);
    if (!plan) return null;
    if (!isRoomForShip(plan.box, plan.bow)) return 'tooSmall';
    this.build({ ...plan, seed: 1 + Math.floor(Math.random() * 999983) });
    return 'done';
  }

  /** Calls off the ship being drawn; answers whether there was one. */
  callOff(): boolean {
    const had = this.drawn() !== null;
    this.drawn.set(null);
    return had;
  }

  /** Builds a ship over the map from its ground up, and takes the highest of its decks in hand for the whole of it to be seen. */
  private build(plan: ShipPlan): void {
    const { state } = this;
    const foot = plan.hasHold ? 0 : FREEBOARD;
    const count = plan.hasHold ? 3 : 2;
    const floorName = this.t('feature.mapEditor.room.floorLayer');
    state.applyCommitted(() => {
      const wright = this.wright();
      const heights = heightsOnMap(state.whole, count, DECK_CELLS, foot);
      const { decks, cells } = shipLaid(plan, wright, heights);
      layBuilding(state.whole, decks, cells, heights, { builder: wright, floorName, foot });
    });
    state.toStorey(count);
  }
}

import { computed, inject, Injectable, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { heightsOnMap, layBuilding } from '@axe/domain/map-editor/building-laying';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { TOWER_REACH, TowerHull } from '@axe/domain/map-editor/tower-hull';
import { type Mason, TOWER_LEVELS, TOWER_TALL, towerLaid, type TowerPlan } from '@axe/domain/map-editor/tower-making';
import { cellCenterOf, type CellGrid, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { placeableModelLabelKey } from '@axe/domain/tabletop/placeable-models';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** What came of a tower drawn: it was built, its wall is too near its middle or off the map, or nothing was begun. */
export type TowerEnd = 'done' | 'tooSmall' | 'offBoard' | null;

/** A tower as it would be built where it is being drawn: the cells of its walls and within them, and whether it can be. */
export interface TowerDraft {
  readonly edge: readonly number[];
  readonly inside: readonly number[];
  readonly size: string;
  readonly isTooSmall: boolean;
}

/** How much nearer to the middle the sides of a tower on hexes are than its corners. */
const SIDE_ON_HEXES = Math.sqrt(3) / 2;

/**
 * Builds towers: one is drawn from its middle outward, its stair coming to lie on the side it is drawn to, and built with
 * all its floors, a storey of the map to each, as one step of the history. What is built is walls, floors and things as any
 * other, and is changed by the tools for those. It is laid by the editor's own panel, whose map it works on.
 */
@Injectable()
export class MapEditorTowers {
  private readonly state = inject(MapEditorState);
  private readonly rooms = inject(MapEditorRooms);
  private readonly t = inject(TRANSLATE_FN);

  /** How many floors the next tower has under its roof, and whether anything is set out in it. */
  readonly levels = signal<number>(4);
  readonly isFitted = signal(true);

  /** The cell a tower is being drawn round, and where the hand has come to; null for none. */
  private readonly drawn = signal<{ readonly middle: number; readonly to: MapSpot } | null>(null);

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The tower being drawn, as it would be built; null for none. */
  private readonly plan = computed<TowerPlan | null>(() => {
    const drawn = this.drawn();
    if (!drawn) return null;
    const grid = this.grid();
    const { x, y } = cellCenterOf(grid, drawn.middle);
    const toward = { x: drawn.to.x - x / grid.sizePx, y: drawn.to.y - y / grid.sizePx };
    const far = Math.hypot(toward.x, toward.y) / (isHexGrid(grid.type) ? SIDE_ON_HEXES : 1);
    if (far < 0.5) return null;
    const reach = Math.min(TOWER_REACH.most, Math.round(far));
    return { middle: drawn.middle, reach, toward, levels: this.levels(), isFitted: this.isFitted(), seed: 1 };
  });

  readonly draft = computed<TowerDraft | null>(() => {
    const plan = this.plan();
    if (!plan) return null;
    const across = plan.reach * 2 + 1;
    const hull = new TowerHull(this.grid(), plan.middle, Math.max(TOWER_REACH.least, plan.reach), plan.toward);
    return {
      edge: [...hull.wall, ...hull.turret],
      inside: [...hull.within, ...hull.shaft],
      size: `${across}×${across}`,
      isTooSmall: plan.reach < TOWER_REACH.least || !hull.isOnBoard,
    };
  });

  /** What builds: as the rooms of the map are built. */
  private readonly mason = computed<Mason>(() => ({
    ...this.rooms.builder(),
    isGarden: undefined,
    isLeftClear: undefined,
    nameOfModel: ({ id }) => this.t(placeableModelLabelKey(id)),
  }));

  /** Begins a tower round a point of the map. */
  down(at: MapSpot): void {
    const grid = this.grid();
    const middle = cellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
    this.drawn.set(middle < 0 ? null : { middle, to: at });
  }

  /** Draws the tower begun out to where the hand has come. */
  move(at: MapSpot): void {
    const drawn = this.drawn();
    if (drawn) this.drawn.set({ ...drawn, to: at });
  }

  /** Builds the tower drawn. */
  up(): TowerEnd {
    const plan = this.plan();
    this.drawn.set(null);
    if (!plan) return null;
    if (plan.reach < TOWER_REACH.least) return 'tooSmall';
    return this.build({ ...plan, seed: 1 + Math.floor(Math.random() * 999983) }) ? 'done' : 'offBoard';
  }

  /** Calls off the tower being drawn; answers whether there was one. */
  callOff(): boolean {
    const had = this.drawn() !== null;
    this.drawn.set(null);
    return had;
  }

  setLevels(levels: number): void {
    this.levels.set(Math.min(TOWER_LEVELS.most, Math.max(TOWER_LEVELS.least, Math.round(levels))));
  }

  /**
   * Builds a tower over the map from its ground up, and takes its roof in hand for the whole of it to be seen; answers
   * whether all of it is on the map.
   */
  private build(plan: TowerPlan): boolean {
    const { state } = this;
    const grid = this.grid();
    const { cells, isOnBoard } = new TowerHull(grid, plan.middle, plan.reach, plan.toward);
    if (!isOnBoard) return false;
    const floorName = this.t('feature.mapEditor.room.floorLayer');
    state.applyCommitted(() => {
      const heights = heightsOnMap(state.whole, plan.levels + 1, TOWER_TALL);
      const built = towerLaid(plan, this.mason(), heights);
      layBuilding(state.whole, built, cells, heights, { builder: this.mason(), floorName });
    });
    state.toStorey(plan.levels + 1);
    return true;
  }
}

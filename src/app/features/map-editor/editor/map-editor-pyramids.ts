import { computed, inject, Injectable, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import {
  leastReach,
  pyramidGround,
  type PyramidPlan,
  PyramidShape,
  pyramidStood,
  type PyramidTiers,
} from '@axe/domain/map-editor/pyramid-making';
import { keepRelief, reliefChunksOf } from '@axe/domain/map-editor/relief';
import type { ReliefLayer } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { cellCenterOf, type CellGrid, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** What came of a pyramid drawn: it was built, its foot is too near its middle or off the map, or nothing was begun. */
export type PyramidEnd = 'done' | 'tooSmall' | 'offBoard' | null;

/**
 * A pyramid as it would be built where it is being drawn: the cells of its shrine's walls and of all of it, and whether
 * it can be.
 */
export interface PyramidDraft {
  readonly edge: readonly number[];
  readonly inside: readonly number[];
  readonly size: string;
  readonly isTooSmall: boolean;
}

/** How far out the foot of one goes at most, in cells. */
const MOST_REACH = 16;

/**
 * Builds pyramids of steps: one is drawn from its middle outward, its stair coming to lie on the side it is drawn to, and
 * built as one step of the history. What is built is the ground brought up in steps, and on it walls and things as any
 * other, each changed by the tools for it. It is laid by the editor's own panel, whose map it works on.
 */
@Injectable()
export class MapEditorPyramids {
  private readonly state = inject(MapEditorState);
  private readonly rooms = inject(MapEditorRooms);
  private readonly t = inject(TRANSLATE_FN);

  /** How many steps the next one is built of, and whether a shrine stands on it. */
  readonly tiers = signal<PyramidTiers>(7);
  readonly hasShrine = signal(true);
  /** How many cells out from its middle the foot of the next one goes at least. */
  readonly least = computed(() => leastReach(this.tiers(), this.hasShrine()));

  /** The cell one is being drawn round, and where the hand has come to; null for none. */
  private readonly drawn = signal<{ readonly middle: number; readonly to: MapSpot } | null>(null);

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The one being drawn, as it would be built; null for none. */
  private readonly plan = computed<PyramidPlan | null>(() => {
    const drawn = this.drawn();
    if (!drawn) return null;
    const grid = this.grid();
    const { x, y } = cellCenterOf(grid, drawn.middle);
    const toward = { x: drawn.to.x - x / grid.sizePx, y: drawn.to.y - y / grid.sizePx };
    const far = Math.max(Math.abs(toward.x), Math.abs(toward.y));
    if (far < 0.5) return null;
    const reach = Math.min(MOST_REACH, Math.round(far));
    return { middle: drawn.middle, reach, toward, tiers: this.tiers(), hasShrine: this.hasShrine(), seed: 1 };
  });

  readonly draft = computed<PyramidDraft | null>(() => {
    const plan = this.plan();
    if (!plan) return null;
    const across = plan.reach * 2 + 1;
    const isShort = plan.reach < this.least();
    const shape = new PyramidShape(this.grid(), { ...plan, reach: Math.max(this.least(), plan.reach) });
    return {
      edge: [],
      inside: [...shape.cells()],
      size: `${across}×${across}`,
      isTooSmall: isShort || !shape.isOnBoard(),
    };
  });

  /** Begins a pyramid round a point of the map. */
  down(at: MapSpot): void {
    const grid = this.grid();
    const middle = cellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
    this.drawn.set(middle < 0 ? null : { middle, to: at });
  }

  /** Draws the one begun out to where the hand has come. */
  move(at: MapSpot): void {
    const drawn = this.drawn();
    if (drawn) this.drawn.set({ ...drawn, to: at });
  }

  /** Builds the one drawn. */
  up(): PyramidEnd {
    const plan = this.plan();
    this.drawn.set(null);
    if (!plan) return null;
    if (plan.reach < this.least()) return 'tooSmall';
    if (!new PyramidShape(this.grid(), plan).isOnBoard()) return 'offBoard';
    this.build({ ...plan, seed: 1 + Math.floor(Math.random() * 999983) });
    return 'done';
  }

  /** Calls off the one being drawn; answers whether there was one. */
  callOff(): boolean {
    const had = this.drawn() !== null;
    this.drawn.set(null);
    return had;
  }

  private build(plan: PyramidPlan): void {
    const { state, rooms } = this;
    const grid = this.grid();
    const { x, y } = cellCenterOf(grid, plan.middle);
    const under = sceneGroundOf(state.current).heightAt(x / grid.sizePx, y / grid.sizePx);
    const { things, floors } = pyramidStood(plan, state.current.things ?? [], rooms.builder());
    rooms.rebuild(things, () => {
      const layer = state.ensureLayerFor('relief') as ReliefLayer;
      keepRelief(layer, pyramidGround(plan, reliefChunksOf(layer), under, grid));
      rooms.layFloors(floors);
    });
  }
}

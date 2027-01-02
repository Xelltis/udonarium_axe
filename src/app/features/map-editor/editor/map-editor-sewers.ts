import { computed, inject, Injectable, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { seededRandom } from '@axe/core/util/seeded-random';
import { laySewerGround, sewerBuilt, sewerGroundOf } from '@axe/domain/map-editor/sewer-laying';
import {
  type SewerDug,
  sewerDug,
  sewerLine,
  type SewerRun,
  type SewerWidth,
} from '@axe/domain/map-editor/sewer-making';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { type CellGrid, cellGridOf, cellIndexAt, nearestCellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** A stretch of sewer as it would be dug where it is being drawn: the cells of its walls and within them. */
export interface SewerDraft {
  readonly edge: readonly number[];
  readonly inside: readonly number[];
  readonly size: string;
  readonly isTooSmall: boolean;
}

/** How many cells long a stretch of sewer is at least. */
export const LEAST_SEWER = 2;

/**
 * Digs sewers: a stretch is drawn from cell to cell along its middle, and dug with its water, its walkways and its
 * walls as one step of the history, open to those and to the rooms it meets. What is dug is floors, walls and water as
 * any other, and is changed by the tools for those. It is laid by the editor's own panel, whose map it works on.
 */
@Injectable()
export class MapEditorSewers {
  private readonly state = inject(MapEditorState);
  private readonly rooms = inject(MapEditorRooms);
  private readonly t = inject(TRANSLATE_FN);

  /** How wide the next stretch is dug. */
  readonly width = signal<SewerWidth>('ordinary');

  /** The cell a stretch is being drawn from, and the one the hand has come to; null for none. */
  private readonly drawn = signal<{ readonly from: number; readonly to: number } | null>(null);

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The stretch being drawn, null for none; and what it would be dug as. */
  private readonly run = computed<SewerRun | null>(() => {
    const drawn = this.drawn();
    return drawn && drawn.from !== drawn.to ? { ...drawn, width: this.width() } : null;
  });
  private readonly dug = computed<SewerDug | null>(() => {
    const run = this.run();
    return run && sewerDug(run, sewerGroundOf(this.state.current, this.grid()), this.grid());
  });

  readonly draft = computed<SewerDraft | null>(() => {
    const [run, dug] = [this.run(), this.dug()];
    if (!run || !dug) return null;
    const long = this.lengthOf(run);
    return {
      edge: [...dug.wall],
      inside: [...dug.water, ...dug.walk],
      size: `${long}`,
      isTooSmall: long < LEAST_SEWER,
    };
  });

  private lengthOf({ from, to }: SewerRun): number {
    return sewerLine(this.grid(), from, to).cells.length;
  }

  /** Begins a stretch at a point of the map. */
  down({ x, y }: MapSpot): void {
    const grid = this.grid();
    const from = cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
    this.drawn.set(from < 0 ? null : { from, to: from });
  }

  /** Draws the stretch begun on to where the hand has come. */
  move({ x, y }: MapSpot): void {
    const drawn = this.drawn();
    const grid = this.grid();
    if (drawn) this.drawn.set({ ...drawn, to: nearestCellIndexAt(grid, x * grid.sizePx, y * grid.sizePx) });
  }

  /** Digs the stretch drawn; answers whether it was long enough to be one, and null where none was drawn. */
  up(): 'done' | 'tooSmall' | null {
    const [run, dug] = [this.run(), this.dug()];
    this.drawn.set(null);
    if (!run || !dug) return null;
    if (this.lengthOf(run) < LEAST_SEWER) return 'tooSmall';
    this.dig(dug);
    return 'done';
  }

  /** Calls off the stretch being drawn; answers whether there was one. */
  callOff(): boolean {
    const had = this.drawn() !== null;
    this.drawn.set(null);
    return had;
  }

  private dig(dug: SewerDug): void {
    const { state, rooms } = this;
    const grid = this.grid();
    const ground = sewerGroundOf(state.current, grid);
    const names = {
      floor: this.t('feature.mapEditor.room.floorLayer'),
      water: this.t('feature.mapEditor.sewer.waterLayer'),
    };
    const random = seededRandom(Math.floor(Math.random() * 1e9));
    const things = sewerBuilt(state.current.things ?? [], dug, random, rooms.builder());
    rooms.rebuild(things, () => laySewerGround(state.current, dug, ground, names, grid));
  }
}

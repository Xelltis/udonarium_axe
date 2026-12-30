import { computed, inject, Injectable, signal } from '@angular/core';
import { type AmbienceKind, ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import { cellsUnderBrush } from '@axe/domain/map-editor/grid-cells';
import { boxBetween, type CellBox, cellsInBox } from '@axe/domain/map-editor/rooms';
import { cellKey, type FunctionLayer } from '@axe/domain/map-editor/scene';
import { eraseFunctionCell, setFunctionCell } from '@axe/domain/map-editor/scene-ops';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { cellsAlong } from '@axe/domain/map-editor/thing-strew';
import { largestRectangles } from '@axe/domain/tabletop/cell-rectangles';
import {
  cellColRow,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  cellIndexOf,
  nearestCellIndexAt,
} from '@axe/domain/tabletop/fog/cell-grid';
import { type AmbiencePaintSpec, DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { type WaterPresetId, waterPresetNamed } from '@axe/domain/tabletop/water/water-presets';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import type { MapLook } from '@axe/infrastructure/map-editor/render-looks';

/** The picture of a look over the ground, by its kind; of water by `water_` and one of its looks, clear where not told. */
export function lookPictureUrl(id: string): string {
  return `./assets/images/ambience-pictures/${id === 'water' ? 'water_clear' : id}.webp`;
}

/** How a hand lays a look: over a rectangle drawn corner to corner, along its own way, or taking looks away. */
export const LOOK_WAYS = ['box', 'brush', 'clear'] as const;

export type LookWay = (typeof LOOK_WAYS)[number];

/** The looks that are the ground itself where they lie, so that one is laid in place of another. */
const COVERS_GROUND: ReadonlySet<AmbienceKind> = new Set<AmbienceKind>([
  ...(['water', 'swamp', 'lava', 'oil', 'blood', 'quicksand', 'frost'] as const),
  ...(['grass', 'flowers', 'spikes', 'electric', 'hologram'] as const),
]);
/** The looks that run on from cell to cell as far as they are painted, which a hand draws along its way unless asked otherwise. */
const RUNS_ON: ReadonlySet<AmbienceKind> = new Set<AmbienceKind>([
  ...(['water', 'swamp', 'lava', 'oil', 'frost', 'grass', 'flowers', 'briar', 'web', 'spikes'] as const),
]);

/** What a press on the map has begun. */
type Hold =
  { readonly kind: 'box'; readonly from: number } | { readonly kind: 'brush'; readonly clears: boolean; last: MapSpot };

/**
 * Laying water and other looks over the ground of the map: fire, fog, grass, a magic circle. Each is painted on the
 * cells of a layer of its own look, so that it is changed, hidden or taken away as one, and is laid on the table as
 * the look it is.
 */
@Injectable()
export class MapEditorLooks {
  private readonly state = inject(MapEditorState);

  readonly way = signal<LookWay>('brush');
  /** The look in hand, or of the layer that is. */
  readonly look = computed<AmbiencePaintSpec>(() => this.state.functionSpec().ambience);
  readonly kind = computed<AmbienceKind>(() => ambienceKindOf(this.look().kind, 'water'));
  /** The rectangle being drawn, corner to corner; null for none. */
  readonly draft = signal<CellBox | null>(null);
  private hold: Hold | null = null;

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The cells of the layer in hand, where it holds a look, for them to be shown as what is being changed. */
  readonly picked = computed<ReadonlySet<number> | null>(() => {
    this.state.sceneTick();
    if (this.state.tool() !== 'look') return null;
    const layer = this.layers().find(({ id }) => id === this.state.activeLayerId());
    return layer ? new Set(this.cellsOf(layer)) : null;
  });

  /** The looks of the map in sight, each a layer, for them to be told apart on a map seen from above. */
  readonly shown = computed<readonly MapLook[]>(() => {
    this.state.sceneTick();
    return this.layers()
      .filter(({ visible, cells }) => visible && Object.keys(cells).length > 0)
      .map((layer) => ({
        kind: ambienceKindOf(layer.spec.ambience.kind, 'water'),
        color: layer.spec.ambience.color,
        cells: new Set(this.cellsOf(layer)),
        box: largestRectangles(Object.keys(layer.cells)).reduce((best, one) =>
          one.width * one.height > best.width * best.height ? one : best
        ),
      }));
  });

  private layers(): FunctionLayer[] {
    return this.state.current.layers.filter(
      (layer): layer is FunctionLayer => layer.kind === 'function' && layer.role === 'ambience'
    );
  }

  private cellsOf(layer: FunctionLayer): number[] {
    const grid = this.grid();
    return Object.keys(layer.cells).map((key) => {
      const [col, row] = key.split(',').map(Number);
      return cellIndexOf(grid, col, row);
    });
  }

  /** Takes up a kind of look to lay from now on, of water one of its looks, leaving what is laid already as it is. */
  take(kind: AmbienceKind, water: WaterPresetId | null = null): void {
    const { ambience } = DEFAULT_FUNCTION_SPEC;
    const preset = waterPresetNamed(water);
    const dressed = preset && {
      color: preset.color,
      turbidity: preset.turbidity,
      dirt: preset.dirt,
      leaves: preset.leaves,
    };
    this.state.activeLayerId.set(null);
    this.state.functionSpec.update((spec) => ({ ...spec, ambience: { ...ambience, kind, ...dressed } }));
    this.way.set(RUNS_ON.has(kind) ? 'brush' : 'box');
    this.state.bump();
  }

  /** Changes the look in hand, and that of the layer in hand with it. */
  change(patch: Partial<AmbiencePaintSpec>): void {
    const spec = this.state.functionSpec();
    this.state.setFunctionSpec({ ...spec, ambience: { ...spec.ambience, ...patch } });
  }

  private cellAt({ x, y }: MapSpot): number {
    const grid = this.grid();
    return cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  }

  /** Begins what a press at a point asks for: a rectangle, or painting or clearing the cells under the brush; `alt` clears. */
  down(at: MapSpot, alt: boolean): void {
    const way = alt ? 'clear' : this.way();
    if (way === 'box') {
      const from = this.cellAt(at);
      this.hold = from < 0 ? null : { kind: 'box', from };
      return;
    }
    this.hold = { kind: 'brush', clears: way === 'clear', last: at };
    this.brushTo(this.hold, at);
  }

  /** Goes on with what was begun, as the hand comes to a point; answers whether anything was. */
  move(at: MapSpot): boolean {
    const { hold } = this;
    if (!hold) return false;
    if (hold.kind === 'brush') this.brushTo(hold, at);
    else {
      const grid = this.grid();
      const cell = nearestCellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
      this.draft.set(cell === hold.from && !this.draft() ? null : boxBetween(grid, hold.from, cell));
    }
    return true;
  }

  /** Ends what was begun as one step of the history; a press alone with the rectangle takes the look there in hand. */
  up(): void {
    const { hold } = this;
    const draft = this.draft();
    this.hold = null;
    this.draft.set(null);
    if (!hold) return;
    if (hold.kind === 'box') {
      if (draft) this.layOver(draft);
      else this.pickAt(hold.from);
      return;
    }
    this.settle();
  }

  callOff(): void {
    const { hold } = this;
    this.hold = null;
    this.draft.set(null);
    if (hold?.kind === 'brush') this.settle();
  }

  /** Keeps what was painted as one step, without the layers nothing is left of. */
  private settle(): void {
    this.state.applyCommitted((scene) => {
      const bare = new Set(this.layers().filter(({ cells }) => Object.keys(cells).length < 1));
      scene.layers.splice(0, scene.layers.length, ...scene.layers.filter((layer) => !bare.has(layer as FunctionLayer)));
    });
  }

  private brushTo(hold: Hold & { kind: 'brush' }, at: MapSpot): void {
    const grid = this.grid();
    const cells = new Set<number>();
    for (const { x, y } of cellsAlong(hold.last, at, grid)) {
      const { col, row } = cellColRow(grid, this.cellAt({ x, y }));
      for (const [c, r] of cellsUnderBrush(grid.type, col, row, this.state.cellBrush())) {
        const cell = cellIndexOf(grid, c, r);
        if (cell >= 0) cells.add(cell);
      }
    }
    hold.last = at;
    if (hold.clears) this.clear(cells, () => true);
    else {
      this.makeWay(cells);
      this.paint(this.state.ensureFunctionLayerFor('ambience'), cells);
    }
    this.state.bump();
  }

  private layOver(box: CellBox): void {
    const cells = new Set(cellsInBox(box, this.grid()));
    this.makeWay(cells);
    this.paint(this.state.functionLayerApart('ambience', this.reachOf(cells)), cells);
    this.settle();
  }

  /** The cells given with all those beside them, by which one rectangle of a look is told from another next to it. */
  private reachOf(cells: ReadonlySet<number>): Set<string> {
    const grid = this.grid();
    const reach = new Set<string>();
    for (const cell of cells) {
      const { col, row } = cellColRow(grid, cell);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) reach.add(cellKey(col + dx, row + dy));
    }
    return reach;
  }

  private paint(layer: FunctionLayer, cells: Iterable<number>): void {
    for (const cell of cells) {
      const { col, row } = cellColRow(this.grid(), cell);
      setFunctionCell(layer, col, row);
    }
  }

  /** Clears cells of the looks that the one about to be laid takes the place of. */
  private makeWay(cells: Iterable<number>): void {
    if (!COVERS_GROUND.has(this.kind())) return;
    this.clear(cells, ({ spec }) => COVERS_GROUND.has(ambienceKindOf(spec.ambience.kind, 'water')));
  }

  private clear(cells: Iterable<number>, goes: (layer: FunctionLayer) => boolean): void {
    const layers = this.layers().filter((layer) => !layer.locked && goes(layer));
    for (const cell of cells) {
      const { col, row } = cellColRow(this.grid(), cell);
      for (const layer of layers) eraseFunctionCell(layer, col, row);
    }
  }

  /** Takes the topmost look over a cell in hand, for its settings to be changed. */
  private pickAt(cell: number): void {
    const { col, row } = cellColRow(this.grid(), cell);
    const layer = this.layers()
      .reverse()
      .find(({ cells }) => cells[cellKey(col, row)]);
    this.state.setActiveLayer(layer?.id ?? null);
  }
}

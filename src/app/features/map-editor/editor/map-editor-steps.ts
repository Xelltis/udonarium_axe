import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { STAIR_FACES, stepsOfFlight } from '@axe/domain/map-editor/block-stairs';
import { isSpan, spanBetween, spansHeld, thingOfSpan } from '@axe/domain/map-editor/bridges';
import { cellsUnderBrush } from '@axe/domain/map-editor/grid-cells';
import {
  flightBetween,
  GROUND_SHAPES,
  type GroundShape,
  levelledTo,
  lineBetween,
  rampLaid,
  stairsLaid,
  treadsAlong,
  treadsOfCells,
  unlevelled,
} from '@axe/domain/map-editor/ground-shapes';
import { keepRelief, reliefChunksOf, sceneReliefChunks } from '@axe/domain/map-editor/relief';
import { boxBetween, cellsInBox } from '@axe/domain/map-editor/rooms';
import { newId, type ReliefLayer } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { cellsAlong } from '@axe/domain/map-editor/thing-strew';
import {
  cellColRow,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  cellIndexOf,
  nearestCellIndexAt,
} from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { GROUND_FACE_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import { FLAT_GROUND, type GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_FACES, GROUND_TREADS_PER_CELL, type GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import type { TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { SPAN_FACES, spanFaceOf, spanModelOf } from '@axe/domain/tabletop/span-models';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TranslocoService } from '@jsverse/transloco';

/** How a hand marks out what is raised, dug or let go of: a rectangle drawn corner to corner, or along its own way. */
export const STEP_WAYS = ['box', 'brush'] as const;
export type StepWay = (typeof STEP_WAYS)[number];
/** What is made with the tool on a storey over the ground. */
const STOREY_SHAPES: readonly GroundShape[] = ['stairs', 'bridge'];

/** How far ground is raised or dug at once, and how wide a flight is made, in cells. */
export const RISE_CELLS = { least: 0.25, most: 6, step: 0.25 } as const;
export const FLIGHT_CELLS = { least: 1, most: 12 } as const;
export const STEP_BRUSH_CELLS = { least: 0.5, most: 6, step: 0.5 } as const;

/** What a press on the map has begun, and the ground as it was before it. */
interface Hold {
  readonly from: MapSpot;
  readonly way: MapSpot[];
  /** What the brush came over so far, and how much of the way that is of, for only what is new of it to be worked out. */
  readonly brushed: Map<string, TreadPlace>;
  brushedTo: number;
  readonly free: boolean;
  readonly ground: GroundSurface;
  readonly things: readonly SceneThing[] | undefined;
  /** What a bridge drawn now goes by, one from the press to the end of it. */
  readonly spanId: string;
  readonly own: readonly GroundChunkData[];
  /** The cell the hand is over, where what is drawn is told by that; null where it is not. */
  over: number | null;
  /** The line what is drawn from one place to another ran along last, told in full; null where it has none. */
  line: string | null;
  /** The layer of heights as it was; null where the ground itself is not shaped. */
  readonly kept: Pick<ReliefLayer, 'chunks' | 'paint' | 'treads'> | null;
  /** What was in hand before a layer was made for the ground; null where there was one already. */
  readonly madeAfter: { readonly activeLayerId: string | null } | null;
}

/** What the hand is making just now, for the reader to be told: how high it stands or how far it climbs, in cells. */
export interface StepsTold {
  readonly shape: GroundShape;
  readonly from: number;
  readonly to: number;
}

/**
 * Raising the ground of the map in steps, digging it, cutting stairs and slopes into it, and laying bridges over it.
 * What is drawn is made as the hand goes, on the ground itself, so that it is seen as it will be from above and in the
 * round alike; let go, it is one step of the history.
 */
@Injectable()
export class MapEditorSteps {
  private readonly state = inject(MapEditorState);
  private readonly storeys = inject(MapEditorStoreys);
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly transloco = inject(TranslocoService);

  /**
   * The shapes there are to be made: over a storey there is no ground to shape, and stairs and bridges are built there
   * of what is set down.
   */
  readonly shapes = computed<readonly GroundShape[]>(() => (this.state.storey() > 1 ? STOREY_SHAPES : GROUND_SHAPES));
  readonly shape = linkedSignal<readonly GroundShape[], GroundShape>({
    source: this.shapes,
    computation: (shapes, before) => (before && shapes.includes(before.value) ? before.value : shapes[0]),
  });
  readonly way = signal<StepWay>('box');
  /** How far ground is raised or dug from where the hand begins, in cells. */
  readonly rise = signal(1);
  /** The storey over the one in hand, which stairs and slopes climb to unless told how high; null under none. */
  readonly next = computed(() => (this.state.storey() < this.storeys.count() ? this.state.storey() + 1 : null));
  /** Whether stairs and slopes climb to the storey over the one in hand, where there is one. */
  readonly climbsToNext = signal(true);
  readonly face = signal<GroundFace>('rock');
  /** What the shape in hand may be made of, and what it is made of of these. */
  readonly faces = computed<readonly GroundFace[]>(() => {
    if (this.shape() === 'bridge') return SPAN_FACES;
    if (this.state.storey() > 1) return STAIR_FACES;
    // A floor on posts is raised level: nothing is climbed on what is seen under it.
    return GROUND_FACES.filter((face) => face !== 'footing' && (this.isArea() || face !== 'underfloor'));
  });
  readonly madeOf = computed<GroundFace>(() => {
    if (this.shape() === 'bridge') return spanFaceOf(this.face());
    return this.faces().includes(this.face()) ? this.face() : this.faces()[0];
  });
  readonly flightWidth = signal(2);
  readonly brush = signal(1.5);
  /** What is being made; null between strokes. */
  readonly told = signal<StepsTold | null>(null);
  private hold: Hold | null = null;

  /** Whether the shape in hand is marked out as an area, rather than drawn from one height to another. */
  readonly isArea = computed(() => !['stairs', 'ramp', 'bridge'].includes(this.shape()));

  private readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** Begins what a press at a point asks for; `free` draws without keeping to the cells. */
  down(at: MapSpot, free: boolean): void {
    const before = { count: this.state.current.layers.length, activeLayerId: this.state.activeLayerId() };
    const isOver = this.state.storey() > 1;
    const layer = isOver || this.shape() === 'bridge' ? null : this.layer();
    this.hold = {
      ...{ things: this.state.current.things, spanId: newId() },
      madeAfter: this.state.current.layers.length > before.count ? before : null,
      ...{ from: at, way: [at], free, over: null, line: null, brushed: new Map(), brushedTo: 0 },
      ground: isOver ? this.floorSurface() : groundSurfaceOf(sceneReliefChunks(this.state.current)),
      own: layer ? reliefChunksOf(layer) : [],
      kept: layer && {
        chunks: { ...layer.chunks },
        paint: layer.paint && { ...layer.paint },
        treads: layer.treads && { ...layer.treads },
      },
    };
    this.make(at);
  }

  /** Goes on with what was begun, as the hand comes to a point; answers whether anything was. */
  move(at: MapSpot): boolean {
    if (!this.hold) return false;
    const last = this.hold.way.at(-1)!;
    if (Math.hypot(at.x - last.x, at.y - last.y) < 0.05) return true;
    this.hold.way.push(at);
    // A rectangle of cells is the same one for as long as the hand is over one cell.
    const over = this.isArea() && this.way() === 'box' && !this.hold.free ? this.nearestCell(at) : null;
    if (over !== null && over === this.hold.over) return true;
    this.hold.over = over;
    // What is drawn from one place to another keeps to the cells, and is the same for as long as its line there is.
    const line = this.isArea() ? null : this.lineTo(at);
    if (line !== null && line === this.hold.line) return true;
    this.hold.line = line;
    this.make(at);
    return true;
  }

  /** The line a stair, a slope or a bridge is drawn along up to a point, told in full. */
  private lineTo(at: MapSpot): string {
    const { from, free } = this.hold!;
    return JSON.stringify(lineBetween(this.grid(), from, at, { width: this.flightWidth(), free }));
  }

  private nearestCell({ x, y }: MapSpot): number {
    const grid = this.grid();
    return nearestCellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  }

  /** Keeps what was made as one step of the history. */
  up(): void {
    if (!this.hold) return;
    this.hold = null;
    this.told.set(null);
    this.state.endGesture();
  }

  /** Takes back what was begun. */
  callOff(): void {
    if (!this.hold) return;
    this.restore();
    const { madeAfter } = this.hold;
    if (madeAfter) {
      const { layers } = this.state.current;
      layers.splice(layers.indexOf(this.layer()), 1);
      this.state.activeLayerId.set(madeAfter.activeLayerId);
    }
    this.hold = null;
    this.told.set(null);
    this.state.bump();
  }

  private layer(): ReliefLayer {
    return this.state.ensureLayerFor('relief') as ReliefLayer;
  }

  private restore(): void {
    const { kept, things } = this.hold!;
    if (things) this.state.current.things = things;
    else delete this.state.current.things;
    if (!kept) return;
    const layer = this.layer();
    layer.chunks = { ...kept.chunks };
    for (const field of ['paint', 'treads'] as const) {
      if (kept[field]) layer[field] = { ...kept[field] };
      else delete layer[field];
    }
  }

  /** Makes anew, out of the ground as it was, what the hand has drawn up to a point. */
  private make(at: MapSpot): void {
    this.restore();
    if (this.shape() === 'bridge') this.span(at);
    else if (this.state.storey() > 1) this.build(at);
    else {
      const changed = this.isArea() ? this.area(at) : this.flight(at);
      if (changed) keepRelief(this.layer(), changed);
      this.holdSpans(at);
    }
    this.state.bump();
  }

  /**
   * How high the storey in hand is to whoever builds on it, in cells over its floor: level where there is floor, and past
   * the edge of that as far down as the ground of the map lies.
   */
  private floorSurface(): GroundSurface {
    const { floor, floorAt } = this.storeys.inHand();
    const [ground, grid] = [this.storeys.ground(), this.grid()];
    return {
      ...FLAT_GROUND,
      heightAt: (x, y) =>
        floor.has(cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx)) ? 0 : ground.heightAt(x, y) - floorAt,
    };
  }

  /**
   * How high over the storey in hand the floor of the one over it is, for a stair or a slope to climb to; undefined
   * where it is not to.
   */
  private upTo(): number | undefined {
    if (this.next() === null || !this.climbsToNext()) return undefined;
    const laid = this.storeys.laid();
    return laid[this.state.storey()].floorAt - this.storeys.inHand().floorAt;
  }

  /** Builds the stair drawn up to a point on the floor of a storey, in place of the one built at the point before. */
  private build(at: MapSpot): void {
    const { from, free, things, spanId } = this.hold!;
    const look = { width: this.flightWidth(), rise: this.rise(), upTo: this.upTo(), free };
    const flight = flightBetween(FLAT_GROUND, this.grid(), from, at, look);
    this.told.set(flight && { shape: 'stairs', from: flight.low, to: flight.high });
    if (!flight) return;
    const picture = this.dungeonBuild.registerAsset(GROUND_FACE_PICTURES[this.madeOf()]);
    const name = this.transloco.translate('feature.mapEditor.steps.shape_stairs');
    const steps = stepsOfFlight(flight, { group: spanId, name, picture, idOf: newId });
    this.state.current.things = [...(things ?? []), ...steps];
  }

  /** Lays the bridge drawn up to a point, in place of the one laid at the point before. */
  private span(at: MapSpot): void {
    const { ground, from, free, things, spanId } = this.hold!;
    const span = spanBetween(ground, this.grid(), from, at, { width: this.flightWidth(), rise: this.rise(), free });
    this.told.set(span && { shape: 'bridge', from: span.under, to: span.top });
    if (!span) return;
    const face = this.face();
    const name = this.transloco.translate(`feature.mapEditor.object.model_${spanModelOf(face)}`);
    const under = this.state.storey() > 1 ? FLAT_GROUND : ground;
    const laid = thingOfSpan(span, under, this.grid(), { id: spanId, face, name });
    this.state.current.things = [...(things ?? []), laid];
  }

  /** Keeps the bridges as high as they were over ground shaped anew under them, and takes away those let go of with it. */
  private holdSpans(at: MapSpot): void {
    const { ground, things } = this.hold!;
    if (!things?.some(isSpan)) return;
    const after = groundSurfaceOf(sceneReliefChunks(this.state.current));
    const held = spansHeld(things, ground, after, this.grid());
    if (this.shape() !== 'clear') {
      this.state.current.things = held;
      return;
    }
    const cleared = new Set(this.placesTo(at).map((place) => place.join()));
    const placeOf = ({ x, y }: SceneThing) => [x, y].map((value) => Math.floor(value * GROUND_TREADS_PER_CELL)).join();
    this.state.current.things = held.filter((thing) => !isSpan(thing) || !cleared.has(placeOf(thing)));
  }

  private area(at: MapSpot): GroundChunkData[] {
    const { ground, own, from } = this.hold!;
    const shape = this.shape();
    const places = this.placesTo(at);
    if (shape === 'clear') return unlevelled(own, places);
    const digs = shape === 'pit';
    const height = this.heightAt(from) + (digs ? -this.rise() : this.rise());
    this.told.set({ shape, from: this.heightAt(from), to: height });
    return levelledTo(own, ground, places, { height, face: this.face(), digs });
  }

  private flight(at: MapSpot): GroundChunkData[] | null {
    const { ground, own, from, free } = this.hold!;
    const shape = this.shape();
    const grid = this.grid();
    const look = { width: this.flightWidth(), rise: this.rise(), upTo: this.upTo(), free };
    const flight = flightBetween(ground, grid, from, at, look);
    this.told.set(flight && { shape, from: flight.low, to: flight.high });
    if (!flight) return null;
    const laid = shape === 'ramp' ? rampLaid : stairsLaid;
    return laid(own, ground, grid, flight, this.face());
  }

  /** How high the ground stood where the hand began, brought to a quarter of a cell, for what is built on it to lie level. */
  private heightAt(spot: MapSpot): number {
    return Math.round(this.hold!.ground.heightAt(spot.x, spot.y) / RISE_CELLS.step) * RISE_CELLS.step;
  }

  private cellAt({ x, y }: MapSpot): number {
    const grid = this.grid();
    return cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  }

  /**
   * The ground marked out from where the hand began to a point: whole cells, but for a brush on squares and a rectangle
   * drawn free.
   */
  private placesTo(at: MapSpot): TreadPlace[] {
    const { from, free } = this.hold!;
    const grid = this.grid();
    if (this.way() === 'brush') return this.placesBrushed();
    if (free && !isHexGrid(grid.type)) {
      const quarter = (value: number) => Math.round(value * 4) / 4;
      const [x0, x1] = [quarter(Math.min(from.x, at.x)), quarter(Math.max(from.x, at.x))];
      const [y0, y1] = [quarter(Math.min(from.y, at.y)), quarter(Math.max(from.y, at.y))];
      const places: TreadPlace[] = [];
      for (let b = Math.max(0, y0 * 4); b < Math.min(y1, grid.rows) * 4; b++) {
        for (let a = Math.max(0, x0 * 4); a < Math.min(x1, grid.cols) * 4; a++) places.push([a, b]);
      }
      return places;
    }
    const [first, last] = [from, at].map((spot) => this.nearestCell(spot));
    return treadsOfCells(new Set(cellsInBox(boxBetween(grid, first, last), grid)), grid);
  }

  /** All the brush has come over since the press. */
  private placesBrushed(): TreadPlace[] {
    const hold = this.hold!;
    const grid = this.grid();
    const { way, brushed } = hold;
    if (hold.brushedTo < way.length) {
      const fresh = way.slice(Math.max(0, hold.brushedTo - 1));
      const isHex = isHexGrid(grid.type);
      const places = isHex ? treadsOfCells(this.cellsBrushed(fresh), grid) : treadsAlong(fresh, this.brush(), grid);
      for (const place of places) brushed.set(place.join(), place);
      hold.brushedTo = way.length;
    }
    return [...brushed.values()];
  }

  private cellsBrushed(way: readonly MapSpot[]): Set<number> {
    const grid = this.grid();
    const cells = new Set<number>();
    way.forEach((to, at) => {
      for (const spot of cellsAlong(way[Math.max(0, at - 1)], to, grid)) {
        const { col, row } = cellColRow(grid, this.cellAt(spot));
        for (const [c, r] of cellsUnderBrush(grid.type, col, row, Math.max(1, Math.round(this.brush() * 2 - 1)))) {
          const cell = cellIndexOf(grid, c, r);
          if (cell >= 0) cells.add(cell);
        }
      }
    });
    return cells;
  }
}

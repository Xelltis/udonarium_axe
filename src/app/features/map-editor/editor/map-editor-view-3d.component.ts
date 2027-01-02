import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TABLE_3D_ENGINES, TABLE_GRAPHICS } from '@axe/application/tabletop/table-3d.service';
import { Table3dQualityService } from '@axe/application/tabletop/table-3d-quality.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { MotionService } from '@axe/application/ui/motion.service';
import {
  floorHeldAt,
  viewGone,
  viewOfWhole,
  viewOver,
  type ViewPoint,
  viewSlid,
  viewTurned,
  viewTwisted,
  viewZoomed,
} from '@axe/domain/map-editor/scene-view';
import { HandFollowing } from '@axe/domain/tabletop/camera/hand-following';
import {
  matrixColumns,
  pageOfTablePoint,
  type TableCameraView,
  tableEyeMatrix,
  type TableLayout,
  type TableRay,
  tableRayOfPage,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';
import { type GroundPoint, groundPointAlong, levelPointAlong } from '@axe/domain/tabletop/ground/ground-along';
import type { LowWalls } from '@axe/domain/tabletop/world/near-walls';
import type { SkyLight } from '@axe/domain/tabletop/world/sky-light';
import { skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import { eyeAxesOf } from '@axe/domain/tabletop/world/table-sprites';
import type { TableWorld } from '@axe/domain/tabletop/world/table-world';
import type { FingersMove } from '@axe/features/map-editor/editor/map-editor-fingers';
import type {
  Table3dArea,
  Table3dEngine,
  Table3dFloorCanvas,
  Table3dLightMap,
  Table3dWeather,
} from '@axe/infrastructure/table-3d/table-3d-port';
import { TranslocoModule } from '@jsverse/transloco';

/** The name this view covers the table by, so that the table behind it does not draw for itself meanwhile. */
const COVERS_AS = 'map-editor-3d';
/** The time of day a map is lit as it is made, as a share of the day: a clear forenoon. */
const LIT_AS_AT = 0.42;
/** How many frames may wait on the graphics card before another is drawn. */
const FRAMES_IN_HAND = 2;
/** How far apart frames are drawn where all that moves drifts slowly, in milliseconds. */
const SLOW_FRAME_MS = 1000 / 30;

/** Seen flatter than this, in degrees, no wall hides the ground behind it. */
const ASLANT_FROM_DEG = 12;

/** The light a map is seen in: the sky over it, how dark it is away from the lamps, and the weather. */
export interface View3dLight {
  readonly sky: SkyLight;
  readonly map: Table3dLightMap | null;
  readonly weather: Table3dWeather | null;
}

/**
 * A map being made as it will stand on the table, drawn by the engine that draws the table. It is
 * looked round with the right button, gone over with the middle one, with Shift or by holding Space, and brought nearer
 * with the wheel; every other press is for whoever holds the tools, told where on the floor it lands and
 * what it sees along the way.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-view-3d',
  templateUrl: './map-editor-view-3d.component.html',
  host: {
    class: 'relative block size-full overflow-hidden bg-[linear-gradient(#8fa0ae,#c4cdd2)]',
    '(contextmenu)': '$event.preventDefault()',
    '(wheel)': 'onWheel($event)',
  },
  imports: [TranslocoModule],
})
export class MapEditorView3dComponent {
  private readonly loadEngines = inject(TABLE_3D_ENGINES);
  private readonly askGraphics = inject(TABLE_GRAPHICS);
  private readonly quality = inject(Table3dQualityService);
  private readonly motion = inject(MotionService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** The map as the table would be drawn with it. */
  readonly world = input.required<TableWorld>();
  /** What is laid over its floor while it is worked on: the grid, what is being drawn, what is picked. */
  readonly over = input<Table3dFloorCanvas | null>(null);
  /** The walls drawn low, or null for none. */
  readonly lowWalls = input<LowWalls | null>(null);
  /** The looks laid over the ground, as mist and fire. */
  readonly areas = input<readonly Table3dArea[]>([]);
  /** The light and the weather the map is seen in; a clear forenoon where none is given. */
  readonly light = input<View3dLight | null>(null);
  /** How far the board is turned on the screen, in degrees, or null while it is looked at from all but straight above. */
  readonly turnedTo = output<number | null>();
  /** A picture of the map has come and is worn from the next frame on, told by where it was read from. */
  readonly pictureShown = output<string>();
  /** Whether the wheel is for what is held, and not for the view. */
  readonly wheelTaken = input(false);

  /** Whether this browser cannot draw it. */
  protected readonly unavailable = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly size = signal(
    { width: 0, height: 0 },
    { equal: (a, b) => a.width === b.width && a.height === b.height }
  );
  /** The view as a hand left it; until one touches it, the whole map is shown however large the view is. */
  private readonly moved = signal<TableCameraView | null>(null);

  /** How wide the view is, in pixels. */
  readonly width = computed(() => this.size().width);

  readonly layout = computed<TableLayout>(() => {
    const board = this.world().board;
    return { left: 0, top: 0, ...this.size(), boardWidth: board?.widthPx ?? 0, boardHeight: board?.depthPx ?? 0 };
  });
  readonly view = computed<TableCameraView>(() => this.moved() ?? viewOfWhole(this.layout()));
  private readonly scene = computed(() => tableSceneMatrix(this.view(), this.layout()));

  private engine: Table3dEngine | null = null;
  private frame: number | null = null;
  private notBefore = 0;
  private gone = false;

  constructor() {
    effect(() => {
      const { rotateX, rotateZ } = this.view();
      this.turnedTo.emit(rotateX > ASLANT_FROM_DEG ? rotateZ : null);
    });
    const cover = inject(TableCoverService);
    cover.cover(COVERS_AS, true);
    this.destroyRef.onDestroy(() => cover.cover(COVERS_AS, false));
    afterNextRender(() => {
      const host = this.canvas().nativeElement.parentElement!;
      const measure = () => this.size.set({ width: host.clientWidth, height: host.clientHeight });
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        const watch = new ResizeObserver(measure);
        watch.observe(host);
        this.destroyRef.onDestroy(() => watch.disconnect());
      }
      void this.start();
    });
    this.destroyRef.onDestroy(() => {
      this.gone = true;
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      if (this.viewFrame !== null) cancelAnimationFrame(this.viewFrame);
      this.engine?.dispose();
      this.engine = null;
    });
  }

  private async start(): Promise<void> {
    const canvas = this.canvas().nativeElement;
    const graphics = await this.askGraphics();
    const engines = graphics.webgpu || graphics.webgl2 ? await this.loadEngines().catch(() => null) : null;
    const make = (forceWebGL: boolean) =>
      engines?.createTable3dEngine(canvas, { forceWebGL }).catch(() => null) ?? null;
    const engine = (await make(!graphics.webgpu)) ?? (graphics.webgpu && graphics.webgl2 ? await make(true) : null);
    if (this.gone) return engine?.dispose();
    if (!engine) return this.unavailable.set(true);
    this.engine = engine;
    engine.onNeedsFrame(() => this.drawSoon());
    engine.onPictureShown((url) => this.pictureShown.emit(url));
    const told = (tell: () => void) =>
      effect(
        () => {
          tell();
          this.drawSoon();
        },
        { injector: this.injector }
      );
    told(() => engine.setQuality(this.quality.plan()));
    told(() => engine.setModelMotion(this.motion.enabled()));
    told(() => engine.setWorld(this.world()));
    told(() => engine.setLowWalls(this.lowWalls()));
    told(() => engine.setAreas(this.areas(), this.motion.enabled()));
    told(() => {
      const light = this.light();
      engine.setSkyLight(light?.sky ?? skyLightAt(LIT_AS_AT, true));
      engine.setLightMap(light?.map ?? null);
      engine.setWeather(light?.weather ?? null);
    });
    told(() => {
      const over = this.over();
      engine.setFloorCanvases(over ? [over] : []);
    });
    told(() => {
      const { width, height } = this.size();
      if (width < 1 || height < 1) return;
      engine.resize(
        width,
        height,
        untracked(() => canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1)
      );
      this.aim(engine);
    });
  }

  /** Has the map drawn from where it is looked at now. */
  private aim(engine: Table3dEngine): void {
    const view = this.view();
    const { width, height } = this.size();
    const eye = tableEyeMatrix(view, this.layout());
    engine.setCamera({ eye: matrixColumns(eye), axes: eyeAxesOf(eye), orthographic: view.orthographic, width, height });
  }

  /** Draws on the next frame, and goes on for as long as anything on the map moves by itself. */
  private drawSoon(notBefore = 0): void {
    this.notBefore = notBefore;
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame((time) => this.onFrame(time));
  }

  private onFrame(time: number): void {
    this.frame = null;
    const { engine } = this;
    if (!engine) return;
    if (engine.framesInHand() >= FRAMES_IN_HAND || time < this.notBefore) return this.drawSoon(this.notBefore);
    const moving = engine.advance(time);
    engine.renderIfChanged();
    if (moving !== false || engine.isLoading()) {
      this.drawSoon(moving === 'slowly' ? time + SLOW_FRAME_MS : typeof moving === 'number' ? moving : 0);
    }
  }

  /** Where a pointer is in the view, in pixels from its top left corner. */
  private pointOf(event: MouseEvent): ViewPoint {
    const box = this.canvas().nativeElement.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  /** Where on the ground of the map a pointer is, over its hills and into its hollows, in map pixels, or null over the sky. */
  groundUnder(event: MouseEvent): GroundPoint | null {
    const { board } = this.world();
    return board && groundPointAlong(this.sightOf(event), board.floorSurface, board.gridSize);
  }

  /** Where a pointer is on the level a height over the board, in map pixels, or null over the sky. */
  levelUnder(event: MouseEvent, heightPx: number): GroundPoint | null {
    return levelPointAlong(this.sightOf(event), heightPx);
  }

  private floorAt({ x, y }: ViewPoint): ViewPoint | null {
    return floorHeldAt(this.view(), this.layout(), { x, y });
  }

  /** The line of sight a pointer looks along, over the board of the map. */
  sightOf(event: MouseEvent): TableRay {
    const at = this.pointOf(event);
    return tableRayOfPage(tableSceneMatrix(this.view(), this.layout()).invert(), at.x, at.y, true);
  }

  /** Where a point over the board shows in the view, in pixels from its top left corner. */
  placeOf(x: number, y: number, z: number): ViewPoint {
    const at = pageOfTablePoint(this.scene(), x, y, z);
    return { x: at.x, y: at.y };
  }

  /** Whether a press is for the view: the right button to look round it, the middle one or Shift with the right to slide it. */
  isForView(event: PointerEvent): boolean {
    return event.button === 1 || event.button === 2;
  }

  /**
   * What a pointer that took hold of the view does to it as it is dragged. Each move is only heard here, however many come
   * in a picture's time; the view goes on once to a picture (`goOn`).
   */
  takeHold(press: PointerEvent, slides = press.button === 1 || press.shiftKey): (event: PointerEvent) => void {
    let at = this.pointOf(press);
    const held = this.floorAt(at);
    return (event) => {
      const to = this.pointOf(event);
      if (slides && held) this.slide = () => viewSlid(this.view(), this.layout(), held, to);
      else if (!slides) this.turning.heard({ across: to.x - at.x, down: to.y - at.y });
      at = to;
      this.goSoon();
    };
  }

  /** What a pointer elsewhere, as on a grip beside the view, does to it as it is dragged: the floor in the middle goes along. */
  takeMiddle(press: PointerEvent): (event: PointerEvent) => void {
    const { width, height } = this.size();
    const held = this.floorAt({ x: width / 2, y: height / 2 });
    return (event) => {
      if (!held) return;
      const to = { x: width / 2 + event.clientX - press.clientX, y: height / 2 + event.clientY - press.clientY };
      this.slide = () => viewSlid(this.view(), this.layout(), held, to);
      this.goSoon();
    };
  }

  /**
   * Moves the view as the fingers holding it go, as they do the table: spread and brought together they bring
   * it nearer and further, twisted they turn it, going up and down together they tip it, and the one left once
   * the other is lifted slides it.
   */
  followFingers({ fingers, from, to, by, turned }: FingersMove): void {
    const box = this.canvas().nativeElement.getBoundingClientRect();
    const at = { x: to.x - box.left, y: to.y - box.top };
    if (fingers === 1) {
      const held = this.floorAt({ x: from.x - box.left, y: from.y - box.top });
      if (held) this.moved.set(viewSlid(this.view(), this.layout(), held, at));
      return;
    }
    const layout = this.layout();
    const nearer = viewZoomed(this.view(), layout, at, by);
    this.moved.set(viewTurned(viewTwisted(nearer, layout, turned, at), layout, 0, to.y - from.y));
  }

  protected onWheel(event: WheelEvent): void {
    if (this.wheelTaken()) return;
    event.preventDefault();
    this.zoomOwed += Math.log(ZOOM_BY) * (event.deltaY < 0 ? 1 : -1);
    this.zoomAt = this.pointOf(event);
    this.goSoon();
  }

  /** How much nearer the wheel has asked for that is still to come, as a logarithm, and where to. */
  private zoomOwed = 0;
  private zoomAt: ViewPoint = { x: 0, y: 0 };
  /** How far a hand has gone to turn and to tip the view that it is still to follow. */
  private readonly turning = new HandFollowing();
  /** The view as it is where the hand that slides it was heard last; null once it is there. */
  private slide: (() => TableCameraView) | null = null;
  private viewFrame: number | null = null;
  private viewSince: number | null = null;

  /** Has the view go on with the next picture to where hands have asked it to be. */
  private goSoon(): void {
    this.viewSince ??= performance.now();
    this.viewFrame ??= requestAnimationFrame((time) => this.goOn(time));
  }

  /**
   * Brings the view a part of the way hands have asked for, once to a picture however often they are heard, and has that
   * very picture drawn from there rather than the next.
   */
  private goOn(time: number): void {
    this.viewFrame = null;
    if (this.gone) return;
    const took = Math.max(0, time - (this.viewSince ?? time));
    this.viewSince = time;
    if (this.slide) this.moved.set(this.slide());
    this.slide = null;
    this.turnOn(took);
    this.zoomOn(took);
    const isThere = this.zoomOwed === 0 && this.turning.isAtRest;
    if (isThere) this.viewSince = null;
    else this.goSoon();
    if (!this.engine) return;
    this.aim(this.engine);
    this.drawSoon();
  }

  /** Has the view be where hands have asked it to be at once, for a press that comes now to land on what is seen there. */
  settle(): void {
    if (this.viewFrame === null) return;
    if (this.slide) this.moved.set(this.slide());
    const isTurning = !this.turning.isAtRest;
    const { across, down } = this.turning.finish();
    this.standStill();
    if (isTurning) this.moved.set(viewTurned(this.view(), this.layout(), across, down));
  }

  /** Lets go of all that was asked of the view and is still to come. */
  private standStill(): void {
    this.turning.forget();
    [this.slide, this.zoomOwed] = [null, 0];
  }

  private turnOn(took: number): void {
    if (this.turning.isAtRest) return;
    const { across, down } = this.motion.enabled() ? this.turning.goOn(took) : this.turning.finish();
    this.moved.set(viewTurned(this.view(), this.layout(), across, down));
  }

  private zoomOn(took: number): void {
    if (this.zoomOwed === 0) return;
    const isNear = Math.abs(this.zoomOwed) < 0.003;
    const part = isNear ? this.zoomOwed : this.zoomOwed * (1 - Math.exp(-took / ZOOM_EASING_MS));
    this.zoomOwed -= part;
    if (isNear) this.zoomOwed = 0;
    if (part !== 0) this.zoom(Math.exp(part), this.zoomAt);
  }

  /** Goes over the floor to the right and ahead, by so many pixels as they are seen in the middle. */
  goOver(right: number, ahead: number): void {
    this.moved.set(viewGone(this.view(), this.layout(), right, ahead));
  }

  /** Turns the view by so many degrees clockwise about what is in its middle. */
  turn(deg: number): void {
    this.moved.set(viewTwisted(this.view(), this.layout(), deg));
  }

  /** Brings the view nearer to a point of it, or to its middle, by as many times. */
  zoom(by: number, at: ViewPoint = { x: this.size().width / 2, y: this.size().height / 2 }): void {
    this.moved.set(viewZoomed(this.view(), this.layout(), at, by));
  }

  /** Slides the view until a point of the floor is in its middle. */
  bringIntoView(floor: ViewPoint): void {
    this.standStill();
    this.moved.set(viewOver(this.view(), this.layout(), floor));
  }

  /** Shows the whole map again, seen the way it is seen now. */
  showWhole(): void {
    this.standStill();
    this.moved.set(viewOfWhole(this.layout(), this.view()));
  }
}

/** How many times nearer a notch of the wheel brings the view, and how soon it comes there, in milliseconds. */
const ZOOM_BY = 1.18;
const ZOOM_EASING_MS = 55;

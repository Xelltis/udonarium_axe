import { DOCUMENT, NgTemplateOutlet, PercentPipe } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RASTER_IMAGE_LOADER } from '@axe/application/file/raster-image-loader';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ModelPreviews } from '@axe/application/tabletop/model-previews';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ShortcutScopeService } from '@axe/application/ui/shortcut-scope.service';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { isTypingTarget } from '@axe/core/input/typing-target';
import { ImageStorage } from '@axe/core/storage/image-storage';
import type { MapDraft } from '@axe/core/storage/map-draft-store';
import { clamp } from '@axe/core/util/clamp';
import { PERF_MAP_EDITOR_DRAW, perfCounters } from '@axe/core/util/perf-counters';
import { formatSnapshotSavedAt } from '@axe/core/util/snapshot-format';
import { fitImageSize } from '@axe/domain/map-editor/editor-hit-test';
import { DEFAULT_FUNCTION_ROLE, functionRoleLabelKey } from '@axe/domain/map-editor/function-layer';
import { LEAST_GARDEN } from '@axe/domain/map-editor/garden-making';
import { pointToCell, WIDEST_BRUSH } from '@axe/domain/map-editor/grid-cells';
import { RELIEF_BRUSH_KINDS, ReliefBrush } from '@axe/domain/map-editor/relief';
import { type CellBox, cellsInBox, cellsOfBox } from '@axe/domain/map-editor/rooms';
import {
  ImageItem,
  MapLayer,
  MapScene,
  newId,
  sceneHeightPx,
  sceneWidthPx,
  StrokeDash,
} from '@axe/domain/map-editor/scene';
import { guessLineWidth, useTextMeasurer } from '@axe/domain/map-editor/scene-geometry';
import { removeText, updateText } from '@axe/domain/map-editor/scene-ops';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { regularPolygonPoints, starPoints } from '@axe/domain/map-editor/shape-points';
import { LEAST_SHIP } from '@axe/domain/map-editor/ship-making';
import { LEAST_SOFT_RADIUS, MOST_SOFT_RADIUS } from '@axe/domain/map-editor/soft-paint';
import { SLAB_COLOUR } from '@axe/domain/map-editor/storeys';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { thingAlong } from '@axe/domain/map-editor/thing-ray';
import { TOWER_REACH } from '@axe/domain/map-editor/tower-hull';
import { cellCenterOf, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import type { GroundPoint } from '@axe/domain/tabletop/ground/ground-along';
import { GROUND_PAINT_LAYERS } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import { isNoLook, isOfFloor, MapBoardPictures } from '@axe/features/map-editor/editor/map-board-pictures';
import { MapEditorDraftsService } from '@axe/features/map-editor/editor/map-editor-drafts.service';
import {
  FunctionApplyResult,
  MapEditorFilesService,
  type Strangers,
} from '@axe/features/map-editor/editor/map-editor-files.service';
import { type FingersMove, MapEditorFingers } from '@axe/features/map-editor/editor/map-editor-fingers';
import { MapEditorFunctionPaintComponent } from '@axe/features/map-editor/editor/map-editor-function-paint.component';
import { MapEditorGardenBarComponent } from '@axe/features/map-editor/editor/map-editor-garden-bar.component';
import { MapEditorGardenToolComponent } from '@axe/features/map-editor/editor/map-editor-garden-tool.component';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { MapEditorGesture } from '@axe/features/map-editor/editor/map-editor-gesture';
import { ViewGlide } from '@axe/features/map-editor/editor/map-editor-glide';
import { LIGHTS_TO_SEE_IN, MapEditorGuests, type SeenIn } from '@axe/features/map-editor/editor/map-editor-guests';
import { MapEditorHintsComponent } from '@axe/features/map-editor/editor/map-editor-hints.component';
import { MapEditorImageCache } from '@axe/features/map-editor/editor/map-editor-image-cache';
import { MapEditorLayerDrawerComponent } from '@axe/features/map-editor/editor/map-editor-layer-drawer.component';
import { MapEditorLookToolComponent } from '@axe/features/map-editor/editor/map-editor-look-tool.component';
import { lookPictureUrl, MapEditorLooks } from '@axe/features/map-editor/editor/map-editor-looks';
import { MapEditorPointer } from '@axe/features/map-editor/editor/map-editor-pointer';
import { MapEditorPyramidToolComponent } from '@axe/features/map-editor/editor/map-editor-pyramid-tool.component';
import { MapEditorPyramids } from '@axe/features/map-editor/editor/map-editor-pyramids';
import { MapEditorRoomBarComponent } from '@axe/features/map-editor/editor/map-editor-room-bar.component';
import { MapEditorRoomCardComponent } from '@axe/features/map-editor/editor/map-editor-room-card.component';
import { MapEditorRoomToolComponent } from '@axe/features/map-editor/editor/map-editor-room-tool.component';
import { type BuildKeys, MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorScene3d } from '@axe/features/map-editor/editor/map-editor-scene-3d';
import { MapEditorSelectedItemComponent } from '@axe/features/map-editor/editor/map-editor-selected-item.component';
import { MapEditorSewerToolComponent } from '@axe/features/map-editor/editor/map-editor-sewer-tool.component';
import { LEAST_SEWER, MapEditorSewers } from '@axe/features/map-editor/editor/map-editor-sewers';
import { MapEditorShelfComponent } from '@axe/features/map-editor/editor/map-editor-shelf.component';
import { MapEditorShipToolComponent } from '@axe/features/map-editor/editor/map-editor-ship-tool.component';
import { MapEditorShips } from '@axe/features/map-editor/editor/map-editor-ships';
import { mapEditorKeyDown, mapEditorKeyUp } from '@axe/features/map-editor/editor/map-editor-shortcut';
import { MapEditorStampPickerComponent } from '@axe/features/map-editor/editor/map-editor-stamp-picker.component';
import {
  EditorTool,
  LineKind,
  MapEditorState,
  ShapeGeneratorKind,
} from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStepToolComponent } from '@axe/features/map-editor/editor/map-editor-step-tool.component';
import { MapEditorSteps } from '@axe/features/map-editor/editor/map-editor-steps';
import { MapEditorStoreyPickerComponent } from '@axe/features/map-editor/editor/map-editor-storey-picker.component';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import {
  MapEditorTextBoxComponent,
  MapEditorTextBoxEdit,
} from '@axe/features/map-editor/editor/map-editor-text-box.component';
import { MapEditorTexturePickerComponent } from '@axe/features/map-editor/editor/map-editor-texture-picker.component';
import { MapEditorThingBarComponent } from '@axe/features/map-editor/editor/map-editor-thing-bar.component';
import { MapEditorThingDetailsComponent } from '@axe/features/map-editor/editor/map-editor-thing-details.component';
import { type HandKeys, MapEditorThingHands } from '@axe/features/map-editor/editor/map-editor-thing-hands';
import { MapEditorThingListComponent } from '@axe/features/map-editor/editor/map-editor-thing-list.component';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { MapEditorTowerToolComponent } from '@axe/features/map-editor/editor/map-editor-tower-tool.component';
import { MapEditorTowers } from '@axe/features/map-editor/editor/map-editor-towers';
import {
  MapEditorView3dComponent,
  type View3dLight,
} from '@axe/features/map-editor/editor/map-editor-view-3d.component';
import { MapEditorViewPadComponent } from '@axe/features/map-editor/editor/map-editor-view-pad.component';
import { FloorPainter } from '@axe/infrastructure/map-editor/floor-painter';
import {
  type MapGuest,
  renderDarkness,
  renderPatches,
  renderPieces,
} from '@axe/infrastructure/map-editor/render-guests';
import { renderLooks } from '@axe/infrastructure/map-editor/render-looks';
import {
  type EditorOverlay,
  type OverlayImage,
  type OverlayStamp,
  renderOverlay,
} from '@axe/infrastructure/map-editor/render-overlay';
import { renderRoomMarks, type RoomMarks } from '@axe/infrastructure/map-editor/render-rooms';
import { renderScene } from '@axe/infrastructure/map-editor/render-scene';
import { drawStoreyFloor, veilUnder } from '@axe/infrastructure/map-editor/render-storeys';
import { renderThingMarks, renderThings } from '@axe/infrastructure/map-editor/render-things';
import type { Table3dFloorCanvas, Table3dLightMap } from '@axe/infrastructure/table-3d/table-3d-port';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { askPanelNarrowBelow, injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { KeepTouchDirective } from '@axe/ui/directives/keep-touch.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The SVG polygon points for the icon of a generated shape, drawn in a 24 by 24 box; empty for
 * shapes that are not polygons or stars.
 */
export function buildShapeKindPoints(kind: ShapeGeneratorKind): string {
  const cx = 12;
  const cy = 12;
  const r = 9;
  let flat: number[];
  if (kind === 'triangle') flat = regularPolygonPoints(cx, cy, r, 3, -Math.PI / 2);
  else if (kind === 'pentagon') flat = regularPolygonPoints(cx, cy, r, 5, -Math.PI / 2);
  else if (kind === 'hexagon') flat = regularPolygonPoints(cx, cy, r, 6, 0);
  else if (kind === 'star5') flat = starPoints(cx, cy, r, r * 0.382, 5, -Math.PI / 2);
  else if (kind === 'star6') flat = starPoints(cx, cy, r, r * 0.577, 6, -Math.PI / 2);
  else return '';
  const pairs: string[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    pairs.push(`${flat[i].toFixed(2)},${flat[i + 1].toFixed(2)}`);
  }
  return pairs.join(' ');
}

/** The hours of the day a map may be seen in, and how dark it is then away from the lamps. */
const HOURS_TO_SEE_IN: Readonly<Record<Exclude<SeenIn, 'plain' | 'table'>, { hour: number; dark: number }>> = {
  dawn: { hour: 6.5, dark: 0.12 },
  noon: { hour: 12, dark: 0 },
  dusk: { hour: 17.6, dark: 0.22 },
  night: { hour: 23, dark: 0.55 },
};

/** No pieces of the table: over a storey none are shown. */
const NO_GUESTS: readonly MapGuest[] = [];

/** What is shown of the rectangle a look is being laid over, and of the look in hand. */
function lookMarksOf(box: CellBox | null, picked: ReadonlySet<number> | null, grid: CellGrid): RoomMarks {
  if (!box) return { draft: null, picked, over: null };
  const size = `${box.width}×${box.height}`;
  return { draft: { edge: [], inside: cellsInBox(box, grid), size, isTooSmall: false }, picked: null, over: null };
}

/** Tools of one kind of work, as one button of the rail. */
interface ToolGroup {
  readonly id: string;
  readonly icon: string;
  readonly labelKey: string;
  readonly tools: readonly EditorTool[];
}

/** The least and the most the map is zoomed to. */
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;
/** How much of the map's side what tells of the things takes, with a little room beside it, in pixels. */
const ASIDE_PX = 280;
/** About how far the bar over what is picked reaches to either side of it, in pixels. */
const HALF_BAR_PX = 190;
/** How far a pointer goes, in pixels, before what it took off the shelf is carried rather than chosen. */
const CARRIED_PX = 6;
/**
 * How large the longer side of what is laid over the floor in three dimensions is at most, in pixels, and how far over
 * it it lies.
 */
const LONGEST_OVER_PX = 2048;
const OVER_FLOOR_PX = 0.6;
/**
 * How much higher than the floor of a storey, which stands over the tops of the walls under it, what is laid over it
 * is, in cells.
 */
const OVER_SLAB = 0.03;
/** How long the map is left alone after a change before its layers are drawn small, in milliseconds. */
const REST_MS = 250;
/** How large the longer side of the darkness laid over the map is at most, in pixels: it is soft all over. */
const LONGEST_DARKNESS_PX = 1024;
/** Where a pointer over the sky is taken to be: off the map, where no tool has anything to do. */
const OFF_THE_MAP = { x: -1e6, y: -1e6 };
/** How small text is typed at most on a map seen from afar, as a share of its size on the map, for it to be read at all. */
const LEAST_TEXT_SCALE = 0.5;
/** How many times nearer a press of the button brings a map seen in three dimensions. */
const BUTTON_ZOOM_BY = 1.3;
/** How far a notch of the wheel turns what is held, in degrees, and how much larger or smaller it makes it with Shift. */
const WHEEL_TURN_DEG = 15;
const WHEEL_SIZE_BY = 1.1;
/** How many times nearer a notch of the wheel brings the map with an empty hand. */
const WHEEL_ZOOM_BY = 1.1;
/** The margin round the map in the view, as the stage pads it. */
const STAGE_MARGIN_PX = 40;
/**
 * How wide the editor must be for its tools, its shelf and its map to stand side by side, in px, the map no
 * less than 380 of it. Narrower, as on a phone, the map is over the tools and the shelf under them.
 */
const SIDE_BY_SIDE_FROM_PX = 68 + 244 + 380;

const ERASER_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M20 20H7L3 16l10-10 7 7-2.5 2.5"/>' +
  '<path d="M6.0 20l4-4"/>' +
  '</svg>';

const SELECT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">' +
  '<path d="M7 2 L7 19 L11.3 15.4 L13.9 21.3 L16.6 20.1 L14 14.3 L19.5 13.8 Z"/>' +
  '</svg>';

const STEPS_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">' +
  '<path d="M2 20h5v-5h5v-5h5V5h5"/>' +
  '</svg>';

const FILL_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M10 4 L4 10 L11 17 L18 10 L12 4 Z"/>' +
  '<path d="M10 4 L8 2 A 1.8 1.8 0 1 0 5.5 4.5"/>' +
  '<path d="M20.5 13 C 22 15 22.5 16 22.5 17 A 2 2 0 0 1 18.5 17 C 18.5 16 19 15 20.5 13 Z" fill="currentColor" stroke="none"/>' +
  '</svg>';

interface ToolDef {
  tool: EditorTool;
  icon: string;
  key: string;
  svg?: SafeHtml;
  /** The name to show, where the tool stands on the rail for more than itself. */
  label?: string;
  /** The tools this one stands for, so that the rail stays lit while they are in hand. */
  covers?: readonly EditorTool[];
}

/** The markup of the icon of a generated shape, in a 24 by 24 box. */
export function shapeKindSvgMarkup(kind: ShapeGeneratorKind): string {
  let inner: string;
  if (kind === 'rect') {
    inner = '<rect x="4" y="6" width="16" height="12" fill="none" stroke="currentColor" stroke-width="2"/>';
  } else if (kind === 'ellipse') {
    inner = '<ellipse cx="12" cy="12" rx="8" ry="6" fill="none" stroke="currentColor" stroke-width="2"/>';
  } else {
    const pts = buildShapeKindPoints(kind);
    inner = `<polygon points="${pts}" fill="none" stroke="currentColor" stroke-width="2"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24">${inner}</svg>`;
}

/** The markup of the icon of a kind of line, in a 24 by 24 box. */
export function lineKindSvgMarkup(kind: LineKind): string {
  let inner: string;
  if (kind === 'straight') {
    inner = '<line x1="4" y1="18" x2="20" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  } else if (kind === 'curve') {
    inner =
      '<path d="M3 18 C 7 4 13 22 21 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  } else if (kind === 'closedCurve') {
    inner =
      '<path d="M12 4 C 17 2 21 6 19 10 C 18 12 21 14 18 17 C 15 20 9 21 6 17 C 3 13 7 12 5 9 C 3 6 8 5 12 4 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>';
  } else {
    inner =
      '<polyline points="3,18 9,8 15,14 21,5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24">${inner}</svg>`;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-panel',
  templateUrl: './map-editor-panel.component.html',
  host: {
    class: 'block h-full',
    tabindex: '0',
    '(keydown)': 'onKeyDown($event)',
    '(keyup)': 'onKeyUp($event)',
    // A key let go of elsewhere is never heard of here.
    '(focusout)': 'onFocusOut($event)',
    '(window:blur)': 'glide.stop()',
  },
  providers: [
    MapEditorState,
    MapEditorThings,
    MapEditorRooms,
    MapEditorGardens,
    MapEditorShips,
    MapEditorTowers,
    MapEditorSewers,
    MapEditorPyramids,
    MapEditorLooks,
    MapEditorFilesService,
    MapEditorDraftsService,
    MapEditorGuests,
    MapEditorScene3d,
    MapEditorSteps,
    MapEditorStoreys,
    ModelPreviews,
  ],
  imports: [
    KeepTouchDirective,
    FormsModule,
    PercentPipe,
    TranslocoModule,
    MapEditorLayerDrawerComponent,
    MapEditorStampPickerComponent,
    MapEditorTextBoxComponent,
    MapEditorTexturePickerComponent,
    MapEditorFunctionPaintComponent,
    MapEditorSelectedItemComponent,
    MapEditorShelfComponent,
    MapEditorLookToolComponent,
    MapEditorStepToolComponent,
    MapEditorStoreyPickerComponent,
    MapEditorViewPadComponent,
    MapEditorGardenBarComponent,
    MapEditorGardenToolComponent,
    MapEditorShipToolComponent,
    MapEditorTowerToolComponent,
    MapEditorSewerToolComponent,
    MapEditorPyramidToolComponent,
    MapEditorRoomBarComponent,
    MapEditorRoomCardComponent,
    MapEditorRoomToolComponent,
    MapEditorThingBarComponent,
    MapEditorThingDetailsComponent,
    MapEditorThingListComponent,
    MapEditorHintsComponent,
    NgTemplateOutlet,
    MapEditorView3dComponent,
  ],
})
export class MapEditorPanelComponent {
  protected readonly state = inject(MapEditorState);
  protected readonly things = inject(MapEditorThings);
  protected readonly rooms = inject(MapEditorRooms);
  protected readonly gardens = inject(MapEditorGardens);
  protected readonly ships = inject(MapEditorShips);
  protected readonly towers = inject(MapEditorTowers);
  protected readonly sewers = inject(MapEditorSewers);
  protected readonly pyramids = inject(MapEditorPyramids);
  protected readonly looks = inject(MapEditorLooks);
  protected readonly steps = inject(MapEditorSteps);
  protected readonly storeys = inject(MapEditorStoreys);
  private readonly files = inject(MapEditorFilesService);
  protected readonly scene3d = inject(MapEditorScene3d);
  protected readonly drafts = inject(MapEditorDraftsService);
  protected readonly guests = inject(MapEditorGuests);
  private readonly table3d = inject(Table3dService);
  /** Whether what is shown on the map besides what it is made of is laid open to choose. */
  protected readonly shownMenuOpen = signal(false);
  /** The light the map is seen in, as the table has it, with the lamps of the map lit; null for clear daylight. */
  protected readonly light = computed<View3dLight | null>(() => {
    const seenIn = this.guests.light();
    if (seenIn === 'plain') return null;
    if (seenIn === 'table') {
      const { darknessEnabled, darknessLevel } = this.tabletop.currentTableFields();
      const map = darknessEnabled ? this.darknessOf(darknessLevel) : null;
      return { sky: this.table3d.skyLight(), weather: this.table3d.weather(), map };
    }
    const { hour, dark } = HOURS_TO_SEE_IN[seenIn];
    return { sky: skyLightAt(hour / 24, true), weather: null, map: dark > 0 ? this.darknessOf(dark) : null };
  });
  protected readonly lightsToSeeIn = LIGHTS_TO_SEE_IN;
  /** What may be shown on the map or left out, besides what it is made of. */
  protected readonly shownChoices = [
    {
      id: 'lowWalls',
      only3d: true,
      on: () => this.scene3d.lowersWalls(),
      set: (on: boolean) => this.scene3d.lowersWalls.set(on),
    },
    { id: 'guests', only3d: false, on: () => this.guests.shown(), set: (on: boolean) => this.guests.shown.set(on) },
    {
      id: 'grid',
      only3d: false,
      on: () => this.isGridShown(),
      set: () => this.state.toggleGrid(),
    },
  ];
  protected readonly isGridShown = computed(() => {
    this.state.sceneTick();
    return this.state.current.gridVisible;
  });
  private darknessDrawn = 0;

  /** How dark the map is away from the lamps, for one as dark as this all over. */
  private darknessOf(level: number): Table3dLightMap | null {
    const { cellPx } = this.state.current;
    const lamps = [
      ...this.guests.lamps(),
      ...this.things
        .seen()
        .filter(({ look }) => look.light.enabled)
        .map(({ x, y, look: { light } }) => ({ x, y, bright: light.brightRadius, dim: light.dimRadius })),
    ];
    // The darkness covers the picture of the map, whose corner is not the table's own on hexes.
    const corner = this.state.tableCorner();
    const [offX, offY] = [corner.x / cellPx, corner.y / cellPx];
    const onPicture = lamps.map((lamp) => ({ ...lamp, x: lamp.x + offX, y: lamp.y + offY }));
    const size = { width: this.widthPx(), height: this.heightPx() };
    const scale = Math.min(1, LONGEST_DARKNESS_PX / Math.max(size.width, size.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(size.width * scale));
    canvas.height = Math.max(1, Math.round(size.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(canvas.width / size.width, 0, 0, canvas.height / size.height, 0, 0);
    renderDarkness(ctx, size, onPicture, cellPx, level);
    const revision = ++this.darknessDrawn;
    return { canvas, box: { x: 0 - corner.x, y: 0 - corner.y, ...size }, revision, darkness: level };
  }

  /** Whether the map is seen in three dimensions, as it will stand on the table, or from straight above. */
  protected readonly in3d = signal(false);
  protected readonly view3d = viewChild(MapEditorView3dComponent);
  /** Where a point over the map shows in three dimensions, given in cells. */
  protected readonly placeIn3d = computed(() => {
    const view = this.view3d();
    if (!view) return null;
    this.state.sceneTick();
    const { cellPx } = this.state.current;
    return (x: number, y: number, z: number) => view.placeOf(x * cellPx, y * cellPx, z * cellPx);
  });
  /** Where the text being typed shows on the ground in three dimensions, and how large. */
  protected readonly textIn3d = computed(() => {
    const [editing, placeOf] = [this.editingText(), this.placeIn3d()];
    if (!editing || !placeOf) return null;
    const { cellPx } = this.state.current;
    const { x, y } = this.state.onTable(editing.x, editing.y);
    const height = this.scene3d.heightAt()(x, y);
    const [at, along] = [placeOf(x, y, height), placeOf(x + 1, y, height)];
    return { ...at, scale: Math.max(LEAST_TEXT_SCALE, Math.hypot(along.x - at.x, along.y - at.y) / cellPx) };
  });
  /** What is laid over the floor in three dimensions while the map is worked on, and how often it was drawn. */
  protected readonly over3d = signal<Table3dFloorCanvas | null>(null);
  /** How the panel is laid out for the room it has: on a narrow one, what tells of the things takes the place of the shelf. */
  protected readonly body = injectPanelBodyFit();
  /** Whether the details of what is picked are laid open, and whether the list of everything set down is. */
  protected readonly detailsOpen = signal(true);
  protected readonly listOpen = signal(false);
  protected readonly showsDetails = computed(
    () => this.detailsOpen() && this.state.tool() === 'select' && !this.handling() && this.things.picked().length > 0
  );
  /** Whether the settings of the room picked are shown, beside the map as the details of things are. */
  protected readonly showsRoom = computed(
    () => this.detailsOpen() && this.state.tool() === 'room' && !this.handling() && this.rooms.room() !== null
  );
  /**
   * Whether what tells of the things stands at the left of the map rather than at its right, as it does while
   * what is picked would be hidden under it there. It is weighed as something is picked or let go of, and not
   * as the map is moved about, so that it does not leap from side to side.
   */
  protected readonly asideLeft = signal(false);
  /** Whether the layers are laid open over the map, where the tool in hand has to do with them. */
  protected readonly layersOpen = signal(true);
  private readonly panelService = inject(PanelService);
  private readonly tabletop = inject(TabletopService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly modalService = inject(ModalService);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly t = inject(TRANSLATE_FN);
  private readonly confirm = inject(ConfirmService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly loadImage = inject(RASTER_IMAGE_LOADER);

  private readonly board = viewChild<ElementRef<HTMLCanvasElement>>('board');
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private readonly stage = viewChild<ElementRef<HTMLDivElement>>('stage');
  /** Where the map is shown, whichever way it is seen. */
  private readonly mapArea = viewChild<ElementRef<HTMLDivElement>>('mapArea');

  protected readonly tools: ToolDef[] = [
    { tool: 'select', icon: '', key: 'V', svg: this.sanitizer.bypassSecurityTrustHtml(SELECT_SVG) },
    { tool: 'room', icon: 'meeting_room', key: 'D' },
    { tool: 'wall', icon: 'border_outer', key: 'W' },
    { tool: 'garden', icon: 'park', key: 'N' },
    { tool: 'ship', icon: 'sailing', key: 'Y' },
    { tool: 'tower', icon: 'castle', key: 'O' },
    { tool: 'sewer', icon: 'water', key: 'J' },
    { tool: 'pyramid', icon: 'stairs', key: 'M' },
    { tool: 'cellPaint', icon: 'edit', key: 'B' },
    {
      tool: 'cellErase',
      icon: '',
      key: 'E',
      svg: this.sanitizer.bypassSecurityTrustHtml(ERASER_SVG),
    },
    { tool: 'fill', icon: '', key: 'G', svg: this.sanitizer.bypassSecurityTrustHtml(FILL_SVG) },
    { tool: 'freehand', icon: 'gesture', key: 'F' },
    { tool: 'line', icon: 'show_chart', key: 'L' },
    { tool: 'shape', icon: 'category', key: 'R' },
    { tool: 'polygon', icon: 'polyline', key: 'P' },
    { tool: 'text', icon: 'title', key: 'T' },
    { tool: 'stamp', icon: 'approval', key: 'S' },
    { tool: 'image', icon: 'image', key: 'I' },
    {
      tool: 'functionPaint',
      icon: 'dashboard_customize',
      key: 'K',
      label: 'feature.mapEditor.tools.function',
      covers: ['functionErase'],
    },
    { tool: 'steps', icon: '', key: 'U', svg: this.sanitizer.bypassSecurityTrustHtml(STEPS_SVG) },
    { tool: 'relief', icon: 'landscape', key: 'H' },
    { tool: 'look', icon: 'water_drop', key: 'A' },
  ];

  /** The tools as they stand on the rail, those of one kind of work together under one name. */
  private readonly allGroups: readonly ToolGroup[] = [
    { id: 'place', icon: 'chair', labelKey: 'feature.mapEditor.tools.select', tools: ['select'] },
    {
      id: 'building',
      icon: 'meeting_room',
      labelKey: 'feature.mapEditor.tools.building',
      tools: ['room', 'wall', 'garden', 'ship', 'tower', 'sewer', 'pyramid'],
    },
    {
      id: 'floor',
      icon: 'grid_on',
      labelKey: 'feature.mapEditor.tools.floor',
      tools: ['cellPaint', 'fill', 'cellErase'],
    },
    {
      id: 'draw',
      icon: 'draw',
      labelKey: 'feature.mapEditor.tools.draw',
      tools: ['line', 'shape', 'polygon', 'freehand', 'text', 'stamp', 'image'],
    },
    { id: 'relief', icon: 'landscape', labelKey: 'feature.mapEditor.tools.ground', tools: ['steps', 'relief'] },
    { id: 'look', icon: 'water_drop', labelKey: 'feature.mapEditor.tools.look', tools: ['look'] },
    {
      id: 'function',
      icon: 'dashboard_customize',
      labelKey: 'feature.mapEditor.tools.function',
      tools: ['functionPaint', 'functionErase'],
    },
    { id: 'settings', icon: 'settings', labelKey: 'feature.mapEditor.tools.settings', tools: ['settings'] },
  ];
  /** The groups there is anything to do with on the storey in hand, each with the tools of it there is. */
  protected readonly toolGroups = computed<readonly ToolGroup[]>(() =>
    this.allGroups
      .map((group) => ({ ...group, tools: group.tools.filter((tool) => this.state.mayUse(tool)) }))
      .filter(({ tools }) => tools.length > 0)
  );
  /** The tool of each group last in hand, which the group's own button takes up again. */
  private readonly lastOfGroup = new Map<string, EditorTool>();

  protected readonly groupInHand = computed<ToolGroup>(
    () => this.toolGroups().find(({ tools }) => tools.includes(this.state.tool())) ?? this.toolGroups()[0]
  );

  /** The tools of the group in hand to choose among; none for a group of one, or whose own settings choose. */
  protected readonly toolsOfGroup = computed<readonly ToolDef[]>(() => {
    const { id, tools } = this.groupInHand();
    if (id === 'function' || tools.length < 2) return [];
    return tools.flatMap((tool) => this.tools.filter((def) => def.tool === tool));
  });

  /** Whether the layers have anything to do with the work in hand: what is set down on the map lies on none. */
  protected readonly showsLayers = computed(
    () => !['place', 'building', 'settings'].includes(this.groupInHand().id) || this.state.selection() !== null
  );

  protected readonly fileMenuOpen = signal(false);

  protected takeUpGroup({ id, tools }: ToolGroup): void {
    const last = this.lastOfGroup.get(id);
    this.setTool(last && tools.includes(last) ? last : tools[0]);
  }

  protected toolKeysOf({ tools }: ToolGroup): string {
    return this.tools
      .filter(({ tool }) => tools.includes(tool))
      .map(({ key }) => key)
      .join('・');
  }

  protected readonly reliefKinds = RELIEF_BRUSH_KINDS;
  protected readonly reliefPaintLayers = GROUND_PAINT_LAYERS;

  protected toolLabelKey(def: ToolDef): string {
    return def.label ?? 'feature.mapEditor.tools.' + def.tool;
  }

  protected isToolInHand(def: ToolDef): boolean {
    const held = this.state.tool();
    return held === def.tool || (def.covers?.includes(held) ?? false);
  }

  protected readonly dashKinds: StrokeDash[] = ['solid', 'dashed', 'dotted', 'dashdot', 'longdash'];
  protected readonly lineKinds: LineKind[] = ['straight', 'polyline', 'curve', 'closedCurve'];

  protected readonly shapeKinds: ShapeGeneratorKind[] = [
    'rect',
    'ellipse',
    'triangle',
    'pentagon',
    'hexagon',
    'star5',
    'star6',
    'balloon',
  ];

  protected readonly gridTypeOptions: { type: GridType; label: string }[] = [
    { type: GridType.SQUARE, label: 'gridSquare' },
    { type: GridType.HEX_VERTICAL, label: 'gridHexV' },
    { type: GridType.HEX_HORIZONTAL, label: 'gridHexH' },
  ];

  protected readonly GridType = GridType;
  protected readonly widestBrush = WIDEST_BRUSH;
  protected readonly leastSoftRadius = LEAST_SOFT_RADIUS;
  protected readonly mostSoftRadius = MOST_SOFT_RADIUS;

  private readonly shortcutToTool = new Map<string, EditorTool>(this.tools.map((d) => [d.key, d.tool]));
  private readonly toolKeys = new Set(this.shortcutToTool.keys());

  private readonly images = new MapEditorImageCache(
    (identifier) => this.imageStorage.get(identifier)?.url,
    this.loadImage
  );

  /** How many layers of each kind this panel has named, which numbers the next one. */
  private shapeLayerCounter = 0;
  private imageLayerCounter = 0;
  private stampLayerCounter = 0;

  /** The gesture under way, holding values only between press and release. */
  private readonly gesture = new MapEditorGesture();

  /** What a press, a drag and a release on the board do with the tool in hand. */
  private readonly pointer = new MapEditorPointer(this.state, this.gesture, {
    draftChanged: () => this.bumpDraft(),
    startText: (x, y) => this.startTextEdit(x, y, null, null, ''),
    placeImage: (x, y) => void this.placeImageAt(x, y),
    shapeLayerName: () => this.shapeLayerName(),
    stampLayerName: () => this.stampLayerName(),
  });

  /** What a press, a drag and a release on the board do to the things set down on the map. */
  private readonly hands = new MapEditorThingHands(this.things);
  /** Whether a hand is carrying things or turning one, while which nothing is laid over them. */
  protected readonly handling = signal(false);

  /**
   * The cell the pointer is over, which the view draws a marker on.
   *
   * A pointer crossing one cell reports the same cell many times over, and each of those was a
   * fresh answer that set the whole view to work again.
   */
  protected readonly cursorCell = signal<{ col: number; row: number } | null>(null, {
    equal: (a, b) => a === b || (a !== null && b !== null && a.col === b.col && a.row === b.row),
  });
  protected readonly spacePan = signal(false);
  protected readonly panning = signal(false);
  protected readonly draftCount = signal(0);
  /** The text being typed onto the map, and the text item it will replace, where it edits one. */
  protected readonly editingText = signal<
    (MapEditorTextBoxEdit & { layerId: string | null; itemId: string | null }) | null
  >(null);
  protected readonly textDraft = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = transientSignal('', 2500);
  protected readonly errorNotice = transientSignal('', 2500);
  /** What takes the map just put out back off the table, for as long as the notice of it offers to. */
  protected readonly offersTakeBack = transientSignal<(() => void) | null>(null, 8000);
  protected readonly exportScale = signal(1);
  /** Whether what stands on the map is drawn into the picture saved of it. */
  protected readonly exportsThings = signal(true);

  protected readonly isGameMaster = computed(() => this.rolePermission.isGameMaster());

  protected readonly widthPx = computed(() => {
    this.state.sceneTick();
    return sceneWidthPx(this.state.current);
  });

  protected readonly heightPx = computed(() => {
    this.state.sceneTick();
    return sceneHeightPx(this.state.current);
  });

  protected readonly sceneInfo = computed(() => {
    this.state.sceneTick();
    const s = this.state.current;
    return { cols: s.cols, rows: s.rows, cellPx: s.cellPx };
  });

  /** The layers as small pictures, made afresh once the map has been left alone for a moment. */
  protected readonly layerThumbnails = computed<Map<string, string>>(() => {
    this.rested();
    this.images.tick();
    return untracked(() => {
      const map = new Map<string, string>();
      for (const layer of this.state.layersTopFirst()) {
        const url = this.renderLayerThumb(layer);
        if (url) map.set(layer.id, url);
      }
      return map;
    });
  });
  /** How often the map came to rest after it was changed. */
  private readonly rested = signal(0);

  protected readonly canvasCursor = computed(() => {
    if (this.spacePan()) return this.panning() ? 'grabbing' : 'grab';
    if (this.state.tool() === 'select') return 'default';
    if (this.state.tool() === 'garden') return this.gardens.mayMove() ? 'move' : 'crosshair';
    const under = this.rooms.under();
    if (this.state.tool() !== 'room' || !under) return 'crosshair';
    return under === 'room' ? 'move' : 'pointer';
  });

  protected readonly canFinishDraft = computed(() => {
    const n = this.draftCount();
    const tool = this.state.tool();
    if (tool === 'polygon') return n >= 3;
    return n >= 2;
  });

  constructor() {
    askPanelNarrowBelow(() => SIDE_BY_SIDE_FROM_PX);
    this.destroyRef.onDestroy(() => this.glide.stop());
    effect((onCleanup) => {
      this.state.sceneTick();
      const resting = setTimeout(() => this.rested.update((times) => times + 1), REST_MS);
      onCleanup(() => clearTimeout(resting));
    });
    inject(ShortcutScopeService).hold('mapEditor', this.destroyRef);
    this.state.layerNameOf = (kind, role) => {
      if (role === 'ambience') return this.t(`feature.ambience.kind.${this.looks.kind()}`);
      return this.t(role === undefined ? `feature.mapEditor.layers.kinds.${kind}` : functionRoleLabelKey(role));
    };
    afterNextRender(() => {
      void this.takeUpTable();
      this.fitToView(1);
      this.draw();
      this.keepInView();
    });
    const stopMeasuring = useTextMeasurer((text, fontSize, bold, italic) => {
      const ctx = this.board()?.nativeElement.getContext('2d');
      if (!ctx) return guessLineWidth(text, fontSize);
      ctx.save();
      ctx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${fontSize}px sans-serif`;
      const width = ctx.measureText(text).width;
      ctx.restore();
      return width;
    });
    this.destroyRef.onDestroy(stopMeasuring);
    this.state.leaveOff = () => this.leaveOff();
    this.destroyRef.onDestroy(() => {
      this.following?.abort();
      this.fingers.destroy();
    });
    queueMicrotask(() => (this.panelService.title = this.t('feature.mapEditor.title')));
    // What is kept on this device is there again the next time, so only what could not be is asked about.
    this.panelService.mayClose = () =>
      this.drafts.kept() !== 'refused' || this.confirm.ask(this.t('feature.mapEditor.kept.closeAnyway'));
    effect(() => {
      this.state.sceneTick();
      this.images.tick();
      this.draftTick();
      this.draw();
    });
    effect(() => {
      const isAnyPicked = this.things.picked().length > 0 || this.rooms.room() !== null;
      if (this.handling() || !isAnyPicked) return;
      untracked(() => this.asideLeft.set(this.isUnderAside(this.spotsPicked())));
    });
    // The things are taken in hand with the tool that picks: with any other tool, a press is for that.
    effect(() => {
      const tool = this.state.tool();
      untracked(() => {
        if (tool !== 'select') this.hands.callOff();
        if (tool !== 'room' && tool !== 'wall') this.rooms.over.set(null);
        this.callOffBegun();
        this.takeUpRole(tool);
      });
    });
  }

  /** Where what is picked stands, in cells: the things, or all that closes the room off. */
  private spotsPicked(): readonly MapSpot[] {
    const room = this.rooms.room();
    if (!room) return this.things.picked();
    const grid = this.rooms.grid();
    return [...room.border].map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / grid.sizePx, y: y / grid.sizePx };
    });
  }

  /**
   * Whether any of the spots given, or the bar over them, shows where the details stand at the right of the map, and
   * none does at its left.
   */
  private isUnderAside(picked: readonly MapSpot[]): boolean {
    const area = this.mapArea()?.nativeElement;
    if (!area || area.clientWidth < ASIDE_PX * 2) return false;
    const spots = picked.map((spot) => this.acrossMapArea(spot, area));
    const bar = (Math.min(...spots) + Math.max(...spots)) / 2;
    const [least, most] = [Math.min(...spots, bar - HALF_BAR_PX), Math.max(...spots, bar + HALF_BAR_PX)];
    return most > area.clientWidth - ASIDE_PX && least > ASIDE_PX;
  }

  /** How far across the part of the page the map is shown in a spot of it is, in pixels. */
  private acrossMapArea({ x, y }: MapSpot, area: HTMLElement): number {
    const placeOf = this.placeIn3d();
    if (this.in3d() && placeOf) return placeOf(x, y, 0).x;
    const board = this.board()?.nativeElement;
    if (!board) return 0;
    const at = board.getBoundingClientRect().left - area.getBoundingClientRect().left;
    return at + this.state.shownAt(x, y).x;
  }

  /** Opens the editor on the table that is out, where nothing is begun in it, for a map to be mended rather than made anew. */
  private async takeUpTable(): Promise<void> {
    if (!this.state.isUntouched) return;
    if ((await this.files.bringInTable(() => Promise.resolve(true))) === 'done') this.fitToView(1);
    if (await this.drafts.takeUp()) this.fitToView(1);
  }

  /** Goes on with the map put by that the reader was offered, in place of the table as it was read. */
  protected async takeOffered(): Promise<void> {
    await this.drafts.takeOffered();
    this.fitToView(1);
  }

  protected draftTime({ savedAt }: MapDraft): string {
    return formatSnapshotSavedAt(savedAt);
  }

  /** Whether the map is shown as large as the view holds it whole, until it is zoomed by hand. */
  private fitting = true;

  /** Fits the map to the view again as the view is made larger or smaller, as long as it is not zoomed by hand. */
  private keepInView(): void {
    const stage = this.stage()?.nativeElement;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      if (this.fitting) this.fitToView(1);
    });
    watch.observe(stage);
    this.destroyRef.onDestroy(() => watch.disconnect());
  }

  private readonly draftSignal = signal(0);
  private draftTick(): number {
    return this.draftSignal();
  }
  private bumpDraft(): void {
    this.draftSignal.update((v) => v + 1);
    this.draftCount.set(this.gesture.draftPoints.length / 2);
  }

  /** The icon of each generated shape, made once: a new one on every check would be written into the page again. */
  private readonly shapeKindSvgs = new Map<ShapeGeneratorKind, SafeHtml>(
    this.shapeKinds.map((kind) => [kind, this.sanitizer.bypassSecurityTrustHtml(shapeKindSvgMarkup(kind))])
  );

  /** The icon of each kind of line, made once like the shapes'. */
  private readonly lineKindSvgs = new Map<LineKind, SafeHtml>(
    this.lineKinds.map((kind) => [kind, this.sanitizer.bypassSecurityTrustHtml(lineKindSvgMarkup(kind))])
  );

  protected shapeKindSvg(kind: ShapeGeneratorKind): SafeHtml {
    return this.shapeKindSvgs.get(kind) ?? '';
  }

  protected lineKindSvg(kind: LineKind): SafeHtml {
    return this.lineKindSvgs.get(kind) ?? '';
  }

  /**
   * Draws the map onto the board. A map zoomed out is drawn at the size it is shown, so that its
   * grid lines thin evenly rather than the browser dropping some of them in shrinking it; zoomed in,
   * it is drawn at its own size and enlarged, which is cheaper than drawing so many more pixels.
   */
  private draw(): void {
    if (this.in3d()) return this.drawOver3d();
    const canvas = this.board()?.nativeElement;
    if (!canvas) return;
    const scene = this.state.current;
    const w = sceneWidthPx(scene);
    const h = sceneHeightPx(scene);
    const pixelRatio = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const scale = Math.min(1, this.state.zoom() * pixelRatio);
    const drawnW = Math.max(1, Math.round(w * scale));
    const drawnH = Math.max(1, Math.round(h * scale));
    if (canvas.width !== drawnW) canvas.width = drawnW;
    if (canvas.height !== drawnH) canvas.height = drawnH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(drawnW / w, 0, 0, drawnH / h, 0, 0);
    perfCounters.bump(PERF_MAP_EDITOR_DRAW);
    const inHand = this.storeys.inHand();
    const { storey } = inHand;
    const editing = this.editingText()?.itemId ?? null;
    // What a hand works over is kept as pictures, and only what it changes is drawn again.
    if (storey > 1) {
      this.pictures.drawUnder(ctx, this.storeys.laid().slice(0, storey - 1), (on) => this.drawUnder(on, storey));
      drawStoreyFloor(ctx, scene, inHand, this.rooms.grid(), () =>
        this.pictures.drawFloor(ctx, { ...scene, background: SLAB_COLOUR }, editing)
      );
    } else {
      this.pictures.drawUnder(ctx, [], () => {});
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, drawnW, drawnH);
      ctx.restore();
      this.pictures.drawFloor(ctx, scene, editing);
    }
    const guests = storey > 1 ? NO_GUESTS : this.guests.fromAbove();
    const looks = storey > 1 ? [] : this.looks.shown();
    const things = this.things.seen();
    const { cellPx, gridType } = scene;
    this.pictures.drawStanding(ctx, scene, { things, guests, looks }, (on) => {
      this.drawOnTable(on, () => {
        renderLooks(on, looks, this.looks.grid(), ({ kind }) => this.images.pictureAt(lookPictureUrl(kind)));
        renderPatches(on, guests, cellPx);
        renderThings(on, things, cellPx, this.images.thingPictures, gridType);
      });
    });
    this.drawOnTable(ctx, () => {
      this.drawThingMarks(ctx);
      renderPieces(ctx, guests, cellPx, (url) => this.images.pictureAt(url));
      renderRoomMarks(ctx, this.roomMarks(), this.rooms.grid());
    });
    this.drawOverlay(ctx);
  }

  private readonly pictures = new MapBoardPictures(this.images);

  /** Draws the storeys under one, each as it is seen from above, and all of it dark, for the one over it to stand out. */
  private drawUnder(ctx: CanvasRenderingContext2D, storey: number): void {
    const helpers = this.images.helpersFor(ctx);
    for (const laid of this.storeys.laid().slice(0, storey - 1)) {
      const { storey: at, scene } = laid;
      const painted = { ...scene, layers: scene.layers.filter(isNoLook) };
      const draw = (background: string) =>
        renderScene(ctx, { ...painted, background }, helpers, { drawFunctionLayers: at === 1 });
      if (at === 1) draw(scene.background);
      else drawStoreyFloor(ctx, scene, laid, this.rooms.grid(), () => draw(SLAB_COLOUR));
      const things = scene.things ?? [];
      this.drawOnTable(ctx, () => renderThings(ctx, things, scene.cellPx, this.images.thingPictures, scene.gridType));
    }
    veilUnder(ctx, this.state.whole);
  }

  /**
   * Draws what is laid over the floor in three dimensions: the grid, the cells painted for what they do, what
   * is being drawn and what is picked, and the floor itself for as long as the board wears it as it was before.
   */
  private drawOver3d(): void {
    const scene = this.state.current;
    const w = sceneWidthPx(scene);
    const h = sceneHeightPx(scene);
    const scale = Math.min(1, LONGEST_OVER_PX / Math.max(w, h));
    // What is laid over the floor is drawn here and so not followed here: followed, each drawing would ask for another.
    const before = untracked(this.over3d);
    const canvas = before?.canvas ?? document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    const inHand = this.storeys.inHand();
    const { storey, floorAt } = inHand;
    // What is laid over the ground is seen there as it is, and needs nothing to stand for it.
    const layers = scene.layers.filter(isNoLook);
    const painted = this.scene3d.isFloorShown() ? null : this.floorPainted(scene, layers);
    const paint = () => {
      ctx.clearRect(0, 0, w, h);
      if (painted) ctx.drawImage(painted, 0, 0, w, h);
      this.pictures.drawWorkings(ctx, { ...scene, layers: layers.filter((layer) => layer.kind === 'function') });
    };
    // Of a storey over the ground only its own floor is ruled, and nothing past the edge of it.
    if (storey > 1) drawStoreyFloor(ctx, scene, inHand, this.rooms.grid(), paint, false);
    else paint();
    const marks = { picked: this.things.picked(), held: null, reach: this.things.reach(), band: this.hands.band() };
    this.drawOnTable(ctx, () => {
      renderThingMarks(ctx, marks, scene.cellPx, this.images.thingPictures);
      renderRoomMarks(ctx, this.roomMarks(), this.rooms.grid());
    });
    this.drawOverlay(ctx);
    if (painted) this.scene3d.floorChanged();
    const corner = this.state.tableCorner();
    const box = { x: 0 - corner.x, y: 0 - corner.y, width: w, height: h };
    const revision = (before?.revision ?? 0) + 1;
    const heightPx = OVER_FLOOR_PX + (storey > 1 ? (floorAt + OVER_SLAB) * scene.cellPx : 0);
    this.over3d.set({ id: 'map-editor', canvas, box, heightPx, revision, ...(storey > 1 ? { isLevel: true } : {}) });
  }

  /** The floor of the map as it is now, for as long as the board wears it as it was before, only what was changed drawn anew. */
  private floorPainted(scene: MapScene, layers: readonly MapLayer[]): HTMLCanvasElement | null {
    const floor = layers.filter(isOfFloor);
    const background = this.state.storey() > 1 ? SLAB_COLOUR : this.scene3d.boardColour();
    const helpersFor = (on: CanvasRenderingContext2D) => this.images.helpersFor(on);
    return this.floorPainter.painted(
      { ...scene, layers: floor, background },
      helpersFor,
      LONGEST_OVER_PX,
      this.images.tick()
    );
  }
  private readonly floorPainter = new FloorPainter();

  /** Draws what stands on the table over the picture of the map, told from the corner of the table. */
  private drawOnTable(ctx: CanvasRenderingContext2D, draw: () => void): void {
    const { x, y } = this.state.tableCorner();
    ctx.save();
    ctx.translate(x, y);
    draw();
    ctx.restore();
  }

  /** Draws what a hand has to do now with the things set down on the map. */
  private drawThingMarks(ctx: CanvasRenderingContext2D): void {
    const { cellPx } = this.state.current;
    const pictures = this.images.thingPictures;
    const thing = this.things.inHand();
    const stand = this.things.inHandAt();
    const held = thing && stand ? { ...thing, ...stand, id: '' } : null;
    renderThingMarks(
      ctx,
      {
        picked: this.things.picked(),
        held: this.things.reach() ? null : held,
        reach: this.things.reach(),
        band: this.hands.band(),
      },
      cellPx,
      pictures
    );
  }

  /** What a hand that builds has to do with the map now, for it to be shown there. */
  private readonly roomMarks = computed<RoomMarks>(() => {
    const { rooms, looks } = this;
    if (this.state.tool() === 'look') return lookMarksOf(looks.draft(), looks.picked(), looks.grid());
    if (this.state.tool() === 'garden') return this.gardenMarks();
    if (this.state.tool() === 'ship') return this.shipMarks();
    if (this.state.tool() === 'tower') return { draft: this.towers.draft(), picked: null, over: null };
    if (this.state.tool() === 'sewer') return { draft: this.sewers.draft(), picked: null, over: null };
    if (this.state.tool() === 'pyramid') return { draft: this.pyramids.draft(), picked: null, over: null };
    const [box, room, wall] = [rooms.draft(), rooms.room(), rooms.wall()];
    const draft = box && {
      ...cellsOfBox(box, rooms.grid(), rooms.style().wall),
      size: `${box.width}×${box.height}`,
      isTooSmall: rooms.isDraftTooSmall(),
    };
    const picked = room ? new Set([...room.cells, ...room.border]) : wall ? new Set([wall.cell]) : null;
    const over = this.handling() || rooms.under() === 'room' ? null : rooms.over();
    return { draft, picked, over };
  });

  /** The garden being drawn, with how large it is, and the one picked. */
  private gardenMarks(): RoomMarks {
    const { gardens } = this;
    const box = gardens.draft();
    const draft = box && {
      ...cellsOfBox(box, gardens.grid()),
      size: `${box.width}×${box.height}`,
      isTooSmall: gardens.isDraftTooSmall(),
    };
    return { draft, picked: gardens.cells(), over: null };
  }

  /** The ship being drawn, in the shape of its hull, with how large it is. */
  private shipMarks(): RoomMarks {
    const draft = this.ships.draft();
    return {
      draft: draft && { ...draft, size: `${draft.box.width}×${draft.box.height}` },
      picked: null,
      over: null,
    };
  }

  private drawOverlay(ctx: CanvasRenderingContext2D): void {
    renderOverlay(ctx, this.state.current, this.overlayState());
  }

  /**
   * Gathers what the draft needs before the drawing starts.
   *
   * Images are loaded here; starting a load from inside the drawing would run it every frame.
   */
  private overlayState(): EditorOverlay {
    const state = this.state;
    const tool = state.tool();
    // The tool settings are read only while drawing. Every one read is another thing that
    // triggers a repaint, and switching tools would redraw the whole map.
    const drafting = !!this.gesture.draftStart || !!this.gesture.draftCurrent || this.gesture.draftPoints.length > 0;
    const isLine = drafting && (tool === 'line' || tool === 'polygon');
    const isErase = tool === 'cellErase';
    return {
      // A look is painted cell by cell as what the cells do is, and its brush shown the same way.
      tool: tool === 'look' && this.looks.way() !== 'box' ? 'functionPaint' : tool,
      lineKind: isLine ? state.lineKind() : 'straight',
      shapeKind: drafting && tool === 'shape' ? state.shapeKind() : 'rect',
      multiClickLine: isLine && this.pointer.multiClickLine(),
      hover: this.gesture.lastMove,
      brush: ['cellPaint', 'cellErase', 'functionPaint', 'functionErase', 'look'].includes(tool)
        ? state.cellBrush()
        : 1,
      softReach: this.pointer.currentKind() === 'soft' ? state.softRadius() * state.current.cellPx : 0,
      panning: this.panning(),
      vectorErase: isErase && this.pointer.isVectorEraseTarget(),
      eraserSize: isErase ? state.eraserSize() : 0,
      draftStart: this.gesture.draftStart,
      draftCurrent: this.gesture.draftCurrent,
      draftPoints: this.gesture.draftPoints,
      freehandPoints: this.gesture.freehandPoints,
      selection: state.selection(),
      selectedImage: this.pointer.selectedImageItem(),
      selectedCurve: this.pointer.selectedCurveItem(),
      stamp: this.overlayStamp(),
      image: this.overlayImage(),
      measureLabel: {
        cells: (n: string) => this.t('feature.mapEditor.measure.cells', { n }),
        angle: (deg: number) => this.t('feature.mapEditor.measure.angle', { deg }),
      },
    };
  }

  private overlayStamp(): OverlayStamp | null {
    // The tool is read first; reading a setting first would repaint the board for changes made while another tool was selected.
    if (this.state.tool() !== 'stamp' || !this.gesture.lastMove) return null;
    const stampId = this.state.stampId();
    if (!stampId) return null;
    const size = this.state.stampSize();
    const image = this.images.stamp(stampId, size, this.state.stampColor());
    if (!image) return null;
    return {
      image,
      size,
      center: this.pointer.stampCenter(this.gesture.lastMove.x, this.gesture.lastMove.y),
      rotation: this.state.stampRotation(),
      flipX: this.state.stampFlipX(),
      flipY: this.state.stampFlipY(),
    };
  }

  private overlayImage(): OverlayImage | null {
    if (this.state.tool() !== 'image' || !this.gesture.lastMove) return null;
    const pendingId = this.state.pendingImageId();
    if (!pendingId) return null;
    const image = this.images.image(pendingId);
    if (!image) return null;
    const size = fitImageSize(
      image.naturalWidth || image.width,
      image.naturalHeight || image.height,
      this.state.current.cellPx
    );
    return { image, at: this.gesture.lastMove, size };
  }

  protected setTool(tool: EditorTool): void {
    if (!this.state.mayUse(tool)) return;
    if (this.editingText()) this.commitTextEdit();
    this.pointer.cancelDraft();
    this.state.tool.set(tool);
    this.lastOfGroup.set(this.groupInHand().id, tool);
  }

  protected setLineKind(kind: LineKind): void {
    this.pointer.cancelDraft();
    this.state.lineKind.set(kind);
  }

  /** Where a pointer is on the table the map is of, in cells. */
  private toSpot(event: PointerEvent): MapSpot {
    const { x, y } = this.toScene(event);
    return this.state.onTable(x, y);
  }

  private keysOf(event: PointerEvent): HandKeys {
    return { adding: event.shiftKey, free: event.altKey };
  }

  /**
   * Follows a pointer that took a thing off the shelf until it is let go: carried over the map, the thing
   * is set down there and the hand is empty again; let go where it was pressed, it stays in hand.
   */
  protected carryFromShelf(press: PointerEvent): void {
    let carried = false;
    this.follow(
      press,
      (event) => {
        carried ||= Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > CARRIED_PX;
        if (carried) this.things.bring(this.isOverStage(event) ? this.toSpot(event) : null, event.altKey);
      },
      (event) => {
        if (!carried) return;
        // Taken away from the hand rather than let go of, as by the page being swiped, it is set down nowhere.
        if (event.type === 'pointerup') this.things.setDown();
        this.things.hold(null);
      }
    );
  }

  /** Turns the thing picked to face a pointer that took hold of its knob, until it is let go. */
  protected turnByKnob(press: PointerEvent): void {
    press.preventDefault();
    this.handling.set(true);
    const [thing] = this.things.picked();
    if (this.in3d() && thing) {
      const foot = (thing.lift + this.scene3d.liftOf()(thing)) * this.state.current.cellPx;
      this.level = () => foot;
    }
    this.ending = () => {
      this.ending = null;
      this.things.letGo();
      this.handling.set(false);
      this.level = null;
    };
    this.follow(press, (event) => this.things.face(this.toSpot(event), event.altKey), this.ending);
  }

  /** What stops the pointer being followed that is followed now. */
  private following: AbortController | null = null;

  /**
   * Tells of each move of a pointer anywhere on the page until it is let go, or taken away. One followed `alone`, as it
   * looks round the map, is heard by nothing else meanwhile: a mouse tells of itself many times in a picture's time, and
   * whatever else hears it would have the page gone over each time for nothing.
   */
  private follow(
    press: PointerEvent,
    moved: (event: PointerEvent) => void,
    letGo: (event: PointerEvent) => void,
    alone = false
  ): void {
    const page = this.stage()!.nativeElement.ownerDocument;
    this.following?.abort();
    const ends = new AbortController();
    this.following = ends;
    const only = (heard: (event: PointerEvent) => void) => (event: PointerEvent) => {
      if (event.pointerId === press.pointerId) heard(event);
    };
    const end = only((event) => {
      ends.abort();
      if (event.type === 'pointerup') moved(event);
      letGo(event);
    });
    const heard = alone
      ? only((event) => {
          event.stopPropagation();
          moved(event);
        })
      : only(moved);
    page.addEventListener('pointermove', heard, { signal: ends.signal, capture: alone });
    page.addEventListener('pointerup', end, { signal: ends.signal });
    page.addEventListener('pointercancel', end, { signal: ends.signal });
  }

  /** Whether a pointer is over the part of the map in view, rather than over what stands beside it. */
  private isOverStage(event: PointerEvent): boolean {
    const box = this.mapArea()?.nativeElement.getBoundingClientRect();
    if (!box) return false;
    const { clientX: x, clientY: y } = event;
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  }

  /** Where a pointer is on the picture of the map, in pixels. */
  private toScene(event: PointerEvent): { x: number; y: number } {
    if (this.in3d()) {
      const view = this.view3d();
      const at = this.level ? view?.levelUnder(event, this.level()) : this.floorUnder(event);
      const corner = this.state.tableCorner();
      return at ? { x: at.x + corner.x, y: at.y + corner.y } : OFF_THE_MAP;
    }
    const canvas = this.board()!.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const zoom = this.state.zoom();
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  }

  /**
   * Where a pointer lands in three dimensions on the storey worked on: on the ground as it is shaped, or on the floor
   * of a storey over it.
   */
  private floorUnder(event: MouseEvent): GroundPoint | null {
    const view = this.view3d();
    if (!view) return null;
    const { storey, floorAt } = this.storeys.inHand();
    return storey > 1 ? view.levelUnder(event, floorAt * this.state.current.cellPx) : view.groundUnder(event);
  }

  /**
   * How high over the board the hand goes that carries or turns a thing in three dimensions, in map pixels: as
   * high as it took hold of it, over the ground the thing has come to, so that the thing stays under the pointer.
   * Null for a hand that goes over the ground itself.
   */
  private level: (() => number) | null = null;

  /** The level of a hand that took hold of a thing so high over the board, for as long as it has it. */
  private levelHeldAt(id: string, heightPx: number): () => number {
    const liftNow = () => {
      const thing = this.things.all().find((one) => one.id === id);
      return thing ? this.scene3d.liftOf()(thing) * this.state.current.cellPx : 0;
    };
    const lifted = liftNow();
    return () => heightPx + liftNow() - lifted;
  }

  /** Calls off whatever was begun on the map with any tool but the one that picks, the map as it was before it. */
  private callOffBegun(): void {
    const { rooms, gardens, ships, towers, sewers, pyramids, looks, steps } = this;
    for (const begun of [rooms, gardens, ships, towers, sewers, pyramids, looks, steps]) begun.callOff();
  }

  /** Ends what the hand on the map is in the middle of; null while it is at nothing. */
  private ending: (() => void) | null = null;

  /** Has the hand let go where it is of what it is in the middle of, for it not to go on in what is taken up in its place. */
  private leaveOff(): void {
    const { ending } = this;
    if (!ending) return;
    this.following?.abort();
    ending();
  }

  /** Puts the map to be seen in three dimensions, or from straight above, with the tool and what is picked as they are. */
  protected see3d(on: boolean): void {
    if (this.in3d() === on) return;
    this.commitTextEdit();
    this.leaveOff();
    this.scene3d.forgetShown();
    this.glide.stop();
    this.in3d.set(on);
    if (on) this.pictures.forget();
  }

  /** Which of the fingers over the map are for the tool in hand, and which hold the view. */
  private readonly fingers = new MapEditorFingers(inject(DOCUMENT), {
    press: (down) => (this.in3d() ? this.press3d(down) : this.press2d(down)),
    view: (move) => this.followFingers(move),
  });

  /**
   * Moves the view as the fingers holding it go; see {@link MapEditorView3dComponent.followFingers} for how in three
   * dimensions.
   */
  private followFingers(move: FingersMove): void {
    if (this.in3d()) return this.view3d()?.followFingers(move);
    if (move.by !== 1) this.zoomAt(move.to, move.by);
    const stage = this.stage()?.nativeElement;
    if (!stage) return;
    stage.scrollLeft -= move.to.x - move.from.x;
    stage.scrollTop -= move.to.y - move.from.y;
  }

  /** A press on the map in three dimensions: for the view with the right or the middle button, and otherwise for the tool. */
  protected onPress3d(event: PointerEvent): void {
    if (event.pointerType === 'touch') this.fingers.down(event);
    else this.press3d(event);
  }

  private press3d(event: PointerEvent): void {
    const view = this.view3d();
    if (!view) return;
    if (view.isForView(event) || (event.button === 0 && this.spacePan())) {
      event.preventDefault();
      this.follow(event, view.takeHold(event, event.button < 2 || event.shiftKey), () => {}, true);
      return;
    }
    if (event.button !== 0) return;
    view.settle();
    this.follow(
      event,
      (moved) => this.onPointerMove(moved),
      (end) => this.onPointerUp(end)
    );
    this.pressTool(event);
  }

  /** Follows a pointer over the map in three dimensions between presses, for what is held or about to be drawn. */
  protected onHover3d(event: PointerEvent): void {
    if (event.buttons === 0) this.onPointerMove(event);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'touch') this.fingers.down(event);
    else this.press2d(event);
  }

  private press2d(event: PointerEvent): void {
    const canvas = this.board()!.nativeElement;
    if (event.button === 1 || event.button === 2 || (event.button === 0 && this.spacePan())) {
      event.preventDefault();
      capturePointer(canvas, event.pointerId);
      this.panning.set(true);
      this.gesture.panLast = { x: event.clientX, y: event.clientY };
      return;
    }
    if (event.button !== 0) return;
    if (!this.editingText()) capturePointer(canvas, event.pointerId);
    this.pressTool(event);
  }

  /** A press on the map for the tool in hand, wherever the map is seen from. */
  private pressTool(event: PointerEvent): void {
    if (this.editingText()) {
      this.commitTextEdit();
      return;
    }
    this.ending = () => this.endPress(event.pointerType === 'touch');
    if (this.isBuilding()) return this.pressRooms(event);
    if (this.state.tool() === 'garden') {
      this.handling.set(true);
      return this.gardens.down(this.toSpot(event), event.shiftKey);
    }
    if (this.state.tool() === 'ship') {
      this.handling.set(true);
      return this.ships.down(this.toSpot(event));
    }
    if (this.state.tool() === 'tower') {
      this.handling.set(true);
      return this.towers.down(this.toSpot(event));
    }
    if (this.state.tool() === 'sewer') {
      this.handling.set(true);
      return this.sewers.down(this.toSpot(event));
    }
    if (this.state.tool() === 'pyramid') {
      this.handling.set(true);
      return this.pyramids.down(this.toSpot(event));
    }
    if (this.state.tool() === 'look') {
      this.handling.set(true);
      return this.looks.down(this.toSpot(event), event.altKey);
    }
    if (this.state.tool() === 'steps') {
      this.handling.set(true);
      const spot = this.toSpot(event);
      // The ground comes and goes under the hand as it is shaped, so the hand is followed at the height it began at.
      const foot = this.scene3d.heightAt()(spot.x, spot.y) * this.state.current.cellPx;
      if (this.in3d()) this.level = () => foot;
      return this.steps.down(spot, event.altKey);
    }
    if (this.state.tool() === 'select' && this.pressThings(event)) return;
    this.pointer.down(this.toScene(event));
  }

  /** What the cells were last painted for, with the tool that asks what for. */
  private roleBefore = DEFAULT_FUNCTION_ROLE;

  /** Has the layers of looks painted with their own tool, and those of what the cells do with theirs. */
  private takeUpRole(tool: EditorTool): void {
    const role = this.state.functionRole();
    if (tool === 'look' && role !== 'ambience') {
      this.roleBefore = role;
      this.state.functionRole.set('ambience');
    }
    if (tool !== 'look' && role === 'ambience') this.state.functionRole.set(this.roleBefore);
  }

  /** Whether the tool in hand is one of those that build rooms and walls. */
  private isBuilding(): boolean {
    return ['room', 'wall'].includes(this.state.tool());
  }

  /** Where a press with a tool that builds was, until the hand has gone on from there for certain. */
  private pressedAt: { readonly x: number; readonly y: number } | null = null;

  /** A press with a tool that builds: on what is seen there in three dimensions, rather than on the floor behind it. */
  private pressRooms(event: PointerEvent): void {
    const seen = this.in3d() ? this.thingSeen(event) : null;
    const keys = this.buildKeysOf(event);
    const at = seen ? this.rooms.spotOn(seen.thing, seen.at) : this.toSpot(event);
    this.pressedAt = { x: event.clientX, y: event.clientY };
    this.handling.set(true);
    this.rooms.down(at, keys);
    // A room goes with the hand as high as it was taken hold of, and walls are taken away along the tops of them.
    if (seen && this.rooms.goesLevel()) this.level = () => seen.heightPx;
  }

  private buildKeysOf(event: PointerEvent): BuildKeys {
    return { shift: event.shiftKey, alt: event.altKey };
  }

  /** Goes on with what a tool that builds has begun, or shows what a press would be on. */
  private moveRooms(event: PointerEvent): void {
    const { pressedAt } = this;
    if (pressedAt) {
      if (Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) < CARRIED_PX) return;
      this.pressedAt = null;
    }
    if (this.rooms.move(this.toSpot(event), this.buildKeysOf(event)) || event.pointerType === 'touch') return;
    const seen = this.in3d() ? this.thingSeen(event) : null;
    this.rooms.hover(seen ? this.rooms.spotOn(seen.thing, seen.at) : this.toSpot(event));
  }

  /** Fits the room picked out, and says so where nothing of the kind goes in it. */
  protected fitRoom(): void {
    if (!this.rooms.fit()) this.errorNotice.show(this.t('feature.mapEditor.room.cantFit'));
  }

  /** Takes the wall picked in hand as the thing it is, with all of its details laid open. */
  protected pickWallAsThing(): void {
    const thing = this.rooms.pickedThing();
    if (!thing) return;
    this.setTool('select');
    this.things.pick([thing.id]);
    this.detailsOpen.set(true);
  }

  /** Whether a press with the tool that picks is for the things on the map, rather than for what is drawn on its floor. */
  private pressThings(event: PointerEvent): boolean {
    const { x, y } = this.toScene(event);
    const drawn = () => this.state.hitTest(x, y) !== null || this.pointer.holdsHandleAt({ x, y });
    const keys = this.keysOf(event);
    const seen = this.in3d() ? this.thingSeen(event) : undefined;
    if (
      !this.hands.down(
        seen?.at ?? this.toSpot(event),
        keys,
        drawn,
        seen === undefined ? undefined : (seen?.thing ?? null)
      )
    ) {
      return false;
    }
    if (seen && this.hands.isCarrying()) {
      // Carried off with Alt it is a copy of the thing that goes with the hand, standing just where the thing does.
      const held = this.things.picked().find((one) => one.x === seen.thing.x && one.y === seen.thing.y) ?? seen.thing;
      this.level = this.levelHeldAt(held.id, seen.heightPx);
    }
    this.state.selection.set(null);
    this.handling.set(true);
    return true;
  }

  /** The thing a pointer is over in three dimensions, and the point of it, in cells and over the board; null for none. */
  private thingSeen(event: PointerEvent): { thing: SceneThing; at: MapSpot; heightPx: number } | null {
    const view = this.view3d();
    if (!view) return null;
    const { cellPx } = this.state.current;
    const sight = view.sightOf(event);
    const liftOf = this.scene3d.liftOf();
    const ground = this.floorUnder(event)?.along;
    const met = thingAlong(
      this.scene3d.reachable(),
      sight,
      cellPx,
      (thing) => liftOf(thing) * cellPx,
      ground,
      this.scene3d.wallBodies()
    );
    if (!met) return null;
    const { origin, direction } = sight;
    const at = {
      x: (origin.x + direction.x * met.along) / cellPx,
      y: (origin.y + direction.y * met.along) / cellPx,
    };
    return { thing: met.thing, at, heightPx: origin.z + direction.z * met.along };
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.panning() && this.gesture.panLast) {
      event.preventDefault();
      const container = this.stage()?.nativeElement;
      if (container) {
        container.scrollLeft -= event.clientX - this.gesture.panLast.x;
        container.scrollTop -= event.clientY - this.gesture.panLast.y;
      }
      this.gesture.panLast = { x: event.clientX, y: event.clientY };
      return;
    }

    const pos = this.toScene(event);
    const scene = this.state.current;
    this.cursorCell.set(pointToCell(scene.gridType, pos.x, pos.y, scene.cellPx));
    if (this.isBuilding()) return this.moveRooms(event);
    if (this.state.tool() === 'garden') {
      this.gardens.move(this.toSpot(event));
      return;
    }
    if (this.state.tool() === 'ship') return this.ships.move(this.toSpot(event));
    if (this.state.tool() === 'tower') return this.towers.move(this.toSpot(event));
    if (this.state.tool() === 'sewer') return this.sewers.move(this.toSpot(event));
    if (this.state.tool() === 'pyramid') return this.pyramids.move(this.toSpot(event));
    if (this.state.tool() === 'look') {
      this.gesture.lastMove = pos;
      this.looks.move(this.toSpot(event));
      return this.bumpDraft();
    }
    if (this.state.tool() === 'steps') {
      this.gesture.lastMove = pos;
      this.steps.move(this.toSpot(event));
      return this.bumpDraft();
    }
    if (this.state.tool() === 'select' && this.hands.move(this.toSpot(event), this.keysOf(event))) return;
    this.pointer.move(pos);
  }

  protected onPointerUp(event: PointerEvent): void {
    releasePointer(this.board()?.nativeElement ?? null, event.pointerId);
    if (this.panning()) {
      this.panning.set(false);
      this.gesture.panLast = null;
      return;
    }
    this.endPress(event.pointerType === 'touch');
  }

  /** Ends what a press with the tool in hand began, as the hand lets go of the map. */
  private endPress(byTouch: boolean): void {
    this.ending = null;
    this.handling.set(false);
    this.level = null;
    this.pressedAt = null;
    if (this.isBuilding()) {
      if (this.rooms.up() === 'tooSmall') this.notice.show(this.t('feature.mapEditor.room.tooSmall'));
      return;
    }
    if (this.state.tool() === 'garden') return this.endGarden();
    if (this.state.tool() === 'ship') return this.endShip();
    if (this.state.tool() === 'tower') return this.endTower();
    if (this.state.tool() === 'sewer') return this.endSewer();
    if (this.state.tool() === 'pyramid') return this.endPyramid();
    if (this.state.tool() === 'look') return this.looks.up();
    if (this.state.tool() === 'steps') return this.steps.up();
    // What was held by a finger goes back once it is set down, for the next touch to take hold of things again.
    if (byTouch && this.things.inHand()) this.things.hold(null);
    if (this.hands.up()) return;
    this.pointer.up();
  }

  /** Lays the garden drawn out, or says how much ground one of its kind needs. */
  private endGarden(): void {
    if (this.gardens.up() !== 'tooSmall') return;
    const kind = this.gardens.kind();
    const told = { kind: this.t(`feature.mapEditor.garden.kind_${kind}`), ...LEAST_GARDEN[kind] };
    this.notice.show(this.t('feature.mapEditor.garden.tooSmall', told));
  }

  /** Builds the ship drawn, or says how much room one needs. */
  private endShip(): void {
    if (this.ships.up() === 'tooSmall') this.notice.show(this.t('feature.mapEditor.ship.tooSmall', { ...LEAST_SHIP }));
  }

  /** Builds the tower drawn, or says how much room one needs. */
  private endTower(): void {
    const end = this.towers.up();
    if (end === 'tooSmall' || end === 'offBoard') {
      this.notice.show(this.t(`feature.mapEditor.tower.${end}`, { ...TOWER_REACH }));
    }
  }

  /** Builds the pyramid drawn, or says how much room one needs. */
  private endPyramid(): void {
    const end = this.pyramids.up();
    if (end === 'tooSmall' || end === 'offBoard') {
      this.notice.show(this.t(`feature.mapEditor.pyramid.${end}`, { least: this.pyramids.least() }));
    }
  }

  /** Digs the stretch of sewer drawn, or says how long one is at least. */
  private endSewer(): void {
    if (this.sewers.up() === 'tooSmall') {
      this.notice.show(this.t('feature.mapEditor.sewer.tooSmall', { least: LEAST_SEWER }));
    }
  }

  protected setReliefBrush(change: Partial<ReliefBrush>): void {
    this.state.reliefBrush.update((brush) => ({ ...brush, ...change }));
  }

  protected onDoubleClick(): void {
    const tool = this.state.tool();
    const hasDraft = this.gesture.draftPoints.length > 0;
    if ((tool === 'polygon' || (tool === 'line' && this.pointer.multiClickLine())) && hasDraft) {
      this.pointer.commitDraftPolyline();
      return;
    }
    if (tool !== 'text' && tool !== 'select') return;
    const pos = this.gesture.lastPointerScene;
    if (!pos) return;
    const sel = this.state.hitTest(pos.x, pos.y);
    if (!sel) return;
    const layer = this.state.current.layers.find((l) => l.id === sel.layerId);
    if (!layer || layer.kind !== 'text') return;
    const item = layer.items.find((i) => i.id === sel.itemId);
    if (!item) return;
    this.state.fontSize.set(item.fontSize);
    this.state.textColor.set(item.color);
    this.state.textBold.set(item.bold);
    this.state.textItalic.set(item.italic);
    this.startTextEdit(item.x, item.y, layer.id, item.id, item.text);
  }

  private startTextEdit(x: number, y: number, layerId: string | null, itemId: string | null, text: string): void {
    this.textDraft.set(text);
    this.editingText.set({ x, y, layerId, itemId, initial: text });
  }

  protected commitTextEdit(): void {
    const editing = this.editingText();
    if (!editing) return;
    const text = this.textDraft().trim();
    if (editing.itemId) {
      const layer = this.state.current.layers.find((l) => l.id === editing.layerId);
      if (layer && layer.kind === 'text') {
        if (!text) {
          this.state.applyCommitted(() => removeText(layer, editing.itemId!));
        } else {
          this.state.applyCommitted(() =>
            updateText(layer, editing.itemId!, {
              text,
              fontSize: this.state.fontSize(),
              color: this.state.textColor(),
              bold: this.state.textBold(),
              italic: this.state.textItalic(),
            })
          );
        }
      }
    } else if (text) {
      this.state.addTextItem(editing.x, editing.y, text);
    }
    this.editingText.set(null);
    this.textDraft.set('');
  }

  protected cancelTextEdit(): void {
    this.editingText.set(null);
    this.textDraft.set('');
  }

  protected finishDraft(): void {
    this.pointer.commitDraftPolyline();
  }

  protected cancelDraft(): void {
    this.pointer.cancelDraft();
  }

  /** Whether anything at all is picked, for it to be taken off the map. */
  protected readonly hasPicked = computed(
    () =>
      this.state.selection() !== null ||
      this.things.picked().length > 0 ||
      this.rooms.isPicked() ||
      this.gardens.garden() !== null
  );

  protected deleteSelection(): void {
    if (this.rooms.remove() || this.gardens.remove() || this.things.remove() || !this.state.selection()) return;
    this.state.deleteSelection();
    this.bumpDraft();
  }

  private shapeLayerName(): string {
    const tool = this.state.tool();
    let label: string;
    if (tool === 'polygon') {
      label = this.t('feature.mapEditor.tools.polygon');
    } else if (tool === 'line' && this.pointer.multiClickLine()) {
      label = this.t('feature.mapEditor.props.lineKinds.' + this.state.lineKind());
    } else {
      label = this.t('feature.mapEditor.props.shapeKinds.' + this.state.shapeKind());
    }
    this.shapeLayerCounter += 1;
    return label + ' ' + this.shapeLayerCounter;
  }

  private imageLayerName(): string {
    this.imageLayerCounter += 1;
    return this.t('feature.mapEditor.layers.kinds.image') + ' ' + this.imageLayerCounter;
  }

  private stampLayerName(): string {
    this.stampLayerCounter += 1;
    return this.t('feature.mapEditor.layers.kinds.stamp') + ' ' + this.stampLayerCounter;
  }

  protected async chooseImage(): Promise<void> {
    const id = await this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: false }).catch(() => null);
    if (id) this.state.pendingImageId.set(id);
  }

  protected pendingImageUrl(): string | null {
    const id = this.state.pendingImageId();
    return id ? (this.imageStorage.get(id)?.url ?? null) : null;
  }

  private async placeImageAt(x: number, y: number): Promise<void> {
    const id = this.state.pendingImageId();
    if (!id) return;
    const url = this.imageStorage.get(id)?.url;
    const cellPx = this.state.current.cellPx;
    let naturalW = 4 * cellPx;
    let naturalH = 4 * cellPx;
    if (url) {
      try {
        const image = await this.loadImage(url);
        naturalW = image.naturalWidth || image.width || naturalW;
        naturalH = image.naturalHeight || image.height || naturalH;
      } catch {
        naturalW = 4 * cellPx;
        naturalH = 4 * cellPx;
      }
    }
    const fit = fitImageSize(naturalW, naturalH, this.state.current.cellPx);
    const item: ImageItem = {
      id: newId(),
      imageIdentifier: id,
      x,
      y,
      w: fit.w,
      h: fit.h,
      rotation: 0,
      opacity: 1,
    };
    this.state.placeImage(item, this.imageLayerName());
  }

  protected onKeyUp(event: KeyboardEvent): void {
    const action = mapEditorKeyUp(event.code);
    if (action?.command === 'panEnd') this.spacePan.set(false);
    if (action?.command === 'glideEnd') this.glide.letGo(event.code);
  }

  /** Has the view of the map go on by itself while a key or a button of the pad is held, however it is seen. */
  protected readonly glide = new ViewGlide(({ right, ahead, turn, nearer }) => {
    const view = this.view3d();
    if (this.in3d() && view) {
      if (right !== 0 || ahead !== 0) view.goOver(right, ahead);
      if (turn !== 0) view.turn(turn);
      if (nearer !== 1) view.zoom(nearer);
      return;
    }
    const stage = this.stage()?.nativeElement;
    if (!stage) return;
    stage.scrollLeft += right;
    stage.scrollTop -= ahead;
  });

  protected onFocusOut({ relatedTarget, currentTarget }: FocusEvent): void {
    if (!(currentTarget as Element).contains(relatedTarget as Node | null)) this.glide.stop();
  }

  /** Drags the floor along by the grip of the pad, as though it were taken hold of in the middle of the view. */
  protected grabFloor(press: PointerEvent): void {
    const view = this.view3d();
    if (view) this.follow(press, view.takeMiddle(press), () => {});
  }

  protected onKeyDown(event: KeyboardEvent): void {
    const action = mapEditorKeyDown(event.key, event.code, {
      typing: isTypingTarget(event.target),
      chord: event.ctrlKey || event.metaKey,
      shift: event.shiftKey,
      alt: event.altKey,
      hasSelection: this.hasPicked(),
      hasThings: this.things.picked().length > 0,
      hasRoom: this.rooms.room() !== null || this.gardens.garden() !== null,
      holdsThing: this.things.inHand() !== null,
      hasStoreys: this.storeys.count() > 1,
      toolKeys: this.toolKeys,
    });
    if (!action) return;
    if (action.preventDefault) event.preventDefault();

    switch (action.command) {
      case 'panStart':
        this.spacePan.set(true);
        return;
      case 'undo':
        this.state.undo();
        return;
      case 'redo':
        this.state.redo();
        return;
      case 'deleteSelection':
        this.deleteSelection();
        return;
      case 'copyThings':
        this.things.copy();
        return;
      case 'groupThings':
        this.things.toggleGroup();
        return;
      case 'pickAllThings':
        this.setTool('select');
        this.things.pickAll();
        return;
      case 'turnThings':
        this.things.turn(action.by ?? 0);
        return;
      case 'changeView':
        this.see3d(!this.in3d());
        return;
      case 'changeStorey':
        this.state.toStorey(this.state.storey() + (action.by ?? 0));
        return;
      case 'glide': {
        const by = event.shiftKey ? 2 : 1;
        this.glide.hold(event.code, { right: (action.x ?? 0) * by, ahead: (action.y ?? 0) * -by });
        return;
      }
      case 'nudgeRoom':
        if (!this.gardens.nudge(action.x ?? 0, action.y ?? 0)) this.rooms.nudge(action.x ?? 0, action.y ?? 0);
        return;
      case 'nudgeThings':
        this.things.nudge(action.x ?? 0, action.y ?? 0);
        return;
      case 'cancelDraft':
        this.fileMenuOpen.set(false);
        this.hands.callOff();
        this.callOffBegun();
        this.handling.set(false);
        this.pointer.cancelDraft();
        this.cancelTextEdit();
        return;
      case 'commitDraft':
        this.pointer.commitDraftPolyline();
        return;
      case 'pickTool': {
        const tool = this.shortcutToTool.get(action.shortcut ?? '');
        if (tool) this.setTool(tool);
        return;
      }
      default:
        return;
    }
  }

  protected onWheel(event: WheelEvent): void {
    if (this.things.inHand() && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const by = event.deltaY < 0 || event.deltaX < 0 ? -1 : 1;
      if (event.shiftKey) this.things.resize(by < 0 ? WHEEL_SIZE_BY : 1 / WHEEL_SIZE_BY);
      else this.things.turn(by * WHEEL_TURN_DEG);
      return;
    }
    if (this.in3d()) return;
    event.preventDefault();
    const by = event.deltaY || event.deltaX;
    if (by !== 0) this.zoomAt({ x: event.clientX, y: event.clientY }, by < 0 ? WHEEL_ZOOM_BY : 1 / WHEEL_ZOOM_BY);
  }

  /** Zooms the map seen from above by as many times, with what shows at a point of the page staying there. */
  private zoomAt(at: { readonly x: number; readonly y: number }, by: number): void {
    const before = this.state.zoom();
    const after = clamp(before * by, MIN_ZOOM, MAX_ZOOM);
    if (after === before) return;
    const container = this.stage()?.nativeElement;
    const canvas = this.board()?.nativeElement;
    if (!container || !canvas) {
      this.applyZoom(after);
      return;
    }
    const canvasRect = canvas.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const offsetX = canvasRect.left - containerRect.left + container.scrollLeft;
    const offsetY = canvasRect.top - containerRect.top + container.scrollTop;
    const sceneX = (at.x - canvasRect.left) / before;
    const sceneY = (at.y - canvasRect.top) / before;
    this.applyZoom(after);
    const scene = this.state.current;
    canvas.style.width = sceneWidthPx(scene) * after + 'px';
    canvas.style.height = sceneHeightPx(scene) * after + 'px';
    container.scrollLeft = offsetX + sceneX * after - (at.x - containerRect.left);
    container.scrollTop = offsetY + sceneY * after - (at.y - containerRect.top);
  }

  /** Brings a thing to the middle of the view, as it was picked from the list. */
  protected bringIntoView({ x, y }: SceneThing): void {
    const { cellPx } = this.state.current;
    if (this.in3d()) return this.view3d()?.bringIntoView({ x: x * cellPx, y: y * cellPx });
    const [stage, board] = [this.stage()?.nativeElement, this.board()?.nativeElement];
    if (!stage || !board) return;
    const [view, map] = [stage.getBoundingClientRect(), board.getBoundingClientRect()];
    const shown = this.state.shownAt(x, y);
    stage.scrollLeft += map.left + shown.x - (view.left + view.width / 2);
    stage.scrollTop += map.top + shown.y - (view.top + view.height / 2);
  }

  private applyZoom(z: number, fitting = false): void {
    this.fitting = fitting;
    this.state.zoom.set(z);
    this.draftSignal.update((v) => v + 1);
  }

  protected readonly lastBackgroundColor = signal('#ece6d9');

  protected readonly canvasBackground = computed(() => {
    this.state.sceneTick();
    return this.state.whole.background === 'transparent'
      ? 'repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px'
      : null;
  });

  protected backgroundTransparent(): boolean {
    return this.state.whole.background === 'transparent';
  }

  protected backgroundColorValue(): string {
    const bg = this.state.whole.background;
    return bg === 'transparent' ? this.lastBackgroundColor() : bg;
  }

  protected setBackgroundColor(color: string): void {
    this.lastBackgroundColor.set(color);
    this.state.setBackground(color);
  }

  protected toggleBackgroundTransparent(transparent: boolean): void {
    if (transparent) {
      const bg = this.state.whole.background;
      if (bg !== 'transparent') this.lastBackgroundColor.set(bg);
      this.state.setBackground('transparent');
    } else {
      this.state.setBackground(this.lastBackgroundColor());
    }
  }

  protected setFillMode(mode: 'solid' | 'texture'): void {
    this.state.fillMode.set(mode);
  }

  protected zoomIn(): void {
    if (this.in3d()) return this.view3d()?.zoom(BUTTON_ZOOM_BY);
    this.applyZoom(Math.min(MAX_ZOOM, this.state.zoom() + 0.25));
  }
  protected zoomOut(): void {
    if (this.in3d()) return this.view3d()?.zoom(1 / BUTTON_ZOOM_BY);
    this.applyZoom(Math.max(MIN_ZOOM, this.state.zoom() - 0.25));
  }
  protected zoomReset(): void {
    this.applyZoom(1);
  }

  /**
   * Zooms so that the whole map fits in the view with the margin round it, to no more than `most`
   * times its size: up to its own size as the editor opens and as a map is loaded or brought in, so
   * that a small map is not blown up, and further from the button. A view not laid out yet is left.
   */
  protected fitToView(most = MAX_ZOOM): void {
    this.view3d()?.showWhole();
    const container = this.stage()?.nativeElement;
    if (!container) return;
    const roomX = container.clientWidth - STAGE_MARGIN_PX * 2;
    const roomY = container.clientHeight - STAGE_MARGIN_PX * 2;
    if (roomX <= 0 || roomY <= 0) return;
    const scene = this.state.current;
    const fit = Math.min(roomX / sceneWidthPx(scene), roomY / sceneHeightPx(scene));
    this.applyZoom(clamp(fit, MIN_ZOOM, most), true);
  }

  protected onResizeCols(value: number): void {
    const cols = clamp(Math.round(value), 1, 100);
    this.state.resize(cols, this.state.current.rows);
  }
  protected onResizeRows(value: number): void {
    const rows = clamp(Math.round(value), 1, 100);
    this.state.resize(this.state.current.cols, rows);
  }
  protected onCellPx(value: number): void {
    this.state.setCellPx(clamp(Math.round(value), 16, 256));
  }

  private renderLayerThumb(layer: MapLayer): string {
    if (typeof document === 'undefined') return '';
    const scene = this.state.current;
    const w = sceneWidthPx(scene);
    const h = sceneHeightPx(scene);
    if (w <= 0 || h <= 0) return '';
    const maxDim = 48;
    const scale = Math.min(maxDim / w, maxDim / h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const single: MapScene = { ...scene, gridVisible: false, background: 'transparent', layers: [layer] };
    ctx.scale(scale, scale);
    renderScene(ctx, single, this.images.helpersFor(ctx), { drawGrid: false, drawFunctionLayers: true });
    try {
      return canvas.toDataURL();
    } catch {
      return '';
    }
  }

  protected async save(): Promise<void> {
    this.fileMenuOpen.set(false);
    await this.files.download();
  }

  protected triggerLoad(): void {
    this.fileMenuOpen.set(false);
    this.fileInput()?.nativeElement.click();
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !(await this.mayLoseMap('loadConfirm'))) return;
    if (await this.files.open(file)) {
      await this.drafts.beginAnew();
      this.fitToView(1);
    } else this.errorNotice.show(this.t('feature.mapEditor.actions.loadError'));
  }

  protected async saveImage(): Promise<void> {
    this.fileMenuOpen.set(false);
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (this.exportsThings()) await this.files.bakeSeen(this.exportScale(), this.things.hidden());
      else await this.files.bake(this.exportScale());
      this.notice.show(this.t('feature.mapEditor.actions.savedImage'));
    } catch {
      this.errorNotice.show(this.t('feature.mapEditor.actions.exportError'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Brings the table that is out into the editor, once the user agrees to lose what is drawn. */
  protected async importTable(): Promise<void> {
    this.fileMenuOpen.set(false);
    if (this.busy()) return;
    const result = await this.files.bringInTable(() =>
      this.confirm.ask(this.t('feature.mapEditor.actions.importTableConfirm'))
    );
    if (result === 'noTable') this.errorNotice.show(this.t('feature.mapEditor.actions.importTableNoTable'));
    if (result === 'done') {
      await this.drafts.beginAnew();
      this.fitToView(1);
      this.notice.show(this.t('feature.mapEditor.actions.importTableDone'));
    }
  }

  /** Says what kept what was painted off the table, if anything did; true where it was laid. */
  private reportFunctionApply(result: FunctionApplyResult): boolean {
    if (result === 'noTable') this.errorNotice.show(this.t('feature.mapEditor.actions.importTableNoTable'));
    if (result === 'gridMismatch') {
      this.errorNotice.show(this.t('feature.mapEditor.actions.applyFunctionsGridMismatch'));
    }
    if (result === 'modelMissing') {
      this.errorNotice.show(this.t('feature.mapEditor.actions.applyFunctionsModelMissing'));
    }
    return result === 'done';
  }

  /** Begins a new map, once the user agrees to lose what is drawn. */
  protected async newMap(): Promise<void> {
    this.fileMenuOpen.set(false);
    if (!this.state.isUntouched && !(await this.confirm.ask(this.t('feature.mapEditor.actions.newMapConfirm')))) return;
    this.files.begin();
    await this.drafts.beginAnew();
    this.fitToView(1);
  }

  /** Asks, where the map holds anything the table was not given, whether it may be lost. */
  private async mayLoseMap(asking: string): Promise<boolean> {
    return this.drafts.waiting() < 1 || this.confirm.ask(this.t(`feature.mapEditor.actions.${asking}`));
  }

  /** Puts the map out on the table: what stands on it, what is painted for what it does, and its floor where it changed. */
  protected async putOut(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const strangers = this.files.strangersOnTable();
      const clearing = (strangers.blocks > 0 || strangers.ground) && (await this.asksToClear(strangers));
      if (this.reportFunctionApply(await this.files.putOut(this.exportScale(), clearing)))
        this.saidPutOut('putOutDone');
    } catch {
      this.errorNotice.show(this.t('feature.mapEditor.actions.exportError'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Asks whether what is on the table of another place is to go as the map is put out; left as it is otherwise. */
  private asksToClear({ blocks, ground }: Strangers): Promise<boolean> {
    const asked = blocks < 1 ? 'clearGround' : ground ? 'clearTableAndGround' : 'clearTable';
    return this.confirm.ask({
      message: this.t(`feature.mapEditor.actions.${asked}`, { count: blocks }),
      okLabel: this.t('feature.mapEditor.actions.clearTableOk'),
      cancelLabel: this.t('feature.mapEditor.actions.clearTableKeep'),
    });
  }

  /** Says the table was given the map, and offers to take it back for a while. */
  private saidPutOut(done: string): void {
    this.drafts.resumed.set(null);
    this.notice.show(this.t(`feature.mapEditor.actions.${done}`));
    this.offersTakeBack.show(this.files.takeBack);
  }

  protected takeBackPutOut(): void {
    const takeBack = this.offersTakeBack();
    this.offersTakeBack.clear();
    this.notice.clear();
    takeBack?.();
  }

  protected async applyFunctionsOnly(): Promise<void> {
    this.fileMenuOpen.set(false);
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (this.reportFunctionApply(await this.files.applyFunctions())) this.saidPutOut('applyFunctionsDone');
    } finally {
      this.busy.set(false);
    }
  }

  protected async setAsTable(): Promise<void> {
    this.fileMenuOpen.set(false);
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const applied = await this.files.layOnTable(this.exportScale());
      if (applied === null || this.reportFunctionApply(applied)) this.saidPutOut('setTableDone');
    } catch {
      this.errorNotice.show(this.t('feature.mapEditor.actions.exportError'));
    } finally {
      this.busy.set(false);
    }
  }

  protected zoomPercent(): number {
    return Math.round(this.state.zoom() * 100);
  }
}

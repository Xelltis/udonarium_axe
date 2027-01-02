import { clamp } from '@axe/core/util/clamp';
import { MAP_FUNCTION_ROLES, MapFunctionRole, sanitizeFunctionLayerLook } from '@axe/domain/map-editor/function-layer';
import { RAISED_CELLS } from '@axe/domain/map-editor/raised-floor';
import {
  CellLayer,
  DEFAULT_SCENE_BACKGROUND,
  DEFAULT_SCENE_GRID_COLOR,
  FillStyle,
  ImageItem,
  MAP_SCENE_VERSION,
  MapLayer,
  MapScene,
  SceneGuideLine,
  ShapeItem,
  ShapeShadow,
  SoftStroke,
  StrokeDash,
  StrokeStyle,
} from '@axe/domain/map-editor/scene';
import { sanitizeLaid, sanitizeThings, writeLaid } from '@axe/domain/map-editor/scene-things';
import { LEAST_SOFT_RADIUS, MOST_SOFT_RADIUS } from '@axe/domain/map-editor/soft-paint';
import { STOREY_CELLS } from '@axe/domain/map-editor/storeys';
import { normalizeTextureId } from '@axe/domain/map-editor/textures';
import { GridType } from '@axe/domain/tabletop/game-table';
import { decodeGroundHeights, decodeGroundPaint } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { decodeGroundTreads } from '@axe/domain/tabletop/ground/ground-treads';
import { MOST_STOREYS } from '@axe/domain/tabletop/storeys/storey-tag';

/**
 * The JSON text of a scene, stamped with the current scene version, as map files and whiteboards
 * store it.
 */
export function serializeScene(scene: MapScene): string {
  const laid = scene.laid && writeLaid(scene.things ?? [], scene.laid);
  return JSON.stringify({ ...scene, version: MAP_SCENE_VERSION, ...(laid ? { laid } : {}) });
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isPositiveFiniteNumber(v: unknown): v is number {
  return isFiniteNumber(v) && (v as number) > 0;
}

const VALID_KINDS = new Set(['cell', 'shape', 'stamp', 'freehand', 'text', 'image', 'function', 'relief']);

const VALID_DASHES = new Set<StrokeDash>(['solid', 'dashed', 'dotted', 'dashdot', 'longdash']);

const VALID_SHAPE_KINDS = new Set<ShapeItem['shape']>([
  'rect',
  'ellipse',
  'line',
  'polygon',
  'polyline',
  'curve',
  'closedCurve',
]);

function sanitizeDash(value: unknown): StrokeDash | undefined {
  return typeof value === 'string' && VALID_DASHES.has(value as StrokeDash) ? (value as StrokeDash) : undefined;
}

function sanitizeShadow(value: unknown): ShapeShadow | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  return {
    color: typeof v['color'] === 'string' ? v['color'] : '#000000',
    blur: isFiniteNumber(v['blur']) ? (v['blur'] as number) : 0,
    offsetX: isFiniteNumber(v['offsetX']) ? (v['offsetX'] as number) : 0,
    offsetY: isFiniteNumber(v['offsetY']) ? (v['offsetY'] as number) : 0,
  };
}

function sanitizeFill(value: unknown): FillStyle | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v['type'] === 'solid') {
    return { type: 'solid', color: typeof v['color'] === 'string' ? v['color'] : '#000000' };
  }
  if (v['type'] === 'texture' && typeof v['textureId'] === 'string') {
    const from = v['from'] as Record<string, unknown> | undefined;
    const [x, y] = [from?.['x'], from?.['y']];
    return {
      type: 'texture',
      textureId: normalizeTextureId(v['textureId']),
      scale: isFiniteNumber(v['scale']) ? (v['scale'] as number) : 1,
      rotation: isFiniteNumber(v['rotation']) ? (v['rotation'] as number) : 0,
      ...(isFiniteNumber(x) && isFiniteNumber(y) ? { from: { x: x as number, y: y as number } } : {}),
    };
  }
  return null;
}

/** The numbers of a list of coordinates; a list with anything else in it, or no list, is empty. */
function sanitizePoints(value: unknown): number[] {
  return Array.isArray(value) && value.every(isFiniteNumber) ? (value as number[]) : [];
}

function sanitizeStroke(value: unknown): StrokeStyle | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const stroke: StrokeStyle = {
    color: typeof v['color'] === 'string' ? v['color'] : '#000000',
    width: isFiniteNumber(v['width']) ? v['width'] : 1,
  };
  const dash = sanitizeDash(v['dash']);
  if (dash) stroke.dash = dash;
  if ('fill' in v) stroke.fill = v['fill'] == null ? null : sanitizeFill(v['fill']);
  return stroke;
}

function sanitizeShapeItem(raw: unknown): ShapeItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const shape = r['shape'] as ShapeItem['shape'];
  if (!VALID_SHAPE_KINDS.has(shape)) return null;
  const item: ShapeItem = {
    id: String(r['id'] ?? ''),
    shape,
    points: sanitizePoints(r['points']),
    fill: r['fill'] == null ? null : sanitizeFill(r['fill']),
    stroke: sanitizeStroke(r['stroke']),
    rotation: isFiniteNumber(r['rotation']) ? r['rotation'] : 0,
  };
  if ('shadow' in r) item.shadow = r['shadow'] == null ? null : sanitizeShadow(r['shadow']);
  return item;
}

function sanitizeImageItem(raw: unknown): ImageItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const number = (key: string, miss: number): number => (isFiniteNumber(r[key]) ? r[key] : miss);
  const item: ImageItem = {
    id: String(r['id'] ?? ''),
    imageIdentifier: typeof r['imageIdentifier'] === 'string' ? r['imageIdentifier'] : '',
    x: number('x', 0),
    y: number('y', 0),
    w: number('w', 0),
    h: number('h', 0),
    rotation: number('rotation', 0),
    opacity: number('opacity', 1),
  };
  if ('clipToCells' in r) item.clipToCells = r['clipToCells'] === true;
  if ('flipX' in r) item.flipX = r['flipX'] === true;
  if ('flipY' in r) item.flipY = r['flipY'] === true;
  const crop = sanitizeCrop(r['crop']);
  if (crop) item.crop = crop;
  return item;
}

function sanitizeCrop(raw: unknown): ImageItem['crop'] {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const sides = ['x', 'y', 'w', 'h'].map((side) => r[side]);
  if (!sides.every((side) => typeof side === 'number' && Number.isFinite(side))) return undefined;
  const [x, y, w, h] = sides as number[];
  if (w <= 0 || h <= 0) return undefined;
  return { x, y, w, h };
}

const VALID_GRID_TYPES = new Set<number>([
  GridType.NONE,
  GridType.SQUARE,
  GridType.HEX_VERTICAL,
  GridType.HEX_HORIZONTAL,
]);

function sanitizeGridType(value: unknown): GridType {
  return typeof value === 'number' && VALID_GRID_TYPES.has(value) ? (value as GridType) : GridType.SQUARE;
}

function isValidLayer(layer: unknown): boolean {
  if (typeof layer !== 'object' || layer === null) return false;
  const l = layer as Record<string, unknown>;
  if (typeof l['id'] !== 'string') return false;
  if (!VALID_KINDS.has(l['kind'] as string)) return false;
  if (typeof l['name'] !== 'string') return false;
  return true;
}

/**
 * Whether a value has the outline of a scene: a numeric version, positive columns, rows and cell
 * size, and layers that each have an id, a known kind and a name.
 *
 * Only the outline is checked; the layers' contents are cleaned by `deserializeScene`.
 */
export function isMapScene(value: unknown): value is MapScene {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (!isFiniteNumber(v['version'])) return false;
  if (!isPositiveFiniteNumber(v['cols'])) return false;
  if (!isPositiveFiniteNumber(v['rows'])) return false;
  if (!isPositiveFiniteNumber(v['cellPx'])) return false;
  if (!Array.isArray(v['layers'])) return false;
  for (const layer of v['layers']) {
    if (!isValidLayer(layer)) return false;
  }
  return true;
}

/** A painted cell is remembered by its key alone, so whatever was written for it reads as painted. */
function sanitizeFunctionCells(value: unknown): Record<string, true> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const cells: Record<string, true> = {};
  for (const [key, held] of Object.entries(value as Record<string, unknown>)) {
    if (held) cells[key] = true;
  }
  return cells;
}

/**
 * The chunks of a relief layer that read as chunks: a place of two whole numbers, and text that
 * decodes as what the chunk keeps, its heights, its paint or its treads.
 */
function sanitizeReliefChunks(value: unknown, decodes: (text: string) => unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const chunks: Record<string, string> = {};
  for (const [key, held] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d+,\d+$/.test(key) || typeof held !== 'string' || !decodes(held)) continue;
    chunks[key] = held;
  }
  return chunks;
}

/** The ground a relief layer levels, left out where it levels none, as a layer made before any was levelled does. */
function levelledIn(value: unknown): { treads?: Record<string, string> } {
  const treads = sanitizeReliefChunks(value, decodeGroundTreads);
  return Object.keys(treads).length > 0 ? { treads } : {};
}

/** The cells whose floors are laid on posts, as kept: those told of by a height a floor may have. */
function sanitizeRaised(value: unknown): Pick<CellLayer, 'raised'> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const { least, most } = RAISED_CELLS;
  const told = Object.entries(value as Record<string, unknown>).flatMap(([key, rise]) =>
    isFiniteNumber(rise) && rise >= least ? [[key, Math.min(most, rise)] as const] : []
  );
  return told.length > 0 ? { raised: Object.fromEntries(told) } : {};
}

/** What is painted free of the cells of a layer, and which cells lie over how much of it; nothing where it holds none. */
function sanitizeStrokes(value: unknown, after: unknown): Pick<CellLayer, 'strokes' | 'after'> {
  if (!Array.isArray(value) || value.length < 1) return {};
  const strokes = value.map((raw: Record<string, unknown> | null, index): SoftStroke => {
    const points = Array.isArray(raw?.['points']) ? (raw['points'] as unknown[]) : [];
    const radius = raw?.['radius'];
    const rough = raw?.['rough'];
    const fill = sanitizeFill(raw?.['fill']);
    const isRead = (fill !== null || raw?.['fill'] === null) && points.every(isFiniteNumber);
    return {
      id: typeof raw?.['id'] === 'string' ? raw['id'] : `stroke-${index}`,
      fill,
      radius: clamp(isFiniteNumber(radius) ? radius : 1, LEAST_SOFT_RADIUS, MOST_SOFT_RADIUS),
      rough: clamp(isFiniteNumber(rough) ? rough : 0, 0, 1),
      // A stroke that cannot be read keeps its place with nothing painted, as the cells are told apart by the count of them.
      points: isRead ? (points as number[]).slice(0, points.length - (points.length % 2)) : [],
    };
  });
  const told = typeof after === 'object' && after !== null ? Object.entries(after as Record<string, unknown>) : [];
  const over = told.filter((one): one is [string, number] => isFiniteNumber(one[1]) && one[1] > 0);
  return {
    strokes,
    ...(over.length > 0
      ? { after: Object.fromEntries(over.map(([key, n]) => [key, Math.min(n, strokes.length)])) }
      : {}),
  };
}

function sanitizeLayer(raw: Record<string, unknown>): MapLayer {
  const base = {
    id: String(raw['id'] ?? ''),
    kind: raw['kind'] as MapLayer['kind'],
    name: String(raw['name'] ?? ''),
    visible: raw['visible'] !== false,
    locked: raw['locked'] === true,
    opacity: clamp(isFiniteNumber(raw['opacity']) ? (raw['opacity'] as number) : 1, 0, 1),
    group: typeof raw['group'] === 'string' && raw['group'] ? (raw['group'] as string) : undefined,
  };

  switch (raw['kind']) {
    case 'cell':
      return {
        ...base,
        kind: 'cell',
        cells: (typeof raw['cells'] === 'object' && raw['cells'] !== null && !Array.isArray(raw['cells'])
          ? raw['cells']
          : {}) as Record<string, never>,
        ...(raw['rooms'] === true ? { rooms: true as const } : {}),
        ...(raw['gardens'] === true ? { gardens: true as const } : {}),
        ...sanitizeRaised(raw['raised']),
        ...sanitizeStrokes(raw['strokes'], raw['after']),
      };
    case 'function': {
      const look = sanitizeFunctionLayerLook(raw['role'], raw['spec']);
      return {
        ...base,
        kind: 'function',
        role: look.role,
        cells: sanitizeFunctionCells(raw['cells']),
        spec: look.spec,
        ...(raw['sewers'] === true ? { sewers: true as const } : {}),
      };
    }
    case 'relief':
      return {
        ...base,
        kind: 'relief',
        chunks: sanitizeReliefChunks(raw['chunks'], decodeGroundHeights),
        paint: sanitizeReliefChunks(raw['paint'], decodeGroundPaint),
        ...levelledIn(raw['treads']),
      };
    case 'shape':
      return {
        ...base,
        kind: 'shape',
        items: Array.isArray(raw['items'])
          ? (raw['items'].map(sanitizeShapeItem).filter((i): i is ShapeItem => i !== null) as ShapeItem[])
          : [],
      };
    case 'stamp':
      return { ...base, kind: 'stamp', items: Array.isArray(raw['items']) ? raw['items'] : [] };
    case 'freehand':
      return { ...base, kind: 'freehand', strokes: Array.isArray(raw['strokes']) ? raw['strokes'] : [] };
    case 'text':
      return { ...base, kind: 'text', items: Array.isArray(raw['items']) ? raw['items'] : [] };
    case 'image':
      return {
        ...base,
        kind: 'image',
        items: Array.isArray(raw['items'])
          ? (raw['items'].map(sanitizeImageItem).filter((i): i is ImageItem => i !== null) as ImageItem[])
          : [],
      };
    default:
      return { ...base, kind: 'cell', cells: {} };
  }
}

/**
 * Reads a scene from JSON text, cleaning it as it goes, or null when the text is not JSON or not a
 * scene.
 *
 * Layers of unknown kinds are dropped, missing settings fall back to their defaults, and shapes and
 * images that cannot be drawn are left out. The result always carries the current scene version.
 */
export function deserializeScene(json: string): MapScene | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  return readScene(parsed);
}

/** Reads a scene from loose saved data, the storeys over the ground each as one of its own on the same cells. */
function readScene(parsed: unknown): MapScene | null {
  if (typeof parsed !== 'object' || parsed === null) return null;
  const raw = parsed as Record<string, unknown>;

  if (!Array.isArray(raw['layers'])) return null;
  const rawLayers = (raw['layers'] as unknown[]).filter((l) => {
    if (typeof l !== 'object' || l === null) return false;
    return VALID_KINDS.has((l as Record<string, unknown>)['kind'] as string);
  });

  const filtered = { ...raw, layers: rawLayers };
  if (!isMapScene(filtered)) return null;

  const things = sanitizeThings(raw['things']);
  const laid = sanitizeLaid(raw['laid'], things ?? []);
  const upper = readUpper(raw);
  return {
    version: MAP_SCENE_VERSION,
    cols: raw['cols'] as number,
    rows: raw['rows'] as number,
    cellPx: raw['cellPx'] as number,
    gridType: sanitizeGridType(raw['gridType']),
    background: typeof raw['background'] === 'string' ? raw['background'] : DEFAULT_SCENE_BACKGROUND,
    gridColor: typeof raw['gridColor'] === 'string' ? raw['gridColor'] : DEFAULT_SCENE_GRID_COLOR,
    gridVisible: raw['gridVisible'] !== false,
    layers: rawLayers.map((l) => sanitizeLayer(l as Record<string, unknown>)),
    guides: sanitizeGuides(raw['guides']),
    paintedRoles: sanitizePaintedRoles(raw['paintedRoles']),
    paintedRelief: raw['paintedRelief'] === true ? true : undefined,
    ...(things ? { things } : {}),
    ...(laid ? { laid } : {}),
    ...(upper.length > 0 ? { upper } : {}),
  };
}

/** The storeys over the ground of a saved scene, from the second up, each on the cells of the whole and over the one under it. */
function readUpper(raw: Record<string, unknown>): MapScene[] {
  if (!Array.isArray(raw['upper'])) return [];
  const upper: MapScene[] = [];
  let below = 0;
  for (const held of (raw['upper'] as unknown[]).slice(0, MOST_STOREYS - 1)) {
    const { cols, rows, cellPx, gridType } = raw;
    const read = readScene({
      ...(typeof held === 'object' ? held : {}),
      cols,
      rows,
      cellPx,
      gridType,
      upper: undefined,
    });
    if (!read) continue;
    const told = (held as Record<string, unknown>)['floorAt'];
    const rise = (isFiniteNumber(told) ? told : below + STOREY_CELLS.least) - below;
    below += clamp(rise, STOREY_CELLS.least, STOREY_CELLS.most);
    const { laid: _laid, ...storey } = read;
    upper.push({ ...storey, floorAt: below });
  }
  return upper;
}

/**
 * The roles a saved scene had painted, keeping only the ones this version knows.
 *
 * Read back rather than worked out afresh from the layers: a scene is saved with its layers
 * deleted precisely when somebody meant to delete them, and the whole point of the list is to
 * outlive the layer.
 */
function sanitizePaintedRoles(raw: unknown): MapFunctionRole[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const kept = [...new Set(raw.filter((role): role is MapFunctionRole => MAP_FUNCTION_ROLES.includes(role)))];
  return kept.length > 0 ? kept : undefined;
}

function sanitizeGuides(raw: unknown): SceneGuideLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const kept = raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .filter((entry) => (entry['axis'] === 'x' || entry['axis'] === 'y') && isFiniteNumber(entry['at']))
    .map((entry) => ({ id: String(entry['id'] ?? ''), axis: entry['axis'] as 'x' | 'y', at: entry['at'] as number }));
  return kept.length > 0 ? kept : undefined;
}

/**
 * The tools the editor offers, and the kinds of drawing each makes.
 *
 * It is **vocabulary** rather than screen state, so it belongs to the model, where both the renderer and the model can find it.
 */

export type EditorTool =
  | 'settings'
  | 'select'
  | 'cellPaint'
  | 'cellErase'
  | 'fill'
  | 'shape'
  | 'line'
  | 'polygon'
  | 'freehand'
  | 'text'
  | 'stamp'
  | 'image'
  | 'functionPaint'
  | 'functionErase'
  | 'relief'
  | 'steps'
  | 'room'
  | 'wall'
  | 'garden'
  | 'ship'
  | 'tower'
  | 'sewer'
  | 'pyramid'
  | 'look';

/** The tools that work on the ground of a map, of which a storey over it has none. */
export const GROUND_TOOLS: ReadonlySet<EditorTool> = new Set([
  'relief',
  'look',
  'garden',
  'ship',
  'tower',
  'sewer',
  'pyramid',
]);

export type LineKind = 'straight' | 'polyline' | 'curve' | 'closedCurve';

export type ShapeGeneratorKind =
  'rect' | 'ellipse' | 'triangle' | 'pentagon' | 'hexagon' | 'star5' | 'star6' | 'balloon';

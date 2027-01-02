import type { EditorTool, LineKind } from '@axe/domain/map-editor/editor-tool';
import type { GroundShape } from '@axe/domain/map-editor/ground-shapes';
import type { Laying } from '@axe/domain/map-editor/thing-strew';

/** What a hand does over the map: what is pressed, dragged or turned, and with which key held down. */
export type HintMove =
  | 'drag'
  | 'press'
  | 'shelfDrag'
  | 'altDrag'
  | 'shiftDrag'
  | 'shiftPress'
  | 'doublePress'
  | 'wheel'
  | 'shiftWheel'
  | 'alt'
  | 'rightDrag'
  | 'shiftRightDrag'
  | 'twoFingers'
  | 'pageKeys'
  | 'esc';

/** What comes of it. */
export type HintDeed =
  | 'putDown'
  | 'turn'
  | 'size'
  | 'free'
  | 'putAway'
  | 'cancel'
  | 'move'
  | 'copy'
  | 'pickMore'
  | 'pickWithin'
  | 'lay'
  | 'strew'
  | 'clear'
  | 'paint'
  | 'erase'
  | 'fill'
  | 'draw'
  | 'corner'
  | 'finish'
  | 'write'
  | 'shape'
  | 'nearer'
  | 'room'
  | 'pickRoom'
  | 'moveRoom'
  | 'roomInside'
  | 'roomApart'
  | 'garden'
  | 'pickGarden'
  | 'moveGarden'
  | 'ship'
  | 'tower'
  | 'sewer'
  | 'pyramid'
  | 'wall'
  | 'straight'
  | 'pickLook'
  | 'raise'
  | 'dig'
  | 'stairs'
  | 'ramp'
  | 'bridge'
  | 'levelOff'
  | 'freely'
  | 'slide'
  | 'storey'
  | 'goOver'
  | 'look';

/** One thing a hand may do now, and what comes of it. */
export interface EditorHint {
  readonly move: HintMove;
  readonly deed: HintDeed;
}

/** What the hints depend on: the tool in hand, what it holds or has picked, and how the map is seen and worked. */
export interface HintSituation {
  readonly tool: EditorTool;
  readonly lineKind: LineKind;
  /** Whether a thing off the shelf is in hand, to be set down. */
  readonly holding: boolean;
  /** How things are set down: one at a press, one to a cell along the way, or strewn about. */
  readonly laying: Laying;
  readonly picked: boolean;
  /** Whether a look over the ground is laid over a rectangle rather than along the way of the hand. */
  readonly byBox?: boolean;
  /** What the ground is being shaped into in steps, with the tool for that. */
  readonly ground?: GroundShape;
  readonly in3d: boolean;
  /** Whether the map has more than one storey to go between. */
  readonly storeys?: boolean;
  /** Whether the map is worked with fingers, which have no wheel, no second button and no keys. */
  readonly byTouch: boolean;
}

/** What a drag does with each shape the ground is made into. */
const SHAPED: Readonly<Record<GroundShape, HintDeed>> = {
  terrace: 'raise',
  pit: 'dig',
  stairs: 'stairs',
  ramp: 'ramp',
  bridge: 'bridge',
  clear: 'levelOff',
};

/** What only a mouse or a keyboard does. */
const NOT_BY_TOUCH: ReadonlySet<HintMove> = new Set([
  'altDrag',
  'shiftDrag',
  'shiftPress',
  'wheel',
  'shiftWheel',
  'alt',
  'rightDrag',
  'shiftRightDrag',
  'esc',
  'pageKeys',
  'shelfDrag',
]);

function ofTool({ tool, lineKind, holding, laying, picked, byBox, ground = 'terrace' }: HintSituation): EditorHint[] {
  switch (tool) {
    case 'select':
      if (holding) {
        return [
          laying === 'one'
            ? { move: 'press', deed: 'putDown' }
            : { move: 'drag', deed: laying === 'row' ? 'lay' : 'strew' },
          { move: 'wheel', deed: 'turn' },
          { move: 'shiftWheel', deed: 'size' },
          ...(laying === 'one' ? [{ move: 'alt', deed: 'free' } as const] : []),
          ...(laying === 'strew' ? [{ move: 'altDrag', deed: 'clear' } as const] : []),
          { move: 'esc', deed: 'putAway' },
        ];
      }
      if (picked) {
        return [
          { move: 'drag', deed: 'move' },
          { move: 'altDrag', deed: 'copy' },
          { move: 'shiftPress', deed: 'pickMore' },
        ];
      }
      return [
        { move: 'shelfDrag', deed: 'putDown' },
        { move: 'drag', deed: 'pickWithin' },
      ];
    case 'room':
      return [
        { move: 'drag', deed: picked ? 'moveRoom' : 'room' },
        ...(picked ? [] : [{ move: 'press', deed: 'pickRoom' } as const]),
        { move: 'shiftDrag', deed: 'roomInside' },
        ...(picked ? [] : [{ move: 'altDrag', deed: 'roomApart' } as const]),
      ];
    case 'wall':
      return [
        { move: 'drag', deed: 'wall' },
        { move: 'shiftDrag', deed: 'straight' },
        { move: 'altDrag', deed: 'clear' },
      ];
    case 'garden':
      return [
        { move: 'drag', deed: picked ? 'moveGarden' : 'garden' },
        ...(picked ? [] : [{ move: 'press', deed: 'pickGarden' } as const]),
      ];
    case 'ship':
      return [{ move: 'drag', deed: 'ship' }];
    case 'tower':
      return [{ move: 'drag', deed: 'tower' }];
    case 'sewer':
      return [{ move: 'drag', deed: 'sewer' }];
    case 'pyramid':
      return [{ move: 'drag', deed: 'pyramid' }];
    case 'look':
      return [
        { move: 'drag', deed: byBox ? 'putDown' : 'paint' },
        ...(byBox ? [{ move: 'press', deed: 'pickLook' } as const] : []),
        { move: 'altDrag', deed: 'clear' },
      ];
    case 'cellPaint':
    case 'functionPaint':
      return [{ move: 'drag', deed: 'paint' }];
    case 'steps':
      return [
        { move: 'drag', deed: SHAPED[ground] },
        { move: 'altDrag', deed: 'freely' },
      ];
    case 'relief':
      return [{ move: 'drag', deed: 'shape' }];
    case 'cellErase':
    case 'functionErase':
      return [{ move: 'drag', deed: 'erase' }];
    case 'fill':
      return [{ move: 'press', deed: 'fill' }];
    case 'freehand':
    case 'shape':
      return [{ move: 'drag', deed: 'draw' }];
    case 'line':
      if (lineKind === 'straight') return [{ move: 'drag', deed: 'draw' }];
      return [
        { move: 'press', deed: 'corner' },
        { move: 'doublePress', deed: 'finish' },
      ];
    case 'polygon':
      return [
        { move: 'press', deed: 'corner' },
        { move: 'doublePress', deed: 'finish' },
      ];
    case 'text':
      return [
        { move: 'press', deed: 'write' },
        { move: 'esc', deed: 'cancel' },
      ];
    case 'stamp':
    case 'image':
      return [{ move: 'press', deed: 'putDown' }];
    default:
      return [];
  }
}

/**
 * What a hand may do over the map just now, the most to the point first: what the tool in hand does, and then
 * how the view is moved, as the map is seen and as it is worked.
 */
export function editorHints(situation: HintSituation): EditorHint[] {
  const { in3d, byTouch, holding, tool, storeys } = situation;
  const view: EditorHint[] = byTouch
    ? [{ move: 'twoFingers', deed: in3d ? 'look' : 'slide' }]
    : [
        { move: 'rightDrag', deed: in3d ? 'look' : 'slide' },
        ...(in3d ? [{ move: 'shiftRightDrag', deed: 'goOver' } as const] : []),
        ...(tool === 'select' && holding ? [] : [{ move: 'wheel', deed: 'nearer' } as const]),
        ...(storeys ? [{ move: 'pageKeys', deed: 'storey' } as const] : []),
      ];
  return [...ofTool(situation).filter(({ move }) => !byTouch || !NOT_BY_TOUCH.has(move)), ...view];
}

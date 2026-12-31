import { DOCK_ISLAND_GAP_PX, NO_DOCK_COLUMNS, tableRangeOf } from '@axe/domain/ui/panel-dock';
import {
  dragPointer2d,
  handleInputMove,
  handleInputStart,
  MovableInteractionContext,
} from '@axe/ui/directives/movable-interaction';

describe('movable interaction', () => {
  /** An element laid out at a size. */
  function elementOf(width: number, height: number): HTMLElement {
    const element = document.createElement('div');
    Object.defineProperty(element, 'clientWidth', { value: width });
    Object.defineProperty(element, 'clientHeight', { value: height });
    return element;
  }
  /** A piece held on the floor, whose camera draws it at `scale` wherever it is. */
  function heldPiece(scale: (y: number) => number | null, startDrawnScale: number | null) {
    const emit = () => undefined;
    return {
      isGridSnap: false,
      isDisable: () => false,
      isReadOnly: () => false,
      isScratchOwner: () => false,
      input: { isGrabbing: true, isDragging: true, pointer: { x: 400, y: 300, z: 0 }, cancel: () => undefined },
      pointerDeviceService: { isDragging: true },
      coordinateService: {
        convertToFace: (pointer: { x: number; y: number }) => ({ x: pointer.x, y: pointer.y, z: 0 }),
        drawnScaleOnFace: (point: { y: number }) => scale(point.y),
        convertFromFace: (point: { x: number; y: number; z: number }) => point,
      },
      tableRange: () => tableRangeOf({ width: 1280, height: 800 }, NO_DOCK_COLUMNS),
      nativeElement: elementOf(80, 37),
      currentSurface: () => 'floor',
      footprintNow: () => null,
      contactSupportZ: () => 0,
      heldUnder: () => null,
      heldAt: () => 0,
      posX: 100,
      posY: 100,
      posZ: 0,
      width: 50,
      height: 50,
      ratio: 1,
      pointerOffset2d: { x: 20, y: 20, z: 0 },
      pointerStart3d: { x: 0, y: 0, z: 0 },
      startDrawnScale,
      onstart: { emit },
      ondragstart: { emit },
      ondrag: { emit },
      ondragend: { emit },
      onend: { emit },
      setPointerEvents: () => undefined,
      setCollidableLayer: () => undefined,
      cancel: () => undefined,
      cancelTableGesture: () => undefined,
      snapToGrid: () => undefined,
    } as unknown as MovableInteractionContext;
  }

  it('closes in the hold on a piece drawn smaller than where it was taken up, a little each move', () => {
    const piece = heldPiece(() => 0.5, 1);

    handleInputMove(piece, new MouseEvent('mousemove'));

    expect(piece.ratio).toBeCloseTo(0.95, 9);
  });

  it('keeps the hold as it was for a piece drawn no smaller', () => {
    const piece = heldPiece(() => 1.2, 1);

    handleInputMove(piece, new MouseEvent('mousemove'));

    expect(piece.ratio).toBe(1);
  });

  it('keeps the hold as it was before the table has a camera', () => {
    const piece = heldPiece(() => null, null);

    handleInputMove(piece, new MouseEvent('mousemove'));

    expect(piece.ratio).toBe(1);
    expect(piece.posX).toBe(395);
  });

  it('carries a piece only as far as just inside the window', () => {
    const piece = heldPiece(() => 1, 1);
    piece.input!.pointer = { x: 1400, y: -40, z: 0 };

    expect(dragPointer2d(piece)).toEqual({ x: 1280 - 0.1, y: 0.1, z: 0 });
  });

  it('stops a piece carried over panels docked at the sides at their edge', () => {
    const piece = heldPiece(() => 1, 1);
    piece.tableRange = () => tableRangeOf({ width: 1280, height: 800 }, { left: 300, right: 200, top: 0, bottom: 0 });

    const gaps = 2 * DOCK_ISLAND_GAP_PX;
    piece.input!.pointer = { x: 120, y: 300, z: 0 };
    expect(dragPointer2d(piece).x).toBe(300 + gaps + 0.1);
    piece.input!.pointer = { x: 1200, y: 300, z: 0 };
    expect(dragPointer2d(piece).x).toBe(1280 - 200 - gaps - 0.1);
    piece.input!.pointer = { x: 600, y: 300, z: 0 };
    expect(dragPointer2d(piece).x).toBe(620);
  });

  it('takes hold of a piece where it is drawn, over the board on raised ground', () => {
    const piece = { ...heldPiece(() => 1, 1), heldAt: () => 75 };
    // Seen aslant, each step up shows as far up the screen.
    piece.coordinateService.convertFromFace = ({ x, y, z }) => ({ x, y: y - z, z: 0 });

    handleInputStart(piece, new MouseEvent('mousedown'));

    expect(piece.pointerOffset2d).toMatchObject({ x: 140 - 400, y: 118.5 - 75 - 300 });
    expect(piece.pointerStart3d.z).toBe(0);
  });

  it('takes the size of a piece from its element when it is pressed', () => {
    const piece = heldPiece(() => 1, 1);

    handleInputStart(piece, new MouseEvent('mousedown'));

    expect([piece.width, piece.height]).toEqual([80, 37]);
  });

  it('takes the size of a piece from its footprint where it has one, as a box of the screen says nothing of it', () => {
    const piece = { ...heldPiece(() => 1, 1), footprintNow: () => ({ width: 50, height: 50 }) };

    handleInputStart(piece, new MouseEvent('mousedown'));

    expect([piece.width, piece.height]).toEqual([50, 50]);
    expect(piece.pointerStart3d).toEqual({ x: 125, y: 125, z: 0 });
  });
});

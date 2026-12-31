import type { ReplayBoard } from '@axe/domain/replay/replay-board-index';
import { replayValueOfNamed } from '@axe/domain/replay/replay-data-tree';
import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import {
  type FloorPiece,
  isPieceAt,
  type StoreyFloors,
  storeyFloorsAmong,
} from '@axe/domain/tabletop/storeys/floor-between';
import { floorCutOf, storeyFloorOf, storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';

/** How far under a floor what stands on it may be kept, in table pixels. */
const ON_IT_WITHIN_PX = 4;

/** What a recorded block says of the storey it is of (`Terrain.storey`). */
export function replayStoreyTag(snapshot: ReplayObjectSnapshot): { readonly storey: string } {
  return { storey: String(syncValueOf(snapshot.syncData, 'storey') ?? '') };
}

/** A recorded table whose buildings have storeys, as it is drawn from above. */
export interface ReplayStoreys {
  readonly floors: StoreyFloors;
  /** Up to which storey it is drawn. */
  readonly shown: number;
  /** Whether a thing on the table is of a storey over that. */
  isOver(snapshot: ReplayObjectSnapshot): boolean;
}

/**
 * How a recorded table whose buildings have storeys is drawn from above: up to the highest a piece somebody owns stands
 * on, for the rooms the players are in to be seen, or the ground where nobody's piece stands on another. Null where
 * nothing on the table is of a storey over the ground.
 */
export function replayStoreysOf(board: ReplayBoard, tableIdentifier: string, gridSize: number): ReplayStoreys | null {
  const blocks = board
    .ofKind('terrain')
    .filter(({ syncData }) => syncData['parentIdentifier'] === tableIdentifier)
    .filter((one) => storeyOf(replayStoreyTag(one)) > 1);
  if (blocks.length < 1) return null;
  const measure = ({ identifier }: ReplayObjectSnapshot, name: string, fallback: number) => {
    const told = replayValueOfNamed(board.childrenOf, identifier, ['common', name]);
    return told === '' || !Number.isFinite(Number(told)) ? fallback : Number(told);
  };
  const numberOf = (snapshot: ReplayObjectSnapshot, name: string) => Number(syncValueOf(snapshot.syncData, name)) || 0;
  const cornerOf = (snapshot: ReplayObjectSnapshot) => {
    const at = (syncValueOf(snapshot.syncData, 'location') ?? {}) as Record<string, unknown>;
    return { x: Number(at['x']) || 0, y: Number(at['y']) || 0 };
  };
  const pieces = blocks
    .filter((one) => storeyFloorOf(replayStoreyTag(one)))
    .map((one): FloorPiece => {
      const { x, y } = cornerOf(one);
      const [maxX, maxY] = [x + measure(one, 'width', 1) * gridSize, y + measure(one, 'depth', 1) * gridSize];
      const footPx = measure(one, 'altitude', 0) * gridSize + numberOf(one, 'posZ');
      const storey = storeyOf(replayStoreyTag(one));
      const cut = floorCutOf(replayStoreyTag(one));
      const outline = cut?.map((corner) => ({ x: x + corner.x * gridSize, y: y + corner.y * gridSize }));
      const box = { minX: x, minY: y, maxX, maxY, ...(outline ? { outline } : {}) };
      return { storey, ...box, footPx, topPx: footPx + measure(one, 'height', 1) * gridSize };
    });
  const stoodOn = (snapshot: ReplayObjectSnapshot): number => {
    const corner = cornerOf(snapshot);
    const half = (Math.max(1, measure(snapshot, 'size', 1)) * gridSize) / 2;
    const [x, y, z] = [corner.x + half, corner.y + half, numberOf(snapshot, 'posZ') + ON_IT_WITHIN_PX];
    return pieces.reduce(
      (on, piece) => (piece.storey > on && z >= piece.topPx && isPieceAt(piece, x, y) ? piece.storey : on),
      1
    );
  };
  const isOnTable = (snapshot: ReplayObjectSnapshot) =>
    (syncValueOf(snapshot.syncData, 'location') as Record<string, unknown> | undefined)?.['name'] === 'table';
  const owned = board
    .ofKind('character')
    .filter((one) => isOnTable(one) && String(syncValueOf(one.syncData, 'owner') ?? '') !== '');
  const shown = Math.max(1, ...owned.map(stoodOn));
  return {
    floors: storeyFloorsAmong(pieces),
    shown,
    isOver: (snapshot) =>
      (snapshot.aliasName === 'terrain' ? storeyOf(replayStoreyTag(snapshot)) : stoodOn(snapshot)) > shown,
  };
}

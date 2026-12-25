import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldModelId } from '@axe/domain/tabletop/battlefield/battlefield-models';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** How many cells across and down a mountain may stand on, the largest first. */
const MOUNTAIN_SPREADS = [
  { w: 4, h: 4 },
  { w: 4, h: 3 },
  { w: 3, h: 4 },
  { w: 3, h: 3 },
  { w: 3, h: 2 },
  { w: 2, h: 3 },
  { w: 2, h: 2 },
  { w: 2, h: 1 },
  { w: 1, h: 2 },
  { w: 1, h: 1 },
] as const;

/** The models of the mountains, each by how many cells a side of the square it was made on is, the widest first. */
const MOUNTAIN_MODELS: readonly { readonly side: number; readonly model: BattlefieldModelId }[] = [
  { side: 4, model: 'mount_great' },
  { side: 3, model: 'mount_high' },
  { side: 2, model: 'mount_low' },
  { side: 1, model: 'mount_crag' },
];

/** How a mountain is drawn. */
export interface MountainLook {
  /** The model of it in green country; that of another land is named after it and made to its measures. */
  readonly model: BattlefieldModelId;
  /** How many cells to a side the model was made to stand on. */
  readonly side: number;
  readonly turn: number;
  /** How steep it stands against how it was made. */
  readonly steep: number;
}

/**
 * Stands mountains on every cell of the peaks, the widest wherever there is room for it, so that a mass
 * of peaks is a few great mountains with ridges and lesser ones about them rather than one to every cell.
 * Where they are laid, and which way the longer ones of a size run, is drawn from the seed, for no two
 * rows of them to look alike. On hexes a mountain stands on a cell and the six round it, given as the
 * rectangle of three about its middle, or on a cell alone.
 */
export function mountainsOf(board: BattlefieldBoard, seed: number): MapRect[] {
  const free = board.maskOf('peak');
  const order = Array.from(free.keys())
    .filter((index) => free[index])
    .sort((left, right) => drawn(left, seed) - drawn(right, seed) || left - right);
  const mountains: MapRect[] = [];
  const stand = (cells: readonly number[], rect: MapRect): void => {
    if (cells.some((cell) => !free[cell])) return;
    for (const cell of cells) free[cell] = 0;
    mountains.push(rect);
  };
  if (board.isHex) {
    for (const index of order) {
      const round = board.aroundOf(index);
      const { x, y } = board.point(index);
      if (round.length === 6) stand([index, ...round], { x: x - 1, y: y - 1, w: 3, h: 3 });
    }
    for (const index of order) stand([index], { ...board.point(index), w: 1, h: 1 });
    return mountains;
  }
  for (const cells of new Set(MOUNTAIN_SPREADS.map(({ w, h }) => w * h))) {
    const spreads = MOUNTAIN_SPREADS.filter(({ w, h }) => w * h === cells);
    for (const index of order) {
      const first = drawn(index, seed + cells) % spreads.length;
      for (let turn = 0; turn < spreads.length; turn++) {
        const rect = { ...board.point(index), ...spreads[(first + turn) % spreads.length] };
        const under = board.cellsOf(rect);
        if (under.length === cells) stand(under, rect);
      }
    }
  }
  return mountains;
}

/**
 * How a mountain on a rectangle of cells is drawn: as the widest model made on no more cells than it
 * stands on, turned and steep by where it stands, so that two beside each other differ.
 */
export function mountainLookOf(rect: MapRect, seed: number, width: number): MountainLook {
  const spot = drawn(rect.y * width + rect.x, seed + rect.w);
  const made = MOUNTAIN_MODELS.find(({ side }) => side * side <= rect.w * rect.h) ?? MOUNTAIN_MODELS[3];
  return { ...made, turn: (spot % 4) * 90, steep: 0.86 + ((spot >>> 4) % 32) / 110 };
}

/** A number drawn for a cell from the seed, whole and never below nothing. */
function drawn(index: number, seed: number): number {
  let mixed = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(seed + 0x5bd1, 0x85ebca6b);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0xc2b2ae35);
  return (mixed ^ (mixed >>> 13)) >>> 0;
}

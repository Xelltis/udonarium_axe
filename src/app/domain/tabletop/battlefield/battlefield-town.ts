import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldBuildingKind } from '@axe/domain/tabletop/battlefield/battlefield-models';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import type { MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';

/** A building on its lot. */
export interface BattlefieldBuilding {
  readonly kind: BattlefieldBuildingKind;
  /** The rectangle its cells lie in: all of it on squares, on hexes the one round the seven a house stands on. */
  readonly rect: MapRect;
  /** The side its front looks out on, across which its street or square lies. */
  readonly faces: Side;
  /** The cells it takes up, by index. */
  readonly cells: readonly number[];
}

/** What stands in the squares of a town. */
export type BattlefieldFixtureKind = 'fountain' | 'well' | 'stall';

export interface BattlefieldFixture {
  readonly kind: BattlefieldFixtureKind;
  readonly rect: MapRect;
  readonly faces: Side;
  readonly cells: readonly number[];
}

/** A town laid out on a board. */
export interface BattlefieldTown {
  readonly rect: MapRect;
  readonly squares: readonly MapRect[];
  readonly buildings: readonly BattlefieldBuilding[];
  readonly fixtures: readonly BattlefieldFixture[];
  /** The cells its streets run out of it by, by index. One that fills the board has none. */
  readonly gates: readonly number[];
}

/** The least room a town with a square and six houses round it takes, in cells. */
export const LEAST_TOWN = { squares: { w: 9, h: 8 }, hexes: { w: 8, h: 7 } } as const;

/** How deep the parts a town is cut into are, in cells, from the least to the most. */
interface TownCut {
  /** A street, two cells wide unless there is room over for more, or on hexes too little for two. */
  readonly street: Stretch;
  /** A row of houses along the edge of the town: one house deep. */
  readonly row: Stretch;
  /** A block between two streets: a row facing either way, or both rows back to back. */
  readonly block: Stretch;
}

interface Stretch {
  readonly least: number;
  readonly most: number;
  /** Whether it takes up slack before the others do. */
  readonly keen: boolean;
}

/** On squares a house is two cells deep or three; on hexes it stands on a hex and the six round it, always three. */
const CUTS: Readonly<Record<'squares' | 'hexes', TownCut>> = {
  squares: {
    street: { least: 2, most: 3, keen: false },
    row: { least: 2, most: 3, keen: true },
    block: { least: 2, most: 6, keen: true },
  },
  hexes: {
    street: { least: 1, most: 2, keen: true },
    row: { least: 3, most: 3, keen: false },
    block: { least: 3, most: 6, keen: false },
  },
};

/** How wide a cross street is, in cells. */
const CROSS_STREET: Stretch = { least: 2, most: 3, keen: false };
/** The shallowest block two rows stand back to back in. */
const TWO_ROWS = 4;
/** About how many cells of a town one street and one block take, across and down. */
const PITCH = { across: 9, down: 7 };
/** How wide the outermost streets of a town that fills the board are, where the sides come up. */
const OUTER_STREET = 2;
/** The widest a square is left, in a town of its own and in one that fills the board. */
const WIDEST_SQUARE = { town: 5, whole: 7 };
/** The largest town, in cells, whose houses are kept narrow so that there are six of them round its square. */
const SMALL_TOWN = 110;
/** How many cells of a town that fills the board there are to each of its squares. */
const CELLS_TO_A_SQUARE = 600;
/** About how many buildings there are to each shop, inn and church. */
const BUILDINGS_TO_A = { shop: 6, inn: 24, church: 50 };
/** How many buildings a town has before one of them is a church, and before one is an inn. */
const LEAST_TOWN_WITH = { church: 8, inn: 6 };

interface Span {
  readonly start: number;
  readonly size: number;
}

/** A row of lots: the ground of it, and the side its street lies on. */
interface Row {
  readonly rect: MapRect;
  readonly faces: 'n' | 's';
}

/** The ground between two cross streets, with the rows it is to be cut into. */
interface Block {
  readonly rect: MapRect;
  /** The side of its one row's street, or both for a block with a street on either side of it. */
  readonly open: 'n' | 's' | 'both';
}

function between(least: number, most: number, rng: () => number): number {
  return least + Math.floor(rng() * (most - least + 1));
}

function pick<T>(from: readonly T[], rng: () => number): T {
  return from[Math.floor(rng() * from.length)];
}

/**
 * Sizes the stretches laid end to end so that they come to a length exactly: each at its least, then
 * grown at random.
 */
function fitted(length: number, stretches: readonly Stretch[], rng: () => number): Span[] {
  const sizes = stretches.map((stretch) => stretch.least);
  let slack = length - sizes.reduce((total, size) => total + size, 0);
  for (const keen of [true, false]) {
    while (slack > 0) {
      const room = stretches.flatMap((stretch, at) => (stretch.keen === keen && sizes[at] < stretch.most ? [at] : []));
      if (room.length === 0) break;
      sizes[pick(room, rng)]++;
      slack--;
    }
  }
  sizes[sizes.length - 1] += slack;
  let start = 0;
  return sizes.map((size) => ({ start: (start += size) - size, size }));
}

/**
 * Cuts the depth of a town into rows and streets: a row of houses along its north edge looking south
 * onto the first street, blocks with a street on either side, and a row along its south edge looking
 * north. Every row so has a street before it.
 */
function layRows(depth: number, { street, row, block }: TownCut, rng: () => number): Span[] {
  const least = 2 * row.least + street.least;
  const most = 2 * row.most + street.most;
  const fewest = Math.ceil(Math.max(0, depth - most) / (block.most + street.most));
  const fitting = Math.floor(Math.max(0, depth - least) / (block.least + street.least));
  const blocks = Math.min(fitting, Math.max(fewest, Math.round((depth - 8) / PITCH.down)));
  const parts: Stretch[] = [row, street];
  for (let at = 0; at < blocks; at++) parts.push(block, street);
  return fitted(depth, [...parts, row], rng);
}

/** Cuts a length of town into blocks with a street two cells wide between each, no fewer blocks than asked. */
function layColumns(length: number, fewest: number, rng: () => number): Span[] {
  const blocks = Math.max(fewest, Math.round((length + CROSS_STREET.least) / PITCH.across));
  const each = Math.floor((length - (blocks - 1) * CROSS_STREET.least) / blocks);
  if (each < 2) return [{ start: 0, size: length }];
  const block: Stretch = { least: Math.min(4, each), most: length, keen: true };
  const parts: Stretch[] = [block];
  for (let at = 1; at < blocks; at++) parts.push(CROSS_STREET, block);
  return fitted(length, parts, rng).filter((_, at) => at % 2 === 0);
}

/**
 * Lays out a town over a rectangle of a board: paved all over, its rows of houses along streets two
 * cells wide or a little more, cross streets between their blocks, and a square with a fountain or a
 * well in it where the middle is. Every house looks out on the street or the square before it. One that
 * fills the board has a street down each of its short sides and a square to so many cells of it.
 */
export function layTown(
  board: BattlefieldBoard,
  rect: MapRect,
  { whole, squares, rng }: { whole: boolean; squares: number; rng: () => number }
): BattlefieldTown {
  board.layRect(rect, 'street');
  const edge = whole ? OUTER_STREET : 0;
  const across = { start: rect.x + edge, size: rect.w - edge * 2 };
  const strips = layRows(rect.h, CUTS[board.isHex ? 'hexes' : 'squares'], rng);
  const common = layColumns(across.size, 1, rng);
  const blocks: Block[] = [];
  strips.forEach((strip, at) => {
    if (at % 2 === 1) return;
    const inner = at > 0 && at < strips.length - 1;
    const least = inner && !whole ? 2 : 1;
    const columns = common.length >= least && rng() < 0.55 ? common : layColumns(across.size, least, rng);
    const open = inner ? 'both' : at === 0 ? 's' : 'n';
    for (const column of columns) {
      const ground = { x: across.start + column.start, y: rect.y + strip.start, w: column.size, h: strip.size };
      blocks.push({ rect: ground, open });
    }
  });

  const wanted = whole ? squares - 1 + Math.max(1, Math.round((rect.w * rect.h) / CELLS_TO_A_SQUARE)) : squares;
  const opened = openSquares(blocks, rect, wanted, whole ? WIDEST_SQUARE.whole : WIDEST_SQUARE.town);
  for (const square of opened.squares) board.layRect(square, 'plaza');
  const rows = opened.blocks.flatMap((block) => rowsOf(block, board.isHex, rng));
  const narrow = rect.w * rect.h <= SMALL_TOWN;
  const lots = rows.flatMap((row) => (board.isHex ? hexLots(board, row, rng) : squareLots(board, row, narrow, rng)));
  const buildings = named(board, lots, opened.squares);
  for (const building of buildings) for (const index of building.cells) board.lay(index, 'house');
  const fixtures = opened.squares.flatMap((square) => furnish(board, square, rng));
  for (const fixture of fixtures) for (const index of fixture.cells) board.lay(index, 'fixture');
  return {
    rect,
    squares: opened.squares,
    buildings,
    fixtures,
    gates: whole ? [] : gatesOf(board, rect, strips, opened.squares),
  };
}

function middleOf(rect: MapRect): MapPoint {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function apart(left: MapRect, right: MapRect): number {
  const a = middleOf(left);
  const b = middleOf(right);
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Opens squares among the blocks, the first nearest the middle of the town and each after it as far
 * from the others as one can lie, and tells the blocks left over. A block wider than a square may be
 * has its square opened in it, with room for a house or more on either side.
 */
function openSquares(
  blocks: readonly Block[],
  town: MapRect,
  wanted: number,
  widest: number
): { squares: MapRect[]; blocks: Block[] } {
  const squares: MapRect[] = [];
  let left = [...blocks];
  while (squares.length < wanted) {
    const inner = left.filter((block) => block.open === 'both' && block.rect.w >= 3 && block.rect.h >= 3);
    const candidates = inner.length > 0 ? inner : left.filter((block) => block.rect.w >= 3);
    if (candidates.length === 0) break;
    const nearness = (block: Block) =>
      squares.length === 0
        ? -apart(block.rect, town)
        : Math.min(...squares.map((square) => apart(block.rect, square))) - apart(block.rect, town) * 0.3;
    const chosen = candidates.reduce((best, block) => (nearness(block) > nearness(best) ? block : best));
    const { x, y, w, h } = chosen.rect;
    const { start, size } = openingIn(w, chosen.open === 'both' ? widest : Math.min(widest, 4));
    squares.push({ x: x + start, y, w: size, h });
    left = left.filter((block) => block !== chosen);
    if (start > 0) left.push({ ...chosen, rect: { x, y, w: start, h } });
    if (start + size < w) left.push({ ...chosen, rect: { x: x + start + size, y, w: w - start - size, h } });
  }
  return { squares, blocks: left };
}

/**
 * The part of a block's width a square takes: all of it where it is narrow enough, else its middle,
 * leaving no strip too thin to build on.
 */
function openingIn(width: number, widest: number): Span {
  if (width <= widest) return { start: 0, size: width };
  for (let size = widest; size >= 3; size--) {
    const start = Math.floor((width - size) / 2);
    if (start !== 1 && width - size - start !== 1) return { start, size };
  }
  return { start: width - 3, size: 3 };
}

function rowsOf({ rect, open }: Block, isHex: boolean, rng: () => number): Row[] {
  if (open !== 'both') return [{ rect, faces: open }];
  if (rect.h < TWO_ROWS) return [{ rect, faces: rng() < 0.5 ? 'n' : 's' }];
  const deeper = isHex ? CUTS.hexes.row.most : Math.ceil(rect.h / 2);
  const north = rng() < 0.5 ? deeper : rect.h - deeper;
  return [
    { rect: { ...rect, h: north }, faces: 'n' },
    { rect: { ...rect, y: rect.y + north, h: rect.h - north }, faces: 's' },
  ];
}

/**
 * Cuts a length into twos and threes that come to it exactly, all twos but one where they are to be
 * narrow; a length of one is left as it is.
 */
function twosAndThrees(length: number, narrow: boolean, rng: () => number): number[] {
  const parts: number[] = [];
  let left = length;
  while (left > 0) {
    const size = left <= 3 ? left : left === 4 || narrow ? 2 : between(2, 3, rng);
    parts.push(size);
    left -= size;
  }
  return parts;
}

/** Cuts a length into threes, with what will not make one left somewhere along it. */
function threesAndRest(length: number, rng: () => number): number[] {
  const parts = new Array<number>(Math.floor(length / 3)).fill(3);
  const rest = length % 3;
  if (rest > 0) parts.splice(Math.floor(rng() * (parts.length + 1)), 0, rest);
  return parts;
}

type Lot = Omit<BattlefieldBuilding, 'kind'> & { readonly kind: BattlefieldBuildingKind };

function lotOf(board: BattlefieldBoard, kind: BattlefieldBuildingKind, rect: MapRect, faces: Side): Lot {
  return { kind, rect, faces, cells: board.cellsOf(rect) };
}

/**
 * The houses of a row on squares, shoulder to shoulder: two cells wide or three, as deep as the row
 * where a house of the width comes so deep, and else up against the street. The last house of a row
 * three deep may lie end on to its street, looking out on the cross street beside it.
 */
function squareLots(board: BattlefieldBoard, { rect, faces }: Row, narrow: boolean, rng: () => number): Lot[] {
  const widths = twosAndThrees(rect.w, narrow, rng);
  const lots: Lot[] = [];
  let x = rect.x;
  widths.forEach((w, at) => {
    const front = (deep: number) => (faces === 's' ? rect.y + rect.h - deep : rect.y);
    if (w === 3 && rect.h >= 3 && rng() < 0.85) {
      lots.push(lotOf(board, 'houseLarge', { x, y: front(3), w, h: 3 }, faces));
    } else if (w === 3) {
      lots.push(lotOf(board, 'houseLong', { x, y: front(2), w, h: 2 }, faces));
    } else if (w === 2 && rect.h >= 3 && (at === 0 || at === widths.length - 1)) {
      lots.push(lotOf(board, 'houseLong', { x, y: front(3), w, h: 3 }, at === 0 ? 'w' : 'e'));
    } else if (w === 2) {
      lots.push(lotOf(board, 'houseSmall', { x, y: front(2), w, h: 2 }, faces));
    }
    x += w;
  });
  return lots;
}

/**
 * The houses of a row on hexes: one on a hex and the six round it wherever the row is deep and wide
 * enough, and cottages on a cell of their own on what is left, one on the street and one behind it
 * where there is room.
 */
function hexLots(board: BattlefieldBoard, { rect, faces }: Row, rng: () => number): Lot[] {
  const lots: Lot[] = [];
  const deep = rect.h >= CUTS.hexes.row.least;
  const cottage = (x: number, back: number) => {
    const y = faces === 's' ? rect.y + rect.h - 1 - back : rect.y + back;
    lots.push(lotOf(board, 'cottage', { x, y, w: 1, h: 1 }, faces));
  };
  let x = rect.x;
  for (const w of deep ? threesAndRest(rect.w, rng) : twosAndThrees(rect.w, false, rng)) {
    if (deep && w === 3) {
      const around = { x, y: faces === 's' ? rect.y + rect.h - 3 : rect.y, w, h: 3 };
      const middle = board.index(x + 1, around.y + 1);
      lots.push({ kind: 'houseLarge', rect: around, faces, cells: [middle, ...board.aroundOf(middle)] });
    } else {
      const aside = rng() < 0.5 ? 0 : w - 1;
      cottage(x + aside, 0);
      if (deep) cottage(x + w - 1 - aside, 2);
      else if (w === 3) cottage(x + w - 1 - aside, 0);
    }
    x += w;
  }
  return lots;
}

/**
 * Names the buildings: the large one nearest each square in turn a church and the next an inn, where the
 * town is big enough to keep them, and shops of the small ones nearest any square. The rest are houses.
 */
function named(board: BattlefieldBoard, lots: readonly Lot[], squares: readonly MapRect[]): BattlefieldBuilding[] {
  const names = new Map<Lot, BattlefieldBuildingKind>();
  const count = (kind: keyof typeof BUILDINGS_TO_A) => Math.max(1, Math.round(lots.length / BUILDINGS_TO_A[kind]));
  const take = (from: BattlefieldBuildingKind, kind: BattlefieldBuildingKind, farOff: (lot: Lot) => number) => {
    const left = lots.filter((lot) => lot.kind === from && !names.has(lot));
    if (left.length > 0)
      names.set(
        left.reduce((best, lot) => (farOff(lot) < farOff(best) ? lot : best)),
        kind
      );
  };
  const from = (square: MapRect | undefined) => (lot: Lot) => (square ? apart(lot.rect, square) : 0);
  const large = (kind: 'church' | 'inn', least: number) => {
    if (lots.length < least) return;
    for (let at = 0; at < count(kind); at++) take('houseLarge', kind, from(squares[at % squares.length]));
  };
  large('church', LEAST_TOWN_WITH.church);
  large('inn', LEAST_TOWN_WITH.inn);
  const nearest = (lot: Lot) => Math.min(...squares.map((square) => apart(lot.rect, square)), Infinity);
  for (let at = 0; at < count('shop'); at++) take(board.isHex ? 'houseLarge' : 'houseSmall', 'shop', nearest);
  return lots.map((lot) => ({ ...lot, kind: names.get(lot) ?? lot.kind }));
}

/**
 * What stands in a square: a fountain in the middle of one with room to walk round it and a well in
 * a smaller, and stalls in the corners of a wide one.
 */
function furnish(board: BattlefieldBoard, square: MapRect, rng: () => number): BattlefieldFixture[] {
  const least = Math.min(square.w, square.h);
  const fixtures: BattlefieldFixture[] = [];
  const put = (kind: BattlefieldFixtureKind, rect: MapRect, faces: Side) =>
    fixtures.push({ kind, rect, faces, cells: board.cellsOf(rect) });
  const size = board.isHex || least < 4 ? 1 : least < 6 ? 2 : 3;
  const middle = {
    x: square.x + Math.floor((square.w - size) / 2),
    y: square.y + Math.floor((square.h - size) / 2),
    w: size,
    h: size,
  };
  if (board.isHex && least >= 5) {
    const round = { x: middle.x - 1, y: middle.y - 1, w: 3, h: 3 };
    const heart = board.index(middle.x, middle.y);
    fixtures.push({ kind: 'fountain', rect: round, faces: 's', cells: [heart, ...board.aroundOf(heart)] });
  } else {
    put(size > 1 ? 'fountain' : 'well', middle, 's');
  }
  if (board.isHex || square.w < 5 || square.h < 4) return fixtures;
  const west = { x: square.x, y: square.y, w: 2, h: 1 };
  const east = { x: square.x + square.w - 2, y: square.y + square.h - 1, w: 2, h: 1 };
  const clear = (stall: MapRect) => stall.y !== middle.y && stall.y !== middle.y + size - 1;
  if (clear(west)) put('stall', west, 's');
  if (clear(east) && rng() < 0.7) put('stall', east, 'n');
  return fixtures;
}

/**
 * Where the streets of a town run out of it: both ends of the street nearest its square, and of the
 * cross streets the one nearest its middle through its north row and through its south one, wherever
 * there is ground past them to walk out onto.
 */
function gatesOf(
  board: BattlefieldBoard,
  rect: MapRect,
  strips: readonly Span[],
  squares: readonly MapRect[]
): number[] {
  const heart = middleOf(squares[0] ?? rect);
  const streets = strips.filter((_, at) => at % 2 === 1);
  const main = streets.reduce((best, street) =>
    Math.abs(rect.y + street.start + street.size / 2 - heart.y) <
    Math.abs(rect.y + best.start + best.size / 2 - heart.y)
      ? street
      : best
  );
  const row = rect.y + main.start + (main.size > 2 ? 1 : 0);
  const ends: { x: number; y: number; dx: number; dy: number }[] = [
    { x: rect.x, y: row, dx: -1, dy: 0 },
    { x: rect.x + rect.w - 1, y: row, dx: 1, dy: 0 },
  ];
  const north = { y: rect.y, dy: -1, rows: { y: rect.y, h: strips[0].size } };
  const last = strips[strips.length - 1];
  const south = { y: rect.y + rect.h - 1, dy: 1, rows: { y: rect.y + last.start, h: last.size } };
  for (const { y, dy, rows } of [north, south]) {
    const open: number[] = [];
    for (let x = rect.x + 1; x < rect.x + rect.w - 1; x++) {
      if (board.cellsOf({ x, w: 1, ...rows }).every((index) => board.isWalked(index))) open.push(x);
    }
    if (open.length === 0) continue;
    const x = open.reduce((best, at) => (Math.abs(at - heart.x) < Math.abs(best - heart.x) ? at : best));
    ends.push({ x, y, dx: 0, dy });
  }
  return ends
    .filter(({ x, y, dx, dy }) => board.holds(x + dx, y + dy) && board.isWalked(board.index(x + dx, y + dy)))
    .map(({ x, y }) => board.index(x, y));
}

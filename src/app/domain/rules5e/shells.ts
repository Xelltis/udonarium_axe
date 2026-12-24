const FEET_A_CELL = 5;

/**
 * A square of cells, by the one of its top left corner and how many it is across, and how many feet off the ground it
 * is.
 */
interface Square {
  readonly at: number;
  readonly span: number;
  readonly up?: number;
}

/**
 * Force that shuts in a square of the board on every side, as high as it is across: no body goes in or out of it, nor
 * does anything along a line, as a blow, a spell or an area does, but where it is of bars.
 */
export interface Shell extends Square {
  /** Whether it is of bars, which what goes along a line goes between, with three-quarters cover from it. */
  readonly bars?: true;
  /** Whether it stands on the ethereal plane as well, for those there. */
  readonly beyond?: true;
  /** Whether it hangs where it is, for whoever is inside of it to stand on the floor of it. */
  readonly hangs?: true;
  /**
   * The cells inside it that nothing of it stands about any more, a part of it being gone: the way in and out is open
   * there.
   */
  readonly gaps?: readonly number[];
}

/** Whether a space is higher up than all of a shell, or lower down. */
function isClearOf({ span: high, up: low = 0 }: Shell, { span, up = 0 }: Square): boolean {
  return up >= low + high * FEET_A_CELL || Math.max(up, 0) + span * FEET_A_CELL <= low;
}

/** Whether a cell is one of those a square takes up. */
export function isOver(cols: number, { at, span }: Square, cell: number): boolean {
  const across = (cell % cols) - (at % cols);
  const down = Math.floor(cell / cols) - Math.floor(at / cols);
  return across >= 0 && across < span && down >= 0 && down < span;
}

/** The cells of a space that lie inside of a shell. */
function insideOf(cols: number, shell: Shell, space: Square): number[] {
  const { at, span } = space;
  const cells: number[] = [];
  if (isClearOf(shell, space)) return cells;
  for (let down = 0; down < span; down++) {
    for (let across = 0; across < span; across++) {
      const cell = at + down * cols + across;
      if (isOver(cols, shell, cell)) cells.push(cell);
    }
  }
  return cells;
}

/** Whether a space lies inside of a shell, with any of it. */
export function isInShell(cols: number, shell: Shell, space: Square): boolean {
  return insideOf(cols, shell, space).length > 0;
}

/** Whether a space lies inside of a shell with all of it. */
export function isAllIn(cols: number, shell: Shell, space: Square): boolean {
  return insideOf(cols, shell, space).length === space.span ** 2;
}

/** Whether the way in and out of a shell is open over all of some cells inside of it. */
function isGap({ gaps = [] }: Shell, cells: readonly number[]): boolean {
  return gaps.length > 0 && cells.every((cell) => gaps.includes(cell));
}

/**
 * Whether a body may be in a space for the shells there are: with all of it on one side of each, but where the way is
 * open.
 */
export function fitsShells(cols: number, shells: readonly Shell[], space: Square): boolean {
  return shells.every((shell) => {
    const inside = insideOf(cols, shell, space);
    return inside.length === 0 || inside.length === space.span ** 2 || isGap(shell, inside);
  });
}

/**
 * Whether a body goes from a space to one beside it, or is carried there, over the edge of no shell but where that is
 * open.
 */
export function passesShells(cols: number, shells: readonly Shell[], from: Square, to: Square): boolean {
  return shells.every((shell) => {
    const [was, is] = [insideOf(cols, shell, from), insideOf(cols, shell, to)];
    return was.length > 0 === is.length > 0 || isGap(shell, was.length > 0 ? was : is);
  });
}

/**
 * The cells no body in a space comes to for the shells about: those on the other side of each, as good as walls to it;
 * nothing where there are none. One the way into is open somewhere is no such wall. A body that is not so high up yet as
 * it goes there is on the side it is on `from` where it is.
 */
export function beyondShells(
  cols: number,
  shells: readonly Shell[],
  space: Square,
  from: Square = space
): ((cell: number) => boolean) | undefined {
  const whole = shells
    .filter((shell) => (shell.gaps ?? []).length < 1 && !isClearOf(shell, space))
    .map((shell) => ({ shell, isIn: isInShell(cols, shell, from) }));
  if (whole.length < 1) return undefined;
  return (cell) => whole.some(({ shell, isIn }) => isOver(cols, shell, cell) !== isIn);
}

/**
 * The cells of the shells a space higher up than all of one is straight over with any of it, which nothing comes down on
 * the ground in; nothing for none.
 */
export function shellsUnder(cols: number, shells: readonly Shell[], space: Square): ReadonlySet<number> | undefined {
  const { up = 0 } = space;
  const under = shells.filter((shell) => {
    const top = (shell.up ?? 0) + shell.span * FEET_A_CELL;
    return up >= top && isInShell(cols, { ...shell, up }, space);
  });
  return under.length < 1 ? undefined : new Set(under.flatMap((shell) => cellsOfSquare(cols, shell)));
}

/** The cells a square takes up. */
export function cellsOfSquare(cols: number, { at, span }: Square): number[] {
  return Array.from({ length: span ** 2 }, (_, nth) => at + Math.floor(nth / span) * cols + (nth % span));
}

/** Those of some shells that a line does not go through, being of no bars. */
export function solidOf(shells: readonly Shell[]): readonly Shell[] {
  return shells.filter(({ bars }) => !bars);
}

/**
 * What of some shells is in the way of the lines from one space to another: all of the way, where one of them is inside
 * of one the other is outside of; and otherwise the cells of those neither is in.
 */
export function inTheWayOf(
  cols: number,
  shells: readonly Shell[],
  from: Square,
  to: Square
): 'all' | ((cell: number) => boolean) | undefined {
  if (shells.length < 1) return undefined;
  const between: Shell[] = [];
  for (const shell of shells) {
    if (isClearOf(shell, from) && isClearOf(shell, to)) continue;
    const isIn = isInShell(cols, shell, from);
    if (isIn !== isInShell(cols, shell, to)) return 'all';
    if (!isIn) between.push(shell);
  }
  return between.length > 0 ? (cell) => between.some((shell) => isOver(cols, shell, cell)) : undefined;
}

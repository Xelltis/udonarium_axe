import { afterNextRender, DestroyRef, Injector, signal, WritableSignal } from '@angular/core';

/**
 * The attribute that marks the element holding the rows. Which rows are in sight is worked out from
 * the part of it left in sight by whatever clips it - itself, the panel scrolling it, the window.
 */
export const NEAR_ROWS_LIST = 'data-near-rows';

/**
 * The attribute every row and gap put on {@link NearRows} carries, by which the rows of a list are
 * found in the order they stand.
 */
export const NEAR_ROW = 'data-near-row';

/**
 * The first of `count` places, counting from nought, at which a test holds that, once it holds,
 * holds for every place after; `count` where it holds for none. Asks the test about a few places
 * only, as the rows of a list stand one under another and a row's edge is read off the page.
 */
export function firstIndex(count: number, holds: (at: number) => boolean): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (holds(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/**
 * How far the average of the drawn rows may stray from the guess before the guess follows it: a
 * share of the guess, or a few pixels for short rows. Every gap standing at the guess is drawn
 * again when it moves, so it does not follow a row a pixel taller than the last.
 */
const GUESS_SLACK = { share: 0.05, pixels: 2 };

/**
 * The heights rows were drawn at, and the height a row not drawn yet is taken to stand: about the
 * average of the drawn rows of its kind, or the starting guess for the kind before any is drawn.
 */
export class RowHeights {
  private readonly drawn = new Map<string, number>();
  private readonly totals = new Map<string, { sum: number; count: number }>();
  private readonly guesses = new Map<string, number>();

  constructor(
    private readonly startingGuesses: Readonly<Record<string, number>>,
    private readonly fallback: number
  ) {}

  /**
   * Writes down the height a row was drawn at, and answers whether that moved the guess for rows
   * of its kind.
   */
  remember(key: string, kind: string, height: number): boolean {
    const id = `${kind}\n${key}`;
    const before = this.drawn.get(id);
    if (before === height) return false;
    const total = this.totals.get(kind) ?? { sum: 0, count: 0 };
    if (before === undefined) total.count += 1;
    else total.sum -= before;
    total.sum += height;
    this.totals.set(kind, total);
    this.drawn.set(id, height);
    const average = total.sum / total.count;
    const current = this.guesses.get(kind);
    if (
      current !== undefined &&
      Math.abs(average - current) < Math.max(GUESS_SLACK.pixels, current * GUESS_SLACK.share)
    ) {
      return false;
    }
    const guess = Math.round(average);
    if (guess === current) return false;
    this.guesses.set(kind, guess);
    return true;
  }

  /** The height the row was last drawn at as a row of this kind, or the guess for the kind. */
  heightOf(key: string, kind: string): number {
    return this.drawnHeightOf(key, kind) ?? this.guessOf(kind);
  }

  /** The height the row was last drawn at as a row of this kind; undefined for one not drawn as one. */
  drawnHeightOf(key: string, kind: string): number | undefined {
    return this.drawn.get(`${kind}\n${key}`);
  }

  /** The height a row of the kind is taken to stand before it is drawn. */
  guessOf(kind: string): number {
    return this.guesses.get(kind) ?? this.startingGuesses[kind] ?? this.fallback;
  }

  /**
   * Lets go of the heights rows were drawn at, as once the rows have changed width and may wrap
   * differently. The guesses stand until rows drawn at the new width move them.
   */
  forget(): void {
    this.drawn.clear();
    this.totals.clear();
  }
}

/** A row put in {@link NearRows}: the row drawn in full, or the gap standing in for it. */
export interface NearRow {
  readonly element: HTMLElement;
  /** Whether this is the row drawn in full rather than the gap standing in for it. */
  readonly drawn: boolean;
  /** The row's key, the same for the row and for the gap standing in for it. */
  key(): string;
  /** What sort of row it is. Rows of a sort are taken to stand alike until they are drawn. */
  kind(): string;
}

/** How a list sets up its {@link NearRows}. */
export interface NearRowsOptions {
  /** The height a row of each kind is taken to stand before any row of the kind is drawn. */
  readonly guesses: Readonly<Record<string, number>>;
  /** The height taken for a kind not among the guesses. */
  readonly fallback?: number;
}

/** The settling passes one turn may take before the rest is left to the next frame. */
const SETTLES_IN_A_TURN = 3;

/**
 * How the rows out of sight are drawn, a go each time the page is idle: as many rows as take about
 * `budgetMs` to draw, at most `growth` times the rows of the last go, and never fewer than fill
 * `share` of the height of the sight. The rows behind the way the list last scrolled are taken to
 * stand `behind` times as far from the sight as they do. A go waits at most `waitMs` for the page to
 * be idle, so the rows are drawn while it is kept busy, as by scrolling; and `fallbackMs` where the
 * browser cannot tell when it is idle.
 */
const FILL = { budgetMs: 12, growth: 2, share: 0.25, behind: 3, waitMs: 33, fallbackMs: 50 };

/**
 * How far past the sight, as a share of its height, the rows ahead of the way the list scrolls are
 * drawn with the rows come into sight. Where the browser scrolls the list before the page has drawn
 * the frame, the rows it brings into sight are there already.
 */
const LEAD = 0.5;

/**
 * How many rows the next go draws, from the rows the last go drew and how long they took: as many as
 * take about the budget, and at most the growth times as many.
 */
export function nextFillRows(rows: number, elapsedMs: number): number {
  const fitting = Math.round((rows * FILL.budgetMs) / Math.max(elapsedMs, 1));
  return Math.min(Math.max(fitting, 1), rows * FILL.growth);
}

interface PlacedRow {
  readonly row: NearRow;
  /** The key the row was put on the list under. */
  readonly key: string;
  list: HTMLElement | null;
  placed: boolean;
  reviewed: boolean;
}

/** The first and last of a run of rows, counted from nought; the last before the first for none. */
interface Span {
  readonly from: number;
  readonly to: number;
}

/** The rows of a list in the order they stand, and where they stand against its sight. */
interface Places {
  readonly order: readonly HTMLElement[];
  /** The part of the page in sight, top to bottom. */
  readonly sight: { readonly top: number; readonly bottom: number };
  /** The height of the sight. */
  readonly height: number;
  /** The first and last of the rows in sight. */
  readonly seen: Span;
  /** The first and last of the rows standing in a band of the page, top to bottom. */
  within(top: number, bottom: number): Span;
}

interface WatchedList {
  count: number;
  /** The gaps on the list, drawn in full in time. */
  gaps: number;
  /** The rows of the list in the order they stand, found again once rows come or go. */
  order: HTMLElement[] | null;
  clips: readonly HTMLElement[];
  /** How far the clips of the list were last scrolled, all told. */
  scrolled: number;
  /** The way the list last scrolled: down the list, up it, or not yet either. */
  way: 1 | -1 | 0;
  readonly sizes: ResizeObserver | null;
  readonly stop: () => void;
}

/**
 * Draws the rows of a long list in sight first and the rest a few at a time as the page is idle. A
 * row not drawn yet is a gap of the height it is taken to stand, so the list is as long as with
 * every row drawn and the bar of whatever scrolls it stands where it would.
 *
 * The list draws a row in full where {@link near} answers yes, and a gap of {@link heightOf}
 * otherwise; each is put on the list with NearRowDirective, and the element holding them is marked
 * with {@link NEAR_ROWS_LIST}. The sight is the part of that element left in sight by every element
 * clipping it and by the window.
 *
 * Rows put on the list are placed after they are made and before they are shown: the gaps in sight
 * are drawn, and the rows drawn are measured so the gaps after them stand at their height. As
 * anything clipping the list scrolls, the gaps come into sight are drawn before that frame is drawn,
 * with those half a sight ahead of the way it scrolls. The other gaps are drawn a go each time the
 * page is idle, and at least every few frames while it is kept busy, nearest the sight first and
 * those ahead of the way it last scrolled before those behind, as many a go as take about a share of
 * a frame to draw, until every row is drawn. A row once drawn stays drawn while it is on the list;
 * one taken off the list and put back later starts as a gap again.
 *
 * While the sight cannot be measured, as with a list not laid out, the rows stand as they are and a
 * row newly put on the list is drawn, as it would be with every row drawn.
 */
export class NearRows {
  private readonly heights: RowHeights;
  private readonly guessesMoved = signal(0);
  private readonly heightsForgotten = signal(0);
  private readonly nearness = new Map<string, WritableSignal<boolean>>();
  private readonly keysOnLists = new Map<string, number>();
  private readonly rows = new Map<HTMLElement, PlacedRow>();
  private readonly lists = new Map<HTMLElement, WatchedList>();
  private readonly toFill = new Set<HTMLElement>();
  private settleBooked = false;
  private settlesThisTurn = 0;
  private cancelFill: (() => void) | null = null;
  /** The rows the next go draws at least, once a go has shown how long rows take to draw. */
  private fillRows = 0;
  /** The go whose rows are being drawn: when it set them to be drawn, and how many. */
  private go: { readonly at: number; readonly rows: number } | null = null;

  constructor(
    private readonly injector: Injector,
    options: NearRowsOptions
  ) {
    this.heights = new RowHeights(options.guesses, options.fallback ?? 40);
    injector.get(DestroyRef).onDestroy(() => this.dispose());
  }

  /** Whether the row with this key is drawn in full rather than as a gap. */
  near(key: string): boolean {
    return this.nearnessOf(key)();
  }

  /** The height of the gap standing in for the row with this key, drawn as a row of this kind. */
  heightOf(key: string, kind: string): number {
    this.heightsForgotten();
    const drawn = this.heights.drawnHeightOf(key, kind);
    if (drawn !== undefined) return drawn;
    this.guessesMoved();
    return this.heights.guessOf(kind);
  }

  /** Puts a row or a gap on the list, as it is made. */
  enter(row: NearRow): void {
    const key = row.key();
    this.rows.set(row.element, { row, key, list: null, placed: false, reviewed: false });
    this.keysOnLists.set(key, (this.keysOnLists.get(key) ?? 0) + 1);
    this.bookSettle();
  }

  /** Takes a row or a gap off the list, as it is taken away. */
  leave(row: NearRow): void {
    const placed = this.rows.get(row.element);
    if (!placed) return;
    this.rows.delete(row.element);
    this.forgetOnceGone(placed.key);
    if (!placed.list) return;
    const watched = this.lists.get(placed.list);
    if (!watched) return;
    if (row.drawn) watched.sizes?.unobserve(row.element);
    else watched.gaps -= 1;
    watched.count -= 1;
    watched.order = null;
    if (watched.count < 1) {
      watched.stop();
      this.lists.delete(placed.list);
    }
  }

  private nearnessOf(key: string): WritableSignal<boolean> {
    let nearness = this.nearness.get(key);
    if (!nearness) {
      nearness = signal(false);
      this.nearness.set(key, nearness);
    }
    return nearness;
  }

  /**
   * Lets go of whether a row was drawn once nothing with its key is left on a list after the turn,
   * so a row put back later starts as a gap; a row moved from one place to another in a turn, as
   * between folders, stays as it was.
   */
  private forgetOnceGone(key: string): void {
    const count = (this.keysOnLists.get(key) ?? 1) - 1;
    if (count > 0) {
      this.keysOnLists.set(key, count);
      return;
    }
    this.keysOnLists.delete(key);
    queueMicrotask(() => {
      if (!this.keysOnLists.has(key)) this.nearness.delete(key);
    });
  }

  private bookSettle(): void {
    if (this.settleBooked) return;
    this.settleBooked = true;
    afterNextRender(
      {
        read: () => {
          this.settleBooked = false;
          this.settle();
        },
      },
      { injector: this.injector }
    );
  }

  /**
   * Places the rows put on the list since the last time: finds their list, measures the rows drawn,
   * and draws the gaps in sight, once the gaps stand at the heights just measured. The rest is left
   * to the goes after the frames. The rows of the last go are among those placed, so how long they
   * took tells how many the next go draws.
   */
  private settle(): void {
    if (this.go) {
      this.fillRows = nextFillRows(this.go.rows, performance.now() - this.go.at);
      this.go = null;
    }
    if (this.settlesThisTurn === 0) queueMicrotask(() => (this.settlesThisTurn = 0));
    this.settlesThisTurn += 1;
    const inTurn = this.settlesThisTurn <= SETTLES_IN_A_TURN;
    const lists = new Set<HTMLElement>();
    let moved = false;
    for (const [element, placed] of this.rows) {
      if (placed.placed) continue;
      placed.placed = true;
      placed.list = element.closest<HTMLElement>(`[${NEAR_ROWS_LIST}]`);
      if (!placed.list) {
        this.nearnessOf(placed.key).set(true);
        continue;
      }
      const watched = this.watch(placed.list);
      watched.count += 1;
      watched.order = null;
      lists.add(placed.list);
      if (!placed.row.drawn) {
        watched.gaps += 1;
        continue;
      }
      watched.sizes?.observe(element);
      const height = element.offsetHeight;
      if (height > 0 && this.heights.remember(placed.key, placed.row.kind(), height)) moved = true;
    }
    if (moved) this.guessesMoved.update((count) => count + 1);
    for (const list of lists) {
      this.bookFill(list);
      if (inTurn && !moved) this.drawSight(list);
    }
    if (inTurn && moved) this.bookDrawSight(lists);
  }

  /** Draws the gaps in sight once the gaps of the lists stand at the heights just measured. */
  private bookDrawSight(lists: ReadonlySet<HTMLElement>): void {
    afterNextRender(
      {
        read: () => {
          for (const list of lists) this.drawSight(list);
        },
      },
      { injector: this.injector }
    );
  }

  private watch(list: HTMLElement): WatchedList {
    const known = this.lists.get(list);
    if (known) return known;
    const view = list.ownerDocument.defaultView;
    const onScroll = () => {
      const scrolled = watched.clips.reduce((sum, clip) => sum + clip.scrollTop, 0);
      if (scrolled !== watched.scrolled) watched.way = scrolled > watched.scrolled ? 1 : -1;
      watched.scrolled = scrolled;
      this.drawSight(list, LEAD);
    };
    let width = list.clientWidth;
    const sizes = view?.ResizeObserver
      ? new view.ResizeObserver((entries) => {
          if (list.clientWidth !== width) {
            width = list.clientWidth;
            this.heights.forget();
            this.heightsForgotten.update((count) => count + 1);
          }
          this.rememberHeights(entries);
          this.drawSight(list);
          this.bookFill(list);
        })
      : null;
    const clips = clipsOf(list);
    const watched: WatchedList = {
      count: 0,
      gaps: 0,
      order: null,
      clips,
      scrolled: clips.reduce((sum, clip) => sum + clip.scrollTop, 0),
      way: 0,
      sizes,
      stop: () => {
        for (const clip of watched.clips) clip.removeEventListener('scroll', onScroll);
        sizes?.disconnect();
      },
    };
    for (const clip of watched.clips) {
      clip.addEventListener('scroll', onScroll, { passive: true });
      sizes?.observe(clip);
    }
    this.lists.set(list, watched);
    return watched;
  }

  private rememberHeights(entries: readonly ResizeObserverEntry[]): void {
    let moved = false;
    for (const entry of entries) {
      const placed = this.rows.get(entry.target as HTMLElement);
      if (!placed?.row.drawn) continue;
      const height = entry.borderBoxSize?.[0]?.blockSize ?? placed.row.element.offsetHeight;
      if (height > 0 && this.heights.remember(placed.key, placed.row.kind(), height)) moved = true;
    }
    if (moved) this.guessesMoved.update((count) => count + 1);
  }

  /**
   * Draws the gaps of a list in sight at once, with those within the lead of a sight past it the way
   * the list last scrolled, and leaves the other rows as they are.
   */
  private drawSight(list: HTMLElement, lead = 0): void {
    const watched = this.lists.get(list);
    if (!watched || watched.gaps < 1) return;
    const places = this.placesOf(list);
    if (!places) return;
    const ahead = places.height * lead;
    const { top, bottom } = places.sight;
    const { from, to } = places.within(top - (watched.way < 0 ? ahead : 0), bottom + (watched.way > 0 ? ahead : 0));
    for (let at = from; at <= to; at += 1) {
      const placed = this.rows.get(places.order[at]);
      if (placed) this.nearnessOf(placed.key).set(true);
    }
  }

  /**
   * Draws more gaps of a list once the page is idle, or after a short wait while it is not. The rows
   * drawn are put on the list as they are made, which asks for the next go in turn, until no gap is
   * left.
   */
  private bookFill(list: HTMLElement): void {
    if ((this.lists.get(list)?.gaps ?? 0) < 1) return;
    this.toFill.add(list);
    if (this.cancelFill) return;
    const view = list.ownerDocument.defaultView;
    if (!view) return;
    this.cancelFill = whenIdle(view, () => {
      this.cancelFill = null;
      const at = performance.now();
      const lists = [...this.toFill];
      this.toFill.clear();
      const rows = lists.reduce((sum, each) => sum + this.fill(each), 0);
      if (rows > 0) this.go = { at, rows };
    });
  }

  /**
   * Draws the gaps of a list nearest its sight, those ahead of the way it last scrolled first: as many
   * as the go draws, and at least rows a share of the sight high. Answers how many it drew.
   */
  private fill(list: HTMLElement): number {
    const watched = this.lists.get(list);
    if (!watched || watched.gaps < 1) return 0;
    const places = this.placesOf(list);
    if (!places) return 0;
    const { from, to } = places.seen;
    const above = watched.way > 0 ? FILL.behind : 1;
    const below = watched.way < 0 ? FILL.behind : 1;
    const off = (at: number) => (at < from ? (from - at) * above : (at - to) * below);
    const waiting: number[] = [];
    places.order.forEach((element, at) => {
      const placed = this.rows.get(element);
      if (placed && !placed.row.drawn && !this.nearnessOf(placed.key)()) waiting.push(at);
    });
    waiting.sort((a, b) => off(a) - off(b));
    let rows = 0;
    let height = 0;
    for (const at of waiting) {
      if (rows >= this.fillRows && height >= places.height * FILL.share) break;
      const placed = this.rows.get(places.order[at])!;
      this.nearnessOf(placed.key).set(true);
      rows += 1;
      height += this.heights.heightOf(placed.key, placed.row.kind());
    }
    return rows;
  }

  /**
   * The rows of a list and where they stand against its sight. Null while the sight cannot be
   * measured, once the rows newly put on the list are drawn. The rows stand one under another, so
   * the first and last row in sight are found by reading the edges of a few rows, however long the
   * list.
   */
  private placesOf(list: HTMLElement): Places | null {
    const watched = this.lists.get(list);
    if (!watched) return null;
    const order = (watched.order ??= this.orderOf(list));
    const sight = sightOf(watched.clips, list.ownerDocument.defaultView);
    const measurable = sight.bottom > sight.top;
    for (const element of order) {
      const placed = this.rows.get(element);
      if (!placed) continue;
      if (!measurable && !placed.reviewed) this.nearnessOf(placed.key).set(true);
      placed.reviewed = true;
    }
    if (!measurable) return null;
    const boxes = new Map<number, DOMRect>();
    const boxAt = (at: number): DOMRect => {
      let box = boxes.get(at);
      if (!box) {
        box = order[at].getBoundingClientRect();
        boxes.set(at, box);
      }
      return box;
    };
    const within = (top: number, bottom: number): Span => ({
      from: firstIndex(order.length, (at) => boxAt(at).bottom >= top),
      to: firstIndex(order.length, (at) => boxAt(at).top > bottom) - 1,
    });
    return { order, sight, height: sight.bottom - sight.top, seen: within(sight.top, sight.bottom), within };
  }

  private orderOf(list: HTMLElement): HTMLElement[] {
    return [...list.querySelectorAll<HTMLElement>(`[${NEAR_ROW}]`)].filter(
      (element) => this.rows.get(element)?.list === list
    );
  }

  private dispose(): void {
    for (const watched of this.lists.values()) watched.stop();
    this.lists.clear();
    this.rows.clear();
    this.cancelFill?.();
    this.cancelFill = null;
  }
}

/** The overflow of an element that clips what it holds. */
const CLIPPING = new Set(['auto', 'scroll', 'hidden', 'clip', 'overlay']);

/** The list and every element over it that clips what it holds, nearest first. */
function clipsOf(list: HTMLElement): HTMLElement[] {
  const view = list.ownerDocument.defaultView;
  const clips: HTMLElement[] = [];
  for (let element: HTMLElement | null = list; element; element = element.parentElement) {
    const style = view?.getComputedStyle(element);
    if (style && style.display !== 'contents' && CLIPPING.has(style.overflowY)) clips.push(element);
  }
  return clips;
}

/** The part of the page, top to bottom, left in sight by every clip and by the window. */
function sightOf(clips: readonly HTMLElement[], view: Window | null): { top: number; bottom: number } {
  let top = 0;
  let bottom = view?.innerHeight ?? Number.POSITIVE_INFINITY;
  for (const clip of clips) {
    const box = clip.getBoundingClientRect();
    top = Math.max(top, box.top);
    bottom = Math.min(bottom, box.bottom);
  }
  return { top, bottom };
}

/**
 * Calls back once the page is idle, or after a short wait however busy it is, or after a short wait
 * where the browser cannot tell when it is idle. Answers how to call it off.
 */
function whenIdle(view: Window, callback: () => void): () => void {
  if (typeof view.requestIdleCallback === 'function') {
    const handle = view.requestIdleCallback(callback, { timeout: FILL.waitMs });
    return () => view.cancelIdleCallback(handle);
  }
  const handle = view.setTimeout(callback, FILL.fallbackMs);
  return () => view.clearTimeout(handle);
}

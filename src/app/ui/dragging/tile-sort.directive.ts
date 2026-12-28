import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, inject, input, output } from '@angular/core';
import type { DropSide } from '@axe/ui/dragging/row-reorder';

/** What tells a tile that may be moved about, with its name. */
export const SORT_TILE_ATTRIBUTE = 'data-sort-tile';
/** What tells something tiles may be handed to, as a folder is, with its name. */
export const SORT_INTO_ATTRIBUTE = 'data-sort-into';
/** What a tile is marked by while it is carried, and by where what is carried would land beside it. */
export const SORT_HELD_ATTRIBUTE = 'data-sort-held';
export const SORT_EDGE_ATTRIBUTE = 'data-sort-edge';
/** What something is marked by while the tiles carried would be handed to it. */
export const SORT_OVER_ATTRIBUTE = 'data-sort-over';

/** Tiles let go of beside another of the list. */
export interface TileDrop {
  readonly held: readonly string[];
  readonly over: string;
  readonly side: DropSide;
}

/** Tiles let go of over something that takes them. */
export interface TileHandover {
  readonly held: readonly string[];
  readonly into: string;
}

/** How far a mouse goes before a press on a tile is taken for moving it, in px. */
const MOVE_SLACK_PX = 5;
/** How long a finger rests on a tile before it lifts it, in ms, and how far it may stray meanwhile, in px. */
const LIFT_MS = 320;
const LIFT_SLACK_PX = 9;
/** How long after a finger has let go of a tile the menu of its long press may still come, in ms. */
const LATE_MENU_MS = 400;
/** How near the edge of the list what is carried scrolls it on, in px, and how fast at the most, in px a frame. */
const SCROLL_EDGE_PX = 36;
const SCROLL_STEP_PX = 14;

interface Press {
  readonly tile: HTMLElement;
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  readonly byTouch: boolean;
}

/**
 * Moves the tiles of a list about by hand: one is pressed and carried with a mouse, or lifted by a
 * finger resting on it, and a line tells where it would land. The tiles are the elements inside marked
 * `data-sort-tile`, side by side in rows, or one under another where the directive is given `column`.
 * Something elsewhere on the page marked `data-sort-into` takes what is let go of over it instead.
 *
 * The marks are written on the elements themselves, for the page to draw them by, so nothing is worked
 * out anew as the pointer moves. A tile only pressed is clicked as it would be without any of this.
 */
@Directive({
  selector: '[appTileSort]',
  host: {
    '(pointerdown)': 'press($event)',
    '(dragstart)': '$event.preventDefault()',
  },
})
export class TileSortDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);

  /** Which way the tiles stand, `column` for one under another; `off` leaves them where they are. */
  readonly appTileSort = input<'grid' | 'column' | 'off' | ''>('grid');
  /** The tiles carried with one that is lifted, itself among them, in order. */
  readonly tileSortHeld = input<(tile: string) => readonly string[]>((tile) => [tile]);
  /** Whether what is carried may be handed to things elsewhere on the page. */
  readonly tileSortHands = input(false);
  readonly tileDropped = output<TileDrop>();
  readonly tileHanded = output<TileHandover>();

  private pressed: Press | null = null;
  private lifting: ReturnType<typeof setTimeout> | null = null;
  /** What lets a menu open again once that of the last long press can no longer come. */
  private lateMenu: ReturnType<typeof setTimeout> | undefined;
  private held: readonly string[] = [];
  private ghost: HTMLElement | null = null;
  private at = { x: 0, y: 0 };
  private scrolling = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.finish());
  }

  protected press(event: PointerEvent): void {
    if (this.appTileSort() === 'off' || event.button !== 0 || this.pressed) return;
    const target = event.target as HTMLElement;
    const tile = target.closest<HTMLElement>(`[${SORT_TILE_ATTRIBUTE}]`);
    if (!tile || !this.host.contains(tile) || target.closest('input, textarea, [data-sort-still]')) return;
    const byTouch = event.pointerType === 'touch';
    this.pressed = { tile, pointer: event.pointerId, x: event.clientX, y: event.clientY, byTouch };
    this.at = { x: event.clientX, y: event.clientY };
    if (byTouch) this.lifting = setTimeout(() => this.lift(), LIFT_MS);
    const page = this.page();
    page.addEventListener('pointermove', this.move, true);
    page.addEventListener('pointerup', this.release, true);
    page.addEventListener('pointercancel', this.cancel, true);
    page.addEventListener('keydown', this.key, true);
    page.addEventListener('touchmove', this.holdPage, { capture: true, passive: false });
    clearTimeout(this.lateMenu);
    if (byTouch) page.addEventListener('contextmenu', this.keepMenuShut, true);
  }

  /** Keeps the menu of a long press shut, whatever would open it: the finger rests on the tile to lift it. */
  private readonly keepMenuShut = (event: Event): void => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly move = (event: PointerEvent): void => {
    const pressed = this.pressed;
    if (!pressed || event.pointerId !== pressed.pointer) return;
    this.at = { x: event.clientX, y: event.clientY };
    if (this.held.length < 1) {
      const far = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y);
      if (pressed.byTouch && far > LIFT_SLACK_PX) this.finish();
      else if (!pressed.byTouch && far > MOVE_SLACK_PX) this.lift();
      if (this.held.length < 1) return;
    }
    event.preventDefault();
    this.carry();
  };

  private readonly release = (event: PointerEvent): void => {
    if (event.pointerId !== this.pressed?.pointer) return;
    const { held } = this;
    if (held.length > 0) {
      this.at = { x: event.clientX, y: event.clientY };
      const { over, into } = this.under();
      this.swallowClick();
      this.finish();
      if (into) this.tileHanded.emit({ held, into: into.getAttribute(SORT_INTO_ATTRIBUTE) ?? '' });
      else if (over) this.tileDropped.emit({ held, over: nameOf(over.tile), side: over.side });
      return;
    }
    this.finish();
  };

  private readonly cancel = (event: PointerEvent): void => {
    if (event.pointerId === this.pressed?.pointer) this.finish();
  };

  private readonly key = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || this.held.length < 1) return;
    event.preventDefault();
    event.stopPropagation();
    this.swallowClick();
    this.finish();
  };

  /** Keeps the page from scrolling under a finger that carries a tile. */
  private readonly holdPage = (event: Event): void => {
    if (this.held.length > 0 && event.cancelable) event.preventDefault();
  };

  private lift(): void {
    const pressed = this.pressed;
    if (!pressed) return;
    this.held = this.tileSortHeld()(nameOf(pressed.tile));
    if (this.held.length < 1) {
      this.finish();
      return;
    }
    for (const tile of this.tiles()) if (this.held.includes(nameOf(tile))) tile.setAttribute(SORT_HELD_ATTRIBUTE, '');
    this.ghost = this.drawGhost(pressed.tile);
    this.carry();
    this.scrolling = this.view().requestAnimationFrame(this.scrollOn);
  }

  /** Draws what is carried by the pointer, and marks where it would go. */
  private carry(): void {
    if (this.ghost) this.ghost.style.transform = `translate(${this.at.x - 18}px, ${this.at.y - 14}px) rotate(3deg)`;
    this.unmark();
    const { over, into } = this.under();
    if (into) into.setAttribute(SORT_OVER_ATTRIBUTE, '');
    else if (over) over.tile.setAttribute(SORT_EDGE_ATTRIBUTE, over.side);
  }

  /** What stands under the pointer: something that takes the tiles, or the tile they would land beside. */
  private under(): { over: { tile: HTMLElement; side: DropSide } | null; into: HTMLElement | null } {
    const { x, y } = this.at;
    const found = this.page().elementFromPoint(x, y);
    const into = this.tileSortHands() ? (found?.closest<HTMLElement>(`[${SORT_INTO_ATTRIBUTE}]`) ?? null) : null;
    if (into) return { over: null, into };
    if (!found || !this.host.contains(found)) return { over: null, into: null };
    const tile = found.closest<HTMLElement>(`[${SORT_TILE_ATTRIBUTE}]`) ?? this.nearest(x, y);
    if (!tile || !this.host.contains(tile)) return { over: null, into: null };
    const box = tile.getBoundingClientRect();
    const isPast = this.appTileSort() === 'column' ? y > box.top + box.height / 2 : x > box.left + box.width / 2;
    return this.held.includes(nameOf(tile))
      ? { over: null, into: null }
      : { over: { tile, side: isPast ? 'after' : 'before' }, into: null };
  }

  /** The tile nearest a point of the list between or past them. */
  private nearest(x: number, y: number): HTMLElement | null {
    const far = (tile: HTMLElement) => {
      const { left, right, top, bottom } = tile.getBoundingClientRect();
      return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom) * 3);
    };
    return this.tiles().reduce<HTMLElement | null>(
      (best, tile) => (best && far(best) <= far(tile) ? best : tile),
      null
    );
  }

  /** Scrolls the list on while what is carried rests near its edge. */
  private readonly scrollOn = (): void => {
    if (this.held.length < 1) return;
    const list = scrolledBy(this.host);
    if (list) {
      const { top, bottom, left, right } = list.getBoundingClientRect();
      const { x, y } = this.at;
      const isOver = x > left && x < right;
      const past = y < top + SCROLL_EDGE_PX ? y - top - SCROLL_EDGE_PX : Math.max(0, y - bottom + SCROLL_EDGE_PX);
      if (isOver && past !== 0) {
        const step = Math.max(-1, Math.min(1, past / SCROLL_EDGE_PX)) * SCROLL_STEP_PX;
        const before = list.scrollTop;
        list.scrollTop += step;
        if (list.scrollTop !== before) this.carry();
      }
    }
    this.scrolling = this.view().requestAnimationFrame(this.scrollOn);
  };

  /**
   * Ends the press, whatever came of it, with every mark taken off. The menu of a long press is kept shut
   * a little longer after a tile was carried, as some browsers open it only once the finger has left.
   */
  private finish(): void {
    const page = this.page();
    const letMenusOpen = () => page.removeEventListener('contextmenu', this.keepMenuShut, true);
    if (this.held.length > 0) this.lateMenu = setTimeout(letMenusOpen, LATE_MENU_MS);
    else letMenusOpen();
    if (this.lifting !== null) clearTimeout(this.lifting);
    if (this.scrolling) this.view().cancelAnimationFrame(this.scrolling);
    this.lifting = null;
    this.scrolling = 0;
    this.pressed = null;
    this.held = [];
    this.ghost?.remove();
    this.ghost = null;
    this.unmark();
    for (const tile of this.tiles()) tile.removeAttribute(SORT_HELD_ATTRIBUTE);
    page.removeEventListener('pointermove', this.move, true);
    page.removeEventListener('pointerup', this.release, true);
    page.removeEventListener('pointercancel', this.cancel, true);
    page.removeEventListener('keydown', this.key, true);
    page.removeEventListener('touchmove', this.holdPage, true);
  }

  private unmark(): void {
    for (const attribute of [SORT_EDGE_ATTRIBUTE, SORT_OVER_ATTRIBUTE]) {
      for (const marked of this.page().querySelectorAll(`[${attribute}]`)) marked.removeAttribute(attribute);
    }
  }

  /** Keeps the click that comes of letting go of what was carried from being taken for a press on a tile. */
  private swallowClick(): void {
    const page = this.page();
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    page.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => page.removeEventListener('click', swallow, true));
  }

  /** What is drawn by the pointer: the picture of the tile lifted, and how many go with it where there are more. */
  private drawGhost(tile: HTMLElement): HTMLElement {
    const page = this.page();
    const ghost = page.createElement('div');
    ghost.className =
      'border-ui-accent bg-ui-menu shadow-ui-lg rounded-ui-sm pointer-events-none fixed top-0 left-0 z-100000 border-2 border-solid';
    const picture = tile.querySelector('img');
    if (picture) {
      const drawn = page.createElement('img');
      drawn.src = picture.src;
      drawn.className = 'block size-13 object-cover object-top';
      ghost.append(drawn);
    } else {
      const words = page.createElement('div');
      words.className = 'text-ui-text max-w-40 truncate px-2 py-1 text-[12px]';
      words.textContent = tile.textContent?.trim() ?? '';
      ghost.append(words);
    }
    if (this.held.length > 1) {
      const count = page.createElement('span');
      count.className =
        'bg-ui-accent-solid absolute -top-2.5 -right-2.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white';
      count.textContent = `${this.held.length}`;
      ghost.append(count);
    }
    page.body.append(ghost);
    return ghost;
  }

  private tiles(): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>(`[${SORT_TILE_ATTRIBUTE}]`)];
  }

  /** The page the list stands on, which may be a window of its own. */
  private page(): Document {
    return this.host.ownerDocument ?? this.document;
  }

  private view(): Window {
    return this.page().defaultView ?? window;
  }
}

function nameOf(tile: HTMLElement): string {
  return tile.getAttribute(SORT_TILE_ATTRIBUTE) ?? '';
}

/** What scrolls a list: itself, or the nearest thing round it that does. */
function scrolledBy(list: HTMLElement): HTMLElement | null {
  for (let element: HTMLElement | null = list; element; element = element.parentElement) {
    if (element.scrollHeight <= element.clientHeight + 1) continue;
    const { overflowY } = getComputedStyle(element);
    if (overflowY === 'auto' || overflowY === 'scroll') return element;
  }
  return null;
}

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { choicesIn, EMPTY_PORTRAIT_SHELF, type PortraitShelf } from '@axe/domain/character/portrait-shelf';
import { AnchoredPopover, type PopoverFit } from '@axe/ui/anchored-popover';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** How wide a portrait is drawn on the list with the gap after it, and what stands beside them all, in px. */
const TILE_PITCH_PX = 92;
const SIDES_PX = 32;
/** How many portraits stand side by side on a list nobody has made another width: at the least and at the most. */
const LEAST_COLUMNS = 3;
const MOST_COLUMNS = 8;
/** The least the list is made, in px. */
const LEAST_WIDTH_PX = LEAST_COLUMNS * TILE_PITCH_PX + SIDES_PX;
const LEAST_HEIGHT_PX = 176;
/** The highest a list nobody has made another height stands, in px: four rows, and the heads of the fifth to say there are more. */
const MOST_HEIGHT_PX = 668;
/** How near the edge of the window the list may be drawn out to, in px. */
const WINDOW_MARGIN_PX = 8;

interface ListSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The portraits of a character to choose one from, all of them side by side in a window of its own that
 * hangs off what opened it: a tab for each folder, and the portraits of the one in use. It is as wide
 * as its portraits ask for until a hand draws its corner out, and from then on, wherever in this browser
 * it is opened from, as large as it was drawn.
 *
 * The portraits are drawn only while it is open, as every chat box has one.
 */
@Component({
  selector: 'portrait-list',
  templateUrl: './portrait-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [SafePipe, TranslocoModule],
})
export class PortraitListComponent {
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly popover = viewChild.required<ElementRef<HTMLElement>>('popover');

  readonly shelf = input<PortraitShelf>(EMPTY_PORTRAIT_SHELF);
  readonly selectedIndex = input(0);
  /** What the list hangs off. */
  readonly anchor = input.required<HTMLElement>();
  /** Whether this seat may put the portraits in order, which it is offered to from here. */
  readonly mayKeep = input(false);
  readonly picked = output<number>();
  /** A folder turned to, by its name; empty for all of the portraits. */
  readonly folderPicked = output<string>();
  /** Asks for the window the portraits are put in order in. */
  readonly arrange = output<void>();

  private readonly size = signal<ListSize | null>(storedSize());
  /** Whether the portraits are being drawn for the list to be measured by, just before it opens. */
  private readonly opening = signal(false);

  private readonly list = new AnchoredPopover(
    () => this.anchor(),
    () => this.popover().nativeElement,
    () => this.fit()
  );

  readonly isOpen = this.list.isOpen;
  protected readonly hangsUp = this.list.opensUpward;
  protected readonly drawn = computed(() => this.isOpen() || this.opening());

  /** The folder whose portraits are listed: the one in use, or one turned to where that may not be changed. */
  protected readonly folder = linkedSignal(() => this.shelf().folder);

  protected readonly tabs = computed(() => {
    const shelf = this.shelf();
    if (shelf.folders.length < 1) return [];
    return ['', ...shelf.folders].map((name) => ({ name, count: choicesIn(shelf, name).length }));
  });

  protected readonly choices = computed(() => (this.drawn() ? choicesIn(this.shelf(), this.folder()) : []));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.list.destroy());
  }

  /** Opens the list, or closes it if it is open, with the portrait in use in sight and the keys on it. */
  toggle(): void {
    if (this.isOpen()) {
      this.close();
      return;
    }
    this.folder.set(this.shelf().folder);
    this.opening.set(true);
    this.changeDetector.detectChanges();
    this.list.toggle();
    this.opening.set(false);
    if (this.isOpen()) this.showChosen();
  }

  /** Hides the list; nothing when it is already closed. */
  close(): void {
    this.list.close();
  }

  /** Takes a portrait and closes the list; the one in use is only closed on. */
  protected pick(index: number): void {
    this.close();
    if (index !== this.selectedIndex()) this.picked.emit(index);
  }

  /** Lists another folder, and says it was turned to. */
  protected turnTo(name: string): void {
    this.folder.set(name);
    this.folderPicked.emit(name);
    this.changeDetector.detectChanges();
    this.list.place();
  }

  protected openArranger(): void {
    this.close();
    this.arrange.emit();
  }

  /** Moves the keys from a portrait to the one beside, over or under it. */
  protected moveFocus(event: KeyboardEvent): void {
    const tiles = this.tiles();
    const at = tiles.indexOf(event.target as HTMLElement);
    const columns = tiles.filter((tile) => tile.offsetTop === tiles[0]?.offsetTop).length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    if (at < 0 || !step) return;
    event.preventDefault();
    event.stopPropagation();
    tiles[at + step]?.focus();
  }

  /**
   * Draws the list out by its free corner: the edge at the left and the one it hangs by stay where they
   * are. What it was drawn out to is kept as the corner is let go of.
   */
  protected drawOut(event: PointerEvent): void {
    const grip = event.currentTarget as HTMLElement;
    const popover = this.popover().nativeElement;
    const view = popover.ownerDocument.defaultView ?? window;
    const from = popover.getBoundingClientRect();
    const top = Number.parseFloat(popover.style.top) || 0;
    const isUp = this.hangsUp();
    const mostWidth = view.innerWidth - WINDOW_MARGIN_PX - from.left;
    const mostHeight = (isUp ? from.bottom : view.innerHeight - from.top) - WINDOW_MARGIN_PX;
    event.preventDefault();
    grip.setPointerCapture?.(event.pointerId);

    const sizeAt = (move: PointerEvent): ListSize => {
      const down = move.clientY - event.clientY;
      return {
        width: between(from.width + move.clientX - event.clientX, LEAST_WIDTH_PX, mostWidth),
        height: between(from.height + (isUp ? -down : down), LEAST_HEIGHT_PX, mostHeight),
      };
    };
    const draw = (move: PointerEvent): void => {
      const { width, height } = sizeAt(move);
      popover.style.width = `${width}px`;
      popover.style.height = `${height}px`;
      popover.style.maxHeight = `${height}px`;
      if (isUp) popover.style.top = `${top + from.height - height}px`;
    };
    const end = (last: PointerEvent): void => {
      grip.removeEventListener('pointermove', draw);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      if (last.type === 'pointercancel' || (last.clientX === event.clientX && last.clientY === event.clientY)) {
        this.list.place();
        return;
      }
      this.keep(sizeAt(last));
    };
    grip.addEventListener('pointermove', draw);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  /** Puts the list back to the size its portraits ask for, on a double press of its corner. */
  protected resetSize(): void {
    this.size.set(null);
    writeLocal(STORAGE_KEYS.portraitListSize, null);
    this.list.place();
  }

  private keep(size: ListSize): void {
    const held = { width: Math.round(size.width), height: Math.round(size.height) };
    this.size.set(held);
    writeLocal(STORAGE_KEYS.portraitListSize, JSON.stringify(held));
  }

  private fit(): PopoverFit {
    const size = this.size();
    if (size) return { width: size.width, height: size.height, minHeight: LEAST_HEIGHT_PX };
    const count = this.shelf().choices.length;
    const columns = between(Math.ceil(Math.sqrt(count * 1.6)), LEAST_COLUMNS, MOST_COLUMNS);
    return { width: columns * TILE_PITCH_PX + SIDES_PX, minHeight: LEAST_HEIGHT_PX, mostHeight: MOST_HEIGHT_PX };
  }

  private showChosen(): void {
    const chosen = this.tiles().find((tile) => tile.hasAttribute('data-current'));
    chosen?.scrollIntoView?.({ block: 'nearest' });
    chosen?.focus({ preventScroll: true });
  }

  private tiles(): HTMLElement[] {
    return [...this.popover().nativeElement.querySelectorAll<HTMLElement>('[role="option"]')];
  }
}

function between(value: number, least: number, most: number): number {
  return Math.max(least, Math.min(value, most));
}

function storedSize(): ListSize | null {
  try {
    const held = JSON.parse(readLocal(STORAGE_KEYS.portraitListSize) ?? 'null') as Partial<ListSize> | null;
    const { width, height } = held ?? {};
    if (typeof width !== 'number' || typeof height !== 'number') return null;
    return Number.isFinite(width) && Number.isFinite(height)
      ? { width: Math.max(width, LEAST_WIDTH_PX), height: Math.max(height, LEAST_HEIGHT_PX) }
      : null;
  } catch {
    return null;
  }
}

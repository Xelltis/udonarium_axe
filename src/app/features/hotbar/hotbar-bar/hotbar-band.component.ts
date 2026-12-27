import { NgClass } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { menuLabelHead } from '@axe/domain/ui/menu-command';
import type { HotbarCellView } from '@axe/features/hotbar/hotbar-cell-view';
import { placePopover } from '@axe/ui/anchored-popover';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** A slot, and the event of the pointer or the button it was touched with. */
export interface HotbarCellTouch<E extends Event = MouseEvent> {
  readonly cell: HotbarCellView;
  readonly event: E;
}

/** Why something asked of the bar was not done, said over a slot. */
export interface HotbarRefusal {
  readonly slotIndex: number;
  readonly text: string;
}

/** How long the pointer rests on a slot before what it holds is told, in ms. */
const TELL_AFTER_MS = 350;
/** How high the picture of a piece is drawn to fill the slot, and one of a whole figure, for its head and shoulders, in px. */
const PICTURE_PX = 46;
const FIGURE_PX = 76;
/** How narrow for its height a picture is to be a whole figure's. */
const FIGURE_RATIO = 0.75;

/**
 * The slots of the hotbar as they are drawn in a band at the top or the foot of the screen: a row of cards
 * as wide as the band has room for, each with the picture of whoever it works as on its own colour, its key,
 * and its name in full. What a slot holds is told over it as the pointer rests there, and why one would not
 * run in the same place.
 *
 * It draws what it is handed and tells how it is touched; what a press or a drag comes to is the bar's.
 */
@Component({
  selector: 'hotbar-band',
  templateUrl: './hotbar-band.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [NgClass, TranslocoModule, SafePipe, CommandMarkComponent],
})
export class HotbarBandComponent {
  readonly cells = input.required<readonly HotbarCellView[]>();
  /** Whether the slots are named, or drawn as their pictures alone. */
  readonly named = input(true);
  /** Whether there is height for two rows of slots, taken where one row would leave their names too little. */
  readonly twoRows = input(false);
  /** Whether nothing stands on any page of the bar, which then says how it is filled. */
  readonly empty = input(false);
  readonly refusal = input<HotbarRefusal | null>(null);
  /** The slot that has just run. */
  readonly fired = input<number | null>(null);
  /** The slot being carried away, and the one what is carried would land in. */
  readonly lifted = input<number | null>(null);
  readonly landing = input<number | null>(null);

  readonly pressed = output<HotbarCellTouch>();
  readonly menuAsked = output<HotbarCellTouch>();
  readonly grabbed = output<HotbarCellTouch<PointerEvent>>();
  readonly moved = output<PointerEvent>();
  readonly released = output<PointerEvent>();
  readonly lost = output<void>();

  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  private readonly bubble = viewChild.required<ElementRef<HTMLElement>>('bubble');

  /** The slot the pointer rests on. */
  private readonly told = signal<number | null>(null);
  private resting: ReturnType<typeof setTimeout> | null = null;
  /** Whether the bubble stands open. */
  private telling = false;

  /** What is said over a slot now: why it would not run, before what it holds. */
  protected readonly said = computed(() => {
    const refusal = this.refusal();
    if (refusal) return { slotIndex: refusal.slotIndex, refused: refusal.text, cell: null };
    const cell = this.cells()[this.told() ?? -1];
    return cell?.slot && this.landing() === null ? { slotIndex: cell.slotIndex, refused: '', cell } : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.leave());
    afterRenderEffect(() => {
      const said = this.said();
      const bubble = this.bubble().nativeElement;
      const slot = said && this.row().nativeElement.children[said.slotIndex];
      if (!slot) {
        if (this.telling) bubble.hidePopover?.();
        this.telling = false;
        return;
      }
      if (!this.telling) bubble.showPopover?.();
      this.telling = true;
      bubble.style.width = 'max-content';
      const anchor = slot.getBoundingClientRect();
      placePopover(bubble, anchor, { width: bubble.offsetWidth + 1, minHeight: 0, align: 'start', prefer: 'up' });
      const stands = bubble.getBoundingClientRect();
      bubble.style.setProperty('--at', `${anchor.left + Math.min(24, anchor.width / 2) - stands.left}px`);
      bubble.toggleAttribute('data-below', stands.top > anchor.top);
    });
  }

  /** What is written on a slot: of a switch its name alone, whose tag says which way it is and its press the rest. */
  protected nameOf(cell: HotbarCellView): string {
    return cell.mark === 'switch' ? menuLabelHead(cell.label) : cell.label;
  }

  /** Tells what a slot holds once the pointer has rested on it a while. */
  protected rest(cell: HotbarCellView, event: PointerEvent): void {
    this.leave();
    if (event.pointerType === 'touch') return;
    this.resting = setTimeout(() => this.told.set(cell.slotIndex), TELL_AFTER_MS);
  }

  protected leave(): void {
    if (this.resting) clearTimeout(this.resting);
    this.resting = null;
    this.told.set(null);
  }

  protected grab(cell: HotbarCellView, event: PointerEvent): void {
    this.leave();
    this.grabbed.emit({ cell, event });
  }

  /** Draws a picture of a whole figure larger, for the face to be seen in so narrow a place. */
  protected fitPicture(event: Event): void {
    const picture = event.target as HTMLImageElement;
    const figure = picture.naturalWidth < picture.naturalHeight * FIGURE_RATIO;
    picture.style.height = `${figure ? FIGURE_PX : PICTURE_PX}px`;
  }
}

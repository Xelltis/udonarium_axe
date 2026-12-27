import { NgClass } from '@angular/common';
import {
  afterNextRender,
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
import { observeSize } from '@axe/core/util/observe-size';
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

/** What a slot at least this wide shows, and how large, in px. */
interface SlotFit {
  readonly least: number;
  /** How wide its picture stands before its name; a strip of its colour alone where it is not `pictured`. */
  readonly strip: number;
  readonly pictured: boolean;
  readonly icon: number;
  /** The letters of its name, the height of a line of it, and how many lines it runs to. */
  readonly size: number;
  readonly line: number;
  readonly lines: 2 | 3;
  readonly breaks: string;
  /** Whether what is said beside its name is written under it. */
  readonly noted: boolean;
  /** The room before and after its name. */
  readonly edges: string;
}

/**
 * As slots narrow, the picture gives way first, and then the name takes a third line in place of the note.
 * Down to `TWO_LINES_LEAST_PX` a line holds six letters of its name, as `ロングソード` is, for a name of two
 * such words to be read whole.
 */
const TWO_LINES_LEAST_PX = 97;
const SLOT_FITS: readonly SlotFit[] = [
  fitOf({ least: 113, strip: 30, size: 12, line: 15, breaks: 'auto-phrase', edges: '5px 3px' }),
  fitOf({ least: 104, strip: 26, size: 11.5, line: 14, edges: '4px 2px' }),
  fitOf({ least: TWO_LINES_LEAST_PX, strip: 22, size: 11, line: 14, edges: '4px 2px' }),
  fitOf({ least: 60, strip: 19, icon: 14, size: 10.5, line: 13, lines: 3, breaks: 'break-all', noted: false }),
  fitOf({
    least: 0,
    strip: 15,
    pictured: false,
    size: 10,
    line: 12,
    lines: 3,
    breaks: 'break-all',
    noted: false,
    edges: '3px 1px',
  }),
];

function fitOf(fit: Pick<SlotFit, 'least' | 'strip' | 'size' | 'line'> & Partial<SlotFit>): SlotFit {
  return { pictured: true, icon: 18, lines: 2, breaks: 'normal', noted: true, edges: '4px 3px', ...fit };
}
/** What a slot shows with the names left out: its picture over the whole of it. */
const PICTURE_FIT: SlotFit = { ...SLOT_FITS[0], icon: 21 };
const SLOTS_IN_ROW = 10;
const SLOT_GAP_PX = 4;
/** How wide a slot is made at the most, and how wide one without a name is. */
const SLOT_MOST_PX = 200;
const SLOT_PLAIN_PX = 44;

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
  private readonly tail = viewChild.required<ElementRef<HTMLElement>>('tail');

  /** How wide the row of slots is drawn, in px; 0 until it is measured. */
  private readonly width = signal(0);
  /** How wide a slot is with this many to a row. */
  private slotWidth(count: number): number {
    return this.width() > 0 ? (this.width() - SLOT_GAP_PX * (count - 1)) / count : SLOT_MOST_PX;
  }
  /** How many slots stand to a row: all of them, or half where a second row gives their names what one would not. */
  private readonly toRow = computed(() =>
    this.named() && this.twoRows() && this.slotWidth(SLOTS_IN_ROW) < TWO_LINES_LEAST_PX
      ? SLOTS_IN_ROW / 2
      : SLOTS_IN_ROW
  );
  protected readonly tracks = computed(
    () => `repeat(${this.toRow()}, ${this.named() ? `minmax(0, ${SLOT_MOST_PX}px)` : `${SLOT_PLAIN_PX}px`})`
  );
  protected readonly fit = computed(() => {
    const width = this.slotWidth(this.toRow());
    return SLOT_FITS.find(({ least }) => width >= least)!;
  });
  protected readonly pictureFit = PICTURE_FIT;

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
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.leave());
    afterNextRender(() => {
      const row = this.row().nativeElement;
      this.width.set(row.clientWidth);
      destroyRef.onDestroy(observeSize(row, ({ width }) => this.width.set(width)));
    });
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
      const below = stands.top > anchor.top;
      const tail = this.tail().nativeElement.style;
      tail.left = `${anchor.left + Math.min(24, anchor.width / 2) - stands.left - 5}px`;
      tail.top = below ? '-5px' : '';
      tail.bottom = below ? '' : '-5px';
      tail.borderWidth = below ? '1px 0 0 1px' : '0 1px 1px 0';
    });
  }

  /** The colour a slot is known by, a little lighter at its head than at its foot. */
  protected groundOf(color: string): string {
    const mix = (share: number, other: string) => `color-mix(in srgb, ${color} ${share}%, ${other})`;
    return `linear-gradient(180deg, ${mix(88, '#fff')}, ${color} 45%, ${mix(82, '#000')})`;
  }

  /** What a slot is edged with: why it would not run, or that it has, or that what is carried would land there. */
  protected edgeOf(slotIndex: number): string | null {
    if (this.refusal()?.slotIndex === slotIndex) return 'var(--ui-danger)';
    return this.fired() === slotIndex || this.landing() === slotIndex ? 'var(--ui-accent)' : null;
  }

  protected glowOf(slotIndex: number): string | null {
    const edge = this.edgeOf(slotIndex);
    if (!edge) return null;
    const glow = this.fired() === slotIndex ? ', 0 0 14px var(--ui-accent-glow)' : '';
    return `0 0 0 1px ${edge}${glow}`;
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

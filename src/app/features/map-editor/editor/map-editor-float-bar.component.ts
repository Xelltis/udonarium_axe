import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { clamp } from '@axe/core/util/clamp';
import { TranslocoModule } from '@jsverse/transloco';

/** One thing a bar over the map does. */
export interface BarDeed {
  readonly id: string;
  readonly icon?: string;
  readonly labelKey: string;
  readonly run: () => void;
  /** Whether its name is written on it, and not only told as it is pointed at. */
  readonly named?: boolean;
  readonly disabled?: boolean;
  /** Whether it is on, for one that is on or off. */
  readonly on?: boolean;
  /** Whether it stands apart from those before it. */
  readonly apart?: boolean;
  /** Whether it takes something away. */
  readonly takesAway?: boolean;
}

/** One of several a bar over the map chooses between, told by its picture. */
export interface BarChoice {
  readonly id: string;
  /** Its picture, or the icon it is told by where it has none. */
  readonly picture: string | null;
  readonly icon?: string;
  readonly labelKey: string;
  readonly on: boolean;
  readonly run: () => void;
}

/** Where a bar was moved to from where it would stand, in pixels, as it was left the last time. */
function offsetKept(): { x: number; y: number } {
  try {
    const { x, y } = JSON.parse(readLocal(STORAGE_KEYS.mapEditorBarOffset) ?? '{}') as { x?: unknown; y?: unknown };
    if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x + y)) return { x, y };
  } catch {
    return { x: 0, y: 0 };
  }
  return { x: 0, y: 0 };
}

/**
 * A bar of buttons floating over the map, for what can be done to what is picked there. It is moved out of the way
 * by its grip, and stands as far from what it is of the next time.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-float-bar',
  templateUrl: './map-editor-float-bar.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class MapEditorFloatBarComponent {
  /** What the tests and the page know it by, and each of its buttons after it. */
  readonly known = input.required<string>();
  readonly deedKnown = input.required<string>();
  /** The middle of its top where it would stand, over the map, in pixels. */
  readonly over = input.required<{ readonly x: number; readonly y: number }>();
  readonly name = input('');
  readonly deeds = input.required<readonly BarDeed[]>();
  /**
   * What is chosen between, in a row of its own on the far side of its buttons from what it stands over, for them to
   * stay where they are as the row comes; and what that is. None where there is nothing to choose.
   */
  readonly choices = input<readonly BarChoice[]>([]);
  readonly choicesLabelKey = input('');
  /** Whether it stands under what it is of rather than over it. */
  readonly isUnder = input(false);
  /** How wide what it stands over is, in pixels, for it to be kept within; as wide as may be where not told. */
  readonly room = input<number | null>(null);

  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly wide = signal(0);
  /** How far the bar was moved from where it would stand, which it keeps from one thing to the next. */
  private readonly offset = signal(offsetKept());
  private readonly page = inject(DOCUMENT);
  private gripping: AbortController | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.gripping?.abort());
    afterRenderEffect({
      read: () => {
        this.deeds();
        this.choices();
        this.name();
        this.room();
        const bar = this.bar()?.nativeElement;
        if (bar) this.wide.set(bar.offsetWidth);
      },
    });
  }

  protected readonly at = computed(() => {
    const over = this.over();
    const { x, y } = this.offset();
    const [half, room, across] = [this.wide() / 2, this.room(), over.x + x];
    if (room === null) return { x: across, y: over.y + y };
    // Over less than it is wide it stands in the middle, for as little of it as may be to be out of sight at either side.
    return { x: room > half * 2 ? clamp(across, half, room - half) : room / 2, y: over.y + y };
  });

  /** Follows a pointer that took hold of the bar until it lets go, and remembers where it was left. */
  protected onGrip(press: PointerEvent): void {
    press.preventDefault();
    press.stopPropagation();
    this.gripping?.abort();
    const ends = new AbortController();
    this.gripping = ends;
    const was = this.offset();
    const heard = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      this.offset.set({ x: was.x + event.clientX - press.clientX, y: was.y + event.clientY - press.clientY });
      if (event.type === 'pointermove') return;
      ends.abort();
      writeLocal(STORAGE_KEYS.mapEditorBarOffset, JSON.stringify(this.offset()));
    };
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) {
      this.page.addEventListener(type, heard, { signal: ends.signal });
    }
  }

  /** Puts the bar back right over what it is of. */
  protected settleBack(): void {
    this.offset.set({ x: 0, y: 0 });
    writeLocal(STORAGE_KEYS.mapEditorBarOffset, JSON.stringify(this.offset()));
  }
}

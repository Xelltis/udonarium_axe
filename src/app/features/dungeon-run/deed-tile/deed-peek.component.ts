import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Z_POINTER_PEEK } from '@axe/ui/z-layers';

/** How wide what is told of a tile is drawn, in pixels. */
const PEEK_WIDTH_PX = 224;
/** The least between it and the tile, and between it and the edge of the table's part of the screen, in pixels. */
const PEEK_GAP_PX = 8;

/** Where what is told of a tile stands: its foot over the tile, or its head under it where there is no room above. */
export interface PeekPlace {
  readonly left: number;
  readonly top: number;
  readonly under: number;
}

/**
 * Where to tell of a tile a pointer has come over or the focus has come to: over the middle of it, as far as the
 * table's part of the screen has room. Null where nothing is to be told: for a finger, which is on it to press it,
 * and for the focus a press has put there.
 */
export function peekPlaceFor(
  event: PointerEvent | FocusEvent,
  range: { readonly left: number; readonly right: number }
): PeekPlace | null {
  const element = event.currentTarget as HTMLElement;
  const isTold = 'pointerType' in event ? event.pointerType !== 'touch' : element.matches(':focus-visible');
  return isTold ? placeOver(element, range) : null;
}

function placeOver(element: Element, range: { readonly left: number; readonly right: number }): PeekPlace {
  const { left, width, top, bottom } = element.getBoundingClientRect();
  const least = range.left + PEEK_GAP_PX;
  const most = range.right - PEEK_WIDTH_PX - PEEK_GAP_PX;
  const middle = left + (width - PEEK_WIDTH_PX) / 2;
  return { left: Math.max(least, Math.min(most, middle)), top: top - PEEK_GAP_PX, under: bottom + PEEK_GAP_PX };
}

/** What is told of a tile of one of the bands over the foot of the table while it is pointed at. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'deed-peek',
  templateUrl: './deed-peek.component.html',
  host: { class: 'contents' },
})
export class DeedPeekComponent {
  readonly name = input.required<string>();
  readonly lines = input.required<readonly string[]>();
  readonly place = input.required<PeekPlace>();

  protected readonly width = PEEK_WIDTH_PX;
  protected readonly layer = Z_POINTER_PEEK;

  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  /** Whether it is taller than there is room for over the tile. */
  protected readonly isUnder = signal(false);

  constructor() {
    afterRenderEffect(() => {
      this.name();
      this.lines();
      this.isUnder.set(this.place().top - this.box().nativeElement.offsetHeight < PEEK_GAP_PX);
    });
  }
}

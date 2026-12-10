import { NgStyle } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { type ObservedSize, observeSize } from '@axe/core/util/observe-size';
import { panelBodyFit } from '@axe/domain/ui/panel-body';
import { PanelBody } from '@axe/ui/components/ui-panel/panel-body';

/**
 * The ground one panel stands on inside a frame.
 *
 * A frame may hold several panels at once and show one of them, so what a panel is drawn on
 * belongs to the panel rather than to the frame: its own scroll, its own place to be built
 * into. It draws nothing of its own, which is what lets it move from frame to frame with the
 * panel it holds.
 *
 * It marks how the panel is to be laid out for the room it has, `data-panel-narrow` and
 * `data-panel-low` (see `panelBodyFit`), which what the panel holds reads through the `narrow:`
 * and `low:` variants: docked at an edge of the screen, or floating made small, and never while it
 * fills the screen. It is the `PanelBody` of what it holds, for a part that reads the same in its
 * code.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'panel-tab-slot',
  templateUrl: './panel-tab-slot.component.html',
  host: { class: 'contents' },
  imports: [NgStyle],
  providers: [{ provide: PanelBody, useExisting: PanelTabSlotComponent }],
})
export class PanelTabSlotComponent implements PanelBody {
  readonly padding = input('8px');
  readonly top = input('28px');
  readonly overflowVisible = input(false);
  readonly contentMinimized = input(false);
  /** Whether this is the panel its frame is showing. The others are kept, not taken down. */
  readonly active = input(true);
  /** Whether the frame is folded away to its title bar, which hides every panel it holds. */
  readonly collapsed = input(false);
  /** Whether the frame fills the screen, as every frame does on a small one, which is never narrow nor low. */
  readonly fillsScreen = input(false);
  /**
   * The most the body may be high where its frame rises from the bottom of a phone's screen as high
   * as the panel's content: the body then stands under the bar as high as what it holds, up to this,
   * scrolling past it. Null for a frame that does not.
   */
  readonly risenTo = input<string | null>(null);
  /** Whether the frame is docked in a band at the top or the bottom, where its body is laid out low (see `panelBodyFit`). */
  readonly inBand = input(false);

  readonly content = viewChild.required('content', { read: ViewContainerRef });
  readonly scrollable = viewChild.required<ElementRef<HTMLDivElement>>('scrollable');

  private readonly size = signal<ObservedSize>({ width: 0, height: 0 });
  /** The widths the parts the panel holds ask its body to be laid out narrow below, one for each ask. */
  private readonly narrowAsks = signal<readonly { readonly width: number }[]>([]);
  /** How the panel is laid out for the room its body has. */
  readonly fit = computed(
    () =>
      panelBodyFit(
        this.size(),
        this.contentMinimized(),
        this.fillsScreen(),
        this.inBand(),
        this.narrowAsks().map((ask) => ask.width)
      ),
    { equal: (a, b) => a.narrow === b.narrow && a.low === b.low }
  );

  askNarrowBelow(width: number): () => void {
    const ask = { width };
    this.narrowAsks.update((asks) => [...asks, ask]);
    return () => this.narrowAsks.update((asks) => asks.filter((held) => held !== ask));
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      destroyRef.onDestroy(observeSize(this.scrollable().nativeElement, (size) => this.size.set(size)));
    });
  }
}

import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { observeSize } from '@axe/core/util/observe-size';
import { scrollWithin } from '@axe/core/util/scroll-within';
import type { PaletteTab } from '@axe/domain/chat/palette-rows';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { paletteTabWidthClass } from '@axe/features/chat/chat-palette/palette-tab-width';
import { PaletteWordsDirective } from '@axe/features/chat/chat-palette/palette-words.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** How far apart tabs stand in a row, in px. */
const TAB_GAP_PX = 2;
/** How much narrower a tab is drawn where tabs stand in more rows than one, in px. */
const TAB_ROOM_SPARED_PX = 6;

/**
 * The tabs a chat palette is parted into by its `◆◆name` lines, a row for each the palette starts, over the
 * list of the tab open. Nothing for a palette with none.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-tabs',
  templateUrl: './chat-palette-tabs.component.html',
  host: { class: 'contents' },
  hostDirectives: [PaletteWordsDirective],
  imports: [TextTooltipDirective, TranslocoModule],
})
export class ChatPaletteTabsComponent {
  protected readonly look = inject(PaletteLookService);

  /** The palette whose tabs these are, with the one open. */
  readonly view = input.required<PaletteListView>();

  /** A tab pressed, once it is open, the one open already among them. */
  readonly chosen = output<number>();

  /** A tab right-clicked, for whoever may rewrite the palette to have it stand in a row of its own. */
  readonly tabMenu = output<{ readonly tab: PaletteTab; readonly event: MouseEvent }>();

  private readonly tabList = viewChild<ElementRef<HTMLElement>>('tabList');

  /** How wide the rows are drawn, in px; 0 until they are measured. */
  private readonly width = signal(0);

  /** How wide each tab is drawn. */
  protected readonly tabWidth = computed(() => paletteTabWidthClass(this.look.tabWidth()));

  private readonly runsOver = signal(false);
  /** Whether tabs are drawn with less room round their names, as they stand in more rows than one. */
  protected readonly tight = computed(() => this.look.dense() || this.runsOver() || this.view().tabRows().length > 1);

  constructor() {
    effect((onCleanup) => {
      const list = this.tabList()?.nativeElement;
      if (list) onCleanup(observeSize(list, () => this.width.set(list.offsetWidth)));
    });
    afterRenderEffect(() => {
      this.view().activeTab();
      this.look.wrapsTabs();
      this.tabWidth();
      this.tight();
      const tabs = this.tabList()?.nativeElement;
      const open = tabs?.querySelector('[aria-selected="true"]');
      if (!tabs || !open) return;
      if (open.parentElement) scrollWithin(open.parentElement, open);
      scrollWithin(tabs, open);
    });
    afterRenderEffect({
      read: () => {
        this.view().tabRows();
        this.width();
        this.runsOver.set(this.look.wrapsTabs() && this.measureRunsOver());
      },
    });
  }

  /** Opens a tab. */
  protected choose(at: number): void {
    this.view().chooseTab(at);
    this.chosen.emit(at);
  }

  /** Whether the tabs of a row, drawn with all the room round their names, would not fit in one. */
  private measureRunsOver(): boolean {
    const row = this.tabList()?.nativeElement.firstElementChild;
    if (!row || row.clientWidth === 0) return untracked(this.runsOver);
    // Tabs drawn alike are as wide with more room round their names as with less.
    const isSpared = untracked(this.tight) && this.look.tabWidth() === 'auto';
    const spared = isSpared ? TAB_ROOM_SPARED_PX : 0;
    const tabs = [...row.children].map((tab) => (tab as HTMLElement).offsetWidth + spared + TAB_GAP_PX);
    return tabs.reduce((sum, width) => sum + width, -TAB_GAP_PX) > row.clientWidth;
  }
}

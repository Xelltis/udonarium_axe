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
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { WordSizeService } from '@axe/application/ui/word-size.service';
import { type ObservedSize, observeSize } from '@axe/core/util/observe-size';
import { scrollWithin } from '@axe/core/util/scroll-within';
import type { PaletteLineFace } from '@axe/domain/chat/palette-line-face';
import type { PaletteRow, PaletteTab } from '@axe/domain/chat/palette-rows';
import {
  PALETTE_FLOW_CLASS,
  paletteColumnPx,
  paletteLineRoom,
  scrollAcrossByWheel,
} from '@axe/features/chat/chat-palette/palette-flow';
import { PaletteLineCarryDirective } from '@axe/features/chat/chat-palette/palette-line-carry.directive';
import { paletteLineClasses } from '@axe/features/chat/chat-palette/palette-line-look';
import { PaletteLineMenuService } from '@axe/features/chat/chat-palette/palette-line-menu.service';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { TranslocoModule } from '@jsverse/transloco';

/** A line pressed in the list, and whether a finger pressed it. */
export interface PaletteLinePress {
  readonly row: PaletteRow;
  readonly byTouch: boolean;
}

/** How far apart tabs stand in a row, in px. */
const TAB_GAP_PX = 2;
/** How much narrower a tab is drawn where tabs stand in more rows than one, in px. */
const TAB_ROOM_SPARED_PX = 6;

/** The least there has to be past the end of the list, in px, to be worth going to: half a line. */
const RUNS_ON_LEAST_PX = 12;

/**
 * The lines of a piece's chat palette, as the palette lists them: its tabs, the headings and
 * sub-headings that fold the lines under them shut, the variables, and the lines to say, one of
 * which may be picked out.
 *
 * A line shows its name first and whole, going on to a second row where it is long, and its command with
 * its references filled in at the right of it, as the name is what tells it from the others. A reader may
 * have it on one row, or listed as it is written, instead (see `PaletteLookService`). Its mark at the end
 * says it at one press. What either does is the lister's to say.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-list',
  templateUrl: './chat-palette-list.component.html',
  host: { class: 'contents' },
  imports: [PaletteLineCarryDirective, TranslocoModule],
})
export class ChatPaletteListComponent {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly lineMenu = inject(PaletteLineMenuService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly look = inject(PaletteLookService);
  private readonly wordSize = inject(WordSizeService);

  /** The palette listed, with the tab open and the folds it is read with. */
  readonly view = input.required<PaletteListView>();

  /** The line picked out in the list, or -1 for none. */
  readonly selectedLine = input(-1);

  /** Whether the lines run on in as many columns as there is width for, as in a strip wider than it is high. */
  readonly flows = input(false);

  /** A line to say, pressed. */
  readonly picked = output<PaletteLinePress>();

  /** A line to say at one press, from the mark at its end. */
  readonly said = output<PaletteLinePress>();

  /** A tab right-clicked, for whoever may rewrite the palette to have it stand in a row of its own. */
  readonly tabMenu = output<{ readonly tab: PaletteTab; readonly event: MouseEvent }>();

  /** How far through the list is scrolled, as a share of it, as it is scrolled. */
  readonly scrolled = output<number>();

  protected readonly flowClass = PALETTE_FLOW_CLASS;

  private readonly list = viewChild.required<ElementRef<HTMLDivElement>>('list');
  private readonly tabList = viewChild<ElementRef<HTMLElement>>('tabList');

  /** How large the list is drawn, in px, the bar it is scrolled by counted in; 0 until it is measured. */
  private readonly size = signal<ObservedSize>({ width: 0, height: 0 });

  /** How wide its columns are drawn, in px, or null for lines down one. */
  protected readonly columnPx = computed(() => {
    if (!this.flows()) return null;
    const look = { dense: this.look.dense(), wraps: this.look.wraps() };
    const rows = this.view().drawnRows();
    return paletteColumnPx(
      look.dense ? rows.length : rows.filter((row) => row.kind !== 'empty').length,
      this.size(),
      paletteLineRoom(look, this.wordSize.scale())
    );
  });

  /** The classes the lines to say are drawn with. */
  protected readonly classes = computed(() =>
    paletteLineClasses({ dense: this.look.dense(), wraps: this.look.wraps() }, this.flows())
  );

  private readonly tabsRunOver = signal(false);
  /** Whether tabs are drawn with less room round their names, as they stand in more rows than one. */
  protected readonly tabsTight = computed(
    () => this.look.dense() || this.tabsRunOver() || this.view().tabRows().length > 1
  );

  private readonly hasMore = signal(false);
  /**
   * Whether there is more of the list than is in sight, so that there is somewhere in it to go to. While the list
   * is out of sight altogether, as behind what a search found, it stays as it was.
   */
  readonly runsOn = this.hasMore.asReadonly();

  constructor() {
    effect((onCleanup) => {
      const list = this.list().nativeElement;
      onCleanup(observeSize(list, () => this.size.set({ width: list.offsetWidth, height: list.offsetHeight })));
    });
    afterRenderEffect(() => {
      this.view().activeTab();
      this.look.wrapsTabs();
      this.tabsTight();
      const tabs = this.tabList()?.nativeElement;
      const open = tabs?.querySelector('[aria-selected="true"]');
      if (!tabs || !open) return;
      if (open.parentElement) scrollWithin(open.parentElement, open);
      scrollWithin(tabs, open);
    });
    afterRenderEffect({
      read: () => {
        this.view().tabRows();
        this.size();
        this.tabsRunOver.set(this.look.wrapsTabs() && this.measureTabsRunOver());
      },
    });
    afterRenderEffect({
      read: () => {
        const { width } = this.size();
        this.view().faces();
        this.classes();
        // The columns are as wide as they stay only once the strip has been measured.
        if (this.columnPx() !== null && width === 0) return;
        this.measureRunsOn();
      },
    });
  }

  /** Whether the tabs of a row, drawn with all the room round their names, would not fit in one. */
  private measureTabsRunOver(): boolean {
    const row = this.tabList()?.nativeElement.firstElementChild;
    if (!row || row.clientWidth === 0) return untracked(this.tabsRunOver);
    const spared = untracked(this.tabsTight) ? TAB_ROOM_SPARED_PX : 0;
    const tabs = [...row.children].map((tab) => (tab as HTMLElement).offsetWidth + spared + TAB_GAP_PX);
    return tabs.reduce((sum, width) => sum + width, -TAB_GAP_PX) > row.clientWidth;
  }

  private measureRunsOn(): void {
    const list = this.list().nativeElement;
    if (list.clientHeight === 0) return;
    const more = this.flows() ? list.scrollWidth - list.clientWidth : list.scrollHeight - list.clientHeight;
    this.hasMore.set(more >= RUNS_ON_LEAST_PX);
  }

  /** Whether the pointer last put down on a line was a finger. */
  private finger = false;

  /** The menu of a heading: folding every heading of the palette, and opening them all. */
  onHeadingMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const view = this.view();
    this.contextMenuService.open({ x: event.clientX, y: event.clientY }, [
      { name: this.t('feature.chat.palette.foldAll'), action: () => view.foldAll(true) },
      { name: this.t('feature.chat.palette.unfoldAll'), action: () => view.foldAll(false) },
    ]);
  }

  protected faceOf(row: PaletteRow): PaletteLineFace {
    return this.view().faceOf(row);
  }

  protected notePointer(event: PointerEvent): void {
    this.finger = event.pointerType === 'touch';
  }

  /** Tells of a line pressed; one pressed by key, which makes a click of no presses, is under no finger. */
  protected press(row: PaletteRow, event: MouseEvent): void {
    this.picked.emit({ row, byTouch: event.detail > 0 && this.finger });
  }

  /** Tells of a line to say at one press. */
  protected say(row: PaletteRow, event: MouseEvent): void {
    this.said.emit({ row, byTouch: event.detail > 0 && this.finger });
  }

  /** Turned up or down over a strip, the wheel goes through the columns, which run on to the right. */
  protected turnWheel(event: WheelEvent): void {
    if (this.flows()) scrollAcrossByWheel(this.list().nativeElement, event);
  }

  protected tellScroll(): void {
    this.scrolled.emit(this.scrollShare());
  }

  /** The menu of a line to say; see {@link PaletteLineMenuService.open}. */
  onRowMenu(row: PaletteRow, event: MouseEvent): void {
    this.lineMenu.open(row, this.view().character(), event);
  }

  /** Scrolls a line drawn in the list into view, as little as it takes, or to the top of it. */
  scrollToLine(lineIndex: number, block: 'nearest' | 'start' = 'nearest'): void {
    this.list().nativeElement.querySelector<HTMLElement>(`[data-line="${lineIndex}"]`)?.scrollIntoView({
      block,
      inline: block,
    });
  }

  /** Scrolls the list back to where it was told to be by {@link scrolled}. */
  scrollBackTo(share: number): void {
    const list = this.list().nativeElement;
    if (this.flows()) list.scrollLeft = share * list.scrollWidth;
    else list.scrollTop = share * list.scrollHeight;
  }

  /** How far through the list is scrolled, as a share of all of it. */
  scrollShare(): number {
    const list = this.list().nativeElement;
    return this.flows()
      ? list.scrollLeft / Math.max(1, list.scrollWidth)
      : list.scrollTop / Math.max(1, list.scrollHeight);
  }
}

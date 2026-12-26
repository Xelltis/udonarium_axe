import { NgComponentOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { VoiceSlotsService } from '@axe/application/voice/voice-slots.service';
import { isHtmlElement } from '@axe/core/util/dom-node';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { hasChosenReaders } from '@axe/domain/chat/chat-tab-permission';
import { ChatStreamPanelService } from '@axe/features/chat/chat-stream/chat-stream-panel.service';
import { buildChatTabContextMenu } from '@axe/features/chat/chat-window/chat-tab-context-menu';
import { BadgeComponent } from '@axe/ui/components/badge/badge.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A line of wheel travel in pixels, for the browsers that report the wheel in lines. */
const WHEEL_LINE_PX = 16;

/** How far a wheel has to travel before it counts as asking for the next tab. */
const WHEEL_TAB_STEP_PX = 40;

/** How much of the strip is kept clear either side of the tab being read. */
const TAB_CLEARANCE_PX = 24;

/** How far the arrows at either end move the strip. */
const ARROW_STEP_PX = 120;

/**
 * The ground a strip is laid on: a window's title bar, or the body of a panel, where the tabs are
 * pills; or a chat docked at an edge of the screen, where they are names underlined as they are read,
 * in the head of a band or the row under the head of a column.
 */
export type ChatTabStripTone = 'titlebar' | 'panel' | 'dock';

/** A strip of pills, which runs on past its end to be scrolled, and goes on to a line of its own in a narrow box. */
const PILL_STRIP_CLASS =
  'finger:@min-[340px]:basis-0 -mx-1 flex min-h-7.5 min-w-0 flex-[999_1_160px] scrollbar-none items-center gap-0.75 overflow-x-auto overflow-y-hidden px-1.5 pb-0.5 @max-[340px]:order-3 @max-[340px]:basis-full';

/**
 * The strip on each ground. An unread count stands 6px proud of a pill, and the strip clips whatever
 * leaves it, so that much is kept over the pills; a panel has no title bar to line up with. The names
 * of a docked chat fill the height of the row they stand in, the count beside each name.
 */
const STRIP_TONES: Record<ChatTabStripTone, string> = {
  titlebar: `${PILL_STRIP_CLASS} pt-2`,
  panel: `${PILL_STRIP_CLASS} pt-1.5`,
  dock: 'flex min-w-0 flex-1 self-stretch scrollbar-none items-stretch gap-0.5 overflow-x-auto overflow-y-hidden',
};

/** What holds each tab on each ground: a pill, or a name the height of the row. */
const LABEL_TONES: Record<ChatTabStripTone, string> = {
  titlebar: 'relative inline-block flex-none overflow-visible',
  panel: 'relative inline-block flex-none overflow-visible',
  dock: 'relative flex flex-none',
};

/** Where the count of unread lines of a tab stands: over the corner of a pill, or after a name. */
const BADGE_TONES: Record<ChatTabStripTone, string> = {
  titlebar: 'pointer-events-none absolute -top-1.5 -right-1.5 z-2',
  panel: 'pointer-events-none absolute -top-1.5 -right-1.5 z-2',
  dock: 'pointer-events-none',
};

/** What every pill is drawn as, the one read and the one pointed at lit in the accent. */
const PILL_CLASS =
  'chat-tab-pill peer-checked:border-ui-accent peer-checked:bg-ui-accent-bg hover:border-ui-accent hover:bg-ui-hover relative inline-flex cursor-pointer items-center rounded-full border border-solid bg-transparent px-2.5 py-0.75 align-middle text-[11px] whitespace-nowrap outline-0 transition-colors peer-checked:font-medium peer-checked:shadow-[0_0_0_1px_var(--ui-accent-glow)]';

/**
 * How many strips have been drawn, which names each one's radio group apart from the rest.
 *
 * Radios of one name are one group, and two strips outside a form of their own would be the same
 * group: choosing a tab in one would take the mark off the other's tab, where nothing would put
 * it back.
 */
let stripsDrawn = 0;

/**
 * Each tab on each ground: a pill in the colours of its ground, which the tab read and the hover share
 * otherwise; and in a docked chat a faint name, bold and underlined in the accent as it is read.
 */
const PILL_TONES: Record<ChatTabStripTone, string> = {
  titlebar: `${PILL_CLASS} border-ui-border-titlebar text-ui-titlebar-muted peer-checked:text-ui-titlebar-text hover:text-ui-titlebar-text`,
  panel: `${PILL_CLASS} border-ui-border-panel text-ui-muted peer-checked:text-ui-accent hover:text-ui-text`,
  dock: 'chat-tab-pill text-ui-muted hover:text-ui-text peer-checked:border-b-ui-accent peer-checked:text-ui-text relative box-border inline-flex cursor-pointer items-center gap-1.5 border-0 border-b-2 border-solid border-b-transparent px-2.5 pt-0.5 text-[12px] tracking-normal whitespace-nowrap transition-colors peer-checked:font-bold',
};

@Component({
  selector: 'chat-tab-strip',
  templateUrl: './chat-tab-strip.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BadgeComponent, NgComponentOutlet, TranslocoModule],
  host: { class: 'contents' },
})
export class ChatTabStripComponent {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly chatStreamPanel = inject(ChatStreamPanelService);
  private readonly injector = inject(Injector);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly tabNames = inject(ChatTabNameService);
  protected readonly hasChosenReaders = hasChosenReaders;
  protected readonly voiceSlots = inject(VoiceSlotsService);

  readonly tabs = input.required<readonly ChatTab[]>();
  readonly selected = model.required<string>();
  /** The ground the strip is laid on, which picks the colours its tabs read in. */
  readonly tone = input<ChatTabStripTone>('titlebar');

  protected readonly stripTone = computed(() => STRIP_TONES[this.tone()]);
  protected readonly labelTone = computed(() => LABEL_TONES[this.tone()]);
  protected readonly pillTone = computed(() => PILL_TONES[this.tone()]);
  protected readonly badgeTone = computed(() => BADGE_TONES[this.tone()]);
  /** This strip's own radio group, which no other strip on the page shares. */
  protected readonly groupName = `chat-tab-${++stripsDrawn}`;

  private readonly container = viewChild<ElementRef<HTMLElement>>('tabPillsContainer');
  protected readonly canScrollLeft = signal(false);
  protected readonly canScrollRight = signal(false);
  private wheelTravel = 0;

  constructor() {
    effect(() => {
      this.tabs();
      afterNextRender(() => this.updateTabScrollState(), { injector: this.injector });
    });
    effect(() => {
      this.selected();
      afterNextRender(() => this.scrollActiveTabIntoView(), { injector: this.injector });
    });
  }

  /**
   * Works out whether the strip can scroll either way, which shows or hides the arrow at that end.
   */
  updateTabScrollState(): void {
    const el = this.container()?.nativeElement;
    if (!el) return;
    this.canScrollLeft.set(el.scrollLeft > 0);
    this.canScrollRight.set(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }

  /** Keeps the arrows in step as the strip scrolls. */
  onTabPillsScroll(): void {
    this.updateTabScrollState();
  }

  /** Slides the strip left by a fixed step when the left arrow is clicked. */
  scrollTabsLeft(): void {
    this.container()?.nativeElement.scrollBy({ left: -ARROW_STEP_PX, behavior: 'smooth' });
  }

  /** Slides the strip right by a fixed step when the right arrow is clicked. */
  scrollTabsRight(): void {
    this.container()?.nativeElement.scrollBy({ left: ARROW_STEP_PX, behavior: 'smooth' });
  }

  /**
   * Selects the next or previous tab as the wheel turns over the strip.
   *
   * Travel is gathered until it makes up a step, so a trackpad does not run through several tabs at
   * once, and turning back starts the count again. A sideways push is left to scroll the strip.
   */
  switchTabByWheel(event: WheelEvent): void {
    const delta = wheelTravelOf(event);
    if (delta === 0) return;
    event.preventDefault();

    if (this.wheelTravel !== 0 && Math.sign(delta) !== Math.sign(this.wheelTravel)) this.wheelTravel = 0;
    this.wheelTravel += delta;
    if (Math.abs(this.wheelTravel) < WHEEL_TAB_STEP_PX) return;

    this.wheelTravel = 0;
    // At either end the tab does not change, so nothing else brings it back into view, and the
    // strip can be left part way through a scroll with the current tab off the end of it.
    if (!this.switchTabWithinEnds(delta > 0 ? 1 : -1)) this.scrollActiveTabIntoView();
  }

  /**
   * Opens the menu for a tab the user right-clicked, which includes opening or closing the tab as a
   * stream panel.
   */
  onChatTabContextMenu(event: Event, chatTab: ChatTab): void {
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open(
      this.pointerDeviceService.pointers[0],
      buildChatTabContextMenu(
        this.tabNames.nameOf(chatTab),
        this.chatStreamPanel.isOpen(chatTab),
        { onToggleStream: () => this.chatStreamPanel.toggle(chatTab) },
        this.t
      ),
      this.tabNames.nameOf(chatTab)
    );
  }

  private switchTabWithinEnds(direction: number): boolean {
    const tabs = this.tabs();
    const index = tabs.findIndex((tab) => tab.identifier === this.selected());
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= tabs.length) return false;
    this.selected.set(tabs[nextIndex].identifier);
    return true;
  }

  private scrollActiveTabIntoView(): void {
    const el = this.container()?.nativeElement;
    if (!el) return;
    this.updateTabScrollState();

    const index = this.tabs().findIndex((tab) => tab.identifier === this.selected());
    const pill = el.children.item(index);
    if (!isHtmlElement(pill)) return;

    const strip = el.getBoundingClientRect();
    const tab = pill.getBoundingClientRect();
    const before = tab.left - strip.left;
    const after = strip.right - tab.right;

    let shift = 0;
    if (before < TAB_CLEARANCE_PX) shift = before - TAB_CLEARANCE_PX;
    else if (after < TAB_CLEARANCE_PX) shift = TAB_CLEARANCE_PX - after;
    if (shift === 0) return;

    // Where to end up, not how far to go: asked for a distance part way through a scroll of its
    // own, the strip adds it to where it has reached and overshoots.
    el.scrollTo({ left: el.scrollLeft + shift, behavior: 'smooth' });
  }
}

/**
 * How far the wheel turned, in pixels. Zero for a sideways push.
 *
 * A trackpad swiped sideways over the strip means to slide the strip, and it is the one thing
 * there that scrolls that way, so the wheel is only taken when it turns.
 */
function wheelTravelOf(event: WheelEvent): number {
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return 0;
  const raw = event.deltaY;
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return raw * WHEEL_LINE_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return raw * WHEEL_TAB_STEP_PX;
  return raw;
}

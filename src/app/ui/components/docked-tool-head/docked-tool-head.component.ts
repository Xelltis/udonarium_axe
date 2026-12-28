import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, type TemplateRef } from '@angular/core';
import type { PanelHeaderControl } from '@axe/application/ui/panel.service';
import { menuLabelHead } from '@axe/domain/ui/menu-command';
import { BadgeComponent } from '@axe/ui/components/badge/badge.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** What every head is drawn as: its name and buttons faint on the island's ground. */
const HEAD_CLASS =
  'text-ui-muted absolute z-1 box-border flex text-[11.5px]/none font-semibold whitespace-nowrap select-none';

/** A head over a tool or a panel in a column, and over a panel in a band: one row the whole width of it, with a line over it below another. */
const COLUMN_CLASS = 'tracking-[0.06em] top-0 right-0 left-0 h-[30px] flex-row items-center gap-[7px] pr-1.5 pl-3.5';
const COLUMN_LINE_CLASS =
  "before:bg-ui-border-panel/35 before:absolute before:top-0 before:right-3.5 before:left-3.5 before:h-px before:content-['']";

/**
 * A head at the left of a tool in a band, the whole height of the band: its name over its buttons,
 * with a line before it beside another.
 */
const BAND_CLASS =
  'tracking-[0.06em] top-0 bottom-0 left-0 w-[124px] flex-col items-stretch justify-center gap-1.5 pr-1.5 pl-3.5';
/** The same for a tool that puts a row of its own under its name: its name and its buttons in one row over that. */
const BAND_FOOT_CLASS =
  'top-0 bottom-0 left-0 w-(--axe-dock-head) flex-wrap content-center items-center gap-y-0.5 pr-1.5 pl-3 tracking-normal';

/**
 * A panel folded to its head in a band: a card in the band's row of tools, its mark, its name and
 * its buttons in one row, pressed to unfold the panel again.
 */
const CARD_CLASS =
  'tracking-[0.06em] inset-1 flex-row items-center gap-1.5 rounded-[8px] border border-solid border-ui-border-panel/45 bg-ui-hover/45 pr-0.5 pl-2.5';
const BAND_LINE_CLASS =
  "before:bg-ui-border-panel/35 before:absolute before:top-3.5 before:bottom-3.5 before:left-0 before:w-px before:content-['']";

/** What each of its buttons is drawn as: faint until pointed at. */
const BUTTON_CLASS =
  'touch-target hover:bg-ui-hover m-0 inline-flex cursor-pointer items-center justify-center rounded-[7px] border-0 bg-transparent p-0 text-inherit opacity-55 transition-opacity hover:opacity-100';
/** How large each is, and in a head whose name and buttons share a row over one of the tool's own. */
const BUTTON_SIZE = 'size-[22px]';
const BUTTON_SIZE_OVER_FOOT = 'size-5';

/**
 * The head a tool or a panel docked at an edge of the screen is drawn with (see `ToolDockDirective`
 * and the panel's frame): its mark and its name, faint on the island the edge is drawn as, with a
 * button folding it away to the head and one opening what may be done with it, as moving it to
 * another edge, taking it off, or hiding it. A panel's head has its own buttons for how it shows
 * what it holds before those, what the panel draws there besides, and one closing it after them. It
 * stands over what it heads in a column, and over a panel in a band; at the left of a tool in a band,
 * where the name runs to two lines; and a panel folded in a band is drawn as a card of it alone. The
 * name of what is folded unfolds it as it is pressed. It is taken hold of as the ground of what it
 * heads, and pulls that off its edge.
 */
@Component({
  selector: 'docked-tool-head',
  templateUrl: './docked-tool-head.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, NgTemplateOutlet, TranslocoModule, TextTooltipDirective, BadgeComponent],
  host: {
    'data-testid': 'docked-tool-head',
    '[class]': 'drawnAs()',
  },
})
export class DockedToolHeadComponent {
  /** The mark of the tool, a name of the icon font. */
  readonly icon = input.required<string>();
  /**
   * The key of what the tool is called, as a menu names it: the head names it so without the aside
   * the menu's name goes on to say (see `menuLabelHead`).
   */
  readonly label = input('');
  /** What it is called, written out, for one no key names, as a sheet by its character; the key is read otherwise. */
  readonly text = input<string | null>(null);
  /** The whole of what it is called, shown as the pointer comes over the name; nothing where the name says it all. */
  readonly fullName = input<string | null>(null);
  /** Whether it may be folded away to the head just now: the fold is not drawn where it may not. */
  readonly foldable = input(true);
  /** Whether it is closed from its head, as a panel is. */
  readonly closes = input(false);
  /** Its own buttons for how it shows what it holds, drawn before the fold. */
  readonly controls = input<readonly PanelHeaderControl[]>([]);
  /** Whether the tool is folded away to the head. */
  readonly folded = input(false);
  /** Whether the tool stands in a band, the head at its left, rather than in a column under it. */
  readonly across = input(false);
  /** Whether the tool is the first along its edge, with no line drawn between it and another before it. */
  readonly first = input(true);
  /** Whether it is a panel folded in a band, drawn as a card in the band's row of tools (see `CARD_CLASS`). */
  readonly card = input(false);
  /** How many things it holds the local user has not seen yet, counted after its name; none drawn for 0. */
  readonly badge = input(0);
  /** What a panel draws in its head between its name and its buttons, as the tabs of a chat; none by default. */
  readonly content = input<TemplateRef<unknown> | null>(null);

  /** What a tool in a band puts in a row under its name and its buttons, as the pages of the hotbar; none by default. */
  readonly foot = input<TemplateRef<unknown> | null>(null);
  protected readonly shownFoot = computed(() => (this.across() && !this.folded() ? this.foot() : null));

  /** What a tool folded in a column says in place of its name, as the time of a clock; none by default. */
  readonly brief = input<TemplateRef<unknown> | null>(null);
  protected readonly shownBrief = computed(() => (this.folded() && !this.across() ? this.brief() : null));

  /** The fold was pressed: the tool is to be folded away to the head, or unfolded. */
  readonly fold = output<void>();
  /**
   * The button opening what may be done with the tool was pressed, by a pointer or a key: what opens
   * is to hang from the button's foot, at the point given.
   */
  readonly menu = output<{ readonly x: number; readonly y: number }>();
  /** The button closing it was pressed. */
  readonly closePressed = output<void>();

  protected readonly buttonClass = computed(
    () => `${BUTTON_CLASS} ${this.across() && this.foot() ? BUTTON_SIZE_OVER_FOOT : BUTTON_SIZE}`
  );

  protected readonly drawnAs = computed(() => {
    if (this.card()) return `${HEAD_CLASS} ${CARD_CLASS}`;
    const across = this.across();
    const line = this.first() ? '' : across ? BAND_LINE_CLASS : COLUMN_LINE_CLASS;
    return `${HEAD_CLASS} ${!across ? COLUMN_CLASS : this.foot() ? BAND_FOOT_CLASS : BAND_CLASS} ${line}`;
  });

  /** Unfolds what is folded to the head, as its name is pressed; nothing for what is open. */
  protected pressName(): void {
    if (this.folded()) this.fold.emit();
  }

  protected labelHead(label: string): string {
    return menuLabelHead(label);
  }

  protected openMenu(button: HTMLElement): void {
    const box = button.getBoundingClientRect();
    this.menu.emit({ x: box.left, y: box.bottom });
  }
}

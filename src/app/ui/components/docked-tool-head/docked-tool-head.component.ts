import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';

/** What every head is drawn as: its name and buttons faint on the island's ground. */
const HEAD_CLASS =
  'text-ui-muted absolute top-0 left-0 z-1 box-border flex pr-1.5 pl-3.5 text-[11.5px]/none font-semibold tracking-[0.06em] whitespace-nowrap select-none';

/** A head over a tool in a column: one row the whole width of the column, with a line over it below another. */
const COLUMN_CLASS = 'right-0 h-[30px] flex-row items-center gap-[7px]';
const COLUMN_LINE_CLASS =
  "before:bg-ui-border-panel/35 before:absolute before:top-0 before:right-3.5 before:left-3.5 before:h-px before:content-['']";

/**
 * A head at the left of a tool in a band, the whole height of the band: its name over its buttons,
 * with a line before it beside another.
 */
const BAND_CLASS = 'bottom-0 w-[124px] flex-col items-stretch justify-center gap-1.5';
const BAND_LINE_CLASS =
  "before:bg-ui-border-panel/35 before:absolute before:top-3.5 before:bottom-3.5 before:left-0 before:w-px before:content-['']";

/**
 * The head a tool docked at an edge of the screen is drawn with (see `ToolDockDirective`): its mark
 * and its name, faint on the island the edge is drawn as, with a button folding the tool away to the
 * head and one opening what may be done with it, as moving it to another edge, taking it off, or
 * hiding it. It stands over the tool in a column, and at its left in a band. The tool is taken hold
 * of by it as by its own ground, and pulled off its edge by it.
 */
@Component({
  selector: 'docked-tool-head',
  templateUrl: './docked-tool-head.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: {
    'data-testid': 'docked-tool-head',
    '[class]': 'drawnAs()',
  },
})
export class DockedToolHeadComponent {
  /** The mark of the tool, a name of the icon font. */
  readonly icon = input.required<string>();
  /** The key of what the tool is called. */
  readonly label = input.required<string>();
  /** Whether the tool is folded away to the head. */
  readonly folded = input(false);
  /** Whether the tool stands in a band, the head at its left, rather than in a column under it. */
  readonly across = input(false);
  /** Whether the tool is the first along its edge, with no line drawn between it and another before it. */
  readonly first = input(true);

  /** The fold was pressed: the tool is to be folded away to the head, or unfolded. */
  readonly fold = output<void>();
  /**
   * The button opening what may be done with the tool was pressed, by a pointer or a key: what opens
   * is to hang from the button's foot, at the point given.
   */
  readonly menu = output<{ readonly x: number; readonly y: number }>();

  protected readonly drawnAs = computed(() => {
    const across = this.across();
    const line = this.first() ? '' : across ? BAND_LINE_CLASS : COLUMN_LINE_CLASS;
    return `${HEAD_CLASS} ${across ? BAND_CLASS : COLUMN_CLASS} ${line}`;
  });

  protected openMenu(button: HTMLElement): void {
    const box = button.getBoundingClientRect();
    this.menu.emit({ x: box.left, y: box.bottom });
  }
}

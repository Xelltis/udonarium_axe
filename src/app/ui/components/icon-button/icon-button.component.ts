import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MenuMark } from '@axe/domain/ui/menu-command';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The attribute the button puts on the name it writes beside its icon. A bar that has room for only
 * some of its names finds them by it.
 */
export const BUTTON_NAME_MARK = 'data-button-name';

@Component({
  selector: 'ui-icon-button',
  templateUrl: './icon-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [CommandMarkComponent, TextTooltipDirective, TranslocoModule],
})
export class UiIconButtonComponent {
  readonly icon = input.required<string>();
  readonly label = input.required<string>();
  readonly active = input(false);
  readonly dim = input(false);
  readonly faded = input(false);
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);
  /** A few words written beside the mark, for a bar that names its buttons; the mark alone when null. */
  readonly text = input<string | null>(null);
  /** Whether the name stands under the mark, in a cell of a grid the button fills, as in a toolbar down a column. */
  readonly tile = input(false);
  /**
   * Whether the button is a cell of a toolbar: its name is under its mark where one is written, a switch
   * is lit while it is on rather than saying so in words over the mark, and what it does comes up beside
   * the pointer at once, as a bar of marks alone is read by it.
   */
  readonly row = input(false, { transform: booleanAttribute });
  /** What the button is marked with for the light that shows where something is kept; unmarked when null. */
  readonly spot = input<string | null>(null);
  /**
   * How the button shows what pressing it leaves standing, as every menu shows it (see `MenuMark`);
   * nothing drawn when null.
   */
  readonly mark = input<MenuMark | null>(null);
  /** Whether what the mark stands for stands now: the panel open, the switch on, the tool in hand. */
  readonly markOn = input(false);
  /** Whether something waits behind the button for whoever reads it, which a dot in its corner marks. */
  readonly notice = input(false);

  /** Whether the button stands for a tool in hand, named in use beside its name (its mark frames it). */
  protected readonly held = computed(() => this.mark() === 'tool' && this.markOn());

  /** How large the button is and which way it is laid out. */
  protected readonly shape = computed(() => {
    if (this.tile()) return 'h-auto! min-h-12 w-full flex-col justify-start! gap-0.5 px-0 py-1';
    if (this.row()) return this.text() ? 'h-11 min-w-9 shrink-0 flex-col px-1' : 'h-9 dense:h-8 w-9 shrink-0';
    return `h-8 dense:h-7 ${this.text() ? 'gap-1 px-1.5' : 'dense:w-7 w-8'}`;
  });

  /** How the name is written: under the mark in the button's own width, on one line there, or beside it. */
  protected readonly nameShape = computed(() => {
    if (this.tile()) return 'w-full text-center text-[11px]/3.5 wrap-break-word break-keep';
    if (this.row()) return 'text-[10px]/3 whitespace-nowrap data-left-out:invisible data-left-out:w-0';
    return 'text-[11px] whitespace-nowrap';
  });

  readonly press = output<MouseEvent>();

  protected onPress(event: MouseEvent): void {
    if (this.disabled()) return;
    this.press.emit(event);
  }
}

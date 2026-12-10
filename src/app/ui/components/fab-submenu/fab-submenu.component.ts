import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';
import { isDomNode, isElementNode } from '@axe/core/util/dom-node';

/**
 * A small menu opened beside the drawer from one of its items, holding a column of buttons, or as
 * many columns as `rows` cuts them into. Its buttons stand centred under one another, and, while
 * their names are written out beside their marks, lined up at the start of each row instead.
 *
 * A press anywhere outside it, or Escape, asks for it to be closed. A press on an item of the
 * drawer that opens a menu of its own is left to that item, which marks itself with
 * `data-fab-submenu-toggle`, so that pressing it again closes the menu and pressing another
 * trades one menu for the other.
 */
@Component({
  selector: 'ui-fab-submenu',
  templateUrl: './fab-submenu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closed.emit()',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
})
export class UiFabSubmenuComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** What the menu is, for assistive technology. */
  readonly label = input.required<string>();
  readonly testId = input<string | null>(null);
  /** The rows its buttons are laid out in, column after column; null for one column. */
  readonly rows = input<number | null>(null);
  /** Whether its buttons have their names written out beside their marks. */
  readonly named = input(false);

  /** Asks whoever opened it to close it. */
  readonly closed = output<void>();

  protected onDocumentPointerDown(event: PointerEvent): void {
    const target = event.target;
    if (!isDomNode(target)) return;
    if (this.host.contains(target)) return;
    if (isElementNode(target) && target.closest('[data-fab-submenu-toggle]')) return;
    this.closed.emit();
  }
}

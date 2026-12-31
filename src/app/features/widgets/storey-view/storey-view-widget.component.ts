import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type StoreyChoice, StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { WIDGET_STOREY_VIEW } from '@axe/application/ui/widget-place';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { type WidgetFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** Where it starts: under the game clock, to the left of the dock of things to place, so far in from the right of the table and down from its top. */
const BESIDE_DOCK = { right: 160, top: 312 } as const;
/** The same on a phone, which has neither of those: under what tells of the recording, as the foot of its table is where the chat begins. */
const ON_PHONE = { right: 8, top: 40 } as const;

/**
 * How far up the buildings on the table this seat is shown them (`StoreyViewService`), the topmost storey first, over
 * the table itself for as long as any building there has more than one.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'storey-view-widget',
  templateUrl: './storey-view-widget.component.html',
  imports: [DraggableDirective, WidgetPlaceDirective, TranslocoModule],
})
export class StoreyViewWidgetComponent {
  protected readonly view = inject(StoreyViewService);
  /** Whether it is on a phone, where it is one line for as much of the table as can be to be seen over it. */
  protected readonly isPhone = inject(MobileLayoutService).isActive;

  protected readonly widgetName = WIDGET_STOREY_VIEW;
  protected readonly fallback: WidgetFallback = (element, range) => {
    const { right, top } = this.isPhone() ? ON_PHONE : BESIDE_DOCK;
    return { left: range.right - element.offsetWidth - right, top: range.top + top };
  };
  protected readonly choices = computed<readonly StoreyChoice[]>(() => {
    const count = this.view.count();
    return ['auto', ...Array.from({ length: count }, (_, at) => count - at)];
  });
}

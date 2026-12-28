import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { WIDGET_SEAT_VIEW } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { SEAT_VIEWS, SeatView } from '@axe/domain/tabletop/seat-view';
import { seatViewIcon } from '@axe/domain/ui/seat-view-icon';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { bottomRightFallback, BottomRightRoom, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Where the switch stands until it is dragged: at the bottom right, under the dock of things to place as it
 * stands open, and on a table too low for that to the left of the game clock, under the music player.
 */
const STARTS_AT: BottomRightRoom = { gap: 12, below: 756, otherwise: { right: 256, top: 146 } };

/**
 * The ways this seat may look at the table, over the table itself, each a press away.
 *
 * The way in view is lit, and so is going by what the table recommends while the seat does; the way
 * recommended wears a dot. What is finer than that is set in the window the last button opens.
 *
 * Its marks are given their width: it is placed by its own width from the right of the table, and a mark is as
 * wide as its name spelled out until the font of the marks has come.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-widget',
  templateUrl: './seat-view-widget.component.html',
  imports: [DraggableDirective, WidgetPlaceDirective, ToolDockDirective, TranslocoModule],
})
export class SeatViewWidgetComponent {
  protected readonly widgets = inject(WidgetVisibilityService);
  private readonly seatView = inject(SeatViewService);
  private readonly roomPanels = inject(RoomPanelService);

  protected readonly widgetName = WIDGET_SEAT_VIEW;
  protected readonly fallback = bottomRightFallback(STARTS_AT);
  /** The head it is drawn with docked, which hides it as its own close button does. */
  protected readonly dockHead: DockToolHead = {
    icon: 'view_in_ar',
    label: 'feature.tabletop.seatView.widgetHead',
    hide: () => this.close(),
  };

  protected readonly views = SEAT_VIEWS;
  protected readonly seen = this.seatView.seen;
  protected readonly recommendation = this.seatView.recommendation;

  /** Whether the seat goes by the view each table recommends, a look of its own from above or not. */
  protected readonly follows = this.seatView.followsView;

  /** The mark of each way, the one along the table as the seat last looked along it. */
  protected readonly icons = computed<Readonly<Record<SeatView, string>>>(() => ({
    perspective: seatViewIcon({ view: 'perspective', isometric: this.seatView.isometricAlong() }),
    flat: seatViewIcon({ view: 'flat', isometric: false }),
    tabletop: seatViewIcon({ view: 'tabletop', isometric: false }),
  }));

  /** Looks at every table one way from now on. */
  protected choose(view: SeatView): void {
    this.seatView.choose(view);
  }

  /** Goes back to looking at each table as it recommends. */
  protected follow(): void {
    this.seatView.follow();
  }

  /** Opens the window the finer settings of each way are in. */
  protected openWindow(): void {
    this.roomPanels.show('tabletopDisplay');
  }

  protected close(): void {
    this.widgets.seatView.set(false);
  }
}

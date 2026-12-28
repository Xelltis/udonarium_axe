import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { WIDGET_SEAT_VIEW } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { SeatViewSwitchComponent } from '@axe/ui/components/seat-view-switch/seat-view-switch.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { bottomRightFallback, BottomRightRoom, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Where the switch stands until it is dragged: at the bottom right, under the dock of things to place as it
 * stands open, and on a table too low for that to the left of the game clock, under the music player.
 */
const STARTS_AT: BottomRightRoom = { gap: 12, below: 756, otherwise: { right: 256, top: 146 } };

/**
 * The ways this seat may look at the table, over the table itself, each a press away (`SeatViewSwitchComponent`),
 * with the window what is finer is set in behind the button beside them.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-widget',
  templateUrl: './seat-view-widget.component.html',
  imports: [
    DraggableDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    SeatViewSwitchComponent,
    TextTooltipDirective,
    TranslocoModule,
  ],
})
export class SeatViewWidgetComponent {
  protected readonly widgets = inject(WidgetVisibilityService);
  private readonly roomPanels = inject(RoomPanelService);

  protected readonly widgetName = WIDGET_SEAT_VIEW;
  protected readonly fallback = bottomRightFallback(STARTS_AT);
  /** The head it is drawn with docked, which hides it as its own close button does. */
  protected readonly dockHead: DockToolHead = {
    icon: 'view_in_ar',
    label: 'feature.tabletop.seatView.widgetHead',
    hide: () => this.close(),
  };

  /** Opens the window the finer settings of each way are in. */
  protected openWindow(): void {
    this.roomPanels.show('tabletopDisplay');
  }

  protected close(): void {
    this.widgets.seatView.set(false);
  }
}

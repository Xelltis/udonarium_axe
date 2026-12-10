import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { WIDGET_PLACE_DOCK } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { spotKeyOf } from '@axe/domain/ui/place-spotlight';
import { PlaceTilesComponent } from '@axe/features/tabletop/place-dock/place-tiles.component';
import { UiIconButtonComponent } from '@axe/ui/components/icon-button/icon-button.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { topRightFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** How far down the right edge the dock starts, under the widgets that start at the top of it. */
const PLACE_DOCK_TOP_PX = 280;

/**
 * The least the dock is drawn high where the room below runs out, its tiles scrolled within it: its
 * title and two rows of tiles (see `SPREAD_LEAST_ATTRIBUTE`).
 */
export const PLACE_DOCK_LEAST_PX = 160;

/**
 * The dock of things to place: the tiles of everything the table can have made on it, kept in sight
 * at the edge of the screen.
 *
 * It is a widget like the others: dragged by its title to wherever it is wanted and found there
 * again, folded down to its title, and hidden by the button on its title or from the widget menu,
 * which is where it is brought out again. Floating where the room below it runs out, as down the
 * right of a low screen, it is drawn as high as the room left and its tiles scroll within it. The
 * table's right-click menu goes on offering the same things whether the dock is out or not.
 */
@Component({
  selector: 'place-dock',
  templateUrl: './place-dock.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DraggableDirective,
    TableToolDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    PlaceTilesComponent,
    UiIconButtonComponent,
    TranslocoModule,
  ],
})
export class PlaceDockComponent {
  private readonly folds = inject(ToolbarFoldService);
  private readonly widgets = inject(WidgetVisibilityService);

  protected readonly widgetName = WIDGET_PLACE_DOCK;
  protected readonly leastHeight = PLACE_DOCK_LEAST_PX;
  protected readonly fallback = topRightFallback(PLACE_DOCK_TOP_PX);
  /** The head it is drawn with docked, in place of its own title, which folds and hides it as the title's buttons do. */
  protected readonly dockHead: DockToolHead = {
    icon: 'add_circle',
    label: 'feature.placeDock.title',
    hide: () => this.hide(),
  };

  /** What the light finds the dock itself by, lit in place of a tile that is not drawn just now. */
  protected readonly dockSpot = spotKeyOf('dock');

  private readonly toolDock = viewChild.required(ToolDockDirective);

  /** Whether the dock is folded down to its title. */
  protected readonly folded = computed(() => this.folds.isFolded('dock'));
  /**
   * Whether the tiles are shown: unless the dock is folded down to its title, which is not drawn
   * while it is docked, where the head it is drawn with folds it instead.
   */
  protected readonly showsTiles = computed(() => !this.folded() || this.toolDock().side() !== null);

  protected toggleFold(): void {
    this.folds.toggle('dock');
  }

  /** Puts the dock away, as the widget menu does. Folded or not, it comes back as it was left. */
  protected hide(): void {
    this.widgets.placeDock.set(false);
  }
}

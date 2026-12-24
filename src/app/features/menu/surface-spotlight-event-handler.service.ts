import { effect, inject, Injectable, untracked } from '@angular/core';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { FoldableToolbar, ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';

/**
 * Brings a toolbar or the dock of things to place into sight when somebody is shown where one of
 * its entries is.
 *
 * One hidden from the widget menu is not drawn at all, so it cannot answer for itself: this puts it
 * back out and unfolds it, and it then marks the entry the light is looking for. A toolbar turned
 * to a scene of play is turned back to the whole of itself, which is where the entry is said to be.
 */
@Injectable({ providedIn: 'root' })
export class SurfaceSpotlightEventHandlerService {
  private readonly spotlight = inject(PlaceSpotlightService);
  private readonly widgets = inject(WidgetVisibilityService);
  private readonly folds = inject(ToolbarFoldService);
  private readonly scenes = inject(ToolbarSceneService);

  constructor() {
    effect(() => {
      const surface = this.spotlight.shown()?.surface;
      untracked(() => {
        if (surface === 'gmToolbar') {
          if (!this.widgets.gmToolbar()) this.widgets.toggleGmToolbar();
          this.unfold('gm');
          this.showWhole();
        } else if (surface === 'plToolbar') {
          if (!this.widgets.plToolbar()) this.widgets.togglePlToolbar();
          this.unfold('pl');
          this.showWhole();
        } else if (surface === 'dock') {
          if (!this.widgets.placeDock()) this.widgets.togglePlaceDock();
          this.unfold('dock');
        }
      });
    });
  }

  /**
   * Turns the toolbar to the whole of itself, unless it shows that already: one with its tabs put
   * away keeps the scene it stood on for when they come back.
   */
  private showWhole(): void {
    if (this.scenes.scene() !== 'all') this.scenes.choose('all');
  }

  private unfold(toolbar: FoldableToolbar): void {
    if (this.folds.isFolded(toolbar)) this.folds.toggle(toolbar);
  }
}

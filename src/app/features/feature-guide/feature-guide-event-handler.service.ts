import { DestroyRef, inject, Injectable } from '@angular/core';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { featureSearchKeyDown } from '@axe/features/feature-guide/feature-search-shortcut';

/**
 * The keys that bring out and put away the search for a feature.
 *
 * They are heard before anything else on the page, so that a text box which answers the same key
 * for itself never takes it first. The streaming overlay has nothing to open, so the search is
 * left alone while it holds the screen. So it is while a dialog is up: the search would come out
 * behind the dialog and take the keys from it.
 */
@Injectable({ providedIn: 'root' })
export class FeatureGuideEventHandlerService {
  private readonly guide = inject(FeatureGuideService);
  private readonly overlayMode = inject(OverlayModeService);
  private readonly modal = inject(ModalService);

  constructor() {
    document.addEventListener('keydown', this.onKeyDown, true);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('keydown', this.onKeyDown, true));
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.overlayMode.active()) return;
    if (this.modal.isShow && !this.guide.searching()) return;
    const command = featureSearchKeyDown(event.key, {
      mod: event.ctrlKey || event.metaKey,
      alt: event.altKey,
      shift: event.shiftKey,
      composing: event.isComposing,
      searching: this.guide.searching(),
    });
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    if (command === 'toggle') this.guide.toggleSearch();
    else this.guide.closeSearch();
  };
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { isHtmlElement } from '@axe/core/util/dom-node';
import {
  FeatureActionView,
  FeatureEntryView,
  FeatureGuideViewService,
} from '@axe/features/feature-guide/feature-guide-view.service';
import { Z_FEATURE_SEARCH } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The search for a feature: a box brought out over the screen by a key, typed into at once, that
 * lists what the guide to the features lists and opens what is chosen.
 *
 * Enter does the first thing the chosen entry can do from here, and says what that is beside the
 * entry before it is pressed. An entry with nothing to press, such as a thing put on the table with
 * the right button, turns the guide to itself instead, where the way to it is written out.
 */
@Component({
  selector: 'feature-search',
  templateUrl: './feature-search.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslocoModule],
})
export class FeatureSearchComponent {
  private readonly view = inject(FeatureGuideViewService);
  protected readonly guide = inject(FeatureGuideService);
  private readonly boxRef = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly listRef = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly zIndex = Z_FEATURE_SEARCH;
  /** How far down the screen the box stands: high enough to be the first thing read, clear of its top edge. */
  protected readonly topGap = '12vh';
  protected readonly query = signal('');
  protected readonly found = computed<FeatureEntryView[]>(() => this.view.search(this.query()));

  /** The entry the keys are on, which goes back to the first whenever what was typed changes. */
  protected readonly chosenAt = linkedSignal<string, number>({ source: this.query, computation: () => 0 });

  /** What had the keys before the search came out, which gets them back when it is put away. */
  private returnTo: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const box = this.boxRef()?.nativeElement;
      if (!box) return;
      untracked(() => {
        const active = box.ownerDocument.activeElement;
        this.returnTo = isHtmlElement(active) ? active : null;
        this.query.set('');
        box.focus();
      });
    });
    effect(() => {
      if (this.guide.searching()) return;
      const back = this.returnTo;
      this.returnTo = null;
      if (back?.isConnected) back.focus();
    });
  }

  /** The first thing an entry can do from here, or null for one with nothing to press. */
  protected primaryOf(item: FeatureEntryView): FeatureActionView | null {
    return item.actions.find((action) => !action.disabled) ?? null;
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const found = this.found();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.step(1);
        return;
      case 'ArrowUp':
        event.preventDefault();
        this.step(-1);
        return;
      case 'Enter': {
        event.preventDefault();
        const item = found[this.chosenAt()];
        if (!item) return;
        if (event.ctrlKey || event.metaKey) this.showInGuide(item);
        else this.activate(item);
        return;
      }
    }
  }

  /**
   * Does the first thing the entry can do, or turns the guide to it where there is nothing to do.
   * A switch pressed in turn to see its choices leaves the search out, as its small menu would.
   */
  protected activate(item: FeatureEntryView): void {
    const action = this.primaryOf(item);
    if (!action) {
      this.showInGuide(item);
      return;
    }
    this.view.run(action);
    if (!action.command.stays) this.guide.closeSearch();
  }

  protected showInGuide(item: FeatureEntryView): void {
    this.guide.closeSearch();
    this.view.openGuide(item.entry.id);
  }

  /** Puts the search away and lights the first place this screen keeps the entry. */
  protected showPlace(item: FeatureEntryView): void {
    const place = item.places[0];
    if (!place) return;
    this.guide.closeSearch();
    this.view.showPlace(place);
  }

  /** Puts the search away for a press that lands outside its box. */
  protected onBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.guide.closeSearch();
  }

  private step(by: number): void {
    const count = this.found().length;
    if (count < 1) return;
    const next = (this.chosenAt() + by + count) % count;
    this.chosenAt.set(next);
    this.listRef()?.nativeElement.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
  }
}

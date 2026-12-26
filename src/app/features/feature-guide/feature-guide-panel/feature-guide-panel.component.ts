import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { FEATURE_SECTIONS, FeatureSection, featureSectionKey } from '@axe/domain/ui/feature-catalog';
import {
  FeatureActionView,
  FeatureEntryView,
  FeatureGuideViewService,
  FeaturePlaceView,
  FeatureSectionView,
} from '@axe/features/feature-guide/feature-guide-view.service';
import { FirstStepsComponent } from '@axe/features/feature-guide/first-steps/first-steps.component';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The menu command that opens this panel. */
const OWN_COMMAND = 'featureGuide';

/** How long an entry the guide was turned to stays marked, long enough to be found by the eye. */
const TURNED_TO_MS = 1800;

/**
 * The guide to everything the app can do: every feature under the scene of play it belongs to, with
 * what it is for, who it is for, the way to it, and a button that opens it where a menu could.
 *
 * Nothing is left out for the seat reading it. What a seat may not use is listed all the same and
 * marked as somebody else's, since the guide is where a player learns what to ask the master for.
 */
@Component({
  selector: 'feature-guide-panel',
  templateUrl: './feature-guide-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslocoModule, FirstStepsComponent, CommandMarkComponent],
  host: { class: 'block h-full' },
})
export class FeatureGuidePanelComponent {
  private readonly view = inject(FeatureGuideViewService);
  private readonly guide = inject(FeatureGuideService);
  protected readonly onPhone = this.view.onPhone;
  private readonly panel = inject(PanelService);
  private readonly listRef = viewChild.required<ElementRef<HTMLElement>>('list');

  /**
   * How the cards of a section are laid out: as many columns as fit, none narrower than a card
   * reads well at, or than the list where it is narrower still.
   */
  protected readonly cardColumns = 'repeat(auto-fill, minmax(min(15rem, 100%), 1fr))';

  protected readonly query = signal('');

  /** The section the list is narrowed to, or null for all of them. */
  protected readonly section = signal<FeatureSection | null>(null);

  /** The entry the guide was turned to, marked for a moment; null once the mark has gone. */
  protected readonly turnedTo = signal<string | null>(null);

  /**
   * What the search found, without the button that opens the guide itself: pressed from inside the
   * guide it would only open the guide again somewhere else.
   */
  private readonly found = computed<FeatureEntryView[]>(() =>
    this.view.search(this.query()).map((held) => ({
      ...held,
      actions: held.actions.filter((action) => action.command.key !== OWN_COMMAND),
    }))
  );

  /** Every section with how many of its entries the search found, for the row that narrows the list. */
  protected readonly chips = computed(() => {
    const found = this.found();
    return FEATURE_SECTIONS.map((section) => ({
      section,
      labelKey: featureSectionKey(section),
      count: found.filter((held) => held.entry.section === section).length,
    }));
  });

  protected readonly total = computed(() => this.found().length);

  /** Whether the guide lists everything, with nothing searched for and no section chosen: where the first steps head it. */
  protected readonly atTheTop = computed(() => this.query().trim() === '' && this.section() === null);

  /** What is listed: what the search found, under its sections, narrowed to one where one is chosen. */
  protected readonly sections = computed<FeatureSectionView[]>(() => {
    const chosen = this.section();
    return this.view.sectionsOf(this.found()).filter((held) => chosen === null || held.section === chosen);
  });

  private readonly injector = inject(Injector);
  private markTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.guide.noteOpened();
    effect(() => {
      const asked = this.guide.asked();
      if (asked) untracked(() => this.turnTo(asked.id));
    });
    effect(() => {
      const asked = this.guide.section();
      if (asked) untracked(() => this.narrowTo(asked.id));
    });
    inject(DestroyRef).onDestroy(() => this.dropMark());
  }

  /**
   * Turns the guide to an entry: the whole list is shown again, so that a search or a section chosen
   * earlier cannot hide it, the entry is brought into view and marked for a moment, and the guide
   * itself is brought in front of whatever was opened over it since.
   */
  private turnTo(id: string): void {
    this.dropMark();
    this.panel.bringForward();
    this.query.set('');
    this.section.set(null);
    this.turnedTo.set(id);
    this.guide.answered();
    afterNextRender(() => this.bringIntoView(id), { injector: this.injector });
    this.markTimer = setTimeout(() => this.turnedTo.set(null), TURNED_TO_MS);
  }

  /**
   * Narrows the guide to a section it was asked for, with whatever was typed into its search
   * cleared so the whole section is listed, and brings the guide in front.
   */
  private narrowTo(id: string): void {
    this.guide.sectionAnswered();
    const section = FEATURE_SECTIONS.find((held) => held === id);
    if (!section) return;
    this.panel.bringForward();
    this.query.set('');
    this.choose(section);
  }

  private dropMark(): void {
    if (this.markTimer !== null) clearTimeout(this.markTimer);
    this.markTimer = null;
  }

  protected choose(section: FeatureSection | null): void {
    this.section.set(section);
    this.listRef().nativeElement.scrollTop = 0;
  }

  protected run(action: FeatureActionView): void {
    this.view.run(action);
  }

  protected showPlace(place: FeaturePlaceView): void {
    this.view.showPlace(place);
  }

  private bringIntoView(id: string): void {
    const card = this.listRef().nativeElement.querySelector(`[data-feature="${id}"]`);
    card?.scrollIntoView({ block: 'center' });
  }
}

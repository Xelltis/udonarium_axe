import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ScenarioAskService } from '@axe/application/scenario-share/scenario-ask.service';
import { ScenarioDoorService } from '@axe/application/scenario-share/scenario-door.service';
import { ScenarioListService } from '@axe/application/scenario-share/scenario-list.service';
import { formatSnapshotByteSize } from '@axe/core/util/snapshot-format';
import { siteOf } from '@axe/domain/scenario-share/scenario-link';
import {
  fittingScenarios,
  type ListedScenario,
  type ListWish,
  NO_WISH,
} from '@axe/domain/scenario-share/scenario-list';
import { playersWords, timeWords } from '@axe/features/scenario-share/scenario-facts';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The scenarios others hand round, to look through by how many play, how long there is and words, and to open one of.
 * What is opened is told with where it lies and how large it is, so pressing it is the reader's word to fetch it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'scenario-list-panel',
  templateUrl: './scenario-list-panel.component.html',
  imports: [FormsModule, TranslocoModule, UiEmptyStateComponent],
  host: { class: 'flex h-full flex-col overflow-hidden' },
})
export class ScenarioListPanelComponent {
  protected readonly list = inject(ScenarioListService);
  private readonly asking = inject(ScenarioAskService);
  private readonly door = inject(ScenarioDoorService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly playerCounts = [1, 2, 3, 4, 5, 6];
  protected readonly times = [60, 90, 120, 180, 240];
  protected readonly field =
    'border-ui-border-input bg-ui-input text-ui-text rounded-ui-sm m-0 border border-solid px-2 py-1.5 text-[13px]';
  protected readonly wish = signal<ListWish>(NO_WISH);

  protected readonly scenarios = computed(() => {
    const state = this.list.state();
    if (state.at !== 'read') return [];
    return fittingScenarios(state.scenarios, this.wish()).map((listed) => ({
      listed,
      facts: [playersWords(listed.about, this.t), timeWords(listed.about, this.t), listed.about.system]
        .filter((words) => words !== '')
        .join('・'),
      where: this.whereOf(listed),
    }));
  });
  protected readonly isEmpty = computed(() => {
    const state = this.list.state();
    return state.at === 'read' && state.scenarios.length < 1;
  });

  constructor() {
    void this.list.look();
  }

  protected want(change: Partial<ListWish>): void {
    this.wish.update((wish) => ({ ...wish, ...change }));
  }

  protected open({ link }: ListedScenario): void {
    this.asking.ask(link);
    void this.door.look();
  }

  private whereOf({ link }: ListedScenario): string {
    const site = siteOf(link.url);
    if (link.size === null) return site;
    return this.t('feature.scenarioShare.list.where', { site, size: formatSnapshotByteSize(link.size) });
  }
}

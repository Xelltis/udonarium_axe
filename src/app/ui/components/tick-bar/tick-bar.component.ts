import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TickList } from '@axe/ui/components/tick-bar/tick-list';
import { TranslocoModule } from '@jsverse/transloco';

/** What a list holds, which is counted in words of its own. */
export type TickedKind = 'image' | 'audio' | 'model';

/**
 * The bar over a list of files several of which can be ticked: ticks all the list shows, unticks all,
 * and says how many are ticked. What is done to the ones ticked is put inside, at its end.
 */
@Component({
  selector: 'ui-tick-bar',
  templateUrl: './tick-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [TranslocoModule],
})
export class UiTickBarComponent {
  readonly ticks = input.required<TickList>();
  readonly kind = input.required<TickedKind>();
  /** The name of the tag the list is narrowed to, told on the button, or null where it shows everything. */
  readonly scope = input<string | null>(null);

  protected readonly count = computed(() => ({
    shown: this.ticks().shownCount(),
    ticked: this.ticks().acted().length,
  }));
  protected readonly elsewhere = computed(() => this.ticks().elsewhereCount());
}

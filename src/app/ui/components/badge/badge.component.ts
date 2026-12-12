import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

@Component({
  selector: 'badge',
  templateUrl: './badge.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgeComponent {
  readonly count = input(0);
  /**
   * The count as the one bounce the badge shows, keyed by the count, so that each new count is drawn
   * on an element of its own and bounces from the start.
   */
  protected readonly bounce = computed(() => [{ count: this.count() }]);
  /** Bouncing from each new count until the bounce has finished. */
  readonly animeState = linkedSignal<number, 'active' | 'inactive'>({
    source: this.count,
    computation: () => 'active',
  });

  /** Called when the bounce animation finishes, so the badge rests until its count changes again. */
  onBounceEnd() {
    this.animeState.set('inactive');
  }
}

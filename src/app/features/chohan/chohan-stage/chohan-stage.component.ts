import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { type ChohanLook, DEFAULT_CHOHAN_LOOK } from '@axe/domain/chohan/chohan-look';
import { type ChohanDice, type ChohanSide, sideOfDice } from '@axe/domain/chohan/chohan-rules';
import type { ChohanPhase } from '@axe/domain/chohan/chohan-table';
import { CHOHAN_LOOK_PALETTES, PIPS } from '@axe/features/chohan/chohan-stage/chohan-look-palette';
import type { ChohanSideTotals } from '@axe/features/chohan/chohan-view';
import { formatPoints } from '@axe/features/chohan/chohan-view';
import { TranslocoModule } from '@jsverse/transloco';

/** No bets on either side. */
const NO_TOTALS: ChohanSideTotals = { cho: { amount: 0, seats: 0 }, han: { amount: 0, seats: 0 } };

/** The most chips drawn in one stack, however many seats bet on a side. */
const MOST_CHIPS = 6;

/**
 * The chō-han table as the panel shows it: the cloth with the even and the odd side, the bets stacked
 * on each, the cup upright, down over the dice, or lifted off the throw with the side it fell on
 * stamped beside it, all in the colours of the dressing chosen.
 */
@Component({
  selector: 'chohan-stage',
  templateUrl: './chohan-stage.component.html',
  imports: [TranslocoModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ChohanStageComponent {
  readonly look = input<ChohanLook>(DEFAULT_CHOHAN_LOOK);
  readonly phase = input<ChohanPhase>('idle');
  /** The throw shown, or null while none is. */
  readonly dice = input<ChohanDice | null>(null);
  /** The throw before, shown beside the upright cup while no round is open. */
  readonly lastDice = input<ChohanDice | null>(null);
  readonly totals = input<ChohanSideTotals>(NO_TOTALS);

  protected readonly palette = computed(() => CHOHAN_LOOK_PALETTES[this.look()]);
  protected readonly pips = PIPS;
  protected readonly sides: readonly ChohanSide[] = ['cho', 'han'];

  /** The side the throw shown fell on, or null while none is shown. */
  protected readonly fellOn = computed<ChohanSide | null>(() => {
    const dice = this.dice();
    return dice ? sideOfDice(dice) : null;
  });

  /** The dice lying on the cloth: the throw shown, else the one before while no round is open. */
  protected readonly lying = computed<ChohanDice | null>(() => {
    if (this.phase() === 'shown') return this.dice();
    return this.phase() === 'idle' ? this.lastDice() : null;
  });

  /** As many chips as are drawn for a side. */
  protected chipsOf(side: ChohanSide): number[] {
    return Array.from({ length: Math.min(this.totals()[side].seats, MOST_CHIPS) }, (_, i) => i);
  }

  protected totalOf(side: ChohanSide): string {
    return formatPoints(this.totals()[side].amount);
  }
}

import { computed, inject, Injectable } from '@angular/core';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { type ChohanDice, sideOfDice } from '@axe/domain/chohan/chohan-rules';
import { outcomeOf, sideTotalsOf } from '@axe/features/chohan/chohan-view';
import type { ChohanSceneStake } from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { formatChange, formatPoints } from '@axe/ui/minigame/minigame-points';

/**
 * The round as the chō-han table draws it, for the panel and for the table shown over the play table
 * alike: the round, the throws, the bets with their tags, and the throw called out.
 */
@Injectable({ providedIn: 'root' })
export class ChohanSceneFeedService {
  private readonly chohan = inject(ChohanService);
  private readonly t = inject(TRANSLATE_FN);

  readonly phase = computed(() => this.chohan.phase());
  /** The round open or last shown, which the table tells a new round by. */
  readonly round = computed(() => this.chohan.table()?.round ?? '');
  /** The throw shown, or null while none is. */
  readonly dice = computed(() => this.chohan.table()?.shownDice ?? null);
  /** The throw before, left lying by the upright cup while no round is open. */
  readonly lastDice = computed(() => this.chohan.table()?.pastThrows[0] ?? null);
  readonly totals = computed(() => sideTotalsOf(this.chohan.bets()));

  /**
   * The bets as the table stacks them, each tagged with the seat's name and the amount, which once the
   * throw is shown gives way to what the bet came to. The seat's own is marked by its tag's border.
   */
  readonly stakes = computed<ChohanSceneStake[]>(() => {
    const dice = this.dice();
    return this.chohan.bets().map(({ peerId, seat, mine, bet }) => {
      const outcome = outcomeOf(bet, dice);
      let change: string | null = formatPoints(bet.amount);
      if (outcome) change = outcome.kind === 'void' ? null : formatChange(outcome.payout);
      return {
        key: peerId,
        side: bet.side,
        amount: bet.amount,
        label: seat,
        change,
        outcome: outcome?.kind ?? null,
        mine,
      };
    });
  });

  /** The throw shown called out, as 四・六の丁, or null while none is shown. */
  readonly call = computed(() => {
    const dice = this.dice();
    return dice ? this.callOf(dice) : null;
  });

  /** A throw called out, as 四・六の丁. */
  callOf(dice: ChohanDice): string {
    return this.t('feature.chohan.throwCall', {
      a: this.t(`feature.chohan.face_${dice[0]}`),
      b: this.t(`feature.chohan.face_${dice[1]}`),
      side: this.t(`feature.chohan.${sideOfDice(dice)}`),
    });
  }
}

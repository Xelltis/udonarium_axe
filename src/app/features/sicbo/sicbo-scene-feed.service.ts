import { computed, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { type SicboDice, spotPayoutOf } from '@axe/domain/sicbo/sicbo-rules';
import { callOf, wonSpotsOf } from '@axe/features/sicbo/sicbo-view';
import type {
  SicboLayoutWords,
  SicboSceneOutcome,
  SicboSceneStake,
  SicboSceneState,
} from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { formatChange, formatPoints } from '@axe/ui/minigame/minigame-points';

/**
 * The round as the sic bo table draws it, for the panel and for the table shown over the play table
 * alike: the round, the throws, a stack for each seat's bet on each spot with its tag, the throw called
 * out and stamped, the spots it won, and the words written on the layout.
 */
@Injectable({ providedIn: 'root' })
export class SicboSceneFeedService {
  private readonly sicbo = inject(SicboService);
  private readonly t = inject(TRANSLATE_FN);

  readonly phase = computed(() => this.sicbo.phase());
  /** The round open or last shown, which the table tells a new round by. */
  readonly round = computed(() => this.sicbo.table()?.round ?? '');
  /** The throw shown, or null while none is. */
  readonly dice = computed(() => this.sicbo.table()?.shownDice ?? null);
  /** The throw before, left lying in the dish while no round is open. */
  readonly lastDice = computed(() => this.sicbo.table()?.pastThrows[0] ?? null);

  /**
   * A stack for each seat's bet on each spot, tagged with the seat's name and the amount, which once the
   * throw is shown gives way to what the bet on the spot came to. The seat's own are marked by their tags.
   */
  readonly stakes = computed<SicboSceneStake[]>(() => {
    const dice = this.dice();
    return this.sicbo.bets().flatMap(({ peerId, seat, mine, bet }) =>
      bet.chips.map(({ spot, amount }) => {
        const payout = dice && !bet.voided ? spotPayoutOf(spot, amount, dice) : null;
        const outcome: SicboSceneOutcome = !dice
          ? null
          : bet.voided
            ? 'void'
            : payout !== null && payout > 0
              ? 'won'
              : 'lost';
        const change = !dice ? formatPoints(amount) : payout === null ? null : formatChange(payout);
        return { key: `${peerId}|${spot}`, spot, amount, label: seat, change, outcome, mine };
      })
    );
  });

  /** The spots the throw shown won, or none while none is shown. */
  readonly wonSpots = computed(() => {
    const dice = this.dice();
    return dice ? [...wonSpotsOf(dice)] : [];
  });

  /** What the throw shown is stamped with and called out as, or null while none is shown. */
  readonly stamp = computed<SicboSceneState['stamp']>(() => {
    const dice = this.dice();
    if (!dice) return null;
    const call = callOf(dice);
    return {
      glyph: this.t(`feature.sicbo.callName.${call.size}`),
      call: this.callOf(dice),
      triple: call.size === 'triple',
    };
  });

  /** The band told on a triple. */
  readonly houseTakes = computed(() => this.t('feature.sicbo.houseTakes'));

  /** The words written on the layout, in the reader's language. */
  readonly words = computed<SicboLayoutWords>(() => ({
    small: this.t('feature.sicbo.spot.small'),
    big: this.t('feature.sicbo.spot.big'),
    odd: this.t('feature.sicbo.spot.odd'),
    even: this.t('feature.sicbo.spot.even'),
    anyTriple: this.t('feature.sicbo.callName.triple'),
    smallRange: this.t('feature.sicbo.spotHint.small'),
    bigRange: this.t('feature.sicbo.spotHint.big'),
    loseOnTriple: this.t('feature.sicbo.layout.loseOnTriple'),
    singleRate: this.t('feature.sicbo.layout.singleRate'),
  }));

  /** A throw called out, as 3・5・6 合計14. */
  callOf(dice: SicboDice): string {
    const [a, b, c] = dice;
    return this.t('feature.sicbo.throwCall', { a, b, c, total: callOf(dice).total });
  }
}

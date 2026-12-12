import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type ChohanRefusal, ChohanService } from '@axe/application/chohan/chohan.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { MinigameStakeService } from '@axe/application/minigame/minigame-stake.service';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { type ChohanDice, type ChohanSide, sideOfDice } from '@axe/domain/chohan/chohan-rules';
import { clampStake, type MinigameStake, stakeAfter } from '@axe/domain/minigame/minigame-stake';
import { ChohanSceneFeedService } from '@axe/features/chohan/chohan-scene-feed.service';
import { type ChohanStack, stackedAmount, stackOff, stackOn } from '@axe/features/chohan/chohan-stack';
import { ChohanStageComponent } from '@axe/features/chohan/chohan-stage/chohan-stage.component';
import { type ChohanOutcome, outcomeOf, winnersOf } from '@axe/features/chohan/chohan-view';
import type { ChohanSceneDraft, ChohanScenePoint } from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { MinigameEnlargeButtonComponent } from '@axe/ui/minigame/minigame-enlarge-button/minigame-enlarge-button.component';
import { MinigameLookPickerComponent } from '@axe/ui/minigame/minigame-look-picker/minigame-look-picker.component';
import { formatChange, formatPoints } from '@axe/ui/minigame/minigame-points';
import type { MinigameSceneHint } from '@axe/ui/minigame/minigame-scene-pointer';
import { MinigameStakeChoice } from '@axe/ui/minigame/minigame-stake-choice';
import { MinigameStakeSelectComponent } from '@axe/ui/minigame/minigame-stake-select/minigame-stake-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A bet on the round as the panel lists it. */
interface BetRow {
  readonly peerId: string;
  readonly seat: string;
  readonly mine: boolean;
  readonly side: ChohanSide;
  readonly amount: number;
  readonly stakeLabel: string;
  readonly outcome: ChohanOutcome | null;
}

/** A character's number about to be staked, with what it comes to either way, for the seat to confirm. */
interface StakeCheck {
  readonly side: ChohanSide;
  readonly amount: number;
  readonly stake: MinigameStake;
  readonly character: string;
  readonly item: string;
  readonly now: number;
  readonly win: number;
  readonly lose: number;
}

/**
 * The room's chō-han table: the table drawn above, where the round stands and this browser's points,
 * and below it what can be done at this point of the round, the cup to shake, the bets and the seat's
 * own, the call and the sweep, or the throw and what each bet came to, then the throws before.
 *
 * A character's number is staked only once the seat has seen what it comes to either way and said
 * so. A seat that only watches sees all of it and does none of it.
 *
 * The scene may be played on too: each press of a side stacks the amount to bet once more on it, a
 * right click or a finger resting takes one step back, and a press of the cup shakes it or calls the
 * round where the buttons would. The bet being made stands see-through on its side until it is put
 * down. Spread over the panel, the scene takes the room of the bets and the throws before, and what is
 * left of the panel folds to three rows.
 */
@Component({
  selector: 'chohan-panel',
  templateUrl: './chohan-panel.component.html',
  imports: [
    TranslocoModule,
    FormsModule,
    NgTemplateOutlet,
    ChohanStageComponent,
    MinigameEnlargeButtonComponent,
    MinigameLookPickerComponent,
    MinigameStakeSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full overflow-y-auto' },
})
export class ChohanPanelComponent {
  private readonly chohan = inject(ChohanService);
  private readonly purse = inject(MinigamePurseService);
  private readonly stakes = inject(MinigameStakeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly view = inject(MinigameViewService);
  protected readonly looks = inject(MinigameLookService);
  protected readonly feed = inject(ChohanSceneFeedService);
  protected readonly stakeChoice = new MinigameStakeChoice();

  protected readonly sides: readonly ChohanSide[] = ['cho', 'han'];

  protected readonly phase = computed(() => this.chohan.phase());
  protected readonly dice = this.feed.dice;
  protected readonly pastThrows = computed(() => this.chohan.table()?.pastThrows ?? []);
  protected readonly mayPlay = computed(() => this.stakes.mayPlay());
  protected readonly mayShake = computed(() => this.chohan.mayShake());
  protected readonly mayCall = computed(() => this.chohan.mayCall());
  protected readonly points = this.purse.points;
  protected readonly mayRefill = computed(() => this.mayPlay() && this.points() < 1);
  protected readonly myBet = computed(() => this.chohan.myBet());
  /** Whether a bet may be made: a round is open and this seat may play. */
  protected readonly laying = computed(() => this.phase() === 'open' && this.mayPlay());
  /** Whether the scene is spread over the panel, the rest folded to three rows. */
  protected readonly enlarged = computed(() => this.view.isEnlarged('chohan'));

  /** The bets on the round, each with what it came to once the throw is shown. */
  protected readonly rows = computed<BetRow[]>(() => {
    const dice = this.dice();
    return this.chohan.bets().map(({ peerId, seat, mine, bet }) => ({
      peerId,
      seat: mine ? this.t('feature.chohan.you', { name: seat }) : seat,
      mine,
      side: bet.side,
      amount: bet.amount,
      stakeLabel: this.stakeChoice.shortLabelOf(bet.stake),
      outcome: outcomeOf(bet, dice),
    }));
  });

  /** Who put the cup down, named as the seat is, or as the dealer who left. */
  protected readonly dealerName = computed(() => {
    const dealer = this.chohan.dealer();
    if (!dealer) return this.t('feature.chohan.dealerGone');
    return dealer.isMine ? this.t('feature.chohan.you', { name: dealer.name }) : dealer.name;
  });

  /** The line saying where the round stands. */
  protected readonly status = computed(() => {
    switch (this.phase()) {
      case 'open':
        return this.t('feature.chohan.statusOpen', { dealer: this.dealerName(), count: this.rows().length });
      case 'shown':
        return this.t('feature.chohan.statusShown');
      default:
        return this.t('feature.chohan.statusIdle');
    }
  });

  /** The throw shown called out, as 四・六の丁, and who won by it. */
  protected readonly called = computed(() => {
    const dice = this.dice();
    if (!dice) return null;
    const side = sideOfDice(dice);
    const sideName = this.t(`feature.chohan.${side}`);
    const winners = winnersOf(this.chohan.bets(), dice);
    return {
      side,
      call: this.feed.callOf(dice),
      winners:
        winners > 0
          ? this.t('feature.chohan.winners', { side: sideName, count: winners })
          : this.t('feature.chohan.noWinners', { side: sideName }),
    };
  });

  /** What this seat's own bet came to on the throw shown, for beside its points; null before. */
  protected readonly myChange = computed(() => {
    const bet = this.myBet();
    const dice = this.dice();
    if (!bet || !dice || bet.stake.kind !== 'points') return null;
    const outcome = outcomeOf(bet, dice);
    return outcome && outcome.kind !== 'void' ? formatChange(outcome.payout) : null;
  });

  protected readonly side = signal<ChohanSide>('cho');
  protected readonly amount = signal(100);

  /** The round this seat has begun a bet on and not yet put it down, from when it stands on the scene. */
  private readonly drafting = signal<string | null>(null);
  /** The bet stacked up by pressing the sides of the scene, kept for the round it was stacked on. */
  private readonly stacked = signal<{ readonly round: string; readonly stack: ChohanStack } | null>(null);

  /** The bet stacked up on the round open, or null. */
  private readonly stack = computed(() => {
    const stacked = this.stacked();
    return stacked && stacked.round === this.feed.round() ? stacked.stack : null;
  });

  /** The bet being made and not yet put down, stood see-through on its side of the scene. */
  protected readonly sceneDraft = computed<ChohanSceneDraft | null>(() => {
    if (!this.laying() || this.drafting() !== this.feed.round()) return null;
    const side = this.side();
    const amount = this.amount();
    const bet = this.myBet();
    if (amount < 1 || (bet && bet.side === side && bet.amount === amount)) return null;
    return { side, amount, label: this.t('feature.minigame.scene.draft'), change: formatPoints(amount) };
  });

  /** What pressing a point of the scene does for this reader, the same as the form and the buttons would. */
  protected readonly describePoint = (point: ChohanScenePoint, touch: boolean): MinigameSceneHint | null => {
    if (point.kind === 'side') {
      if (!this.laying() || this.checking()) return null;
      const stack = this.stack();
      const step = stack && stackedAmount(stack) === this.amount() ? stack.step : this.amount();
      const key = touch ? 'feature.chohan.scene.stackTap' : 'feature.chohan.scene.stackClick';
      return {
        title: this.t('feature.chohan.scene.side', {
          side: this.t(`feature.chohan.${point.side}`),
          hint: this.t(point.side === 'cho' ? 'feature.chohan.choHint' : 'feature.chohan.hanHint'),
        }),
        aside: '1:1',
        hint: this.t(key, { points: formatPoints(step) }),
      };
    }
    if (this.phase() === 'open') {
      if (!this.mayCall() || this.rows().length < 1) return null;
      const dealerOnly = this.chohan.dealer()?.isMine ? this.t('feature.minigame.scene.dealerOnly') : undefined;
      return { title: this.t('feature.chohan.scene.open'), aside: dealerOnly, hint: '' };
    }
    if (!this.mayPlay() || !this.mayShake()) return null;
    return {
      title: this.t(this.phase() === 'shown' ? 'feature.chohan.shakeNext' : 'feature.chohan.shake'),
      hint: this.t('feature.minigame.scene.opens'),
    };
  };

  /** A character's number waiting on the seat's word before it is staked. */
  protected readonly checking = signal<StakeCheck | null>(null);
  /** Why the last thing pressed was not done, or null; a press of the scene may not stack past the stake. */
  protected readonly refused = signal<ChohanRefusal | 'overHeld' | null>(null);

  protected faceOf(face: number): string {
    return this.t(`feature.chohan.face_${face}`);
  }

  protected sideOf(dice: ChohanDice): ChohanSide {
    return sideOfDice(dice);
  }

  protected formatPoints(points: number): string {
    return formatPoints(points);
  }

  protected formatChange(change: number): string {
    return formatChange(change);
  }

  /** Spreads the scene over the panel, folding the rest to three rows, or puts it back. */
  protected setEnlarged(enlarged: boolean): void {
    this.view.setEnlarged('chohan', enlarged);
  }

  /** Does what a press of a point of the scene does: stacks the bet on a side, or shakes or calls at the cup. */
  protected pressPoint(point: ChohanScenePoint): void {
    if (!this.describePoint(point, false)) return;
    if (point.kind === 'side') this.stackOnSide(point.side);
    else if (this.phase() === 'open') this.call();
    else this.shake();
  }

  /** Takes one step of the bet stacked back off a side of the scene, and the bet being made with the last. */
  protected liftPoint(point: ChohanScenePoint): void {
    if (point.kind !== 'side' || !this.laying() || this.checking()) return;
    const before = this.stack();
    const after = stackOff(before, point.side, this.amount());
    if (after === before) return;
    if (!after) {
      this.dropDraft();
      return;
    }
    this.stacked.set({ round: this.feed.round(), stack: after });
    this.amount.set(stackedAmount(after));
  }

  /** Chooses a side with the form, beginning a bet. */
  protected chooseSide(side: ChohanSide): void {
    this.side.set(side);
    this.drafting.set(this.feed.round());
  }

  /** Sets the amount by hand, beginning a bet. */
  protected setAmount(amount: number): void {
    this.amount.set(amount);
    this.drafting.set(this.feed.round());
  }

  protected shake(): void {
    this.dropDraft();
    this.answer(this.chohan.shake());
  }

  protected call(): void {
    this.answer(this.chohan.call());
  }

  protected sweep(): void {
    this.answer(this.chohan.sweep());
  }

  protected withdraw(): void {
    this.settleDraft(this.chohan.withdraw());
  }

  protected refill(): void {
    this.purse.refill();
  }

  /** Sets the amount by what is held: everything, or more by a step, never past it. */
  protected raise(step: number | 'all'): void {
    const held = this.stakeChoice.chosen().held;
    const next = step === 'all' ? held : this.amount() + step;
    this.setAmount(Math.max(1, clampStake(next, held) || 1));
  }

  /** Puts the bet down, a character's number only once the seat has confirmed what it comes to. */
  protected bet(): void {
    const option = this.stakeChoice.chosen();
    const amount = clampStake(this.amount(), option.held);
    if (option.stake.kind === 'points') {
      this.settleDraft(this.chohan.bet(this.side(), amount, option.stake));
      return;
    }
    const resolved = this.stakes.resolveStake(option.stake);
    const names = this.stakes.stakeNames(option.stake);
    if (!resolved || !names) {
      this.refused.set('noItem');
      return;
    }
    if (amount < 1) {
      this.refused.set('noAmount');
      return;
    }
    const { value, upperBound } = resolved.item;
    this.refused.set(null);
    this.checking.set({
      side: this.side(),
      amount,
      stake: option.stake,
      character: names.character,
      item: names.item,
      now: value,
      win: stakeAfter(value, amount, upperBound),
      lose: stakeAfter(value, -amount, upperBound),
    });
  }

  protected confirmStake(): void {
    const check = this.checking();
    this.checking.set(null);
    if (check) this.settleDraft(this.chohan.bet(check.side, check.amount, check.stake));
  }

  /**
   * Stacks the bet once more on a side, as the amount to bet and the side chosen show it: one step more
   * on the side stacked, else a first step on the side pressed, never past what the stake holds.
   */
  private stackOnSide(side: ChohanSide): void {
    const stack = stackOn(this.stack(), side, this.amount());
    if (!stack) {
      this.refused.set('noAmount');
      return;
    }
    if (stackedAmount(stack) > this.stakeChoice.chosen().held) {
      this.refused.set('overHeld');
      return;
    }
    this.refused.set(null);
    this.stacked.set({ round: this.feed.round(), stack });
    this.side.set(side);
    this.amount.set(stackedAmount(stack));
    this.drafting.set(this.feed.round());
  }

  private dropDraft(): void {
    this.stacked.set(null);
    this.drafting.set(null);
  }

  /** Answers what was pressed, and once the bet is down or taken back, ends the bet being made. */
  private settleDraft(refusal: ChohanRefusal | null): void {
    this.answer(refusal);
    if (refusal === null) this.dropDraft();
  }

  private answer(refusal: ChohanRefusal | null): void {
    this.refused.set(refusal);
  }
}

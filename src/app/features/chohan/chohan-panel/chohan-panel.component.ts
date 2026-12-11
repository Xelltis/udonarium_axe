import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type ChohanRefusal, ChohanService } from '@axe/application/chohan/chohan.service';
import { ChohanLookService } from '@axe/application/chohan/chohan-look.service';
import { ChohanPurseService } from '@axe/application/chohan/chohan-purse.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { ChohanStake } from '@axe/domain/chohan/chohan-bet';
import { CHOHAN_LOOKS, type ChohanLook } from '@axe/domain/chohan/chohan-look';
import { type ChohanDice, type ChohanSide, clampStake, sideOfDice, stakeAfter } from '@axe/domain/chohan/chohan-rules';
import { ChohanStageComponent } from '@axe/features/chohan/chohan-stage/chohan-stage.component';
import {
  type ChohanOutcome,
  formatChange,
  formatPoints,
  outcomeOf,
  sideTotalsOf,
  winnersOf,
} from '@axe/features/chohan/chohan-view';
import { TranslocoModule } from '@jsverse/transloco';

/** What may be staked, as the list of stakes offers it. */
interface StakeOption {
  /** Tells the option apart: `points`, or the character and the item, as JSON. */
  readonly key: string;
  readonly stake: ChohanStake;
  readonly label: string;
  /** What the stake holds now, the most that may be bet out of it. */
  readonly held: number;
}

/** The characters whose numbers may be staked, each with its numbers, as the list of stakes groups them. */
interface StakeGroup {
  readonly name: string;
  readonly options: readonly StakeOption[];
}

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
  readonly stake: ChohanStake;
  readonly character: string;
  readonly item: string;
  readonly now: number;
  readonly win: number;
  readonly lose: number;
}

const POINTS_KEY = 'points';

/**
 * The room's chō-han table: the table drawn above, where the round stands and this browser's points,
 * and below it what can be done at this point of the round, the cup to shake, the bets and the seat's
 * own, the call and the sweep, or the throw and what each bet came to, then the throws before.
 *
 * A character's number is staked only once the seat has seen what it comes to either way and said
 * so. A seat that only watches sees all of it and does none of it.
 */
@Component({
  selector: 'chohan-panel',
  templateUrl: './chohan-panel.component.html',
  imports: [TranslocoModule, FormsModule, NgTemplateOutlet, ChohanStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full overflow-y-auto' },
})
export class ChohanPanelComponent {
  private readonly chohan = inject(ChohanService);
  private readonly purse = inject(ChohanPurseService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly looks = inject(ChohanLookService);

  protected readonly allLooks = CHOHAN_LOOKS;
  protected readonly sides: readonly ChohanSide[] = ['cho', 'han'];

  protected readonly phase = computed(() => this.chohan.phase());
  protected readonly dice = computed(() => this.chohan.table()?.shownDice ?? null);
  protected readonly pastThrows = computed(() => this.chohan.table()?.pastThrows ?? []);
  protected readonly mayPlay = computed(() => this.chohan.mayPlay());
  protected readonly mayShake = computed(() => this.chohan.mayShake());
  protected readonly mayCall = computed(() => this.chohan.mayCall());
  protected readonly points = this.purse.points;
  protected readonly mayRefill = computed(() => this.mayPlay() && this.points() < 1);
  protected readonly myBet = computed(() => this.chohan.myBet());

  /** The bets on the round, each with what it came to once the throw is shown. */
  protected readonly rows = computed<BetRow[]>(() => {
    const dice = this.dice();
    return this.chohan.bets().map(({ peerId, seat, mine, bet }) => ({
      peerId,
      seat: mine ? this.t('feature.chohan.you', { name: seat }) : seat,
      mine,
      side: bet.side,
      amount: bet.amount,
      stakeLabel: this.stakeLabelOf(bet.stake),
      outcome: outcomeOf(bet, dice),
    }));
  });

  protected readonly totals = computed(() => sideTotalsOf(this.chohan.bets()));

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
      call: this.throwCall(dice),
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

  /**
   * The characters' numbers this seat may stake, by character: its own, whose names it knows, and
   * every one for the game master, who sees every name.
   */
  protected readonly stakeGroups = computed<StakeGroup[]>(() =>
    this.chohan.stakeChoices().map(({ character, items }) => ({
      name: character.name,
      options: items.map((item) => {
        const stake: ChohanStake = { kind: 'item', character: character.identifier, item: item.element.identifier };
        return {
          key: JSON.stringify([character.identifier, item.element.identifier]),
          stake,
          label: this.t('feature.chohan.stakeItem', { item: item.element.name, value: formatPoints(item.value) }),
          held: item.value,
        };
      }),
    }))
  );

  protected readonly pointsOption = computed<StakeOption>(() => ({
    key: POINTS_KEY,
    stake: { kind: 'points' },
    label: this.t('feature.chohan.stakePoints', { points: formatPoints(this.points()) }),
    held: this.points(),
  }));

  protected readonly side = signal<ChohanSide>('cho');
  protected readonly stakeKey = signal(POINTS_KEY);
  protected readonly amount = signal(100);

  /** The stake chosen, the points where what was chosen is no longer offered. */
  protected readonly chosenStake = computed<StakeOption>(() => {
    const key = this.stakeKey();
    if (key !== POINTS_KEY) {
      for (const group of this.stakeGroups()) {
        const found = group.options.find((option) => option.key === key);
        if (found) return found;
      }
    }
    return this.pointsOption();
  });

  /** A character's number waiting on the seat's word before it is staked. */
  protected readonly checking = signal<StakeCheck | null>(null);
  /** Why the last thing pressed was not done, or null. */
  protected readonly refused = signal<ChohanRefusal | null>(null);
  protected readonly pickingLook = signal(false);

  protected lookName(look: ChohanLook): string {
    return this.t(`feature.chohan.looks.${look}`);
  }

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

  protected shake(): void {
    this.answer(this.chohan.shake());
  }

  protected call(): void {
    this.answer(this.chohan.call());
  }

  protected sweep(): void {
    this.answer(this.chohan.sweep());
  }

  protected withdraw(): void {
    this.answer(this.chohan.withdraw());
  }

  protected refill(): void {
    this.purse.refill();
  }

  /** Sets the amount by what is held: everything, or more by a step, never past it. */
  protected raise(step: number | 'all'): void {
    const held = this.chosenStake().held;
    const next = step === 'all' ? held : this.amount() + step;
    this.amount.set(Math.max(1, clampStake(next, held) || 1));
  }

  /** Puts the bet down, a character's number only once the seat has confirmed what it comes to. */
  protected bet(): void {
    const option = this.chosenStake();
    const amount = clampStake(this.amount(), option.held);
    if (option.stake.kind === 'points') {
      this.answer(this.chohan.bet(this.side(), amount, option.stake));
      return;
    }
    const resolved = this.chohan.resolveStake(option.stake);
    const names = this.chohan.stakeNames(option.stake);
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
    if (check) this.answer(this.chohan.bet(check.side, check.amount, check.stake));
  }

  protected chooseLook(look: ChohanLook | null): void {
    this.looks.choose(look);
    this.pickingLook.set(false);
  }

  protected setRoomLook(): void {
    this.looks.chooseForRoom(this.looks.look());
    this.pickingLook.set(false);
  }

  private answer(refusal: ChohanRefusal | null): void {
    this.refused.set(refusal);
  }

  private throwCall(dice: ChohanDice): string {
    return this.t('feature.chohan.throwCall', {
      a: this.faceOf(dice[0]),
      b: this.faceOf(dice[1]),
      side: this.t(`feature.chohan.${sideOfDice(dice)}`),
    });
  }

  private stakeLabelOf(stake: ChohanStake): string {
    if (stake.kind === 'points') return this.t('feature.chohan.stakePointsShort');
    const names = this.chohan.stakeNames(stake);
    return names ? this.t('feature.chohan.stakeItemShort', names) : this.t('feature.chohan.stakeGone');
  }
}

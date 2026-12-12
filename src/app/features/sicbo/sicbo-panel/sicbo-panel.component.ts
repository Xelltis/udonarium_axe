import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { MinigameStakeService } from '@axe/application/minigame/minigame-stake.service';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { type SicboRefusal, SicboService } from '@axe/application/sicbo/sicbo.service';
import type { MinigameStake } from '@axe/domain/minigame/minigame-stake';
import { stakeAfter } from '@axe/domain/minigame/minigame-stake';
import { payoutRangeOf, type SicboChip, stakedOf } from '@axe/domain/sicbo/sicbo-bet';
import type { SicboDice, SicboSpot } from '@axe/domain/sicbo/sicbo-rules';
import { draftChipsOf, laid, lifted, sameChips, type SicboDraft, undone } from '@axe/features/sicbo/sicbo-draft';
import { SicboStageComponent } from '@axe/features/sicbo/sicbo-stage/sicbo-stage.component';
import {
  callOf,
  facesOf,
  laidTotalOf,
  othersOnSpots,
  outcomeOf,
  rateLabelOf,
  SICBO_BOARD,
  type SicboOutcome,
  wonSpotsOf,
} from '@axe/features/sicbo/sicbo-view';
import type { SicboSceneDraft, SicboScenePoint } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { MinigameDieComponent } from '@axe/ui/minigame/minigame-die/minigame-die.component';
import { MinigameEnlargeButtonComponent } from '@axe/ui/minigame/minigame-enlarge-button/minigame-enlarge-button.component';
import { MinigameLookPickerComponent } from '@axe/ui/minigame/minigame-look-picker/minigame-look-picker.component';
import { formatChange, formatPoints } from '@axe/ui/minigame/minigame-points';
import type { MinigameSceneHint } from '@axe/ui/minigame/minigame-scene-pointer';
import { MinigameStakeChoice } from '@axe/ui/minigame/minigame-stake-choice';
import { MinigameStakeSelectComponent } from '@axe/ui/minigame/minigame-stake-select/minigame-stake-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How wide a panel stands while it shows sic bo, whose board needs the room: wide enough for the scene
 * to stand beside the board, which it does from 720 pixels of the panel's body on, with the smallest
 * spots of the board wide enough to press easily.
 */
export const SICBO_PANEL_WIDTH = 1000;

/** The chips a seat lays one at a time, in points. */
const CHIP_VALUES = [10, 50, 100, 500] as const;
/** How long a finger rests on a spot before a chip is taken off it, in milliseconds. */
const LONG_PRESS_MS = 500;

/** A bet on the round as the panel lists it. */
interface BetRow {
  readonly peerId: string;
  readonly seat: string;
  readonly mine: boolean;
  readonly staked: number;
  readonly spots: number;
  readonly stakeLabel: string;
  readonly outcome: SicboOutcome | null;
}

/** A character's number about to be staked, with the most and the least it can come to, for the seat to confirm. */
interface StakeCheck {
  readonly chips: readonly SicboChip[];
  readonly stake: MinigameStake;
  readonly character: string;
  readonly item: string;
  readonly amount: number;
  readonly now: number;
  readonly best: number;
  readonly worst: number;
  readonly bestDice: SicboDice | null;
}

/** What a spot of the board shows: the seat's chips put down and laid out, and the others' on it. */
interface SpotMarks {
  readonly mine: number;
  readonly draft: number;
  readonly others: number;
}

/** A spot whose chips laid out differ from those put down, and by how much. */
interface DraftChange {
  readonly spot: SicboSpot;
  readonly change: number;
}

/**
 * The room's sic bo table: the table drawn above with where the round stands and this browser's
 * points, the seats betting and what they have down, then the board of the 52 spots with what this
 * seat and the others have on each, the throws before, and a band kept at the foot with the chips to
 * lay, the total, and the buttons to put the bet down and to call the round. Once the throw is shown,
 * what it came to for this seat spot by spot and for every other seat, with the spots it won lit.
 *
 * Chips are laid on the board and put down all at once; a character's number is staked only once the
 * seat has seen the most and the least it can come to over every throw and said so. A seat that only
 * watches sees all of it and does none of it. Wider than 720, the table and the throws before stand
 * on the left and the board on the right.
 *
 * The scene may be played on as the board is: a press of a spot lays the chip chosen and a right click
 * or a finger resting takes one off, and a press of the dish shakes it or calls the round where the
 * buttons would. Spread over the panel, the scene stands in for the board, folded to one strip.
 */
@Component({
  selector: 'sicbo-panel',
  templateUrl: './sicbo-panel.component.html',
  imports: [
    TranslocoModule,
    NgTemplateOutlet,
    SicboStageComponent,
    MinigameDieComponent,
    MinigameEnlargeButtonComponent,
    MinigameLookPickerComponent,
    MinigameStakeSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: '@container block h-full overflow-y-auto' },
})
export class SicboPanelComponent {
  private readonly sicbo = inject(SicboService);
  private readonly purse = inject(MinigamePurseService);
  private readonly stakes = inject(MinigameStakeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly view = inject(MinigameViewService);
  protected readonly looks = inject(MinigameLookService);
  protected readonly stakeChoice = new MinigameStakeChoice();

  protected readonly board = SICBO_BOARD;
  protected readonly chipValues = CHIP_VALUES;

  protected readonly phase = computed(() => this.sicbo.phase());
  protected readonly round = computed(() => this.sicbo.table()?.round ?? '');
  protected readonly dice = computed(() => this.sicbo.table()?.shownDice ?? null);
  protected readonly pastThrows = computed(() => this.sicbo.table()?.pastThrows ?? []);
  protected readonly mayPlay = computed(() => this.sicbo.mayPlay());
  protected readonly mayShake = computed(() => this.sicbo.mayShake());
  protected readonly mayCall = computed(() => this.sicbo.mayCall());
  protected readonly points = this.purse.points;
  protected readonly mayRefill = computed(() => this.mayPlay() && this.points() < 1);
  protected readonly myBet = computed(() => this.sicbo.myBet());
  protected readonly previousChips = computed(() => this.sicbo.previousChips());
  /** Whether the board takes chips: a round is open and this seat may play. */
  protected readonly laying = computed(() => this.phase() === 'open' && this.mayPlay());
  /** Whether the scene is spread over the panel, the board folded to one strip. */
  protected readonly enlarged = computed(() => this.view.isEnlarged('sicbo'));

  /** The bets on the round, each with what it came to once the throw is shown. */
  protected readonly rows = computed<BetRow[]>(() => {
    const dice = this.dice();
    return this.sicbo.bets().map(({ peerId, seat, mine, bet }) => ({
      peerId,
      seat: mine ? this.t('feature.sicbo.you', { name: seat }) : seat,
      mine,
      staked: stakedOf(bet.chips),
      spots: bet.chips.length,
      stakeLabel: this.stakeChoice.shortLabelOf(bet.stake),
      outcome: outcomeOf(bet, dice),
    }));
  });

  /** Who put the bowl down, named as the seat is, or as the dealer who left. */
  protected readonly dealerName = computed(() => {
    const dealer = this.sicbo.dealer();
    if (!dealer) return this.t('feature.sicbo.dealerGone');
    return dealer.isMine ? this.t('feature.sicbo.you', { name: dealer.name }) : dealer.name;
  });

  /** The line saying where the round stands. */
  protected readonly status = computed(() => {
    switch (this.phase()) {
      case 'open':
        return this.t('feature.sicbo.statusOpen', { dealer: this.dealerName(), count: this.rows().length });
      case 'shown':
        return this.t('feature.sicbo.statusShown');
      default:
        return this.t('feature.sicbo.statusIdle');
    }
  });

  /** The throw shown called out, or null before. */
  protected readonly called = computed(() => {
    const dice = this.dice();
    return dice ? { dice, ...callOf(dice) } : null;
  });

  /** The spots the throw shown won, none before. */
  protected readonly wonSpots = computed<ReadonlySet<SicboSpot>>(() => {
    const dice = this.dice();
    return dice ? wonSpotsOf(dice) : new Set();
  });

  /** What this seat's own bet came to on the throw shown, or null before or where it has none. */
  protected readonly myOutcome = computed(() => {
    const bet = this.myBet();
    return bet ? outcomeOf(bet, this.dice()) : null;
  });

  /** What this seat's own bet did to its points, for beside them; null before or where it staked no points. */
  protected readonly myChange = computed(() => {
    const outcome = this.myOutcome();
    if (!outcome || outcome.kind === 'void' || this.myBet()?.stake.kind !== 'points') return null;
    return formatChange(outcome.payout);
  });

  /** The chips this seat is laying out, kept for the round they were laid on. */
  private readonly drafted = signal<{ readonly round: string; readonly draft: SicboDraft } | null>(null);

  /** The chips laid out on the round open, or null where the seat has laid none since it put its bet down. */
  protected readonly draft = computed<SicboDraft | null>(() => {
    const drafted = this.drafted();
    return drafted && drafted.round === this.round() ? drafted.draft : null;
  });

  /** The chips the board shows as this seat's: those laid out, or else those put down. */
  protected readonly draftChips = computed<SicboChip[]>(() => {
    const draft = this.draft();
    return draft ? draftChipsOf(draft) : [...(this.myBet()?.chips ?? [])];
  });

  /** Whether what is laid out differs from what is put down, so that there is something to put down. */
  protected readonly changed = computed(() => !sameChips(this.draftChips(), this.myBet()?.chips ?? []));

  protected readonly total = computed(() => stakedOf(this.draftChips()));
  protected readonly remaining = computed(() => this.stakeChoice.chosen().held - this.total());

  /** What each spot shows, by spot. */
  protected readonly marks = computed<ReadonlyMap<SicboSpot, SpotMarks>>(() => {
    const marks = new Map<SicboSpot, SpotMarks>();
    const mark = (spot: SicboSpot): SpotMarks => marks.get(spot) ?? { mine: 0, draft: 0, others: 0 };
    for (const chip of this.myBet()?.chips ?? []) marks.set(chip.spot, { ...mark(chip.spot), mine: chip.amount });
    for (const chip of this.draftChips()) marks.set(chip.spot, { ...mark(chip.spot), draft: chip.amount });
    for (const [spot, others] of othersOnSpots(this.sicbo.bets())) marks.set(spot, { ...mark(spot), others });
    return marks;
  });

  /** The spots whose chips laid out differ from those put down, in the order of the board. */
  protected readonly draftChanges = computed<DraftChange[]>(() => {
    const changes: DraftChange[] = [];
    for (const section of this.board) {
      for (const spot of section.spots) {
        const mark = this.marksOf(spot);
        if (mark.draft !== mark.mine) changes.push({ spot, change: mark.draft - mark.mine });
      }
    }
    return changes;
  });

  /** What is laid out and not yet put down, stood see-through on the scene's spots. */
  protected readonly sceneDrafts = computed<SicboSceneDraft[]>(() => {
    if (!this.laying()) return [];
    const label = this.t('feature.minigame.scene.draft');
    return this.draftChanges().map(({ spot, change }) => ({
      spot,
      amount: Math.abs(change),
      label,
      change: formatChange(change),
    }));
  });

  /** What the strip the board folds to says of the chips: what is laid out and not yet put down, else what is down. */
  protected readonly draftSummary = computed(() => {
    const changes = this.draftChanges();
    if (changes.length === 1) {
      const [{ spot, change }] = changes;
      return this.t('feature.sicbo.strip.draftOne', { spot: this.spotName(spot), change: formatChange(change) });
    }
    if (changes.length > 1) {
      const change = changes.reduce((sum, each) => sum + each.change, 0);
      return this.t('feature.sicbo.strip.draftMany', { count: changes.length, change: formatChange(change) });
    }
    const bet = this.myBet();
    if (!bet) return '';
    return this.t('feature.sicbo.strip.bet', { count: bet.chips.length, points: formatPoints(stakedOf(bet.chips)) });
  });

  /** What pressing a point of the scene does for this reader, the same as the board and the buttons would. */
  protected readonly describePoint = (point: SicboScenePoint, touch: boolean): MinigameSceneHint | null => {
    if (point.kind === 'spot') {
      if (!this.laying()) return null;
      const key = touch ? 'feature.sicbo.scene.layTap' : 'feature.sicbo.scene.layClick';
      return {
        title: this.spotName(point.spot),
        aside: this.rateOf(point.spot),
        hint: this.t(key, { points: formatPoints(this.chip()) }),
      };
    }
    if (this.phase() === 'open') {
      if (!this.mayCall() || this.rows().length < 1) return null;
      const dealerOnly = this.sicbo.dealer()?.isMine ? this.t('feature.minigame.scene.dealerOnly') : undefined;
      return { title: this.t('feature.sicbo.scene.open'), aside: dealerOnly, hint: '' };
    }
    if (!this.mayPlay() || !this.mayShake()) return null;
    return {
      title: this.t(this.phase() === 'shown' ? 'feature.sicbo.shakeNext' : 'feature.sicbo.shake'),
      hint: this.t('feature.minigame.scene.opens'),
    };
  };

  /** The chip laid with each press of a spot. */
  protected readonly chip = signal<number>(50);
  /** A character's number waiting on the seat's word before it is staked. */
  protected readonly checking = signal<StakeCheck | null>(null);
  /** Why the last thing pressed was not done, or null. */
  protected readonly refused = signal<SicboRefusal | null>(null);

  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set once a long press has taken a chip off, so the press that ends it lays none. */
  private liftedByPress = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pressEnd());
  }

  protected formatPoints(points: number): string {
    return formatPoints(points);
  }

  protected formatChange(change: number): string {
    return formatChange(change);
  }

  protected marksOf(spot: SicboSpot): SpotMarks {
    return this.marks().get(spot) ?? { mine: 0, draft: 0, others: 0 };
  }

  protected facesOf(spot: SicboSpot): number[] {
    return facesOf(spot);
  }

  protected totalOf(spot: SicboSpot): number | null {
    return laidTotalOf(spot);
  }

  protected rateOf(spot: SicboSpot): string {
    return rateLabelOf(spot);
  }

  /** A spot named in words, as 4〜10の小, 合計14 or 3と5の組. */
  protected spotName(spot: SicboSpot): string {
    const faces = facesOf(spot);
    switch (spot) {
      case 'small':
      case 'big':
      case 'odd':
      case 'even':
      case 'anyTriple':
        return this.t(`feature.sicbo.spot.${spot}`);
    }
    if (spot.startsWith('total-')) return this.t('feature.sicbo.spot.total', { total: laidTotalOf(spot) });
    if (spot.startsWith('triple-')) return this.t('feature.sicbo.spot.triple', { face: faces[0] });
    if (spot.startsWith('double-')) return this.t('feature.sicbo.spot.double', { face: faces[0] });
    if (spot.startsWith('combo-')) return this.t('feature.sicbo.spot.combo', { a: faces[0], b: faces[1] });
    return this.t('feature.sicbo.spot.single', { face: faces[0] });
  }

  /** A seat's chips and what each came to, on one line. */
  protected breakdownOf(outcome: SicboOutcome): string {
    if (outcome.kind === 'void') return '';
    return outcome.chips.map((chip) => `${this.spotName(chip.spot)} ${formatChange(chip.payout)}`).join('・');
  }

  /** A throw before called short, as the list of throws marks it: big, small or a triple. */
  protected historyCallOf(dice: SicboDice): 'big' | 'small' | 'triple' {
    return callOf(dice).size;
  }

  protected callName(size: 'big' | 'small' | 'triple'): string {
    return this.t(`feature.sicbo.callName.${size}`);
  }

  /** Spreads the scene over the panel, folding the board to one strip, or puts it back. */
  protected setEnlarged(enlarged: boolean): void {
    this.view.setEnlarged('sicbo', enlarged);
  }

  /** Does what a press of a point of the scene does: lays a chip on a spot, or shakes or calls at the dish. */
  protected pressPoint(point: SicboScenePoint): void {
    if (!this.describePoint(point, false)) return;
    if (point.kind === 'spot') this.layChip(point.spot);
    else if (this.phase() === 'open') this.call();
    else this.shake();
  }

  /** Takes a chip off a spot of the scene, as a right click on the board does. */
  protected liftPoint(point: SicboScenePoint): void {
    if (point.kind !== 'spot' || !this.laying()) return;
    this.redraft((draft) => lifted(draft, point.spot, this.chip()));
  }

  /** Lays the chip chosen on a spot of the board, unless the press ends a finger's resting that took one off. */
  protected lay(spot: SicboSpot): void {
    if (this.liftedByPress) {
      this.liftedByPress = false;
      return;
    }
    this.layChip(spot);
  }

  /** Lays the chip chosen on a spot, no more than the stake has left. */
  private layChip(spot: SicboSpot): void {
    if (!this.laying()) return;
    const amount = Math.min(this.chip(), this.remaining());
    if (amount < 1) {
      this.refused.set('overHeld');
      return;
    }
    this.refused.set(null);
    this.redraft((draft) => laid(draft, spot, amount));
  }

  /** Takes as many points as the chip chosen off a spot, with a right click. */
  protected lift(spot: SicboSpot, event: Event): void {
    event.preventDefault();
    if (!this.laying()) return;
    this.redraft((draft) => lifted(draft, spot, this.chip()));
  }

  /** Starts counting a finger resting on a spot, which takes a chip off it once long enough. */
  protected pressStart(spot: SicboSpot, event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    this.pressEnd();
    this.pressTimer = setTimeout(() => {
      this.pressTimer = null;
      this.liftedByPress = true;
      if (this.laying()) this.redraft((draft) => lifted(draft, spot, this.chip()));
    }, LONG_PRESS_MS);
  }

  protected pressEnd(): void {
    if (this.pressTimer !== null) clearTimeout(this.pressTimer);
    this.pressTimer = null;
  }

  protected undo(): void {
    this.redraft(undone);
  }

  protected clear(): void {
    this.redraft(() => []);
  }

  /** Lays out again the chips put down on the round before. */
  protected repeat(): void {
    const chips = this.previousChips();
    this.redraft(() => [...chips]);
  }

  protected shake(): void {
    this.drafted.set(null);
    this.answer(this.sicbo.shake());
  }

  protected call(): void {
    this.answer(this.sicbo.call());
  }

  protected sweep(): void {
    this.answer(this.sicbo.sweep());
  }

  protected refill(): void {
    this.purse.refill();
  }

  /**
   * Puts the chips laid out down, or takes the bet back where every chip has been taken off; a
   * character's number only once the seat has seen what it can come to and said so.
   */
  protected bet(): void {
    const chips = this.draftChips();
    if (chips.length < 1) {
      this.settleDraft(this.sicbo.withdraw());
      return;
    }
    const option = this.stakeChoice.chosen();
    if (option.stake.kind === 'points') {
      this.settleDraft(this.sicbo.bet(chips, option.stake));
      return;
    }
    const resolved = this.stakes.resolveStake(option.stake);
    const names = this.stakes.stakeNames(option.stake);
    if (!resolved || !names) {
      this.refused.set('noItem');
      return;
    }
    const amount = stakedOf(chips);
    if (amount > option.held) {
      this.refused.set('overHeld');
      return;
    }
    const { value, upperBound } = resolved.item;
    const range = payoutRangeOf(chips);
    this.refused.set(null);
    this.checking.set({
      chips,
      stake: option.stake,
      character: names.character,
      item: names.item,
      amount,
      now: value,
      best: stakeAfter(value, range.best, upperBound),
      worst: stakeAfter(value, range.worst, upperBound),
      bestDice: range.bestDice,
    });
  }

  protected confirmStake(): void {
    const check = this.checking();
    this.checking.set(null);
    if (check) this.settleDraft(this.sicbo.bet(check.chips, check.stake));
  }

  private redraft(change: (draft: SicboDraft) => SicboDraft): void {
    const from = this.draft() ?? this.myBet()?.chips ?? [];
    this.drafted.set({ round: this.round(), draft: change(from) });
  }

  /** Answers what was pressed, and once the bet is down shows it as put down rather than laid out. */
  private settleDraft(refusal: SicboRefusal | null): void {
    this.answer(refusal);
    if (refusal === null) this.drafted.set(null);
  }

  private answer(refusal: SicboRefusal | null): void {
    this.refused.set(refusal);
  }
}

import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FightAskService } from '@axe/application/adventure/fight-ask.service';
import { THING_WORDS, thingName } from '@axe/application/adventure/thing-names';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PASS } from '@axe/domain/rules5e/asking';
import { AskPlacesService } from '@axe/features/dungeon-run/ask-band/ask-places.service';
import {
  type AskSaid,
  askSaid,
  type OptionSaid,
  optionSaid,
  placeSaid,
} from '@axe/features/dungeon-run/ask-band/ask-words';
import { formLine } from '@axe/features/dungeon-run/turn-hand-band/form-words';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** Somebody who is asked something, as it is laid out here. */
interface AskShown {
  readonly key: string;
  /** What they are called, or nothing where this reader is not to know of them. */
  readonly name: string;
  readonly said: AskSaid;
  readonly options: readonly OptionSaid[];
  /** The shapes there are to pick one of out of a list, each by its answer, with what it is good for. */
  readonly forms: readonly { readonly id: string; readonly said: string }[];
  /** Whether what they may do is to go to places on the board, which may be pressed there too. */
  readonly isOfPlaces: boolean;
  /** Whether those are lines across it, the first press on which only shows them. */
  readonly isOfLines: boolean;
}

/**
 * The band that asks somebody what they do in the middle of something, in a fight or outside one, standing over the
 * band their turns are played from: what happened, what they may do about it, and letting it be. It is put to the seat
 * that plays them; everybody else is told whom the adventure waits for, and whoever leads may answer in their stead.
 *
 * It takes the focus as it comes up, unless the reader is on something else, for the tab key to go to the answers.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ask-band',
  templateUrl: './ask-band.component.html',
  host: { class: 'contents' },
  providers: [AskPlacesService],
  imports: [FormsModule, TableToolDirective, TranslocoModule],
})
export class AskBandComponent {
  private readonly asks = inject(FightAskService);
  private readonly places = inject(AskPlacesService);
  private readonly vision = inject(VisionService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly pass = PASS;
  protected readonly isSent = this.asks.isSent;

  /** The ask this reader answers in the stead of somebody who is here to answer it, by its key. */
  private readonly takenOver = signal<string | null>(null);
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  /** Whom the fight waits for. */
  protected readonly waitsFor = computed<string | null>(() => {
    const now = this.asks.now();
    return now && (this.vision.mayBeNamed(now.piece) ? now.piece.name : '');
  });

  /** Whether this reader may answer for somebody who is here to answer it, and has not said that it does. */
  protected readonly mayTakeOver = computed(() => {
    const now = this.asks.now();
    return now !== null && now.mayAnswer && now.isAnothers && this.takenOver() !== now.ask.asked.key;
  });

  /** What this reader is asked; null where nobody asks it anything. */
  protected readonly asked = computed<AskShown | null>(() => {
    const now = this.asks.now();
    if (!now?.mayAnswer || this.mayTakeOver()) return null;
    const { words, pieceOf } = now;
    const { key, about, options } = now.ask.asked;
    const nameOf = (mark: string): string => {
      const piece = pieceOf(mark);
      const say = (key: string, params: Record<string, unknown>): string => this.t(`${THING_WORDS}.${key}`, params);
      const thing = piece ? undefined : thingName(mark, { words, nameOf, say });
      if (thing) return thing;
      return piece && this.vision.mayBeNamed(piece) ? piece.name : this.t('feature.dungeonRun.ask.unseen');
    };
    const told = this.places.told();
    const say = (word: string, params?: Record<string, number | string>): string =>
      this.t(`feature.dungeonRun.hand.${word}`, params);
    const hp = now.board.battle.spellOf(about.name ?? '')?.shape?.temp === 'form' ? 'temp' : 'own';
    return {
      key,
      name: this.waitsFor() ?? '',
      said: askSaid(about, words, nameOf, this.t),
      options: [
        ...told.map((one, nth) => placeSaid(one, nth + 1, this.t)),
        ...options
          .filter(({ cell, form }) => cell === undefined && form === undefined)
          .map((one) => optionSaid(one, words, nameOf, this.t)),
      ],
      forms: options.flatMap(({ id, form: of }) => {
        const form = of === undefined ? undefined : now.board.battle.bestiary?.of({ id: of });
        return form ? [{ id, said: formLine(form, hp, words, say) }] : [];
      }),
      isOfPlaces: told.length > 0,
      isOfLines: this.places.lines().length > 0,
    };
  });

  /** The shape picked out of the list, the first of it till another is. */
  protected readonly pickedForm = linkedSignal<AskShown | null, string>({
    source: this.asked,
    computation: (ask, was) => (was && was.source?.key === ask?.key ? was.value : (ask?.forms[0]?.id ?? '')),
  });

  constructor() {
    const key = computed(() => this.asked()?.key ?? null);
    effect(() => {
      const isPut = key() !== null;
      untracked(() => this.places.put(isPut));
    });
    afterRenderEffect(() => {
      const box = this.box()?.nativeElement;
      if (key() !== null && box && box.ownerDocument.activeElement === box.ownerDocument.body)
        box.focus({ preventScroll: true });
    });
  }

  protected answer(pick: string, event: Event): void {
    event.stopPropagation();
    this.asks.answer(pick);
  }

  protected takeOver(event: Event): void {
    event.stopPropagation();
    this.takenOver.set(this.asks.now()?.ask.asked.key ?? null);
  }
}

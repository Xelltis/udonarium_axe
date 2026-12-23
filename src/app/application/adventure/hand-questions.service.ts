import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { type Asked, LONGEST_QUESTION, mayAsk, type Question } from '@axe/domain/rules5e/telling';

/** One question a spell knows how to answer, and whether it is among those to be asked. */
export interface QuestionChosen {
  readonly question: Question;
  readonly isOn: boolean;
}

/** Nothing asked yet. */
const NOTHING: Asked = { of: [], words: [] };

/**
 * What a hand asks of a spell it has taken up that answers questions, before that is cast: some of those the spell
 * knows how to answer, and where it takes them, others in words, which whoever runs the adventure answers. What is
 * chosen stays as the same spell is cast otherwise, and is gone once another is taken up.
 */
@Injectable({ providedIn: 'root' })
export class HandQuestionsService {
  private readonly hand = inject(HandTurnService);

  private readonly armed = computed(() => {
    const armed = this.hand.armed();
    if (!armed?.asking || (this.hand.isPoising() && armed.asking.of.length > 0)) return null;
    return { of: armed.name, asking: armed.asking };
  });

  /**
   * What is written or chosen, where it is no question but said with a spell as it is pointed at somebody or somewhere:
   * what they are to do, what is to end it, or what sets it off.
   */
  readonly says = computed(() => this.armed()?.asking.says ?? null);

  /** Whether questions are being chosen. */
  readonly isAsking = computed(() => this.armed() !== null);
  /** How many it answers at the most. */
  readonly most = computed(() => this.armed()?.asking.most ?? 0);
  /** Whether it takes questions in words. */
  readonly takesWords = computed(() => this.armed()?.asking.words === true);

  private readonly asked = linkedSignal<string | null, Asked>({
    source: computed(() => {
      const armed = this.armed();
      return armed && [this.hand.turn()?.current.mark, armed.of].join('/');
    }),
    computation: () => NOTHING,
  });

  /** The questions it knows how to answer, each with whether it is to be asked. */
  readonly questions = computed<readonly QuestionChosen[]>(() => {
    const { of } = this.asked();
    return (this.armed()?.asking.of ?? []).map((question) => ({ question, isOn: of.includes(question) }));
  });
  /** The questions in words so far, in the order they were written. */
  readonly words = computed(() => this.asked().words);
  readonly count = computed(() => this.asked().of.length + this.asked().words.length);
  /** Whether as many are to be asked as it answers. */
  readonly isFull = computed(() => this.count() >= this.most());
  /** Whether no more may be chosen without one chosen being given up first: where but one is, another takes its place. */
  readonly isShut = computed(() => this.isFull() && this.most() > 1);

  /** Whether it may be cast with what is to be asked now. */
  readonly isReady = computed(() => {
    const armed = this.armed();
    return armed !== null && mayAsk(armed.asking, this.asked());
  });

  /**
   * Has a question be asked, or no more; one more than it answers is not taken, but where it answers one alone, for
   * which it is asked in place of that.
   */
  toggle(question: Question): void {
    const { of, words } = this.asked();
    if (of.includes(question)) this.asked.set({ of: of.filter((one) => one !== question), words });
    else if (this.most() === 1) this.asked.set({ of: [question], words: [] });
    else if (!this.isFull()) this.asked.set({ of: [...of, question], words });
    this.pass();
  }

  /** Adds a question in words, and answers whether it was taken: not where it is empty, or one more than it answers. */
  write(question: string): boolean {
    const said = question.trim().slice(0, LONGEST_QUESTION);
    if (said === '' || !this.takesWords() || this.isFull()) return false;
    this.asked.update(({ of, words }) => ({ of, words: [...words, said] }));
    this.pass();
    return true;
  }

  /** Takes a question in words back, by its place among them. */
  strike(nth: number): void {
    this.asked.update(({ of, words }) => ({ of, words: words.filter((_, at) => at !== nth) }));
    this.pass();
  }

  /** Has what is written or chosen go with the spell as it is pointed at somebody, where that is how it is cast. */
  private pass(): void {
    if (this.says()) this.hand.sayWithIt(this.count() > 0 ? this.asked() : null);
  }

  /** Casts the spell with what is to be asked of it. */
  ask(): void {
    if (this.isReady()) this.hand.putQuestions(this.asked());
  }
}

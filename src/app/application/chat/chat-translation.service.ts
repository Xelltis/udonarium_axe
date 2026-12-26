import { computed, DestroyRef, inject, Injectable, type Signal, signal } from '@angular/core';
import { BROWSER_TRANSLATOR } from '@axe/application/chat/browser-translator.token';
import { LanguageService } from '@axe/application/i18n/language.service';
import type { PairTranslator } from '@axe/core/translate/browser-translator';
import { believedTongue, partRoll, readsAlike, tongueByLetters, translatorTongue } from '@axe/domain/chat/chat-tongue';

/** How many lines are remembered in translation, so that scrolling back to one asks for nothing. */
const REMEMBERED_LINES = 500;

/** How a line's translation stands, as shown under it. */
export type LineTranslation =
  /** Nothing is shown: the line is in the reader's language, or cannot be translated. */
  | { readonly kind: 'none' }
  /** The browser has to fetch the language first, which it does only once the reader presses for it. */
  | { readonly kind: 'press'; readonly from: string; readonly fetch: () => void }
  | { readonly kind: 'fetching'; readonly from: string; readonly percent: number }
  | { readonly kind: 'done'; readonly from: string; readonly text: string };

/** A line someone is shown, to be translated for them. */
export interface TranslatedLine {
  readonly text: string;
  /** Who said it, whose other lines tell the language of one that could be in two. */
  readonly speaker: string;
}

const NONE: LineTranslation = { kind: 'none' };

/** The two languages a line is turned between, and what turns them once it is here. */
interface Pair {
  readonly from: string;
  readonly into: string;
  readonly standing: ReturnType<typeof signal<'press' | 'fetching' | 'here' | 'none'>>;
  readonly fetched: ReturnType<typeof signal<number>>;
  making: Promise<PairTranslator | null> | null;
}

/** A line asked for, by the words and the language it is wanted in. */
interface Entry {
  readonly line: TranslatedLine;
  readonly into: string;
  readonly pair: ReturnType<typeof signal<Pair | null>>;
  readonly said: ReturnType<typeof signal<string | null>>;
  /** Whether nothing more is to be done for it. */
  settled: boolean;
  /** Whether it could be in two languages, and nothing its speaker has said yet tells which. */
  undecided: boolean;
  followers: number;
}

/**
 * The lines of the chat in the reader's own language, turned by the translation built into the browser: on this
 * device, one line at a time, only the lines in sight and the newest of them first. Nothing of it goes to the
 * room, into what is saved or out of the browser.
 */
@Injectable({ providedIn: 'root' })
export class ChatTranslationService {
  private readonly browser = inject(BROWSER_TRANSLATOR);
  private readonly language = inject(LanguageService);

  private readonly pairs = new Map<string, Pair>();
  private readonly entries = new Map<string, Entry>();
  /** The lines still to be turned, the one asked for last taken first. */
  private readonly waiting: Entry[] = [];
  private isWorking = false;
  /** The language each speaker last spoke in for certain. */
  private readonly tongues = new Map<string, string>();

  /** The languages met that this browser cannot turn into the reader's. */
  private readonly unturned = signal<readonly string[]>([]);
  readonly untranslatable = this.unturned.asReadonly();

  /** Whether this browser translates at all. */
  readonly isOffered = this.browser.isOffered;
  /** The reader's language as the translation names it. */
  private readonly into = computed(() => translatorTongue(this.language.currentLang()));

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const pair of this.pairs.values()) void pair.making?.then((translator) => translator?.destroy());
    });
  }

  /**
   * Has a line translated for as long as it is followed, answering how that stands. A line let go of before its
   * turn comes is left out; one asked for again is answered at once.
   */
  follow(line: TranslatedLine): { readonly translation: Signal<LineTranslation>; stop(): void } {
    const entry = this.entryOf(line);
    entry.followers++;
    if (!entry.settled) this.queue(entry);
    let isFollowing = true;
    return {
      translation: computed(() => this.standingOf(entry)),
      stop: () => {
        if (isFollowing) entry.followers--;
        isFollowing = false;
      },
    };
  }

  /** A line in the reader's language, or null where it needs none or cannot be had without a press. */
  async translate(line: TranslatedLine): Promise<string | null> {
    const entry = this.entryOf(line);
    if (!entry.settled) await this.turn(entry);
    return entry.said();
  }

  private standingOf(entry: Entry): LineTranslation {
    const pair = entry.pair();
    const text = entry.said();
    if (!pair) return NONE;
    if (text !== null) return { kind: 'done', from: pair.from, text };
    switch (pair.standing()) {
      case 'press':
        return { kind: 'press', from: pair.from, fetch: () => void this.fetch(pair) };
      case 'fetching':
        return { kind: 'fetching', from: pair.from, percent: Math.round(pair.fetched() * 100) };
      default:
        return NONE;
    }
  }

  private entryOf(line: TranslatedLine): Entry {
    const into = this.into();
    const key = `${into}\n${line.speaker}\n${line.text}`;
    const known = this.entries.get(key);
    if (known) this.entries.delete(key);
    const entry = known ?? {
      line,
      into,
      pair: signal(null),
      said: signal(null),
      settled: false,
      undecided: false,
      followers: 0,
    };
    this.entries.set(key, entry);
    for (const [oldest, one] of this.entries) {
      if (this.entries.size <= REMEMBERED_LINES) break;
      if (one.followers === 0) this.entries.delete(oldest);
    }
    return entry;
  }

  private queue(entry: Entry): void {
    const at = this.waiting.indexOf(entry);
    if (at >= 0) this.waiting.splice(at, 1);
    this.waiting.push(entry);
    void this.work();
  }

  private async work(): Promise<void> {
    if (this.isWorking) return;
    this.isWorking = true;
    try {
      for (let entry = this.waiting.pop(); entry; entry = this.waiting.pop()) {
        if (entry.followers > 0 && !entry.settled) await this.turn(entry);
      }
    } finally {
      this.isWorking = false;
    }
  }

  /** Turns one line, or leaves it waiting on a language that is not here yet. */
  private async turn(entry: Entry): Promise<void> {
    const { roll, words } = partRoll(entry.line.text);
    const from = await this.tongueOf(words, entry);
    if (!from || readsAlike(from, entry.into)) {
      entry.settled = true;
      return;
    }
    const pair = this.pairOf(from, entry.into);
    entry.pair.set(pair);
    if (pair.making === null && pair.standing() !== 'none') await this.look(pair);
    if (pair.standing() === 'none') entry.settled = true;
    if (pair.standing() !== 'here') return;
    const said = await this.turnWords(pair, words);
    entry.said.set(said === null ? null : `${roll} ${said}`.trim());
    entry.settled = true;
  }

  private async tongueOf(words: string, entry: Entry): Promise<string | null> {
    const { speaker } = entry.line;
    const told = tongueByLetters(words);
    if (told === 'either') {
      const spoken = this.tongues.get(speaker) ?? null;
      entry.undecided = spoken === null;
      return spoken;
    }
    const tongue = told === 'ask' ? believedTongue(await this.browser.tongueOf(words)) : told.tongue;
    if (!tongue) return null;
    const spoken = translatorTongue(tongue);
    if (this.tongues.get(speaker) !== spoken) this.learn(speaker, spoken);
    return spoken;
  }

  /** Takes note of the language a speaker speaks, and turns back to their lines that could have been in two. */
  private learn(speaker: string, tongue: string): void {
    this.tongues.set(speaker, tongue);
    for (const entry of this.entries.values()) {
      if (!entry.undecided || entry.line.speaker !== speaker) continue;
      entry.undecided = entry.settled = false;
      if (entry.followers > 0) this.queue(entry);
    }
  }

  private pairOf(from: string, into: string): Pair {
    const key = `${from}>${into}`;
    const known = this.pairs.get(key);
    if (known) return known;
    const pair: Pair = { from, into, standing: signal('press'), fetched: signal(0), making: null };
    this.pairs.set(key, pair);
    return pair;
  }

  /** Makes a pair ready where it is here already, or where the reader has only just pressed something. */
  private async look(pair: Pair): Promise<void> {
    const standing = await this.browser.standingOf(pair).catch(() => 'none' as const);
    if (standing === 'none') {
      pair.standing.set('none');
      this.unturned.update((tongues) => (tongues.includes(pair.from) ? tongues : [...tongues, pair.from]));
    } else if (standing === 'here') await this.ready(pair);
    else if (this.browser.isJustPressed) void this.fetch(pair);
  }

  /** Fetches a language pressed for, and then turns every line that waits on it. */
  private async fetch(pair: Pair): Promise<void> {
    pair.fetched.set(0);
    pair.standing.set('fetching');
    await this.ready(pair);
    for (const entry of this.entries.values()) {
      if (entry.pair() === pair && !entry.settled && entry.followers > 0) this.queue(entry);
    }
  }

  private async ready(pair: Pair): Promise<PairTranslator | null> {
    pair.making = this.browser.make(pair, (share) => pair.fetched.set(share)).catch(() => null);
    const translator = await pair.making;
    if (!translator) pair.making = null;
    pair.standing.set(translator ? 'here' : 'press');
    return translator;
  }

  /**
   * Turns words with a pair that is here. One only just fetched may fail at its first words, so what turns them
   * is made anew once before a line is given up.
   */
  private async turnWords(pair: Pair, words: string): Promise<string | null> {
    const first = await pair.making;
    try {
      return (await first?.translate(words)) ?? null;
    } catch {
      first?.destroy();
      const anew = await this.ready(pair);
      return (await anew?.translate(words).catch(() => null)) ?? null;
    }
  }
}

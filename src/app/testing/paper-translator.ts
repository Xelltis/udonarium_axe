import type { PairStanding, PairTranslator, TonguePair } from '@axe/core/translate/browser-translator';

/** A stand-in for the browser's translation, which writes a line back with the language it was turned into. */
export class PaperTranslator {
  isOffered = true;
  isJustPressed = false;
  /** How each pair stands, as `en>ja`; a pair not named here is here already. */
  readonly standings = new Map<string, PairStanding>();
  /** What a text is guessed to be in, tried in turn; English for sure where none holds. */
  readonly guesses: [part: string, tongue: string, sureness: number][] = [];
  /** Every text turned, in the order they were. */
  readonly turned: string[] = [];
  /** How many of the next translations fail, as one with a language only just fetched does. */
  failures = 0;
  /** Holds back every translation until it is let go. */
  held: Promise<void> | null = null;
  /** The pairs made, and what tells how far each has come and has it arrive. */
  readonly made: { readonly pair: string; readonly fetched: (share: number) => void; arrive(): void }[] = [];

  standingOf({ from, into }: TonguePair): Promise<PairStanding> {
    return Promise.resolve(this.standings.get(`${from}>${into}`) ?? 'here');
  }

  make({ from, into }: TonguePair, fetched: (share: number) => void): Promise<PairTranslator> {
    const pair = `${from}>${into}`;
    const translator: PairTranslator = {
      translate: async (text) => {
        await this.held;
        this.turned.push(text);
        if (this.failures-- > 0) throw new Error('not yet');
        return `${text} (${into})`;
      },
      destroy: () => undefined,
    };
    return new Promise((resolve) => {
      const arrive = () => {
        this.standings.set(pair, 'here');
        resolve(translator);
      };
      this.made.push({ pair, fetched, arrive });
      if ((this.standings.get(pair) ?? 'here') === 'here') arrive();
    });
  }

  tongueOf(text: string): Promise<{ readonly tongue: string; readonly sureness: number } | null> {
    const guess = this.guesses.find(([part]) => text.includes(part));
    return Promise.resolve(guess ? { tongue: guess[1], sureness: guess[2] } : { tongue: 'en', sureness: 1 });
  }
}

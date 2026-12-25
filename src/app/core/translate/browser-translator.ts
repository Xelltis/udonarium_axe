/** The languages a text is turned from and into, each as the browser names it, as `ja` or `zh-Hant`. */
export interface TonguePair {
  readonly from: string;
  readonly into: string;
}

/** What turns text from one language into another, made for one pair of them. */
export interface PairTranslator {
  translate(text: string): Promise<string>;
  destroy(): void;
}

/**
 * How a pair stands: what turns it is here, is to be fetched, which a person has to press for, or is not to be
 * had in this browser.
 */
export type PairStanding = 'here' | 'to-fetch' | 'none';

interface DownloadMonitor {
  addEventListener(type: 'downloadprogress', listener: (event: { readonly loaded: number }) => void): void;
}

interface TranslatorOptions {
  readonly sourceLanguage: string;
  readonly targetLanguage: string;
  readonly monitor?: (monitor: DownloadMonitor) => void;
}

interface DetectedTongue {
  readonly detectedLanguage: string;
  readonly confidence: number;
}

interface TongueDetector {
  detect(text: string): Promise<readonly DetectedTongue[]>;
}

/** What a browser that translates adds to the page. */
interface TranslatingPage {
  readonly Translator?: {
    availability(options: TranslatorOptions): Promise<string>;
    create(options: TranslatorOptions): Promise<PairTranslator>;
  };
  readonly LanguageDetector?: { create(): Promise<TongueDetector> };
}

/**
 * The translation built into the browser, which turns text on the device and sends it nowhere. Desktop Chrome
 * and Edge have it; where a browser has none, {@link isOffered} says so and nothing else is asked.
 */
export class BrowserTranslator {
  private detector: Promise<TongueDetector> | null = null;

  private get page(): TranslatingPage {
    return globalThis as TranslatingPage;
  }

  /** Whether this browser translates at all. */
  get isOffered(): boolean {
    return !!this.page.Translator && !!this.page.LanguageDetector;
  }

  /** Whether a person has just pressed something, which the browser asks for before it fetches a language. */
  get isJustPressed(): boolean {
    return globalThis.navigator?.userActivation?.isActive === true;
  }

  /** How a pair stands in this browser. */
  async standingOf({ from, into }: TonguePair): Promise<PairStanding> {
    const said = await this.page.Translator?.availability({ sourceLanguage: from, targetLanguage: into });
    if (said === 'available') return 'here';
    return said === 'downloadable' || said === 'downloading' ? 'to-fetch' : 'none';
  }

  /** Makes what turns a pair, fetching it first where it is not here and telling how far that has come, 0 to 1. */
  make({ from, into }: TonguePair, onFetched: (share: number) => void): Promise<PairTranslator> {
    const translator = this.page.Translator;
    if (!translator) return Promise.reject(new Error('no translator'));
    return translator.create({
      sourceLanguage: from,
      targetLanguage: into,
      monitor: (monitor) => monitor.addEventListener('downloadprogress', ({ loaded }) => onFetched(loaded)),
    });
  }

  /** The language a text is most likely in and how sure that is, 0 to 1; null where it cannot be told. */
  async tongueOf(text: string): Promise<{ readonly tongue: string; readonly sureness: number } | null> {
    this.detector ??= this.page.LanguageDetector?.create() ?? null;
    try {
      const [likely] = (await (await this.detector)?.detect(text)) ?? [];
      return likely ? { tongue: likely.detectedLanguage, sureness: likely.confidence } : null;
    } catch {
      this.detector = null;
      return null;
    }
  }
}

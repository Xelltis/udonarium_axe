import {
  getDocument,
  GlobalWorkerOptions,
  type PageViewport,
  PDFDataRangeTransport,
  type PDFDocumentProxy,
  type PDFPageProxy,
  TextLayer,
} from 'pdfjs-dist';

/** Where the tables of East Asian letters, the fonts a document may leave out and the picture decoders are served. */
const SERVED_FROM = 'assets/pdf/';
/** The most points a page is drawn with, over which a browser may draw a canvas blank. */
const MOST_PIXELS = 16_000_000;

/** Why a document could not be opened. */
export type PdfRefusal = 'password' | 'unreadable';

/** A page being drawn. */
export interface PdfDrawing {
  /** Whether it was drawn to its end, rather than called off. */
  readonly done: Promise<boolean>;
  cancel(): void;
}

/** A line of the table of contents of a document, with the page it leads to and how deep it stands. */
export interface PdfHeading {
  readonly title: string;
  readonly page: number;
  readonly depth: number;
}

/** An open document. */
export interface PdfBook {
  readonly pages: number;
  /** How tall a page is for its width. */
  shapeOf(page: number): Promise<number>;
  /**
   * Draws a page as wide as given, in the pixels of the page, onto a canvas and, where given, lays its words
   * over it to be selected.
   */
  draw(
    page: number,
    onto: { canvas: HTMLCanvasElement; words?: HTMLElement; widthPx: number; sharpness: number }
  ): PdfDrawing;
  /** The words of a page, as one line. */
  wordsOf(page: number): Promise<string>;
  /** Its table of contents, empty for one without. */
  headings(): Promise<readonly PdfHeading[]>;
  close(): Promise<void>;
}

/** Hands a file to the library a stretch at a time, so that a large one is never read whole. */
class FileStretches extends PDFDataRangeTransport {
  constructor(private readonly file: Blob) {
    super(file.size, null);
  }

  override requestDataRange(begin: number, end: number): void {
    void this.file
      .slice(begin, end)
      .arrayBuffer()
      .then((bytes) => this.onDataRange(begin, new Uint8Array(bytes)));
  }
}

/** Opens a PDF file, with the password it asks for where it asks for one, or answers why it could not be. */
export async function openPdf(file: Blob, password?: string): Promise<PdfBook | PdfRefusal> {
  GlobalWorkerOptions.workerPort ??= new Worker(new URL('./pdf.worker', import.meta.url), { type: 'module' });
  const served = new URL(SERVED_FROM, document.baseURI).href;
  const task = getDocument({
    range: new FileStretches(file),
    password,
    cMapUrl: `${served}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${served}fonts/`,
    wasmUrl: `${served}wasm/`,
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
  });
  try {
    return new OpenPdf(await task.promise);
  } catch (reason) {
    void task.destroy();
    return (reason as { name?: string }).name === 'PasswordException' ? 'password' : 'unreadable';
  }
}

class OpenPdf implements PdfBook {
  readonly pages: number;
  /** The words of the pages read so far, which a search goes over again and again. */
  private readonly words = new Map<number, string>();
  /** The page last drawn, whose pictures are held for it to be drawn larger or smaller. */
  private held: PDFPageProxy | null = null;

  constructor(private readonly book: PDFDocumentProxy) {
    this.pages = book.numPages;
  }

  async shapeOf(page: number): Promise<number> {
    const { width, height } = (await this.book.getPage(page)).getViewport({ scale: 1 });
    return height / width;
  }

  draw(
    page: number,
    {
      canvas,
      words,
      widthPx,
      sharpness,
    }: { canvas: HTMLCanvasElement; words?: HTMLElement; widthPx: number; sharpness: number }
  ): PdfDrawing {
    let called = false;
    let stop = (): void => undefined;
    const work = async (): Promise<boolean> => {
      const drawn = await this.book.getPage(page);
      if (called) return false;
      this.hold(drawn);
      const scale = widthPx / drawn.getViewport({ scale: 1 }).width;
      const viewport = drawn.getViewport({ scale });
      const fits = Math.sqrt(MOST_PIXELS / (viewport.width * viewport.height));
      const sharp = drawn.getViewport({ scale: scale * Math.min(sharpness, fits) });
      canvas.width = Math.round(sharp.width);
      canvas.height = Math.round(sharp.height);
      const picture = drawn.render({ canvas, viewport: sharp });
      const text = words ? layWords(drawn, words, viewport) : null;
      stop = () => {
        picture.cancel();
        text?.cancel();
      };
      await picture.promise;
      await text?.done;
      return !called;
    };
    return {
      done: work().catch(() => false),
      cancel: () => {
        called = true;
        stop();
      },
    };
  }

  async wordsOf(page: number): Promise<string> {
    const known = this.words.get(page);
    if (known !== undefined) return known;
    const { items } = await (await this.book.getPage(page)).getTextContent();
    const words = items
      .map((item) => ('str' in item ? item.str + (item.hasEOL ? ' ' : '') : ''))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    this.words.set(page, words);
    return words;
  }

  async headings(): Promise<readonly PdfHeading[]> {
    type Outline = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;
    const found: PdfHeading[] = [];
    const walk = async (outline: Outline, depth: number): Promise<void> => {
      for (const { title, dest, items } of outline ?? []) {
        const page = await this.pageOf(dest);
        if (page !== null) found.push({ title, page, depth });
        await walk(items as Outline, depth + 1);
      }
    };
    await walk(await this.book.getOutline(), 0);
    return found;
  }

  close(): Promise<void> {
    return this.book.loadingTask.destroy();
  }

  /** Lets go of what the page drawn before was drawn with, for a long document not to fill the memory. */
  private hold(page: PDFPageProxy): void {
    if (this.held !== page) this.held?.cleanup();
    this.held = page;
  }

  private async pageOf(dest: string | unknown[] | null): Promise<number | null> {
    try {
      const [at] = (typeof dest === 'string' ? await this.book.getDestination(dest) : dest) ?? [];
      if (typeof at === 'number') return at + 1;
      return at ? (await this.book.getPageIndex(at as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1 : null;
    } catch {
      return null;
    }
  }
}

function layWords(
  page: PDFPageProxy,
  container: HTMLElement,
  viewport: PageViewport
): { readonly done: Promise<unknown>; cancel(): void } {
  container.replaceChildren();
  container.style.setProperty('--total-scale-factor', `${viewport.scale}`);
  const layer = new TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
  return { done: layer.render(), cancel: () => layer.cancel() };
}

import type { PdfBook, PdfHeading } from '@axe/infrastructure/pdf/pdf-book';

/** An open document held in memory: its pages by their words, each drawn as an empty sheet twice as tall as wide. */
export class PaperBook implements PdfBook {
  /** Every page drawn, with how wide, in the order they were asked for. */
  readonly drawn: { readonly page: number; readonly widthPx: number }[] = [];
  closed = false;

  constructor(
    private readonly words: readonly string[],
    private readonly contents: readonly PdfHeading[] = []
  ) {}

  get pages(): number {
    return this.words.length;
  }

  shapeOf(): Promise<number> {
    return Promise.resolve(2);
  }

  draw(page: number, onto: Parameters<PdfBook['draw']>[1]): ReturnType<PdfBook['draw']> {
    this.drawn.push({ page, widthPx: onto.widthPx });
    onto.canvas.width = onto.widthPx;
    onto.canvas.height = onto.widthPx * 2;
    if (onto.words) {
      const line = document.createElement('span');
      line.textContent = this.words[page - 1];
      onto.words.replaceChildren(line);
    }
    return { done: Promise.resolve(true), cancel: () => undefined };
  }

  wordsOf(page: number): Promise<string> {
    return Promise.resolve(this.words[page - 1]);
  }

  headings(): Promise<readonly PdfHeading[]> {
    return Promise.resolve(this.contents);
  }

  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}

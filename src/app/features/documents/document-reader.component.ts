import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DocumentsService, MAX_MARK_NAME } from '@axe/application/documents/documents.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { isTypingTarget } from '@axe/core/input/typing-target';
import { clamp } from '@axe/core/util/clamp';
import { type DocumentHit, hitsOnPage } from '@axe/domain/documents/document-search';
import { lightWords } from '@axe/features/documents/document-search-light';
import type { PdfDrawing, PdfHeading } from '@axe/infrastructure/pdf/pdf-book';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** What stands beside the page: nothing, the table of contents, the reader's marks, or a search. */
type Beside = 'nothing' | 'contents' | 'marks' | 'search';

/** How many times the width of the panel a page may be drawn as wide as, at each step of the zoom. */
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
/** The room left beside a page fitted to the panel, in px. */
const PAGE_GAP = 16;
/** The most places a search tells. */
const MOST_HITS = 200;
/** How long the panel is left at one size before the page is drawn again to fit it, in ms. */
const RESIZE_SETTLES_MS = 120;
/** The width of the panel under which what stands beside the page covers it instead, in px. */
const COVERS_UNDER = 560;
/** The least width a page is drawn at, in px. */
const LEAST_WIDTH = 120;

/**
 * An open PDF, a page at a time: turned by its buttons, its number or the arrow keys, drawn larger or smaller,
 * with its words to be selected and looked for, its table of contents, and the pages the reader marked. The
 * page in view can be shown to everyone.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'document-reader',
  templateUrl: './document-reader.component.html',
  imports: [TextTooltipDirective, TranslocoModule],
  host: { class: 'flex flex-col overflow-hidden outline-none', tabindex: '-1', '(keydown)': 'onKeydown($event)' },
})
export class DocumentReaderComponent {
  protected readonly documents = inject(DocumentsService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Tells that the reader goes back to the list. */
  readonly left = output<void>();

  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly words = viewChild.required<ElementRef<HTMLElement>>('words');

  protected readonly maxMarkName = MAX_MARK_NAME;
  protected readonly entry = computed(() => this.documents.current());
  protected readonly page = computed(() => this.entry()?.page ?? 1);
  protected readonly pages = computed(() => this.documents.book()?.pages ?? 0);
  protected readonly beside = signal<Beside>('nothing');
  protected readonly zoom = signal<(typeof ZOOMS)[number]>(1);
  protected readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));
  protected readonly showing = signal(false);

  /** Whether the panel is too narrow for anything to stand beside the page, and it covers the page instead. */
  protected readonly covers = signal(false);
  /** How wide the panel leaves the page, in px, once it has been measured. */
  private readonly areaWidth = signal(0);
  /** The page as drawn: how wide and how tall it stands, in px. */
  protected readonly drawn = signal<{ readonly width: number; readonly height: number } | null>(null);

  /** The table of contents of the open document, empty until it is read and for one without. */
  protected readonly contents = signal<readonly PdfHeading[]>([]);
  protected readonly marks = computed(() => this.entry()?.marks ?? []);
  protected readonly markHere = computed(() => this.marks().find((mark) => mark.page === this.page()) ?? null);

  protected readonly looked = signal('');
  protected readonly hits = signal<readonly DocumentHit[]>([]);
  /** The page a search has come to, or null while none goes on. */
  protected readonly searchedTo = signal<number | null>(null);
  private search = new AbortController();

  constructor() {
    const destroyRef = inject(DestroyRef);
    let drawing: PdfDrawing | null = null;
    afterNextRender(() => this.host.nativeElement.focus({ preventScroll: true }));
    effect((onCleanup) => {
      const area = this.area().nativeElement;
      let settling: ReturnType<typeof setTimeout> | undefined;
      const measure = () => {
        this.areaWidth.set(area.clientWidth);
        this.covers.set(this.host.nativeElement.clientWidth < COVERS_UNDER);
      };
      const watch = new ResizeObserver(() => {
        clearTimeout(settling);
        settling = setTimeout(measure, RESIZE_SETTLES_MS);
      });
      measure();
      watch.observe(area);
      onCleanup(() => {
        clearTimeout(settling);
        watch.disconnect();
      });
    });
    effect(() => {
      const book = this.documents.book();
      const page = this.page();
      const room = this.areaWidth();
      const width = Math.max(LEAST_WIDTH, Math.round((room - PAGE_GAP) * this.zoom()));
      if (!book || room <= 0) return;
      drawing?.cancel();
      drawing = untracked(() => this.draw(page, width));
    });
    effect(() => {
      const book = this.documents.book();
      untracked(() => this.startAfresh());
      void book?.headings().then((headings) => {
        if (this.documents.book() === book) this.contents.set(headings);
      });
    });
    effect(() => {
      this.page();
      untracked(() => (this.area().nativeElement.scrollTop = 0));
    });
    effect(() => {
      this.drawn();
      lightWords(this.words().nativeElement, this.looked());
    });
    destroyRef.onDestroy(() => {
      drawing?.cancel();
      this.search.abort();
      lightWords(this.words().nativeElement, '');
    });
  }

  /** Forgets what was looked for in the document open before, and its table of contents. */
  private startAfresh(): void {
    this.search.abort();
    this.looked.set('');
    this.hits.set([]);
    this.searchedTo.set(null);
    this.contents.set([]);
  }

  /** Draws a page aside and puts it in place of the one in view once it is done, so that turning does not blink. */
  private draw(page: number, widthPx: number): PdfDrawing | null {
    const book = this.documents.book();
    if (!book) return null;
    const aside = document.createElement('canvas');
    const laid = document.createElement('div');
    const sharpness = globalThis.devicePixelRatio || 1;
    const drawing = book.draw(page, { canvas: aside, words: laid, widthPx, sharpness });
    void drawing.done.then((isDone) => {
      if (!isDone) return;
      const canvas = this.canvas().nativeElement;
      canvas.width = aside.width;
      canvas.height = aside.height;
      canvas.getContext('2d')?.drawImage(aside, 0, 0);
      const words = this.words().nativeElement;
      words.style.cssText = laid.style.cssText;
      words.replaceChildren(...laid.childNodes);
      this.drawn.set({ width: widthPx, height: Math.round((widthPx * aside.height) / aside.width) });
    });
    return drawing;
  }

  protected turn(by: number): void {
    this.documents.turnTo(this.page() + by);
  }

  /** Goes to a page picked beside the one in view, which is uncovered for it. */
  protected goTo(page: number): void {
    this.documents.turnTo(page);
    if (this.covers()) this.beside.set('nothing');
  }

  protected writePage(input: HTMLInputElement): void {
    this.documents.turnTo(Number(input.value));
    input.value = `${this.page()}`;
  }

  protected zoomBy(step: 1 | -1): void {
    const at = clamp(ZOOMS.indexOf(this.zoom()) + step, 0, ZOOMS.length - 1);
    this.zoom.set(ZOOMS[at]);
  }

  protected toggle(beside: Beside): void {
    this.beside.update((now) => (now === beside ? 'nothing' : beside));
  }

  protected toggleMark(): void {
    if (this.markHere()) this.documents.unmark(this.page());
    else {
      this.documents.mark(this.page(), '');
      this.beside.set('marks');
    }
  }

  protected async showPage(): Promise<void> {
    this.showing.set(true);
    const shown = await this.documents.show(this.page());
    this.showing.set(false);
    this.snackbar.show(this.t(shown ? 'feature.documents.shown' : 'feature.documents.notShown', { page: this.page() }));
  }

  /** Looks for words over every page from the first, telling each place as it is come to. */
  protected async lookFor(text: string): Promise<void> {
    this.search.abort();
    const search = (this.search = new AbortController());
    this.looked.set(text);
    this.hits.set([]);
    this.searchedTo.set(null);
    const book = this.documents.book();
    if (!book || !text.trim()) return;
    for (let page = 1; page <= book.pages && this.hits().length < MOST_HITS; page++) {
      this.searchedTo.set(page);
      const found = hitsOnPage(page, await book.wordsOf(page).catch(() => ''), text);
      if (search.signal.aborted) return;
      if (found.length > 0) this.hits.update((hits) => [...hits, ...found].slice(0, MOST_HITS));
    }
    this.searchedTo.set(null);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    const turn = ({ ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 } as Record<string, number>)[event.key];
    if (!turn) return;
    event.preventDefault();
    event.stopPropagation();
    this.turn(turn);
  }

  /** Takes the focus as the page is pressed, for the arrow keys to turn it. */
  protected takeFocus(): void {
    if (!this.host.nativeElement.contains(document.activeElement))
      this.host.nativeElement.focus({ preventScroll: true });
  }
}

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentsService } from '@axe/application/documents/documents.service';
import { PDF_OPENER, type PdfOpener } from '@axe/application/documents/pdf-opener';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { DocumentStore } from '@axe/core/storage/document-store';
import { DocumentsInboxService } from '@axe/features/documents/documents-inbox.service';
import { DocumentsPanelComponent } from '@axe/features/documents/documents-panel.component';
import { MemoryDatabases } from '@axe/testing/memory-database';
import { PaperBook } from '@axe/testing/paper-book';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';

const pdf = (name: string) => new File([new Uint8Array(3)], name, { type: 'application/pdf' });

describe('DocumentsPanelComponent', () => {
  let fixture: ComponentFixture<DocumentsPanelComponent>;
  let opener: ReturnType<typeof vi.fn<PdfOpener>>;
  let book: PaperBook;
  let width: MockInstance<() => number>;
  let told: ReturnType<typeof vi.spyOn>;
  const unfetched = vi.fn();
  const mayShow = signal(true);

  const root = () => fixture.nativeElement as HTMLElement;
  const by = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`);
  const allBy = (testId: string) => [...root().querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

  /** Lets everything asked for come in, and the screen follow it. */
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 12; turn++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  }

  async function press(testId: string): Promise<void> {
    by(testId)!.click();
    await settle();
  }

  async function drop(...files: File[]): Promise<void> {
    TestBed.inject(DocumentsInboxService).dropped.set(files);
    await settle();
  }

  async function write(input: HTMLInputElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  }

  function pressKey(key: string, on: HTMLElement = by('document-area')!): void {
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    fixture.detectChanges();
  }

  const pageInView = () => by('document-page')!.dataset['page'];

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new MemoryDatabases());
    width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(516);
    DocumentStore.instance.reset();
    book = new PaperBook(
      ['水門の街', '合 言葉は「月」', '合言葉を忘れた者'],
      [
        { title: '序章', page: 1, depth: 0 },
        { title: '水門', page: 3, depth: 1 },
      ]
    );
    opener = vi.fn<PdfOpener>(() => Promise.resolve(book));
    unfetched.mockReset();
    mayShow.set(true);
    TestBed.configureTestingModule({
      imports: [DocumentsPanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: PDF_OPENER, useValue: opener },
        { provide: LOAD_FAILURE_NOTICE, useValue: unfetched },
      ],
    });
    told = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(RolePermissionService), 'canMake').mockImplementation(() => mayShow());
    fixture = TestBed.createComponent(DocumentsPanelComponent);
    await settle();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    DocumentStore.instance.reset();
  });

  describe('the list', () => {
    it('opens a file dropped on the table, and lists it once the reader goes back', async () => {
      expect(root().querySelector('ui-empty-state')).not.toBeNull();

      await drop(pdf('水門の街.pdf'));
      expect(pageInView()).toBe('1');
      pressKey('ArrowRight');
      await press('document-list');

      expect(allBy('documents-entry').map((entry) => entry.textContent)).toEqual([
        expect.stringMatching(/水門の街\s+3ページ中2ページ・3 B/),
      ]);
      expect(book.closed).toBe(true);
    });

    it('asks for the password of one that has one, and again where it was wrong', async () => {
      opener.mockResolvedValueOnce('password').mockResolvedValueOnce('password');
      await drop(pdf('鍵.pdf'));
      expect(by('documents-password')!.textContent).toContain('「鍵」を開くパスワード');
      const answer = async (password: string) => {
        by('documents-password')!.querySelector('input')!.value = password;
        by('documents-password')!.dispatchEvent(new Event('submit'));
        expect(by('documents-password')!.querySelector('input')!.value).toBe('');
        await settle();
      };

      await answer('sun');
      expect(by('documents-password')!.textContent).toContain('パスワードが違います');
      await answer('moon');

      expect(opener.mock.calls.map(([, password]) => password)).toEqual([undefined, 'sun', 'moon']);
      expect(by('document-page')).not.toBeNull();
    });

    it('tells of a file that is no PDF, and of one that cannot be read', async () => {
      await drop(new File(['x'], 'memo.txt', { type: 'text/plain' }));
      expect(told).toHaveBeenLastCalledWith(expect.stringContaining('PDFのファイルではない'));

      opener.mockResolvedValueOnce('unreadable');
      await drop(pdf('broken.pdf'));
      expect(told).toHaveBeenLastCalledWith(expect.stringContaining('「broken」'));
      expect(by('document-page')).toBeNull();
    });

    it('says that a part of the app did not come rather than blame the file', async () => {
      opener.mockResolvedValueOnce('unfetched');
      await drop(pdf('rules.pdf'));

      expect(unfetched).toHaveBeenCalledOnce();
      expect(told).not.toHaveBeenCalled();
    });

    it('deletes a document only once that is agreed to', async () => {
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
      await drop(pdf('rules.pdf'));
      await press('document-list');

      await press('documents-remove');
      expect(allBy('documents-entry')).toHaveLength(1);
      ask.mockResolvedValue(true);
      await press('documents-remove');
      expect(allBy('documents-entry')).toHaveLength(0);
    });
  });

  describe('reading', () => {
    beforeEach(() => drop(pdf('水門の街.pdf')));

    it('takes the arrow keys as soon as a document is open', () => {
      expect(document.activeElement).toBe(root().querySelector('document-reader'));
    });

    it('turns by its buttons, its number and the keys, and stays within the document', async () => {
      expect(by<HTMLButtonElement>('document-previous')!.disabled).toBe(true);
      await press('document-next');
      expect(pageInView()).toBe('2');
      pressKey('PageDown');
      expect(pageInView()).toBe('3');
      expect(by<HTMLButtonElement>('document-next')!.disabled).toBe(true);

      const number = by<HTMLInputElement>('document-page-number')!;
      await write(number, '99');
      expect([pageInView(), number.value]).toEqual(['3', '3']);
      await write(number, '1');
      expect(pageInView()).toBe('1');
      pressKey('ArrowRight', number);
      expect(pageInView()).toBe('1');
    });

    it('draws a page as wide as the panel leaves it, and wider or narrower as asked', async () => {
      expect(book.drawn).toEqual([{ page: 1, widthPx: 500 }]);

      await press('document-larger');
      await press('document-smaller');
      await press('document-smaller');

      expect(book.drawn.slice(1).map(({ widthPx }) => widthPx)).toEqual([625, 500, 375]);
    });

    it('covers the page with its table of contents in a narrow panel, until a heading is gone to', async () => {
      await press('document-contents');
      expect(by('document-area')!.classList).toContain('invisible');

      allBy('document-heading')[1].click();
      fixture.detectChanges();

      expect(pageInView()).toBe('3');
      expect(by('document-beside')).toBeNull();
      expect(by('document-area')!.classList).not.toContain('invisible');
    });

    it('keeps what stands beside the page where the panel is wide enough for both', async () => {
      width.mockReturnValue(900);
      await press('document-list');
      await press('documents-open');
      await press('document-contents');
      allBy('document-heading')[1].click();
      fixture.detectChanges();

      expect(by('document-beside')).not.toBeNull();
      expect(by('document-area')!.classList).not.toContain('invisible');
    });

    it('marks the page in view under a name, and goes back to it', async () => {
      await press('document-next');
      await press('document-mark-here');
      await write(by('document-mark')!.querySelector('input')!, '合言葉');
      pressKey('ArrowLeft');

      by('document-mark')!.querySelector('button')!.click();
      fixture.detectChanges();
      await press('document-marks');

      expect(pageInView()).toBe('2');
      expect(TestBed.inject(DocumentsService).current()!.marks).toEqual([{ page: 2, name: '合言葉' }]);
      await press('document-mark-here');
      expect(by('document-mark')).toBeNull();
    });

    it('finds words over every page, and goes to where they stand', async () => {
      await press('document-search');
      await write(by<HTMLInputElement>('document-search-box')!, '合言葉');

      expect(allBy('document-hit').map((hit) => hit.textContent)).toEqual([
        expect.stringMatching(/2ページ\s*合 言葉は「月」/),
        expect.stringMatching(/3ページ\s*合言葉を忘れた者/),
      ]);
      allBy('document-hit')[0].click();
      await settle();
      expect(pageInView()).toBe('2');
      await press('document-search');
      expect(allBy('document-hit')).toHaveLength(2);

      await write(by<HTMLInputElement>('document-search-box')!, '扉');
      expect(allBy('document-hit')).toHaveLength(0);
      expect(root().textContent).toContain('見つかりませんでした');
    });

    it('forgets what was looked for once another document is opened over this one', async () => {
      await press('document-search');
      await write(by<HTMLInputElement>('document-search-box')!, '合言葉');
      opener.mockResolvedValue(new PaperBook(['別の本']));

      await drop(pdf('別の本.pdf'));

      expect(by<HTMLInputElement>('document-search-box')!.value).toBe('');
      expect(allBy('document-hit')).toHaveLength(0);
      expect(by('document-contents')).toBeNull();
      expect(by('document-words')!.textContent).toBe('別の本');
    });

    it('shows the page in view to everyone, where this seat may', async () => {
      const show = vi.spyOn(TestBed.inject(DocumentsService), 'show').mockResolvedValue(true);
      await press('document-next');
      await press('document-show');

      expect(show).toHaveBeenCalledWith(2);
      expect(told).toHaveBeenLastCalledWith('2ページを全員の画面に出しました');

      mayShow.set(false);
      fixture.detectChanges();
      await settle();
      expect(by('document-show')).toBeNull();
    });
  });
});

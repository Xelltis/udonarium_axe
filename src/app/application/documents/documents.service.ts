import { computed, inject, Injectable, signal } from '@angular/core';
import { PDF_OPENER } from '@axe/application/documents/pdf-opener';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { CutInService } from '@axe/application/media/cut-in.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { canvasToBlobPreferWebP } from '@axe/core/storage/canvas-blob';
import { type DocumentEntry, DocumentStore } from '@axe/core/storage/document-store';
import { MAX_LOADED_IMAGE_BYTES } from '@axe/core/storage/file-archiver';
import { shrinkFileToFit } from '@axe/core/storage/image-shrink';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { keepStoragePersistent } from '@axe/core/storage/persistent-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { generateUuid } from '@axe/core/util/uuid';
import { CutIn } from '@axe/domain/media/cut-in';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import type { PdfBook, PdfRefusal } from '@axe/infrastructure/pdf/pdf-book';

/** The long side a page is drawn with to be shown to everyone, in px: sharp enough to read, and a picture like others. */
const SHOWN_SIDE_PX = 2000;
/** The box a page shown to everyone is fitted in on their screens, in px. */
const SHOWN_BOX = { width: 960, height: 760 } as const;
/** How long a name of a mark may be. */
export const MAX_MARK_NAME = 60;

/**
 * How opening a document went: open, refused by the document, its file no longer kept here, or what reads
 * documents not fetched.
 */
export type OpenOutcome = 'opened' | PdfRefusal | 'gone' | 'unfetched';

/**
 * The PDF documents this browser reads: kept here for this reader alone and never sent to the room, one open at
 * a time. A page of the open one can be shown to everyone, as a picture of that page and nothing more.
 */
@Injectable({ providedIn: 'root' })
export class DocumentsService {
  private readonly store = DocumentStore.instance;
  private readonly images = inject(ImageStorage);
  private readonly cutIns = inject(CutInService);
  private readonly objectStore = inject(ObjectStore);
  private readonly permission = inject(RolePermissionService);
  private readonly openPdf = inject(PDF_OPENER);
  private readonly t = inject(TRANSLATE_FN);

  private readonly listed = signal<readonly DocumentEntry[]>([]);
  private readonly openId = signal<string | null>(null);
  private readonly openBook = signal<PdfBook | null>(null);
  /** The files of documents this browser could not keep, which are read until the page is left. */
  private readonly unkept = new Map<string, Blob>();

  /** Every document, the one last opened first. */
  readonly entries = computed(() => [...this.listed()].sort((a, b) => b.openedAt - a.openedAt));
  /** The document open now, or null. */
  readonly current = computed(() => this.listed().find((entry) => entry.id === this.openId()) ?? null);
  readonly book = this.openBook.asReadonly();

  /** Reads what is kept here, afresh, leaving out nothing opened since that could not be kept. */
  async load(): Promise<void> {
    const kept = (await this.store.list()) ?? [];
    const unkept = this.listed().filter((entry) => this.unkept.has(entry.id));
    this.listed.set([...kept, ...unkept]);
  }

  /** Whether a document is read only until the page is left, as this browser could not keep it. */
  isUnkept(entry: DocumentEntry): boolean {
    return this.unkept.has(entry.id);
  }

  /** Takes a PDF file in; one taken in before, by its name and size, is that one again. */
  async add(file: File): Promise<DocumentEntry> {
    const known = this.listed().find((entry) => entry.name === nameOf(file) && entry.size === file.size);
    if (known) return known;
    const entry = {
      id: generateUuid(),
      name: nameOf(file),
      size: file.size,
      openedAt: Date.now(),
      pages: 0,
      page: 1,
      marks: [],
    };
    if (await this.store.put(entry, file)) void keepStoragePersistent();
    else this.unkept.set(entry.id, file);
    this.listed.update((entries) => [...entries, entry]);
    return entry;
  }

  /** Opens a document at the page it was left at, closing the one open before. */
  async open(entry: DocumentEntry, password?: string): Promise<OpenOutcome> {
    const file = this.unkept.get(entry.id) ?? (await this.store.fileOf(entry.id));
    if (!file) return 'gone';
    const book = await this.openPdf(file, password);
    if (typeof book === 'string') return book;
    this.close();
    this.openBook.set(book);
    this.openId.set(entry.id);
    this.change(entry.id, { openedAt: Date.now(), pages: book.pages, page: clamp(entry.page, 1, book.pages) });
    return 'opened';
  }

  close(): void {
    void this.openBook()?.close();
    this.openBook.set(null);
    this.openId.set(null);
  }

  /** Turns the open document to a page. */
  turnTo(page: number): void {
    const current = this.current();
    if (!current || !Number.isFinite(page)) return;
    const next = clamp(Math.round(page), 1, Math.max(1, current.pages));
    if (next !== current.page) this.change(current.id, { page: next });
  }

  /** Marks a page of the open document under a name, or gives its mark another. */
  mark(page: number, name: string): void {
    const current = this.current();
    if (!current) return;
    const others = current.marks.filter((mark) => mark.page !== page);
    const marks = [...others, { page, name: name.trim().slice(0, MAX_MARK_NAME) }].sort((a, b) => a.page - b.page);
    this.change(current.id, { marks });
  }

  unmark(page: number): void {
    const current = this.current();
    if (current) this.change(current.id, { marks: current.marks.filter((mark) => mark.page !== page) });
  }

  /** Drops a document from this browser for good. */
  async remove(entry: DocumentEntry): Promise<void> {
    if (this.openId() === entry.id) this.close();
    this.listed.update((entries) => entries.filter(({ id }) => id !== entry.id));
    if (!this.unkept.delete(entry.id)) await this.store.remove(entry.id);
  }

  /** Whether this seat may show a page to everyone, which puts a picture and a cut-in in the room. */
  mayShow(): boolean {
    return this.permission.canEditTabletop() && this.permission.canMake('thing');
  }

  /**
   * Shows a page of the open document to everyone, as a cut-in of its picture that stays until each closes it. A
   * page shown before is shown again rather than made twice. Answers whether it was.
   */
  async show(page: number): Promise<boolean> {
    const book = this.openBook();
    const entry = this.current();
    if (!book || !entry || !this.mayShow()) return false;
    const name = this.t('feature.documents.shownName', { name: entry.name, page });
    const shape = await book.shapeOf(page);
    const image = await this.pictureOf(book, page, shape, name);
    if (!image) return false;
    const shown = this.objectStore
      .getObjects(CutIn)
      .find((cutIn) => cutIn.imageIdentifier === image && cutIn.name === name);
    return this.cutIns.launch(shown ?? this.cutInOf(image, name, shape));
  }

  private async pictureOf(book: PdfBook, page: number, shape: number, name: string): Promise<string | null> {
    const canvas = document.createElement('canvas');
    const widthPx = Math.round(shape > 1 ? SHOWN_SIDE_PX / shape : SHOWN_SIDE_PX);
    if (!(await book.draw(page, { canvas, widthPx, sharpness: 1 }).done)) return null;
    const blob = await canvasToBlobPreferWebP(canvas, 0.9);
    const file = blob && (await shrinkFileToFit(new File([blob], name, { type: blob.type }), MAX_LOADED_IMAGE_BYTES));
    const image = file ? await this.images.addAsync(file, { putBack: true }) : null;
    if (!image) return null;
    fileUntaggedImage(image.identifier, this.t('feature.documents.title'));
    return image.identifier;
  }

  private cutInOf(image: string, name: string, shape: number): CutIn {
    const height = Math.min(SHOWN_BOX.height, SHOWN_BOX.width * shape);
    const cutIn = new CutIn();
    cutIn.name = name;
    cutIn.imageIdentifier = image;
    cutIn.originalSize = false;
    cutIn.width = Math.round(height / shape);
    cutIn.height = Math.round(height);
    cutIn.keepImageAspect = true;
    cutIn.outTime = 0;
    cutIn.initialize();
    return cutIn;
  }

  private change(id: string, to: Partial<DocumentEntry>): void {
    const entry = this.listed().find((one) => one.id === id);
    if (!entry) return;
    const changed = { ...entry, ...to };
    this.listed.update((entries) => entries.map((one) => (one.id === id ? changed : one)));
    if (!this.unkept.has(id)) void this.store.relist(changed);
  }
}

function nameOf(file: File): string {
  return file.name.replace(/\.pdf$/i, '');
}

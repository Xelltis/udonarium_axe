import { TestBed } from '@angular/core/testing';
import { DocumentsService, type OpenOutcome } from '@axe/application/documents/documents.service';
import { PDF_OPENER, type PdfOpener } from '@axe/application/documents/pdf-opener';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { Logger } from '@axe/core/logging/logger';
import { DocumentStore } from '@axe/core/storage/document-store';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CutIn } from '@axe/domain/media/cut-in';
import { CutInLauncher } from '@axe/domain/media/cut-in-launcher';
import { MemoryDatabases } from '@axe/testing/memory-database';
import { PaperBook } from '@axe/testing/paper-book';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const pdf = (name: string, size = 3) => new File([new Uint8Array(size)], name, { type: 'application/pdf' });

describe('DocumentsService', () => {
  let databases: MemoryDatabases;
  let books: PaperBook[];
  let opener: ReturnType<typeof vi.fn<PdfOpener>>;
  let documents: DocumentsService;

  /** The service of a page opened afresh on the same browser. */
  function comeBack(): DocumentsService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, { provide: PDF_OPENER, useValue: opener }] });
    return TestBed.inject(DocumentsService);
  }

  async function openNew(name = 'rules.pdf'): Promise<OpenOutcome> {
    return documents.open(await documents.add(pdf(name)));
  }

  beforeEach(() => {
    databases = new MemoryDatabases();
    vi.stubGlobal('indexedDB', databases);
    DocumentStore.instance.reset();
    books = [];
    opener = vi.fn<PdfOpener>(() => {
      books.push(new PaperBook(['one', 'two', 'three']));
      return Promise.resolve(books.at(-1)!);
    });
    documents = comeBack();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    DocumentStore.instance.reset();
    for (const image of ImageStorage.instance.images) ImageStorage.instance.delete(image.identifier);
  });

  it('opens a document at the page it was left at, with its marks, once the page is opened again', async () => {
    await openNew();
    documents.turnTo(3);
    documents.mark(3, ' 戦闘 ');
    documents.mark(1, '');
    await vi.waitFor(async () => expect((await DocumentStore.instance.list())![0].marks).toHaveLength(2));

    documents = comeBack();
    await documents.load();
    const [entry] = documents.entries();
    expect(await documents.open(entry)).toBe('opened');

    expect(documents.current()).toMatchObject({
      name: 'rules',
      pages: 3,
      page: 3,
      marks: [
        { page: 1, name: '' },
        { page: 3, name: '戦闘' },
      ],
    });
  });

  it('turns to no page the document has not', async () => {
    await openNew();

    documents.turnTo(9);
    expect(documents.current()!.page).toBe(3);
    documents.turnTo(-1);
    expect(documents.current()!.page).toBe(1);
    documents.turnTo(Number.NaN);
    expect(documents.current()!.page).toBe(1);
  });

  it('takes a file in once however often it is added, and closes the one open for another', async () => {
    await openNew();
    await openNew();
    expect(documents.entries()).toHaveLength(1);

    await openNew('story.pdf');
    expect(books.map(({ closed }) => closed)).toEqual([true, true, false]);
    expect(documents.current()!.name).toBe('story');
  });

  it('reads a file this browser could not keep until the page is left', async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    databases.full = true;
    expect(await openNew()).toBe('opened');
    expect(documents.isUnkept(documents.current()!)).toBe(true);

    await documents.load();
    expect(documents.entries()).toHaveLength(1);
    documents = comeBack();
    await documents.load();
    expect(documents.entries()).toHaveLength(0);
  });

  it('leaves the one open as it is where another asks for a password', async () => {
    await openNew();
    opener.mockResolvedValueOnce('password');

    expect(await openNew('locked.pdf')).toBe('password');

    expect(documents.current()!.name).toBe('rules');
    expect(books[0].closed).toBe(false);
  });

  it('tells that a file is gone, and removes one with its file', async () => {
    const entry = await documents.add(pdf('rules.pdf'));
    await DocumentStore.instance.remove(entry.id);
    expect(await documents.open(entry)).toBe('gone');

    await openNew('story.pdf');
    await documents.remove(documents.current()!);
    expect(documents.current()).toBeNull();
    expect(documents.entries().map(({ name }) => name)).toEqual(['rules']);
    expect(await DocumentStore.instance.list()).toEqual([]);
  });

  describe('showing a page to everyone', () => {
    let launcher: CutInLauncher;
    let added: File[];

    beforeEach(async () => {
      launcher = new CutInLauncher('CutInLauncher');
      launcher.initialize();
      vi.spyOn(launcher, 'startCutIn').mockImplementation(() => undefined);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback) {
        callback(new Blob([`page drawn ${this.width}`], { type: 'image/webp' }));
      });
      vi.spyOn(ImageStorage.instance, 'addAsync').mockImplementation(async (blob) => {
        added.push(blob as File);
        return ImageStorage.instance.add(ImageFile.createEmpty(await blob.text()));
      });
      added = [];
      await openNew();
    });

    const cutIns = () => ObjectStore.instance.getObjects(CutIn).filter(({ name }) => name.includes('rules'));

    it('puts a picture of that page alone in the room, and plays it until each closes it', async () => {
      expect(await documents.show(2)).toBe(true);

      expect(books[0].drawn).toEqual([{ page: 2, widthPx: 1000 }]);
      const [cutIn] = cutIns();
      expect(cutIn).toMatchObject({ width: 380, height: 760, outTime: 0 });
      expect(cutIn.imageIdentifier).toBe('page drawn 1000');
      expect(added.map(({ type }) => type)).toEqual(['image/webp']);
      expect(launcher.startCutIn).toHaveBeenCalledWith(cutIn, '', null);
    });

    it('shows a page again without making it twice', async () => {
      await documents.show(2);
      await documents.show(2);

      expect(cutIns()).toHaveLength(1);
      expect(launcher.startCutIn).toHaveBeenCalledTimes(2);
    });

    it('shows nothing for one who may not put things in the room', async () => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canMake').mockReturnValue(false);

      expect(documents.mayShow()).toBe(false);
      expect(await documents.show(2)).toBe(false);
      expect(cutIns()).toHaveLength(0);
    });
  });
});

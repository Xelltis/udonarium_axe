import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { FileArchiver, MAX_LOADED_IMAGE_BYTES } from '@axe/core/storage/file-archiver';
import { calcSHA256Async } from '@axe/core/storage/file-reader-util';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { STAMP_PACK_ENTRY, STAMP_PACK_MARKER } from '@axe/core/storage/stamp-pack-archive';
import { readZipEntries, ZipCodeUnavailableError } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { StampPack } from '@axe/domain/chat/stamp-pack';
import { STAMP_PACK_FILE_VERSION } from '@axe/domain/chat/stamp-pack-file';
import { StampPackArchiveService } from '@axe/features/chat/stamp-pack-panel/stamp-pack-archive.service';
import { contextThatTakesAnything } from '@axe/testing/fake-canvas-context';
import { sizedBlob } from '@axe/testing/picture-stand-ins';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { strToU8, zipSync } from 'fflate';

/** The bytes of a WebP as far as anything sniffs them, made different by `seed`. */
function webpBytes(seed: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, 8, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, seed, seed, seed, seed]);
}

/** The bytes of a PNG as far as anything sniffs them, made different by `seed`. */
function pngBytes(seed: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, seed, seed, seed, seed]);
}

/**
 * Stands in for drawing pictures, which happy-dom does not do, so a picture is taken in as in a
 * browser: every picture loads at once, and a canvas writes out more than a small picture holds, so
 * a picture is kept as it came rather than written out again.
 */
function standInDrawing(): void {
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      width = 8;
      height = 8;
      naturalWidth = 8;
      naturalHeight = 8;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contextThatTakesAnything() as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) =>
    callback(new Blob([new Uint8Array(4096)], { type: type ?? 'image/png' }))
  );
}

function zipped(entries: Record<string, Uint8Array>): File {
  return new File([zipSync(entries).slice()], 'stamps.zip', { type: 'application/zip' });
}

function description(fields: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  return strToU8(JSON.stringify({ kind: STAMP_PACK_MARKER, version: STAMP_PACK_FILE_VERSION, ...fields })).slice();
}

async function bytesOf(blob: Blob | null | undefined): Promise<number[]> {
  return blob ? [...new Uint8Array(await blob.arrayBuffer())] : [];
}

describe('StampPackArchiveService', () => {
  let service: StampPackArchiveService;
  let canEdit: boolean;
  let heldBefore: Set<string>;
  let saved: Blob[];

  const packs = () => ObjectStore.instance.getObjects<StampPack>(StampPack);
  const heldNow = () => ImageStorage.instance.images.map((image) => image.identifier);
  const newlyHeld = () => heldNow().filter((identifier) => !heldBefore.has(identifier));

  async function hold(bytes: Uint8Array<ArrayBuffer>, name: string): Promise<string> {
    const image = await ImageStorage.instance.addAsync(new File([bytes], name, { type: 'image/webp' }));
    return image!.identifier;
  }

  async function catsPack(): Promise<{ pack: StampPack; a: string; b: string }> {
    const a = await hold(webpBytes(1), 'a.webp');
    const b = await hold(webpBytes(2), 'b.webp');
    const pack = StampPack.create('ねこ');
    pack.addStamp(a, 'にゃー');
    pack.addStamp(b, 'Mr.Cat');
    return { pack, a, b };
  }

  async function writtenOut(pack: StampPack): Promise<File> {
    expect(await service.exportPack(pack)).toEqual({ outcome: 'saved', leftOut: 0 });
    const zip = saved.find((blob) => blob.type === 'application/zip');
    return new File([zip!], 'ねこ.axe-stamps.zip', { type: 'application/zip' });
  }

  beforeEach(() => {
    for (const pack of packs()) pack.destroy();
    heldBefore = new Set(heldNow());
    standInDrawing();
    saved = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved.push(blob as Blob);
      return `blob:stand-in-${saved.length}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    canEdit = true;
    vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockImplementation(() => canEdit);
    service = TestBed.inject(StampPackArchiveService);
  });

  afterEach(() => {
    for (const pack of packs()) pack.destroy();
    for (const identifier of newlyHeld()) ImageStorage.instance.delete(identifier);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('writing a set out', () => {
    it('writes the set’s description, marked and versioned, and each picture as it is held', async () => {
      const { pack, a, b } = await catsPack();

      const entries = await readZipEntries(await writtenOut(pack));

      const written = JSON.parse(await entries.find((entry) => entry.name === STAMP_PACK_ENTRY)!.blob.text());
      expect(written).toEqual({
        kind: STAMP_PACK_MARKER,
        version: STAMP_PACK_FILE_VERSION,
        name: 'ねこ',
        stamps: [
          { name: 'にゃー', file: `${a}.webp` },
          { name: 'Mr.Cat', file: `${b}.webp` },
        ],
      });
      expect(await bytesOf(entries.find((entry) => entry.name === `${a}.webp`)?.blob)).toEqual([...webpBytes(1)]);
      expect(await bytesOf(entries.find((entry) => entry.name === `${b}.webp`)?.blob)).toEqual([...webpBytes(2)]);
      expect(entries).toHaveLength(3);
    });

    it('leaves out a stamp whose picture has not arrived, and writes nothing where none has', async () => {
      const { pack } = await catsPack();
      pack.addStamp('not-arrived', 'まだ');

      expect(await service.exportPack(pack)).toEqual({ outcome: 'saved', leftOut: 1 });
      const written = await readZipEntries(saved.find((blob) => blob.type === 'application/zip')!);
      const stamps = JSON.parse(await written.find((entry) => entry.name === STAMP_PACK_ENTRY)!.blob.text()).stamps;
      expect(stamps.map((stamp: { name: string }) => stamp.name)).toEqual(['にゃー', 'Mr.Cat']);

      saved = [];
      const waiting = StampPack.create('まだ');
      waiting.addStamp('not-arrived', 'まだ');
      expect(await service.exportPack(waiting)).toEqual({ outcome: 'nothingHeld' });
      expect(saved.filter((blob) => blob.type === 'application/zip')).toEqual([]);
    });

    it('says the page wants reloading where the code that packs zips could not be fetched', async () => {
      const { pack } = await catsPack();
      vi.spyOn(TestBed.inject(FileArchiver), 'createZipBlobAsync')
        .mockRejectedValueOnce(new ZipCodeUnavailableError(new TypeError('Failed to fetch')))
        .mockRejectedValueOnce(new RangeError('Array buffer allocation failed'));

      expect(await service.exportPack(pack)).toEqual({ outcome: 'reload' });
      expect(await service.exportPack(pack)).toEqual({ outcome: 'failed' });
    });
  });

  describe('bringing a set in', () => {
    it('adds a set written out as a new set, beside the one of the same name, which it leaves as it was', async () => {
      const { pack, a, b } = await catsPack();
      const zip = await writtenOut(pack);

      const result = await service.importFile(zip);

      expect(result).toEqual({ outcome: 'added', identifier: expect.any(String), name: 'ねこ', count: 2 });
      expect(packs()).toHaveLength(2);
      const brought = packs().find((each) => each !== pack)!;
      expect(brought.identifier).toBe((result as { identifier: string }).identifier);
      expect(brought.name).toBe('ねこ');
      expect(brought.stamps.map(({ imageIdentifier, name }) => [imageIdentifier, name])).toEqual([
        [a, 'にゃー'],
        [b, 'Mr.Cat'],
      ]);
      expect(pack.stamps.map(({ imageIdentifier, name }) => [imageIdentifier, name])).toEqual([
        [a, 'にゃー'],
        [b, 'Mr.Cat'],
      ]);
    });

    it('brings the pictures into a room that holds none of them, the same pictures under the same names', async () => {
      const { pack, a, b } = await catsPack();
      const zip = await writtenOut(pack);
      pack.destroy();
      ImageStorage.instance.delete(a);
      ImageStorage.instance.delete(b);

      expect(await service.importFile(zip)).toMatchObject({ outcome: 'added', count: 2 });

      const [brought] = packs();
      expect(brought.stamps.map((stamp) => stamp.imageIdentifier)).toEqual([a, b]);
      expect(await bytesOf(ImageStorage.instance.get(a)?.blob)).toEqual([...webpBytes(1)]);
      expect(await bytesOf(ImageStorage.instance.get(b)?.blob)).toEqual([...webpBytes(2)]);
      expect(ImageStorage.instance.get(a)?.name).toBe('にゃー.webp');
    });

    it('knows each picture by the hash of what it is, whatever its entry or stamp is named, and keeps each stamp to its own', async () => {
      const hashLike = 'a'.repeat(64);
      const named = 'b'.repeat(64);
      const zip = zipped({
        [STAMP_PACK_ENTRY]: description({
          name: 'ねこ',
          stamps: [
            { name: 'にゃー', file: `${hashLike}.png` },
            { name: named, file: 'other.png' },
          ],
        }),
        [`${hashLike}.png`]: pngBytes(1),
        'other.png': pngBytes(2),
      });

      expect(await service.importFile(zip)).toMatchObject({ outcome: 'added', count: 2 });

      const stamps = packs()[0].stamps;
      expect(stamps.map(({ imageIdentifier, name }) => [imageIdentifier, name])).toEqual([
        [await calcSHA256Async(new Blob([pngBytes(1)])), 'にゃー'],
        [await calcSHA256Async(new Blob([pngBytes(2)])), named],
      ]);
      expect(newlyHeld()).not.toContain(hashLike);
      expect(newlyHeld()).not.toContain(named);
    });

    it('finds a set packed again inside a folder', async () => {
      const zip = zipped({
        [`cats/${STAMP_PACK_ENTRY}`]: description({ name: 'ねこ', stamps: [{ name: 'にゃー', file: 'a.webp' }] }),
        'cats/a.webp': webpBytes(1),
      });

      expect(await service.importFile(zip)).toMatchObject({ outcome: 'added', name: 'ねこ', count: 1 });
    });

    it('adds nothing from a zip it cannot read, one that is no set, or one a later version wrote', async () => {
      const pictures = { 'a.webp': webpBytes(1) };
      const stamps = [{ name: 'にゃー', file: 'a.webp' }];

      expect(await service.importFile(new File(['not a zip'], 'x.zip', { type: 'application/zip' }))).toEqual({
        outcome: 'broken',
      });
      expect(await service.importFile(zipped(pictures))).toEqual({ outcome: 'notAPack' });
      expect(
        await service.importFile(zipped({ ...pictures, [STAMP_PACK_ENTRY]: strToU8(JSON.stringify({ stamps })) }))
      ).toEqual({ outcome: 'notAPack' });
      expect(
        await service.importFile(
          zipped({ ...pictures, [STAMP_PACK_ENTRY]: description({ version: STAMP_PACK_FILE_VERSION + 1, stamps }) })
        )
      ).toEqual({ outcome: 'tooNew' });
      expect(
        await service.importFile(zipped({ ...pictures, [STAMP_PACK_ENTRY]: description({ stamps: 'a.webp' }) }))
      ).toEqual({ outcome: 'broken' });

      expect(packs()).toEqual([]);
      expect(newlyHeld()).toEqual([]);
    });

    it('adds nothing, not even the pictures that are there, where a picture is missing, no picture or too large', async () => {
      const marked = (stamps: unknown) => ({
        name: STAMP_PACK_ENTRY,
        type: 'application/json',
        blob: new Blob([description({ name: 'ねこ', stamps })]),
      });
      const picture = (name: string, blob: Blob): ZipEntry => ({ name, type: blob.type, blob });
      const here = picture('a.webp', new Blob([webpBytes(1)], { type: 'image/webp' }));

      const missing = await service.importEntries([
        marked([
          { name: 'にゃー', file: 'a.webp' },
          { name: 'しゃー', file: 'gone.webp' },
          { name: '', file: 'words.txt' },
        ]),
        here,
        picture('words.txt', new Blob(['not a picture'])),
      ]);
      const tooLarge = await service.importEntries([
        marked([
          { name: 'にゃー', file: 'a.webp' },
          { name: 'でかい', file: 'big.webp' },
        ]),
        here,
        picture('big.webp', sizedBlob(MAX_LOADED_IMAGE_BYTES + 1, 'image/webp')),
      ]);

      expect(missing).toEqual({ outcome: 'missing', names: ['しゃー', 'words.txt'] });
      expect(tooLarge).toEqual({ outcome: 'tooLarge', names: ['でかい'] });
      expect(packs()).toEqual([]);
      expect(newlyHeld()).toEqual([]);
    });

    it('adds no set where the room removed one of its pictures and it may not be put back', async () => {
      const zip = zipped({
        [STAMP_PACK_ENTRY]: description({
          name: 'ねこ',
          stamps: [
            { name: 'にゃー', file: 'a.webp' },
            { name: 'しゃー', file: 'b.webp' },
          ],
        }),
        'a.webp': webpBytes(1),
        'b.webp': webpBytes(2),
      });
      const removed = await calcSHA256Async(new Blob([webpBytes(2)]));
      ImageStorage.instance.markRemoved(removed);
      try {
        expect(await service.importFile(zip)).toEqual({ outcome: 'refused', names: ['しゃー'] });
        expect(packs()).toEqual([]);
      } finally {
        ImageStorage.instance.unmarkRemoved(removed);
      }
    });

    it('lets nobody who may not make a set by hand bring one in', async () => {
      const { pack } = await catsPack();
      const zip = await writtenOut(pack);
      const entries = await readZipEntries(zip);
      pack.destroy();
      canEdit = false;
      const load = vi.spyOn(TestBed.inject(FileArchiver), 'loadImages');

      expect(await service.importFile(zip)).toEqual({ outcome: 'denied' });
      expect(await service.importEntries(entries)).toEqual({ outcome: 'denied' });
      expect(packs()).toEqual([]);
      expect(load).not.toHaveBeenCalled();
    });

    it('says the page wants reloading where the code that unpacks zips could not be fetched', async () => {
      vi.spyOn(TestBed.inject(FileArchiver), 'readZipEntriesAsync').mockRejectedValueOnce(
        new ZipCodeUnavailableError(new TypeError('Failed to fetch'))
      );

      expect(await service.importFile(new File(['PK'], 'x.zip'))).toEqual({ outcome: 'reload' });
    });
  });

  it('says what was added, and why nothing was, in the reader’s language', () => {
    const t = TestBed.inject(TRANSLATE_FN);

    expect(service.messageOf({ outcome: 'added', identifier: 'p', name: 'ねこ', count: 2 })).toBe(
      t('feature.chat.stampPack.imported', { name: 'ねこ', count: 2 })
    );
    expect(service.messageOf({ outcome: 'added', identifier: 'p', name: '', count: 0 })).toContain(
      t('ui.stamp.unnamedPack')
    );
    expect(service.messageOf({ outcome: 'missing', names: ['しゃー', 'words.txt'] })).toContain('しゃー, words.txt');
    expect(service.messageOf({ outcome: 'tooNew' })).toBe(t('feature.chat.stampPack.importFailed.tooNew'));
    expect(service.messageOf({ outcome: 'saved', leftOut: 0 })).toBe('');
    expect(service.messageOf({ outcome: 'saved', leftOut: 1 })).toBe(
      t('feature.chat.stampPack.exportLeftOut', { count: 1 })
    );
    expect(service.messageOf({ outcome: 'reload' })).toBe('');
    for (const outcome of ['denied', 'broken', 'notAPack', 'tooNew'] as const) {
      expect(service.messageOf({ outcome }), outcome).not.toContain('feature.chat');
    }
    for (const outcome of ['nothingHeld', 'failed'] as const) {
      expect(service.messageOf({ outcome }), outcome).not.toContain('feature.chat');
    }
  });
});

import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitStampPackDropped } from '@axe/core/event/domain-events';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ImageFile } from '@axe/core/storage/image-file';
import { STAMP_PACK_ENTRY, STAMP_PACK_MARKER } from '@axe/core/storage/stamp-pack-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { StampPack } from '@axe/domain/chat/stamp-pack';
import { StampPackDropEventHandlerService } from '@axe/features/chat/stamp-pack-panel/stamp-pack-drop-event-handler.service';
import { loadedBy } from '@axe/testing/module-imports';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function setOf(version: number): ZipEntry[] {
  const description = { kind: STAMP_PACK_MARKER, version, name: 'ねこ', stamps: [{ name: 'にゃー', file: 'a.webp' }] };
  return [
    { name: STAMP_PACK_ENTRY, type: 'application/json', blob: new Blob([JSON.stringify(description)]) },
    { name: 'a.webp', type: 'image/webp', blob: new Blob(['webp'], { type: 'image/webp' }) },
  ];
}

describe('StampPackDropEventHandlerService', () => {
  let shown: () => string | undefined;

  const packs = () => ObjectStore.instance.getObjects<StampPack>(StampPack);

  beforeEach(() => {
    for (const pack of packs()) pack.destroy();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(true);
    vi.spyOn(TestBed.inject(FileArchiver), 'loadImages').mockResolvedValue({
      images: [ImageFile.createEmpty('picture-a')],
      oversized: [],
    });
    const snackbar = TestBed.inject(SnackbarService);
    shown = () => snackbar.current()?.message;
    TestBed.inject(StampPackDropEventHandlerService);
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismiss();
    for (const pack of packs()) pack.destroy();
    vi.restoreAllMocks();
  });

  it('adds the set a dropped zip carries as a new set, and says so at the foot of the screen', async () => {
    emitStampPackDropped({ entries: setOf(1) });

    await vi.waitFor(() => expect(shown()).toBeTruthy());
    expect(shown()).toBe(TestBed.inject(TRANSLATE_FN)('feature.chat.stampPack.imported', { name: 'ねこ', count: 1 }));
    expect(packs().map((pack) => [pack.name, pack.stamps.map((stamp) => stamp.imageIdentifier)])).toEqual([
      ['ねこ', ['picture-a']],
    ]);
  });

  it('adds nothing from a set a later version wrote, and says why', async () => {
    emitStampPackDropped({ entries: setOf(99) });

    await vi.waitFor(() => expect(shown()).toBeTruthy());
    expect(shown()).toBe(TestBed.inject(TRANSLATE_FN)('feature.chat.stampPack.importFailed.tooNew'));
    expect(packs()).toEqual([]);
  });

  it('fetches what reads a set with the first set dropped, rather than with the page', () => {
    expect(loadedBy('src/app/features/chat/stamp-pack-panel/stamp-pack-drop-event-handler.service.ts')).not.toContain(
      '@axe/features/chat/stamp-pack-panel/stamp-pack-archive.service'
    );
  });
});

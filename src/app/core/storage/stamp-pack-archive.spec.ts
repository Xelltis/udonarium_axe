import { STAMP_PACK_ENTRY, STAMP_PACK_MARKER, stampPackFolderOf } from '@axe/core/storage/stamp-pack-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { loadedBy } from '@axe/testing/module-imports';

function entry(name: string, text: string): ZipEntry {
  return { name, type: '', blob: new Blob([text]) };
}

const MARKED = JSON.stringify({ kind: STAMP_PACK_MARKER, version: 1, name: 'ねこ', stamps: [] });

describe('stampPackFolderOf', () => {
  it('finds the description of a stamp set at the top of a zip', async () => {
    expect(await stampPackFolderOf([entry('a.webp', 'x'), entry(STAMP_PACK_ENTRY, MARKED)])).toBe('');
  });

  it('finds it packed again inside a folder, passing over the copies a Mac leaves beside it', async () => {
    const entries = [entry(`__MACOSX/cats/._${STAMP_PACK_ENTRY}`, 'x'), entry(`cats/${STAMP_PACK_ENTRY}`, MARKED)];

    expect(await stampPackFolderOf(entries)).toBe('cats/');
  });

  it('reads no zip as a set unless its description says it is one', async () => {
    expect(await stampPackFolderOf([entry('data.xml', '<room />')])).toBeNull();
    expect(await stampPackFolderOf([entry(STAMP_PACK_ENTRY, '{"kind":"something-else"}')])).toBeNull();
    expect(await stampPackFolderOf([entry(STAMP_PACK_ENTRY, 'not json')])).toBeNull();
    expect(await stampPackFolderOf([entry('stamp-pack.json.bak', MARKED)])).toBeNull();
  });

  it('loads nothing when it runs, so telling a zip apart costs a load nothing', () => {
    expect(loadedBy('src/app/core/storage/stamp-pack-archive.ts')).toEqual([]);
  });
});

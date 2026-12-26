import { isXmlCandidateFile } from '@axe/core/storage/file-archiver';
import * as MimeType from '@axe/core/storage/mime-type';
import { packShelf, readShelf } from '@axe/core/storage/shelf-archive';
import { isShelfArchive } from '@axe/core/storage/shelf-list-file';
import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

const PICTURE = new File([new Uint8Array([1, 2, 3])], 'aa.webp', { type: 'image/webp' });

function entry(id: string): ShelfEntry {
  return {
    id,
    kind: 'piece',
    name: `${id}の名前`,
    folder: '敵',
    tag: 'character',
    savedAt: 7,
    textBytes: 1,
    assets: [],
    thumbnail: { type: 'image/webp', bytes: new Uint8Array([9]).buffer },
  };
}

function thing(id: string) {
  return {
    entry: entry(id),
    files: [new File([`<character name="${id}"/>`], 'data.xml', { type: 'text/plain' }), PICTURE],
  };
}

const zipOf = (files: readonly File[], folder = ''): ZipEntry[] =>
  files.map((file) => ({ name: folder + file.name, type: file.type, blob: file }));

describe('a zip of a whole shelf', () => {
  it('gives back what was on it, a picture two things came with packed once', async () => {
    const files = await packShelf([thing('orc'), thing('goblin')]);
    expect(files.filter(({ name }) => /^[0-9a-f]{64}\.webp$/.test(name))).toHaveLength(1);

    const items = (await readShelf(zipOf(files)))!;

    expect(items.map(({ entry }) => [entry.id, entry.name, entry.folder, entry.savedAt])).toEqual([
      ['orc', 'orcの名前', '敵', 7],
      ['goblin', 'goblinの名前', '敵', 7],
    ]);
    expect(items[1].files.map(({ name, type }) => [name, type])).toEqual([
      ['data.xml', 'text/plain'],
      ['aa.webp', 'image/webp'],
    ]);
    expect(await items[1].files[0].text()).toBe('<character name="goblin"/>');
    expect([...new Uint8Array(items[0].entry.thumbnail!.bytes)]).toEqual([9]);
  });

  it('holds nothing a version that knows nothing of shelves would make in its room', async () => {
    const files = await packShelf([thing('orc')]);

    expect(
      files.filter((file) => isXmlCandidateFile(new File([file], file.name, { type: MimeType.type(file.name) })))
    ).toEqual([]);
  });

  it('is told apart from any other zip, and read within a folder it was packed again in', async () => {
    const files = await packShelf([thing('orc')]);

    expect(await isShelfArchive(zipOf(files, '自分の棚/'))).toBe(true);
    expect(await readShelf(zipOf(files, '自分の棚/'))).toHaveLength(1);
    expect(await isShelfArchive(zipOf([PICTURE]))).toBe(false);
    expect(await isShelfArchive(zipOf([new File(['{"kind":"other","things":[]}'], 'shelf.json')]))).toBe(false);
    expect(await readShelf(zipOf([new File(['not json'], 'shelf.json')]))).toBeNull();
  });

  it('passes over a thing whose files are not all there, and one listed as something it is not', async () => {
    const files = await packShelf([thing('orc'), thing('goblin')]);
    const list = JSON.parse(await files[0].text()) as { things: Record<string, unknown>[] };
    list.things.push({ ...list.things[0], id: 'odd', kind: 'copied' });
    const zip = zipOf([new File([JSON.stringify(list)], 'shelf.json'), ...files.slice(1)]).filter(
      ({ name }) => name !== '1-data.xml.shelf'
    );

    expect((await readShelf(zip))!.map(({ entry }) => entry.id)).toEqual(['orc']);
  });
});

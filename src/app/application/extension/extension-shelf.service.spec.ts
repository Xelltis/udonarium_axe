import { TestBed } from '@angular/core/testing';
import { ExtensionShelfService, type HeldExtension } from '@axe/application/extension/extension-shelf.service';
import { createZipBlob } from '@axe/core/storage/zip-archive';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ExtensionShelfService', () => {
  let shelf: ExtensionShelfService;
  const zipOf = (files: Record<string, string | Uint8Array<ArrayBuffer>>) =>
    createZipBlob(Object.entries(files).map(([name, content]) => new File([content], name)));
  const MANIFEST = JSON.stringify({ id: 'a', name: '命中表', tools: ['get_room', 'send_chat'] });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    shelf = TestBed.inject(ExtensionShelfService);
  });

  it('reads an extension out of its zip, lets it do nothing, and holds its files as its page needs them', async () => {
    const zip = await zipOf({
      'extension.json': MANIFEST,
      'index.html': '<p>表</p>',
      'face.png': new Uint8Array([1, 2, 3]),
      '../outside.js': 'x',
    });
    const opened = (await shelf.open(zip)) as HeldExtension;
    expect(opened).toMatchObject({ id: 'a', granted: [], hosts: [], url: '' });
    expect(Object.keys(opened.files).sort()).toEqual(['extension.json', 'face.png', 'index.html']);
    expect(opened.files['index.html']).toEqual({ words: '<p>表</p>' });
    expect(opened.files['face.png']).toEqual({ address: 'data:image/png;base64,AQID' });
  });

  it('says why a file is none', async () => {
    expect(await shelf.open(new Blob(['no zip']))).toBe('unread');
    expect(await shelf.open(await zipOf({ 'index.html': '' }))).toBe('missing');
    expect(await shelf.open(await zipOf({ 'extension.json': '{' }))).toBe('missing');
    expect(await shelf.open(await zipOf({ 'extension.json': MANIFEST }))).toBe('noEntry');
    expect(await shelf.bring('http://plain.example/a.zip')).toBe('unusable');
  });

  it('turns away one that would unpack to more than is taken in, before it is unpacked', async () => {
    const zip = await zipOf({ 'extension.json': MANIFEST, 'index.html': '0'.repeat(21 * 1024 * 1024) });
    expect(zip.size).toBeLessThan(1024 * 1024);
    expect(await shelf.open(zip)).toBe('tooLarge');
  });
});

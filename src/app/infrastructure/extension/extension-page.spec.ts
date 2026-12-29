import type { ExtensionFile } from '@axe/domain/extension/extension-frame';
import { extensionPage } from '@axe/infrastructure/extension/extension-page';

const page = (files: Record<string, string | { address: string }>, entry = 'index.html') =>
  extensionPage(
    entry,
    new Map<string, ExtensionFile>(
      Object.entries(files).map(([path, file]) => [path, typeof file === 'string' ? { words: file } : file])
    )
  );

describe('the page of an extension', () => {
  it('has every file of its own written into it, after the way to call Axe', () => {
    const written = page({
      'index.html':
        '<link rel="stylesheet" href="a/style.css"><img src="face.png"><img src="https://x.example/p.png"><script src="main.js"></script>',
      'a/style.css': 'body { background: url("../face.png") }',
      'face.png': { address: 'data:image/png;base64,AA' },
      'main.js': 'axe.call("get_room"); const end = "</script>";',
    })!;
    expect(written).toContain('background: url("data:image/png;base64,AA")');
    expect(written).toContain('<img src="data:image/png;base64,AA">');
    expect(written).toContain('https://x.example/p.png');
    expect(written).toContain('const end = "<\\/script>"');
    expect(written).not.toContain('src="main.js"');
    expect(written.indexOf('window.axe')).toBeLessThan(written.indexOf('axe.call("get_room")'));
  });

  it('leaves out a script that did not come with it, and is no page without its entry', () => {
    const written = page({
      'index.html': '<script src="https://x.example/evil.js"></script><script src="none.js"></script>',
    })!;
    expect(written).not.toContain('evil.js');
    expect(written).not.toContain('none.js');
    expect(page({})).toBeNull();
    expect(page({ 'index.html': { address: 'data:,' } })).toBeNull();
  });
});

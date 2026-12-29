import { extensionDocument, extensionPolicy, resolved } from '@axe/domain/extension/extension-frame';

describe('the page an extension runs in', () => {
  it('reaches nothing but the sites it was let reach, and opens no frame', () => {
    expect(extensionPolicy([])).toContain("connect-src 'none'");
    const policy = extensionPolicy(['https://api.example.com']);
    expect(policy).toContain('connect-src https://api.example.com;');
    expect(policy).toContain("frame-src 'none'");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("form-action 'none'");
  });

  it('holds the page of the extension as words that cannot break out of it', () => {
    const page = '<!doctype html><script>alert("</script><script>parent.steal()")</script>$& $1';
    const written = extensionDocument(page, []);
    expect(written.match(/<script>/g)).toHaveLength(1);
    expect(written.match(/<\/script>/g)).toHaveLength(1);
    expect(written).toContain('sandbox="allow-scripts allow-forms"');
    const held = /inner\.srcdoc = (".*");/.exec(written)![1];
    expect(JSON.parse(held)).toBe(page);
  });

  it('finds a file by how another names it, and none outside the zip', () => {
    expect(resolved('index.html', 'main.js')).toBe('main.js');
    expect(resolved('pages/index.html', '../css/a.css?v=1')).toBe('css/a.css');
    expect(resolved('pages/index.html', '/a.js')).toBe('a.js');
    expect(resolved('index.html', '../../a.js')).toBe('a.js');
    expect(
      ['https://x.example/a.js', '//x.example/a.js', 'data:text/js,1', ''].map((at) => resolved('i.html', at))
    ).toEqual(['', '', '', '']);
  });
});

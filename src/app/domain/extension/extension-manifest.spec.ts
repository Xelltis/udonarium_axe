import { isExtensionPath, readExtensionManifest } from '@axe/domain/extension/extension-manifest';

describe('what an extension says of itself', () => {
  it('is read with what may be shown and used of it, and goes by its id where it has no name', () => {
    const read = readExtensionManifest({
      id: 'axe.hit-table',
      version: ' 1.0.0 ',
      tools: ['roll_dice', 'roll_dice', 7, ''],
      hosts: ['https://api.example.com/v1?x=1', 'http://plain.example', 'https://a b', 'javascript:alert(1)', null],
    });
    expect(read).toEqual({
      id: 'axe.hit-table',
      name: 'axe.hit-table',
      version: '1.0.0',
      description: '',
      author: '',
      entry: 'index.html',
      tools: ['roll_dice'],
      hosts: ['https://api.example.com'],
    });
  });

  it('is turned away where it cannot be told from others or opened', () => {
    expect([null, [], 'x', {}].map(readExtensionManifest)).toEqual(['missing', 'missing', 'missing', 'noId']);
    expect(readExtensionManifest({ id: '../up' })).toBe('noId');
    for (const entry of ['main.js', '../index.html', '/index.html', 'https://elsewhere.example/index.html']) {
      expect(readExtensionManifest({ id: 'a', entry })).toBe('noEntry');
    }
  });

  it('names files within its zip and nothing outside it', () => {
    expect(['index.html', 'a/b.js', 'a..b.js'].every(isExtensionPath)).toBe(true);
    expect(['', '/a', '../a', 'a/../b', 'a/./b', 'a\\b', 'c:/a'].some(isExtensionPath)).toBe(false);
  });
});

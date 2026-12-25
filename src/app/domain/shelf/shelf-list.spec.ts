import type { ShelfEntry } from '@axe/core/storage/shelf-store';
import { shelfFolderNames, shelfFoldersOf, shelfTwinOf, shelfUsage } from '@axe/domain/shelf/shelf-list';

function entry(name: string, extra: Partial<ShelfEntry> = {}): ShelfEntry {
  return {
    id: name,
    kind: 'piece',
    name,
    folder: '',
    tag: 'character',
    savedAt: 1,
    textBytes: 10,
    assets: [],
    ...extra,
  };
}

describe('what the shelf lists', () => {
  it('files things of one kind by folder, those in none first and the newest first in each', () => {
    const entries = [
      entry('ミナ', { folder: '自分のPC', savedAt: 1 }),
      entry('アキラ', { folder: '自分のPC', savedAt: 5 }),
      entry('ゴブリン'),
      entry('岩', { kind: 'thing', tag: 'terrain' }),
    ];

    expect(
      shelfFoldersOf(entries, 'piece', '').map(({ name, entries }) => [name, entries.map(({ id }) => id)])
    ).toEqual([
      ['', ['ゴブリン']],
      ['自分のPC', ['アキラ', 'ミナ']],
    ]);
    expect(shelfFolderNames(entries, 'piece')).toEqual(['自分のPC']);
  });

  it('finds by every word in the name or the folder, whatever width it is written in', () => {
    const entries = [entry('ORC 隊長', { folder: '敵' }), entry('orc', { folder: '味方' })];

    expect(
      shelfFoldersOf(entries, 'piece', 'ｏｒｃ　敵').flatMap(({ entries }) => entries.map(({ id }) => id))
    ).toEqual(['ORC 隊長']);
  });

  it('lists neither what was taken off nor what was last copied, nor counts them', () => {
    const picture = { key: 'aa', size: 100 };
    const entries = [
      entry('ミナ', { assets: [picture, { key: 'bb', size: 7 }] }),
      entry('アキラ', { assets: [picture] }),
      entry('消した', { removedAt: 3, assets: [{ key: 'cc', size: 1000 }] }),
      entry('copied-0', { kind: 'copied', assets: [{ key: 'dd', size: 1000 }] }),
    ];

    expect(shelfFoldersOf(entries, 'piece', '').flatMap(({ entries }) => entries)).toHaveLength(2);
    expect(shelfUsage(entries)).toEqual({ count: 2, bytes: 127 });
  });

  it('finds the newest thing of the same kind and name, and none for a thing with no name', () => {
    const entries = [
      entry('old', { name: 'ミナ', savedAt: 1 }),
      entry('new', { name: 'ミナ', savedAt: 2 }),
      entry('gone', { name: 'ミナ', savedAt: 9, removedAt: 10 }),
      entry('note', { name: 'ミナ', kind: 'thing', tag: 'text-note', savedAt: 9 }),
      entry('nameless', { name: '' }),
    ];

    expect(shelfTwinOf(entries, { kind: 'piece', tag: 'character', name: 'ミナ' })?.id).toBe('new');
    expect(shelfTwinOf(entries, { kind: 'thing', tag: 'card', name: 'ミナ' })).toBeNull();
    expect(shelfTwinOf(entries, { kind: 'piece', tag: 'character', name: '' })).toBeNull();
  });
});

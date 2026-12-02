import { BuiltinStamp } from '@axe/domain/chat/stamp-catalog';
import { NamedRoomStamp, searchStamps } from '@axe/domain/chat/stamp-search';

const NAMES: Readonly<Record<string, string>> = {
  'sfx:laugh': '笑',
  'sfx:shock': 'ショック',
  'sfx:idea': 'ひらめき',
  'seal:lol': '笑',
  'feel:laugh': '笑う',
  'explore:idea': 'ひらめいた!',
};

function nameOf(stamp: BuiltinStamp): string {
  return NAMES[stamp.id] ?? '';
}

const ROOM: readonly NamedRoomStamp[] = [
  { stampId: 'image:cat', name: 'ネコ笑い' },
  { stampId: 'image:dog', name: 'Happy Dog' },
];

describe('searchStamps', () => {
  it('finds the stamps whose names hold the word, across every family and then the room’s sets', () => {
    expect(searchStamps('笑', nameOf, ROOM)).toEqual(['sfx:laugh', 'seal:lol', 'feel:laugh', 'image:cat']);
  });

  it('finds a part of a name, and nothing by a word that only means the same', () => {
    expect(searchStamps('ひらめ', nameOf, ROOM)).toEqual(['sfx:idea', 'explore:idea']);
    expect(searchStamps('ひらめく', nameOf, ROOM)).toEqual([]);
  });

  it('reads full and half widths, capitals and small letters, and hiragana and katakana as the same', () => {
    expect(searchStamps('しょっく', nameOf, ROOM)).toEqual(['sfx:shock']);
    expect(searchStamps('ＨＡＰＰＹ', nameOf, ROOM)).toEqual(['image:dog']);
    expect(searchStamps('ﾈｺ', nameOf, ROOM)).toEqual(['image:cat']);
    expect(searchStamps('ねこ', nameOf, ROOM)).toEqual(['image:cat']);
  });

  it('finds only the stamps that hold every word of the search', () => {
    expect(searchStamps('happy dog', nameOf, ROOM)).toEqual(['image:dog']);
    expect(searchStamps('dog ねこ', nameOf, ROOM)).toEqual([]);
  });

  it('finds a stamp of the room once, under whichever of its sets names it so', () => {
    const twice = [...ROOM, { stampId: 'image:cat', name: '招き猫' }];

    expect(searchStamps('ねこ', nameOf, twice)).toEqual(['image:cat']);
    expect(searchStamps('招き', nameOf, twice)).toEqual(['image:cat']);
  });

  it('finds none for a word no stamp is named with', () => {
    expect(searchStamps('ドラゴン', nameOf, ROOM)).toEqual([]);
  });

  it('searches for nothing while nothing but spaces is typed', () => {
    expect(searchStamps('', nameOf, ROOM)).toBeNull();
    expect(searchStamps(' 　 ', nameOf, ROOM)).toBeNull();
  });
});

import { answersSearch, foundBy, readShelfWords } from '@axe/domain/map-editor/shelf-search';

const WORDS = readShelfWords('椅子=いす チェア;寝台=ベッド; ;壊れた;棚=たな');

describe('the search of the shelf', () => {
  it('finds a thing by its name, its reading and another word for it, in either kana', () => {
    const chair = foundBy('長椅子', WORDS);
    for (const sought of ['椅子', 'いす', 'イス', 'ﾁｪｱ', ' チェア ', ''])
      expect(answersSearch(chair, sought)).toBe(true);
    expect(answersSearch(chair, 'ベッド')).toBe(false);
  });

  it('asks for every word looked for', () => {
    const shelf = foundBy('衣装棚', WORDS);
    expect(answersSearch(shelf, '衣装 たな')).toBe(true);
    expect(answersSearch(shelf, '本 たな')).toBe(false);
  });

  it('reads past a line of the dictionary that says nothing', () => {
    expect(WORDS.map(({ part }) => part)).toEqual(['椅子', '寝台', '棚']);
  });
});

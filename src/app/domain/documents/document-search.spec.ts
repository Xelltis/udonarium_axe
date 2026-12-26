import { hitsOnPage, placesOf } from '@axe/domain/documents/document-search';

describe('hitsOnPage', () => {
  it('finds words whichever way they were typed, and across the gaps a document sets its letters with', () => {
    const [hit] = hitsOnPage(3, '第2話 地下 水 路。水門を開くには、 合 言葉 が要る。', '合言葉');

    expect(hit).toEqual({
      page: 3,
      before: '話 地下 水 路。水門を開くには、 ',
      hit: '合 言葉',
      after: ' が要る。',
    });
    expect(hitsOnPage(1, 'ＧＡＴＥ of the Moon', 'gate of')[0].hit).toBe('ＧＡＴＥ of');
  });

  it('tells each place on the page in turn, and no more of one page than a few', () => {
    expect(hitsOnPage(1, '鍵と鍵', '鍵').map(({ before }) => before)).toEqual(['', '鍵と']);
    expect(hitsOnPage(1, '鍵'.repeat(40), '鍵')).toHaveLength(5);
  });

  it('finds nothing for nothing looked for, or for what is not there', () => {
    expect(hitsOnPage(1, '鍵', ' 　')).toEqual([]);
    expect(hitsOnPage(1, '鍵', '扉')).toEqual([]);
    expect(hitsOnPage(1, '', '扉')).toEqual([]);
  });

  it('keeps a letter of two units whole', () => {
    expect(hitsOnPage(1, 'その𠮷野家', '𠮷')[0]).toMatchObject({ before: 'その', hit: '𠮷', after: '野家' });
    expect(placesOf('𠮷 𠮷', '𠮷𠮷')).toEqual([[0, 5]]);
  });
});

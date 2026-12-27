import { referenceSites, withoutReferences } from '@axe/domain/chat/chat-reference';

describe('referenceSites', () => {
  it('places each reference and reads its name in half-width', () => {
    const text = '2d6+{筋力}+ｔ｛ＨＰ＾｝';
    const sites = referenceSites(text);
    expect(sites.map((site) => [text.slice(site.from, site.to), site.name, site.targeted, site.useMax])).toEqual([
      ['{筋力}', '筋力', false, false],
      ['ｔ｛ＨＰ＾｝', 'HP', true, true],
    ]);
  });

  it('finds the same references however often it is asked', () => {
    expect(referenceSites('{a} {b}')).toHaveLength(2);
    expect(referenceSites('{a} {b}')).toHaveLength(2);
  });
});

describe('withoutReferences', () => {
  it('takes a reference named after another out whole, however deep, and leaves a brace that closes nothing', () => {
    expect(withoutReferences('2d+{命中力修正}+{t{分類}命中}')).toBe('2d++');
    expect(withoutReferences('{対{{属性}t｛分類｝}特攻}+t{回避}')).toBe('+');
    expect(withoutReferences('2d+{命中')).toBe('2d+{命中');
  });
});

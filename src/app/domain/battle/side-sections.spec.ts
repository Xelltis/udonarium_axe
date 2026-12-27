import { sectionsBySide, tellsSides } from '@axe/domain/battle/side-sections';

describe('sectionsBySide', () => {
  const sides: Record<string, 'left' | 'right' | null> = { a: 'right', b: null, c: 'left', d: 'right', e: 'left' };

  it('gathers the items under left, right and then neither, each keeping the order the list had', () => {
    expect(sectionsBySide(['a', 'b', 'c', 'd', 'e'], (item) => sides[item])).toEqual([
      { side: 'left', items: ['c', 'e'] },
      { side: 'right', items: ['a', 'd'] },
      { side: 'none', items: ['b'] },
    ]);
  });

  it('leaves out a side nothing stands on, and holds nothing for an empty list', () => {
    expect(sectionsBySide(['b', 'a'], (item) => sides[item]).map((section) => section.side)).toEqual(['right', 'none']);
    expect(sectionsBySide([], () => null)).toEqual([]);
  });
});

describe('tellsSides', () => {
  it('heads the sections where anything listed stands on a side', () => {
    expect(tellsSides(sectionsBySide(['a'], () => 'left'))).toBe(true);
    expect(tellsSides(sectionsBySide(['a', 'b'], (item) => (item === 'a' ? 'right' : null)))).toBe(true);
  });

  it('heads nothing before the sides are drawn up, all standing on neither', () => {
    expect(tellsSides(sectionsBySide(['a', 'b'], () => null))).toBe(false);
    expect(tellsSides([])).toBe(false);
  });
});

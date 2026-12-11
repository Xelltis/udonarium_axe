import { nearestName } from '@axe/domain/chat-syntax/near-name';

describe('nearestName', () => {
  it('finds a name that reads the same once width, case and the kind of kana are set aside', () => {
    expect(nearestName('こうげき', ['防御', 'コウゲキ'])).toBe('コウゲキ');
    expect(nearestName('ｈｐ', ['MP', 'HP'])).toBe('HP');
  });

  it('finds a name one character away, added, taken away or changed', () => {
    expect(nearestName('攻撃', ['防御', '攻撃1'])).toBe('攻撃1');
    expect(nearestName('攻撃力', ['攻撃'])).toBe('攻撃');
    expect(nearestName('命中力', ['命中値'])).toBe('命中値');
  });

  it('takes a name that reads the same before one a character away, and the first of those as close', () => {
    expect(nearestName('こうげき', ['こうげきA', 'コウゲキ'])).toBe('コウゲキ');
    expect(nearestName('攻撃', ['攻撃1', '攻撃2'])).toBe('攻撃1');
  });

  it('finds none two characters away, nor one character away from a name of one character', () => {
    expect(nearestName('攻撃', ['攻撃力値'])).toBeNull();
    expect(nearestName('力', ['技'])).toBeNull();
    expect(nearestName('力', ['ﾁｶﾗ', 'ちから'])).toBeNull();
  });

  it('never offers the name itself', () => {
    expect(nearestName('攻撃', ['攻撃'])).toBeNull();
  });
});

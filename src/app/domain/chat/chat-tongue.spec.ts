import { believedTongue, partRoll, readsAlike, tongueByLetters, translatorTongue } from '@axe/domain/chat/chat-tongue';

describe('tongueByLetters', () => {
  it.each([
    ['扉を開けます', 'ja'],
    ['HPを3回復', 'ja'],
    ['문을 천천히 엽니다', 'ko'],
  ])('tells the language of %s by its letters', (text, tongue) => {
    expect(tongueByLetters(text)).toEqual({ tongue });
  });

  it.each(['I open the door', 'アリス attacks the goblin by the gate', '你打開門了嗎', 'Je cherche la porte'])(
    'has the language of %s guessed at',
    (text) => {
      expect(tongueByLetters(text)).toBe('ask');
    }
  );

  it.each(['2d6+3', '(3)', 'https://example.com/a-long-page', '👍'])(
    'tells no language of %s, which has no words',
    (text) => {
      expect(tongueByLetters(text)).toEqual({ tongue: null });
    }
  );
});

describe('a line in Chinese characters alone', () => {
  it.each(['了解', '攻撃成功', '小心前面有陷阱'])('may be in either language, as %s', (text) => {
    expect(tongueByLetters(text)).toBe('either');
  });
});

describe('believedTongue', () => {
  it('believes a sure guess alone', () => {
    expect(believedTongue({ tongue: 'en', sureness: 0.9 })).toBe('en');
    expect(believedTongue({ tongue: 'en', sureness: 0.38 })).toBeNull();
    expect(believedTongue(null)).toBeNull();
  });
});

describe('readsAlike', () => {
  it('takes either way of writing Chinese as one language, and no other two', () => {
    expect(readsAlike('zh-Hant', 'zh')).toBe(true);
    expect(readsAlike('ja', 'zh')).toBe(false);
  });
});

describe('translatorTongue', () => {
  it('names simplified Chinese as the browser does', () => {
    expect(['zh-Hans', 'zh-Hant', 'ja'].map(translatorTongue)).toEqual(['zh', 'zh-Hant', 'ja']);
  });
});

describe('partRoll', () => {
  it.each([
    ['1D100<=50 [Spot Hidden]', '1D100<=50', '[Spot Hidden]'],
    ['2d6+3 Attack the gate', '2d6+3', 'Attack the gate'],
    ['CC<=65', 'CC<=65', ''],
    ['3 goblins at the gate', '', '3 goblins at the gate'],
    ['I roll 2d6', '', 'I roll 2d6'],
  ])('parts %s', (text, roll, words) => {
    expect(partRoll(text)).toEqual({ roll, words });
  });
});

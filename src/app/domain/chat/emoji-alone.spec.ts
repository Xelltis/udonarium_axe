import { emojiAloneCount, LARGE_EMOJI_MAX } from '@axe/domain/chat/emoji-alone';

describe('emojiAloneCount()', () => {
  it('counts a line of emoji, one by one', () => {
    expect(emojiAloneCount('👍')).toBe(1);
    expect(emojiAloneCount('🎉🎉')).toBe(2);
    expect(emojiAloneCount('🎉'.repeat(LARGE_EMOJI_MAX))).toBe(8);
    expect(emojiAloneCount('🎉'.repeat(LARGE_EMOJI_MAX + 1))).toBe(9);
  });

  it('passes over the space and the breaks between them', () => {
    expect(emojiAloneCount(' 👍 \n🎉　')).toBe(2);
    expect(emojiAloneCount('👍\n\n👍\t👍')).toBe(3);
  });

  it('reads nothing of a line with a letter, a digit or a sign among the emoji', () => {
    expect(emojiAloneCount('👍OK')).toBeNull();
    expect(emojiAloneCount('いいね👍')).toBeNull();
    expect(emojiAloneCount('👍2')).toBeNull();
    expect(emojiAloneCount('👍!')).toBeNull();
    expect(emojiAloneCount('🎉 ありがとう 🎉')).toBeNull();
  });

  it('reads nothing of a line with nothing in it, or only space', () => {
    expect(emojiAloneCount('')).toBeNull();
    expect(emojiAloneCount(' \n　')).toBeNull();
  });

  it('counts an emoji with a skin tone as one', () => {
    expect(emojiAloneCount('\u{1F44D}\u{1F3FD}')).toBe(1);
    expect(emojiAloneCount('\u{1F44B}\u{1F3FB}\u{1F44B}\u{1F3FF}')).toBe(2);
  });

  it('counts emoji joined into one, a family or a trade, as one', () => {
    expect(emojiAloneCount('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}')).toBe(1);
    expect(emojiAloneCount('\u{1F469}\u200D⚕\uFE0F')).toBe(1);
    expect(emojiAloneCount('\u{1F9D1}\u{1F3FD}\u200D\u{1F680}')).toBe(1);
    expect(emojiAloneCount('\u{1F3F3}\uFE0F\u200D\u{1F308}')).toBe(1);
  });

  it('counts a flag of two regional letters as one, and of tags as one', () => {
    expect(emojiAloneCount('\u{1F1EF}\u{1F1F5}')).toBe(1);
    expect(emojiAloneCount('\u{1F1EF}\u{1F1F5}\u{1F1FA}\u{1F1F8}')).toBe(2);
    expect(emojiAloneCount('\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}')).toBe(1);
  });

  it('reads nothing of one regional letter standing alone', () => {
    expect(emojiAloneCount('\u{1F1EF}')).toBeNull();
  });

  it('counts a key cap as one', () => {
    expect(emojiAloneCount('1\uFE0F\u20E3')).toBe(1);
    expect(emojiAloneCount('#\uFE0F\u20E3*\uFE0F\u20E3')).toBe(2);
  });

  it('counts a sign asked to be drawn as an emoji as one', () => {
    expect(emojiAloneCount('❤\uFE0F')).toBe(1);
    expect(emojiAloneCount('☺\uFE0F')).toBe(1);
    expect(emojiAloneCount('©\uFE0F')).toBe(1);
  });

  it('reads nothing of digits, `#` or `*` alone', () => {
    expect(emojiAloneCount('1')).toBeNull();
    expect(emojiAloneCount('123')).toBeNull();
    expect(emojiAloneCount('#')).toBeNull();
    expect(emojiAloneCount('*')).toBeNull();
    expect(emojiAloneCount('# * 1')).toBeNull();
  });

  it('reads nothing of signs drawn as letters, or asked to be', () => {
    expect(emojiAloneCount('©')).toBeNull();
    expect(emojiAloneCount('☺')).toBeNull();
    expect(emojiAloneCount('!?')).toBeNull();
    expect(emojiAloneCount('→♪')).toBeNull();
    expect(emojiAloneCount('❤\uFE0E')).toBeNull();
    expect(emojiAloneCount('\u{1F600}\uFE0E')).toBeNull();
  });

  it('reads nothing of an emoji written with the marks of a decoration, a ruby or a stamp', () => {
    expect(emojiAloneCount('**👍**')).toBeNull();
    expect(emojiAloneCount('｜👍《いいね》')).toBeNull();
    expect(emojiAloneCount('👍［了解:seal:ok］')).toBeNull();
    expect(emojiAloneCount('👍 https://example.com')).toBeNull();
  });
});

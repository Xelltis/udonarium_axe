import { effectLandsOnSpeaker } from '@axe/domain/effect/effect-chat-landing';

describe('effectLandsOnSpeaker', () => {
  it('lands on the speaker for a buff of their own', () => {
    expect(effectLandsOnSpeaker('&!剛力/攻撃/+/2/3 《強化》')).toBe(true);
    expect(effectLandsOnSpeaker('&かばう/1 《盾》')).toBe(true);
    expect(effectLandsOnSpeaker('＆！剛力/攻撃+2/3 《強化》')).toBe(true);
    expect(effectLandsOnSpeaker('&+!剛力/攻撃+2/3 《強化》')).toBe(true);
  });

  it('lands on the speaker for a buff of their own paid for with their own resources', () => {
    expect(effectLandsOnSpeaker(':MP-3 &!剛力/攻撃+2/3 《強化》')).toBe(true);
    expect(effectLandsOnSpeaker(':MP-3&!剛力/攻撃+2/3 《強化》')).toBe(true);
  });

  it('lands on the speaker for a secret buff of their own', () => {
    expect(effectLandsOnSpeaker('s&!剛力/攻撃+2/3 《強化》')).toBe(true);
  });

  it('goes to what is aimed at for a line that moves the speaker’s resources alone', () => {
    expect(effectLandsOnSpeaker(':MP-3 《爆炎》')).toBe(false);
    expect(effectLandsOnSpeaker('2d6+3 《爆炎》')).toBe(false);
    expect(effectLandsOnSpeaker('《爆炎》')).toBe(false);
  });

  it('goes to what is aimed at for a line that aims a buff or a resource change', () => {
    expect(effectLandsOnSpeaker('t&!毒/:HP/-/3/3 《毒霧》')).toBe(false);
    expect(effectLandsOnSpeaker('ｔ＆毒/3 《毒霧》')).toBe(false);
    expect(effectLandsOnSpeaker('&!剛力/攻撃+2/3 t:HP-5 《爆炎》')).toBe(false);
    expect(effectLandsOnSpeaker('&!剛力/攻撃+2/3 t&毒/3 《爆炎》')).toBe(false);
  });

  it('goes to what is aimed at for a sweep, which takes a buff off every piece and is none of the speaker’s own', () => {
    expect(effectLandsOnSpeaker('&&毒- 《浄化》')).toBe(false);
    expect(effectLandsOnSpeaker('《浄化》 &&毒-')).toBe(false);
  });

  it('reads a round command and a word with an ampersand in it as no buff', () => {
    expect(effectLandsOnSpeaker('&T 《爆炎》')).toBe(false);
    expect(effectLandsOnSpeaker('S&W を構える 《爆炎》')).toBe(false);
  });
});

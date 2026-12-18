import { ChatMessage } from '@axe/domain/chat/chat-message';
import { portraitCueOf } from '@axe/domain/chat/portrait-cue';
import { portraitMotionOf } from '@axe/domain/visual-novel/portrait-motion';
import { encodeVnEmote, VN_EMOTE_DEFAULT } from '@axe/domain/visual-novel/vn-emote';

describe('what a line asks of the portrait it stands in a chat window', () => {
  function line(fields: Partial<Record<string, unknown>> = {}, text = '行くぞ'): ChatMessage {
    const message = new ChatMessage();
    message.text = text;
    Object.assign(message, { from: 'me', name: 'ヒロ', imageIdentifier: 'hero.png', imagePos: 3, ...fields });
    return message;
  }

  it('asks the portrait in the place the line stands it for the motion and the mark the line is staged with', () => {
    const staged = encodeVnEmote({ ...VN_EMOTE_DEFAULT, portraitEmote: 'jump', emotionMark: 'surprise' });
    expect(portraitCueOf(line({ vnEmote: staged }))).toEqual({
      pos: 3,
      portraitEmote: 'jump',
      emotionMark: 'surprise',
    });
    expect(portraitCueOf(line())).toEqual({ pos: 3, portraitEmote: 'none', emotionMark: 'none' });
  });

  it('reads the staging an older line wrote at its end', () => {
    expect(portraitCueOf(line({}, 'よし 〔ジャンプ・！〕'))).toEqual({
      pos: 3,
      portraitEmote: 'jump',
      emotionMark: 'surprise',
    });
  });

  it('asks nothing of a line that stands no portrait: a whisper, no picture, no place, a deleted line', () => {
    expect(portraitCueOf(line({ to: 'you' }))).toBeNull();
    expect(portraitCueOf(line({ imageIdentifier: '' }))).toBeNull();
    expect(portraitCueOf(line({ imagePos: undefined }))).toBeNull();
    expect(portraitCueOf(line({ imagePos: 12 }))).toBeNull();
    expect(portraitCueOf(line({ pseudoDeletedAt: 5 }))).toBeNull();
  });

  it('asks nothing of the tool’s answers, nor of the narration, places and scene changes of novel mode', () => {
    expect(portraitCueOf(line({ from: 'System-BCDice', tag: 'system' }))).toBeNull();
    for (const kind of ['narration', 'location', 'scene'] as const) {
      expect(portraitCueOf(line({ vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, kind }) }))).toBeNull();
    }
  });
});

describe('how a portrait moves for a line', () => {
  it('moves as the line asks, whether the reader has the hop on or not', () => {
    expect(portraitMotionOf('tremble', true)).toBe('tremble');
    expect(portraitMotionOf('tremble', false)).toBe('tremble');
  });

  it('hops for a line that asks for no motion while the reader has the hop on, and stands still otherwise', () => {
    expect(portraitMotionOf('none', true)).toBe('hop');
    expect(portraitMotionOf('none', false)).toBe('none');
  });

  it('starts once at the sudden ！？ of a line that asks for no motion, whatever the reader’s hop', () => {
    expect(portraitMotionOf('none', true, 'shock')).toBe('jolt');
    expect(portraitMotionOf('none', false, 'shock')).toBe('jolt');
  });

  it('lets the motion a line asks for win over the start of its ！？', () => {
    expect(portraitMotionOf('tremble', false, 'shock')).toBe('tremble');
  });

  it('does not start at any other mark', () => {
    expect(portraitMotionOf('none', false, 'surprise')).toBe('none');
    expect(portraitMotionOf('none', true, 'question')).toBe('hop');
  });
});

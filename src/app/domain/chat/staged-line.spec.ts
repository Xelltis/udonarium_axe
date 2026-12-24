import { ChatMessage } from '@axe/domain/chat/chat-message';
import { OUT_OF_STORY_TAG } from '@axe/domain/chat/constants';
import { SPEECH_BUBBLE_MAX_LETTERS } from '@axe/domain/chat/speech-bubble';
import { type StagedLine, stagedLineOf } from '@axe/domain/chat/staged-line';
import { joinStampLine } from '@axe/domain/chat/stamp-line';
import { encodeVnEmote, VN_EMOTE_DEFAULT } from '@axe/domain/visual-novel/vn-emote';

describe('the lines that come up over the portraits of a docked chat', () => {
  function line(fields: Partial<Record<string, unknown>> = {}, text = '行くぞ'): ChatMessage {
    const message = new ChatMessage();
    message.text = text;
    Object.assign(message, { from: 'me', name: 'ヒロ', imageIdentifier: 'hero.png', imagePos: 3, ...fields });
    return message;
  }

  function answer(fields: Partial<Record<string, unknown>> = {}, text = '(2D6) ＞ 7[3,4] ＞ 7'): ChatMessage {
    return line(
      { from: 'System-BCDice', originFrom: 'me', tag: 'system', imageIdentifier: '', imagePos: undefined, ...fields },
      text
    );
  }

  /** What comes up of a line whose words are kept as they are written. */
  function comesUpAs(said: ChatMessage, rollSource: ChatMessage | null, followsWords = true): StagedLine | null {
    return stagedLineOf(said, rollSource, (text) => text, followsWords);
  }

  it('shows what a character standing in a place says, over its place, under its name, in the shape it is said in', () => {
    expect(comesUpAs(line({}, '剣を抜く。「かかってこい！」'), null)).toEqual({
      pos: 3,
      name: 'ヒロ',
      text: 'かかってこい！',
      stamp: null,
      shape: 'shout',
      animation: 'none',
      portraitEmote: 'none',
      emotionMark: 'none',
      messBubbleLight: '',
      messBubbleDark: '',
    });
  });

  it('sits in the bubble the line asked for, and an answer to a roll in that of the line it answers', () => {
    const asked = { messBubbleLight: '#ffeeee', messBubbleDark: '#552222' };
    expect(comesUpAs(line(asked), null)).toMatchObject(asked);
    expect(comesUpAs(answer(), line(asked))).toMatchObject(asked);
  });

  it('draws a line plainly where balloons do not follow the words, and still as picked for it by hand', () => {
    const shouted = encodeVnEmote({ ...VN_EMOTE_DEFAULT, shape: 'shout' });
    expect(comesUpAs(line({}, '「かかってこい！」'), null, false)).toMatchObject({ shape: 'normal' });
    expect(comesUpAs(line({ vnEmote: shouted }), null, false)).toMatchObject({ shape: 'shout' });
  });

  it('takes the motion of the speaker and the mark on the balloon from how the line is staged', () => {
    const staged = encodeVnEmote({ ...VN_EMOTE_DEFAULT, portraitEmote: 'jump', emotionMark: 'surprise' });
    expect(comesUpAs(line({ vnEmote: staged }), null)).toMatchObject({
      portraitEmote: 'jump',
      emotionMark: 'surprise',
    });
    expect(comesUpAs(line({}, 'えっ 〔ぶるぶる・💧〕'), null)).toMatchObject({
      text: 'えっ',
      portraitEmote: 'tremble',
      emotionMark: 'sweat',
    });
  });

  it('takes the shape and the motion of the balloon from how novel mode stages the line', () => {
    const shouted = encodeVnEmote({ ...VN_EMOTE_DEFAULT, shape: 'shout', bubbleAnimation: 'shake' });
    expect(comesUpAs(line({ vnEmote: shouted }), null)).toMatchObject({ shape: 'shout', animation: 'shake' });
    expect(comesUpAs(line({}, '…… 〔もやもや・ゆれ〕'), null)).toMatchObject({
      text: '……',
      shape: 'thought',
      animation: 'shake',
    });
  });

  it('shows a stamp with the words said with it', () => {
    const stamped = line({ stamp: 'seal:ok' }, joinStampLine('「よし」', '[OK]'));
    expect(comesUpAs(stamped, null)).toMatchObject({ text: 'よし', stamp: 'seal:ok' });
  });

  it('brings up nothing for a line said by nobody standing in a place, or in no place there is', () => {
    expect(comesUpAs(line({ imageIdentifier: '' }), null)).toBeNull();
    expect(comesUpAs(line({ imagePos: undefined }), null)).toBeNull();
    expect(comesUpAs(line({ imagePos: '' }), null)).toBeNull();
    expect(comesUpAs(line({ imagePos: 12 }), null)).toBeNull();
    expect(comesUpAs(line({ imagePos: -1 }), null)).toBeNull();
    expect(comesUpAs(line({ imagePos: '11' }), null)).toMatchObject({ pos: 11 });
  });

  it('brings up nothing for a whisper, a secret, a notice, a deleted line, a line out of the story, or one of no words', () => {
    expect(comesUpAs(line({ to: 'you' }), null)).toBeNull();
    expect(comesUpAs(line({ tag: 'secret' }), null)).toBeNull();
    expect(comesUpAs(line({ from: 'System' }), null)).toBeNull();
    expect(comesUpAs(line({ pseudoDeletedAt: 5 }), null)).toBeNull();
    expect(comesUpAs(line({ tag: OUT_OF_STORY_TAG }), null)).toBeNull();
    expect(comesUpAs(line({}, '   '), null)).toBeNull();
  });

  it('brings up nothing for the narration, places and scene changes of novel mode', () => {
    for (const kind of ['narration', 'location', 'scene'] as const) {
      expect(comesUpAs(line({ vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, kind }) }), null)).toBeNull();
    }
  });

  describe('the result of a roll', () => {
    it('shows the whole result over the place of the line it answers, in that line’s balloon', () => {
      const rolled = line({ vnEmote: encodeVnEmote({ ...VN_EMOTE_DEFAULT, shape: 'shout' }) }, '2d6 攻撃「くらえ」');
      expect(comesUpAs(answer({}, '(2D6) 「くらえ」 ＞ 7'), rolled)).toEqual({
        pos: 3,
        name: 'ヒロ',
        text: '(2D6) 「くらえ」 ＞ 7',
        stamp: null,
        shape: 'shout',
        animation: 'none',
        portraitEmote: 'none',
        emotionMark: 'none',
        messBubbleLight: '',
        messBubbleDark: '',
      });
    });

    it('cuts a long result short as it does a line', () => {
      const long = '7'.repeat(SPEECH_BUBBLE_MAX_LETTERS + 3);
      expect(comesUpAs(answer({}, long), line())?.text).toBe(`${'7'.repeat(SPEECH_BUBBLE_MAX_LETTERS)}…`);
    });

    it('brings up nothing for a secret result, one said to some of the room, or one answering no line that comes up', () => {
      expect(comesUpAs(answer({ tag: 'system secret' }), line())).toBeNull();
      expect(comesUpAs(answer({ to: 'me' }), line())).toBeNull();
      expect(comesUpAs(answer(), null)).toBeNull();
      expect(comesUpAs(answer(), line({ imageIdentifier: '' }))).toBeNull();
      expect(comesUpAs(answer(), line({ to: 'you' }))).toBeNull();
    });
  });

  it('reads the words before they are cut short, taken apart or given a shape', () => {
    const packed = `@packed:${'x'.repeat(SPEECH_BUBBLE_MAX_LETTERS * 2)}`;
    const read = (text: string) => (text === packed ? '「準備完了！」(1/3) 〔ゆれ〕' : text);
    expect(stagedLineOf(line({}, packed), null, read)).toMatchObject({
      text: '準備完了！',
      shape: 'shout',
      animation: 'shake',
    });
    expect(stagedLineOf(answer({}, packed), line(), read)?.text).toContain('準備完了！');
  });
});

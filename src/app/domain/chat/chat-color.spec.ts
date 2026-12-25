import { contrastRatio, parseHexColor, relativeLuminance } from '@axe/core/util/tonal-color';
import {
  answerColorsOf,
  bubbleGroundOf,
  chatBubbleOf,
  chatBubbleShown,
  chatColorOf,
  DEFAULT_CHAT_COLOR,
  inkOnGround,
} from '@axe/domain/chat/chat-color';
import { CHAT_COLORS } from '@axe/domain/chat/chat-decoration';

describe('chat colours', () => {
  const speaker = {
    chatColorCode: ['#ff0000', '#00ff00', '#0000ff'],
    chatBubbleLight: ['#fee', '', '#eef'],
    chatBubbleDark: ['#300', '#030'],
  };

  it('gives the colour asked for', () => {
    expect(chatColorOf(speaker, 0)).toBe('#ff0000');
    expect(chatColorOf(speaker, 2)).toBe('#0000ff');
  });

  it('falls back to black for nobody, and for a colour nobody chose', () => {
    expect(chatColorOf(null, 0)).toBe(DEFAULT_CHAT_COLOR);
    expect(chatColorOf(undefined, 1)).toBe(DEFAULT_CHAT_COLOR);
    expect(chatColorOf({ chatColorCode: [] }, 0)).toBe(DEFAULT_CHAT_COLOR);
    expect(chatColorOf(speaker, 7)).toBe(DEFAULT_CHAT_COLOR);
  });

  it('gives both bubbles of a colour, and nothing where none was asked for', () => {
    expect(chatBubbleOf(speaker, 0)).toEqual({ light: '#fee', dark: '#300' });
    expect(chatBubbleOf(speaker, 1)).toEqual({ light: '', dark: '#030' });
    expect(chatBubbleOf(speaker, 2)).toEqual({ light: '#eef', dark: '' });
    expect(chatBubbleOf(null, 0)).toEqual({ light: '', dark: '' });
  });
});

describe('answerColorsOf()', () => {
  it('takes the text colour and the bubble of the line it answers', () => {
    expect(answerColorsOf({ messColor: '#ff0000', messBubbleLight: '#ffeeee', messBubbleDark: '#330000' })).toEqual({
      messColor: '#ff0000',
      messBubbleLight: '#ffeeee',
      messBubbleDark: '#330000',
    });
  });

  it('asks for no bubble where the line it answers asked for none', () => {
    expect(answerColorsOf({ messColor: '#ff0000' })).toEqual({
      messColor: '#ff0000',
      messBubbleLight: undefined,
      messBubbleDark: undefined,
    });
  });
});

describe('chatBubbleShown()', () => {
  it('gives the bubble a line asked for on the shade of page it is looked at on', () => {
    const line = { messBubbleLight: '#ffeeee', messBubbleDark: '#330000' };
    expect(chatBubbleShown(line, false)).toBe('#ffeeee');
    expect(chatBubbleShown(line, true)).toBe('#330000');
  });

  it('gives none where the line asked for none there', () => {
    expect(chatBubbleShown({ messBubbleLight: '#ffeeee' }, true)).toBe('');
    expect(chatBubbleShown({}, false)).toBe('');
  });
});

describe('the ground and the ink of a line laid in its bubble', () => {
  const line = (light: string, dark = '') => ({ messBubbleLight: light, messBubbleDark: dark });

  it('lays a line on the bubble it asked for on the shade of page it is looked at on', () => {
    expect(bubbleGroundOf(line('#FC8', '#223344'), false)).toBe('#ffcc88');
    expect(bubbleGroundOf(line('#FC8', '#223344'), true)).toBe('#223344');
    expect(bubbleGroundOf(line(' #ffcc88 '), false)).toBe('#ffcc88');
    expect(bubbleGroundOf(line('#05a'), false)).toBe('#0055aa');
  });

  it('gives no ground where the line asked for none, or for what is not a colour', () => {
    for (const asked of ['', 'ffcc88', 'red', 'rgb(1,2,3)', 'url(#x)', '#ffcc8']) {
      expect(bubbleGroundOf(line(asked), false), asked).toBe('');
    }
  });

  it('writes the words in black or in white, whichever reads on the ground, never by less than 4.5 to 1', () => {
    const grounds = [...Object.values(CHAT_COLORS), '#767676', '#777777', '#808080', '#5a5a5a', '#ffff00', '#0000ff'];
    for (const ground of grounds) {
      const ink = inkOnGround(ground);
      const ratio = contrastRatio(relativeLuminance(parseHexColor(ground)!), relativeLuminance(parseHexColor(ink!)!));
      expect(ratio, ground).toBeGreaterThanOrEqual(4.5);
    }
    expect(inkOnGround('#ffffff')).toBe('#000000');
    expect(inkOnGround('#1c2024')).toBe('#ffffff');
  });

  it('gives no ink of its own where there is no ground', () => {
    expect(inkOnGround('')).toBeNull();
  });
});

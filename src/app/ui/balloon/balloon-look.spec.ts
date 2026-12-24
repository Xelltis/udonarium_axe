import { contrastRatio, parseHexColor, relativeLuminance } from '@axe/core/util/tonal-color';
import { CHAT_COLORS } from '@axe/domain/chat/chat-decoration';
import { balloonGroundOf, balloonInkOn } from '@axe/ui/balloon/balloon-look';

describe('the ground and the ink of a balloon', () => {
  const line = (light: string, dark = '') => ({ messBubbleLight: light, messBubbleDark: dark });

  it('fills a balloon with the bubble its line asked for on the shade of page it is looked at on', () => {
    expect(balloonGroundOf(line('#FC8', '#223344'), false)).toBe('#ffcc88');
    expect(balloonGroundOf(line('#FC8', '#223344'), true)).toBe('#223344');
    expect(balloonGroundOf(line(' #ffcc88 '), false)).toBe('#ffcc88');
    expect(balloonGroundOf(line('#05a'), false)).toBe('#0055aa');
  });

  it('leaves a balloon its own ground where the line asked for none, or for what is not a colour', () => {
    for (const asked of ['', 'ffcc88', 'red', 'rgb(1,2,3)', 'url(#x)', '#ffcc8']) {
      expect(balloonGroundOf(line(asked), false), asked).toBe('');
    }
  });

  it('writes the words in black or in white, whichever reads on the ground, never by less than 4.5 to 1', () => {
    const grounds = [...Object.values(CHAT_COLORS), '#767676', '#777777', '#808080', '#5a5a5a', '#ffff00', '#0000ff'];
    for (const ground of grounds) {
      const ink = balloonInkOn(ground);
      const ratio = contrastRatio(relativeLuminance(parseHexColor(ground)!), relativeLuminance(parseHexColor(ink!)!));
      expect(ratio, ground).toBeGreaterThanOrEqual(4.5);
    }
    expect(balloonInkOn('#ffffff')).toBe('#000000');
    expect(balloonInkOn('#1c2024')).toBe('#ffffff');
  });

  it('leaves the words as the shape writes them on its own ground', () => {
    expect(balloonInkOn('')).toBeNull();
  });
});

import { VN_BUBBLE_SHAPES, VnBubbleShape } from '@axe/domain/visual-novel/vn-emote';
import { vnBalloonAnchor } from '@axe/features/visual-novel/visual-novel-overlay/vn-balloon-anchor';

describe('vnBalloonAnchor', () => {
  describe('a balloon on the speaker', () => {
    it('stands right over the speaker wherever they are, an edge among them', () => {
      expect(vnBalloonAnchor('portrait', 8, 56, 'normal').left).toBe(8);
      expect(vnBalloonAnchor('portrait', 92, 56, 'normal').left).toBe(92);
    });

    it('stands on the head of the speaking portrait, drawn a twentieth larger from its middle', () => {
      expect(vnBalloonAnchor('portrait', 50, 56, 'normal').bottom).toBe('calc(57.4dvh + 12px)');
      expect(vnBalloonAnchor('portrait', 50, 46, 'normal').bottom).toBe('calc(47.15dvh + 12px)');
    });

    it('stands as high over the head as its shape reaches below its box', () => {
      const foot = (shape: VnBubbleShape) => vnBalloonAnchor('portrait', 50, 56, shape).bottom;

      expect(foot('thought')).toBe('calc(57.4dvh + 26px)');
      expect(foot('shout')).toBe('calc(57.4dvh + 28px)');
      expect(foot('whisper')).toBe('calc(57.4dvh + 4px)');
    });
  });

  describe('a balloon at one height', () => {
    it('stands at the speaker at the height it always has, whatever the portrait and the shape', () => {
      for (const shape of VN_BUBBLE_SHAPES) {
        expect(vnBalloonAnchor('fixed', 50, 46, shape)).toMatchObject({ left: 50, bottom: '58vh' });
      }
    });

    it('is held off the edges of the stage, for a speaker standing at one', () => {
      expect(vnBalloonAnchor('fixed', 8, 56, 'normal').left).toBe(17);
      expect(vnBalloonAnchor('fixed', 92, 56, 'normal').left).toBe(83);
    });
  });

  it('says how far the shape reaches out of the box, the spikes of a shout to the sides as well, wherever it stands', () => {
    for (const place of ['portrait', 'fixed'] as const) {
      expect(vnBalloonAnchor(place, 50, 56, 'normal').reach).toEqual({ side: 0, above: 28, below: 12 });
      expect(vnBalloonAnchor(place, 50, 56, 'thought').reach).toEqual({ side: 0, above: 28, below: 26 });
      expect(vnBalloonAnchor(place, 50, 56, 'shout').reach).toEqual({ side: 36, above: 28, below: 28 });
      expect(vnBalloonAnchor(place, 50, 56, 'whisper').reach).toEqual({ side: 0, above: 28, below: 4 });
    }
  });
});

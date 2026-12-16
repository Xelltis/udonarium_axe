import { vnBalloonAnchor } from '@axe/features/visual-novel/visual-novel-overlay/vn-balloon-anchor';

describe('vnBalloonAnchor', () => {
  describe('a balloon on the speaker', () => {
    it('stands right over the speaker wherever they are, an edge among them', () => {
      expect(vnBalloonAnchor('portrait', 8, 56).left).toBe(8);
      expect(vnBalloonAnchor('portrait', 92, 56).left).toBe(92);
    });

    it('stands on the head of the speaking portrait, drawn a twentieth larger from its middle, as high over it as the balloon reaches below its box', () => {
      expect(vnBalloonAnchor('portrait', 50, 56).bottom).toBe('calc(57.4dvh + var(--vn-balloon-reach-below))');
      expect(vnBalloonAnchor('portrait', 50, 46).bottom).toBe('calc(47.15dvh + var(--vn-balloon-reach-below))');
    });
  });

  describe('a balloon at one height', () => {
    it('stands at the speaker at the height it always has, whatever the portrait', () => {
      expect(vnBalloonAnchor('fixed', 50, 46)).toEqual({ left: 50, bottom: '58vh' });
      expect(vnBalloonAnchor('fixed', 50, 70)).toEqual({ left: 50, bottom: '58vh' });
    });

    it('is held off the edges of the stage, for a speaker standing at one', () => {
      expect(vnBalloonAnchor('fixed', 8, 56).left).toBe(17);
      expect(vnBalloonAnchor('fixed', 92, 56).left).toBe(83);
    });
  });
});

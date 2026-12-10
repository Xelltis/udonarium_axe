import { showsStagedPortraits, stagedPortraitHeight } from '@axe/domain/chat/portrait-stage';

describe('portrait stage', () => {
  describe('showsStagedPortraits', () => {
    it('shows them always where the reader shows portraits in the window or keeps those out of it', () => {
      expect(showsStagedPortraits({ inWindow: true, keepOutOfWindow: false }, false)).toBe(true);
      expect(showsStagedPortraits({ inWindow: false, keepOutOfWindow: true }, false)).toBe(true);
    });

    it('shows them otherwise only while the pointer is over the docked chat', () => {
      const neither = { inWindow: false, keepOutOfWindow: false };
      expect(showsStagedPortraits(neither, false)).toBe(false);
      expect(showsStagedPortraits(neither, true)).toBe(true);
    });
  });

  describe('stagedPortraitHeight', () => {
    it('stands them as tall as set while the table has room for it', () => {
      expect(stagedPortraitHeight(200, 433)).toBe(200);
    });

    it('stands them no taller than the table’s part of the screen', () => {
      expect(stagedPortraitHeight(500, 433)).toBe(433);
      expect(stagedPortraitHeight(200, 0)).toBe(0);
    });
  });
});

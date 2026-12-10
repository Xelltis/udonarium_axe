import {
  boxesBesideStage,
  showsStagedPortraits,
  stagedPortraitHeight,
  stageSpanOf,
} from '@axe/domain/chat/portrait-stage';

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

  describe('stageSpanOf', () => {
    it('stands in from each side of its room by a share of the room’s width', () => {
      expect(stageSpanOf({ left: 56, right: 1556 })).toEqual({ left: 116, right: 1496 });
    });

    it('stands in by no less than a least margin on a narrow room', () => {
      expect(stageSpanOf({ left: 0, right: 400 })).toEqual({ left: 24, right: 376 });
    });

    it('keeps the whole width of a room too narrow for the margins', () => {
      expect(stageSpanOf({ left: 10, right: 50 })).toEqual({ left: 10, right: 50 });
    });
  });

  describe('boxesBesideStage', () => {
    const range = { left: 0, top: 0, right: 600, bottom: 800, width: 600, height: 800 };
    const sheet = { left: 36, top: 128, right: 148, bottom: 494 };
    const column = { left: 36, top: 128, right: 92, bottom: 790 };
    const hotbar = { left: 8, top: 710, right: 596, bottom: 792 };

    it('keeps the boxes reaching into the band the portraits stand in, and leaves those ending over their heads', () => {
      expect(boxesBesideStage([sheet, column, hotbar], range, 200)).toEqual([column, hotbar]);
    });

    it('keeps every box while the portraits’ height is not known', () => {
      expect(boxesBesideStage([sheet, column], range, 0)).toEqual([sheet, column]);
    });
  });
});

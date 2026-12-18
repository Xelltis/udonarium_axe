import {
  showsStagedPortraits,
  stageBalloonFootPx,
  stageBalloonRoom,
  stagedPortraitHeight,
  stageSpanOf,
} from '@axe/domain/chat/portrait-stage';
import type { VnBalloonReach } from '@axe/domain/visual-novel/vn-balloon-reach';

describe('portrait stage', () => {
  const normal: VnBalloonReach = { side: 0, above: 28, below: 12 };
  const shout: VnBalloonReach = { side: 36, above: 28, below: 28 };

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

  describe('stageBalloonFootPx', () => {
    it('stands the balloon on the head, as high over it as its shape reaches below the box', () => {
      expect(stageBalloonFootPx(200, 600, normal)).toBe(212);
      expect(stageBalloonFootPx(200, 600, shout)).toBe(228);
    });

    it('lowers it over the portrait where the head leaves the box too little room under the top', () => {
      expect(stageBalloonFootPx(560, 600, normal)).toBe(600 - 28 - 72);
    });

    it('never stands it under the stage’s foot', () => {
      expect(stageBalloonFootPx(0, 50, normal)).toBe(12);
    });
  });

  describe('stageBalloonRoom', () => {
    const range = { left: 0, top: 0, right: 1244, bottom: 1080, width: 1244, height: 1080 };
    const stage = { left: 50, top: 880, right: 1194, bottom: 1080 };
    const measure = { stage, range, head: 880, reach: normal, gap: 8 };

    it('stands the balloon on the head, and keeps it on the stage a gap in from the edges of the table', () => {
      expect(stageBalloonRoom(measure)).toEqual({ left: 0, right: 1144, bottom: 8, top: 1080 - 8, foot: 212 });
    });

    it('keeps it within the table beside a column docked over the stage', () => {
      const docked = { ...range, left: 100, width: 1144 };
      expect(stageBalloonRoom({ ...measure, range: docked }).left).toBe(100 + 8 - 50);
    });
  });
});

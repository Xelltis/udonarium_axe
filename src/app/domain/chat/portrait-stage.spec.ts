import {
  boxesBesideStage,
  showsStagedPortraits,
  stageBalloonFootPx,
  stageBalloonRoom,
  stageBalloonSpan,
  stagedPortraitHeight,
  stageSpanOf,
} from '@axe/domain/chat/portrait-stage';
import { vnBalloonReachOf } from '@axe/domain/visual-novel/vn-balloon-reach';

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

  describe('stageBalloonFootPx', () => {
    const normal = vnBalloonReachOf('normal');

    it('stands the balloon on the head, as high over it as its shape reaches below the box', () => {
      expect(stageBalloonFootPx(200, 600, normal)).toBe(212);
      expect(stageBalloonFootPx(200, 600, vnBalloonReachOf('shout'))).toBe(228);
    });

    it('lowers it over the portrait where the head leaves the box too little room under the top', () => {
      expect(stageBalloonFootPx(560, 600, normal)).toBe(600 - 28 - 72);
    });

    it('never stands it under the stage’s foot', () => {
      expect(stageBalloonFootPx(0, 50, normal)).toBe(12);
    });
  });

  describe('stageBalloonSpan', () => {
    const stage = { left: 100, right: 900 };

    it('centres the balloon over its speaker', () => {
      expect(stageBalloonSpan(500, 200, stage)).toEqual({ left: 400, right: 600 });
    });

    it('slides it along to stay on the stage at either end', () => {
      expect(stageBalloonSpan(120, 200, stage)).toEqual({ left: 100, right: 300 });
      expect(stageBalloonSpan(880, 200, stage)).toEqual({ left: 700, right: 900 });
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

  describe('stageBalloonRoom', () => {
    const range = { left: 0, top: 0, right: 1244, bottom: 1080, width: 1244, height: 1080 };
    const stage = { left: 50, top: 880, right: 1194, bottom: 1080 };
    const column = { left: 36, top: 128, right: 92, bottom: 802 };
    const toolbar = { left: 8, top: 8, right: 832, bottom: 54 };
    const hotbar = { left: 633, top: 844, right: 1236, bottom: 926 };
    const normal = vnBalloonReachOf('normal');
    const measure = { stage, range, boxes: [column, toolbar, hotbar], width: 124, height: 94, reach: normal, gap: 8 };

    it('stands the balloon on the head, and keeps it on the stage under the bars at the top', () => {
      const room = stageBalloonRoom({ ...measure, boxes: [toolbar, hotbar], centre: 500, head: 880 });
      expect(room).toEqual({ left: 0, right: 1144, bottom: 8, top: 1080 - 62, foot: 212 });
    });

    it('raises it over a bar standing at the foot under it, and leaves one standing beside it alone', () => {
      expect(stageBalloonRoom({ ...measure, centre: 1100, head: 880 })).toMatchObject({ bottom: 244, foot: 256 });
      expect(stageBalloonRoom({ ...measure, centre: 300, head: 880 })).toMatchObject({ bottom: 8, foot: 212 });
    });

    it('keeps it clear of a column standing beside it at its height, though the portrait stands under the column', () => {
      expect(stageBalloonRoom({ ...measure, centre: 126, head: 880 }).left).toBe(92 + 8 - 50);
      expect(stageBalloonRoom({ ...measure, centre: 126, head: 1000 }).left).toBe(0);
    });
  });
});

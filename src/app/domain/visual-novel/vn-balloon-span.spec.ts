import { vnBalloonSpan } from '@axe/domain/visual-novel/vn-balloon-span';

describe('vnBalloonSpan()', () => {
  const room = { left: 100, right: 900 };

  it('centres the balloon over its speaker', () => {
    expect(vnBalloonSpan(500, 200, room)).toEqual({ left: 400, right: 600 });
  });

  it('slides it along to stay in its room at either end', () => {
    expect(vnBalloonSpan(120, 200, room)).toEqual({ left: 100, right: 300 });
    expect(vnBalloonSpan(880, 200, room)).toEqual({ left: 700, right: 900 });
  });

  it('stands one wider than its room at the room’s left, as the styles leave it', () => {
    expect(vnBalloonSpan(880, 1000, room)).toEqual({ left: 100, right: 1100 });
  });
});

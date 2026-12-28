import { HotbarWheel, type WheelTurn } from '@axe/features/hotbar/hotbar-wheel';

describe('HotbarWheel', () => {
  const turn = (deltaY: number, timeStamp: number, more: Partial<WheelTurn> = {}): WheelTurn => ({
    deltaX: 0,
    deltaY,
    deltaMode: 0,
    timeStamp,
    ...more,
  });

  it('turns a page for each notch of a mouse’s wheel, whether told in pixels or in lines', () => {
    const wheel = new HotbarWheel();
    expect([100, 120, -100].map((delta, at) => wheel.pagesOf(turn(delta, at * 10)))).toEqual([1, 1, -1]);
    expect(wheel.pagesOf(turn(3, 40, { deltaMode: 1 }))).toBe(1);
  });

  it('turns one page for a stroke on a touchpad, however long it goes on telling of it', () => {
    const wheel = new HotbarWheel();
    const pages = Array.from({ length: 40 }, (_, at) => wheel.pagesOf(turn(9, at * 16)));
    expect(pages.filter((page) => page !== 0)).toEqual([1]);

    const next = Array.from({ length: 10 }, (_, at) => wheel.pagesOf(turn(-9, 2000 + at * 16)));
    expect(next.filter((page) => page !== 0)).toEqual([-1]);
  });

  it('turns none for a touch too short, and goes by whichever way it is turned further', () => {
    const wheel = new HotbarWheel();
    expect(wheel.pagesOf(turn(12, 0))).toBe(0);
    expect(wheel.pagesOf(turn(0, 1000))).toBe(0);
    expect(wheel.pagesOf(turn(2, 2000, { deltaX: 90 }))).toBe(1);
  });
});

import { scrollWithin } from '@axe/core/util/scroll-within';

describe('scrollWithin()', () => {
  /** A box of 100 by 50 at 10, 20, and where it is scrolled to after something in it is brought into sight. */
  function scrolled(rect: { left: number; top: number; width: number; height: number }): [number, number] {
    const box = document.createElement('div');
    const element = document.createElement('i');
    const boxed = (left: number, top: number, width: number, height: number) =>
      ({ left, top, right: left + width, bottom: top + height }) as DOMRect;
    vi.spyOn(box, 'getBoundingClientRect').mockReturnValue(boxed(10, 20, 100, 50));
    vi.spyOn(box, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(box, 'clientHeight', 'get').mockReturnValue(50);
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(boxed(rect.left, rect.top, rect.width, rect.height));
    box.scrollLeft = 200;
    box.scrollTop = 200;
    scrollWithin(box, element);
    return [box.scrollLeft, box.scrollTop];
  }

  it('leaves a box as it is scrolled for what is in sight', () => {
    expect(scrolled({ left: 10, top: 20, width: 100, height: 50 })).toEqual([200, 200]);
  });

  it('scrolls it as little as it takes, either way', () => {
    expect(scrolled({ left: 0, top: 10, width: 30, height: 20 })).toEqual([190, 190]);
    expect(scrolled({ left: 95, top: 60, width: 30, height: 20 })).toEqual([215, 210]);
  });

  it('shows the start of what is larger than the box', () => {
    expect(scrolled({ left: 30, top: 20, width: 300, height: 50 })).toEqual([220, 200]);
  });
});

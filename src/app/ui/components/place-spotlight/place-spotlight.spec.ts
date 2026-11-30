import { sameBox, spotlightWordsPlace } from '@axe/ui/components/place-spotlight/place-spotlight';

describe('spotlightWordsPlace', () => {
  const screen = { width: 1280, height: 720 };
  const words = { width: 100, height: 24 };

  it('writes beside what is lit to its right, level with its middle', () => {
    const place = spotlightWordsPlace({ left: 10, top: 100, width: 44, height: 44 }, words, 'beside', screen);
    expect(place).toEqual({ left: 68, top: 110 });
  });

  it('writes to the left where the right has no room', () => {
    const place = spotlightWordsPlace({ left: 1220, top: 100, width: 44, height: 44 }, words, 'beside', screen);
    expect(place).toEqual({ left: 1106, top: 110 });
  });

  it('writes under the middle of what is lit', () => {
    const place = spotlightWordsPlace({ left: 600, top: 8, width: 32, height: 32 }, words, 'below', screen);
    expect(place).toEqual({ left: 566, top: 54 });
  });

  it('writes over what is lit where there is no room under', () => {
    const place = spotlightWordsPlace({ left: 600, top: 680, width: 32, height: 32 }, words, 'below', screen);
    expect(place).toEqual({ left: 566, top: 642 });
  });

  it('keeps the words on the screen', () => {
    const place = spotlightWordsPlace({ left: 0, top: 8, width: 32, height: 32 }, words, 'below', screen);
    expect(place.left).toBe(8);
  });
});

describe('sameBox', () => {
  it('tells a box that has moved from one that has not', () => {
    const box = { left: 1, top: 2, width: 3, height: 4 };
    expect(sameBox(box, { ...box })).toBe(true);
    expect(sameBox(box, { ...box, top: 3 })).toBe(false);
    expect(sameBox(box, null)).toBe(false);
    expect(sameBox(null, null)).toBe(true);
  });
});

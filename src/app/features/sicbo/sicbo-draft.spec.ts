import { draftChipsOf, laid, lifted, sameChips, undone } from '@axe/features/sicbo/sicbo-draft';

describe('sicbo-draft', () => {
  it('lays chips one at a time and adds them up a spot at a time, in the order of the layout', () => {
    const draft = laid(laid(laid([], 'single-3', 50), 'big', 10), 'single-3', 100);

    expect(draftChipsOf(draft)).toEqual([
      { spot: 'big', amount: 10 },
      { spot: 'single-3', amount: 150 },
    ]);
    expect(laid(draft, 'big', 0)).toBe(draft);
  });

  it('takes back the chip laid last', () => {
    expect(undone(laid(laid([], 'big', 10), 'small', 50))).toEqual([{ spot: 'big', amount: 10 }]);
    expect(undone([])).toEqual([]);
  });

  it('takes a chip’s worth off a spot, the chips laid there last first, and no more than is on it', () => {
    const draft = laid(laid(laid([], 'big', 100), 'small', 10), 'big', 50);

    expect(lifted(draft, 'big', 50)).toEqual([
      { spot: 'big', amount: 100 },
      { spot: 'small', amount: 10 },
    ]);
    expect(lifted(draft, 'big', 100)).toEqual([
      { spot: 'big', amount: 50 },
      { spot: 'small', amount: 10 },
    ]);
    expect(lifted(draft, 'big', 500)).toEqual([{ spot: 'small', amount: 10 }]);
    expect(lifted(draft, 'odd', 10)).toEqual(draft);
  });

  it('tells lots of chips apart by the points on each spot, whatever order they were laid in', () => {
    expect(
      sameChips(
        [
          { spot: 'big', amount: 10 },
          { spot: 'big', amount: 20 },
          { spot: 'odd', amount: 5 },
        ],
        [
          { spot: 'odd', amount: 5 },
          { spot: 'big', amount: 30 },
        ]
      )
    ).toBe(true);
    expect(sameChips([{ spot: 'big', amount: 10 }], [{ spot: 'big', amount: 20 }])).toBe(false);
    expect(sameChips([], [{ spot: 'big', amount: 20 }])).toBe(false);
    expect(sameChips([], [])).toBe(true);
  });
});

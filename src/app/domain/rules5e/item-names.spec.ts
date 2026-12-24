import { asMistaken, asUnknown, isMistaken, isUnknown, pouchNameOf, trueName } from '@axe/domain/rules5e/item-names';

describe('how well something magic is known, by what it is written down by', () => {
  it('is not at all, or for what it is not, or for all it is', () => {
    const names = ['ring', asUnknown('ring'), asMistaken('ring')];
    expect(names.map((name) => [isUnknown(name), isMistaken(name), trueName(name)])).toEqual([
      [false, false, 'ring'],
      [true, false, 'ring'],
      [false, true, 'ring'],
    ]);
    expect(new Set(names).size).toBe(3);
  });

  it('is written over by what it is known as from then on, and never one over another', () => {
    expect([asUnknown(asMistaken('ring')), asMistaken(asUnknown('ring'))]).toEqual([
      asUnknown('ring'),
      asMistaken('ring'),
    ]);
  });

  it('goes with what is done with it out of the pouch', () => {
    expect([pouchNameOf({ name: 'oil' }), pouchNameOf({ name: 'oil', unknown: true })]).toEqual([
      'oil',
      asUnknown('oil'),
    ]);
  });
});

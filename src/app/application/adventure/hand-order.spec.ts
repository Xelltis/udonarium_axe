import { asHandOrder } from '@axe/application/adventure/hand-order';

describe('asHandOrder', () => {
  it('keeps what the rules know the names of, and the questions in words as they are', () => {
    const asked = { of: ['foes', 'portals', 'beast', 'the end'], words: ['Is it far?'] };
    expect(asHandOrder({ key: 'k', to: 3, cures: ['blinded', 'bored'], asked })).toEqual({
      key: 'k',
      to: 3,
      cures: ['blinded'],
      asked: { of: ['foes', 'portals', 'beast'], words: ['Is it far?'] },
    });
    expect(asHandOrder({ key: 'k' })).toEqual({ key: 'k' });
  });
});

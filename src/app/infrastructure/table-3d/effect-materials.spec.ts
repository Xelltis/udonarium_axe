import { nearerOf } from '@axe/infrastructure/table-3d/effect-materials';

describe('nearerOf()', () => {
  it('tells a particle drawn the usual way by how far it is set towards the eye, never below nothing', () => {
    expect(nearerOf({ forward: 12 })).toBe(12);
    expect(nearerOf({})).toBe(0);
    expect(nearerOf({ forward: -3 })).toBe(0);
  });

  it('tells a particle held to its own depth apart, below nothing, with how far it is set', () => {
    expect(nearerOf({ forward: 12, exactDepth: true })).toBe(-13);
    expect(nearerOf({ exactDepth: true })).toBe(-1);
    expect(nearerOf({ forward: 0.2, exactDepth: true })).toBeLessThan(0);
  });
});

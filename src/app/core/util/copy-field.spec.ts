import { copyField, copyFieldIfSet } from '@axe/core/util/copy-field';

interface Look {
  name: string;
  size: number;
  shown: boolean;
}

describe('copying a field from one object to another', () => {
  it('writes each named field over the other’s, of whatever kind it is', () => {
    const to: Look = { name: 'old', size: 1, shown: false };
    const from: Look = { name: 'new', size: 2, shown: true };
    for (const key of ['name', 'size'] as const) copyField(to, from, key);

    expect(to).toEqual({ name: 'new', size: 2, shown: false });
  });

  it('copies a field where it is set and leaves the other’s where it is not', () => {
    const to: Look = { name: 'old', size: 1, shown: false };
    const from: Partial<Look> = { size: 0, shown: undefined };
    for (const key of ['name', 'size', 'shown'] as const) copyFieldIfSet(to, from, key);

    expect(to).toEqual({ name: 'old', size: 0, shown: false });
  });
});

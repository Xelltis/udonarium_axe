import { buffHolderIn, buffRowNamed, firstElementNamed, isBuffRow } from '@axe/domain/character/buff-rows';

/** An element of a piece's data as the buffs are read from it. */
interface Node {
  readonly name: string;
  readonly type: string;
  readonly children: readonly Node[];
}

const row = (name: string): Node => ({ name, type: 'numberResource', children: [] });
const group = (name: string, ...children: Node[]): Node => ({ name, type: '', children });

describe('finding a piece’s buffs', () => {
  it('tells a buff from what buffs are kept in: a resource that holds nothing', () => {
    const holding: Node = { name: '毒', type: 'numberResource', children: [row('内')] };

    expect(isBuffRow(row('毒'))).toBe(true);
    expect(isBuffRow(holding)).toBe(false);
    expect(isBuffRow(group('バフ/デバフ'))).toBe(false);
  });

  it('keeps the buffs in the first thing in the buff element that is not a buff itself', () => {
    const held = group('バフ/デバフ', row('毒'));
    const buffs = group('buff', row('はぐれ'), held, group('二つ目'));

    expect(buffHolderIn(buffs)).toBe(held);
    expect(buffHolderIn(group('buff', row('はぐれ')))).toBeNull();
    expect(buffHolderIn(null)).toBeNull();
  });

  it('finds a buff anywhere in what they are kept in, each element looked into before the next', () => {
    const deep = row('毒');
    const later = row('毒');
    const buffs = group('buff', group('バフ/デバフ', group('束', deep), later));

    expect(buffRowNamed(buffs, '毒')).toBe(deep);
  });

  it('finds a buff left beside what they are kept in, only where none of the name is kept in it', () => {
    const kept = row('毒');
    const stray = row('毒');
    const loose = row('麻痺');

    expect(buffRowNamed(group('buff', stray, group('バフ/デバフ', kept)), '毒')).toBe(kept);
    expect(buffRowNamed(group('buff', loose, group('バフ/デバフ')), '麻痺')).toBe(loose);
    expect(buffRowNamed(group('buff', group('バフ/デバフ')), '麻痺')).toBeNull();
    expect(buffRowNamed(null, '毒')).toBeNull();
  });

  it('finds the first element of a name as the room does, depth first', () => {
    const inside = group('buff');
    const beside = group('buff');

    expect(firstElementNamed([group('detail', inside), beside], 'buff')).toBe(inside);
  });
});

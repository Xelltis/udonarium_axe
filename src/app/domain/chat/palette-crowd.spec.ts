import { crowdOf } from '@axe/domain/chat/palette-crowd';

describe('crowdOf()', () => {
  type Piece = { readonly name: string; readonly palette: string };
  const reading = { name: (piece: Piece) => piece.name, palette: (piece: Piece) => piece.palette };
  const goblin = (mark: string, palette = '2d6+5 棍棒'): Piece => ({ name: `ゴブリン${mark}`, palette });
  const marksOf = (piece: Piece, around: readonly Piece[]) =>
    crowdOf(piece, around, reading)?.members.map((member) => member.mark);

  it('gathers those called the same but for the letter or number at the end, in its order', () => {
    const [b, a, tenth, second] = [goblin('B'), goblin('A'), goblin(' 10'), goblin(' 2')];

    expect(crowdOf(b, [b, a], reading)?.name).toBe('ゴブリン');
    expect(marksOf(b, [b, a])).toEqual(['A', 'B']);
    expect(marksOf(tenth, [tenth, second])).toEqual(['2', '10']);
    expect(marksOf(goblin('（1）'), [goblin('（1）'), goblin('②')])).toEqual(['1', '②']);
  });

  it('takes in the piece copies were made of, whose number starts after it', () => {
    const [made, third, second] = [goblin(''), goblin('_3'), goblin('_2')];

    expect(marksOf(third, [third, made, second])).toEqual(['1', '2', '3']);
    expect(crowdOf(made, [third, made, second], reading)?.name).toBe('ゴブリン');
  });

  it('leaves out one played from another palette, or of another kind', () => {
    const a = goblin('A');

    expect(marksOf(a, [a, goblin('B'), goblin('C', '2d6+9 斧'), { name: 'オークB', palette: a.palette }])).toEqual([
      'A',
      'B',
    ]);
  });

  it('is none for a piece alone of its kind, for two of one name, or with nothing written in the palette', () => {
    const hero: Piece = { name: 'レオン', palette: '2d6' };

    expect(crowdOf(goblin('A'), [goblin('A')], reading)).toBeNull();
    expect(crowdOf(hero, [hero, { ...hero }], reading)).toBeNull();
    expect(crowdOf(goblin('A', ''), [goblin('A', ''), goblin('B', '')], reading)).toBeNull();
  });
});

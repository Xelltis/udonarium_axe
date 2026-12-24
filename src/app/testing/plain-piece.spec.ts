import { GameCharacter } from '@axe/domain/character/game-character';
import type { DataElement } from '@axe/domain/data/data-element';
import { plainPiece } from '@axe/testing/plain-piece';

describe('plainPiece', () => {
  /** What is on the sheet of a piece, each thing by the names of those it lies under and its own. */
  function sheetOf(piece: GameCharacter): Map<string, unknown> {
    const told = new Map<string, unknown>();
    const tell = (one: DataElement, over: string): void => {
      const path = `${over}/${one.name}`;
      told.set(path, [one.value, one.toAttributes()]);
      for (const under of one.children) tell(under, path);
    };
    tell(piece.rootDataElement!, '');
    return told;
  }

  it('makes a piece whose sheet holds nothing the sample one does not, with the same of each', () => {
    const [plain, sample] = [plainPiece('コマ', 2, 'knight'), GameCharacter.create('コマ', 2, 'knight')].map(sheetOf);
    expect(plain.size).toBeGreaterThan(10);
    for (const [path, said] of plain) expect([path, said]).toEqual([path, sample.get(path)]);
  });

  it('keeps of it what a piece is named, drawn, struck and walked by', () => {
    const paths = [...sheetOf(plainPiece('コマ')).keys()].map((path) => path.replace('/character', ''));
    expect(paths).toEqual(
      expect.arrayContaining([
        '/image/imageIdentifier',
        '/common/name',
        '/common/size',
        '/common/altitude',
        '/detail/リソース/基本/HP',
        '/detail/リソース/基本/MP',
        '/detail/能力/基本/移動',
        '/buff',
      ])
    );
  });
});

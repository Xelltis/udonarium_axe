import {
  facesFromBytes,
  MINIGAME_HISTORY_LIMIT,
  pushFacesHistory,
  readFaces,
  readFacesHistory,
  throwFaces,
  writeFaces,
} from '@axe/domain/minigame/minigame-dice';

describe('minigame dice', () => {
  describe('readFaces() and writeFaces()', () => {
    it('reads back what it wrote', () => {
      expect(readFaces(writeFaces([3, 5]), 2)).toEqual([3, 5]);
      expect(readFaces(writeFaces([6, 1, 4]), 3)).toEqual([6, 1, 4]);
    });

    it('reads nothing that is not as many faces of a die as the game throws', () => {
      expect(readFaces('', 2)).toBeNull();
      expect(readFaces('3', 2)).toBeNull();
      expect(readFaces('0,4', 2)).toBeNull();
      expect(readFaces('7,1', 2)).toBeNull();
      expect(readFaces('2.5,1', 2)).toBeNull();
      expect(readFaces('1,2,3', 2)).toBeNull();
      expect(readFaces('1,2', 3)).toBeNull();
      expect(readFaces(undefined, 2)).toBeNull();
    });
  });

  describe('the throws remembered', () => {
    it('puts the newest first', () => {
      const once = pushFacesHistory('', [4, 6]);
      const twice = pushFacesHistory(once, [2, 3]);

      expect(readFacesHistory(twice, 2)).toEqual([
        [2, 3],
        [4, 6],
      ]);
    });

    it(`keeps no more than ${MINIGAME_HISTORY_LIMIT}`, () => {
      let history = '';
      for (let i = 0; i < MINIGAME_HISTORY_LIMIT + 3; i++) history = pushFacesHistory(history, [1 + (i % 6), 2, 3]);

      expect(readFacesHistory(history, 3)).toHaveLength(MINIGAME_HISTORY_LIMIT);
      expect(readFacesHistory(history, 3)[0]).toEqual([1 + ((MINIGAME_HISTORY_LIMIT + 2) % 6), 2, 3]);
    });

    it('leaves out what it cannot read', () => {
      expect(readFacesHistory('4,6;x;9,9;1,2;1,2,3', 2)).toEqual([
        [4, 6],
        [1, 2],
      ]);
    });
  });

  describe('facesFromBytes()', () => {
    it('turns bytes into faces', () => {
      expect(facesFromBytes([0, 5], 2)).toEqual([1, 6]);
      expect(facesFromBytes([6, 251, 12], 3)).toEqual([1, 6, 1]);
    });

    it('passes over the bytes past the last whole six, which would lean toward the low faces', () => {
      expect(facesFromBytes([252, 255, 1, 253, 2], 2)).toEqual([2, 3]);
    });

    it('gives nothing when the bytes run out first', () => {
      expect(facesFromBytes([252, 3], 2)).toBeNull();
      expect(facesFromBytes([], 3)).toBeNull();
    });

    it('comes out even across every byte that is kept', () => {
      const counts = [0, 0, 0, 0, 0, 0];
      for (let byte = 0; byte < 256; byte++) {
        const faces = facesFromBytes([byte], 1);
        if (faces) counts[faces[0] - 1]++;
      }

      expect(new Set(counts).size).toBe(1);
    });
  });

  it('asks for more bytes until it has a face for every die', () => {
    const asked: number[] = [];
    const sources = [new Uint8Array([255, 255, 255, 255, 255, 1]), new Uint8Array([4, 252, 1, 255, 255, 255])];
    const faces = throwFaces(2, (count) => {
      asked.push(count);
      return sources.shift()!;
    });

    expect(faces).toEqual([5, 2]);
    expect(asked).toEqual([8, 8]);
  });
});

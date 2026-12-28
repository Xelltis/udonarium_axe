import {
  adviseTopDownLook,
  PLAIN_TOP_DOWN_LOOK,
  sameTopDownLook,
  TOP_DOWN_ADVICE_ATTRIBUTE,
  topDownAdviceOf,
  TopDownLook,
  topDownLookOfWords,
  withTopDownChoice,
  wordsOfTopDownLook,
} from '@axe/domain/tabletop/top-down-look';

const NORTH: TopDownLook = { northUp: true, bare: false, labelsBelow: false };
const ALL: TopDownLook = { northUp: true, bare: true, labelsBelow: true };

/** A table's attributes, as a node keeps them. */
function table(attributes: Record<string, string> = {}) {
  const held = { ...attributes };
  return {
    held,
    getAttribute: (name: string) => held[name] ?? '',
    setAttribute: (name: string, value: string) => {
      held[name] = value;
    },
    removeAttribute: (name: string) => {
      delete held[name];
    },
  };
}

describe('the look of a table seen from straight above', () => {
  describe('written as words', () => {
    it('writes each choice taken as its word, and none taken as plain', () => {
      expect(wordsOfTopDownLook(ALL)).toBe('north bare below');
      expect(wordsOfTopDownLook(NORTH)).toBe('north');
      expect(wordsOfTopDownLook(PLAIN_TOP_DOWN_LOOK)).toBe('plain');
    });

    it('reads back every look it writes', () => {
      for (const look of [ALL, NORTH, PLAIN_TOP_DOWN_LOOK, { northUp: false, bare: true, labelsBelow: true }]) {
        expect(topDownLookOfWords(wordsOfTopDownLook(look))).toEqual(look);
      }
    });

    it('passes over words it does not know and space however it falls', () => {
      expect(topDownLookOfWords('  below\tsparkle  north ')).toEqual({ northUp: true, bare: false, labelsBelow: true });
      expect(topDownLookOfWords('sparkle')).toEqual(PLAIN_TOP_DOWN_LOOK);
    });
  });

  it('tells two looks apart only by the choices they take', () => {
    expect(sameTopDownLook(NORTH, { ...NORTH })).toBe(true);
    expect(sameTopDownLook(NORTH, PLAIN_TOP_DOWN_LOOK)).toBe(false);
    expect(withTopDownChoice(NORTH, 'bare', true)).toEqual({ northUp: true, bare: true, labelsBelow: false });
    expect(withTopDownChoice(NORTH, 'northUp', false)).toEqual(PLAIN_TOP_DOWN_LOOK);
  });

  describe("a table's advice", () => {
    it('is none for a table with no attribute for it, as one saved before there was any', () => {
      expect(topDownAdviceOf(table())).toBeNull();
      expect(topDownAdviceOf(table({ [TOP_DOWN_ADVICE_ATTRIBUTE]: ' ' }))).toBeNull();
    });

    it('tells advice of none of the three apart from no advice', () => {
      expect(topDownAdviceOf(table({ [TOP_DOWN_ADVICE_ATTRIBUTE]: 'plain' }))).toEqual(PLAIN_TOP_DOWN_LOOK);
    });

    it('is written as words, and taken back without leaving the attribute behind', () => {
      const advising = table();

      adviseTopDownLook(advising, ALL);
      expect(advising.held).toEqual({ [TOP_DOWN_ADVICE_ATTRIBUTE]: 'north bare below' });
      expect(topDownAdviceOf(advising)).toEqual(ALL);

      adviseTopDownLook(advising, null);
      expect(advising.held).toEqual({});
      expect(topDownAdviceOf(advising)).toBeNull();
    });
  });
});

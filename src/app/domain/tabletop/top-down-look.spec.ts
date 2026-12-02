import {
  adviseTopDownLook,
  asksAboutTopDownAdvice,
  asTopDownAdviceTreatment,
  chosenTopDownLook,
  followsTopDownAdvice,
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

  it('reads a stored way of taking advice, and nothing else', () => {
    expect(asTopDownAdviceTreatment('always')).toBe('always');
    expect(asTopDownAdviceTreatment('sometimes')).toBeNull();
    expect(asTopDownAdviceTreatment(null)).toBeNull();
  });

  describe('whether a seat follows the advice', () => {
    const answered = (follows: boolean, advice: TopDownLook) => ({ follows, advice: wordsOfTopDownLook(advice) });

    it('never follows where there is none, or where the seat never follows', () => {
      expect(followsTopDownAdvice('always', null, undefined)).toBe(false);
      expect(followsTopDownAdvice('never', NORTH, answered(true, NORTH))).toBe(false);
    });

    it('follows unasked only where the seat always follows, and asks the rest', () => {
      expect(followsTopDownAdvice('always', NORTH, undefined)).toBe(true);
      expect(followsTopDownAdvice('ask', NORTH, undefined)).toBe(false);
    });

    it('goes on following a table it said it would follow, whatever the table advises next', () => {
      expect(followsTopDownAdvice('ask', ALL, answered(true, NORTH))).toBe(true);
    });

    it('holds a refusal to the advice refused, and takes other advice afresh', () => {
      expect(followsTopDownAdvice('always', NORTH, answered(false, NORTH))).toBe(false);
      expect(followsTopDownAdvice('always', ALL, answered(false, NORTH))).toBe(true);
      expect(followsTopDownAdvice('ask', ALL, answered(false, NORTH))).toBe(false);
    });
  });

  it('shows a seat by the advice while it follows it, and by its own look otherwise, which it keeps', () => {
    expect(chosenTopDownLook(NORTH, ALL, true)).toEqual(ALL);
    expect(chosenTopDownLook(NORTH, ALL, false)).toEqual(NORTH);
    expect(chosenTopDownLook(NORTH, null, true)).toEqual(NORTH);
  });

  describe('whether a seat is asked about the advice', () => {
    it('asks one that asks each time, given advice that would change what it sees', () => {
      expect(asksAboutTopDownAdvice('ask', PLAIN_TOP_DOWN_LOOK, NORTH, undefined)).toBe(true);
    });

    it('does not ask about advice that changes nothing, nor where there is none', () => {
      expect(asksAboutTopDownAdvice('ask', NORTH, { ...NORTH }, undefined)).toBe(false);
      expect(asksAboutTopDownAdvice('ask', NORTH, null, undefined)).toBe(false);
    });

    it('does not ask a seat that always follows or never does', () => {
      expect(asksAboutTopDownAdvice('always', PLAIN_TOP_DOWN_LOOK, NORTH, undefined)).toBe(false);
      expect(asksAboutTopDownAdvice('never', PLAIN_TOP_DOWN_LOOK, NORTH, undefined)).toBe(false);
    });

    it('does not ask twice about advice answered, and asks afresh once the table advises otherwise', () => {
      const refused = { follows: false, advice: wordsOfTopDownLook(NORTH) };
      expect(asksAboutTopDownAdvice('ask', PLAIN_TOP_DOWN_LOOK, NORTH, refused)).toBe(false);
      expect(asksAboutTopDownAdvice('ask', PLAIN_TOP_DOWN_LOOK, ALL, refused)).toBe(true);
      expect(asksAboutTopDownAdvice('ask', PLAIN_TOP_DOWN_LOOK, ALL, { follows: true, advice: 'north' })).toBe(false);
    });
  });
});

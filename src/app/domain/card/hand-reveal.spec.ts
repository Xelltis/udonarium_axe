import { Card, CardState } from '@axe/domain/card/card';
import { handLocationOf } from '@axe/domain/card/hand-location';
import {
  alignHandCards,
  asHandReveal,
  DEFAULT_HAND_REVEAL,
  entersHandFaceUp,
  HAND_REVEALS,
  mayHideHandCard,
  mayRevealHandCard,
} from '@axe/domain/card/hand-reveal';

describe('the way a room shows the cards held in hands', () => {
  const made: Card[] = [];

  function card(location: string, state: CardState): Card {
    const one = Card.create('カード', 'front.webp', 'back.webp');
    one.setLocation(location);
    one.state = state;
    made.push(one);
    return one;
  }

  afterEach(() => {
    for (const each of made.splice(0)) each.destroy();
  });

  it('reads the three ways it knows, and anything else as each holder choosing', () => {
    expect(HAND_REVEALS.map((reveal) => asHandReveal(reveal))).toEqual(['each', 'all', 'none']);
    for (const unknown of ['', 'ALL', 'some', null, undefined, 1]) {
      expect(asHandReveal(unknown), String(unknown)).toBe(DEFAULT_HAND_REVEAL);
    }
    expect(DEFAULT_HAND_REVEAL).toBe('each');
  });

  it('lets a card enter a hand face up only where every hand is shown', () => {
    const faces = HAND_REVEALS.map((reveal) => [reveal, entersHandFaceUp(reveal, false, true)]);

    expect(faces).toEqual([
      ['each', false],
      ['all', true],
      ['none', false],
    ]);
  });

  it('keeps a card out of another hand face up only where that may stay face up', () => {
    expect(entersHandFaceUp('all', true, true)).toBe(true);
    expect(entersHandFaceUp('all', true, false)).toBe(false);
    expect(entersHandFaceUp('each', true, true)).toBe(false);
  });

  it('offers to show a hidden card unless no hand is shown, and to hide a shown one only where each chooses', () => {
    const hidden = { isFront: false };
    const shown = { isFront: true };

    expect(HAND_REVEALS.map((reveal) => mayRevealHandCard(reveal, hidden))).toEqual([true, true, false]);
    expect(HAND_REVEALS.map((reveal) => mayRevealHandCard(reveal, shown))).toEqual([false, false, false]);
    expect(HAND_REVEALS.map((reveal) => mayHideHandCard(reveal, shown))).toEqual([true, false, false]);
    expect(HAND_REVEALS.map((reveal) => mayHideHandCard(reveal, hidden))).toEqual([false, false, false]);
  });

  it('turns every card in every hand face up where all are shown, and leaves the table alone', () => {
    const mine = card(handLocationOf('me'), CardState.BACK);
    const theirs = card(handLocationOf('other'), CardState.BACK);
    const onTable = card('table', CardState.BACK);
    const already = card(handLocationOf('other'), CardState.FRONT);

    const turned = alignHandCards([mine, theirs, onTable, already], 'all');

    expect(turned).toEqual([mine, theirs]);
    expect([mine.state, theirs.state, onTable.state, already.state]).toEqual([
      CardState.FRONT,
      CardState.FRONT,
      CardState.BACK,
      CardState.FRONT,
    ]);
  });

  it('turns every card in every hand face down where none is shown, and leaves them as they lie where each chooses', () => {
    const shown = card(handLocationOf('me'), CardState.FRONT);
    const hidden = card(handLocationOf('other'), CardState.BACK);
    const onTable = card('table', CardState.FRONT);

    expect(alignHandCards([shown, hidden, onTable], 'each')).toEqual([]);
    expect([shown.state, hidden.state]).toEqual([CardState.FRONT, CardState.BACK]);

    expect(alignHandCards([shown, hidden, onTable], 'none')).toEqual([shown]);
    expect([shown.state, hidden.state, onTable.state]).toEqual([CardState.BACK, CardState.BACK, CardState.FRONT]);
  });
});

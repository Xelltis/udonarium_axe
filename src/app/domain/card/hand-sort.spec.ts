import { Card } from '@axe/domain/card/card';
import { HAND_SORTS, readHandSort, sortHandCards } from '@axe/domain/card/hand-sort';
import { trumpCodeOf } from '@axe/domain/card/trump-card';

describe('sortHandCards()', () => {
  const made: Card[] = [];

  function trump(code: string): Card {
    const card = Card.create('カード', `./assets/images/trump/${code}.webp`, './assets/images/trump/z02.webp');
    made.push(card);
    return card;
  }

  function own(name: string): Card {
    const card = Card.create(name, `./assets/images/custom/${made.length}.png`, 'back.png');
    made.push(card);
    return card;
  }

  const codes = (cards: readonly Card[]) => cards.map((card) => trumpCodeOf(card) ?? card.name);

  afterEach(() => {
    for (const card of made.splice(0)) card.destroy();
  });

  it('keeps the order arranged by hand, as a list of its own', () => {
    const hand = [trump('s13'), trump('c01'), own('竜'), trump('x01')];

    const shown = sortHandCards(hand, 'manual');

    expect(shown).toEqual(hand);
    expect(shown).not.toBe(hand);
  });

  it('puts the trump cards by suit, clubs to spades, each from the ace to the king, the jokers last', () => {
    const hand = [trump('x02'), trump('s01'), trump('h13'), trump('c13'), trump('x01'), trump('d02'), trump('c01')];

    expect(codes(sortHandCards(hand, 'suit'))).toEqual(['c01', 'c13', 'd02', 'h13', 's01', 'x01', 'x02']);
  });

  it('puts the trump cards by rank, the aces to the kings, each rank by suit, the jokers after the kings', () => {
    const hand = [trump('x02'), trump('s01'), trump('h13'), trump('c13'), trump('x01'), trump('d02'), trump('c01')];

    expect(codes(sortHandCards(hand, 'rank'))).toEqual(['c01', 's01', 'd02', 'c13', 'h13', 'x01', 'x02']);
  });

  it('puts every card by its name, numbers in a name counted as numbers', () => {
    const hand = [own('カード10'), own('カード2'), own('イベント'), own('罠')];

    expect(codes(sortHandCards(hand, 'name'))).toEqual(['イベント', 'カード2', 'カード10', '罠']);
  });

  it('puts the cards that are no trump card after the jokers, by name, by suit and by rank alike', () => {
    const hand = [own('竜'), trump('x01'), own('イベント'), trump('h05')];

    expect(codes(sortHandCards(hand, 'suit'))).toEqual(['h05', 'x01', 'イベント', '竜']);
    expect(codes(sortHandCards(hand, 'rank'))).toEqual(['h05', 'x01', 'イベント', '竜']);
  });

  it('takes a picture named like a trump card with no such rank as no trump card', () => {
    const odd = trump('h14');
    const hand = [odd, trump('s02')];

    expect(sortHandCards(hand, 'suit')).toEqual([hand[1], odd]);
    expect(sortHandCards(hand, 'rank')).toEqual([hand[1], odd]);
  });

  it('keeps two of the same card in the order arranged by hand, in every way', () => {
    const first = trump('h07');
    const second = trump('h07');
    const twin = own('罠');
    const other = own('罠');

    for (const sort of HAND_SORTS) {
      expect(
        sortHandCards([first, twin, second, other], sort).filter((card) => card === first || card === second)
      ).toEqual([first, second]);
      expect(
        sortHandCards([other, second, twin, first], sort).filter((card) => card === twin || card === other)
      ).toEqual([other, twin]);
    }
  });

  it('leaves the cards themselves and the order kept with them alone', () => {
    const hand = [trump('s13'), trump('c01')];
    hand[0].handOrder = 1;
    hand[1].handOrder = 2;

    sortHandCards(hand, 'suit');

    expect(hand.map((card) => card.handOrder)).toEqual([1, 2]);
    expect(codes(hand)).toEqual(['s13', 'c01']);
  });
});

describe('readHandSort()', () => {
  it('reads every way the rail lays a hand out', () => {
    for (const sort of HAND_SORTS) expect(readHandSort(sort)).toBe(sort);
  });

  it('reads nothing kept, and anything it does not know, as the arrangement by hand', () => {
    for (const stored of [null, '', 'Suit', 'value']) expect(readHandSort(stored)).toBe('manual');
  });
});

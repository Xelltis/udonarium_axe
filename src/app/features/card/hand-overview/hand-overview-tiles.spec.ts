import { Card } from '@axe/domain/card/card';
import { handOrderShown, handTileMarks, sameHandTile } from '@axe/features/card/hand-overview/hand-overview-tiles';

describe('how the list of everyone’s hands lays a hand out', () => {
  const made: Card[] = [];

  function trump(code: string, order: number): Card {
    const card = Card.create(code, `./assets/images/trump/${code}.webp`, './assets/images/trump/z01.webp');
    card.handOrder = order;
    made.push(card);
    return card;
  }

  afterEach(() => {
    for (const card of made.splice(0)) card.destroy();
  });

  it('lays this seat’s own hand out the way it sorts it, and another’s in its holder’s order whatever that way', () => {
    const hand = [trump('s13', 0), trump('h01', 1), trump('c05', 2)];

    expect(handOrderShown(hand, true, 'rank').map((card) => card.name)).toEqual(['h01', 'c05', 's13']);
    for (const sort of ['manual', 'suit', 'rank', 'name'] as const) {
      expect(
        handOrderShown(hand, false, sort).map((card) => card.name),
        sort
      ).toEqual(['s13', 'h01', 'c05']);
    }
  });

  it('marks a card face up as shown to everyone, and the front of one face down in another’s hand as kept', () => {
    expect(handTileMarks({ isFront: true }, 'front', false)).toEqual({ revealed: true, kept: false });
    expect(handTileMarks({ isFront: false }, 'front', false)).toEqual({ revealed: false, kept: true });
    expect(handTileMarks({ isFront: false }, 'front', true)).toEqual({ revealed: false, kept: false });
    expect(handTileMarks({ isFront: false }, 'back', false)).toEqual({ revealed: false, kept: false });
  });

  it('tells two tiles alike only where everything they draw is', () => {
    const card = trump('s01', 0);
    const tile = { card, side: 'back' as const, imageUrl: 'b.png', revealed: false, kept: false, name: '' };

    expect(sameHandTile(tile, { ...tile })).toBe(true);
    expect(sameHandTile(tile, { ...tile, side: 'front' })).toBe(false);
    expect(sameHandTile(tile, { ...tile, imageUrl: 'f.png' })).toBe(false);
    expect(sameHandTile(tile, { ...tile, revealed: true })).toBe(false);
    expect(sameHandTile(tile, { ...tile, kept: true })).toBe(false);
    expect(sameHandTile(tile, { ...tile, name: 's01' })).toBe(false);
    expect(sameHandTile(tile, { ...tile, card: trump('s02', 1) })).toBe(false);
  });
});

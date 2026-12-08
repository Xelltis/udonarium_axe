import { Card } from '@axe/domain/card/card';
import {
  carryOutHandDrop,
  type HandDragSource,
  type HandDropMove,
  handDropMove,
  type HandDropSeat,
  type HandDropTarget,
  handDropTargetOf,
} from '@axe/features/card/hand-drop-target';

describe('where a card carried about the screen is let go of', () => {
  const made: HTMLElement[] = [];

  function element(html: string): HTMLElement {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    made.push(host);
    return host;
  }

  afterEach(() => {
    for (const host of made.splice(0)) host.remove();
  });

  it('is a hand of the list, read off the part of the list it lies in', () => {
    const host = element(
      '<div data-hand-overview><section data-hand-holder="them"><div><img class="face"></div></section></div>'
    );

    expect(handDropTargetOf([host.querySelector('img')!])).toEqual({ kind: 'hand', holder: 'them' });
  });

  it('is the list outside its hands, the rail, or nowhere', () => {
    const host = element('<div data-hand-overview><p class="hint"></p></div><div class="hand-rail"><i></i></div>');

    expect(handDropTargetOf([host.querySelector('.hint')!])).toEqual({ kind: 'list' });
    expect(handDropTargetOf([host.querySelector('i')!])).toEqual({ kind: 'rail' });
    expect(handDropTargetOf([host])).toEqual({ kind: 'none' });
    expect(handDropTargetOf([])).toEqual({ kind: 'none' });
  });

  it('passes over what lies above the hands, as the card carried, and takes the topmost of them', () => {
    const host = element(
      '<span class="carried"></span><div class="hand-rail"><i></i></div><section data-hand-holder="them"><b></b></section>'
    );

    expect(
      handDropTargetOf([host.querySelector('.carried')!, host.querySelector('b')!, host.querySelector('i')!])
    ).toEqual({ kind: 'hand', holder: 'them' });
  });
});

describe('what letting a card go of over a hand does', () => {
  /** The hands offered to every seat here: the seats', and one character's. */
  const offered = ['me', 'them', 'third', '@piece'];
  const player: HandDropSeat = { mine: 'me', worked: ['me'], holdsCards: true, movesBetweenHands: false, offered };
  const gameMaster: HandDropSeat = { mine: 'me', worked: ['me'], holdsCards: true, movesBetweenHands: true, offered };
  const guest: HandDropSeat = { mine: 'me', worked: [], holdsCards: false, movesBetweenHands: false, offered };
  /** A player working the hand of a character it owns on its rail, beside its own. */
  const owner: HandDropSeat = {
    mine: '@piece',
    worked: ['me', '@piece'],
    holdsCards: true,
    movesBetweenHands: false,
    offered,
  };

  const fromHand = (holder: string): HandDragSource => ({ kind: 'hand', holder });
  const toHand = (holder: string): HandDropTarget => ({ kind: 'hand', holder });
  const table: HandDragSource = { kind: 'table' };
  const rail: HandDropTarget = { kind: 'rail' };

  it('gives a card of this seat’s own hand to the other hand it is let go of over', () => {
    expect(handDropMove(fromHand('me'), toHand('them'), player)).toEqual({ kind: 'give', to: 'them' });
  });

  it('draws a card of another hand let go of over this seat’s own, or over its rail', () => {
    expect(handDropMove(fromHand('them'), toHand('me'), player)).toEqual({ kind: 'draw', from: 'them', into: 'me' });
    expect(handDropMove(fromHand('them'), rail, player)).toEqual({ kind: 'draw', from: 'them', into: 'me' });
  });

  it('works every hand this seat may work as its own, the rail standing for the one it works', () => {
    expect(handDropMove(fromHand('@piece'), toHand('them'), owner)).toEqual({ kind: 'give', to: 'them' });
    expect(handDropMove(fromHand('me'), toHand('them'), owner)).toEqual({ kind: 'give', to: 'them' });
    expect(handDropMove(fromHand('@piece'), toHand('me'), owner)).toEqual({ kind: 'give', to: 'me' });
    expect(handDropMove(fromHand('them'), rail, owner)).toEqual({ kind: 'draw', from: 'them', into: '@piece' });
    expect(handDropMove(fromHand('them'), toHand('me'), owner)).toEqual({ kind: 'draw', from: 'them', into: 'me' });
    expect(handDropMove(table, rail, owner)).toEqual({ kind: 'take', to: '@piece' });
    expect(handDropMove(fromHand('@piece'), rail, owner)).toEqual({ kind: 'none' });
    expect(handDropMove(fromHand('them'), toHand('@other'), owner)).toEqual({ kind: 'none' });
  });

  it('takes a card off the table into the hand it is let go of over, this seat’s own or another', () => {
    expect(handDropMove(table, toHand('them'), player)).toEqual({ kind: 'take', to: 'them' });
    expect(handDropMove(table, toHand('me'), player)).toEqual({ kind: 'take', to: 'me' });
    expect(handDropMove(table, rail, player)).toEqual({ kind: 'take', to: 'me' });
  });

  it('moves a card between two other hands for the game master alone', () => {
    expect(handDropMove(fromHand('them'), toHand('third'), player)).toEqual({ kind: 'none' });
    expect(handDropMove(fromHand('them'), toHand('third'), gameMaster)).toEqual({
      kind: 'move',
      from: 'them',
      to: 'third',
    });
  });

  it('puts a card into no hand this seat does not work that is not offered to it, drawing into one it works still', () => {
    const kept = ['me', 'them', 'third'];
    const none: HandDropMove = { kind: 'none' };
    expect(handDropMove(fromHand('me'), toHand('@kept'), { ...player, offered: kept })).toEqual(none);
    expect(handDropMove(table, toHand('@kept'), { ...player, offered: kept })).toEqual(none);
    expect(handDropMove(fromHand('them'), toHand('@kept'), { ...gameMaster, offered: kept })).toEqual(none);
    expect(handDropMove(fromHand('them'), rail, { ...owner, offered: kept })).toEqual({
      kind: 'draw',
      from: 'them',
      into: '@piece',
    });
    expect(handDropMove(table, rail, { ...owner, offered: kept })).toEqual({ kind: 'take', to: '@piece' });
    expect(handDropMove(fromHand('@piece'), toHand('them'), { ...owner, offered: kept })).toEqual({
      kind: 'give',
      to: 'them',
    });
  });

  it('does nothing over the hand a card came from, over the list outside its hands, or away from the hands', () => {
    const none: HandDropMove = { kind: 'none' };
    expect(handDropMove(fromHand('me'), toHand('me'), gameMaster)).toEqual(none);
    expect(handDropMove(fromHand('me'), rail, gameMaster)).toEqual(none);
    expect(handDropMove(fromHand('them'), toHand('them'), gameMaster)).toEqual(none);
    expect(handDropMove(fromHand('me'), { kind: 'list' }, gameMaster)).toEqual(none);
    expect(handDropMove(table, { kind: 'list' }, gameMaster)).toEqual(none);
    expect(handDropMove(fromHand('me'), { kind: 'none' }, gameMaster)).toEqual(none);
  });

  it('does nothing for a seat that may not hold cards, or that has no hand of its own yet', () => {
    expect(handDropMove(fromHand('me'), toHand('them'), guest)).toEqual({ kind: 'none' });
    expect(handDropMove(fromHand('them'), rail, guest)).toEqual({ kind: 'none' });
    expect(handDropMove(table, toHand('them'), guest)).toEqual({ kind: 'none' });
    expect(handDropMove(table, rail, { ...player, mine: '', worked: [] })).toEqual({ kind: 'none' });
  });

  it('is carried out by the move named, and by none for nothing', () => {
    const card = Card.create('カード', 'front.png', 'back.png');
    const hands = {
      give: vi.fn(() => true),
      draw: vi.fn(() => true),
      move: vi.fn(() => false),
      takeFromTable: vi.fn(() => true),
    };
    try {
      expect(carryOutHandDrop({ kind: 'give', to: 'them' }, card, hands)).toBe(true);
      expect(carryOutHandDrop({ kind: 'draw', from: 'them', into: '@piece' }, card, hands)).toBe(true);
      expect(carryOutHandDrop({ kind: 'move', from: 'them', to: 'third' }, card, hands)).toBe(false);
      expect(carryOutHandDrop({ kind: 'take', to: 'me' }, card, hands)).toBe(true);
      expect(carryOutHandDrop({ kind: 'none' }, card, hands)).toBe(false);

      expect(hands.give).toHaveBeenCalledWith(card, 'them');
      expect(hands.draw).toHaveBeenCalledWith(card, 'them', '@piece');
      expect(hands.move).toHaveBeenCalledWith(card, 'them', 'third');
      expect(hands.takeFromTable).toHaveBeenCalledWith(card, 'me');
      expect([hands.give, hands.draw, hands.move, hands.takeFromTable].map((mock) => mock.mock.calls.length)).toEqual([
        1, 1, 1, 1,
      ]);
    } finally {
      card.destroy();
    }
  });
});

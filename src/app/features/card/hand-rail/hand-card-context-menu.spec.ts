import type { TranslateFn } from '@axe/application/i18n/translate.token';
import {
  buildCardReceiverMenu,
  buildHandSortMenu,
  buildPlayDroppedCardMenu,
  buildRailHolderMenu,
} from '@axe/features/card/hand-rail/hand-card-context-menu';

const t = ((key: string) => key) as TranslateFn;

describe('the menu of who a hand card goes to', () => {
  it('names each hand and gives to the one picked', () => {
    const give = vi.fn();
    const menu = buildCardReceiverMenu(
      [
        { holder: 'user-a', name: 'あいて' },
        { holder: 'user-b', name: 'もうひとり' },
      ],
      give
    );

    expect(menu.map((entry) => entry.name)).toEqual(['あいて', 'もうひとり']);
    menu[1].action!();
    expect(give).toHaveBeenCalledWith('user-b');
  });
});

describe('the menu of how a card dropped from the hand lies', () => {
  it('offers face up, then face down', () => {
    const play = vi.fn();
    const menu = buildPlayDroppedCardMenu(play, t);

    expect(menu.map((entry) => entry.name)).toEqual(['feature.card.hand.playFaceUp', 'feature.card.hand.playFaceDown']);
    menu[0].action!();
    menu[1].action!();
    expect(play.mock.calls).toEqual([[true], [false]]);
  });
});

describe('the menu of how the hand is laid out', () => {
  it('offers every way, ticks the one in use, and picks the one chosen', () => {
    const pick = vi.fn();
    const menu = buildHandSortMenu('suit', pick, t);

    expect(menu.map((entry) => entry.name)).toEqual([
      'feature.card.hand.sortManual',
      '✔ feature.card.hand.sortSuit',
      'feature.card.hand.sortRank',
      'feature.card.hand.sortName',
    ]);
    menu[2].action!();
    menu[0].action!();
    expect(pick.mock.calls).toEqual([['rank'], ['manual']]);
  });
});

describe('the menu of which hand the rail works', () => {
  it('names each hand this seat works, ticks the one worked, and turns the rail to the one picked', () => {
    const pick = vi.fn();
    const menu = buildRailHolderMenu(
      [
        { holder: 'me', name: 'わたし' },
        { holder: '@piece', name: 'ゴブリン' },
      ],
      '@piece',
      pick
    );

    expect(menu.map((entry) => entry.name)).toEqual(['わたし', '✔ ゴブリン']);
    menu[0].action!();
    expect(pick).toHaveBeenCalledWith('me');
  });
});

import { ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { buildCardStackContextMenu } from '@axe/features/card/card-stack/card-stack-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');

/** The menu of a deck, with every callback a mock save the one for showing its details. */
function menuOf(cardStack: CardStack, onShowDetail: (cs: CardStack) => void = vi.fn()) {
  return buildCardStackContextMenu(
    cardStack,
    50,
    vi.fn(),
    vi.fn(),
    vi.fn(),
    vi.fn(),
    2,
    vi.fn(),
    vi.fn(),
    vi.fn(),
    vi.fn(),
    onShowDetail,
    t
  );
}

/** Runs the entry of a menu that goes by the name. */
function choose(actions: { name: string; action?: () => void }[], name: string): void {
  actions.find((action) => action.name === name)!.action!();
}

describe('buildCardStackContextMenu', () => {
  it('splits the deck through its callback only where two seats or more play', () => {
    const cardStack = CardStack.create('test stack');
    const split = (seats: number, onSplitStack: () => unknown) =>
      buildCardStackContextMenu(
        cardStack,
        50,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        onSplitStack,
        seats,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        t
      ).find((action) => action.name === t('feature.cardStack.contextMenu.splitByPeers'))!;

    try {
      expect(split(1, vi.fn()).enabled).toBe(false);

      const onSplitStack = vi.fn();
      const entry = split(2, onSplitStack);
      expect(entry.enabled).toBe(true);
      entry.action?.();
      expect(onSplitStack).toHaveBeenCalledOnce();
    } finally {
      cardStack.destroy();
    }
  });

  it('copies a deck with nobody holding its cards, as a card in a deck is given a holder by the game master alone', () => {
    const cardStack = CardStack.create('test stack');
    const copy = CardStack.create('test stack');
    const card = Card.create('剣の2', 'front.png', 'back.png');
    copy.putOnTop(card);
    card.owner = 'acct_bob';
    vi.spyOn(ObjectSerializer.instance, 'parseXml').mockReturnValue(copy);
    PeerCursor.createMyCursor().role = PeerRole.Player;

    try {
      const actions = buildCardStackContextMenu(
        cardStack,
        50,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        2,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        t
      );
      actions.find((action) => action.name === t('feature.tabletop.contextMenu.copy'))?.action?.();

      expect(copy.cards.map((copied) => copied.owner)).toEqual(['']);
    } finally {
      vi.restoreAllMocks();
      copy.destroy();
      cardStack.destroy();
    }
  });

  it('offers drawing to the hand and drawing several right below drawing one, and does each', () => {
    const cardStack = CardStack.create('test stack');
    const onDrawCard = vi.fn();
    const onDrawToHand = vi.fn();
    const onDrawCards = vi.fn();

    try {
      const actions = buildCardStackContextMenu(
        cardStack,
        50,
        onDrawCard,
        onDrawToHand,
        onDrawCards,
        vi.fn(),
        2,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        t
      );
      const drawIndex = actions.findIndex((action) => action.name === '１枚引く');

      expect(drawIndex).toBeGreaterThanOrEqual(0);
      expect(actions[drawIndex + 1].name).toBe('１枚引いて手札に加える');
      expect(actions[drawIndex + 2].name).toBe('X枚を引く');

      actions[drawIndex + 1].action?.();
      actions[drawIndex + 2].action?.();

      expect(onDrawToHand).toHaveBeenCalledOnce();
      expect(onDrawCards).toHaveBeenCalledOnce();
    } finally {
      cardStack.destroy();
    }
  });

  it('offers dealing the deck out to everyone, then to those picked, before splitting it', () => {
    const cardStack = CardStack.create('test stack');
    try {
      const actions = buildCardStackContextMenu(
        cardStack,
        50,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        2,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        t
      );
      const dealIndex = actions.findIndex((action) => action.name === '全員に配り切る');

      expect(dealIndex).toBeGreaterThanOrEqual(0);
      expect(actions.slice(dealIndex - 1, dealIndex + 3).map((action) => action.name)).toEqual([
        '一番上のカードの項目を全カードにコピー',
        '全員に配り切る',
        '相手を選んで配り切る…',
        '山札を人数分に分割する',
      ]);
    } finally {
      cardStack.destroy();
    }
  });

  it('deals to everyone and opens the choice of whom to deal to through their own callbacks, for any seat the menu opens for', () => {
    const cardStack = CardStack.create('test stack');
    const onDealAll = vi.fn();
    const onDealToChosen = vi.fn();
    try {
      for (const seats of [0, 1, 2]) {
        const actions = buildCardStackContextMenu(
          cardStack,
          50,
          vi.fn(),
          vi.fn(),
          vi.fn(),
          vi.fn(),
          seats,
          vi.fn(),
          onDealAll,
          onDealToChosen,
          vi.fn(),
          vi.fn(),
          t
        );
        const dealAll = actions.find((action) => action.name === '全員に配り切る')!;
        const dealToChosen = actions.find((action) => action.name === '相手を選んで配り切る…')!;
        expect(Object.keys(dealAll).sort()).toEqual(['action', 'name']);
        expect(Object.keys(dealToChosen).sort()).toEqual(['action', 'name']);

        dealAll.action!();
        expect([onDealAll.mock.calls.length, onDealToChosen.mock.calls.length]).toEqual([1, 0]);
        dealToChosen.action!();
        expect([onDealAll.mock.calls.length, onDealToChosen.mock.calls.length]).toEqual([1, 1]);
        onDealAll.mockClear();
        onDealToChosen.mockClear();
      }
    } finally {
      cardStack.destroy();
    }
  });

  it('no longer offers the card list, which the sheet now holds', () => {
    const cardStack = CardStack.create('test stack');
    try {
      const actions = buildCardStackContextMenu(
        cardStack,
        50,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        2,
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        t
      );
      expect(actions.some((action) => action.name === 'カード一覧')).toBe(false);
    } finally {
      cardStack.destroy();
    }
  });

  it('hides the count on the deck, and offers to show it again the next time', () => {
    const cardStack = CardStack.create('test stack');
    try {
      choose(menuOf(cardStack), '枚数を非表示にする');

      expect(cardStack.isShowTotal).toBe(false);
      expect(menuOf(cardStack).map((action) => action.name)).toContain('枚数を表示する');

      choose(menuOf(cardStack), '枚数を表示する');

      expect(cardStack.isShowTotal).toBe(true);
    } finally {
      cardStack.destroy();
    }
  });

  it('gives every card in the deck the size of the one on top', () => {
    const cardStack = CardStack.create('test stack');
    const bottom = cardStack.putOnTop(Card.create('下', 'front.png', 'back.png', 3))!;
    const top = cardStack.putOnTop(Card.create('上', 'front.png', 'back.png', 1))!;
    try {
      choose(menuOf(cardStack), 'カードサイズを揃える');

      expect([bottom.size, top.size]).toEqual([1, 1]);
    } finally {
      cardStack.destroy();
    }
  });

  it('opens the sheet of the deck from "show details"', () => {
    const cardStack = CardStack.create('test stack');
    const onShowDetail = vi.fn();
    try {
      choose(menuOf(cardStack, onShowDetail), '詳細を表示');

      expect(onShowDetail).toHaveBeenCalledWith(cardStack);
    } finally {
      cardStack.destroy();
    }
  });

  it('takes the deck off the table for good from "delete the deck"', () => {
    const cardStack = CardStack.create('test stack');
    const destroyed = vi.spyOn(cardStack, 'destroy');
    try {
      choose(menuOf(cardStack), '山札を削除する');

      expect(destroyed).toHaveBeenCalledOnce();
      expect(cardStack.location.name).toBe('graveyard');
    } finally {
      vi.restoreAllMocks();
      cardStack.destroy();
    }
  });

  it('offers the entries for its switches just before copying its sheet, set apart by a line', () => {
    const press = { name: 'スイッチを押す', action: vi.fn() };
    const menu = buildCardStackContextMenu(
      CardStack.create('test stack'),
      50,
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
      2,
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
      t,
      [press]
    );

    const at = menu.indexOf(press);
    expect(menu[at - 1]).toBe(ContextMenuSeparator);
    expect(menu[at + 1]).toBe(ContextMenuSeparator);
    expect(menu[at + 2].name).toBe(t('feature.cardStack.contextMenu.copySchema'));
  });
});

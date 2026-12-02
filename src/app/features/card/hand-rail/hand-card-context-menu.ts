import { type CardSeat, seatLabelOf } from '@axe/application/card/card-game.service';
import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { HAND_SORTS, type HandSort } from '@axe/domain/card/hand-sort';

const HAND_SORT_LABEL_KEYS: Readonly<Record<HandSort, string>> = {
  manual: 'feature.card.hand.sortManual',
  suit: 'feature.card.hand.sortSuit',
  rank: 'feature.card.hand.sortRank',
  name: 'feature.card.hand.sortName',
};

/** The ways the rail can lay the hand out, the one it lays it out in now ticked. */
export function buildHandSortMenu(
  current: HandSort,
  pick: (sort: HandSort) => void,
  t: TranslateFn
): ContextMenuAction[] {
  return HAND_SORTS.map((sort) => ({
    name: (sort === current ? '✔ ' : '') + t(HAND_SORT_LABEL_KEYS[sort]),
    action: () => pick(sort),
  }));
}

/**
 * The participants cards can go to, as a card given from your hand or a hand handed over, one entry
 * each under the name they sit under, or the start of their user id where they have none.
 */
export function buildCardReceiverMenu(seats: readonly CardSeat[], pick: (userId: string) => void): ContextMenuAction[] {
  return seats.map((seat) => ({
    name: seatLabelOf(seat),
    action: () => pick(seat.userId),
  }));
}

/**
 * The two ways a card dragged out of your hand can be laid where it was dropped, face up first, as
 * the hand's own buttons offer them.
 */
export function buildPlayDroppedCardMenu(play: (faceUp: boolean) => void, t: TranslateFn): ContextMenuAction[] {
  return [
    { name: t('feature.card.hand.playFaceUp'), action: () => play(true) },
    { name: t('feature.card.hand.playFaceDown'), action: () => play(false) },
  ];
}

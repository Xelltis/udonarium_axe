import type { HandHolder } from '@axe/application/card/card-hands.service';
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
 * The hands cards can go to, as a card given from your hand or a hand handed over, one entry each
 * under the name the hand goes by, picking whose it is.
 */
export function buildCardReceiverMenu(
  hands: readonly Pick<HandHolder, 'holder' | 'name'>[],
  pick: (holder: string) => void
): ContextMenuAction[] {
  return hands.map((hand) => ({
    name: hand.name,
    action: () => pick(hand.holder),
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

/**
 * The hands the rail may be turned to, one entry each under the name the hand goes by, the one it
 * works ticked, picking which it works.
 */
export function buildRailHolderMenu(
  hands: readonly Pick<HandHolder, 'holder' | 'name'>[],
  current: string,
  pick: (holder: string) => void
): ContextMenuAction[] {
  return hands.map((hand) => ({
    name: (hand.holder === current ? '✔ ' : '') + hand.name,
    action: () => pick(hand.holder),
  }));
}

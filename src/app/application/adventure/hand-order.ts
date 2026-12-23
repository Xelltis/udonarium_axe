import type { AskedOfHand } from '@axe/core/event/domain-events';
import type { HandOrder } from '@axe/domain/rules5e/hand';
import { isConditionName } from '@axe/domain/rules5e/rules-data';
import { isQuestion } from '@axe/domain/rules5e/telling';

/** What a seat asks of a hand, as the rules have it: names of what they know nothing of are left out. */
export function asHandOrder({ cures, asked, ...order }: AskedOfHand): HandOrder {
  return {
    ...order,
    ...(cures ? { cures: cures.filter(isConditionName) } : {}),
    ...(asked ? { asked: { of: asked.of.filter(isQuestion), words: asked.words } } : {}),
  };
}

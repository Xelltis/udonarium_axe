import type { RunCast } from '@axe/domain/adventure/run-board';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { goesByOrders, handOver } from '@axe/domain/rules5e/whose-hand';

/** Whether one of an adventure takes its turns by itself: a foe unless a hand plays it, one of the party where asked to. */
export function actsByItself({ piece, band }: Pick<RunCast, 'piece' | 'band'>): boolean {
  return band ? piece.autoPlay !== '0' : piece.autoPlay === '1';
}

/**
 * By whose hand the turns of one of a fight are played: its own, or that of whoever has total control of it (see
 * `handOver`); nobody's where they go by themselves, as those of one that fights for a side not its own do, and of one
 * that does as it was commanded (see `goesByOrders`).
 */
export function playedBy(cast: readonly RunCast[], one: RunCast): RunCast | undefined {
  const { mark, fighter } = one;
  if (goesByOrders(fighter.effects)) return undefined;
  const over = handOver(mark, fighter.effects);
  if (over === mark) return one;
  const hand = over === undefined ? one : cast.find((each) => each.mark === over);
  return !hand || actsByItself(hand) || (hand === one && fighter.home !== undefined) ? undefined : hand;
}

/**
 * Who answers for one of a fight that is asked something: whoever has it react by spending their own reaction (see
 * `ConditionGiven.commanded`) or has total control of it, and itself otherwise.
 */
export function answererOf(cast: readonly RunCast[], one: RunCast): RunCast {
  const on = one.fighter.effects.find(({ commanded, boon }) => commanded === 'inTurn' || boon?.gripped);
  return (on && cast.find(({ mark }) => mark === on.from)) ?? one;
}

/**
 * The mark of whoever's hand plays one of an adventure for what is on it, as `fighters` keeps that (see `handOver`):
 * its own for one that does what it was told in words; nothing for anybody else.
 */
export function keptOver(fighters: string, mark: string): string | undefined {
  if (!fighters.includes('"gripped":true') && !fighters.includes('"worded":true')) return undefined;
  return handOver(mark, readFightersKept(fighters)[mark]?.effects);
}

/** Whether one of an adventure does as it was commanded, and no hand plays it, as `fighters` keeps that (see `goesByOrders`). */
export function keptToOrders(fighters: string, mark: string): boolean {
  return fighters.includes('"heeds":') && goesByOrders(readFightersKept(fighters)[mark]?.effects);
}

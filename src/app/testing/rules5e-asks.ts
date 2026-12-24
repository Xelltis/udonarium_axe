import { type Answer, type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle } from '@axe/domain/rules5e/battle';
import { type Draw, taped } from '@axe/domain/rules5e/rules-dice';

/** What came of something somebody was asked about in the middle, and all they were asked, in order. */
export interface AskedThrough<T> {
  readonly done: T;
  readonly battle: Battle;
  readonly asked: readonly Asked[];
}

/**
 * Does something in a fight as a seat that runs an adventure does: those of the party are asked what they do, and it is
 * worked out all over from the same draws on a fight made anew with each answer. They answer with the picks in turn, and
 * let everything be once those are used up; the foes settle everything for themselves.
 */
export function askedThrough<T>(
  make: () => Battle,
  doing: (battle: Battle, draw: Draw) => T,
  draw: Draw,
  picks: readonly string[] = []
): AskedThrough<T> {
  const asked: Asked[] = [];
  let answers: readonly Answer[] = [];
  let drawn: readonly number[] = [];
  for (;;) {
    const tape = taped(draw, drawn);
    const battle = make();
    battle.asking = askingWith(({ side }) => side !== 'party', answers);
    try {
      return { done: doing(battle, tape.draw), battle, asked };
    } catch (error) {
      if (!(error instanceof AskedNow)) throw error;
      const pick = picks[asked.length] ?? PASS;
      asked.push(error.asked);
      answers = [...error.answers, { key: error.asked.key, pick }];
      drawn = tape.drawn;
    }
  }
}

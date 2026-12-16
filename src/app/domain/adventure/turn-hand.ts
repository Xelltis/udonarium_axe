import type { RunCast } from '@axe/domain/adventure/run-board';

/** Whether one of an adventure takes its turns by itself: a foe unless a hand plays it, one of the party where asked to. */
export function actsByItself({ piece, band }: Pick<RunCast, 'piece' | 'band'>): boolean {
  return band ? piece.autoPlay !== '0' : piece.autoPlay === '1';
}

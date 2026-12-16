import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { pieceWord$ } from '@axe/core/event/domain-events';
import { PieceWords } from '@axe/features/character/game-character/piece-words';

describe('PieceWords', () => {
  let words: PieceWords;
  let bound: string | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    bound = 'piece-1';
    words = new PieceWords({
      identifier: () => bound,
      say: (message) => `said ${message}`,
      destroyRef: TestBed.inject(DestroyRef),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const shown = () => words.floating().map(({ word, tone }) => `${word} ${tone}`);

  it('floats the words meant for its piece a while, in the reader’s language, each on its own time', () => {
    pieceWord$.emit({ identifier: 'piece-1', word: 'miss', tone: 'plain' });
    pieceWord$.emit({ identifier: 'piece-2', word: 'crit', tone: 'strong' });
    expect(shown()).toEqual(['said miss plain']);
    vi.advanceTimersByTime(1000);
    pieceWord$.emit({ identifier: 'piece-1', word: 'saved', tone: 'good' });
    expect(shown()).toEqual(['said miss plain', 'said saved good']);
    vi.advanceTimersByTime(400);
    expect(shown()).toEqual(['said saved good']);
    vi.advanceTimersByTime(1000);
    expect(shown()).toEqual([]);
  });

  it('keeps the last few where many come at once, and none without a piece', () => {
    for (const word of ['a', 'b', 'c', 'd', 'e']) pieceWord$.emit({ identifier: 'piece-1', word, tone: 'plain' });
    expect(shown()).toEqual(['b', 'c', 'd', 'e'].map((word) => `said ${word} plain`));
    bound = undefined;
    pieceWord$.emit({ identifier: 'piece-1', word: 'f', tone: 'plain' });
    expect(shown()).toHaveLength(4);
  });
});

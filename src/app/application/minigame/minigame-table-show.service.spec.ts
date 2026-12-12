import { TestBed } from '@angular/core/testing';
import {
  MINIGAME_TABLE_SHOW_LIMIT_MS,
  MinigameTableShowService,
} from '@axe/application/minigame/minigame-table-show.service';

describe('MinigameTableShowService', () => {
  afterEach(() => vi.useRealTimers());

  it('shows a round of a game over the play table until it is taken down', () => {
    const show = TestBed.inject(MinigameTableShowService);
    show.show('chohan', 'r1');
    expect(show.roundOf('chohan')).toBe('r1');
    expect(show.roundOf('sicbo')).toBeNull();
    expect(show.game()).toBe('chohan');

    show.hide();
    expect(show.shown()).toBeNull();
    expect(show.roundOf('chohan')).toBeNull();
  });

  it('takes a round down on its own should it be left up too long', () => {
    vi.useFakeTimers();
    const show = TestBed.inject(MinigameTableShowService);
    show.show('sicbo', 'r1');
    vi.advanceTimersByTime(MINIGAME_TABLE_SHOW_LIMIT_MS - 1);
    expect(show.game()).toBe('sicbo');
    vi.advanceTimersByTime(1);
    expect(show.game()).toBeNull();
  });

  it('puts a newer round, of either game, in the place of the one shown, its time counted afresh', () => {
    vi.useFakeTimers();
    const show = TestBed.inject(MinigameTableShowService);
    show.show('chohan', 'r1');
    vi.advanceTimersByTime(MINIGAME_TABLE_SHOW_LIMIT_MS - 100);
    show.show('sicbo', 'r2');
    vi.advanceTimersByTime(200);
    expect(show.roundOf('sicbo')).toBe('r2');
    expect(show.roundOf('chohan')).toBeNull();
  });
});

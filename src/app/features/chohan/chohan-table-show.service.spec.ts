import { TestBed } from '@angular/core/testing';
import { CHOHAN_TABLE_SHOW_LIMIT_MS, ChohanTableShowService } from '@axe/features/chohan/chohan-table-show.service';

describe('ChohanTableShowService', () => {
  afterEach(() => vi.useRealTimers());

  it('shows a round over the play table until it is taken down', () => {
    const show = TestBed.inject(ChohanTableShowService);
    show.show('r1');
    expect(show.round()).toBe('r1');
    expect(show.shown()).toBe(true);

    show.hide();
    expect(show.shown()).toBe(false);
  });

  it('takes a round down on its own should it be left up too long', () => {
    vi.useFakeTimers();
    const show = TestBed.inject(ChohanTableShowService);
    show.show('r1');
    vi.advanceTimersByTime(CHOHAN_TABLE_SHOW_LIMIT_MS - 1);
    expect(show.shown()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(show.shown()).toBe(false);
  });

  it('puts a newer round in the place of the one shown, its time counted afresh', () => {
    vi.useFakeTimers();
    const show = TestBed.inject(ChohanTableShowService);
    show.show('r1');
    vi.advanceTimersByTime(CHOHAN_TABLE_SHOW_LIMIT_MS - 100);
    show.show('r2');
    vi.advanceTimersByTime(200);
    expect(show.round()).toBe('r2');
  });
});

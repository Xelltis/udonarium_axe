import { TestBed } from '@angular/core/testing';
import { FIGHT_TOLD_MS, FightCallService } from '@axe/application/adventure/fight-call.service';

describe('FightCallService', () => {
  let call: FightCallService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    call = TestBed.inject(FightCallService);
  });

  afterEach(() => vi.useRealTimers());

  it('calls for as long as the first turn is held back, and no longer', () => {
    expect(call.calling()).toBe(false);
    call.call();
    vi.advanceTimersByTime(FIGHT_TOLD_MS - 1);
    expect(call.calling()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(call.calling()).toBe(false);
  });

  it('calls for its whole length again where another begins meanwhile', () => {
    call.call();
    vi.advanceTimersByTime(FIGHT_TOLD_MS - 100);
    call.call();
    vi.advanceTimersByTime(FIGHT_TOLD_MS - 100);
    expect(call.calling()).toBe(true);
  });

  it('tells of a strike out of nowhere as one, and of the next fight as it is', () => {
    call.call({ ambush: true });
    expect(call.ambush()).toBe(true);
    call.call();
    expect(call.ambush()).toBe(false);
  });

  it('tells who meets whom, and nobody of the fight before where it is not told', () => {
    const sides = { heroes: ['ann.webp'], foes: [{ picture: '', name: 'Kobold', count: 2 }] };
    call.call({ sides });
    expect(call.sides()).toEqual(sides);
    call.call();
    expect(call.sides()).toEqual({ heroes: [], foes: [] });
  });

  it('tells whether one may begin any moment', () => {
    expect(call.near()).toBe(false);
    call.expect(true);
    expect(call.near()).toBe(true);
  });

  it('leaves no clock running behind it', () => {
    call.call();
    TestBed.resetTestingModule();
    expect(vi.getTimerCount()).toBe(0);
  });
});

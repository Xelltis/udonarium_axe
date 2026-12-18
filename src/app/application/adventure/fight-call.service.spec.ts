import { TestBed } from '@angular/core/testing';
import { FIGHT_TOLD_MS, FightCallService } from '@axe/application/adventure/fight-call.service';
import { AudioCache } from '@axe/core/storage/audio-cache';
import type { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { PresetSound } from '@axe/domain/media/sound-effect';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FightCallService', () => {
  let call: FightCallService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: TEST_PROVIDERS });
    call = TestBed.inject(FightCallService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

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

  it('tells of a strike out of nowhere as one, by the party or at them, and of the next fight as it is', () => {
    call.call({ ambush: true });
    expect([call.ambush(), call.sprung()]).toEqual([true, false]);
    call.call({ sprung: true });
    expect([call.ambush(), call.sprung()]).toEqual([false, true]);
    call.call();
    expect([call.ambush(), call.sprung()]).toEqual([false, false]);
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

  it('fetches the sounds it is told of with as one comes near, and only then', () => {
    const stings = ['sting', 'sprung'].map((identifier) => ({ identifier }) as AudioFile);
    [PresetSound.battleStart, PresetSound.battleAmbushed] = ['sting', 'sprung'];
    vi.spyOn(AudioStorage.instance, 'get').mockImplementation(
      (identifier) => stings.find((sting) => sting.identifier === identifier) ?? null
    );
    const fetched = vi.spyOn(AudioCache, 'streamUrlOf').mockReturnValue('');
    call.expect(false);
    expect(fetched).not.toHaveBeenCalled();
    call.expect(true);
    call.expect(true);
    expect(fetched.mock.calls).toEqual([[stings[0]], [stings[1]]]);
    [PresetSound.battleStart, PresetSound.battleAmbushed] = ['', ''];
  });

  it('leaves no clock running behind it', () => {
    call.call();
    TestBed.resetTestingModule();
    expect(vi.getTimerCount()).toBe(0);
  });
});

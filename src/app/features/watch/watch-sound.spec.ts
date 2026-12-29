import type { ReplaySoundtrack } from '@axe/domain/replay/replay-soundtrack';
import { WatchSound } from '@axe/features/watch/watch-sound';
import { BorrowedGlobals } from '@axe/testing/borrowed-globals';

class FakeAudio {
  static made: FakeAudio[] = [];
  loop = false;
  volume = 1;
  duration = 10;
  currentTime = 0;
  isPlaying = false;
  constructor(public src = '') {
    FakeAudio.made.push(this);
  }
  play(): Promise<void> {
    this.isPlaying = true;
    return Promise.resolve();
  }
  pause(): void {
    this.isPlaying = false;
  }
}

const track = {
  effects: [{ audioIdentifier: 'bell', startMs: 500, gain: 0.5 }],
  music: [{ audioIdentifier: 'theme', startMs: 0, endMs: 60_000, offsetMs: 0, gain: 0.8, fadeMs: 0 }],
} as unknown as ReplaySoundtrack;

describe('WatchSound', () => {
  const borrowed = new BorrowedGlobals();
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const soundOf = vi.fn(async (identifier: string) => new Blob([identifier]));

  beforeEach(() => {
    FakeAudio.made = [];
    soundOf.mockClear();
    borrowed.lend('Audio', FakeAudio);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:sound');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  });
  afterEach(() => {
    borrowed.giveBack();
    vi.restoreAllMocks();
  });

  it('is silent, and reads no sound, until it is turned on', async () => {
    const sound = new WatchSound(track, soundOf);
    sound.at(0, true);
    sound.at(600, true);
    await settle();
    expect(FakeAudio.made).toHaveLength(0);
    expect(soundOf).not.toHaveBeenCalled();
  });

  it('sounds the music of the moment and each effect as it is passed, not one jumped over', async () => {
    const sound = new WatchSound(track, soundOf);
    sound.turn(true);
    sound.at(100, true);
    await settle();
    expect(FakeAudio.made.map(({ isPlaying, loop }) => [isPlaying, loop])).toEqual([[true, true]]);
    sound.at(600, true);
    await settle();
    expect(FakeAudio.made).toHaveLength(2);
    expect(FakeAudio.made[1].volume).toBe(0.5);

    sound.at(0, true);
    sound.at(30_000, true);
    await settle();
    expect(FakeAudio.made).toHaveLength(2);
  });

  it('goes to where the replay is, going round as the music did', async () => {
    const sound = new WatchSound(track, soundOf);
    sound.turn(true);
    sound.at(0, true);
    await settle();
    sound.at(23_000, true);
    expect(FakeAudio.made[0].currentTime).toBe(3);
  });

  it('falls silent as the replay stands still, is turned off, or leaves the music behind', async () => {
    const sound = new WatchSound(track, soundOf);
    sound.turn(true);
    for (const silence of [() => sound.at(200, false), () => sound.turn(false), () => sound.at(70_000, true)]) {
      sound.turn(true);
      sound.at(100, true);
      await settle();
      const playing = FakeAudio.made.at(-1)!;
      expect(playing.isPlaying).toBe(true);
      silence();
      expect(playing.isPlaying).toBe(false);
    }
  });
});

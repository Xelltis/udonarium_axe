import type { AudioFile } from '@axe/core/storage/audio-file';
import { AudioOutput, VolumeType } from '@axe/core/storage/audio-output';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { SoundEffects } from '@axe/core/storage/sound-effects';
import { PresetSound } from '@axe/domain/media/sound-effect';
import { playFightSting } from '@axe/features/dungeon-run/fight-call/fight-sting-player';

describe('playFightSting', () => {
  const sting = { identifier: 'sting' } as AudioFile;

  beforeEach(() => {
    PresetSound.battleStart = 'sting';
    vi.spyOn(AudioStorage.instance, 'get').mockImplementation((identifier) => (identifier === 'sting' ? sting : null));
  });

  afterEach(() => {
    PresetSound.battleStart = '';
    vi.restoreAllMocks();
  });

  function playedWhile(state: AudioContextState) {
    const play = vi.spyOn(SoundEffects, 'playInTime').mockResolvedValue();
    vi.spyOn(AudioOutput, 'context', 'get').mockReturnValue({ state, currentTime: 1 } as AudioContext);
    playFightSting();
    return play;
  }

  it('makes nothing while the page may not sound anything yet, so that it does not come late', () => {
    expect(playedWhile('suspended')).not.toHaveBeenCalled();
  });

  it('goes through the channel of the effects, in time with what is seen', () => {
    expect(playedWhile('running')).toHaveBeenCalledWith(sting, expect.any(Number), VolumeType.EFFECT, 0.5);
  });

  it('stays silent where the sound is not among those of the tool', () => {
    PresetSound.battleStart = '';
    expect(playedWhile('running')).not.toHaveBeenCalled();
  });
});

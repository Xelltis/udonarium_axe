import type { AudioFile } from '@axe/core/storage/audio-file';
import { AudioOutput, VolumeType } from '@axe/core/storage/audio-output';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { SoundEffects } from '@axe/core/storage/sound-effects';
import { PresetSound } from '@axe/domain/media/sound-effect';
import { playFightSting } from '@axe/features/dungeon-run/fight-call/fight-sting-player';

describe('playFightSting', () => {
  const sting = { identifier: 'sting' } as AudioFile;
  const sprung = { identifier: 'sprung' } as AudioFile;

  beforeEach(() => {
    [PresetSound.battleStart, PresetSound.battleAmbushed] = ['sting', 'sprung'];
    vi.spyOn(AudioStorage.instance, 'get').mockImplementation(
      (identifier) => [sting, sprung].find((one) => one.identifier === identifier) ?? null
    );
  });

  afterEach(() => {
    [PresetSound.battleStart, PresetSound.battleAmbushed] = ['', ''];
    vi.restoreAllMocks();
  });

  function playedWhile(state: AudioContextState, told: { sprung?: boolean } = {}) {
    const play = vi.spyOn(SoundEffects, 'playInTime').mockResolvedValue();
    vi.spyOn(AudioOutput, 'context', 'get').mockReturnValue({ state, currentTime: 1 } as AudioContext);
    playFightSting(told);
    return play;
  }

  it('makes nothing while the page may not sound anything yet, so that it does not come late', () => {
    expect(playedWhile('suspended')).not.toHaveBeenCalled();
  });

  it('goes through the channel of the effects, in time with what is seen', () => {
    expect(playedWhile('running')).toHaveBeenCalledWith(sting, expect.any(Number), VolumeType.EFFECT, 0.5);
  });

  it('sounds a sting of its own for a fight that foes lying in wait sprang out to begin', () => {
    expect(playedWhile('running', { sprung: true }).mock.calls.map(([played]) => played)).toEqual([sprung]);
  });

  it('stays silent where the sound is not among those of the tool', () => {
    PresetSound.battleStart = '';
    expect(playedWhile('running')).not.toHaveBeenCalled();
  });
});

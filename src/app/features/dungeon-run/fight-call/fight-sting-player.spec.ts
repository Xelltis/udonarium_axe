import { AudioOutput, VolumeType } from '@axe/core/storage/audio-output';
import { playFightSting } from '@axe/features/dungeon-run/fight-call/fight-sting-player';

describe('playFightSting', () => {
  afterEach(() => vi.restoreAllMocks());

  it('makes nothing while the page may not sound anything yet, so that it does not come late', () => {
    const channel = vi.spyOn(AudioOutput, 'channelInput');
    vi.spyOn(AudioOutput, 'context', 'get').mockReturnValue({ state: 'suspended' } as AudioContext);
    playFightSting();
    expect(channel).not.toHaveBeenCalled();
  });

  it('goes through the channel of the effects, and stays silent where no sound can be made', () => {
    const channel = vi.spyOn(AudioOutput, 'channelInput').mockReturnValue({} as AudioNode);
    vi.spyOn(AudioOutput, 'context', 'get').mockReturnValue({ state: 'running', currentTime: 1 } as AudioContext);
    expect(playFightSting).not.toThrow();
    expect(channel).toHaveBeenCalledWith(VolumeType.EFFECT);
  });
});

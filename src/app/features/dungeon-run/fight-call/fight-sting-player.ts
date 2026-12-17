import { scheduleFightSting } from '@axe/core/audio/fight-sting';
import { AudioOutput, VolumeType } from '@axe/core/storage/audio-output';

/**
 * Sounds the sting of a fight beginning through the channel the effects are heard through, at once or not
 * at all: a page that may not make sounds yet stays silent rather than sound it whenever it is let.
 */
export function playFightSting(): void {
  try {
    const { context } = AudioOutput;
    if (context.state !== 'running') return;
    scheduleFightSting(context, AudioOutput.channelInput(VolumeType.EFFECT), context.currentTime + 0.01);
  } catch {
    return;
  }
}

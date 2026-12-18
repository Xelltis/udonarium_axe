import { AudioOutput, VolumeType } from '@axe/core/storage/audio-output';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { SoundEffects } from '@axe/core/storage/sound-effects';
import { PresetSound } from '@axe/domain/media/sound-effect';

/** How loud the sting is against the sounds of the effects, which are played at half. */
const STING_LEVEL = 0.6;

/** How late it may still come in, in seconds: past the second blow either opens with, it strikes out of time. */
const STING_LATEST_S = 0.5;

/**
 * Sounds the sting of a fight beginning through the channel the effects are heard through, in time with
 * what is seen or not at all: a page that may not make sounds yet stays silent rather than sound it
 * whenever it is let. One that foes lying in wait sprang out to begin has a sting of its own.
 */
export function playFightSting({ sprung = false } = {}): void {
  if (AudioOutput.context.state !== 'running') return;
  const sting = AudioStorage.instance.get(sprung ? PresetSound.battleAmbushed : PresetSound.battleStart);
  if (sting) void SoundEffects.playInTime(sting, STING_LEVEL, VolumeType.EFFECT, STING_LATEST_S);
}

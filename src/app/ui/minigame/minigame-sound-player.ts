import { type ChimePreset, playChime } from '@axe/core/audio/turn-chime';
import { AudioOutput, type VolumeType } from '@axe/core/storage/audio-output';

/** How long a moment heard is not sounded again, as a second scene drawing the same round tells it too. */
const HEARD_FOR_MS = 3000;

/**
 * The moments of a game's round heard lately on this screen, so that a moment told by the panel and by
 * the table floated over the play table at once is sounded once.
 */
export class HeardMoments {
  private readonly heard = new Map<string, number>();

  /** Whether a moment has not been heard lately, taking it as heard now. */
  isNew(key: string): boolean {
    const now = Date.now();
    for (const [each, at] of this.heard) if (now - at > HEARD_FOR_MS) this.heard.delete(each);
    if (this.heard.has(key)) return false;
    this.heard.set(key, now);
    return true;
  }
}

/** Plays a game's sound through a channel, or nothing where the page cannot make sounds. */
export function playMinigameSound(preset: ChimePreset, channel: VolumeType): void {
  try {
    playChime(AudioOutput.context, preset, AudioOutput.channelInput(channel));
  } catch {
    return;
  }
}

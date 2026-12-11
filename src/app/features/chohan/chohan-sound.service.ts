import { inject, Injectable } from '@angular/core';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { type ChimePreset, playChime } from '@axe/core/audio/turn-chime';
import { AudioOutput, VolumeType } from '@axe/core/storage/audio-output';
import {
  CHOHAN_SOUND_LIFT,
  CHOHAN_SOUND_LOST,
  CHOHAN_SOUND_RATTLE,
  CHOHAN_SOUND_SETTLE,
  CHOHAN_SOUND_SLAM,
  CHOHAN_SOUND_SLIDE,
  CHOHAN_SOUND_STAMP_BRUSH,
  CHOHAN_SOUND_STAMP_LIGHT,
  CHOHAN_SOUND_STAMP_STRUCK,
  CHOHAN_SOUND_TOSS,
  CHOHAN_SOUND_WON,
} from '@axe/features/chohan/chohan-sound-presets';
import { outcomeOf } from '@axe/features/chohan/chohan-view';
import type { ChohanCue, ChohanCueKind, ChohanCueStamp } from '@axe/infrastructure/chohan-3d/chohan-scene-port';

/** How long a moment heard is not sounded again, as a second scene drawing the same round tells it too. */
const HEARD_FOR_MS = 3000;

/** The sound of each moment of the round, but the stamp's, which follows how the stamp is put down. */
const SOUNDS: Readonly<Record<Exclude<ChohanCueKind, 'stamp'>, ChimePreset>> = {
  toss: CHOHAN_SOUND_TOSS,
  rattle: CHOHAN_SOUND_RATTLE,
  slam: CHOHAN_SOUND_SLAM,
  slide: CHOHAN_SOUND_SLIDE,
  lift: CHOHAN_SOUND_LIFT,
  settle: CHOHAN_SOUND_SETTLE,
};

const STAMP_SOUNDS: Readonly<Record<ChohanCueStamp, ChimePreset>> = {
  brush: CHOHAN_SOUND_STAMP_BRUSH,
  struck: CHOHAN_SOUND_STAMP_STRUCK,
  light: CHOHAN_SOUND_STAMP_LIGHT,
};

/**
 * Sounds the chō-han table on this screen alone, each moment as the scene drawing it reaches it: the
 * dice tossed in and rattled, the cup slammed down, a bet slid on, the cup lifted, the stamp, and the
 * bets settled, with a call of its own for this seat's bet won or lost. The cup, the dice and the chips
 * sound through the channel for handling things, and the stamp and this seat's call through the one
 * for effects, so the reader's volumes for each hold.
 *
 * The panel and the table floated over the play table may draw the same round at once; a moment is
 * sounded once however many scenes tell it.
 */
@Injectable({ providedIn: 'root' })
export class ChohanSoundService {
  private readonly chohan = inject(ChohanService);
  private readonly heard = new Map<string, number>();

  /** Sounds a moment a scene has reached, unless it was just heard. */
  cue(cue: ChohanCue): void {
    const now = Date.now();
    for (const [key, at] of this.heard) if (now - at > HEARD_FOR_MS) this.heard.delete(key);
    const key = `${cue.kind}|${cue.key}`;
    if (this.heard.has(key)) return;
    this.heard.set(key, now);
    if (cue.kind === 'stamp') {
      this.play(STAMP_SOUNDS[cue.stamp ?? 'brush'], VolumeType.EFFECT);
      return;
    }
    this.play(SOUNDS[cue.kind], VolumeType.HANDLING);
    if (cue.kind === 'settle') this.callMine();
  }

  /** Plays a sound through a channel, or nothing where the page cannot make sounds. */
  play(preset: ChimePreset, channel: VolumeType): void {
    try {
      playChime(AudioOutput.context, preset, AudioOutput.channelInput(channel));
    } catch {
      return;
    }
  }

  /** Calls out this seat's own bet won or lost on the throw shown. */
  private callMine(): void {
    const bet = this.chohan.myBet();
    const outcome = bet ? outcomeOf(bet, this.chohan.table()?.shownDice ?? null) : null;
    if (outcome?.kind === 'won') this.play(CHOHAN_SOUND_WON, VolumeType.EFFECT);
    else if (outcome?.kind === 'lost') this.play(CHOHAN_SOUND_LOST, VolumeType.EFFECT);
  }
}

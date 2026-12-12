import { inject, Injectable } from '@angular/core';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import type { ChimePreset } from '@axe/core/audio/turn-chime';
import { VolumeType } from '@axe/core/storage/audio-output';
import { outcomeOf } from '@axe/features/chohan/chohan-view';
import type { ChohanCue, ChohanCueKind } from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { HeardMoments, playMinigameSound } from '@axe/ui/minigame/minigame-sound-player';
import {
  diceRattleSound,
  diceTossSound,
  MINIGAME_SOUND_LIFT,
  MINIGAME_SOUND_LOST,
  MINIGAME_SOUND_SETTLE,
  MINIGAME_SOUND_SLAM,
  MINIGAME_SOUND_SLIDE,
  MINIGAME_SOUND_WON,
  MINIGAME_STAMP_SOUNDS,
} from '@axe/ui/minigame/minigame-sound-presets';

/** The sound of each moment of the round, but the stamp's, which follows how the stamp is put down. */
const SOUNDS: Readonly<Record<Exclude<ChohanCueKind, 'stamp'>, ChimePreset>> = {
  toss: diceTossSound(2),
  rattle: diceRattleSound(2, [0, 0.115, 0.23, 0.345], 0.4),
  slam: MINIGAME_SOUND_SLAM,
  slide: MINIGAME_SOUND_SLIDE,
  lift: MINIGAME_SOUND_LIFT,
  settle: MINIGAME_SOUND_SETTLE,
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
  private readonly heard = new HeardMoments();

  /** Sounds a moment a scene has reached, unless it was just heard. */
  cue(cue: ChohanCue): void {
    if (!this.heard.isNew(`${cue.kind}|${cue.key}`)) return;
    if (cue.kind === 'stamp') {
      this.play(MINIGAME_STAMP_SOUNDS[cue.stamp ?? 'brush'], VolumeType.EFFECT);
      return;
    }
    this.play(SOUNDS[cue.kind], VolumeType.HANDLING);
    if (cue.kind === 'settle') this.callMine();
  }

  /** Plays a sound through a channel, or nothing where the page cannot make sounds. */
  play(preset: ChimePreset, channel: VolumeType): void {
    playMinigameSound(preset, channel);
  }

  /** Calls out this seat's own bet won or lost on the throw shown. */
  private callMine(): void {
    const bet = this.chohan.myBet();
    const outcome = bet ? outcomeOf(bet, this.chohan.table()?.shownDice ?? null) : null;
    if (outcome?.kind === 'won') this.play(MINIGAME_SOUND_WON, VolumeType.EFFECT);
    else if (outcome?.kind === 'lost') this.play(MINIGAME_SOUND_LOST, VolumeType.EFFECT);
  }
}

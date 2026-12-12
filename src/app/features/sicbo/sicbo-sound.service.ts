import { inject, Injectable } from '@angular/core';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import type { ChimePreset } from '@axe/core/audio/turn-chime';
import { VolumeType } from '@axe/core/storage/audio-output';
import { SICBO_SOUND_GLOW, SICBO_SOUND_TRIPLE } from '@axe/features/sicbo/sicbo-sound-presets';
import { outcomeOf } from '@axe/features/sicbo/sicbo-view';
import type { SicboCue, SicboCueKind } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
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
const SOUNDS: Readonly<Record<Exclude<SicboCueKind, 'stamp'>, ChimePreset>> = {
  toss: diceTossSound(3),
  rattle: diceRattleSound(3, [0, 0.17, 0.34], 0.5),
  slam: MINIGAME_SOUND_SLAM,
  slide: MINIGAME_SOUND_SLIDE,
  lift: MINIGAME_SOUND_LIFT,
  glow: SICBO_SOUND_GLOW,
  triple: SICBO_SOUND_TRIPLE,
  settle: MINIGAME_SOUND_SETTLE,
};

/** The moments that sound as effects rather than as things handled. */
const EFFECTS: ReadonlySet<SicboCueKind> = new Set(['stamp', 'glow', 'triple']);

/**
 * Sounds the sic bo table on this screen alone, each moment as the scene drawing it reaches it: the
 * three dice tossed up and rattled, the dish slammed down, a bet slid on, the cover lifted, the stamp,
 * the won spots lit, a triple's fanfare, and the bets settled, with a call of its own for this seat's
 * bet won or lost. The dish, the dice and the chips sound through the channel for handling things, and
 * the stamp, the light, the fanfare and this seat's call through the one for effects, so the reader's
 * volumes for each hold.
 *
 * The panel and the table floated over the play table may draw the same round at once; a moment is
 * sounded once however many scenes tell it.
 */
@Injectable({ providedIn: 'root' })
export class SicboSoundService {
  private readonly sicbo = inject(SicboService);
  private readonly heard = new HeardMoments();

  /** Sounds a moment a scene has reached, unless it was just heard. */
  cue(cue: SicboCue): void {
    if (!this.heard.isNew(`${cue.kind}|${cue.key}`)) return;
    const preset = cue.kind === 'stamp' ? MINIGAME_STAMP_SOUNDS[cue.stamp ?? 'brush'] : SOUNDS[cue.kind];
    this.play(preset, EFFECTS.has(cue.kind) ? VolumeType.EFFECT : VolumeType.HANDLING);
    if (cue.kind === 'settle') this.callMine();
  }

  /** Plays a sound through a channel, or nothing where the page cannot make sounds. */
  play(preset: ChimePreset, channel: VolumeType): void {
    playMinigameSound(preset, channel);
  }

  /** Calls out this seat's own bet won or lost on the throw shown. */
  private callMine(): void {
    const bet = this.sicbo.myBet();
    const outcome = bet ? outcomeOf(bet, this.sicbo.table()?.shownDice ?? null) : null;
    if (outcome?.kind === 'won') this.play(MINIGAME_SOUND_WON, VolumeType.EFFECT);
    else if (outcome?.kind === 'lost') this.play(MINIGAME_SOUND_LOST, VolumeType.EFFECT);
  }
}

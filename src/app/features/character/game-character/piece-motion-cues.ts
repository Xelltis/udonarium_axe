import { afterNextRender, effect, untracked } from '@angular/core';
import { ModelActsService } from '@axe/application/tabletop/model-acts.service';
import { PieceMotionsService } from '@axe/application/tabletop/piece-motions.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { multiAnglePieceMotionMode } from '@axe/domain/tabletop/multi-angle';
import { PieceMotionKind } from '@axe/domain/tabletop/world/piece-motions';

/** How a piece that falls falls on the canvas, by how the page plays it. */
const FALLS: Readonly<Record<string, PieceMotionKind>> = {
  dissolve: 'defeat-dissolve',
  bisect: 'defeat-bisect',
  flinch: 'defeat-flinch',
};

/** What a piece's motions on the canvas are cued by. */
export interface PieceMotionCuesSources {
  readonly motions: PieceMotionsService;
  readonly modelActs: ModelActsService;
  readonly tabletop: TabletopService;
  /** The piece, or null while none is bound. */
  readonly character: () => GameCharacter | null;
  /** Whether the canvas draws the piece, which is where its motions are played. */
  readonly drawnOnCanvas: () => boolean;
  /** Whether the piece turns round on its own while names run round the pieces. */
  readonly turnsOnItsOwn: () => boolean;
  /** How long one turn of the piece round on its own takes. */
  readonly revolutionSeconds: () => number;
  /** Where in its turn round the piece starts, so the pieces do not all turn as one. */
  readonly phase: () => number;
  /** How the piece goes down, set only while an effect is aimed at it. */
  readonly defeatReaction: () => string;
  /** The flash the piece is drawn with for a moment after a hit or a heal. */
  readonly hitFlash: () => 'damage' | 'heal' | null;
}

/**
 * The motions the canvas plays on a piece as things happen to it: turning round on its own, bouncing
 * in as it is set down, falling as it goes down, and shaking as it is hit.
 */
export class PieceMotionCues {
  /** The piece held fallen, until it gets up again or another falls in its place. */
  private felling: string | null = null;

  constructor(private readonly from: PieceMotionCuesSources) {}

  /** Starts following the piece; made while the piece is built, as every effect is. */
  follow(): void {
    const { motions, modelActs, tabletop } = this.from;
    effect(() => {
      const char = this.from.character();
      if (!char) return;
      const turning = this.from.turnsOnItsOwn()
        ? {
            mode: multiAnglePieceMotionMode(tabletop.display().multiAngleMotionMode),
            revolutionSeconds: this.from.revolutionSeconds(),
            pauseSeconds: tabletop.display().multiAnglePauseSeconds,
            phase: this.from.phase(),
          }
        : null;
      untracked(() => motions.turnOnItsOwn(char.identifier, turning));
    });
    afterNextRender(() => {
      const char = this.from.character();
      if (char && this.from.drawnOnCanvas()) motions.play(char.identifier, 'bounce-in');
    });
    effect(() => {
      const reaction = this.from.defeatReaction();
      const char = this.from.character();
      untracked(() => {
        if (this.felling) motions.stop(this.felling);
        this.felling = null;
        const falls = FALLS[reaction];
        if (!char || !this.from.drawnOnCanvas() || !falls) return;
        motions.play(char.identifier, falls, { holds: true });
        this.felling = char.identifier;
      });
    });
    effect(() => {
      if (this.from.hitFlash() !== 'damage' || this.from.defeatReaction()) return;
      const char = this.from.character();
      untracked(() => {
        if (!char || !this.from.drawnOnCanvas()) return;
        motions.play(char.identifier, 'hit-shake');
        modelActs.strike(char.identifier);
      });
    });
  }
}

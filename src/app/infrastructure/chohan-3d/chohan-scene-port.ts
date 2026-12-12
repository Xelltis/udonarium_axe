import type { ChohanDice, ChohanSide } from '@axe/domain/chohan/chohan-rules';
import type { MinigameLook } from '@axe/domain/minigame/minigame-look';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import type { MinigameStampKind } from '@axe/infrastructure/minigame-3d/minigame-lighting';

/** What a bet came to once the throw is shown, or null before it is. */
export type ChohanSceneOutcome = 'won' | 'lost' | 'void' | null;

/** A bet as the scene stacks it on its side of the cloth. */
export interface ChohanSceneStake {
  /** Tells the bet apart while the round lasts: the seat that put it down. */
  readonly key: string;
  readonly side: ChohanSide;
  readonly amount: number;
  /** Who put it down, as the tag over the stack reads. */
  readonly label: string;
  /**
   * The figure beside the name on the tag: the amount while the round is open, what the bet came to
   * once the throw is shown (`+200`, `−50`), or null where it came to nothing.
   */
  readonly change: string | null;
  readonly outcome: ChohanSceneOutcome;
  /** Whether this seat put it down, which its tag is marked for. */
  readonly mine: boolean;
}

/** This seat's bet laid out but not yet put down, as the scene stands it see-through on its side with a tag. */
export interface ChohanSceneDraft {
  readonly side: ChohanSide;
  readonly amount: number;
  /** What the tag over the stack reads: that it is not yet bet, and how much it is (`+300`). */
  readonly label: string;
  readonly change: string;
}

/** What a point of the canvas falls on that may be pressed: a side of the cloth, or the cup. */
export type ChohanScenePoint = { readonly kind: 'side'; readonly side: ChohanSide } | { readonly kind: 'cup' };

/** Where the round stands, as the scene draws it. */
export interface ChohanSceneState {
  readonly look: MinigameLook;
  readonly phase: MinigamePhase;
  /** The round open or last shown, which tells a new round from the one already drawn. */
  readonly round: string;
  /** The throw shown, while it is. */
  readonly dice: ChohanDice | null;
  /** The throw before, left lying by the upright cup while no round is open. */
  readonly lastDice: ChohanDice | null;
  readonly stakes: readonly ChohanSceneStake[];
  /** This seat's bet laid out but not yet put down, stood see-through beside the bets on its side. */
  readonly draft: ChohanSceneDraft | null;
  /** What the pointer is on that may be pressed, lit on the cloth; null where it is on nothing. */
  readonly lit: ChohanScenePoint | null;
  /** Whether the scene fills the panel, looking down on the whole cloth filling the canvas. */
  readonly enlarged: boolean;
  /** The side the throw fell on as the stamp reads it (丁, 半), and the throw called out under it. */
  readonly stamp: { readonly glyph: string; readonly call: string } | null;
  /** The two sides' names as the cloth reads them, even first. */
  readonly sideNames: readonly [string, string];
  /** Whether it plays what happens, or shows each point of the round still. */
  readonly moving: boolean;
  /** Whether it is drawn the lighter way: no shadows, no glow spilling, nothing see-through. */
  readonly lite: boolean;
}

/** A moment of the round the scene has reached, for a sound to go with it. */
export type ChohanCueKind = 'toss' | 'rattle' | 'slam' | 'slide' | 'lift' | 'stamp' | 'settle';

/** A moment the scene has reached, told as it is drawn. */
export interface ChohanCue {
  readonly kind: ChohanCueKind;
  /** Tells the moment apart, so that two scenes drawing the same round sound it once: the round, and the bet for a slide. */
  readonly key: string;
  /** How the stamp is put down, for the stamp's moment. */
  readonly stamp?: MinigameStampKind;
}

/** How a scene is made: in the panel, or floated over the play table. */
export interface ChohanSceneOptions {
  /** Floated over the play table: no room about the table, the background see-through, the view closer. */
  readonly overlay: boolean;
  /** Told once the look's model is in and drawn, so what stood in for it may go. */
  readonly drawn?: () => void;
  /** Told each moment the round reaches as the scene draws it, at once where it does not move. */
  readonly cue?: (cue: ChohanCue) => void;
}

/** The chō-han table drawn in 3D on a canvas. */
export interface ChohanScene {
  /** Draws the round as it stands now, playing what happened since it was last shown. */
  show(state: ChohanSceneState): void;
  /** Fits the drawing to the canvas as it is laid out now. */
  resize(): void;
  /**
   * What a point of the canvas falls on as last drawn, in CSS pixels from its top left corner: the cup
   * where it is in front, else the side of the cloth under it; null on anything else.
   */
  pointAt(x: number, y: number): ChohanScenePoint | null;
  /** Stops drawing and lets go of the model, the textures and the renderer. */
  dispose(): void;
}

/** What makes the scene, loaded only when one is wanted, as it holds three.js. */
export interface ChohanSceneModule {
  createChohanScene(canvas: HTMLCanvasElement, options: ChohanSceneOptions): Promise<ChohanScene | null>;
}

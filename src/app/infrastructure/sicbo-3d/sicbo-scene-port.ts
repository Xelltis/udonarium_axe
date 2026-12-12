import type { MinigameLook } from '@axe/domain/minigame/minigame-look';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import type { SicboDice, SicboSpot } from '@axe/domain/sicbo/sicbo-rules';
import type { MinigameStampKind } from '@axe/infrastructure/minigame-3d/minigame-lighting';

/** What a bet on a spot came to once the throw is shown, or null before it is. */
export type SicboSceneOutcome = 'won' | 'lost' | 'void' | null;

/** A seat's bet on one spot, as the scene stacks it on the spot with a tag. */
export interface SicboSceneStake {
  /** Tells the stack apart while the round lasts: the seat that put it down and the spot. */
  readonly key: string;
  readonly spot: SicboSpot;
  readonly amount: number;
  /** Who put it down, as the tag over the stack reads. */
  readonly label: string;
  /**
   * The figure beside the name on the tag: the amount while the round is open, what the bet on the spot
   * came to once the throw is shown (`+500`, `−50`), or null where it came to nothing.
   */
  readonly change: string | null;
  readonly outcome: SicboSceneOutcome;
  /** Whether this seat put it down, which its tag is marked for. */
  readonly mine: boolean;
}

/** A seat's chips laid on a spot but not yet bet, as the scene stands them see-through with a tag. */
export interface SicboSceneDraft {
  readonly spot: SicboSpot;
  readonly amount: number;
  /** What the tag over the stack reads: that it is not yet bet, and how much it is (`+20`). */
  readonly label: string;
  readonly change: string;
}

/** What a point of the canvas falls on that may be pressed: a spot of the layout, or the dish and its cover. */
export type SicboScenePoint = { readonly kind: 'spot'; readonly spot: SicboSpot } | { readonly kind: 'dish' };

/** The words written on the layout, in the reader's language. */
export interface SicboLayoutWords {
  readonly small: string;
  readonly big: string;
  readonly odd: string;
  readonly even: string;
  readonly anyTriple: string;
  readonly smallRange: string;
  readonly bigRange: string;
  /** Under small and big: that they lose on a triple. */
  readonly loseOnTriple: string;
  /** Beside each single face: what it pays for one, two and three of it. */
  readonly singleRate: string;
}

/** Where the round stands, as the scene draws it. */
export interface SicboSceneState {
  readonly look: MinigameLook;
  readonly phase: MinigamePhase;
  /** The round open or last shown, which tells a new round from the one already drawn. */
  readonly round: string;
  /** The throw shown, while it is. */
  readonly dice: SicboDice | null;
  /** The throw before, left lying in the dish while no round is open. */
  readonly lastDice: SicboDice | null;
  readonly stakes: readonly SicboSceneStake[];
  /** This seat's chips laid out but not yet bet, stood see-through beside the bets on their spots. */
  readonly drafts: readonly SicboSceneDraft[];
  /** What the pointer is on that may be pressed, lit on the cloth; null where it is on nothing. */
  readonly lit: SicboScenePoint | null;
  /** Whether the scene fills the panel, looking steeply down on the layout and the dish filling the canvas. */
  readonly enlarged: boolean;
  readonly words: SicboLayoutWords;
  /**
   * What the throw shown is stamped with: big, small or the triple (大, 小, ゾロ目), the throw and its
   * total called out under it, and whether it is a triple, which the house takes the even-money spots on.
   */
  readonly stamp: { readonly glyph: string; readonly call: string; readonly triple: boolean } | null;
  /** The band told on a triple: that the house takes big, small, odd and even. */
  readonly houseTakes: string;
  /** The spots the throw shown won, lit on the layout. */
  readonly wonSpots: readonly SicboSpot[];
  /** Whether it plays what happens, or shows each point of the round still. */
  readonly moving: boolean;
  /** Whether it is drawn the lighter way: no shadows, no glow spilling, nothing see-through. */
  readonly lite: boolean;
}

/** A moment of the round the scene has reached, for a sound to go with it. */
export type SicboCueKind = 'toss' | 'rattle' | 'slam' | 'slide' | 'lift' | 'stamp' | 'glow' | 'triple' | 'settle';

/** A moment the scene has reached, told as it is drawn. */
export interface SicboCue {
  readonly kind: SicboCueKind;
  /** Tells the moment apart, so that two scenes drawing the same round sound it once: the round, and the stack for a slide. */
  readonly key: string;
  /** How the stamp is put down, for the stamp's moment. */
  readonly stamp?: MinigameStampKind;
}

/** How a scene is made: in the panel, or floated over the play table. */
export interface SicboSceneOptions {
  /** Floated over the play table: no room about the table, the background see-through, the view farther. */
  readonly overlay: boolean;
  /** Told once the look's models are in and drawn, so what stood in for them may go. */
  readonly drawn?: () => void;
  /** Told each moment the round reaches as the scene draws it, at once where it does not move. */
  readonly cue?: (cue: SicboCue) => void;
}

/** The sic bo table drawn in 3D on a canvas. */
export interface SicboScene {
  /** Draws the round as it stands now, playing what happened since it was last shown. */
  show(state: SicboSceneState): void;
  /** Fits the drawing to the canvas as it is laid out now. */
  resize(): void;
  /**
   * What a point of the canvas falls on as last drawn, in CSS pixels from its top left corner: the dish
   * or its cover where it is in front, else the spot of the layout under it; null on anything else.
   */
  pointAt(x: number, y: number): SicboScenePoint | null;
  /** Stops drawing and lets go of the models, the textures and the renderer. */
  dispose(): void;
}

/** What makes the scene, loaded only when one is wanted, as it holds three.js. */
export interface SicboSceneModule {
  createSicboScene(canvas: HTMLCanvasElement, options: SicboSceneOptions): Promise<SicboScene | null>;
}

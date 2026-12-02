import {
  type PictureEffect,
  pictureEffectAt,
  type PictureEffectSample,
  pictureEffectsMove,
  readPictureEffects,
} from '@axe/domain/character/picture-effect';
import { PictureEffectValues, type WrittenEffectValues } from '@axe/infrastructure/table-3d/picture-effect-nodes';
import { colourNode } from '@axe/infrastructure/three-kit/colour-node';
import {
  abs,
  dot,
  float,
  materialColor,
  mix,
  normalView,
  positionViewDirection,
  pow,
  sRGBTransferEOTF,
  sRGBTransferOETF,
  vec4,
  vertexColor,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * How much of its glow a model gives off over all of it, the rest at its rim: an edge that glows round
 * a picture is drawn on a model as a glow of its own that is strongest where it turns away from the eye.
 */
const GLOW_OVER_ALL = 0.3;

/** How tightly the glow round a model's rim keeps to it, the higher the tighter. */
const RIM_SHARPNESS = 2;

/** What a model drawn with the effects on its piece's picture is drawn with, and how opaque it is drawn apart from them. */
export interface ModelShown {
  /** The effects' code, as `writePictureEffects` writes it; empty for none. */
  readonly code: string;
  /** How opaque the model is drawn apart from the effects, as less for a piece in stealth. */
  readonly others: number;
}

/**
 * What draws the effects laid on a piece's picture on the piece's 3D model, the values each frame
 * writes shared with the picture's own (see `PictureEffectValues`), so one change of colour is worked
 * out for both: the colour of each of the model's materials changed before it is lit, as the colour of
 * the picture is, so the darkness of the table falls on the colour the effects leave; how opaque the
 * model is drawn; and, for an edge that glows round a picture, a glow the model gives off of its own,
 * strongest at its rim. One set of nodes serves every material of a model drawn with the same effects.
 * How the effects move a picture, its model is moved by whole (see `ModelLayer`).
 */
export class ModelEffectNodes {
  /** The effects laid on the piece's picture, family by family. */
  readonly effects: readonly PictureEffect[];
  /** Whether any of them changes as the clock runs, which keeps the table being drawn. */
  readonly moves: boolean;
  /**
   * Whether the model is ever drawn less than whole, by what else thins it or by an effect that
   * fades or blinks it, which has its materials drawn see-through.
   */
  readonly fades: boolean;
  /** Whether any of them makes the picture's edge glow, which the model glows for. */
  readonly glows: boolean;
  private readonly values: PictureEffectValues;

  /** The nodes for the effects a code names, on a model whose opacity is `others` without them. */
  constructor(shown: ModelShown) {
    this.effects = readPictureEffects(shown.code);
    this.moves = pictureEffectsMove(this.effects);
    const still = pictureEffectAt(this.effects, 0, { still: true });
    this.fades = shown.others < 1 || still.opacity < 1;
    this.glows = still.glowWidth > 0;
    this.values = new PictureEffectValues(shown.others);
    this.write(still);
  }

  /** What the effects do to the model at a moment, as to a picture standing up; `still` where nothing may move. */
  sampleAt(timeMs: number, still: boolean): PictureEffectSample {
    return pictureEffectAt(this.effects, timeMs, { still });
  }

  /** Writes what the effects do to the model, as a sample gives it, for the next frame drawn. */
  write(sample: PictureEffectSample): void {
    this.values.write(sample);
  }

  /** What is written now, for a spec to read. */
  get written(): WrittenEffectValues {
    return this.values.written;
  }

  /** How opaque the model is drawn, the effects' fading and the rest together. */
  get opacity() {
    return this.values.opacity;
  }

  /**
   * The colour a material of the model is lit in, its own and its picture's, times the colours of
   * the corners where it takes them (`vertexColours`), changed as the effects change the colour of a
   * picture. It keeps how clear it was made where it lets light through or is cut out by it
   * (`keepsClearness`), and is solid elsewhere, as a picture made solid was never meant to be seen
   * through where the effects fade it.
   */
  colour(vertexColours: boolean, keepsClearness: boolean) {
    const madeColour = vec4(materialColor as unknown as Node<'vec4'>);
    const made = vertexColours ? madeColour.mul(vertexColor()) : madeColour;
    const written = colourNode(sRGBTransferOETF(made.rgb));
    const changed = colourNode(sRGBTransferEOTF(this.values.changed(written)));
    return vec4(changed, keepsClearness ? made.a : float(1));
  }

  /**
   * The glow the model gives off for an edge that glows, in the colour the edge glows in and as
   * strongly: a little over all of it and the most at its rim, where it turns away from the eye.
   */
  glow(): Node<'vec3'> {
    const rim = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), float(RIM_SHARPNESS));
    return this.values.edgeColour.mul(this.values.edgeStrength.mul(mix(float(GLOW_OVER_ALL), float(1), rim)));
  }
}

/** What a model drawn for a piece is drawn with of its effects, or null for one drawn with none, whole. */
export function modelShownOf(model: {
  readonly pictureEffects?: string;
  readonly opacity?: number;
}): ModelShown | null {
  const code = model.pictureEffects ?? '';
  const others = model.opacity ?? 1;
  return code !== '' || others < 1 ? { code, others } : null;
}

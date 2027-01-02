import {
  PICTURE_GLOW_WIDTH,
  type PictureEffect,
  pictureEffectAt,
  type PictureEffectSample,
  pictureEffectsMove,
  pictureOpacity,
  readPictureEffects,
} from '@axe/domain/character/picture-effect';
import { colourNode } from '@axe/infrastructure/three-kit/colour-node';
import {
  clamp,
  cos,
  dot,
  float,
  max,
  min,
  mix,
  modelScale,
  positionLocal,
  sin,
  sRGBTransferEOTF,
  sRGBTransferOETF,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { type Node, type Texture, Vector4 } from 'three/webgpu';

/** How finely a picture's glowing edge is read: from twelve points round each point, or from four. */
export type PictureGlowDetail = 'full' | 'light';

/**
 * Where round a point of a picture its glowing edge is read from, as parts of how far the edge
 * reaches, and how strongly each ring of them glows: the near ring in full and the far ring fainter,
 * so the glow fades outwards; or, read lightly, one ring between, fainter still.
 */
const GLOW_RINGS: Readonly<
  Record<PictureGlowDetail, readonly { reach: number; share: number; points: number; from: number }[]>
> = {
  full: [
    { reach: 0.5, share: 1, points: 4, from: Math.PI / 4 },
    { reach: 1, share: 0.45, points: 8, from: 0 },
  ],
  light: [{ reach: 0.75, share: 0.7, points: 4, from: 0 }],
};

/** How much softer than the picture its edge is read for the glow, in steps of the picture's smaller copies. */
const GLOW_SOFTNESS = 1;

/** What the uniforms of a piece's effects hold now, wherever the piece is drawn, as a spec reads them. */
export interface WrittenEffectValues {
  /** The change of colour, three rows of four. */
  readonly rows: readonly (readonly number[])[];
  /** The colour mixed in once the colour is changed, and how far. */
  readonly towards: readonly number[];
  /** How opaque the piece, and its glowing edge, are drawn. */
  readonly opacity: number;
  /** The colour the edge glows in, as it is written, and how strongly. */
  readonly edge: readonly number[];
}

/** What the uniforms of a picture's effects hold now, as a spec reads them. */
export interface WrittenPictureEffect extends WrittenEffectValues {
  /**
   * How far the picture is moved across and up, as parts of its width and of its height, how many
   * times its size it is drawn, and how far it is turned, in radians clockwise.
   */
  readonly shift: readonly number[];
}

/**
 * What the effects laid on a piece's picture write each frame wherever the piece is drawn, on its
 * picture and on its model alike, held as uniforms so that one shader draws every piece whatever its
 * effects do at the moment: the change of colour and the colour mixed in, how opaque the piece is
 * drawn, and the colour its edge glows in. How a colour is changed as they say is worked out here
 * alone, on a colour as it is written, in sRGB, as the page's filters work (see `shadePicture`).
 */
export class PictureEffectValues {
  private readonly rows = [
    uniform(new Vector4(1, 0, 0, 0)),
    uniform(new Vector4(0, 1, 0, 0)),
    uniform(new Vector4(0, 0, 1, 0)),
  ];
  private readonly towards = uniform(new Vector4(0, 0, 0, 0));
  private readonly fade = uniform(1);
  private readonly edge = uniform(new Vector4(0, 0, 0, 0));

  /** The values for a piece whose opacity is `others` without its effects, as for a piece in stealth. */
  constructor(private others: number) {}

  /** Has the piece be as opaque as this without its effects, from the next {@link write} on. */
  thin(others: number): void {
    this.others = others;
  }

  /** Writes what the effects do to the piece, as a sample gives it, for the next frame drawn. */
  write(sample: PictureEffectSample): void {
    const m = sample.matrix;
    this.rows.forEach((row, at) => row.value.set(m[at * 4], m[at * 4 + 1], m[at * 4 + 2], m[at * 4 + 3]));
    this.towards.value.set(sample.mixRgb[0], sample.mixRgb[1], sample.mixRgb[2], sample.mix);
    this.fade.value = pictureOpacity(sample, this.others);
    this.edge.value.set(sample.glowRgb[0], sample.glowRgb[1], sample.glowRgb[2], sample.glow);
  }

  /** What is written now, for a spec to read. */
  get written(): WrittenEffectValues {
    return {
      rows: this.rows.map((row) => row.value.toArray()),
      towards: this.towards.value.toArray(),
      opacity: this.fade.value,
      edge: this.edge.value.toArray(),
    };
  }

  /** How opaque the piece and its glowing edge are drawn, the effects' fading and the rest together. */
  get opacity() {
    return this.fade;
  }

  /** The colour the edge glows in, made linear, as the scene works its colours. */
  get edgeColour() {
    return colourNode(sRGBTransferEOTF(this.edge.xyz));
  }

  /** How strongly the edge glows, from 0 for not at all to 1. */
  get edgeStrength() {
    return this.edge.w;
  }

  /**
   * A colour as it is written, each channel from 0 to 1, as the effects show it: changed as their
   * matrix says, held between 0 and 1, then mixed towards their colour, still as it is written.
   */
  changed(written: Node<'vec3'>) {
    const [red, green, blue] = this.rows;
    const changed = clamp(
      vec3(dot(red.xyz, written).add(red.w), dot(green.xyz, written).add(green.w), dot(blue.xyz, written).add(blue.w)),
      0,
      1
    );
    return mix(changed, this.towards.xyz, this.towards.w);
  }
}

/**
 * What draws the effects laid on a piece's picture on the table: the values each frame writes, held
 * as uniforms so that one shader draws every picture whatever its effects do at the moment, and the
 * graphics card builds it once. The nodes that take them are given to the material of the picture,
 * and to the material of the halo drawn round it where its edge glows, each picture's own.
 *
 * Each colour is worked on as it is written, in sRGB, as the page's filters work, so the table shows
 * the colours the page and the video do (see `shadePicture`); the model of a piece is coloured by the
 * same values (see `ModelEffectNodes`).
 */
export class PictureEffectNodes {
  /** The effects laid on the picture, family by family. */
  readonly effects: readonly PictureEffect[];
  /** Whether any of them changes as the clock runs, which keeps the table being drawn. */
  readonly moves: boolean;
  /** Whether any of them makes the picture's edge glow, which a halo round the picture is drawn for. */
  readonly glows: boolean;
  private readonly values: PictureEffectValues;
  private readonly shift = uniform(new Vector4(0, 0, 1, 0));

  /**
   * The nodes for the effects a code names, moving the picture as one lying flat or as one standing,
   * whose opacity is `others` without them, as for a piece in stealth.
   */
  constructor(
    code: string,
    readonly lying: boolean,
    others: number
  ) {
    this.effects = readPictureEffects(code);
    this.moves = pictureEffectsMove(this.effects);
    this.glows = pictureEffectAt(this.effects, 0, { still: true }).glowWidth > 0;
    this.values = new PictureEffectValues(others);
  }

  /** What the effects do to the picture at a moment, `still` where nothing may move. */
  sampleAt(timeMs: number, still: boolean): PictureEffectSample {
    return pictureEffectAt(this.effects, timeMs, { lying: this.lying, still });
  }

  /** Writes what the effects do to the picture, as a sample gives it, for the next frame drawn. */
  write(sample: PictureEffectSample): void {
    this.values.write(sample);
    this.shift.value.set(sample.dx, sample.dy, sample.scale, (sample.turn * Math.PI) / 180);
  }

  /** What is written now, for a spec to read. */
  get written(): WrittenPictureEffect {
    return { ...this.values.written, shift: this.shift.value.toArray() };
  }

  /** How opaque the picture and its glowing edge are drawn, the effects' fading and the rest together. */
  get opacity() {
    return this.values.opacity;
  }

  /**
   * The picture's colour with its effects, from a picture whose colours carry its clearness, read
   * `sharpness` steps finer than the card would pick, and dimmed as the page dims one: its colour
   * changed as the effects' matrix says, held between 0 and 1, then mixed towards their colour.
   */
  colour(picture: Texture, sharpness: number, brightness: number) {
    const sampled = texture(picture).bias(float(sharpness));
    const straight = colourNode(sampled.rgb.div(max(sampled.a, float(0.0001))));
    const written = colourNode(sRGBTransferOETF(straight)).mul(float(brightness));
    return vec4(colourNode(sRGBTransferEOTF(this.values.changed(written))), sampled.a);
  }

  /**
   * Where a corner of the square the picture is drawn on goes as the effects move it: grown and turned
   * about the picture's foot, or about its middle where it lies flat, then moved, each as a part of the
   * picture's own size, which the square is stretched to. The square of a halo is spread as far round
   * the picture as its edge glows.
   */
  placed(halo: boolean) {
    const size = max(modelScale.xy, vec2(0.0001, 0.0001));
    const spread = halo ? glowSpread(size) : vec2(1, 1);
    const at = positionLocal.xy.mul(spread).mul(size);
    const pivot = vec2(0, this.lying ? 0 : -0.5).mul(size);
    const grown = at.sub(pivot).mul(this.shift.z);
    const turnCos = cos(this.shift.w);
    const turnSin = sin(this.shift.w);
    const turned = vec2(grown.x.mul(turnCos).add(grown.y.mul(turnSin)), grown.y.mul(turnCos).sub(grown.x.mul(turnSin)));
    const moved = turned.add(pivot).add(this.shift.xy.mul(size));
    return vec3(moved.div(size), positionLocal.z);
  }

  /**
   * The glow round a picture's edge, drawn on a halo spread round it: how near the picture's solid
   * parts lie, read from points round each point in rings out to as far as the edge glows, outside the
   * picture's box counting as clear; nothing where the picture itself is solid, which is drawn over it.
   */
  halo(picture: Texture, detail: PictureGlowDetail) {
    const size = max(modelScale.xy, vec2(0.0001, 0.0001));
    const at = uv().sub(0.5).mul(glowSpread(size)).add(0.5);
    const reach = vec2(PICTURE_GLOW_WIDTH, PICTURE_GLOW_WIDTH).mul(min(size.x, size.y)).div(size);
    const base = texture(picture);
    const clearOutside = (point: Node<'vec2'>) =>
      step(0, point.x).mul(step(point.x, 1)).mul(step(0, point.y)).mul(step(point.y, 1));
    const solidAt = (point: Node<'vec2'>) => base.sample(point).bias(float(GLOW_SOFTNESS)).a.mul(clearOutside(point));
    let near: Node<'float'> = float(0);
    for (const ring of GLOW_RINGS[detail]) {
      let ringSolid: Node<'float'> = float(0);
      for (let index = 0; index < ring.points; index++) {
        const angle = ring.from + (2 * Math.PI * index) / ring.points;
        const offset = vec2(Math.cos(angle) * ring.reach, Math.sin(angle) * ring.reach);
        ringSolid = max(ringSolid, solidAt(at.add(reach.mul(offset))));
      }
      near = max(near, ringSolid.mul(ring.share));
    }
    const own = base.sample(at).a.mul(clearOutside(at));
    const glow = near.mul(float(1).sub(own)).mul(this.values.edgeStrength);
    return vec4(this.values.edgeColour, glow);
  }
}

/** How many times its size a picture's halo is spread, across and up, to reach as far round it as its edge glows. */
function glowSpread(size: Node<'vec2'>) {
  return vec2(PICTURE_GLOW_WIDTH * 2, PICTURE_GLOW_WIDTH * 2)
    .mul(min(size.x, size.y))
    .div(size)
    .add(1);
}

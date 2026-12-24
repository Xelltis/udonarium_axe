import { recoloured, type WeatherTint } from '@axe/domain/tabletop/world/weather/weather-air';
import { WEATHER_NOISE_PX, weatherNoiseTile } from '@axe/domain/tabletop/world/weather/weather-noise';
import type { WeatherPart, WindPace } from '@axe/domain/tabletop/world/weather/weather-parts';
import { MAX_WEATHER_FALL, weatherFallSeeds } from '@axe/domain/tabletop/world/weather-fall';
import type { FloorPull } from '@axe/infrastructure/table-3d/floor-order';
import type { WeatherHeights } from '@axe/infrastructure/table-3d/weather/weather-ground';
import { colourNode } from '@axe/infrastructure/three-kit/colour-node';
import {
  attribute,
  cameraPosition,
  clamp,
  cos,
  cross,
  float,
  fract,
  length,
  max,
  min,
  mix,
  mrt,
  normalize,
  output,
  positionGeometry,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  type Node,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  type Texture,
  Vector2,
  Vector3,
} from 'three/webgpu';

/** What the shaders of the weather are written in: a number, and points of two, three and four of them. */
export type Num = Node<'float'>;
export type Vec2 = Node<'vec2'>;
export type Vec3 = Node<'vec3'>;
export type Vec4 = Node<'vec4'>;

/** How far past the edge of the board what is in the air has faded to nothing, in table pixels. */
export const BOARD_FADE_PX = 60;
/** How much of the square things fall over, at each edge, they fade out across. */
const SQUARE_FADE = 0.1;
/** How near the eye a thing starts to thin, and how near it is gone, in table pixels, so none fills the view of an eye among them. */
const NEAR_FADE_PX = 110;
const NEAR_GONE_PX = 24;
/** How many turns of a circle, in radians, one of the numbers of a seed is spread over. */
const TURN = Math.PI * 2;

/** What a part of the weather is drawn as: its mesh, how many of it there are to a megapixel of board, and what it asks each frame. */
export interface WeatherPiece {
  readonly mesh: Mesh;
  /** How many things there are to a square a thousand pixels across at full density; left out where it is one thing. */
  readonly perMegapixel?: number;
  /** Lays the mesh again over the ground as it now lies; only for what lies on it. */
  readonly onGround?: boolean;
}

/** Makes one part of the weather, or several meshes of it. */
export type WeatherBuilder<P extends WeatherPart> = (part: P, nodes: WeatherNodes) => WeatherPiece[];

/** How a material is laid over what is behind it and what it does with the light of the table. */
interface Finish {
  /** Whether it is light laid over what is behind it rather than a colour covering it. */
  readonly alight?: boolean;
  /** How strongly it spills its light round it; only for what is alight. */
  readonly glow?: number;
  /** The colour of that light where it is not the colour it is seen in. */
  readonly light?: Vec3;
  /** Whether it is seen by its own light though it covers what is behind it, as lava is. */
  readonly selfLit?: boolean;
  /** Whether it is a solid thing that hides what is behind it, rather than seen through. */
  readonly solid?: boolean;
  /** How far ahead of the floor it is drawn, for what lies on it. */
  readonly pull?: FloorPull;
}

/** The tile of noise everything uneven in the scene is read from, made when it is first asked for. */
export class SharedNoise {
  private made: DataTexture | null = null;

  /** The tile, repeating both ways. */
  get picture(): Texture {
    if (this.made) return this.made;
    const noise = new DataTexture(weatherNoiseTile(), WEATHER_NOISE_PX, WEATHER_NOISE_PX, RGBAFormat);
    noise.wrapS = noise.wrapT = RepeatWrapping;
    noise.magFilter = LinearFilter;
    noise.minFilter = LinearMipmapLinearFilter;
    noise.generateMipmaps = true;
    noise.needsUpdate = true;
    this.made = noise;
    return noise;
  }

  /** Lets go of the tile. */
  dispose(): void {
    this.made?.dispose();
    this.made = null;
  }
}

/** Has a material taken into the darkness and the fog of war of the table, as light it gives off or as a colour it is seen in. */
export type WeatherCovering = (material: Material, taking: 'glow' | 'unlit' | 'undimmed') => void;

/**
 * What every part of the weather is drawn with: where the camera is and how the wind blows, the noise
 * and the ground they are read from, and the ways things are carried through the air. The numbers are
 * held in one place, so a turn of the camera or a pull at a slider changes them alone and builds no shader again.
 */
export class WeatherNodes {
  readonly seconds = uniform(0);
  /** The square the things in the air are kept over, and how high it reaches. */
  readonly boxMin = uniform(new Vector3());
  readonly boxSize = uniform(new Vector3(1, 1, 1));
  /** Where the board's box starts and how large it is, east and south. */
  readonly boardMin = uniform(new Vector2());
  readonly boardSize = uniform(new Vector2(1, 1));
  readonly right = uniform(new Vector3(1, 0, 0));
  readonly up = uniform(new Vector3(0, 1, 0));
  /** The way the camera looks, laid level: where the far side of the board is. */
  readonly far = uniform(new Vector3(0, 0, -1));
  /** How wide a pixel of the screen is, a table pixel off the eye. */
  readonly pixelAt = uniform(0.001);
  /** The way the wind blows over the board, east and south. */
  readonly wind = uniform(new Vector2(1, 0));
  /** How thick the weather is laid, beside its usual thickness, and how much it changes the ground, beside its usual. */
  readonly thick = uniform(1);
  readonly laid = uniform(1);
  /** How much light there is where no lamp reaches, which is all there is past the board, where nothing tells how dark it is. */
  readonly ambient = uniform(1);
  readonly seedNode = attribute<'vec4'>('seed', 'vec4');
  readonly noise: Texture;
  /** Whether what is built is drawn sparingly, with less read for each point. */
  plain = false;
  /** Whether what is built is for a dark table, where the lamps on it light what is in the air. */
  dark = false;
  private readonly heights: DataTexture;
  private readonly heightNode;
  private readonly heightFrom = uniform(new Vector2());
  private readonly heightSize = uniform(new Vector2(1, 1));
  private seeds: InstancedBufferAttribute | null = null;
  private readonly colours: { readonly node: { value: Color }; readonly hex: string }[] = [];
  private tint: WeatherTint = { own: '#ffffff', chosen: null };
  private named = 0;

  constructor(
    noise: SharedNoise,
    private readonly covering: WeatherCovering = () => undefined
  ) {
    this.noise = noise.picture;
    this.heights = heightsPicture(new Float32Array(4), 1, 1);
    this.heightNode = texture(this.heights);
  }

  /** Reads the heights things land at from a picture of the ground, or takes it as flat. */
  setHeights(picture: WeatherHeights | null, from: { readonly x: number; readonly y: number } = { x: 0, y: 0 }): void {
    const before = this.heightNode.value;
    this.heightNode.value = picture ? heightsPicture(picture.heights, picture.across, picture.down) : this.heights;
    if (before !== this.heights) before.dispose();
    const stepPx = picture?.stepPx ?? 1;
    this.heightFrom.value.set(from.x, from.y);
    this.heightSize.value.set((picture?.across ?? 1) * stepPx, (picture?.down ?? 1) * stepPx);
  }

  /** Draws the weather in the colour chosen for it in place of its own. */
  setTint(tint: WeatherTint): void {
    this.tint = tint;
    for (const { node, hex } of this.colours) node.value.set(recoloured(hex, tint));
  }

  /** Forgets the colours of the parts let go of. */
  forgetColours(): void {
    this.colours.length = 0;
  }

  /** Lets go of the heights; the noise is shared, and whoever made it lets go of it. */
  dispose(): void {
    this.setHeights(null);
    this.heights.dispose();
  }

  /** A colour of the weather, which turns with the colour chosen for it. */
  colour(hex: string): Vec3 {
    const node = uniform(new Color(recoloured(hex, this.tint)));
    this.colours.push({ node, hex });
    return colourNode(node);
  }

  /** One of these colours for each thing, by a number of its own from 0 to 1. */
  oneOf(hexes: readonly string[], number: Num): Vec3 {
    return hexes
      .slice(1)
      .reduce<Vec3>(
        (chosen, hex, at) => select(number.greaterThan((at + 1) / hexes.length), this.colour(hex), chosen),
        this.colour(hexes[0])
      );
  }

  /** A number worked out for each corner and handed to every point between them, under a name of its own. */
  told(value: Num): Num {
    return varying(value, `weather${this.named++}`);
  }

  /** The noise at a place of its tile, four kinds of it in its four channels. */
  cloudsAt(at: Vec2): Vec4 {
    return texture(this.noise, at);
  }

  /** The noise read for each corner rather than each point, which has no neighbours to choose a size of it by. */
  cloudsForCorner(at: Vec2): Vec4 {
    return texture(this.noise, at).level(float(0));
  }

  /** How high the ground stands under a point of the board. */
  groundAt(x: Num, z: Num): Num {
    return this.groundSampleAt(x, z).r;
  }

  /** Whether water stands over the ground at a point of the scene, 1 where it does. */
  underWaterAt(at: Vec3): Num {
    return this.groundSampleAt(at.x, at.z).g;
  }

  private groundSampleAt(x: Num, z: Num): Vec4 {
    return this.heightNode.sample(vec2(x, z).sub(this.heightFrom).div(this.heightSize)).level(float(0));
  }

  /** How far inside the edges of the board a place on it is, in table pixels, below nothing past them. */
  insideBoard(x: Num, z: Num): Num {
    const at = vec2(x, z).sub(this.boardMin);
    return min(min(at.x, this.boardSize.x.sub(at.x)), min(at.y, this.boardSize.y.sub(at.y)));
  }

  /** A way told along the wind, up and across it, as the way it is over the board. */
  windward(pace: WindPace): Vec3 {
    const [along, rise, across] = pace;
    return vec3(
      this.wind.x.mul(along).sub(this.wind.y.mul(across)),
      float(rise),
      this.wind.y.mul(along).add(this.wind.x.mul(across))
    );
  }

  /** Another number between 0 and 1 of a thing's own, told from its seed. */
  own(times: number): Num {
    return fract(this.seedNode.w.mul(times));
  }

  /**
   * Where a thing carried by the wind is now: from a start of its own, along its way, wrapped round into
   * the square kept round where the camera looks, and how far up that square it is, from 0 to 1.
   */
  carried(way: {
    readonly pace: WindPace;
    readonly paceSpread?: number;
    readonly swayPx?: number;
    readonly swayRate?: number;
    readonly topPx?: number;
  }): { at: Vec3; rise: Num } {
    const { seconds, seedNode: seed } = this;
    const spread = way.paceSpread ?? 0.5;
    const rate = way.swayRate ?? 1;
    const turn = seed.w.mul(TURN * 7);
    const sway = vec3(
      sin(seconds.mul(0.9 * rate).add(turn)).add(sin(seconds.mul(1.7 * rate).add(turn.mul(1.7))).mul(0.4)),
      sin(seconds.mul(1.3 * rate).add(turn.mul(0.6))).mul(0.35),
      cos(seconds.mul(0.7 * rate).add(turn.mul(1.3)))
    ).mul(way.swayPx ?? 0);
    const size = this.squareUpTo(way.topPx);
    const gone = this.windward(way.pace)
      .mul(seconds)
      .mul(seed.w.mul(spread).add(1 - spread / 2));
    const share = fract(seed.xyz.add(gone.add(sway).sub(this.boxMin).div(size)));
    return { at: this.boxMin.add(share.mul(size)), rise: share.y };
  }

  /** The square things are kept over, as high as given or as the weather reaches, whichever is lower. */
  squareUpTo(topPx?: number): Vec3 {
    return topPx === undefined ? this.boxSize : vec3(this.boxSize.x, min(this.boxSize.y, float(topPx)), this.boxSize.z);
  }

  /** Where a thing that stays about one place has it on the board, kept within the square round where the camera looks. */
  staying(x: Num, z: Num): Vec2 {
    const size = vec2(this.boxSize.x, this.boxSize.z);
    const from = vec2(this.boxMin.x, this.boxMin.z);
    return from.add(fract(vec2(x, z).sub(from.div(size))).mul(size));
  }

  /** How whole a thing at a point is: fading past the edges of the board, at those of the square it is kept over, and close to the eye. */
  shownAt(at: Vec3): Num {
    const board = this.insideBoard(at.x, at.z);
    const within = at.sub(this.boxMin).div(this.boxSize);
    const edge = min(min(within.x, float(1).sub(within.x)), min(within.z, float(1).sub(within.z)));
    return clamp(board.add(BOARD_FADE_PX).div(BOARD_FADE_PX), 0, 1)
      .mul(this.litPast(board))
      .mul(smoothstep(0, SQUARE_FADE, edge))
      .mul(smoothstep(NEAR_GONE_PX, NEAR_FADE_PX, length(cameraPosition.sub(at))));
  }

  /** How much of a thing shows for the dark this far inside the edges of the board: at them and past them no more than the light there is. */
  litPast(inside: Num): Num {
    return mix(this.ambient, float(1), smoothstep(0, 12, inside));
  }

  /** How whole a thing is this far up its way, fading in out of the sky and away near the ground. */
  fadedAtEnds(rise: Num, fadeLow = 0.02, fadeTop = 0.12): Num {
    return smoothstep(0, fadeLow, rise).mul(smoothstep(0, fadeTop, float(1).sub(rise)));
  }

  /** How wide a pixel of the screen is at a point, in table pixels, so nothing is drawn thinner than it can be seen. */
  pixelsAt(at: Vec3): Num {
    return length(cameraPosition.sub(at)).mul(this.pixelAt);
  }

  /** Lays a corner of a thing out from its middle, facing the camera. */
  facing(at: Vec3, width: Num, height: Num = width): Vec3 {
    return at.add(this.right.mul(positionGeometry.x.mul(width))).add(this.up.mul(positionGeometry.y.mul(height)));
  }

  /** The way across a thing drawn long, square to its length and to the eye. */
  sideOf(along: Vec3, at: Vec3): Vec3 {
    const side = cross(along, normalize(cameraPosition.sub(at)));
    return select(length(side).greaterThan(0.05), normalize(side), this.right);
  }

  /** How far a point of a thing is from its middle, 1 at its edge. */
  outwards(): Num {
    return length(uv().sub(0.5)).mul(2);
  }

  /** Many of the same little shape, a sheet cut across and up as often as asked, each with a seed of its own. */
  many(cutsAcross = 1, cutsUp = 1): InstancedBufferGeometry {
    const plane = new PlaneGeometry(1, 1, cutsAcross, cutsUp);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('uv', plane.getAttribute('uv'));
    this.seeds ??= new InstancedBufferAttribute(weatherFallSeeds(MAX_WEATHER_FALL), 4);
    geometry.setAttribute('seed', this.seeds);
    geometry.instanceCount = 0;
    return geometry;
  }

  /**
   * A mesh of a part of the weather in a colour, as opaque as said at each point, laid over the rest of
   * the table in its order. It takes the darkness and the fog of war of the table as what it is does.
   */
  mesh(
    geometry: InstancedBufferGeometry | PlaneGeometry | Mesh['geometry'],
    order: number,
    drawn: { readonly at?: Vec3; readonly colour: Vec3; readonly opacity: Num },
    finish: Finish = {}
  ): Mesh {
    const material = new MeshBasicNodeMaterial({
      transparent: !finish.solid,
      depthWrite: finish.solid === true,
      side: DoubleSide,
      forceSinglePass: true,
      ...(finish.alight ? { blending: AdditiveBlending } : {}),
      ...finish.pull,
    });
    material.fog = !finish.alight;
    if (drawn.at) material.positionNode = drawn.at;
    material.colorNode = drawn.colour;
    material.opacityNode = clamp(drawn.opacity, 0, 1);
    if (finish.solid) material.alphaTest = 0.5;
    this.covering(material, finish.alight || finish.selfLit ? 'glow' : this.dark ? 'unlit' : 'undimmed');
    const spilled = finish.glow
      ? vec4((finish.light ?? drawn.colour).mul(finish.glow), clamp(drawn.opacity, 0, 1))
      : vec4(0, 0, 0, output.a);
    material.mrtNode = mrt({ '': output, glow: spilled });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  }

  /** The larger of a width and the thinnest that shows on the screen at a point, and how much fainter it is drawn for it. */
  atLeastSeen(width: Num, at: Vec3, pixels: number): { width: Num; faint: Num } {
    const seen = max(width, this.pixelsAt(at).mul(pixels));
    return { width: seen, faint: clamp(width.div(seen), 0.35, 1) };
  }
}

/** A picture of heights, read by the graphics card as they are. */
function heightsPicture(heights: Float32Array, across: number, down: number): DataTexture {
  const picture = new DataTexture(heights, across, down, RGBAFormat, FloatType);
  picture.magFilter = NearestFilter;
  picture.minFilter = NearestFilter;
  picture.needsUpdate = true;
  return picture;
}

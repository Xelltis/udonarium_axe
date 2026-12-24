import { type AreaCover, type Setting } from '@axe/infrastructure/table-3d/areas/area-spread';
import { LAID_OVER_FACES } from '@axe/infrastructure/table-3d/floor-order';
import {
  type Num,
  type SharedNoise,
  type Vec2,
  type Vec3,
  type Vec4,
  type WeatherCovering,
  WeatherNodes,
} from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  attribute,
  clamp,
  cos,
  float,
  fract,
  min,
  mix,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import {
  BufferGeometry,
  DataTexture,
  InstancedBufferGeometry,
  LinearFilter,
  type Mesh,
  PlaneGeometry,
  RGBAFormat,
  Vector2,
} from 'three/webgpu';

/** Where the ground of an area comes in the order things are drawn: over the weather lying there and under the grid. */
const GROUND_ORDER = 0.95;
/** Where light and shade laid over that ground comes, and what stands low on it. */
const SHEEN_ORDER = 0.96;
/** Where what stands and rises from it comes: with what is in the air, over the pieces it is seen before. */
export const RISES_ORDER = 939;
/** The most things of one kind drawn over all the areas of a kind together. */
const MOST_THINGS = 6000;
/** How thick an area is laid where nobody has said, which every look is made for. */
const USUAL_DENSITY = 0.6;

/** A part of a look lying on the ground of its areas, or hanging as it lies at a height over it, in table pixels. */
export interface LaidPiece {
  readonly on: 'ground';
  readonly mesh: Mesh;
  readonly liftPx: number;
}

/** A part of a look made of many of one thing, set out over its areas. */
export interface SetPiece {
  readonly on: 'spots';
  readonly mesh: Mesh;
  readonly shape: BufferGeometry;
  readonly setting: Setting;
  readonly most: number;
}

export type AreaPiece = LaidPiece | SetPiece;

/** What a look draws at a point: its colour and how opaque it is, and where its corner stands where it is no flat sheet. */
interface Drawn {
  readonly at?: Vec3;
  readonly colour: Vec3;
  readonly opacity: Num;
  readonly light?: Vec3;
}

/** How a part of a look is drawn. */
interface Look {
  readonly alight?: boolean;
  readonly selfLit?: boolean;
  readonly solid?: boolean;
  readonly glow?: number;
  readonly order?: number;
}

/** How soft puffs of smoke, steam and fog go. */
export interface Puffs {
  readonly setting: Setting;
  readonly colour: string;
  readonly deep: string;
  readonly sizePx: number;
  /** How far up they go, from how high, and how many times over in a second. */
  readonly highPx: number;
  readonly lowPx?: number;
  readonly rate: number;
  readonly opacity: number;
  /** How much larger they grow on their way, and how far they are carried to the side. */
  readonly grows?: number;
  readonly leansPx?: number;
  readonly order?: number;
}

/** How little lights rising from the ground go. */
export interface Motes {
  readonly setting: Setting;
  readonly sizePx: number;
  readonly highPx: number;
  readonly rate: number;
  readonly colours: readonly [string, string?];
  readonly glow?: number;
  readonly blink?: number;
  readonly swayPx?: number;
  readonly opacity?: number;
}

/**
 * What every look of an area is drawn with, besides what the weather is: where each thing of it
 * stands and how large its area is, and how far in from the edge of the areas a point of the ground lies.
 */
export class AreaNodes extends WeatherNodes {
  /** Where a thing stands, and a number of its own. */
  readonly spot = attribute<'vec4'>('spot', 'vec4');
  /** Three more numbers of its own, and how thick its area is laid. */
  readonly own4 = attribute<'vec4'>('own', 'vec4');
  /** The middle of the area a thing or a point of the ground belongs to, and half its width and depth. */
  readonly about = attribute<'vec4'>('about', 'vec4');
  readonly cellPx = uniform(50);
  private readonly blank = coverPicture(new Uint8Array(4), 1, 1);
  private readonly coverNode = texture(this.blank);
  private readonly coverFrom = uniform(new Vector2());
  private readonly coverSize = uniform(new Vector2(1, 1));

  constructor(noise: SharedNoise, covering?: WeatherCovering) {
    super(noise, covering);
  }

  /** Reads how the areas cover the ground from a picture of it. */
  setCover({ pixels, across, down, box }: AreaCover): void {
    const before = this.coverNode.value;
    this.coverNode.value = coverPicture(pixels, across, down);
    if (before !== this.blank) before.dispose();
    this.coverFrom.value.set(box.x, box.y);
    this.coverSize.value.set(box.width, box.height);
  }

  override dispose(): void {
    if (this.coverNode.value !== this.blank) this.coverNode.value.dispose();
    this.blank.dispose();
    super.dispose();
  }

  /** Where a point of the ground is, across and down the board. */
  place(): Vec2 {
    return vec2(positionWorld.x, positionWorld.z);
  }

  /** How far in from the edge a point of the ground lies: a half at the edge itself, whole a little way in. */
  within(): Num {
    return this.coverNode.sample(this.place().sub(this.coverFrom).div(this.coverSize)).r;
  }

  /**
   * How whole the ground of the areas is at a point: eaten unevenly at its edge, so that no straight
   * line shows, but never further in than the cover takes to be whole nor any way out.
   */
  ragged(soft = 0.1, eats = 0.28): Num {
    return smoothstep(0, soft, this.within().sub(this.uneven().mul(eats).add(0.5)));
  }

  /** How whole it is where it only thins away to nothing at its edge, sooner in one place than in the next. */
  thinning(): Num {
    const from = smoothstep(0.3, 0.7, this.uneven()).mul(0.2).add(0.5);
    return smoothstep(from, from.add(0.3), this.within());
  }

  /** How far the edge is eaten at a point of the ground, by the noise alone. */
  private uneven(): Num {
    const at = this.place();
    return this.cloudsAt(at.div(260))
      .g.mul(0.65)
      .add(this.cloudsAt(at.div(90)).b.mul(0.35));
  }

  /** Half the shorter side of the area a thing or a point belongs to, which what there is one of to an area is as large as. */
  shorter(): Num {
    return min(this.about.z, this.about.w);
  }

  /** How strongly the area a point of the ground belongs to shows, for how thick it is laid. */
  strength(): Num {
    return this.strengthOf(attribute<'float'>('thick', 'float'));
  }

  /** The same for the area a thing belongs to. */
  strengthOfThing(): Num {
    return this.told(this.strengthOf(this.own4.w));
  }

  private strengthOf(density: Num): Num {
    return clamp(density.div(USUAL_DENSITY).mul(0.6).add(0.4), 0, 1.25);
  }

  /** Draws the ground of the areas. */
  ground(drawn: Drawn, look: Look = {}): LaidPiece {
    return this.sheet(0, drawn, { order: GROUND_ORDER, ...look });
  }

  /** Lays light or shade over the ground of the areas. */
  sheen(drawn: Drawn, look: Look = {}): LaidPiece {
    return this.sheet(0, drawn, { order: SHEEN_ORDER, ...look });
  }

  /** Hangs a sheet over the ground of the areas, as it lies, at a height. */
  sheet(liftPx: number, drawn: Drawn, { order = GROUND_ORDER, ...look }: Look): LaidPiece {
    const mesh = this.mesh(new BufferGeometry(), order, drawn, {
      ...look,
      light: drawn.light,
      ...(liftPx < 5 ? { pull: LAID_OVER_FACES } : {}),
    });
    return { on: 'ground', mesh, liftPx };
  }

  /** Sets many of one shape out over the areas, a flat sheet unless another is given. */
  things(
    setting: Setting,
    drawn: Drawn,
    { order = RISES_ORDER, ...look }: Look = {},
    shape: BufferGeometry = new PlaneGeometry(1, 1),
    most = MOST_THINGS
  ): SetPiece {
    const mesh = this.mesh(new InstancedBufferGeometry(), order, drawn, { ...look, light: drawn.light });
    return { on: 'spots', mesh, shape, setting, most };
  }

  /** One of a thing's own numbers between 0 and 1, told from its first. */
  apart(times: number): Num {
    return fract(this.spot.w.mul(times));
  }

  /** The way a thing standing upright faces: across the view, level. */
  acrossView(): Vec3 {
    return normalize(vec3(this.right.x, 0, this.right.z));
  }

  /** A corner of a sheet standing upright on a point, facing the eye as far as it can upright. */
  standing(at: Vec3, width: Num | number, height: Num | number): Vec3 {
    return at
      .add(this.acrossView().mul(positionGeometry.x.mul(width)))
      .add(vec3(0, positionGeometry.y.add(0.5).mul(height), 0));
  }

  /** A chance between 0 and 1 told from two numbers. */
  chance(a: Num, b: Num): Num {
    return fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));
  }

  /** Draws little lights rising from the ground and going out. */
  motes(motes: Motes): SetPiece {
    const { seconds: t, spot } = this;
    const turn = fract(t.mul(motes.rate).mul(spot.w.mul(0.6).add(0.7)).add(spot.w.mul(17)));
    const sway = motes.swayPx ?? 10;
    const at = spot.xyz.add(
      vec3(
        sin(t.mul(0.8).add(spot.w.mul(50))).mul(sway),
        turn.mul(motes.highPx).add(4),
        cos(t.mul(0.7).add(spot.w.mul(70))).mul(sway)
      )
    );
    const blink = sin(t.mul(motes.blink ?? 2).add(spot.w.mul(90)))
      .mul(0.35)
      .add(0.65);
    const out = this.outwards();
    const shape = pow(clamp(float(1).sub(out), 0, 1), float(2.2))
      .mul(0.75)
      .add(smoothstep(0.3, 0.08, out));
    const shown = smoothstep(0, 0.12, turn)
      .mul(smoothstep(1, 0.55, turn))
      .mul(blink);
    const [first, second = first] = motes.colours;
    return this.things(
      motes.setting,
      {
        at: this.facing(at, this.apart(13.7).mul(0.9).add(0.5).mul(motes.sizePx)),
        colour: select(this.told(this.apart(57.3)).lessThan(0.6), this.colour(first), this.colour(second)),
        opacity: shape.mul(this.told(shown)).mul(motes.opacity ?? 1),
      },
      { alight: true, glow: motes.glow, order: RISES_ORDER + 5 }
    );
  }

  /**
   * Draws puffs of smoke, steam or fog, each its own shape, growing and turning as they rise and thin away.
   * They thin away towards the ground too, which would cut them off along a line where they go into it.
   */
  puffs(puffs: Puffs): SetPiece {
    const { seconds: t, spot } = this;
    const turn = fract(t.mul(puffs.rate).mul(spot.w.mul(0.5).add(0.75)).add(spot.w.mul(23)));
    const leans = puffs.leansPx ?? 14;
    const at = spot.xyz.add(
      vec3(
        turn.mul(leans).mul(sin(spot.w.mul(40)).add(0.6)),
        turn.mul(puffs.highPx).add(puffs.lowPx ?? 8),
        turn.mul(leans).mul(cos(spot.w.mul(30)))
      )
    );
    const size = turn
      .mul(puffs.grows ?? 1.3)
      .add(0.55)
      .mul(this.apart(13.7).mul(0.7).add(0.65))
      .mul(puffs.sizePx);
    const own = this.told(spot.w);
    const at2 = uv().sub(0.5);
    const round = own.mul(40).add(t.mul(0.12));
    const turned = vec2(
      at2.x.mul(cos(round)).sub(at2.y.mul(sin(round))),
      at2.x.mul(sin(round)).add(at2.y.mul(cos(round)))
    );
    const wide: Vec4 = this.cloudsAt(turned.mul(0.55).add(vec2(own.mul(7), own.mul(3))));
    const fine = this.cloudsAt(turned.mul(1.2).add(vec2(own.mul(5), t.mul(0.02)))).g;
    const out = this.outwards();
    const thick = smoothstep(0.12, 0.75, float(0.58).sub(out).add(wide.r.mul(0.5)).add(fine.mul(0.25)));
    const lit = clamp(fine.mul(0.8).add(uv().y.mul(0.55)), 0, 1);
    const shown = this.told(smoothstep(0, 0.18, turn).mul(smoothstep(1, 0.45, turn)));
    const drawnAt = this.facing(at, size);
    return this.things(
      puffs.setting,
      {
        at: drawnAt,
        colour: mix(this.colour(puffs.deep), this.colour(puffs.colour), lit),
        opacity: thick
          .mul(smoothstep(1, 0.72, out))
          .mul(shown)
          .mul(smoothstep(0, 28, this.told(drawnAt.y.sub(spot.y))))
          .mul(this.strengthOfThing())
          .mul(puffs.opacity),
      },
      { order: puffs.order ?? RISES_ORDER + 3 }
    );
  }

  /** How near a line a value is: 1 on it, 0 a width away. */
  lineAt(value: Num, at: number, width: number): Num {
    return smoothstep(width, 0, abs(value.sub(at)));
  }
}

function coverPicture(pixels: Uint8Array, across: number, down: number): DataTexture {
  const picture = new DataTexture(pixels, across, down, RGBAFormat);
  picture.magFilter = LinearFilter;
  picture.minFilter = LinearFilter;
  picture.needsUpdate = true;
  return picture;
}

import type {
  WeatherBolts,
  WeatherCurtains,
  WeatherGusts,
  WeatherMeteors,
  WeatherRainbow,
  WeatherShafts,
  WeatherSigns,
} from '@axe/domain/tabletop/world/weather/weather-parts';
import { LightningBolt } from '@axe/infrastructure/table-3d/weather/lightning-bolt';
import type { Num, Vec3, WeatherBuilder, WeatherNodes } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  cross,
  float,
  floor,
  fract,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { CanvasTexture, PlaneGeometry } from 'three/webgpu';

/** Where the light in the sky comes in the order things are drawn, and what is drawn in the air. */
const SKY_ORDER = 935;
const SHAFT_ORDER = 930;
const AIR_ORDER = 946;
/** The breadth of the board what stands in the sky was laid out for, in table pixels; over another it is as much larger or smaller. */
const LAID_OUT_FOR_PX = 1600;

/** How much larger the board is than the one what stands in the sky was laid out for. */
function skyScale(nodes: WeatherNodes): Num {
  return max(nodes.boardSize.x, nodes.boardSize.y).div(LAID_OUT_FOR_PX);
}

/**
 * The point of the board's far edge the camera looks towards, and the way across the view over it. What
 * stands in the sky stands past that edge, so that it is behind the walls and the boards on them.
 */
function pastBoard(nodes: WeatherNodes): { edge: Vec3; across: Vec3 } {
  const half = nodes.boardSize.mul(0.5);
  const reach = abs(nodes.far.x).mul(half.x).add(abs(nodes.far.z).mul(half.y));
  const middle = vec3(nodes.boardMin.x.add(half.x), 0, nodes.boardMin.y.add(half.y));
  return { edge: middle.add(nodes.far.mul(reach)), across: cross(nodes.far, vec3(0, 1, 0)) };
}

/** How much the light of the sky shows, for how thick the weather is laid. */
function lightOf(nodes: WeatherNodes, opacity: number): Num {
  return clamp(nodes.thick.mul(opacity), 0, 1);
}

/** Draws shafts of light leaning down out of the sky, streaked and slowly brightening and dimming. */
export const shafts: WeatherBuilder<WeatherShafts> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const place = nodes.staying(seed.x, seed.z);
  const foot = vec3(place.x, nodes.groundAt(place.x, place.y), place.y);
  const lean = normalize(vec3(0.42, 1, -0.3));
  const middle = foot.add(lean.mul(part.lengthPx / 2));
  const side = normalize(cross(lean, normalize(cameraPosition.sub(middle))));
  const at = middle
    .add(lean.mul(positionGeometry.y.mul(part.lengthPx)))
    .add(side.mul(positionGeometry.x.mul(seed.w.mul(1.1).add(0.5).mul(part.widthPx))));
  const { x, y } = uv();
  const own = nodes.told(seed.w);
  const rays = nodes.cloudsAt(vec2(x.mul(0.22).add(own.mul(7)).add(seconds.mul(0.006)), 0.3)).b;
  const breath = sin(seconds.mul(0.5).add(own.mul(30)))
    .mul(0.3)
    .add(0.7);
  const opacity = smoothstep(0, 0.35, x)
    .mul(smoothstep(1, 0.65, x))
    .mul(smoothstep(0, 0.12, y))
    .mul(smoothstep(1, 0.45, y))
    .mul(rays.mul(0.9).add(0.35))
    .mul(breath)
    .mul(nodes.told(nodes.shownAt(foot)))
    .mul(lightOf(nodes, part.opacity));
  const mesh = nodes.mesh(
    nodes.many(),
    SHAFT_ORDER,
    { at, colour: nodes.colour(part.colour), opacity },
    { alight: true }
  );
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

/** Draws the wind as long strokes that bend as they go. */
export const gusts: WeatherBuilder<WeatherGusts> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { at, rise } = nodes.carried(part);
  const own = seed.w.mul(50);
  const long = seed.w.mul(0.9).add(0.6).mul(part.lengthPx);
  const forward = normalize(nodes.windward(part.pace));
  const aside = vec3(forward.z.negate(), 0, forward.x);
  const bent = (along: Num) =>
    forward
      .mul(along.mul(long))
      .add(vec3(0, sin(along.mul(5).add(own).add(seconds.mul(1.3))).mul(16), 0))
      .add(aside.mul(sin(along.mul(4).add(own.mul(1.7)).add(seconds)).mul(22)));
  const along = positionGeometry.x;
  const middle = at.add(bent(along));
  const going = normalize(bent(along.add(0.02)).sub(bent(along)));
  const side = normalize(cross(going, normalize(cameraPosition.sub(middle))));
  const width = max(float(part.widthPx), nodes.pixelsAt(middle).mul(1.3));
  const { x, y } = uv();
  const opacity = smoothstep(0, 0.55, x)
    .mul(smoothstep(1, 0.92, x))
    .mul(smoothstep(0, 0.5, float(0.5).sub(abs(y.sub(0.5)))))
    .mul(nodes.told(nodes.shownAt(at).mul(nodes.fadedAtEnds(rise)).mul(seed.w.mul(0.5).add(0.5))))
    .mul(part.opacity);
  const corner = middle.add(side.mul(positionGeometry.y.mul(width)));
  const mesh = nodes.mesh(nodes.many(24, 1), AIR_ORDER, {
    at: corner,
    colour: nodes.colour(part.colour),
    opacity,
  });
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

/** How many curtains an aurora hangs, one behind another. */
const CURTAINS = 3;

/** Draws the curtains of an aurora waving over the far side of the board. */
export const curtains: WeatherBuilder<WeatherCurtains> = (part, nodes) => {
  const { seconds } = nodes;
  const { edge, across } = pastBoard(nodes);
  const scale = skyScale(nodes);
  const [foot, body, top] = part.colours.map((hex) => nodes.colour(hex));
  return Array.from({ length: CURTAINS }, (_, nth) => {
    const x = positionGeometry.x;
    const wave = sin(
      x
        .mul(7 + nth)
        .add(seconds.mul(0.22 + nth * 0.05))
        .add(nth * 2)
    )
      .mul(90)
      .add(sin(x.mul(17).sub(seconds.mul(0.31))).mul(34));
    const at = edge
      .add(across.mul(x.mul(2300)).mul(scale))
      .add(nodes.far.mul(wave.add(190 + nth * 150)).mul(scale))
      .add(
        vec3(
          0,
          positionGeometry.y
            .add(0.5)
            .mul(430)
            .add(230 + nth * 60)
            .mul(scale),
          0
        )
      );
    const across01 = uv().x;
    const high = uv().y;
    const rays = nodes.cloudsAt(vec2(across01.mul(2.6 + nth).add(seconds.mul(0.012)), 0.13 + nth * 0.3)).b;
    const gathered = nodes.cloudsAt(vec2(across01.mul(0.8).sub(seconds.mul(0.015)), 0.7)).r;
    const colour = mix(mix(foot, body, smoothstep(0.1, 0.55, high)), top, smoothstep(0.5, 1, high));
    const opacity = smoothstep(0, 0.07, high)
      .mul(pow(float(1).sub(high), float(1.35)))
      .mul(rays.mul(1.1).add(0.25))
      .mul(smoothstep(0.25, 0.7, gathered))
      .mul(smoothstep(0, 0.12, across01))
      .mul(smoothstep(1, 0.88, across01))
      .mul(lightOf(nodes, part.opacity));
    const geometry = new PlaneGeometry(1, 1, 90, 1);
    return { mesh: nodes.mesh(geometry, SKY_ORDER + nth, { at, colour, opacity }, { alight: true, glow: 0.35 }) };
  });
};

/** The colours of a rainbow and where across its band each lies, from its inside out. */
const RAINBOW: readonly { readonly hex: string; readonly at: number; readonly bright: number }[] = [
  { hex: '#8a4dff', at: 0.12, bright: 1 },
  { hex: '#37a8ff', at: 0.27, bright: 1 },
  { hex: '#3dff7a', at: 0.42, bright: 0.8 },
  { hex: '#f7ff4a', at: 0.55, bright: 0.6 },
  { hex: '#ffb02e', at: 0.7, bright: 1 },
  { hex: '#ff3b30', at: 0.88, bright: 1 },
];

/** Draws a rainbow standing over the far side of the board. */
export const rainbow: WeatherBuilder<WeatherRainbow> = (part, nodes) => {
  const { edge, across } = pastBoard(nodes);
  const scale = skyScale(nodes);
  const round = positionGeometry.x.add(0.5).mul(Math.PI);
  const out = positionGeometry.y.mul(150).add(760).mul(scale);
  const at = edge
    .add(nodes.far.mul(scale.mul(150)))
    .add(across.mul(cos(round).mul(out).mul(1.25)))
    .add(vec3(0, sin(round).mul(out).sub(60), 0));
  const { x, y } = uv();
  const colour = RAINBOW.reduce<Vec3>(
    (sum, band) => sum.add(nodes.colour(band.hex).mul(smoothstep(0.24, 0, abs(y.sub(band.at))).mul(band.bright))),
    vec3(0, 0, 0)
  );
  const opacity = smoothstep(0, 0.12, y)
    .mul(smoothstep(1, 0.88, y))
    .mul(smoothstep(0, 0.16, x))
    .mul(smoothstep(1, 0.84, x))
    .mul(lightOf(nodes, part.opacity));
  const geometry = new PlaneGeometry(1, 1, 64, 1);
  return [{ mesh: nodes.mesh(geometry, SKY_ORDER, { at, colour, opacity }, { alight: true, glow: 0.12 }) }];
};

/** How long a star takes over its turn, and how much of the turn it is seen for, in seconds. */
const METEOR_TURN = 2.4;
const METEOR_SHARE = 1.9;

/** Draws stars falling across the sky over the far side, each with a long tail and another way each time. */
export const meteors: WeatherBuilder<WeatherMeteors> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { edge, across } = pastBoard(nodes);
  const scale = skyScale(nodes);
  const turns = seconds.div(METEOR_TURN).add(seed.w.mul(11));
  const nth = floor(turns);
  const through = fract(turns).mul(METEOR_SHARE);
  const chance = (key: Num) => fract(sin(key.mul(127.1).add(nth.mul(311.7))).mul(43758.5453));
  const deep = chance(seed.z);
  const along = normalize(
    across
      .mul(-0.8)
      .add(vec3(0, -0.52, 0))
      .add(nodes.far.mul(0.12))
  );
  const start = edge
    .add(across.mul(chance(seed.x).sub(0.5).mul(2300).add(500)).mul(scale))
    .add(nodes.far.mul(deep.mul(600).add(80)).mul(scale))
    .add(vec3(0, deep.mul(300).add(640).mul(scale), 0));
  const head = start.add(along.mul(through.mul(1150).mul(scale)));
  const side = normalize(cross(along, normalize(cameraPosition.sub(head))));
  const long = seed.w.mul(0.8).add(0.5).mul(part.lengthPx).mul(scale);
  const at = head
    .add(along.mul(positionGeometry.y.sub(0.5).mul(long)))
    .add(side.mul(positionGeometry.x.mul(part.widthPx)));
  const { x, y } = uv();
  const core = float(1).sub(abs(x.mul(2).sub(1)));
  const opacity = pow(core, float(1.5))
    .mul(pow(y, float(2.6)))
    .mul(nodes.told(smoothstep(0, 0.12, through).mul(smoothstep(1, 0.72, through))));
  const colour = mix(nodes.colour('#6fa8ff'), nodes.colour('#ffffff'), pow(y, float(5)).mul(core));
  const geometry = nodes.many();
  geometry.instanceCount = part.count;
  return [{ mesh: nodes.mesh(geometry, AIR_ORDER, { at, colour, opacity }, { alight: true, glow: 0.9 }) }];
};

/** Draws the lightning of a storm, a stroke that forks on its way down beyond the far side of the board. */
export const bolts: WeatherBuilder<WeatherBolts> = (_part, nodes) => [
  { mesh: new LightningBolt(nodes, SKY_ORDER).mesh },
];

/** How many signs a column of them is long, and the picture they are read from is wide and high. */
const SIGNS_LONG = 14;
const SIGNS_WIDE = 8;
const SIGNS_HIGH = 4;
const SIGNS = '0123456789ABCDEF<>/*+=?#$%&{}[]~';
const SIGN_PX = 64;

/** The signs, drawn once on a picture eight wide and four high. */
function signsPicture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SIGNS_WIDE * SIGN_PX;
  canvas.height = SIGNS_HIGH * SIGN_PX;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#ffffff';
    context.font = 'bold 50px monospace';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    [...SIGNS].forEach((sign, at) =>
      context.fillText(sign, ((at % SIGNS_WIDE) + 0.5) * SIGN_PX, (Math.floor(at / SIGNS_WIDE) + 0.5) * SIGN_PX)
    );
  }
  const picture = new CanvasTexture(canvas);
  picture.flipY = false;
  return picture;
}

/** Draws columns of signs streaming down, the lowest of each bright and the rest fading up behind it. */
export const signs: WeatherBuilder<WeatherSigns> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const size = part.sizePx;
  const { at, rise } = nodes.carried({ pace: [0, -190, 0], paceSpread: 0.9 });
  const column = vec3(floor(at.x.div(size * 1.6)).mul(size * 1.6), at.y, at.z);
  const across = normalize(vec3(nodes.right.x, 0, nodes.right.z));
  const corner = column
    .add(across.mul(positionGeometry.x.mul(size)))
    .add(vec3(0, positionGeometry.y.mul(size * SIGNS_LONG), 0));
  const picture = signsPicture();
  const up = uv().y.mul(SIGNS_LONG);
  const row = floor(up);
  const own = nodes.told(seed.w);
  const turn = floor(seconds.mul(3).add(own.mul(17)).add(row.mul(0.37))).mod(997);
  const chance = fract(sin(row.add(own.mul(91)).mul(127.1).add(turn.mul(311.7))).mul(43758.5453));
  const sign = floor(chance.mul(SIGNS.length));
  const cell = vec2(uv().x, float(1).sub(fract(up)));
  const ink = texture(
    picture,
    vec2(sign.mod(SIGNS_WIDE).add(cell.x).div(SIGNS_WIDE), floor(sign.div(SIGNS_WIDE)).add(cell.y).div(SIGNS_HIGH))
  ).level(float(0)).a;
  const first = step(row, 0.5);
  const opacity = ink
    .mul(mix(pow(float(1).sub(uv().y), float(1.4)), float(1), first))
    .mul(nodes.told(nodes.shownAt(at).mul(nodes.fadedAtEnds(rise, 0.05, 0.2))))
    .mul(0.95);
  const colour = select(first.greaterThan(0.5), nodes.colour('#eafff4'), nodes.colour(part.colour));
  const mesh = nodes.mesh(nodes.many(), AIR_ORDER, { at: corner, colour, opacity }, { alight: true, glow: 0.5 });
  mesh.userData['picture'] = picture;
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

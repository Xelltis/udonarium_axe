import type {
  WeatherBubbles,
  WeatherCrystals,
  WeatherDrops,
  WeatherFireflies,
} from '@axe/domain/tabletop/world/weather/weather-parts';
import type { Num, WeatherBuilder } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  atan,
  cos,
  float,
  length,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** Where what is in the air comes in the order things are drawn: after the sheets of fog. */
const AIR_ORDER = 950;
/** How far apart the clouds of rain driven by gusts are, in table pixels. */
const GUST_PX = 900;

/** Draws drops as streaks along their way, and flakes and motes as soft rounds facing the camera. */
export const drops: WeatherBuilder<WeatherDrops> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { at, rise } = nodes.carried(part);
  let shown = nodes
    .shownAt(at)
    .mul(nodes.fadedAtEnds(rise, part.fadeLow, part.fadeTop))
    .mul(seed.w.mul(0.45).add(0.55));
  if (part.blink) {
    const { rate, low, sharp = 1 } = part.blink;
    const beat = sin(seconds.mul(seed.w.mul(0.8).add(0.6).mul(rate)).add(seed.w.mul(77)))
      .mul(0.5)
      .add(0.5);
    shown = shown.mul(mix(float(low), float(1), pow(beat, float(sharp))));
  }
  if (part.gusts) {
    const cloud = nodes.cloudsForCorner(
      vec2(at.x, at.z)
        .div(GUST_PX)
        .sub(nodes.wind.mul(seconds.mul(0.25)))
    ).r;
    shown = shown.mul(mix(float(1 - part.gusts), float(1), smoothstep(0.3, 0.75, cloud)));
  }
  const drawn = part.form === 'streak' ? streak(part, nodes, at) : flake(part, nodes, at);
  const age = nodes.told(rise);
  const [first, second] = part.colours;
  const colour = !second
    ? nodes.colour(first)
    : part.turnsAsItClimbs
      ? mix(nodes.colour(first), nodes.colour(second), smoothstep(0, 0.6, age))
      : select(nodes.told(nodes.own(57.3)).lessThan(part.firstShare ?? 0.5), nodes.colour(first), nodes.colour(second));
  const opacity = drawn.shape.mul(nodes.told(shown.mul(drawn.faint))).mul(part.opacity);
  const mesh = nodes.mesh(nodes.many(), AIR_ORDER, { at: drawn.corner, colour, opacity }, part);
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

type Placed = Parameters<Parameters<WeatherBuilder<WeatherDrops>>[1]['pixelsAt']>[0];

function streak(part: WeatherDrops, nodes: Parameters<typeof drops>[1], at: Placed) {
  const along = normalize(nodes.windward(part.pace));
  const { width, faint } = nodes.atLeastSeen(nodes.seedNode.w.mul(0.7).add(0.65).mul(part.widthPx), at, 1.1);
  const long = nodes
    .own(91.7)
    .mul(0.9)
    .add(0.55)
    .mul(part.lengthPx ?? part.widthPx);
  const corner = at
    .add(nodes.sideOf(along, at).mul(positionGeometry.x.mul(width)))
    .add(along.mul(positionGeometry.y.mul(long)));
  const across = float(1).sub(abs(uv().x.mul(2).sub(1)));
  const shape = smoothstep(0, 0.9, across)
    .mul(pow(uv().y, float(1.6)))
    .mul(smoothstep(0, 0.06, float(1).sub(uv().y)));
  return { corner, shape, faint };
}

function flake(part: WeatherDrops, nodes: Parameters<typeof drops>[1], at: Placed) {
  const large = pow(nodes.own(17.3), float(part.sizeBias ?? 2))
    .mul(part.sizeSpread ?? 1.6)
    .add(0.55);
  const { width } = nodes.atLeastSeen(large.mul(part.widthPx), at, 1.4);
  const along = normalize(nodes.windward(part.pace));
  const corner = part.stretch
    ? at
        .add(nodes.sideOf(along, at).mul(positionGeometry.x.mul(width)))
        .add(along.mul(positionGeometry.y.mul(width.mul(part.stretch))))
    : nodes.facing(at, width);
  const out = nodes.outwards();
  const shape: Num = part.alight
    ? pow(smoothstep(1, 0, out), float(2.2))
        .mul(0.7)
        .add(smoothstep(0.34, 0.1, out))
    : smoothstep(1, part.edge ?? 0.35, out);
  return { corner, shape, faint: float(1) as Num };
}

/** Draws crystals of ice, each a point that flashes as a star of four rays as it turns to the light. */
export const crystals: WeatherBuilder<WeatherCrystals> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { at, rise } = nodes.carried(part);
  const turned = sin(seconds.mul(seed.w.mul(2.2).add(1.3)).add(seed.w.mul(90)));
  const flash = pow(max(turned, 0), float(14));
  const width = max(flash.mul(0.8).add(0.5).mul(part.sizePx), nodes.pixelsAt(at).mul(5));
  const v = uv().mul(2).sub(1);
  const ray = (thin: Num, long: Num) => smoothstep(0.09, 0, abs(thin)).mul(smoothstep(1, 0, abs(long)));
  const star = max(ray(v.x, v.y), ray(v.y, v.x));
  const flashing = nodes.told(flash);
  const point = smoothstep(0.2, 0, length(v)).mul(flashing.mul(0.7).add(0.3));
  const opacity = max(star.mul(flashing), point).mul(nodes.told(nodes.shownAt(at).mul(nodes.fadedAtEnds(rise))));
  const colour = mix(nodes.colour('#bfe4ff'), nodes.colour('#fff6e0'), nodes.told(nodes.own(57.3)));
  const mesh = nodes.mesh(
    nodes.many(),
    AIR_ORDER,
    { at: nodes.facing(at, width), colour, opacity },
    { alight: true, glow: 0.5 }
  );
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

/** Draws fireflies wandering low about a place of their own, alight for a while and dark for longer. */
export const fireflies: WeatherBuilder<WeatherFireflies> = (part, nodes) => {
  const { seedNode: seed, seconds: t } = nodes;
  const phase = seed.w.mul(60);
  const home = nodes.staying(seed.x, seed.z);
  const x = home.x.add(sin(t.mul(0.31).add(phase)).mul(46)).add(sin(t.mul(0.83).add(phase.mul(1.9))).mul(15));
  const z = home.y.add(cos(t.mul(0.27).add(phase.mul(0.7))).mul(46));
  const over = pow(seed.y, float(1.8)).mul(170).add(14);
  const at = vec3(
    x,
    nodes
      .groundAt(x, z)
      .add(over)
      .add(sin(t.mul(0.57).add(phase.mul(1.3))).mul(12)),
    z
  );
  const lit = smoothstep(0.1, 0.75, sin(t.mul(seed.w.mul(0.7).add(0.75)).add(phase.mul(2))));
  const width = max(float(part.sizePx), nodes.pixelsAt(at).mul(9));
  const out = nodes.outwards();
  const colour = mix(nodes.colour('#8dff3a'), nodes.colour('#fbffd0'), smoothstep(0.32, 0.05, out));
  const opacity = pow(max(float(1).sub(out), 0), float(2.6))
    .mul(0.6)
    .add(smoothstep(0.17, 0.07, out))
    .mul(nodes.told(lit.mul(nodes.shownAt(at))));
  const mesh = nodes.mesh(
    nodes.many(),
    AIR_ORDER,
    { at: nodes.facing(at, width), colour, opacity },
    { alight: true, glow: 0.7 }
  );
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

/** Draws bubbles of soap: a thin rim in the colours of its film, which turn round it, and two points of light. */
export const bubbles: WeatherBuilder<WeatherBubbles> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { at, rise } = nodes.carried(part);
  const width = pow(nodes.own(17.3), float(2.2)).mul(1.9).add(0.5).mul(part.sizePx);
  const wobble = sin(seconds.mul(2.1).add(seed.w.mul(60))).mul(0.045);
  const v = uv().mul(2).sub(1);
  const out = length(v);
  const film = out.mul(5).add(atan(v.y, v.x).mul(0.7)).add(seconds.mul(0.6)).add(nodes.told(seed.w).mul(20));
  const hue = vec3(sin(film), sin(film.add(2.1)), sin(film.add(4.2)))
    .mul(0.35)
    .add(0.72);
  const rim = smoothstep(0.55, 0.96, out).mul(smoothstep(1, 0.965, out));
  const bright = max(
    smoothstep(0.17, 0.05, length(v.sub(vec2(-0.42, 0.46)).mul(vec2(1, 1.3)))),
    smoothstep(0.12, 0.02, length(v.sub(vec2(0.45, -0.45)))).mul(0.6)
  );
  const colour = mix(hue.mul(nodes.colour('#ffffff')), vec3(1, 1, 1), bright);
  const opacity = max(rim.mul(0.85).add(smoothstep(1, 0.98, out).mul(0.07)), bright).mul(
    nodes.told(nodes.shownAt(at).mul(nodes.fadedAtEnds(rise, part.fadeLow, part.fadeTop)))
  );
  const corner = nodes.facing(at, width.mul(wobble.add(1)), width.mul(float(1).sub(wobble)));
  const mesh = nodes.mesh(nodes.many(), AIR_ORDER, { at: corner, colour, opacity });
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

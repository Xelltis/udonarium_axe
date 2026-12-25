import type {
  WeatherButterflies,
  WeatherCards,
  WeatherCardShape,
  WeatherLitter,
} from '@axe/domain/tabletop/world/weather/weather-parts';
import { CANVASES_OVER_ALL } from '@axe/infrastructure/table-3d/floor-order';
import type { Num, Vec2, Vec3, WeatherBuilder, WeatherNodes } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  clamp,
  cos,
  cross,
  float,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  step,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** Where what flutters comes in the order things are drawn, and what has fallen: under the grid and over the ground. */
const FLUTTER_ORDER = 948;
export const LITTER_ORDER = 0.8;

/** What is cut out of a card, and how bright each point of it is. */
interface Cut {
  readonly whole: Num;
  readonly shade: Num;
}

/** The outline of a thing that flutters, over a card from -1 to 1 either way. */
const CUTS: Readonly<Record<WeatherCardShape, (at: Vec2) => Cut>> = {
  petal: ({ x, y }) => {
    const up = y.add(0.05);
    const half = smoothstep(-1, 0.15, up)
      .mul(smoothstep(1.02, 0.35, up))
      .mul(0.78);
    const notch = smoothstep(0, 0.16, length(vec2(x, up.sub(0.95)).mul(vec2(1.25, 0.8))));
    return {
      whole: smoothstep(0.06, -0.02, abs(x).sub(half)).mul(notch),
      shade: mix(float(0.82), float(1.06), smoothstep(-0.9, 0.7, up)).sub(smoothstep(0.05, 0, abs(x)).mul(0.06)),
    };
  },
  leaf: ({ x, y }) => {
    const half = pow(max(float(1).sub(y.mul(y)), 0), float(1.1))
      .mul(mix(float(0.62), float(0.42), smoothstep(-0.2, 1, y)))
      .add(sin(y.mul(26)).mul(0.03));
    const side = abs(fract(y.mul(3).add(abs(x).mul(1.8))).sub(0.5)).mul(0.5);
    const vein = smoothstep(0.05, 0, abs(x)).add(smoothstep(0.05, 0, side).mul(0.5));
    return {
      whole: smoothstep(0.05, -0.02, abs(x).sub(half)),
      shade: float(1)
        .sub(clamp(vein, 0, 1).mul(0.28))
        .mul(mix(float(0.8), float(1.08), smoothstep(-0.5, 0.5, x))),
    };
  },
  feather: ({ x, y }) => {
    const bent = x.sub(y.mul(y).mul(0.16)).mul(1.5);
    const half = smoothstep(-0.95, -0.35, y)
      .mul(pow(smoothstep(1, 0.1, y), float(0.7)))
      .mul(0.5);
    const barbs = sin(y.mul(46).add(abs(bent).mul(24)))
      .mul(0.5)
      .add(0.5);
    const quill = smoothstep(0.045, 0.01, abs(bent));
    return {
      whole: max(smoothstep(0.05, -0.02, abs(bent).sub(half).add(barbs.mul(0.05))), quill),
      shade: mix(float(0.86), float(1.02), barbs).sub(quill.mul(0.2)),
    };
  },
  paper: () => ({ whole: float(1), shade: float(1) }),
};

/** Draws petals, leaves, feathers and slips of paper turning over as they drift, brighter as they lie level. */
export const cards: WeatherBuilder<WeatherCards> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { at, rise } = nodes.carried(part);
  const round = seed.w.mul(40).add(seconds.mul(part.spin).mul(seed.w.mul(0.8).add(0.6)));
  const over = seed.w.mul(91).add(sin(seconds.mul(part.spin * 0.8).add(seed.w.mul(33))).mul(1.25));
  const across = vec3(cos(round), 0, sin(round));
  const along = vec3(sin(round).negate().mul(sin(over)), cos(over), cos(round).mul(sin(over)));
  const level = abs(normalize(cross(across, along)).y);
  const shown = nodes.shownAt(at).mul(nodes.fadedAtEnds(rise, part.fadeLow, part.fadeTop));
  return card(part, nodes, { at, across, along, lit: level.mul(0.45).add(0.68), shown, order: FLUTTER_ORDER });
};

/** Draws the same lying about on the ground, thick where they have gathered and none where they have not. */
export const litter: WeatherBuilder<WeatherLitter> = (part, nodes) => {
  const { seedNode: seed } = nodes;
  const place = nodes.staying(seed.x, seed.z);
  const at = vec3(place.x, nodes.groundAt(place.x, place.y).add(seed.w.mul(1.5).add(1)), place.y);
  const round = seed.y.mul(Math.PI * 2);
  const across = vec3(cos(round), 0, sin(round));
  const along = vec3(sin(round).negate(), seed.w.mul(0.12), cos(round));
  const gathered = nodes.cloudsForCorner(place.div(760)).g;
  const off = mix(float(0.75), float(0.12), clamp(nodes.laid.mul(0.5), 0, 1));
  const shown = smoothstep(off, off.add(0.3), gathered).mul(onBoard(nodes, at));
  return card(part, nodes, { at, across, along, lit: float(0.86), shown, order: LITTER_ORDER });
};

function card(
  part: WeatherCards | WeatherLitter,
  nodes: WeatherNodes,
  laid: { at: Vec3; across: Vec3; along: Vec3; lit: Num; shown: Num; order: number }
) {
  const size = nodes.own(13.7).mul(0.7).add(0.65).mul(part.sizePx);
  const corner = laid.at
    .add(laid.across.mul(positionGeometry.x.mul(size.mul(part.aspect ?? 1))))
    .add(laid.along.mul(positionGeometry.y.mul(size)));
  const cut = CUTS[part.shape](uv().mul(2).sub(1));
  const colour = nodes
    .oneOf(part.colours, nodes.told(nodes.own(57.3)))
    .mul(cut.shade)
    .mul(nodes.told(laid.lit));
  const whole = part.part === 'cards' ? (part.opacity ?? 1) : 1;
  const opacity = cut.whole.mul(nodes.told(laid.shown)).mul(whole);
  const lies = part.part === 'litter';
  const mesh = nodes.mesh(
    nodes.many(),
    laid.order,
    { at: corner, colour, opacity },
    lies ? { pull: CANVASES_OVER_ALL } : {}
  );
  return [{ mesh, perMegapixel: part.perMegapixel }];
}

/** Whether a point lies on the board, for what lies on it, which is not strewn past its edge. */
export function onBoard(nodes: WeatherNodes, at: Vec3): Num {
  return step(0, nodes.insideBoard(at.x, at.z));
}

/** Draws butterflies: two wings beating about a dark body, turned the way each of them wanders. */
export const butterflies: WeatherBuilder<WeatherButterflies> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const phase = seed.w.mul(80);
  const pace = seed.w.mul(0.5).add(0.5);
  const home = nodes.staying(seed.x, seed.z);
  const placeAt = (t: Num) =>
    vec3(
      home.x.add(sin(t.mul(0.21).mul(pace).add(phase)).mul(190)).add(sin(t.mul(0.9).add(phase.mul(1.7))).mul(26)),
      pow(seed.y, float(1.5))
        .mul(230)
        .add(26)
        .add(sin(t.mul(1.9).add(phase)).mul(11))
        .add(sin(t.mul(0.5).add(phase.mul(2.1))).mul(24)),
      home.y.add(cos(t.mul(0.17).mul(pace).add(phase.mul(1.3))).mul(170)).add(cos(t.mul(0.8).add(phase)).mul(24))
    );
  const at = placeAt(seconds);
  const going = placeAt(seconds.add(0.08))
    .sub(at)
    .mul(vec3(1, 0.25, 1));
  const along = normalize(going.add(vec3(0.001, 0, 0)));
  const across = normalize(cross(along, vec3(0, 1, 0)));
  const beat = sin(seconds.mul(seed.w.mul(6).add(11)).add(phase))
    .mul(0.95)
    .add(0.35);
  const size = nodes.own(13.7).mul(0.7).add(0.7).mul(part.sizePx);
  const reach = positionGeometry.x.mul(size).mul(1.25);
  const corner = at
    .add(vec3(0, nodes.groundAt(at.x, at.z), 0))
    .add(along.mul(positionGeometry.y.mul(size)))
    .add(across.mul(reach.mul(cos(beat))))
    .add(vec3(0, abs(reach).mul(sin(beat)), 0));
  const x = abs(uv().x.mul(2).sub(1));
  const y = uv().y.mul(2).sub(1);
  const fore = length(vec2(x.sub(0.5).mul(1.05), y.sub(0.36).sub(x.mul(0.22)).mul(1.5)));
  const hind = length(vec2(x.sub(0.36).mul(1.45), y.add(0.42).mul(1.5)));
  const wings = max(smoothstep(0.56, 0.5, fore), smoothstep(0.54, 0.48, hind));
  const rim = min(smoothstep(0.34, 0.5, fore), smoothstep(0.32, 0.5, hind));
  const body = smoothstep(0.08, 0.04, x).mul(smoothstep(0.75, 0.6, abs(y)));
  const wing = nodes.oneOf(part.colours, nodes.told(nodes.own(57.3)));
  const dark = vec3(0.012, 0.007, 0.014);
  const colour = mix(mix(wing.mul(mix(float(1.15), float(0.85), x)), dark, rim.mul(0.85)), dark, body);
  const opacity = max(wings, body).mul(nodes.told(nodes.shownAt(at)));
  const mesh = nodes.mesh(nodes.many(2, 1), FLUTTER_ORDER, { at: corner, colour, opacity });
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

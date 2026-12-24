import type {
  WeatherCover,
  WeatherMist,
  WeatherShade,
  WeatherWet,
} from '@axe/domain/tabletop/world/weather/weather-parts';
import { LAID_OVER_FACES } from '@axe/infrastructure/table-3d/floor-order';
import type {
  Num,
  Vec2,
  Vec3,
  WeatherBuilder,
  WeatherNodes,
  WeatherPiece,
} from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl';
import { BufferGeometry } from 'three/webgpu';

/** Where the ground as it is changed comes in the order things are drawn, under the grid, and the light moving over it. */
const GROUND_ORDER = 0.6;
const SHADE_ORDER = 0.7;
/** Where the sheets of fog hang in the order things are drawn: over the pieces, lowest first. */
const MIST_ORDER = 905;
/** How low a sheet of fog hangs for it to follow the ground rather than hang level, in table pixels. */
export const FOLLOWS_BELOW_PX = 70;
/** How far past the board a sheet of fog reaches before it has thinned to nothing, in table pixels. */
export const MIST_REACH_PX = 90;
/** How near the height of the eye a sheet thins away, in table pixels, as it would be seen edge on. */
const EDGE_ON_PX = 45;

/** A mesh lying on the ground: given its shape once the ground is known, as the board and the tops of the blocks lie. */
function onGround(
  nodes: WeatherNodes,
  order: number,
  drawn: { colour: Vec3; opacity: Num },
  alight = false
): WeatherPiece {
  const mesh = nodes.mesh(new BufferGeometry(), order, drawn, { alight, pull: LAID_OVER_FACES });
  return { mesh, onGround: true };
}

/** Where a point of the ground is, across and down the board. */
function place(): Vec2 {
  return vec2(positionWorld.x, positionWorld.z);
}

/** How much of what lies on the ground shows at a point: none under water, which it would show through. */
function dry(nodes: WeatherNodes): Num {
  return float(1).sub(nodes.underWaterAt(positionWorld));
}

/** Draws sheets of fog, smoke or dust one over another, each drifting at a pace of its own so that they part as the camera tips. */
export const mist: WeatherBuilder<WeatherMist> = (part, nodes) =>
  Array.from({ length: part.sheets }, (_, nth): WeatherPiece => {
    const climb = part.sheets === 1 ? 0 : nth / (part.sheets - 1);
    const heightPx = part.lowPx + (part.highPx - part.lowPx) * climb;
    const wide = part.scalePx * (1 + climb * 0.35);
    const stretch = part.stretch ?? 1;
    const at = place();
    // Read along the wind and across it, so what is drawn long is drawn long the way it blows.
    const along = dot(at, nodes.wind);
    const across = at.y.mul(nodes.wind.x).sub(at.x.mul(nodes.wind.y));
    const [pace, aside] = [part.drift[0] * (0.7 + climb * 0.7), part.drift[1] * (0.7 + climb * 0.5)];
    const { seconds } = nodes;
    const large = nodes.cloudsAt(
      vec2(
        along
          .sub(seconds.mul(pace))
          .div(wide * stretch)
          .add(nth * 0.37),
        across
          .sub(seconds.mul(aside))
          .div(wide)
          .add(nth * 0.61)
      )
    ).r;
    const fine = nodes.cloudsAt(
      vec2(
        along
          .sub(seconds.mul(pace * 1.6))
          .div(wide * 0.43 * stretch)
          .add(nth * 0.2),
        across
          .sub(seconds.mul(aside * 0.4))
          .div(wide * 0.43)
          .add(large.mul(0.18))
      )
    ).g;
    const cloud = smoothstep(part.from ?? 0.32, part.to ?? 0.95, large.mul(0.62).add(fine.mul(0.46)));
    const inside = nodes.insideBoard(at.x, at.y);
    const seenFlat = smoothstep(0, EDGE_ON_PX, abs(cameraPosition.y.sub(positionWorld.y)));
    const thin = part.opacity * (1 - climb * (part.thins ?? 0.35));
    const opacity = cloud
      .mul(smoothstep(0, MIST_REACH_PX * 1.6, inside.add(MIST_REACH_PX)))
      .mul(seenFlat)
      .mul(nodes.litPast(inside))
      .mul(clamp(nodes.thick.mul(thin), 0, 0.92));
    const colour = mix(nodes.colour(part.deep), nodes.colour(part.colour), clamp(fine.mul(0.7).add(climb * 0.5), 0, 1));
    const mesh = nodes.mesh(new BufferGeometry(), MIST_ORDER + nth, { colour, opacity });
    mesh.userData['hangsAtPx'] = heightPx;
    return { mesh, onGround: true };
  });

/** Draws the ground wet: darker all over, and still water in its hollows with the sky and the ripples on it. */
export const wet: WeatherBuilder<WeatherWet> = (part, nodes) => {
  const at = place();
  const { seconds } = nodes;
  const hollow = nodes
    .cloudsAt(at.div(880))
    .r.mul(0.8)
    .add(nodes.cloudsAt(at.div(300)).g.mul(0.2));
  const holds = float(part.pool).sub(clamp(nodes.laid.sub(1), -1, 1).mul(0.09));
  const pool = smoothstep(holds, holds.add(0.012), hollow);
  const rim = smoothstep(holds.sub(0.05), holds, hollow);
  if (nodes.plain) {
    const colour = mix(vec3(0.0018, 0.0037, 0.007), nodes.colour(part.sky), pool);
    const opacity = mix(rim.mul(0.16).add(part.dark), float(0.3 * part.opacity), pool)
      .mul(clamp(nodes.laid, 0, 1.25))
      .mul(dry(nodes));
    return [onGround(nodes, GROUND_ORDER, { colour, opacity })];
  }
  const one = nodes.cloudsAt(at.div(75).add(vec2(seconds.mul(0.16), seconds.mul(-0.12)))).b;
  const other = nodes.cloudsAt(at.div(62).add(vec2(seconds.mul(-0.14), seconds.mul(0.17)))).b;
  const glint = smoothstep(0.03, 0, abs(one.sub(other))).mul(0.4);
  const looked = clamp(normalize(cameraPosition.sub(positionWorld)).y, 0, 1);
  const mirrors = pow(float(1).sub(looked), float(1.5)).mul(0.55).add(0.2);
  const colour = mix(vec3(0.0018, 0.0037, 0.007), nodes.colour(part.sky).mul(glint.add(0.75)), pool);
  const opacity = mix(rim.mul(0.16).add(part.dark), mirrors.add(glint.mul(0.25)).mul(part.opacity), pool)
    .mul(clamp(nodes.laid, 0, 1.25))
    .mul(dry(nodes));
  return [onGround(nodes, GROUND_ORDER, { colour, opacity })];
};

/** Draws snow or ash lying on the ground: shaded where it is hollow, sparkling where it is snow. */
export const cover: WeatherBuilder<WeatherCover> = (part, nodes) => {
  const at = place();
  const wide = nodes.cloudsAt(at.div(900)).r;
  const drift = nodes.cloudsAt(at.div(330)).r;
  const fine = nodes.cloudsAt(at.div(130)).g;
  const deep = wide.mul(0.55).add(drift.mul(0.33)).add(fine.mul(0.12));
  const from = float(part.from).sub(clamp(nodes.laid.sub(1), -1, 1).mul(0.16));
  const lies = smoothstep(from, from.add(0.2), deep);
  const shown = clamp(nodes.laid.mul(part.opacity), 0, 0.94).mul(dry(nodes));
  if (part.of === 'ash') {
    const colour = mix(nodes.colour('#6d6660'), nodes.colour('#aea69c'), fine);
    return [onGround(nodes, GROUND_ORDER, { colour, opacity: lies.mul(shown) })];
  }
  const lee = nodes.cloudsAt(at.add(vec2(9, 7)).div(330)).r;
  const relief = clamp(drift.sub(lee).mul(5).add(0.62), 0, 1);
  const grain = floor(at.div(2.5));
  const spark = smoothstep(0.985, 1, fract(sin(grain.x.mul(127.1).add(grain.y.mul(311.7))).mul(43758.5453)));
  // A grain is a square of the ground, and an eye close to it would see it as one.
  const off = smoothstep(0.4, 0.9, nodes.pixelsAt(positionWorld));
  const glint = spark.mul(off).mul(
    sin(nodes.seconds.mul(1.8).add(at.x.mul(0.7)))
      .mul(0.5)
      .add(0.5)
  );
  const colour = mix(nodes.colour('#b9cce6'), nodes.colour('#ffffff'), relief).add(glint.mul(0.4));
  return [onGround(nodes, GROUND_ORDER, { colour, opacity: lies.mul(shown).mul(glint.mul(0.4).add(1)) })];
};

type Shaded = { colour: Vec3; opacity: Num; alight?: boolean };

/** What each kind of light and shade draws over the ground. */
const SHADES: Readonly<Record<WeatherShade['of'], (at: Vec2, nodes: WeatherNodes) => Shaded>> = {
  clouds: (at, nodes) => {
    const drift = nodes.wind.mul(nodes.seconds);
    const wide = nodes.cloudsAt(at.sub(drift.mul(18)).div(1500)).r;
    const fine = nodes.cloudsAt(at.sub(drift.mul(19)).div(520)).r;
    return {
      colour: vec3(0.0033, 0.006, 0.0144),
      opacity: smoothstep(0.38, 0.6, wide.mul(0.7).add(fine.mul(0.3))),
    };
  },
  leaves: (at, nodes) => {
    const sway = sin(nodes.seconds.mul(0.6)).mul(0.012);
    const wide = nodes.cloudsAt(at.div(560).add(vec2(sway, 0))).a;
    const fine = nodes.cloudsAt(at.div(420).add(vec2(sway, 0))).r;
    const lit = smoothstep(0.42, 0.78, wide.mul(0.6).add(fine.mul(0.4)));
    return {
      colour: mix(vec3(0.0012, 0.006, 0.003), nodes.colour('#ffe9a8'), lit),
      opacity: mix(float(0.36), float(0.1), lit),
    };
  },
  fire: (at, nodes) => {
    const cloud = nodes.cloudsAt(at.div(1100).add(vec2(nodes.seconds.mul(0.02), nodes.seconds.mul(-0.03)))).r;
    return { colour: nodes.colour('#ff6a20'), opacity: smoothstep(0.35, 0.9, cloud), alight: true };
  },
  aurora: (at, nodes) => {
    const cloud = nodes.cloudsAt(
      vec2(at.x.div(1100).add(nodes.seconds.mul(0.01)), at.y.div(700).sub(nodes.seconds.mul(0.013)))
    ).r;
    return {
      colour: mix(nodes.colour('#39ffa0'), nodes.colour('#37d6ff'), cloud),
      opacity: smoothstep(0.35, 0.8, cloud),
      alight: true,
    };
  },
  grid: (at, nodes) => {
    const cell = abs(fract(at.div(50)).sub(0.5));
    const line = smoothstep(0.96, 1, max(cell.x, cell.y).mul(2));
    const out = length(at.sub(nodes.boardMin).sub(nodes.boardSize.mul(0.5)));
    const wave = pow(fract(out.div(900).sub(nodes.seconds.mul(0.18))), float(6));
    return { colour: nodes.colour('#2bff9e'), opacity: line.mul(wave.mul(0.55).add(0.1)), alight: true };
  },
};

/** Draws light or shade moving over the ground. */
export const shade: WeatherBuilder<WeatherShade> = (part, nodes) => {
  const { colour, opacity, alight } = SHADES[part.of](place(), nodes);
  const shown = opacity.mul(clamp(nodes.thick.mul(part.opacity), 0, 1));
  return [onGround(nodes, SHADE_ORDER, { colour, opacity: shown }, alight)];
};

import type { WeatherFires, WeatherHail, WeatherSplash } from '@axe/domain/tabletop/world/weather/weather-parts';
import { CANVASES_OVER_ALL } from '@axe/infrastructure/table-3d/floor-order';
import { onBoard } from '@axe/infrastructure/table-3d/weather/weather-cards';
import type {
  Num,
  Vec3,
  WeatherBuilder,
  WeatherNodes,
  WeatherPiece,
} from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  cross,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  step,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** Where the marks of what lands come in the order things are drawn, under the grid, and what flies up from them. */
const MARK_ORDER = 0.9;
const THROWN_ORDER = 945;
/** How many drops each splash throws up, and how many sparks each fire that lands does. */
const DROPS_PER_SPLASH = 3;
const SPARKS_PER_FIRE = 7;
/** How many places a thing lands at, one after another, before it lands at the first of them again. */
const PLACES = 997;

/** A chance between 0 and 1 told from two numbers, the same for the same two. */
function chance(a: Num, b: Num): Num {
  return fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));
}

/**
 * The turns a thing lands in: where on the ground it lands this turn, and how far through the turn it
 * is, in seconds. Each lands somewhere else every turn, and no two begin their turns together.
 */
function landings(nodes: WeatherNodes, turnSeconds: number, key: Num = nodes.seedNode.w) {
  const { seedNode: seed, seconds } = nodes;
  const turns = seconds.div(turnSeconds).add(key.mul(13));
  const nth = floor(turns).mod(PLACES);
  const place = nodes.staying(chance(seed.x, nth), chance(seed.z.add(3), nth));
  const ground = vec3(place.x, nodes.groundAt(place.x, place.y), place.y);
  return { ground, nth, through: fract(turns).mul(turnSeconds) };
}

/** Draws rings spreading where drops land, and a few drops thrown up from each. */
export const splash: WeatherBuilder<WeatherSplash> = (part, nodes) => {
  const { seedNode: seed } = nodes;
  const landed = landings(nodes, part.lifeSeconds);
  const share = landed.through.div(part.lifeSeconds);
  const shown = nodes.shownAt(landed.ground).mul(onBoard(nodes, landed.ground));
  const colour = nodes.colour(part.colour);

  const out = nodes.outwards();
  const told = nodes.told(share);
  const ring = smoothstep(0.16, 0, abs(out.sub(told.mul(0.9)))).add(
    smoothstep(0.1, 0, abs(out.sub(told.mul(0.5)))).mul(0.5)
  );
  const rings = nodes.mesh(
    nodes.many(),
    MARK_ORDER,
    {
      at: lying(
        landed.ground,
        seed.w
          .mul(0.7)
          .add(0.6)
          .mul(part.radiusPx * 2)
      ),
      colour,
      opacity: ring
        .mul(pow(float(1).sub(told), float(1.6)))
        .mul(smoothstep(1, 0.9, out))
        .mul(nodes.told(shown.mul(seed.w.mul(0.7).add(0.3))))
        .mul(part.opacity)
        .mul(clamp(nodes.laid, 0, 1.4)),
    },
    { pull: CANVASES_OVER_ALL }
  );

  const throws = (nth: number): WeatherPiece => {
    const way = seed.y.add(nth / DROPS_PER_SPLASH).mul(Math.PI * 2);
    const along = clamp(share.mul(1.9), 0, 1);
    const high = along
      .mul(float(1).sub(along))
      .mul(4 * part.crownPx)
      .mul(chance(seed.y, float(nth)).mul(0.6).add(0.7));
    const at = landed.ground
      .add(vec3(cos(way), 0, sin(way)).mul(along.mul(part.crownPx * 0.8)))
      .add(vec3(0, high.add(2), 0));
    const width = max(float(2.4), nodes.pixelsAt(at).mul(1.3));
    const opacity = smoothstep(1, 0.2, nodes.outwards())
      .mul(nodes.told(float(1).sub(along).mul(shown)))
      .mul(Math.min(part.opacity * 1.5, 1));
    return {
      mesh: nodes.mesh(nodes.many(), THROWN_ORDER, { at: nodes.facing(at, width), colour, opacity }),
      perMegapixel: part.perMegapixel,
    };
  };
  return [{ mesh: rings, perMegapixel: part.perMegapixel }, throws(0)];
};

/** Lays a corner of a mark out flat on the ground from its middle. */
function lying(ground: Vec3, width: Num): Vec3 {
  return ground.add(vec3(positionGeometry.x.mul(width), 1.5, positionGeometry.y.mul(width)));
}

/** How long a stone takes to come down out of sight, and to bounce up and down once and again, in seconds. */
const STONE_FALLS = 0.34;
const FIRST_BOUNCE = 0.42;
const SECOND_BOUNCE = 0.24;
const STONE_TURN = 1.5;

/** Draws stones of ice: streaks as they come down, and round once they have struck and bounce about. */
export const hail: WeatherBuilder<WeatherHail> = (part, nodes) => {
  const { seedNode: seed } = nodes;
  const { ground, nth, through: t } = landings(nodes, STONE_TURN);
  const way = chance(seed.y, nth).mul(Math.PI * 2);
  const hard = seed.w.mul(0.6).add(0.6);
  const falling = t.lessThan(STONE_FALLS);
  const down = ground.add(nodes.windward([-60, 1400, -20]).mul(float(STONE_FALLS).sub(t)));
  const first = clamp(t.sub(STONE_FALLS).div(FIRST_BOUNCE), 0, 1);
  const second = clamp(t.sub(STONE_FALLS + FIRST_BOUNCE).div(SECOND_BOUNCE), 0, 1);
  const arch = (share: Num) => share.mul(float(1).sub(share));
  const bounced = ground
    .add(vec3(cos(way), 0, sin(way)).mul(first.mul(34).add(second.mul(13)).mul(hard)))
    .add(vec3(0, arch(first).mul(150).add(arch(second).mul(46)).mul(hard).add(3), 0));
  const at = select(falling, down, bounced);
  const width = max(seed.w.mul(0.9).add(0.6).mul(part.sizePx), nodes.pixelsAt(at).mul(1.8));
  const comes = nodes.told(select(falling, float(1), float(0)));
  const out = nodes.outwards();
  const corner = uv().sub(0.5);
  const lit = mix(float(0.62), float(1.1), smoothstep(-0.5, 0.4, corner.y.sub(corner.x)));
  const colour = nodes.colour('#f3faff').mul(mix(lit, float(1), comes));
  const melts = smoothstep(STONE_TURN, STONE_TURN - 0.3, t);
  const opacity = mix(smoothstep(1, 0.72, out), smoothstep(1, 0, out).mul(0.75), comes).mul(
    nodes.told(melts.mul(nodes.shownAt(ground)).mul(onBoard(nodes, ground)))
  );
  const long = select(falling, width.mul(4.5), width);
  const mesh = nodes.mesh(nodes.many(), THROWN_ORDER, { at: nodes.facing(at, width, long), colour, opacity });
  return [{ mesh, perMegapixel: part.perMegapixel }];
};

/** How long a fire takes to come down, how long what it leaves burns on, and how fast it comes, in seconds and table pixels a second. */
const FIRE_FALLS = 0.95;
const FIRE_TURN = 1.7;
const FIRE_PACE = 820;

/** Draws fire coming down with a tail of flame, the burst where it lands and the sparks thrown up from it. */
export const fires: WeatherBuilder<WeatherFires> = (part, nodes) => {
  const { seedNode: seed, seconds } = nodes;
  const { ground, through: t } = landings(nodes, FIRE_TURN);
  const shown = nodes.shownAt(ground).mul(onBoard(nodes, ground));
  const has = step(FIRE_FALLS, t);
  const hot = nodes.colour('#fff2b8');
  const warm = nodes.colour('#ff7a18');
  const deep = nodes.colour('#c81e04');

  const along = normalize(nodes.windward([0.34, -1, 0.12]));
  const middle = ground.add(along.mul(t.sub(FIRE_FALLS).mul(FIRE_PACE)));
  const side = normalize(cross(along, normalize(cameraPosition.sub(middle))));
  const large = seed.w.mul(0.8).add(0.6);
  const at = uv();
  const across = abs(at.x.mul(2).sub(1));
  const lick = nodes.cloudsAt(vec2(at.x.mul(0.18).add(nodes.told(seed.w)), at.y.mul(0.35).add(seconds.mul(0.9)))).g;
  const half = pow(at.y, float(1.2))
    .mul(0.75)
    .add(0.1)
    .sub(lick.mul(0.35).mul(float(1).sub(at.y)));
  const body = smoothstep(0, 0.35, half.sub(across))
    .mul(smoothstep(1, 0.9, at.y))
    .mul(smoothstep(0, 0.25, at.y));
  const heat = body.mul(pow(at.y, float(1.6)));
  const flame = nodes.mesh(
    nodes.many(),
    THROWN_ORDER,
    {
      at: middle
        .add(along.mul(positionGeometry.y.sub(0.42).mul(large).mul(part.lengthPx)))
        .add(side.mul(positionGeometry.x.mul(large).mul(part.widthPx))),
      colour: mix(mix(deep, warm, smoothstep(0.05, 0.4, heat)), hot, smoothstep(0.45, 0.85, heat)),
      opacity: body.mul(nodes.told(smoothstep(0, 0.2, t).mul(float(1).sub(has)).mul(shown))),
    },
    { alight: true, glow: 1.1 }
  );

  const spread = clamp(t.sub(FIRE_FALLS).div(0.7), 0, 1);
  const gone = nodes.told(spread);
  const burst = nodes.mesh(
    nodes.many(),
    MARK_ORDER,
    {
      at: lying(ground, spread.mul(52).add(26)),
      colour: mix(nodes.colour('#ffd27a'), nodes.colour('#ff4a10'), clamp(gone.mul(2), 0, 1)),
      opacity: smoothstep(1, 0, nodes.outwards())
        .mul(pow(float(1).sub(gone), float(1.8)))
        .mul(nodes.told(has.mul(shown)))
        .mul(0.9),
    },
    { alight: true, glow: 0.8, pull: CANVASES_OVER_ALL }
  );

  const sparks = sparksOf(nodes, { ground, since: clamp(t.sub(FIRE_FALLS).div(0.75), 0, 1), shown: has.mul(shown) });
  const { perMegapixel } = part;
  return [
    { mesh: flame, perMegapixel },
    { mesh: burst, perMegapixel },
    { mesh: sparks, perMegapixel },
  ];
};

/** The sparks of a fire: a handful thrown up in an arch from where it landed, drawn as one spray facing the camera. */
function sparksOf(nodes: WeatherNodes, { ground, since, shown }: { ground: Vec3; since: Num; shown: Num }) {
  const { seedNode: seed } = nodes;
  const out = nodes.told(since);
  const at = uv().sub(0.5).mul(2);
  let light: Num = float(0);
  for (let nth = 0; nth < SPARKS_PER_FIRE; nth++) {
    const id = nodes.told(chance(seed.y, float(nth + 1)));
    const hard = fract(id.mul(37)).mul(0.6).add(0.4);
    const across = id.mul(2).sub(1).mul(hard).mul(out);
    const high = out.mul(float(1).sub(out)).mul(3.4).mul(hard).sub(0.75);
    const off = length(vec2(at.x.sub(across), at.y.sub(high)));
    light = light.add(smoothstep(0.075, 0, off));
  }
  const opacity = clamp(light, 0, 1).mul(float(1).sub(out)).mul(nodes.told(shown));
  return nodes.mesh(
    nodes.many(),
    THROWN_ORDER + 1,
    {
      at: nodes.facing(ground.add(vec3(0, 46, 0)), float(128)),
      colour: mix(nodes.colour('#fff0b0'), nodes.colour('#ff5a14'), out),
      opacity,
    },
    { alight: true, glow: 1 }
  );
}

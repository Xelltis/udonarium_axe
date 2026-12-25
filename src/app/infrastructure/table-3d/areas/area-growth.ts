import {
  type AreaNodes,
  type AreaPiece,
  RISES_ORDER,
  type SetPiece,
} from '@axe/infrastructure/table-3d/areas/area-nodes';
import type { Num, Vec3 } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  atan,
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
  sign,
  sin,
  smoothstep,
  step,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { PlaneGeometry } from 'three/webgpu';

/** A strip of a line bent through the air, turned to face the eye: where a corner of it stands. */
export function stripAt(middle: Vec3, going: Vec3, width: Num | number): Vec3 {
  const side = normalize(cross(normalize(going), normalize(cameraPosition.sub(middle))));
  return middle.add(side.mul(positionGeometry.y.mul(width)));
}

/** Thorns: stems arching out of the ground and over one another, set with spikes to either side. */
export function briar(n: AreaNodes): AreaPiece[] {
  const { spot, seconds: t } = n;
  const at = n.place();
  const wide = n.cloudsAt(at.div(120)).g;
  const fine = n.cloudsAt(at.div(75).add(vec2(0.3, 0))).b;
  const runners = max(smoothstep(0.05, 0.015, abs(wide.sub(0.5))), smoothstep(0.045, 0.012, abs(fine.sub(0.5))));
  const turn = spot.w.mul(60);
  const way = vec3(cos(turn), 0, sin(turn));
  const long = n.apart(13.7).mul(70).add(46);
  const high = n.apart(29.1).mul(46).add(18);
  const along = positionGeometry.x.add(0.5);
  const middle = spot.xyz
    .add(way.mul(along.sub(0.5).mul(long)))
    .add(
      vec3(
        0,
        sin(along.mul(Math.PI))
          .mul(high)
          .add(
            sin(t.mul(1.2).add(spot.w.mul(50)))
              .mul(along)
              .mul(1.5)
          ),
        0
      )
    )
    .add(vec3(way.z.negate(), 0, way.x).mul(sin(along.mul(7).add(spot.w.mul(40))).mul(9)));
  const going = way.mul(long).add(vec3(0, cos(along.mul(Math.PI)).mul(Math.PI).mul(high), 0));
  const y = uv().y.mul(2).sub(1);
  const beads = uv().x.mul(13).add(n.told(spot.w).mul(5));
  const side = sign(fract(beads.mul(0.5)).sub(0.5));
  const thorn = step(0, y.mul(side)).mul(step(abs(y), float(1).sub(abs(fract(beads).sub(0.5)).mul(5.2))));
  const stem = step(abs(y), 0.3);
  const stems = n.things(
    { as: 'strewn', perCell: 4.1 },
    {
      at: stripAt(middle, going, 15),
      colour: mix(n.colour('#3c4a1e'), n.colour('#8a6a3a'), n.told(n.apart(57.3)))
        .mul(float(1.15).sub(abs(y).mul(0.9)))
        .add(thorn.mul(0.08)),
      opacity: max(stem, thorn),
    },
    {},
    new PlaneGeometry(1, 1, 22, 1)
  );
  return [
    n.ground({
      colour: mix(n.colour('#1d1a10'), n.colour('#5b4a2a'), runners),
      opacity: n
        .ragged()
        .mul(max(runners.mul(0.95), 0.4))
        .mul(n.strength()),
    }),
    stems,
  ];
}

/** Spiders' webs: spun over the ground, with threads of them reaching up into the air. */
export function web(n: AreaNodes): AreaPiece[] {
  const { spot, seconds: t } = n;
  const at = n.place();
  const spun = (wide: number, off: number): Num => {
    const place = at.div(wide).add(vec2(off, off * 0.7));
    const cell = floor(place);
    const from = fract(place)
      .sub(0.5)
      .add(vec2(n.chance(cell.x, cell.y).sub(0.5), n.chance(cell.y, cell.x.add(5)).sub(0.5)).mul(0.25));
    const out = length(from);
    const spokes = 9;
    const between = fract(
      atan(from.y, from.x)
        .div(Math.PI * 2)
        .mul(spokes)
        .add(n.chance(cell.x, cell.y))
    ).sub(0.5);
    const ray = smoothstep(
      0.011,
      0.003,
      abs(between)
        .mul(out)
        .mul((Math.PI * 2) / spokes)
    );
    const sag = out.sub(abs(between).mul(abs(between)).mul(0.09));
    const ring = smoothstep(0.4, 0.49, abs(fract(sag.mul(15)).sub(0.5)));
    return max(ray, ring.mul(0.85)).mul(smoothstep(0.5, 0.42, out));
  };
  const threads = max(spun(150, 0.2), spun(105, 0.63).mul(0.8));
  const film = smoothstep(0.5, 0.9, n.cloudsAt(at.div(120)).g);
  const turn = spot.w.mul(70);
  const way = vec3(cos(turn), 0, sin(turn));
  const high = n.apart(29.1).mul(75).add(20);
  const long = n.apart(13.7).mul(70).add(30);
  const along = positionGeometry.x.add(0.5);
  const bow = sin(along.mul(Math.PI));
  const middle = spot.xyz.add(way.mul(along.mul(long))).add(
    vec3(
      0,
      along
        .mul(high)
        .sub(bow.mul(12))
        .add(
          sin(t.mul(0.9).add(spot.w.mul(40)))
            .mul(bow)
            .mul(3)
        ),
      0
    )
  );
  return [
    n.ground({
      colour: n.colour('#f2f4f7'),
      opacity: n
        .ragged()
        .mul(clamp(threads.mul(0.9).add(film.mul(0.34)), 0, 0.95))
        .mul(n.strength()),
    }),
    n.things(
      { as: 'strewn', perCell: 1.9 },
      {
        at: stripAt(middle, way.mul(long).add(vec3(0, high, 0)), 2.2),
        colour: n.colour('#ffffff'),
        opacity: smoothstep(1, 0.2, abs(uv().y.mul(2).sub(1))).mul(0.62),
      },
      {},
      new PlaneGeometry(1, 1, 10, 1)
    ),
  ];
}

/** How far the wind bends what grows at a point, running over the ground in waves. */
function windAt(n: AreaNodes, over: Num): Num {
  const { spot, seconds: t } = n;
  return n
    .cloudsForCorner(vec2(spot.x.div(520).sub(t.mul(0.16)), spot.z.div(520)))
    .r.sub(0.35)
    .mul(over);
}

/** Blades of grass, thinner to their tips, bent by the wind and leaning each its own way. */
function blades(
  n: AreaNodes,
  cut: { perCell: number; most: number; highPx: number; widthPx: number; leansPx: number; bends: Num },
  colours: { foot: string; tip: string; pale: string }
): SetPiece {
  const { spot } = n;
  const up = positionGeometry.y.add(0.5);
  const high = n.apart(29.1).mul(cut.highPx).add(cut.highPx);
  const turn = spot.w.mul(90);
  const half = positionGeometry.x.mul(cut.widthPx).mul(float(1.05).sub(up));
  const bent = vec3(cut.bends, abs(cut.bends).mul(-0.25), sin(turn.mul(1.7)).mul(cut.leansPx)).mul(up.mul(up));
  return n.things(
    { as: 'strewn', perCell: cut.perCell },
    {
      at: spot.xyz.add(vec3(half.mul(cos(turn)), up.mul(high), half.mul(sin(turn)))).add(bent),
      colour: mix(
        n.colour(colours.foot),
        mix(n.colour(colours.tip), n.colour(colours.pale), n.told(n.apart(57.3))),
        uv().y
      ),
      opacity: float(1),
    },
    {},
    new PlaneGeometry(1, 1, 1, 3),
    cut.most
  );
}

/** The most blades of grass drawn over all the areas of one kind. */
const MOST_BLADES = 16_000;

/** The ground what grows stands on. */
function turf(n: AreaNodes, deep: string, pale: string, opacity: number): AreaPiece {
  return n.ground({
    colour: mix(n.colour(deep), n.colour(pale), n.cloudsAt(n.place().div(110)).g),
    opacity: n.ragged().mul(opacity).mul(n.strength()),
  });
}

/** Tall grass the wind runs over, hiding the feet of whoever stands in it. */
export function grass(n: AreaNodes): AreaPiece[] {
  const sway = sin(n.seconds.mul(2.4).add(n.spot.w.mul(50))).mul(2.4);
  return [
    turf(n, '#1d3a12', '#3f6a1f', 0.9),
    blades(
      n,
      { perCell: 82, most: MOST_BLADES, highPx: 26, widthPx: 5.5, leansPx: 9, bends: windAt(n, float(30)).add(sway) },
      { foot: '#2a5414', tip: '#7fb03a', pale: '#b4c85a' }
    ),
  ];
}

/** The colours the flowers of a field come in. */
const FLOWERS = ['#ff8fb8', '#ffffff', '#ffd23f', '#b18cff'];

/** A field of flowers standing over low grass. */
export function flowers(n: AreaNodes): AreaPiece[] {
  const { spot, seconds: t } = n;
  const sway = sin(t.mul(1.6).add(spot.x.div(60)).add(spot.w.mul(6))).mul(3);
  const high = n.apart(29.1).mul(14).add(20);
  const middle = spot.xyz.add(vec3(windAt(n, float(18)), high, 0));
  const size = n.apart(13.7).mul(7).add(11);
  const turn = spot.w.mul(80);
  const faces = vec3(sin(turn).mul(0.35), 1, cos(turn).mul(0.35));
  const across = normalize(cross(faces, vec3(cos(turn), 0, sin(turn))));
  const along = normalize(cross(across, faces));
  const from = uv().sub(0.5).mul(2);
  const out = length(from);
  const petal = abs(cos(atan(from.y, from.x).mul(2.5)))
    .mul(0.42)
    .add(0.52);
  const eye = smoothstep(0.24, 0.17, out);
  const heads = n.things(
    { as: 'strewn', perCell: 12.6 },
    {
      at: middle.add(across.mul(positionGeometry.x.mul(size))).add(along.mul(positionGeometry.y.mul(size))),
      colour: mix(
        n.oneOf(FLOWERS, n.told(n.apart(57.3))).mul(float(1.12).sub(out.mul(0.35))),
        n.colour('#e08a1c'),
        eye
      ),
      opacity: smoothstep(petal, petal.sub(0.07), out),
    },
    { order: RISES_ORDER + 1 }
  );
  return [
    turf(n, '#24451a', '#4e7d2a', 0.85),
    blades(
      n,
      { perCell: 36, most: MOST_BLADES / 2, highPx: 12, widthPx: 4.5, leansPx: 5, bends: sway },
      { foot: '#2f5c18', tip: '#86b84a', pale: '#86b84a' }
    ),
    heads,
    n.motes({
      setting: { as: 'strewn', perCell: 0.63 },
      sizePx: 8,
      highPx: 80,
      rate: 0.08,
      colours: ['#fff6c4'],
      opacity: 0.8,
    }),
  ];
}

/** A swarm: insects wheeling about a few middles of their own that wander over the area. */
export function insects(n: AreaNodes): AreaPiece[] {
  const { spot, own4, about, seconds: t } = n;
  const swarm = floor(own4.x.mul(4));
  const fast = spot.w.mul(3).add(2.2);
  const phase = spot.w.mul(90);
  const middle = vec3(
    about.x.add(sin(t.mul(0.5).add(swarm.mul(1.7))).mul(about.z.mul(0.56))),
    spot.y,
    about.y.add(cos(t.mul(0.41).add(swarm.mul(2.3))).mul(about.w.mul(0.52)))
  );
  const reach = own4.y.mul(0.6).add(0.15).mul(n.shorter());
  const at = middle.add(
    vec3(
      sin(t.mul(fast).add(phase)).mul(reach),
      pow(own4.z, float(1.3))
        .mul(120)
        .add(10)
        .add(sin(t.mul(fast.mul(1.7)).add(phase)).mul(12)),
      cos(t.mul(fast.mul(0.83)).add(phase.mul(1.3))).mul(reach)
    )
  );
  const from = uv().mul(2).sub(1);
  const body = smoothstep(0.45, 0.3, length(from.mul(vec2(2.1, 1))));
  const wings = smoothstep(0.95, 0.75, length(vec2(from.x, from.y.sub(0.25).mul(2.2)))).mul(0.5);
  const beat = n.told(abs(sin(t.mul(38).add(phase))));
  const shade = n.cloudsAt(
    n
      .place()
      .div(150)
      .add(vec2(t.mul(0.15), 0))
  ).g;
  return [
    n.ground({ colour: n.colour('#120f08'), opacity: n.thinning().mul(shade).mul(0.34).mul(n.strength()) }),
    n.things(
      { as: 'strewn', perCell: 41 },
      {
        at: n.facing(at, spot.w.mul(5).add(8)),
        colour: mix(n.colour('#6b6552'), n.colour('#0c0a06'), body),
        opacity: max(body, wings.mul(beat)),
      },
      { order: RISES_ORDER + 3 }
    ),
  ];
}

/** Moss that glows as it breathes, with lights rising out of it. */
export function bloom(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const wide = n.cloudsAt(at.div(130)).g;
  const fine = n.cloudsAt(at.div(110)).r;
  const moss = smoothstep(0.36, 0.8, wide.mul(0.6).add(fine.mul(0.45)));
  const breath = sin(n.seconds.mul(0.9).add(wide.mul(14)))
    .mul(0.2)
    .add(0.8);
  const colour = mix(n.colour('#0f3a2c'), n.colour('#7dffd0'), moss.mul(breath));
  return [
    n.ground(
      { colour, light: colour.mul(moss), opacity: n.ragged().mul(moss.mul(0.42).add(0.24)).mul(n.strength()) },
      { selfLit: true, glow: 0.9 }
    ),
    n.motes({
      setting: { as: 'strewn', perCell: 4.6 },
      sizePx: 17,
      highPx: 130,
      rate: 0.11,
      colours: ['#a8ffe0', '#fff3b8'],
      glow: 0.9,
    }),
  ];
}

/** A dead leaf lying on the floor of a wood: how whole it is at a point of its sheet, and how light. */
export function deadLeaf(): { whole: Num; shade: Num } {
  const at = uv().mul(2).sub(1);
  const half = pow(max(float(1).sub(at.y.mul(at.y)), 0), float(1.1))
    .mul(mix(float(0.62), float(0.42), smoothstep(-0.2, 1, at.y)))
    .add(sin(at.y.mul(26)).mul(0.03));
  return {
    whole: smoothstep(0.05, -0.02, abs(at.x).sub(half)),
    shade: float(1)
      .sub(smoothstep(0.05, 0, abs(at.x)).mul(0.28))
      .mul(mix(float(0.8), float(1.08), smoothstep(-0.5, 0.5, at.x))),
  };
}

/** The floor of a wood: earth and moss, uneven underfoot, with dead leaves strewn over it. */
export function woodFloor(n: AreaNodes): AreaPiece[] {
  const { spot, own4 } = n;
  const at = n.place();
  const wide = n.cloudsAt(at.div(190)).r;
  const fine = n.cloudsAt(at.div(64)).g;
  const grain = n.cloudsAt(at.div(52)).b;
  const lee = n.cloudsAt(at.add(vec2(2.4, 1.8)).div(52)).b;
  const relief = clamp(grain.sub(lee).mul(2.2).add(0.7), 0.35, 1.12);
  const moss = smoothstep(0.42, 0.62, wide.mul(0.6).add(fine.mul(0.4)));
  const earth = mix(n.colour('#2a1d12'), n.colour('#4b3621'), fine);
  const green = mix(n.colour('#26340f'), n.colour('#6c7f2c'), grain);
  const turn = own4.y.mul(Math.PI * 2);
  const size = n.apart(13.7).mul(8).add(9);
  const across = vec3(cos(turn), 0, sin(turn));
  const along = vec3(sin(turn).negate(), spot.w.mul(0.35), cos(turn));
  const leaf = deadLeaf();
  return [
    n.ground({ colour: mix(earth, green, moss).mul(relief), opacity: n.ragged(0.12).mul(0.95).mul(n.strength()) }),
    n.things(
      { as: 'strewn', perCell: 5.1 },
      {
        at: spot.xyz
          .add(vec3(0, 2.6, 0))
          .add(across.mul(positionGeometry.x.mul(size)))
          .add(along.mul(positionGeometry.y.mul(size))),
        colour: mix(n.colour('#4a2c14'), n.colour('#8a5a2a'), n.told(n.apart(57.3)))
          .mul(leaf.shade)
          .mul(0.9),
        opacity: leaf.whole,
      },
      { order: 0.98 }
    ),
  ];
}

/** One of a pair of values, the second where a share is whole. */
export function pick(first: Num | number, second: Num | number, share: Num): Num {
  const asNumber = (value: Num | number): Num => (typeof value === 'number' ? float(value) : value);
  return select(share.greaterThan(0.5), asNumber(second), asNumber(first));
}

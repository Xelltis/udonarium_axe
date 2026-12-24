import { stripAt } from '@axe/infrastructure/table-3d/areas/area-growth';
import { edgeOf } from '@axe/infrastructure/table-3d/areas/area-liquid';
import { type AreaNodes, type AreaPiece, RISES_ORDER } from '@axe/infrastructure/table-3d/areas/area-nodes';
import { domeShape, spireShape } from '@axe/infrastructure/table-3d/areas/area-shapes';
import type { Num } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  atan,
  cameraPosition,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { PlaneGeometry } from 'three/webgpu';

/** How large the area what there is one of to an area was drawn for is, half across its shorter side, in table pixels. */
const DRAWN_FOR_PX = 165;
/** How much of that half a circle on the ground takes up. */
const FILLS = 0.95;
/** How many signs are written round a circle. */
const SIGNS = 28;

/** A circle of magic, one to an area: rings, two triangles and a band of signs turning, with light rising off its rim. */
export function circle(n: AreaNodes): AreaPiece[] {
  const { about, spot, seconds: t } = n;
  const reach = n.shorter().mul(FILLS);
  const off = n.place().sub(about.xy).div(reach);
  const out = length(off);
  const turn = atan(off.y, off.x);
  const spin = t.mul(0.16);
  const triangle = (from: number): Num => {
    const side = (nth: number) => {
      const way = spin.add(from + (nth * Math.PI * 2) / 3);
      return off.x.mul(cos(way)).add(off.y.mul(sin(way)));
    };
    return edgeOf(max(max(side(0), side(1)), side(2)).sub(0.39), 0.02).mul(step(out, 0.79));
  };
  const round = turn
    .sub(spin.mul(1.7))
    .div(Math.PI * 2)
    .mul(SIGNS);
  const sign = floor(round).mod(SIGNS);
  const across = fract(round).sub(0.5);
  const down = out.sub(0.895).div(0.052);
  let strokes: Num = float(0);
  for (let nth = 0; nth < 4; nth++) {
    const leans = n.chance(sign, float(nth * 5 + 2)).mul(Math.PI);
    const shifted = n
      .chance(sign, float(nth * 3 + 1))
      .sub(0.5)
      .mul(0.7);
    const away = across
      .mul(1.7)
      .mul(cos(leans))
      .add(down.mul(0.62).mul(sin(leans)))
      .sub(shifted);
    strokes = max(
      strokes,
      smoothstep(0.13, 0.06, abs(away))
        .mul(step(abs(across), 0.36))
        .mul(step(abs(down), 0.8))
    );
  }
  const rings = edgeOf(out.sub(0.99), 0.02)
    .add(edgeOf(out.sub(0.81), 0.016))
    .add(edgeOf(out.sub(0.77), 0.008))
    .add(edgeOf(out.sub(0.39), 0.014))
    .add(edgeOf(out.sub(0.16), 0.012));
  const drawn = clamp(
    rings
      .add(triangle(0))
      .add(triangle(Math.PI / 3))
      .add(strokes),
    0,
    1
  );
  const wave = n.lineAt(out.sub(fract(t.mul(0.28))), 0, 0.09).mul(0.32);
  const colour = mix(n.colour('#3f7dff'), n.colour('#e8f4ff'), drawn.mul(0.8));

  const rim = spot.w.mul(Math.PI * 2);
  const rise = fract(t.mul(0.22).mul(n.own4.x.mul(0.6).add(0.7)).add(n.own4.y.mul(9)));
  const from = vec3(
    about.x.add(cos(rim).mul(reach).mul(0.98)),
    spot.y.add(rise.mul(120)),
    about.y.add(sin(rim).mul(reach).mul(0.98))
  );
  const { x, y } = uv();
  return [
    n.ground(
      {
        colour,
        opacity: clamp(drawn.add(smoothstep(1, 0.2, out).mul(0.16)).add(wave), 0, 1)
          .mul(step(out, 1.02))
          .mul(n.strength()),
      },
      { alight: true, glow: 1 }
    ),
    n.things(
      { as: 'each', count: 90 },
      {
        at: n.standing(from, 3, n.own4.z.mul(40).add(20)),
        colour: n.colour('#9cc6ff'),
        opacity: smoothstep(1, 0, abs(x.mul(2).sub(1)))
          .mul(smoothstep(0, 0.4, y))
          .mul(smoothstep(1, 0.4, y))
          .mul(n.told(smoothstep(0, 0.1, rise).mul(smoothstep(1, 0.3, rise)))),
      },
      { alight: true, glow: 0.8, order: RISES_ORDER + 5 }
    ),
  ];
}

/** A barrier, one to an area: a dome of light in hexagons, lit up here and there, with a wave running up it. */
export function barrier(n: AreaNodes): AreaPiece[] {
  const { about, spot, seconds: t } = n;
  const reach = n.shorter().mul(FILLS);
  const outward = varying(positionGeometry, 'domeOutward');
  const glances = pow(
    float(1).sub(abs(dot(normalize(outward), normalize(cameraPosition.sub(positionWorld))))),
    float(2.2)
  );
  const high = uv().y;
  const place = vec2(uv().x.mul(60), high.mul(22));
  const row = floor(place.y);
  const shifted = place.x.add(row.mul(0.5));
  const from = vec2(fract(shifted).sub(0.5), fract(place.y).sub(0.5));
  const edge = max(abs(from.x).mul(0.95).add(abs(from.y).mul(0.5)), abs(from.y));
  const line = smoothstep(0.4, 0.48, edge);
  const wave = n.lineAt(high.sub(fract(t.mul(0.22))), 0, 0.09);
  const cell = floor(shifted).mod(60);
  const lit = step(0.94, n.chance(cell, row.add(floor(t.mul(1.4)).mod(997)))).mul(0.3);
  const out = length(n.place().sub(about.xy)).div(reach);
  const rings = n.lineAt(out, 1, 0.03).add(n.lineAt(out, 0.93, 0.012));
  return [
    n.ground(
      {
        colour: n.colour('#8fd0ff'),
        opacity: clamp(rings.add(smoothstep(1, 0.6, out).mul(0.1)), 0, 1).mul(n.strength()),
      },
      { alight: true, glow: 1.1 }
    ),
    n.things(
      { as: 'each', count: 1 },
      {
        at: vec3(about.x, spot.y.add(2), about.y).add(positionGeometry.mul(reach)),
        colour: mix(n.colour('#2f8cff'), n.colour('#dff4ff'), clamp(line.mul(0.5).add(wave), 0, 1)),
        opacity: clamp(glances.mul(0.75).add(line.mul(0.2)).add(wave.mul(0.34)).add(lit).add(0.05), 0, 1).mul(
          n.strengthOfThing()
        ),
      },
      { alight: true, glow: 0.35, order: RISES_ORDER + 4 },
      domeShape(48, 20)
    ),
  ];
}

/** Holy ground: rays spread over the floor, shafts of light standing on it and lights rising in them. */
export function holy(n: AreaNodes): AreaPiece[] {
  const { about, spot, own4, seconds: t } = n;
  const off = n.place().sub(about.xy);
  const out = length(off.div(about.zw));
  const rays = n.cloudsAt(
    vec2(
      atan(off.y, off.x)
        .div(Math.PI * 2)
        .add(t.mul(0.006)),
      0.2
    )
  ).b;
  const { x, y } = uv();
  const own = n.told(spot.w);
  const streaks = n.cloudsAt(vec2(x.mul(0.25).add(own.mul(7)).add(t.mul(0.008)), 0.3)).b;
  const breath = n.told(
    sin(t.mul(0.6).add(spot.w.mul(40)))
      .mul(0.3)
      .add(0.7)
  );
  return [
    n.ground(
      {
        colour: n.colour('#ffe9a8'),
        opacity: smoothstep(1.2, 0.1, out).mul(rays.mul(0.35).add(0.32)).mul(n.thinning()).mul(n.strength()),
      },
      { alight: true, glow: 0.6 }
    ),
    n.things(
      { as: 'strewn', perCell: 0.39 },
      {
        at: n.standing(spot.xyz, own4.y.mul(50).add(46), 330),
        colour: n.colour('#fff0c0'),
        opacity: smoothstep(0, 0.35, x)
          .mul(smoothstep(1, 0.65, x))
          .mul(pow(float(1).sub(y), float(0.8)))
          .mul(smoothstep(0, 0.16, y.sub(pow(x.sub(0.5), float(2)).mul(0.4))))
          .mul(streaks.mul(0.8).add(0.3))
          .mul(0.3)
          .mul(breath),
      },
      { alight: true, glow: 0.3, order: RISES_ORDER + 4 }
    ),
    n.motes({
      setting: { as: 'strewn', perCell: 2.9 },
      sizePx: 12,
      highPx: 220,
      rate: 0.12,
      colours: ['#fff4c8', '#ffffff'],
      glow: 0.8,
    }),
  ];
}

/** A pool of shadow: black, turning slowly on itself, with arms of it groping upwards. */
export function shadowpool(n: AreaNodes): AreaPiece[] {
  const { about, spot, seconds: t } = n;
  const off = n.place().sub(about.xy);
  const out = length(off);
  const swirl = n.cloudsAt(
    vec2(
      atan(off.y, off.x)
        .div(Math.PI * 2)
        .mul(2)
        .add(out.div(420))
        .add(t.mul(0.03)),
      out.div(260).sub(t.mul(0.03))
    )
  ).r;
  const phase = spot.w.mul(60);
  const up = positionGeometry.y.add(0.5);
  const high = n
    .apart(29.1)
    .mul(110)
    .add(50)
    .mul(sin(t.mul(0.5).add(phase)).mul(0.3).add(0.75));
  const middle = spot.xyz.add(
    vec3(
      sin(up.mul(4).add(t.mul(1.3)).add(phase))
        .mul(18)
        .mul(up),
      up.mul(high),
      cos(up.mul(3).add(t.mul(1.1)).add(phase))
        .mul(16)
        .mul(up)
    )
  );
  const side = abs(uv().x.mul(2).sub(1));
  return [
    n.ground({
      colour: mix(n.colour('#030107'), n.colour('#4a1f8a'), smoothstep(0.5, 0.75, swirl).mul(0.55)),
      opacity: n.ragged(0.24, 0.4).mul(0.95).mul(n.strength()),
    }),
    n.things(
      { as: 'strewn', perCell: 2.2 },
      {
        at: middle.add(n.acrossView().mul(positionGeometry.x.mul(float(1).sub(up).mul(17).add(1)))),
        colour: mix(n.colour('#050208'), n.colour('#5b2aa6'), smoothstep(0.55, 1, side).mul(0.6)),
        opacity: smoothstep(1, 0.7, side)
          .mul(smoothstep(1, 0.55, uv().y))
          .mul(0.92),
      },
      { order: RISES_ORDER + 2 },
      new PlaneGeometry(1, 1, 1, 12)
    ),
    n.puffs({
      setting: { as: 'strewn', perCell: 0.63 },
      colour: '#2c1a4a',
      deep: '#040108',
      sizePx: 110,
      highPx: 60,
      rate: 0.1,
      opacity: 0.6,
    }),
    n.motes({
      setting: { as: 'strewn', perCell: 0.73 },
      sizePx: 10,
      highPx: 120,
      rate: 0.1,
      colours: ['#a05bff', '#ff3a6a'],
      glow: 0.7,
    }),
  ];
}

/** Spirits: balls of pale fire wandering low, each trailing a flame. */
export function wisps(n: AreaNodes): AreaPiece[] {
  const { spot, own4, seconds: t } = n;
  const phase = spot.w.mul(50);
  const from = spot.xyz.add(
    vec3(
      sin(t.mul(0.45).add(phase)).mul(38),
      sin(t.mul(0.9).add(phase)).mul(12).add(own4.y.mul(60)).add(28),
      cos(t.mul(0.38).add(phase.mul(1.3))).mul(32)
    )
  );
  const large = own4.z.mul(0.6).add(0.75);
  const own = n.told(spot.w);
  const x = uv().x.mul(2).sub(1);
  const y = uv().y;
  const torn = n.cloudsAt(vec2(uv().x.mul(0.2).add(own.mul(9)), y.mul(0.28).sub(t.mul(0.42)))).g;
  const bent = x.add(torn.sub(0.5).mul(y).mul(1.9));
  const half = smoothstep(0, 0.16, y)
    .mul(pow(float(1).sub(y), float(0.85)))
    .mul(0.8);
  const body = smoothstep(0, 0.5, half.sub(abs(bent)));
  const core = smoothstep(0.24, 0.05, length(vec2(x, y.sub(0.22).mul(2.1))));
  const fromCore = max(y.sub(0.25).mul(1.6), float(0.25).sub(y).mul(4.2));
  const halo = pow(max(float(1).sub(length(vec2(x, fromCore))), 0), float(2)).mul(0.42);
  return [
    n.ground({ colour: n.colour('#0a1430'), opacity: n.thinning().mul(0.42).mul(n.strength()) }),
    n.things(
      { as: 'strewn', perCell: 0.32 },
      {
        at: n.standing(from, large.mul(74), large.mul(120)),
        colour: mix(mix(n.colour('#2450ff'), n.colour('#6fd6ff'), body), n.colour('#f4fdff'), core),
        opacity: max(max(body.mul(0.85), core), halo).mul(n.told(sin(t.mul(1.3).add(phase)).mul(0.2).add(0.8))),
      },
      { alight: true, glow: 1, order: RISES_ORDER + 4 }
    ),
    n.motes({
      setting: { as: 'strewn', perCell: 1.2 },
      sizePx: 9,
      highPx: 100,
      rate: 0.1,
      colours: ['#8fd8ff'],
      glow: 0.7,
    }),
  ];
}

/** A rift, one to an area: a tear in the air onto somewhere else, drawing light into it over cracked ground. */
export function rift(n: AreaNodes): AreaPiece[] {
  const { about, spot, own4, seconds: t } = n;
  const scale = n.shorter().div(DRAWN_FOR_PX);
  const middle = vec3(about.x, spot.y, about.y);
  const out = length(n.place().sub(about.xy)).div(n.shorter().mul(1.15));
  const crack = n.lineAt(n.cloudsAt(n.place().div(210)).r, 0.5, 0.03);

  const at = uv().mul(2).sub(1);
  const strays = n
    .cloudsAt(vec2(0.3, at.y.mul(0.35).add(t.mul(0.02))))
    .g.sub(0.5)
    .mul(0.34);
  const jags = n
    .cloudsAt(vec2(0.7, at.y.mul(1.4)))
    .b.sub(0.5)
    .mul(0.22);
  const half = pow(max(float(1).sub(at.y.mul(at.y)), 0), float(0.75))
    .mul(0.42)
    .add(jags.mul(float(1).sub(abs(at.y))));
  const x = at.x.sub(strays);
  const from = abs(x).sub(half);
  const inside = smoothstep(0.02, -0.02, from);
  const rim = smoothstep(0.075, 0, abs(from));
  const halo = smoothstep(0.5, 0, from).mul(0.45).mul(step(0, from));
  const deepOut = length(vec2(x.mul(1.8), at.y));
  const swirl = n.cloudsAt(
    vec2(
      atan(at.y, x.mul(1.8))
        .div(Math.PI * 2)
        .mul(2)
        .add(deepOut.mul(0.9))
        .add(t.mul(0.05)),
      deepOut.mul(0.6).sub(t.mul(0.12))
    )
  ).r;
  const stars = smoothstep(0.985, 1, n.chance(floor(at.x.mul(60)), floor(at.y.mul(90))));
  const deep = mix(n.colour('#05010f'), n.colour('#6a2bd8'), smoothstep(0.45, 0.85, swirl)).add(stars.mul(inside));

  const drawn = fract(t.mul(0.35).mul(spot.w.mul(0.6).add(0.7)).add(spot.w.mul(9)));
  const left = float(1).sub(drawn);
  const turn = own4.x.mul(Math.PI * 2).add(drawn.mul(2.4));
  const lights = middle.add(
    vec3(cos(turn).mul(left).mul(210), sin(turn).mul(left).mul(130).add(125), own4.z.sub(0.5).mul(left).mul(190)).mul(
      scale
    )
  );
  return [
    n.ground(
      {
        colour: mix(n.colour('#8a2be2'), n.colour('#ff7af0'), crack),
        opacity: smoothstep(1, 0.1, out).mul(crack.add(0.18)).mul(n.strength()),
      },
      { alight: true, glow: 1 }
    ),
    n.things(
      { as: 'each', count: 1 },
      {
        at: n.standing(middle.add(vec3(0, 6, 0)), scale.mul(300), scale.mul(250)),
        colour: mix(mix(deep, n.colour('#c05cff'), min(halo.mul(2), 1)), n.colour('#ffd9ff'), rim),
        opacity: max(max(inside.mul(0.97), rim), halo).mul(n.strengthOfThing()),
      },
      { selfLit: true, glow: 0.7, order: RISES_ORDER + 3 }
    ),
    n.things(
      { as: 'each', count: 110 },
      {
        at: n.facing(lights, float(7)),
        colour: n.colour('#e6a8ff'),
        opacity: smoothstep(1, 0, n.outwards()).mul(n.told(smoothstep(0, 0.2, drawn).mul(smoothstep(1, 0.85, drawn)))),
      },
      { alight: true, glow: 1, order: RISES_ORDER + 5 }
    ),
  ];
}

/** Crystals: spires of violet and pale blue leaning out of ground veined with their light. */
export function crystal(n: AreaNodes): AreaPiece[] {
  const { spot, seconds: t } = n;
  const vein = n.lineAt(n.cloudsAt(n.place().div(140)).g, 0.5, 0.045);
  const ground = mix(n.colour('#1a1430'), n.colour('#b48cff'), vein);
  const high = pow(n.apart(17.3), float(3)).mul(92).add(16);
  const half = high.mul(0.15).add(4);
  const lean = vec3(sin(spot.w.mul(60)).mul(0.36), 1, cos(spot.w.mul(47)).mul(0.36));
  const corner = positionGeometry;
  const tone = n.told(n.apart(57.3));
  const own = mix(n.colour('#6a3ff0'), n.colour('#4fd8ff'), step(0.72, tone));
  const lit = clamp(uv().x.mul(0.75).add(uv().y.mul(0.35)), 0, 1);
  const breath = sin(t.mul(1.1).add(tone.mul(30)))
    .mul(0.12)
    .add(0.95);
  return [
    n.ground(
      { colour: ground, light: ground.mul(vein), opacity: n.ragged().mul(vein.mul(0.6).add(0.5)).mul(n.strength()) },
      { selfLit: true, glow: 0.8 }
    ),
    n.sheen({ colour: n.colour('#8a5cff'), opacity: n.thinning().mul(0.16) }, { alight: true }),
    n.things(
      { as: 'strewn', perCell: 1.8 },
      {
        at: spot.xyz.add(vec3(corner.x.mul(half), 0, corner.z.mul(half))).add(lean.mul(corner.y.mul(high))),
        colour: mix(own.mul(0.45), mix(own, n.colour('#ffffff'), 0.55), lit).mul(breath),
        opacity: float(1),
      },
      { solid: true, selfLit: true, glow: 0.35, order: 0 },
      spireShape(6)
    ),
    n.motes({
      setting: { as: 'strewn', perCell: 1.45 },
      sizePx: 12,
      highPx: 130,
      rate: 0.1,
      colours: ['#d9c4ff', '#a8ecff'],
      glow: 0.7,
    }),
  ];
}

/** How often in a second the current of an electrified floor runs another way. */
const FLICKERS = 11;

/** An electrified floor: current crawling over it, another way every moment, and arcs leaping up from it. */
export function electric(n: AreaNodes): AreaPiece[] {
  const { spot, own4, seconds: t } = n;
  const at = n.place();
  const moment = floor(t.mul(FLICKERS)).mod(997);
  const [across, down] = [n.chance(moment, float(1)), n.chance(moment, float(2))];
  const strays = n
    .cloudsAt(at.div(240).add(vec2(across, down)))
    .g.sub(0.5)
    .mul(0.22);
  const wide = n.cloudsAt(at.div(760).add(vec2(across.mul(3).add(strays), down.mul(5).add(strays)))).a;
  const fine = n.cloudsAt(at.div(540).add(vec2(down.mul(3).sub(strays), across.mul(7).add(strays)))).a;
  const arc = max(edgeOf(wide.sub(0.5), 0.02), edgeOf(fine.sub(0.5), 0.022).mul(0.8));
  const halo = max(n.lineAt(wide, 0.5, 0.12), n.lineAt(fine, 0.5, 0.12)).mul(0.17);

  const beat = t.mul(5).add(spot.w.mul(19));
  const nth = floor(beat).mod(997);
  const through = fract(beat);
  const along = positionGeometry.x.add(0.5);
  const turn = n.chance(own4.y, nth).mul(Math.PI * 2);
  const high = n.chance(spot.w, nth).mul(90).add(20);
  const long = n.chance(own4.x.add(7), nth).mul(110).add(30);
  const piece = floor(along.mul(14));
  const bow = sin(along.mul(Math.PI));
  const jag = vec3(
    n
      .chance(piece, nth.add(spot.w.mul(9)))
      .sub(0.5)
      .mul(22),
    n
      .chance(piece.add(5), nth.add(spot.w.mul(7)))
      .sub(0.5)
      .mul(20),
    0
  ).mul(bow);
  const way = vec3(cos(turn), 0, sin(turn));
  const middle = spot.xyz
    .add(vec3(0, 2, 0))
    .add(way.mul(along.sub(0.5).mul(long)))
    .add(vec3(0, bow.mul(high), 0))
    .add(jag);
  const going = way.mul(long).add(vec3(0, cos(along.mul(Math.PI)).mul(high).mul(3), 0));
  const side = abs(uv().y.mul(2).sub(1));
  return [
    n.ground({ colour: n.colour('#0a1230'), opacity: n.ragged().mul(0.5).mul(n.strength()) }),
    n.sheen(
      {
        colour: mix(n.colour('#3a6bff'), n.colour('#f2faff'), arc),
        opacity: n
          .ragged()
          .mul(clamp(arc.add(halo), 0, 1))
          .mul(n.strength()),
      },
      { alight: true, glow: 1.2 }
    ),
    n.things(
      { as: 'strewn', perCell: 0.63 },
      {
        at: stripAt(middle, going, 11),
        colour: mix(n.colour('#4f86ff'), n.colour('#ffffff'), smoothstep(0.5, 0.05, side)),
        opacity: smoothstep(1, 0, side).mul(n.told(step(through, 0.62))),
      },
      { alight: true, glow: 1.3, order: RISES_ORDER + 5 },
      new PlaneGeometry(1, 1, 14, 1)
    ),
  ];
}

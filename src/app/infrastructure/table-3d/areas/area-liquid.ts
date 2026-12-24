import { type AreaNodes, type AreaPiece, RISES_ORDER } from '@axe/infrastructure/table-3d/areas/area-nodes';
import { spireShape } from '@axe/infrastructure/table-3d/areas/area-shapes';
import type { Num } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  atan,
  cameraPosition,
  clamp,
  cos,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** A poisoned marsh: slow murk with scum on it, bubbles swelling and bursting, and a green haze. */
export function swamp(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const { seconds: t, spot } = n;
  const swirl = n.cloudsAt(at.div(330).add(vec2(t.mul(0.012), 0))).r;
  const wide = n.cloudsAt(at.div(190).add(vec2(swirl.mul(0.35), t.mul(-0.01)))).g;
  const fine = n.cloudsAt(at.div(60).add(vec2(swirl.mul(0.3), 0))).b;
  const scum = smoothstep(0.55, 0.64, wide.mul(0.75).add(fine.mul(0.25)));
  const gloss = n.lineAt(wide, 0.45, 0.035).mul(0.125);
  const murk = mix(mix(n.colour('#1c2a12'), n.colour('#4d6b22'), wide), n.colour('#9bc04a'), scum.mul(0.75));

  const beat = t.mul(spot.w.mul(0.25).add(0.28)).add(spot.w.mul(13));
  const nth = floor(beat).mod(997);
  const turn = fract(beat);
  const off = vec3(n.chance(n.own4.x, nth).sub(0.5), 0, n.chance(n.own4.y, nth).sub(0.5)).mul(22);
  const grown = smoothstep(0, 0.7, turn);
  const out = n.outwards();
  const rim = smoothstep(0.62, 0.95, out).mul(smoothstep(1, 0.95, out));
  const spark = smoothstep(0.22, 0.04, length(uv().sub(vec2(0.36, 0.66))));
  const size = spot.w.mul(0.9).add(0.5).mul(26).mul(grown).mul(step(0.86, turn).mul(0.35).add(1));
  const bubbles = n.things(
    { as: 'strewn', perCell: 1.1 },
    {
      at: n.facing(spot.xyz.add(off).add(vec3(0, 3, 0)), size),
      colour: mix(n.colour('#7fa63a'), n.colour('#f0ffc8'), max(rim, spark)),
      opacity: max(rim.mul(0.9), max(spark, smoothstep(1, 0.9, out).mul(0.3))).mul(
        n.told(float(1).sub(smoothstep(0.86, 0.97, turn)))
      ),
    },
    { order: RISES_ORDER }
  );
  return [
    n.ground({ colour: murk.add(gloss), opacity: n.ragged().mul(0.93).mul(n.strength()) }),
    bubbles,
    n.puffs({
      setting: { as: 'strewn', perCell: 0.63 },
      colour: '#b9d977',
      deep: '#5f7d33',
      sizePx: 110,
      highPx: 60,
      rate: 0.09,
      opacity: 0.3,
    }),
  ];
}

/** Spilt oil: black, with a film of colours that turn as the eye moves. */
export function oil(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const t = n.seconds;
  const swirl = n.cloudsAt(at.div(340).add(vec2(t.mul(0.006), 0))).r;
  const wide = n.cloudsAt(at.div(210).add(vec2(swirl.mul(0.45), swirl.mul(0.3)))).g;
  const eye = normalize(cameraPosition.sub(positionWorld));
  const film = wide.mul(5).add(swirl.mul(6)).add(eye.x.mul(2)).add(t.mul(0.1));
  const hue = vec3(sin(film), sin(film.add(2.1)), sin(film.add(4.2)))
    .mul(0.5)
    .add(0.5);
  const gloss = n.lineAt(wide, 0.52, 0.03).mul(0.16);
  const colour = n
    .colour('#07080b')
    .add(hue.mul(hue).mul(smoothstep(0.55, 0.85, swirl).mul(0.3).add(0.02)))
    .add(gloss);
  return [n.ground({ colour, opacity: n.ragged(0.04, 0.44).mul(0.93).mul(n.strength()) })];
}

/** Blood: a pool in the middle of the area, and drops flung about it. */
export function blood(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const wide = n.cloudsAt(at.div(230)).r;
  const fine = n.cloudsAt(at.div(80)).g;
  const out = length(at.sub(n.about.xy).div(n.about.zw)).add(wide.mul(0.75)).add(fine.mul(0.2));
  const pool = smoothstep(1.02, 0.99, out);
  const dried = n.lineAt(out, 0.98, 0.12);
  const flung = smoothstep(0.735, 0.75, n.cloudsAt(at.div(120).add(vec2(0.4, 0))).b).mul(n.ragged());
  const gloss = n.lineAt(n.cloudsAt(at.div(170).add(vec2(n.seconds.mul(0.004), 0))).g, 0.55, 0.02).mul(pool);
  const colour = mix(n.colour('#6e0508'), n.colour('#2a0103'), dried).add(gloss.mul(vec3(0.35, 0.16, 0.16)));
  const within = smoothstep(0.5, 0.62, n.within());
  return [n.ground({ colour, opacity: max(pool.mul(within), flung).mul(0.93).mul(n.strength()) })];
}

/** Quicksand: sand winding down into a pit, one to an area. */
export function quicksand(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const { seconds: t, spot, about } = n;
  const off = at.sub(about.xy).div(about.zw);
  const out = length(off);
  const turn = atan(off.y, off.x);
  const wound = pow(out, float(0.55));
  const spiral = sin(turn.mul(3).add(wound.mul(26)).add(t.mul(1.1)));
  const grain = n.cloudsAt(
    vec2(
      turn
        .div(Math.PI * 2)
        .mul(4)
        .add(wound.mul(1.6))
        .add(t.mul(0.05)),
      out.mul(2.2).add(t.mul(0.09))
    )
  ).b;
  const fine = n.chance(floor(at.x.div(2.4)), floor(at.y.div(2.4)));
  const lip = smoothstep(0.86, 1, out).mul(smoothstep(1.08, 1, out));
  const lit = spiral
    .mul(0.14)
    .add(grain.mul(0.4))
    .add(fine.mul(0.1))
    .add(0.42)
    .add(lip.mul(0.3))
    .sub(smoothstep(0.55, 0, out).mul(0.62));
  const uneven = n.cloudsAt(at.div(120)).g.mul(0.12);
  // The corners of the area are sand too, only still, so every cell of it is told apart from the floor.
  const pit = smoothstep(1.06, 0.98, out.add(uneven).sub(0.05));
  const sunk = fract(t.mul(0.09).mul(spot.w.mul(0.6).add(0.7)).add(spot.w.mul(9)));
  const along = n.own4.x.mul(Math.PI * 2).add(pow(sunk, float(1.6)).mul(7));
  const grains = n.things(
    { as: 'each', count: 200 },
    {
      at: vec3(
        about.x.add(cos(along).mul(float(1).sub(sunk)).mul(about.z.sub(14))),
        spot.y.add(3),
        about.y.add(sin(along).mul(float(1).sub(sunk)).mul(about.w.sub(10)))
      ).add(vec3(positionGeometry.x.mul(5), 0, positionGeometry.y.mul(5))),
      colour: n.colour('#ffe9b8'),
      opacity: smoothstep(1, 0.3, n.outwards()).mul(n.told(smoothstep(0, 0.1, sunk).mul(smoothstep(1, 0.8, sunk)))),
    },
    { order: RISES_ORDER - 1 }
  );
  const still = mix(float(0.5), grain, 0.5);
  return [
    n.ground({
      colour: mix(n.colour('#4a3114'), n.colour('#efd090'), clamp(mix(still, lit, pit), 0, 1)),
      opacity: n
        .ragged()
        .mul(mix(float(0.72), float(1), pit))
        .mul(n.strength()),
    }),
    grains,
  ];
}

/** Ice over the ground: cracked and glinting, with spires of it standing up and a cold haze. */
export function frost(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const { seconds: t, spot } = n;
  const wide = n.cloudsAt(at.div(260)).r;
  const fine = n.cloudsAt(at.div(80)).g;
  const crack = n.lineAt(wide, 0.5, 0.02).add(n.lineAt(fine, 0.52, 0.014).mul(0.6));
  const eye = normalize(cameraPosition.sub(positionWorld));
  const sheen = smoothstep(0.62, 0.9, n.cloudsAt(at.div(400).add(vec2(eye.x, eye.z))).r);
  const spark = smoothstep(0.985, 1, n.chance(floor(at.x.div(3)), floor(at.y.div(3))))
    .mul(smoothstep(0.4, 0.9, n.pixelsAt(positionWorld)))
    .mul(sin(t.mul(2).add(at.x)).mul(0.5).add(0.5));
  const lit = fine.mul(0.55).add(crack.mul(0.6)).add(sheen.mul(0.5));
  return [
    n.ground({
      colour: mix(n.colour('#8fc4e6'), n.colour('#f3fbff'), lit).add(spark.mul(0.6)),
      opacity: n
        .ragged(0.07, 0.44)
        .mul(clamp(fine.mul(0.35).add(0.56).add(crack), 0, 0.96))
        .mul(n.strength()),
    }),
    spires(n, 2.7, { most: 46, least: 10, slender: 0.24, deep: '#7fbce4', pale: '#f7fdff', sides: 5 }),
    n.puffs({
      setting: { as: 'strewn', perCell: 0.53 },
      colour: '#ffffff',
      deep: '#cfe6f5',
      sizePx: 130,
      highPx: 22,
      rate: 0.07,
      opacity: 0.26,
    }),
  ];

  function spires(
    nodes: AreaNodes,
    perCell: number,
    cut: { most: number; least: number; slender: number; deep: string; pale: string; sides: number }
  ) {
    const high: Num = pow(nodes.apart(17.3), float(2)).mul(cut.most).add(cut.least);
    const half = high.mul(cut.slender).add(2.5);
    const lean = vec3(sin(spot.w.mul(60)).mul(0.42), 1, cos(spot.w.mul(47)).mul(0.42));
    const corner = positionGeometry;
    return nodes.things(
      { as: 'strewn', perCell },
      {
        at: spot.xyz.add(vec3(corner.x.mul(half), 0, corner.z.mul(half))).add(lean.mul(corner.y.mul(high))),
        colour: mix(nodes.colour(cut.deep), nodes.colour(cut.pale), clamp(uv().x.mul(0.6).add(uv().y.mul(0.55)), 0, 1)),
        opacity: float(1),
      },
      { solid: true, order: 0 },
      spireShape(cut.sides)
    );
  }
}

/** How a line is drawn on the ground a width to either side of where a value turns through nothing. */
export function edgeOf(value: Num, width: number): Num {
  return smoothstep(width, width * 0.25, abs(value));
}

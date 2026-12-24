import { type AreaNodes, type AreaPiece, RISES_ORDER } from '@axe/infrastructure/table-3d/areas/area-nodes';
import { pillarShape } from '@axe/infrastructure/table-3d/areas/area-shapes';
import {
  atan,
  cos,
  float,
  fract,
  length,
  mix,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** Where sheets of fog hanging over the ground come in the order things are drawn. */
const HANGS_ORDER = 905;

/** Fog: sheets drifting one over another, and soft banks of it between them. */
export function fog(n: AreaNodes): AreaPiece[] {
  const t = n.seconds;
  const sheets = [0, 1, 2].map((nth) => {
    const at = n.place();
    const wide = 420 - nth * 60;
    const large = n.cloudsAt(at.div(wide).add(vec2(float(nth * 0.4).sub(t.mul(0.02 + nth * 0.008)), nth * 0.7))).r;
    const fine = n.cloudsAt(at.div(wide * 0.4).add(vec2(t.mul(0.03), large.mul(0.2)))).g;
    return n.sheet(
      12 + nth * 26,
      {
        colour: mix(n.colour('#c4cfda'), n.colour('#f6f9fc'), fine),
        opacity: smoothstep(0.25, 0.8, large.mul(0.6).add(fine.mul(0.5)))
          .mul(0.42)
          .mul(n.thinning())
          .mul(n.strength()),
      },
      { order: HANGS_ORDER + nth }
    );
  });
  return [
    ...sheets,
    n.puffs({
      setting: { as: 'strewn', perCell: 1.5 },
      colour: '#ffffff',
      deep: '#bcc9d6',
      sizePx: 170,
      highPx: 46,
      lowPx: 20,
      grows: 0.5,
      rate: 0.06,
      opacity: 0.3,
    }),
  ];
}

/** Miasma: blackened ground under a violet haze, with lights going on and off in it. */
export function miasma(n: AreaNodes): AreaPiece[] {
  const t = n.seconds;
  const sheets = [0, 1].map((nth) => {
    const at = n.place();
    const wide = 360 - nth * 70;
    const large = n.cloudsAt(at.div(wide).add(vec2(float(nth * 0.4).sub(t.mul(0.018)), t.mul(0.014)))).r;
    const fine = n.cloudsAt(at.div(wide * 0.4).add(vec2(t.mul(0.03), large.mul(0.3)))).g;
    return n.sheet(
      8 + nth * 30,
      {
        colour: mix(n.colour('#4a1a6b'), n.colour('#c27cf0'), fine),
        opacity: smoothstep(0.34, 0.8, large.mul(0.6).add(fine.mul(0.5)))
          .mul(0.42)
          .mul(n.thinning())
          .mul(n.strength()),
      },
      { order: HANGS_ORDER + nth }
    );
  });
  return [
    n.ground({ colour: n.colour('#1f0a2c'), opacity: n.ragged().mul(0.62).mul(n.strength()) }),
    ...sheets,
    n.puffs({
      setting: { as: 'strewn', perCell: 1 },
      colour: '#b56ee6',
      deep: '#2c0f40',
      sizePx: 100,
      highPx: 100,
      rate: 0.12,
      opacity: 0.3,
    }),
    n.motes({
      setting: { as: 'strewn', perCell: 2.2 },
      sizePx: 13,
      highPx: 130,
      rate: 0.16,
      colours: ['#e0a0ff', '#8dffa6'],
      glow: 0.5,
    }),
  ];
}

/** How large the area a whirlwind was drawn for is, half across its shorter side, in table pixels. */
const DRAWN_FOR_PX = 165;
/** How high a whirlwind stands there. */
const WHIRL_HIGH_PX = 270;

/** A whirlwind, one to an area: a pillar of dust that sways as it turns, with leaves carried up round it. */
export function whirlwind(n: AreaNodes): AreaPiece[] {
  const { seconds: t, spot, about } = n;
  const scale = n.shorter().div(DRAWN_FOR_PX);
  const at = n.place();
  const off = at.sub(about.xy);
  const out = length(off).div(n.shorter());
  const swept = n.cloudsAt(
    vec2(
      atan(off.y, off.x)
        .div(Math.PI * 2)
        .mul(2)
        .add(out.mul(0.7))
        .sub(t.mul(0.35)),
      out.mul(0.8)
    )
  ).g;
  const pillars = [0.85, 0.6].map((spin, nth) => {
    const high = positionGeometry.y;
    const turn = atan(positionGeometry.z, positionGeometry.x);
    const reach = pow(high, float(1.35))
      .mul(110)
      .add(16 + nth * 9)
      .mul(scale);
    const middle = vec3(
      about.x.add(
        sin(t.mul(0.7))
          .mul(26)
          .add(sin(high.mul(3).add(t.mul(1.6))).mul(13))
          .mul(scale)
      ),
      spot.y.add(high.mul(WHIRL_HIGH_PX).mul(scale)),
      about.y.add(
        cos(t.mul(0.55))
          .mul(20)
          .add(cos(high.mul(3.4).add(t.mul(1.4))).mul(11))
          .mul(scale)
      )
    );
    const { x, y } = uv();
    const torn = n.cloudsAt(
      vec2(
        x.mul(2).sub(t.mul(spin)).add(y.mul(0.9)),
        y
          .mul(0.75)
          .sub(t.mul(0.12))
          .add(nth * 0.4)
      )
    ).g;
    const fine = n.cloudsAt(
      vec2(
        x
          .mul(4)
          .sub(t.mul(spin * 1.4))
          .add(y.mul(1.6)),
        y.mul(2)
      )
    ).b;
    return n.things(
      { as: 'each', count: 1 },
      {
        at: middle.add(vec3(cos(turn).mul(reach), 0, sin(turn).mul(reach))),
        colour: mix(n.colour('#8f8468'), n.colour('#f4eeda'), fine),
        opacity: smoothstep(0.38, 0.75, torn.mul(0.65).add(fine.mul(0.42)))
          .mul(smoothstep(0, 0.08, y))
          .mul(smoothstep(1, 0.62, y))
          .mul(0.62)
          .mul(n.strengthOfThing()),
      },
      { order: RISES_ORDER + 2 + nth },
      pillarShape(48, 14)
    );
  });
  const rise = fract(t.mul(0.2).mul(spot.w.mul(0.5).add(0.75)).add(spot.w.mul(9)));
  const round = n.own4.x
    .mul(Math.PI * 2)
    .add(t.mul(3.4))
    .add(rise.mul(5));
  const wide = pow(rise, float(1.3)).mul(118).add(26).mul(scale);
  const leaves = n.things(
    { as: 'each', count: 170 },
    {
      at: n.facing(
        vec3(
          about.x.add(cos(round).mul(wide)),
          spot.y.add(rise.mul(250).mul(scale)),
          about.y.add(sin(round).mul(wide))
        ),
        n.own4.y.mul(6).add(4),
        n.own4.y.mul(4).add(3)
      ),
      colour: select(n.told(n.own4.z).lessThan(0.5), n.colour('#7a8a3a'), n.colour('#b89a5c')),
      opacity: smoothstep(1, 0.6, n.outwards()).mul(n.told(smoothstep(0, 0.1, rise).mul(smoothstep(1, 0.75, rise)))),
    },
    { order: RISES_ORDER + 5 }
  );
  return [
    n.ground({
      colour: n.colour('#d8cfb4'),
      opacity: smoothstep(0.35, 0.8, swept)
        .mul(smoothstep(1, 0.5, out))
        .mul(smoothstep(0.02, 0.2, out))
        .mul(0.6)
        .mul(n.strength()),
    }),
    ...pillars,
    leaves,
  ];
}

import {
  type AreaNodes,
  type AreaPiece,
  RISES_ORDER,
  type SetPiece,
} from '@axe/infrastructure/table-3d/areas/area-nodes';
import { abs, clamp, float, max, mix, pow, sin, smoothstep, uv, vec2 } from 'three/tsl';

/** Draws tongues of flame standing on the ground, each torn by the noise running up it. */
function flames(n: AreaNodes, perCell: number, widthPx: number, highPx: number): SetPiece {
  const { spot, seconds: t } = n;
  const large = pow(n.apart(17.3), float(2.4)).mul(1.7).add(0.45);
  const high = sin(t.mul(spot.w.mul(3).add(3)).add(spot.w.mul(60)))
    .mul(0.12)
    .add(1)
    .mul(large)
    .mul(highPx);
  const own = n.told(spot.w);
  const x = uv().x.mul(2).sub(1);
  const y = uv().y;
  const slow = n.cloudsAt(vec2(uv().x.mul(0.22).add(own.mul(9)), y.mul(0.32).sub(t.mul(0.62)))).g;
  const fast = n.cloudsAt(vec2(uv().x.mul(0.5).add(own.mul(3)), y.mul(0.8).sub(t.mul(1.25)))).b;
  const bent = x.add(slow.sub(0.5).mul(y).mul(1.5));
  const half = pow(float(1).sub(y), float(0.75))
    .mul(pow(smoothstep(0, 0.3, y), float(0.5)))
    .mul(0.8);
  const body = smoothstep(0, 0.42, half.sub(abs(bent)).sub(fast.mul(y).mul(0.55)));
  const heat = body.mul(float(1.15).sub(y));
  const colour = mix(
    mix(n.colour('#b01c04'), n.colour('#ff6a10'), smoothstep(0.08, 0.42, heat)),
    n.colour('#ffd56a'),
    smoothstep(0.5, 0.95, heat)
  );
  return n.things(
    { as: 'strewn', perCell },
    {
      at: n.standing(spot.xyz, large.mul(widthPx), high),
      colour,
      opacity: body
        .mul(smoothstep(0, 0.14, y))
        .mul(0.62)
        .mul(n.strengthOfThing()),
    },
    { alight: true, glow: 0.8, order: RISES_ORDER + 4 }
  );
}

/** Burning ground: scorched and glowing in its cracks, with flames, black smoke and sparks. */
export function blaze(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const t = n.seconds;
  const wide = n.cloudsAt(at.div(160).add(vec2(0, t.mul(0.03)))).r;
  const fine = n.cloudsAt(at.div(70).sub(vec2(0, t.mul(0.05)))).g;
  const heat = smoothstep(0.42, 0.75, wide.mul(0.6).add(fine.mul(0.5)));
  const colour = mix(n.colour('#170a05'), n.colour('#ff7a1c'), heat);
  return [
    n.ground(
      { colour, light: colour.mul(heat), opacity: n.ragged().mul(0.88).mul(n.strength()) },
      { selfLit: true, glow: 0.7 }
    ),
    n.sheen({ colour: n.colour('#ff7a20'), opacity: n.thinning().mul(0.2) }, { alight: true }),
    n.puffs({
      setting: { as: 'strewn', perCell: 0.83 },
      colour: '#4a3a33',
      deep: '#120c0a',
      sizePx: 105,
      highPx: 230,
      lowPx: 70,
      rate: 0.17,
      opacity: 0.5,
      order: RISES_ORDER + 2,
    }),
    flames(n, 4.1, 50, 96),
    n.motes({
      setting: { as: 'strewn', perCell: 4.6 },
      sizePx: 8,
      highPx: 260,
      rate: 0.36,
      colours: ['#fff0a0', '#ff7a1c'],
      glow: 1.1,
      blink: 7,
      swayPx: 18,
    }),
  ];
}

/** Lava: a dark crust drifting on what glows beneath it, with sparks and a little smoke. */
export function lava(n: AreaNodes): AreaPiece[] {
  const at = n.place();
  const t = n.seconds;
  const swirl = n.cloudsAt(at.div(300).add(vec2(t.mul(0.008), t.mul(0.006)))).r;
  const wide = n.cloudsAt(at.div(230).add(vec2(swirl.mul(0.5).add(t.mul(0.01)), swirl.mul(0.3)))).r;
  const fine = n.cloudsAt(at.div(120).add(vec2(swirl.mul(-0.3), t.mul(0.012)))).g;
  const cracks = n.lineAt(wide, 0.5, 0.16).add(n.lineAt(fine, 0.5, 0.1).mul(0.55));
  const heat = clamp(cracks.add(smoothstep(0.62, 0.8, wide)), 0, 1).mul(
    sin(t.mul(1.1).add(swirl.mul(20)))
      .mul(0.12)
      .add(0.92)
  );
  const colour = mix(
    mix(n.colour('#1c0d0a'), n.colour('#c42a06'), smoothstep(0.12, 0.45, heat)),
    n.colour('#ffd060'),
    smoothstep(0.6, 1, heat)
  );
  return [
    n.ground(
      { colour, light: colour.mul(smoothstep(0.3, 0.8, heat)), opacity: n.ragged(0.06).mul(n.strength()) },
      { selfLit: true, glow: 0.9 }
    ),
    n.sheen({ colour: n.colour('#ff5a14'), opacity: n.thinning().mul(0.16) }, { alight: true }),
    n.motes({
      setting: { as: 'strewn', perCell: 3.6 },
      sizePx: 9,
      highPx: 170,
      rate: 0.28,
      colours: ['#fff0a0', '#ff6a1c'],
      glow: 1.1,
      blink: 6,
    }),
    n.puffs({
      setting: { as: 'strewn', perCell: 0.34 },
      colour: '#6b4a3e',
      deep: '#241613',
      sizePx: 90,
      highPx: 140,
      rate: 0.1,
      opacity: 0.32,
    }),
  ];
}

/** Vents: cracked ground with steam bursting up from a few mouths and hanging low about them. */
export function vent(n: AreaNodes): AreaPiece[] {
  const crack = n.lineAt(n.cloudsAt(n.place().div(150)).g, 0.5, 0.035);
  return [
    n.ground({
      colour: mix(n.colour('#3a3f42'), n.colour('#0c0e10'), crack),
      opacity: n.ragged().mul(max(crack, 0.28)).mul(n.strength()),
    }),
    n.puffs({
      setting: { as: 'clumps', perCell: 4.6, cellsPerClump: 13, reachPx: 14 },
      colour: '#ffffff',
      deep: '#a9b8c2',
      sizePx: 50,
      highPx: 260,
      lowPx: 0,
      grows: 1.9,
      rate: 0.55,
      opacity: 0.55,
    }),
    n.puffs({
      setting: { as: 'strewn', perCell: 0.58 },
      colour: '#e8f0f4',
      deep: '#9db0bb',
      sizePx: 100,
      highPx: 40,
      rate: 0.08,
      opacity: 0.22,
    }),
  ];
}

/** A smoke screen: grey smoke billowing low over the ground. */
export function smoke(n: AreaNodes): AreaPiece[] {
  return [
    n.ground({ colour: n.colour('#33363a'), opacity: n.thinning().mul(0.5).mul(n.strength()) }),
    n.puffs({
      setting: { as: 'strewn', perCell: 2.7 },
      colour: '#b3b7bc',
      deep: '#42464c',
      sizePx: 135,
      highPx: 120,
      lowPx: 16,
      grows: 0.8,
      rate: 0.09,
      leansPx: 30,
      opacity: 0.4,
    }),
  ];
}

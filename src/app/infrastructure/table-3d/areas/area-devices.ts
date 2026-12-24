import { type AreaNodes, type AreaPiece, RISES_ORDER } from '@axe/infrastructure/table-3d/areas/area-nodes';
import { spikeShape } from '@axe/infrastructure/table-3d/areas/area-shapes';
import type { Vec2 } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  clamp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  step,
  uv,
  vec3,
} from 'three/tsl';

/** How many holes a spiked floor has along a cell. */
const SPIKES_PER_CELL = 2;

/** Where a point of the ground is in its area, in cells from the area's own corner. */
function cellsIn(n: AreaNodes): Vec2 {
  return n.place().sub(n.about.xy).add(n.about.zw).div(n.cellPx);
}

/** A floor of light: its cells ruled in it and lit here and there, a line sweeping over it and frames floating up. */
export function hologram(n: AreaNodes): AreaPiece[] {
  const { spot, own4, seconds: t } = n;
  const cells = cellsIn(n);
  const at = fract(cells);
  const near = min(min(at.x, float(1).sub(at.x)), min(at.y, float(1).sub(at.y)));
  const line = smoothstep(0.045, 0.012, near);
  const fifths = min(abs(fract(cells.x.mul(5)).sub(0.5)), abs(fract(cells.y.mul(5)).sub(0.5)));
  const fine = smoothstep(0.03, 0, fifths).mul(0.16);
  const cell = floor(cells);
  const beat = t.mul(0.9);
  const lit = step(0.8, n.chance(cell.x.add(floor(beat).mod(997)), cell.y)).mul(
    sin(fract(beat).mul(Math.PI)).mul(0.34)
  );
  const down = cells.y.div(n.about.w.mul(2).div(n.cellPx));
  const sweep = n.lineAt(fract(down.sub(t.mul(0.22))), 0.5, 0.06).mul(0.6);
  const flicker = sin(t.mul(43)).mul(0.04).add(0.96);

  const stands = fract(t.mul(0.25).add(spot.w.mul(13)));
  const { x, y } = uv();
  const floats = fract(t.mul(0.12).add(spot.w.mul(13)));
  const frame = max(abs(x.sub(0.5)), abs(y.sub(0.5))).mul(2);
  return [
    n.sheet(
      3,
      {
        colour: mix(n.colour('#17b8ff'), n.colour('#d8fbff'), clamp(line.mul(0.5).add(sweep), 0, 1)),
        opacity: clamp(line.mul(0.85).add(fine).add(lit).add(sweep.mul(0.5)).add(0.1), 0, 1)
          .mul(flicker)
          .mul(n.strength()),
      },
      { alight: true, glow: 0.9 }
    ),
    n.things(
      { as: 'strewn', perCell: 1.45 },
      {
        at: n.standing(spot.xyz, 2.4, own4.y.mul(90).add(40)),
        colour: n.colour('#6fe0ff'),
        opacity: pow(float(1).sub(y), float(1.5))
          .mul(0.75)
          .mul(smoothstep(1, 0, abs(x.mul(2).sub(1))))
          .mul(n.told(sin(stands.mul(Math.PI)))),
      },
      { alight: true, glow: 0.7, order: RISES_ORDER + 5 }
    ),
    n.things(
      { as: 'strewn', perCell: 0.63 },
      {
        at: n.facing(spot.xyz.add(vec3(0, floats.mul(120).add(16), 0)), own4.y.mul(16).add(9)),
        colour: n.colour('#9deaff'),
        opacity: smoothstep(0.8, 0.88, frame)
          .add(0.12)
          .mul(n.told(sin(floats.mul(Math.PI)))),
      },
      { alight: true, glow: 0.5, order: RISES_ORDER + 6 }
    ),
  ];
}

/** A spiked floor: rusting plates full of holes, with steel spikes shooting up out of them and sinking back. */
export function spikes(n: AreaNodes): AreaPiece[] {
  const { spot, seconds: t } = n;
  const holes = cellsIn(n).mul(SPIKES_PER_CELL);
  const hole = smoothstep(0.3, 0.24, length(fract(holes).sub(0.5)));
  const plate = abs(fract(holes.div(3)).sub(0.5));
  const seam = smoothstep(0.045, 0, float(0.5).sub(max(plate.x, plate.y)));
  const rust = smoothstep(0.55, 0.85, n.cloudsAt(n.place().div(150)).g).mul(0.6);
  const beat = fract(t.mul(0.22));
  const out = smoothstep(0, 0.05, beat)
    .mul(smoothstep(0.75, 0.62, beat))
    .mul(0.62)
    .add(0.38);
  const high = spot.w.mul(4).add(33).mul(out);
  const lit = sin(
    uv()
      .x.mul(Math.PI * 2)
      .add(0.8)
  )
    .mul(0.5)
    .add(0.5);
  return [
    n.ground({
      colour: mix(mix(n.colour('#4c4f54'), n.colour('#7a5a44'), rust), n.colour('#0b0b0d'), max(hole, seam)),
      opacity: float(0.96).mul(n.strength()),
    }),
    n.things(
      { as: 'rows', perCell: SPIKES_PER_CELL * SPIKES_PER_CELL },
      {
        at: spot.xyz.add(vec3(positionGeometry.x.mul(5.4), positionGeometry.y.mul(high), positionGeometry.z.mul(5.4))),
        colour: mix(n.colour('#3d4046'), n.colour('#f2f6fa'), lit.mul(0.75).add(uv().y.mul(0.2))),
        opacity: float(1),
      },
      { solid: true, order: 0 },
      spikeShape(7)
    ),
  ];
}

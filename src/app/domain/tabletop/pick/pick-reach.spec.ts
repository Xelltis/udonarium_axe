import type { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import type { PickPrism } from '@axe/domain/tabletop/pick/pick-geometry';
import { pickFirst, type PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import { reachOfTargets } from '@axe/domain/tabletop/pick/pick-reach';
import { surfaceFrame } from '@axe/domain/tabletop/surface-space';

const box = (x: number, y: number, width: number, depth: number, base: number, top: number): PickPrism => ({
  kind: 'prism',
  outline: [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + depth },
    { x, y: y + depth },
  ],
  base,
  top,
});

const target = (id: string, ...shapes: PickTarget['shapes']): PickTarget => ({
  id,
  layer: 'terrain',
  order: 0,
  shapes,
});

/** A line cast up from a point, towards an eye looking down at so many degrees from straight above, from so far round. */
function upFrom(x: number, y: number, z: number, tilt: number, turn: number): TableRay {
  const [down, round] = [(tilt * Math.PI) / 180, (turn * Math.PI) / 180];
  return {
    origin: { x, y, z },
    direction: {
      x: Math.sin(down) * Math.sin(round),
      y: Math.sin(down) * Math.cos(round),
      z: Math.cos(down),
    },
    from: 1,
  };
}

const ids = (targets: readonly PickTarget[]) => targets.map(({ id }) => id);

describe('reachOfTargets', () => {
  it('leaves only what stands between a point and where the line from it is over the top of everything', () => {
    const near = target('near', box(0, 60, 50, 20, 0, 100));
    const past = target('past', box(0, 400, 50, 20, 0, 100));
    const aside = target('aside', box(200, 60, 50, 20, 0, 100));

    const blocks = reachOfTargets([near, past, aside]);

    expect(ids(blocks.along(upFrom(25, 25, 50, 55, 0)))).toEqual(['near']);
    expect(ids(blocks.along(upFrom(25, 25, 50, 90, 0)))).toEqual(['near', 'past']);
    expect(ids(blocks.along(upFrom(225, 70, 400, 55, 0)))).toEqual(['aside']);
  });

  it('passes over a block with nothing left of it, and never one whose shape has no reach of its own', () => {
    const away = target('away');
    const frame = surfaceFrame('floor', { widthPx: 1000, depthPx: 1000, wallHeightPx: 0 });
    const onBoard = target('on-board', { kind: 'on-face', frame, shape: box(900, 900, 50, 50, 0, 50) });

    expect(ids(reachOfTargets([away, onBoard]).along(upFrom(25, 25, 0, 55, 0)))).toEqual(['on-board']);
  });

  it('has a line meet first what it would among all of them', () => {
    const blocks: PickTarget[] = [];
    for (let i = 0; i < 160; i++) {
      const [x, y] = [(i * 137) % 1000, (i * 211) % 1000];
      const base = i % 5 === 0 ? 60 : 0;
      blocks.push(target(`${i}`, box(x, y, 20 + (i % 4) * 30, 20 + (i % 3) * 40, base, base + 30 + (i % 7) * 20)));
    }
    const reach = reachOfTargets(blocks);
    let met = 0;
    for (let i = 0; i < 400; i++) {
      const ray = upFrom((i * 53) % 1000, (i * 97) % 1000, (i * 13) % 120, (i * 29) % 90, i * 37);

      const first = pickFirst(blocks, ray);

      expect(pickFirst(reach.along(ray), ray)?.target.id).toBe(first?.target.id);
      if (first) met++;
    }
    expect(met).toBeGreaterThan(100);
  });
});

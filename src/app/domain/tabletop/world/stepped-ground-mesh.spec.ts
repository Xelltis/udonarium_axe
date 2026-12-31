import { GridType } from '@axe/domain/tabletop/game-table';
import { type GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import type { GroundTread } from '@axe/domain/tabletop/ground/ground-treads';
import { layTreads, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import { boardShapeOf } from '@axe/domain/tabletop/world/board-shape';
import {
  steppedGroundMesh,
  steppedGroundPlan,
  type SteppedMesh,
  type StepTop,
} from '@axe/domain/tabletop/world/stepped-ground-mesh';

const BOX = { x: 0, y: 0, width: 400, height: 400 };

function* placesIn(x0: number, y0: number, x1: number, y1: number): Generator<TreadPlace> {
  for (let b = y0 * 4; b < y1 * 4; b++) for (let a = x0 * 4; a < x1 * 4; a++) yield [a, b];
}

const rock = (height: number, dressed = false): GroundTread => ({ height, face: 'rock', dressed });
const meshOf = (
  places: Iterable<TreadPlace>,
  treadAt: (a: number, b: number) => GroundTread,
  hexes: SteppedMesh | null | readonly (readonly { x: number; y: number }[])[] = null
) => steppedGroundMesh(hexes as never, BOX, groundSurfaceOf(layTreads([], places, treadAt)), 50);

/** How large the triangles of a mesh are together, seen from the way given, in square cells; those looking the other way count against them. */
function areaOf(points: Float32Array, triangles: Uint32Array, way: readonly [number, number, number]): number {
  let sum = 0;
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const from = triangles[at + k] * 3;
      return [points[from], points[from + 1], points[from + 2]];
    });
    const [u, v] = [b.map((value, k) => value - a[k]), c.map((value, k) => value - a[k])];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    sum += (cross[0] * way[0] + cross[1] * way[1] + cross[2] * way[2]) / 2;
  }
  return Math.round((sum / 2500) * 1000) / 1000;
}

describe('steppedGroundMesh()', () => {
  it('covers the board once over with tops, and drops sheer on every side of a terrace, its faces looking out', () => {
    const mesh = meshOf(placesIn(2, 2, 5, 4), () => rock(1.5));
    expect(Math.abs(areaOf(mesh.points, mesh.triangles, [0, 0, 1]))).toBe(64);
    expect(mesh.bare).toEqual(mesh.triangles);

    const [face] = mesh.faces;
    // Down the screen is the way y runs, which turns the hand the triangles are wound by about.
    expect(areaOf(face.points, face.triangles, [0, 0, 1])).toBe(0);
    const facing = (x: number, y: number) => {
      let sum = 0;
      for (let at = 0; at < face.normals.length; at += 3)
        if (face.normals[at] === x && face.normals[at + 1] === y) sum++;
      return sum;
    };
    expect([facing(1, 0), facing(-1, 0), facing(0, 1), facing(0, -1)].every((count) => count > 0)).toBe(true);
    const heights = face.points.filter((_, at) => at % 3 === 2);
    expect([Math.min(...heights), Math.max(...heights)]).toEqual([0, 75]);
  });

  it('winds each face to be seen from the side it looks to', () => {
    const [face] = meshOf(placesIn(2, 2, 5, 4), () => rock(1)).faces;
    for (let at = 0; at < face.triangles.length; at += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const from = face.triangles[at + k] * 3;
        // As the scene has it: across, up, and toward the reader.
        return [face.points[from], face.points[from + 2], face.points[from + 1]];
      });
      const [u, v] = [b.map((value, k) => value - a[k]), c.map((value, k) => value - a[k])];
      const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const normal = [0, 2, 1].map((k) => face.normals[face.triangles[at] * 3 + k]);
      expect(cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2]).toBeGreaterThan(0);
    }
  });

  it('draws the treads of a stair in its own stuff, and leaves them out of what wears the picture of the board', () => {
    const mesh = meshOf(placesIn(2, 2, 3, 4), (_, b) => rock((16 - b) / 8, true));
    expect(Math.abs(areaOf(mesh.points, mesh.triangles, [0, 0, 1]))).toBe(64);
    expect(Math.abs(areaOf(mesh.points, mesh.bare, [0, 0, 1]))).toBe(62);
    const [face] = mesh.faces;
    let tops = 0;
    for (let at = 2; at < face.normals.length; at += 3) if (face.normals[at] === 1) tops++;
    expect(tops).toBe(32 * 4);
  });

  it('lies as one sheet over a slope, with a drop on either side that rises with it and none at its foot or its head', () => {
    const chunks = layTreads([], placesIn(4, 0, 8, 8), () => rock(2));
    const ramp = layTreads(chunks, placesIn(0, 2, 4, 4), (a) => ({ ...rock((a + 0.5) / 8), sloped: true }));
    const mesh = steppedGroundMesh(null, BOX, groundSurfaceOf(ramp), 50);
    expect(Math.abs(areaOf(mesh.points, mesh.triangles, [0, 0, 1]))).toBe(64);
    expect(mesh.edges.filter(({ from, to }) => from.x < 200 && to.x < 200 && from.y !== to.y)).toEqual([]);
    const sides = mesh.edges.filter(({ from, to }) => from.y === to.y && from.y > 0 && from.y < 400 && from.x < 200);
    expect(new Set(sides.map(({ from }) => from.y))).toEqual(new Set([100, 200]));
    expect(sides.every(({ from, to, top }) => Math.abs(top - Math.max(from.x, to.x) / 100) < 0.02)).toBe(true);
    // Across the way to the terrace nothing drops where the slope comes up to it.
    const head = mesh.edges.filter(({ from, to }) => from.x === 200 && to.x === 200);
    expect(head.some(({ from, to }) => Math.min(from.y, to.y) >= 100 && Math.max(from.y, to.y) <= 200)).toBe(false);
    const leaning = mesh.normals.filter((value, at) => at % 3 === 2 && value > 0.8 && value < 0.95);
    expect(leaning.length).toBeGreaterThan(100);
  });

  it('drops into a pit from the ground round it, in the stuff of the pit', () => {
    const mesh = meshOf(placesIn(2, 2, 4, 4), () => ({ height: -1, face: 'earth', dressed: false }));
    expect(mesh.faces.map(({ face }) => face)).toEqual(['earth']);
    const heights = mesh.faces[0].points.filter((_, at) => at % 3 === 2);
    expect([Math.min(...heights), Math.max(...heights)]).toEqual([-50, 0]);
  });

  it('is darker at the foot of a drop than away from it, and as light as ever on top', () => {
    const mesh = meshOf(placesIn(4, 0, 8, 8), () => rock(2));
    const shadeAt = (x: number, height: number) => {
      const found: number[] = [];
      mesh.shade.forEach((shade, at) => {
        if (mesh.points[at * 3] === x && mesh.points[at * 3 + 1] === 100 && mesh.points[at * 3 + 2] === height)
          found.push(shade);
      });
      return Math.min(...found);
    };
    expect(shadeAt(200, 0)).toBeLessThan(0.7);
    expect(shadeAt(100, 0)).toBe(1);
    expect(shadeAt(250, 100)).toBe(1);
  });

  it('cuts across the notches of an edge that runs aslant, and leaves the corners of a terrace squared off', () => {
    const slant: TreadPlace[] = [];
    for (let b = 0; b < 16; b++) for (let a = 0; a < 16 - b; a++) slant.push([a, b]);
    const normals = (mesh: SteppedMesh) => {
      const seen = new Set<string>();
      const { normals: all } = mesh.faces[0];
      for (let at = 0; at < all.length; at += 3)
        seen.add([all[at], all[at + 1]].map((value) => Math.round(value * 10) / 10).join());
      return seen;
    };
    expect(normals(meshOf(slant, () => rock(1)))).toContain('0.7,0.7');
    expect([...normals(meshOf(placesIn(2, 2, 4, 4), () => rock(1)))].sort()).toEqual(['-1,0', '0,-1', '0,1', '1,0']);
    const cut = meshOf(slant, () => rock(1));
    expect(Math.abs(areaOf(cut.points, cut.triangles, [0, 0, 1]))).toBe(64);
  });

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'drops along the sides of the cells on a board of hexes, whole cells lying whole, on grid %s',
    (gridType) => {
      const { hexes, box } = boardShapeOf(6, 6, 50, gridType);
      const raised = hexes![14];
      const middle = {
        x: raised.reduce((sum, { x }) => sum + x, 0) / 6,
        y: raised.reduce((sum, { y }) => sum + y, 0) / 6,
      };
      const places: TreadPlace[] = [];
      const within = (x: number, y: number) =>
        hexes!.reduce(
          (best, hex) => {
            const at = { x: hex.reduce((sum, p) => sum + p.x, 0) / 6, y: hex.reduce((sum, p) => sum + p.y, 0) / 6 };
            const far = Math.hypot(at.x - x, at.y - y);
            return far < best.far ? { far, hex } : best;
          },
          { far: Infinity, hex: hexes![0] }
        ).hex === raised;
      for (let b = 0; b < 40; b++)
        for (let a = 0; a < 40; a++) if (within((a + 0.5) * 12.5, (b + 0.5) * 12.5)) places.push([a, b]);
      const ground = groundSurfaceOf(layTreads([], places, () => rock(1)));
      const mesh = steppedGroundMesh(hexes, box, ground, 50);
      const { points, normals } = mesh.faces[0];
      const feet = new Set<string>();
      for (let at = 0; at < points.length; at += 3) {
        const far = Math.hypot(points[at] - middle.x, points[at + 1] - middle.y);
        expect(far).toBeLessThan(36);
        feet.add([normals[at], normals[at + 1]].map((value) => Math.round(value * 10)).join());
      }
      expect(feet.size).toBe(6);
    }
  );

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'runs on level from one cell of hexes to the next, and drops into a pit of them all round it, on grid %s',
    (gridType) => {
      const { hexes, box } = boardShapeOf(6, 6, 50, gridType);
      const all = [...placesIn(0, 0, 8, 8)];
      const level = steppedGroundMesh(hexes, box, groundSurfaceOf(layTreads([], all, () => rock(1))), 50);
      const middles = hexes!.map((hex) => ({
        x: hex.reduce((sum, { x }) => sum + x, 0) / 6,
        y: hex.reduce((sum, { y }) => sum + y, 0) / 6,
      }));
      const isBetween = ({ from, to }: SteppedMesh['edges'][number]) => {
        const [x, y] = [(from.x + to.x) / 2, (from.y + to.y) / 2];
        return middles.filter((at) => Math.hypot(at.x - x, at.y - y) < 32).length > 1;
      };
      expect(level.edges.length).toBeGreaterThan(20);
      expect(level.edges.filter(isBetween)).toEqual([]);

      const nearest = (x: number, y: number) =>
        middles.reduce((best, at, k) => {
          const far = Math.hypot(at.x - x, at.y - y);
          return far < Math.hypot(middles[best].x - x, middles[best].y - y) ? k : best;
        }, 0);
      const pit = all.filter(([a, b]) => nearest((a + 0.5) * 12.5, (b + 0.5) * 12.5) === 14);
      const dug = steppedGroundMesh(hexes, box, groundSurfaceOf(layTreads([], pit, () => rock(-1))), 50);
      const round = dug.edges.reduce((sum, { from, to }) => sum + Math.hypot(to.x - from.x, to.y - from.y), 0);
      expect(round / 6).toBeGreaterThan(28);
      expect(round / 6).toBeLessThan(31);
    }
  );

  it('lays a cell of hexes whole where nothing is levelled in it or by it, and tread by tread where the ground rises there', () => {
    const { hexes, box } = boardShapeOf(20, 20, 50, GridType.HEX_VERTICAL);
    const pointsOver = (ground: GroundSurface) => steppedGroundMesh(hexes, box, ground, 50).points.length / 3;
    const terrace = layTreads([], placesIn(3, 3, 5, 5), () => rock(1));
    const flat = pointsOver(groundSurfaceOf(terrace));
    expect(flat).toBeLessThan(hexes!.length * 12);

    const { heights } = terrace[0];
    const hilly = heights.map((height, at) => (at % 32 > 20 && at > 640 ? 1 : height));
    const hill = groundSurfaceOf([{ ...terrace[0], heights: hilly }]);
    expect(pointsOver(hill)).toBeGreaterThan(flat + 1000);
    const { points } = steppedGroundMesh(hexes, box, hill, 50);
    for (let at = 0; at < points.length; at += 300) {
      const [x, y, z] = points.slice(at, at + 3);
      if (!hill.treads!.at(Math.floor(x / 12.5), Math.floor(y / 12.5)) && z > 0 && x > 600) {
        expect(z).toBeCloseTo(hill.heightAt(x / 50, y / 50) * 50, 2);
      }
    }
  });

  describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])(
    'laid again as a hand shapes it, on a grid of kind %s',
    (type) => {
      const { hexes, box } = boardShapeOf(20, 20, 50, type);
      const drawn = [
        layTreads([], placesIn(3, 3, 9, 6), () => rock(1)),
        layTreads([], placesIn(3, 3, 12, 11), () => rock(1)),
        layTreads([], placesIn(3, 3, 12, 11), (a) => (a > 40 ? rock(1 - (a - 40) / 8, true) : rock(1))),
        layTreads([], placesIn(3, 3, 9, 6), () => rock(1)),
        layTreads([], placesIn(14, 14, 17, 17), () => rock(-1)),
        layTreads([], placesIn(3, 3, 12, 11), (at) => ({ ...rock(1), face: at < 30 ? 'rock' : 'earth' })),
      ];

      it('comes out just as laid afresh, however much of what was there before it is made of', () => {
        for (const chunks of drawn) {
          const ground = groundSurfaceOf(chunks);
          const again = steppedGroundMesh(hexes, box, ground, 50);
          const afresh = steppedGroundMesh(hexes, box, { ...ground, shapeTold: undefined }, 50);
          expect(again).toEqual(afresh);
          expect(Math.max(...again.triangles)).toBeLessThan(again.points.length / 3);
        }
      });

      it('is drawn from above by the very tops and drops it stands on the table with, the tops alike laid as one', () => {
        /** How much of the board the tops of each look cover. */
        const covered = (tops: readonly StepTop[]) => {
          const areas = new Map<string, number>();
          for (const { corners, height, face, dressed, sloped } of tops) {
            const twice = corners.reduce((sum, { x, y }, at) => {
              const next = corners[(at + 1) % corners.length];
              return sum + x * next.y - next.x * y;
            }, 0);
            const look = `${height}|${face}|${dressed}|${sloped}`;
            areas.set(look, (areas.get(look) ?? 0) + Math.abs(twice) / 2);
          }
          return [...areas].sort(([a], [b]) => (a < b ? -1 : 1)).map(([look, area]) => [look, Math.round(area)]);
        };
        for (const chunks of drawn) {
          const ground = groundSurfaceOf(chunks);
          const mesh = steppedGroundMesh(hexes, box, ground, 50);
          const plan = steppedGroundPlan(hexes, box, ground, 50);
          expect(plan.edges).toEqual(mesh.edges);
          expect(covered(plan.tops)).toEqual(covered(mesh.tops));
          expect(plan.tops.length).toBeLessThanOrEqual(mesh.tops.length * (hexes ? 1 : 0.6));
        }
      });

      it('works out no more of it than where the ground was shaped otherwise', () => {
        const read = (chunks: (typeof drawn)[number]) => {
          const ground = groundSurfaceOf(chunks);
          const at = vi.fn(ground.treads!.at);
          steppedGroundMesh(hexes, box, { ...ground, treads: { ...ground.treads!, at } }, 50);
          return at.mock.calls.length;
        };
        const chunks = layTreads([], placesIn(2, 2, 19, 19), () => rock(0.75));
        const first = read(chunks);
        const corner = [...chunks, ...layTreads(chunks, placesIn(1, 1, 2, 2), () => rock(2))];
        expect(read(corner)).toBeLessThan(first * 0.6);
        expect(read(chunks)).toBe(0);
      });
    }
  );
});

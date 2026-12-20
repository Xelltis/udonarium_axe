import { clamp } from '@axe/core/util/clamp';
import type { BalloonShape } from '@axe/domain/chat/balloon-shape';
import {
  aroundBox,
  BalloonPath,
  BalloonPen,
  between,
  distance,
  edgeOf,
  type EdgePoint,
  outOf,
  type Point,
} from '@axe/ui/balloon/balloon-pen';
import type { BalloonBox, BalloonOutline } from '@axe/ui/balloon/balloon-types';

/**
 * The outline of a balloon of a shape, worked out from the size of its box and of its letters, so that a
 * balloon is drawn round two letters and round forty with spikes, bumps and waves of the same size.
 *
 * The more there is in the box, the closer the edge keeps to it. What is uneven about a shape is
 * uneven the same way each time for one `seed`, so a balloon drawn again is the balloon it was. A
 * `ground`, as `#rrggbb`, fills the body the words stand on in place of the shape's own, and leaves its
 * edge and what it is decked with as they are.
 */
export function balloonOutline(shape: BalloonShape, box: BalloonBox, seed: number, ground = ''): BalloonOutline {
  const pen = new BalloonPen(box, seed, ground);
  DRAWN[shape](pen);
  return pen.outline();
}

const WHITE = '#fff';

/** What a spiked edge is made of, in letters: how far apart the spikes are, how long, and the one pointing down. */
interface Spikes {
  readonly squared: number;
  readonly apart: number;
  readonly least: number;
  readonly length: readonly [number, number];
  readonly tail: number;
  /** How far the sides of a spike bow in, from none to all the way. */
  readonly bowed: number;
}

/** An edge of spikes all round the box, the one under its middle drawn out into the tail. */
function spiked(pen: BalloonPen, spikes: Spikes, path = new BalloonPath()): BalloonPath {
  const { u } = pen;
  const count = aroundBox(pen, spikes.squared, spikes.apart, spikes.least) * 2;
  const edge = edgeOf(pen.w, pen.h, spikes.squared, count);
  const [shortest, longest] = spikes.length;
  const tail = spikeNearest(edge, pen.tailAt);
  for (let i = 0; i < count; i += 2) {
    const tip: Point =
      i === tail
        ? [edge[i].x - 0.25 * u, edge[i].y + spikes.tail * u]
        : outOf(edge[i], (shortest + pen.roll() * (longest - shortest)) * u);
    const into = outOf(edge[(i - 1 + count) % count], 0);
    const onto = outOf(edge[i + 1], (pen.roll() - 0.5) * 0.2 * u);
    if (i === 0) path.move(into);
    if (spikes.bowed > 0) {
      const bowed = (end: Point): Point => {
        const [x, y] = between(tip, end);
        return [x + (edge[i].x - x) * spikes.bowed, y + (edge[i].y - y) * spikes.bowed];
      };
      path.bend(bowed(into), tip).bend(bowed(onto), onto);
    } else {
      path.line(tip).line(onto);
    }
  }
  return path.close();
}

/** Which spike along the foot of an edge, every other point of it, stands nearest to so far off its middle. */
function spikeNearest(edge: readonly EdgePoint[], across: number): number {
  let nearest = 0;
  for (let i = 0; i < edge.length; i += 2) {
    if (edge[i].outY > 0.5 && Math.abs(edge[i].x - across) < Math.abs(edge[nearest].x - across)) nearest = i;
  }
  return nearest;
}

/** How high a bump is at most for how wide it is. */
const BUMP_HIGH = 0.4;

/** An edge of round bumps, as a cloud's. */
function bumped(pen: BalloonPen, squared: number, apart: number): BalloonPath {
  const count = aroundBox(pen, squared, apart, 8);
  const edge = edgeOf(pen.w, pen.h, squared, count);
  const path = new BalloonPath().move([edge[0].x, edge[0].y]);
  for (let i = 0; i < count; i++) {
    const [from, to] = [edge[i], edge[(i + 1) % count]];
    const wide = distance([from.x, from.y], [to.x, to.y]);
    const [midX, midY] = between([from.x, from.y], [to.x, to.y]);
    path
      .arc(wide * (0.52 + pen.roll() * 0.08), [to.x, to.y])
      .reaching([midX + from.outX * wide * BUMP_HIGH, midY + from.outY * wide * BUMP_HIGH]);
  }
  return path.close();
}

/** An edge that waves in and out, evenly or as a hand that shakes draws one. */
function waved(pen: BalloonPen, squared: number, apart: number, high: number, even: boolean): BalloonPath {
  const count = aroundBox(pen, squared, apart, 8) * 2;
  const crests = edgeOf(pen.w, pen.h, squared, count).map((point, i) =>
    outOf(point, (i % 2 === 0 ? 1 : -1) * high * pen.u * (even ? 1 : 0.5 + pen.roll()))
  );
  const path = new BalloonPath().move(between(crests[count - 1], crests[0]));
  crests.forEach((crest, i) => path.bend(crest, between(crest, crests[(i + 1) % count])));
  return path.close();
}

/** A box with its corners rounded off. */
function rounds(width: number, height: number, corner: number): BalloonPath {
  const [x, y, r] = [width / 2, height / 2, Math.min(corner, height / 2, width / 2)];
  return new BalloonPath()
    .move([-x + r, -y])
    .line([x - r, -y])
    .arc(r, [x, -y + r])
    .line([x, y - r])
    .arc(r, [x - r, y])
    .line([-x + r, y])
    .arc(r, [-x, y - r])
    .line([-x, -y + r])
    .arc(r, [-x + r, -y])
    .close();
}

/** A box with its corners cut off. */
function cutBox(width: number, height: number, corner: number): BalloonPath {
  const [x, y, r] = [width / 2, height / 2, corner];
  return new BalloonPath()
    .move([-x + r, -y])
    .line([x - r, -y])
    .line([x, -y + r])
    .line([x, y - r])
    .line([x - r, y])
    .line([-x + r, y])
    .line([-x, y - r])
    .line([-x, -y + r])
    .close();
}

/** A disc. */
function disc(u: number, x: number, y: number, radius: number): BalloonPath {
  const r = radius * u;
  return new BalloonPath()
    .move([x - r, y])
    .arc(r, [x + r, y])
    .arc(r, [x - r, y])
    .reaching([x, y - r])
    .reaching([x, y + r])
    .close();
}

/**
 * A tail pointing down and a little to the left, `long` letters from where it grows out, `wide` at either side
 * there: from the foot of the box, or from `foot` px under the middle.
 */
function tailOf(pen: BalloonPen, long: number, wide: number, foot = pen.foot): BalloonPath {
  const { u, tailAt: x } = pen;
  return new BalloonPath()
    .move([x - wide * u, foot - 0.2 * u])
    .bend([x - 0.1 * u, foot + 0.35 * u], [x - 0.35 * u, foot + long * u])
    .bend([x + 0.45 * u, foot + 0.5 * u], [x + wide * u, foot - 0.2 * u])
    .close();
}

/** A heart, `size` px across its middle, about a point. */
function heart(x: number, y: number, size: number): BalloonPath {
  const at = (across: number, down: number): Point => [x + size * across, y + size * down];
  return new BalloonPath()
    .move(at(0, 0.9))
    .curve(at(-1.5, -0.1), at(-0.7, -1.1), at(0, -0.3))
    .curve(at(0.7, -1.1), at(1.5, -0.1), at(0, 0.9))
    .close();
}

/** A note of music, `size` px high, about a point. */
function musicNote(x: number, y: number, size: number): BalloonPath {
  const tilt = (10 * Math.PI) / 180;
  const at = (across: number, down: number): Point => [
    x + size * (across * Math.cos(tilt) - down * Math.sin(tilt)),
    y + size * (across * Math.sin(tilt) + down * Math.cos(tilt)),
  ];
  return new BalloonPath()
    .move(at(0.1, -0.8))
    .line(at(0.24, -0.8))
    .curve(at(0.3, -0.45), at(0.75, -0.4), at(0.6, 0.1))
    .curve(at(0.6, -0.2), at(0.35, -0.25), at(0.24, -0.3))
    .line(at(0.24, 0.5))
    .curve(at(0.2, 0.76), at(-0.4, 0.86), at(-0.42, 0.58))
    .curve(at(-0.4, 0.3), at(-0.1, 0.22), at(0.1, 0.33))
    .close();
}

/** How each shape is drawn. */
const DRAWN: Readonly<Record<BalloonShape, (pen: BalloonPen) => void>> = {
  normal(pen) {
    pen.drawJoined(rounds(pen.w, pen.h, 0.85 * pen.u), tailOf(pen, 0.9, 0.5), pen.body(WHITE), '#333', 0.1);
  },

  shout(pen) {
    const spikes = { squared: pen.squared(3.2), apart: 1.75, least: 7, bowed: 0 };
    pen.draw(spiked(pen, { ...spikes, length: [0.6, 1.15], tail: 1.9 }), pen.body(WHITE), '#1c1c22', 0.13);
  },

  scream(pen) {
    const isTall = pen.h > 4 * pen.u;
    const spikes = { squared: pen.squared(2.7), apart: 2.1, least: 7, bowed: 0.45 };
    const reach = { length: [1.1, isTall ? 1.9 : 2.6], tail: isTall ? 2.6 : 3.2 } as const;
    const seed = Math.floor(pen.roll() * 4294967296);
    const drawn = (path: BalloonPath) => spiked(pen.reseeded(seed), { ...spikes, ...reach }, path);
    pen.draw(drawn(new BalloonPath(-3, 1.07)), '#d4192b');
    pen.draw(drawn(new BalloonPath()), pen.body(WHITE), '#111', 0.2);
  },

  flash(pen) {
    const { u } = pen;
    const squared = pen.squared(2.5);
    const edge = edgeOf(pen.w, pen.h, squared, aroundBox(pen, squared, 0.2, 40));
    const inside = new BalloonPath();
    const rays = new BalloonPath();
    edge.forEach((point, i) => {
      const next = edge[(i + 1) % edge.length];
      const [baseX, baseY] = outOf(point, 0.12 * u * pen.roll());
      const long = (0.55 + pen.roll() * 1.15) * u;
      const [wideX, wideY] = [(next.x - point.x) * 0.34, (next.y - point.y) * 0.34];
      rays
        .move([baseX - wideX, baseY - wideY])
        .line(outOf(point, long))
        .line([baseX + wideX, baseY + wideY])
        .close();
      const within = outOf(point, long * 0.75);
      if (i === 0) inside.move(within);
      else inside.line(within);
    });
    pen.draw(inside.close(), pen.body(WHITE));
    pen.draw(rays, '#15151b');
  },

  ask(pen) {
    const { u, foot, tailAt: x } = pen;
    const turned = () => new BalloonPath(-2);
    const body = turned();
    edgeOf(pen.w, pen.h, pen.squared(2.35), 72).forEach((point, i) =>
      i === 0 ? body.move([point.x, point.y]) : body.line([point.x, point.y])
    );
    const tail = turned()
      .move([x - 0.2 * u, foot])
      .curve([x + 0.5 * u, foot + u], [x - 0.4 * u, foot + 1.35 * u], [x - 0.7 * u, foot + 1.5 * u])
      .curve([x + 0.7 * u, foot + 1.5 * u], [x + 1.1 * u, foot + 0.7 * u], [x + 0.8 * u, foot])
      .close();
    pen.drawJoined(body.close(), tail, pen.body(WHITE), '#2d5f9e', 0.12);
  },

  falter(pen) {
    pen.drawJoined(
      waved(pen, 5, 1.15, 0.1, false),
      tailOf(pen, 0.75, 0.28, edgeFoot(pen, 5)),
      pen.body('#f7f8fb'),
      '#5a6378',
      0.08
    );
  },

  whisper(pen) {
    const { u, foot, tailAt: x } = pen;
    pen.draw(rounds(pen.w, pen.h, 0.95 * u), pen.body('#fffffff0'), '#64708a', 0.1, [0.42, 0.3]);
    const breath = new BalloonPath().move([x - 0.35 * u, foot + 0.25 * u]).line([x - 0.15 * u, foot + 0.95 * u]);
    pen.draw(breath, 'none', '#64708a', 0.1);
  },

  thought(pen) {
    const { u } = pen;
    pen.draw(bumped(pen, pen.squared(2.8), 2.3), pen.body(WHITE), '#3c4456', 0.1);
    const { drawnFoot, tailAt: x } = pen;
    pen.draw(disc(u, x - 0.5 * u, drawnFoot + 0.45 * u, 0.42), pen.body(WHITE), '#3c4456', 0.1);
    pen.draw(disc(u, x - 0.1 * u, drawnFoot + 1.25 * u, 0.23), pen.body(WHITE), '#3c4456', 0.1);
  },

  melody(pen) {
    const { u, w, foot } = pen;
    const squared = pen.squared(3.2);
    const body = waved(pen, squared, 1.9, 0.2, true);
    pen.drawJoined(body, tailOf(pen, 1.1, 0.5, edgeFoot(pen, squared)), pen.body('#fff6cf'), '#b8730a', 0.12);
    for (const [x, y, size] of [
      [w / 2 + 0.5 * u, -foot - 0.5 * u, 1.05],
      [-w / 2 - 0.7 * u, foot * 0.1, 0.8],
    ]) {
      pen.draw(musicNote(x, y, size * u), WHITE, WHITE, 0.24);
      pen.draw(musicNote(x, y, size * u), '#b8730a');
    }
  },

  love(pen) {
    const { u, w, foot } = pen;
    pen.draw(bumped(pen, pen.squared(3), 1.7), pen.body('#ffeaf2'), '#d8437a', 0.11);
    const { drawnFoot, tailAt: x } = pen;
    pen.draw(heart(x - 0.35 * u, drawnFoot + 0.55 * u, 0.42 * u), '#e8558c');
    pen.draw(heart(x + 0.05 * u, drawnFoot + 1.3 * u, 0.26 * u), '#e8558c');
    pen.draw(heart(w / 2 + 0.45 * u, -foot - 0.35 * u, 0.72 * u), '#e8558c', WHITE, 0.1);
  },

  dread(pen) {
    const { u } = pen;
    const [x, y] = [pen.w / 2 + 0.15 * u, pen.foot + 0.05 * u];
    const ragged = (most: number) => (pen.roll() - 0.5) * most * u;
    const start: Point = [-x, -y + 0.6 * u];
    const path = new BalloonPath().move(start);
    const humps = Math.max(4, Math.round((2 * x) / (1.6 * u)));
    for (let i = 0; i <= humps; i++) {
      path.bend(
        [-x + ((i - 0.5) * 2 * x) / humps, -y - 0.35 * u + ragged(0.5)],
        [-x + (i * 2 * x) / humps + ragged(0.2), -y + (i % 2 === 0 ? -0.1 : 0.15) * u]
      );
    }
    path.bend([x + 0.5 * u, 0], [x, y]);
    const drops = Math.max(4, Math.round((2 * x) / (1.25 * u)));
    const apart = (2 * x) / drops;
    const neck = apart * 0.24;
    const longest = clamp(Math.round((x - pen.tailAt) / apart - 0.5), 0, drops - 1);
    for (let i = 0; i < drops; i++) {
      const [from, to] = [x - i * apart, x - (i + 1) * apart];
      const middle = (from + to) / 2;
      const long = (i === longest ? 2.2 : 0.4 + pen.roll() * 0.95) * u;
      path
        .curve([from - neck, y], [middle + neck, y + long * 0.3], [middle + neck * 0.8, y + long * 0.75])
        .curve(
          [middle + neck * 0.9, y + long * 1.1],
          [middle - neck * 0.9, y + long * 1.1],
          [middle - neck * 0.8, y + long * 0.75]
        )
        .curve([middle - neck, y + long * 0.3], [to + neck, y], [to, y]);
    }
    pen.draw(path.bend([-x - 0.5 * u, 0], start).close(), pen.body('#1b1322'), '#b79bd6', 0.1);
  },

  device(pen) {
    const { u, foot, tailAt } = pen;
    const [w, h] = [pen.w + 0.5 * u, pen.h + 0.5 * u];
    const spark = new BalloonPath();
    const bolt: readonly Point[] = [
      [-0.2, 0.2],
      [0.5, 0.95],
      [-0.05, 0.95],
      [-0.5, 2],
      [-0.55, 1.2],
      [-0.9, 1.2],
      [-0.8, 0.2],
    ];
    bolt.forEach(([x, y], i) => {
      const point: Point = [tailAt + x * u, foot + y * u];
      if (i === 0) spark.move(point);
      else spark.line(point);
    });
    pen.drawJoined(cutBox(w, h, 0.85 * u), spark.close(), pen.body('#e9fbff'), '#0c5f74', 0.13);
    pen.draw(cutBox(pen.w - 0.06 * u, pen.h - 0.06 * u, 0.6 * u), 'none', '#0c5f7499', 0.05);
  },
};

/** How far under the middle of the box the foot of an edge round it is, a little up into it, in px. */
function edgeFoot(pen: BalloonPen, squared: number): number {
  return pen.foot * (1 + (Math.pow(2, 1 / squared) - 1) * 0.8);
}

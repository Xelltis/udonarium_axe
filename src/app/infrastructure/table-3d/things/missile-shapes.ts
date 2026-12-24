import {
  ENAMEL,
  type Flat,
  IRON,
  type Paint,
  type Place,
  ThingKit,
} from '@axe/infrastructure/table-3d/things/thing-kit';

/*
 * The missiles effects fire, solid as the weapons thrown are: a slim one that flies in swarms, a
 * winged one that hunts its target down, and a great rocket that comes down out of the sky. Each lies
 * along x a length of one, its motor at the butt and its nose at the tip, wider for its length than
 * such a thing is made, to be told for what it is at the size of a piece on the table.
 */

const X: Place = [1, 0, 0];
const HULL: Paint = { color: '#eef1f5', metal: 0.2 };
const PLATING: Paint = { color: '#a3adb9', metal: 0.45 };
const SEAM: Paint = { color: '#3d444d', metal: 0.3 };
const GLASS: Paint = { color: '#1b2530', metal: 1 };
const SOOT: Paint = { color: '#131417' };
/** How many sides a hull is turned with. */
const SIDES = 18;

/** A fin standing out of a hull, flat and square at its edges: its outline by how far along x and how far out from it, turned about x. */
function fin(kit: ThingKit, outline: readonly Flat[], turn: number, thick: number, paint: Paint, edge = paint): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const wound = outline.reduce((sum, [x, r], at) => {
    const [nx, nr] = outline[(at + 1) % outline.length];
    return sum + x * nr - nx * r;
  }, 0);
  const round = wound < 0 ? [...outline].reverse() : outline;
  const at = ([x, r]: Flat, off: number): Place => [x, c * r - s * off, s * r + c * off];
  const half = thick / 2;
  kit.face(
    round.map((corner) => at(corner, half)),
    paint
  );
  kit.face(
    [...round].reverse().map((corner) => at(corner, -half)),
    paint
  );
  round.forEach((corner, nth) => {
    const next = round[(nth + 1) % round.length];
    kit.face([at(corner, half), at(corner, -half), at(next, -half), at(next, half)], edge);
  });
}

/** Fins set evenly round a hull, `count` of them, the first turned as given. */
function fins(kit: ThingKit, outline: readonly Flat[], count: number, from: number, thick: number, paint: Paint): void {
  for (let nth = 0; nth < count; nth++) fin(kit, outline, from + (nth / count) * Math.PI * 2, thick, paint);
}

/** A hull closed in to a rounded nose, from one place along x to another: `blunt` is how full it is, 0.5 for a round one. */
function nose(
  kit: ThingKit,
  from: number,
  to: number,
  radius: number,
  blunt: number,
  paint: (share: number) => Paint
): void {
  const steps = 9;
  const profile = Array.from({ length: steps + 1 }, (_unused, at): Flat => {
    const share = at / steps;
    return [(to - from) * share, radius * Math.pow(Math.max(0, 1 - share * share), blunt)];
  });
  kit.turned([from, 0, 0], X, profile, SIDES, (at) => paint(at / steps));
}

/** A band round a hull, a little proud of it. */
function band(kit: ThingKit, from: number, to: number, radius: number, paint: Paint): void {
  kit.rod([from, 0, 0], [to, 0, 0], radius, radius, SIDES, paint);
}

/** The bell of a motor, opening towards the butt, sooty within. */
function bell(kit: ThingKit, y: number, z: number, from: number, to: number, throat: number, mouth: number): void {
  kit.rod([to, y, z], [from, y, z], mouth, throat, 14, IRON);
  kit.rod([to - 0.004, y, z], [to, y, z], mouth * 0.84, mouth * 0.84, 14, SOOT);
}

/** A slim missile that flies in swarms: a coloured nose with a seeker of glass, small fins ahead and swept ones at its tail. */
export function missile(kit: ThingKit): void {
  const hull = 0.088;
  kit.rod([-0.42, 0, 0], [0.22, 0, 0], hull * 0.94, hull, SIDES, HULL);
  nose(kit, 0.22, 0.5, hull, 0.62, (share) => (share > 0.75 ? GLASS : ENAMEL));
  band(kit, 0.2, 0.225, hull * 1.05, SEAM);
  band(kit, -0.02, 0.05, hull * 1.03, ENAMEL);
  band(kit, -0.17, -0.155, hull * 1.03, SEAM);
  fins(
    kit,
    [
      [0.06, hull * 0.8],
      [0.09, 0.19],
      [0.14, 0.19],
      [0.19, hull * 0.8],
    ],
    4,
    Math.PI / 4,
    0.018,
    PLATING
  );
  fins(
    kit,
    [
      [-0.43, hull * 0.7],
      [-0.48, 0.27],
      [-0.37, 0.27],
      [-0.19, hull * 0.7],
    ],
    4,
    Math.PI / 4,
    0.022,
    ENAMEL
  );
  bell(kit, 0, 0, -0.42, -0.5, 0.05, 0.075);
}

/** A winged missile that hunts its target: a deep hull with a blunt glass nose, swept wings, an intake beneath and a tail of three fins. */
export function cruise(kit: ThingKit): void {
  const hull = 0.098;
  kit.rod([-0.4, 0, 0], [0.3, 0, 0], hull * 0.82, hull, SIDES, HULL);
  nose(kit, 0.3, 0.5, hull, 0.5, (share) => (share > 0.5 ? GLASS : share > 0.2 ? ENAMEL : HULL));
  band(kit, 0.285, 0.303, hull * 1.03, SEAM);
  band(kit, 0.13, 0.2, hull * 1.02, ENAMEL);
  band(kit, -0.22, -0.205, hull * 1.0, SEAM);
  for (const turn of [0, Math.PI]) {
    fin(
      kit,
      [
        [0.09, hull * 0.7],
        [-0.13, 0.36],
        [-0.22, 0.36],
        [-0.09, hull * 0.7],
      ],
      turn,
      0.026,
      PLATING
    );
    fin(
      kit,
      [
        [-0.13, 0.36],
        [-0.17, 0.43],
        [-0.24, 0.43],
        [-0.22, 0.36],
      ],
      turn,
      0.028,
      ENAMEL
    );
  }
  kit.box([-0.1, 0, -hull * 1.02], [0.26, 0.11, 0.075], 0.018, PLATING, SEAM);
  kit.box([0.034, 0, -hull * 1.06], [0.012, 0.09, 0.055], 0.005, SOOT);
  kit.box([0.05, 0, hull * 0.98], [0.34, 0.03, 0.022], 0.006, SEAM);
  const tail: Flat[] = [
    [-0.4, hull * 0.6],
    [-0.49, 0.25],
    [-0.4, 0.25],
    [-0.26, hull * 0.6],
  ];
  for (const turn of [Math.PI / 2, Math.PI * 1.17, Math.PI * 1.83]) fin(kit, tail, turn, 0.024, ENAMEL);
  bell(kit, 0, 0, -0.4, -0.5, 0.055, 0.085);
}

/** A panel lying round a hull between two turns, from one place along x to another. */
function panel(kit: ThingKit, from: number, to: number, radius: number, a: number, b: number, paint: Paint): void {
  const steps = 3;
  for (let step = 0; step < steps; step++) {
    const [c, d] = [step, step + 1].map((nth) => a + ((b - a) * nth) / steps);
    const at = (x: number, turn: number): Place => [x, Math.cos(turn) * radius, Math.sin(turn) * radius];
    const looks = (turn: number): Place => [0, Math.cos(turn), Math.sin(turn)];
    kit.face([at(from, c), at(from, d), at(to, d), at(to, c)], paint, [looks(c), looks(d), looks(d), looks(c)]);
  }
}

/** A great rocket: a coloured warhead on a stepped hull chequered at its shoulder, four broad fins, and five bells under its skirt. */
export function rocket(kit: ThingKit): void {
  const hull = 0.112;
  const upper = 0.092;
  kit.rod([-0.4, 0, 0], [0.13, 0, 0], hull, hull, SIDES, HULL);
  kit.rod([0.13, 0, 0], [0.18, 0, 0], hull, upper, SIDES, SEAM);
  kit.rod([0.18, 0, 0], [0.27, 0, 0], upper, upper, SIDES, HULL);
  nose(kit, 0.27, 0.5, upper * 1.12, 0.78, (share) => (share > 0.82 ? GLASS : ENAMEL));
  band(kit, 0.255, 0.275, upper * 1.14, SEAM);
  const squares = 8;
  for (const [row, from] of [-0.02, 0.05].entries()) {
    for (let square = 0; square < squares; square += 2) {
      const turn = ((square + row) / squares) * Math.PI * 2;
      panel(kit, from, from + 0.07, hull * 1.012, turn, turn + (Math.PI * 2) / squares, SOOT);
    }
  }
  band(kit, -0.13, -0.09, hull * 1.02, ENAMEL);
  band(kit, -0.285, -0.27, hull * 1.02, SEAM);
  kit.box([-0.16, hull, 0], [0.46, 0.03, 0.035], 0.008, PLATING);
  fins(
    kit,
    [
      [-0.43, hull * 0.8],
      [-0.5, 0.3],
      [-0.38, 0.3],
      [-0.17, hull * 0.8],
    ],
    4,
    Math.PI / 4,
    0.028,
    ENAMEL
  );
  kit.rod([-0.45, 0, 0], [-0.39, 0, 0], hull * 1.1, hull, SIDES, PLATING);
  bell(kit, 0, 0, -0.44, -0.5, 0.034, 0.05);
  for (let nth = 0; nth < 4; nth++) {
    const turn = (nth / 4) * Math.PI * 2;
    bell(kit, Math.cos(turn) * 0.076, Math.sin(turn) * 0.076, -0.44, -0.485, 0.02, 0.032);
  }
}

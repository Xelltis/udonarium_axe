import type { EffectThingShape } from '@axe/domain/effect/scene/effect-scene';
import { cruise, missile, rocket } from '@axe/infrastructure/table-3d/things/missile-shapes';
import {
  DARK_WOOD,
  DYED,
  EDGE,
  ENAMEL,
  type Flat,
  GOLD,
  IRON,
  LEATHER,
  type Paint,
  type Place,
  ROPE,
  STEEL,
  ThingKit,
  WOOD,
} from '@axe/infrastructure/table-3d/things/thing-kit';
import type { BufferGeometry } from 'three/webgpu';

/*
 * The weapons effects throw, and the missiles they fire (see `missile-shapes`). Each lies along x a length of one, butt to tip, its flat side towards z,
 * and is drawn heavier than such a thing is made, to be told apart at the size of a piece on the table.
 */

/** The things built here: all but a board cut to a picture. */
export type BuiltShape = Exclude<EffectThingShape, 'picture'>;

const X: Place = [1, 0, 0];
const Z: Place = [0, 0, 1];

/** Points round a circle in the plane of the flat side, from one turn to another. */
function arc(cx: number, cy: number, radius: number, from: number, to: number, steps: number): Flat[] {
  return Array.from({ length: steps + 1 }, (_unused, at): Flat => {
    const turn = from + ((to - from) * at) / steps;
    return [cx + Math.cos(turn) * radius, cy + Math.sin(turn) * radius];
  });
}

/** Bands wound about a grip along x. */
function wound(kit: ThingKit, from: number, to: number, radius: number, bands: number, paint: Paint): void {
  const step = (to - from) / bands;
  for (let band = 0; band < bands; band++) {
    const x = from + step * (band + 0.5);
    kit.turned(
      [x - step * 0.42, 0, 0],
      X,
      [
        [0, radius * 0.86],
        [step * 0.42, radius * 1.12],
        [step * 0.84, radius * 0.86],
      ],
      8,
      paint
    );
  }
}

function knife(kit: ThingKit): void {
  kit.blade(
    [
      { x: -0.08, wide: 0.075, thick: 0.05 },
      { x: 0.02, wide: 0.09, thick: 0.05 },
      { x: 0.28, wide: 0.085, thick: 0.045 },
      { x: 0.42, wide: 0.05, thick: 0.03 },
      { x: 0.5, wide: 0, thick: 0 },
    ],
    STEEL,
    EDGE
  );
  kit.box([-0.1, 0, 0], [0.045, 0.24, 0.07], 0.012, GOLD);
  kit.rod([-0.12, 0, 0], [-0.44, 0, 0], 0.036, 0.032, 8, LEATHER);
  wound(kit, -0.42, -0.13, 0.036, 6, DYED);
  kit.ball([-0.46, 0, 0], 0.05, 10, GOLD);
}

function kunai(kit: ThingKit): void {
  kit.blade(
    [
      { x: -0.06, wide: 0.03, thick: 0.05 },
      { x: 0.04, wide: 0.12, thick: 0.085 },
      { x: 0.5, wide: 0, thick: 0 },
    ],
    IRON,
    STEEL
  );
  kit.rod([-0.06, 0, 0], [-0.36, 0, 0], 0.034, 0.034, 8, IRON);
  wound(kit, -0.35, -0.08, 0.034, 7, DYED);
  kit.ring([-0.43, 0, 0], Z, 0.065, 0.02, 16, IRON);
}

/** A star of blades: four hooked points about a hole. */
function shuriken(kit: ThingKit): void {
  const points = 4;
  const outline: Flat[] = [];
  for (let point = 0; point < points; point++) {
    const turn = (point / points) * Math.PI * 2;
    const at = (far: number, aside: number): Flat => [Math.cos(turn + aside) * far, Math.sin(turn + aside) * far];
    outline.push(at(0.5, 0), at(0.3, 0.3), at(0.19, 0.66), at(0.2, 1.05), at(0.33, 1.35));
  }
  kit.plate(outline, 0.07, 0.055, IRON, EDGE);
  kit.ring([0, 0, 0], Z, 0.085, 0.032, 16, ENAMEL);
}

function card(kit: ThingKit): void {
  const outline: Flat[] = [];
  const [w, h, r] = [0.5, 0.35, 0.05];
  for (const [cx, cy, from] of [
    [w - r, h - r, 0],
    [r - w, h - r, Math.PI / 2],
    [r - w, r - h, Math.PI],
    [w - r, r - h, Math.PI * 1.5],
  ]) {
    outline.push(...arc(cx, cy, r, from, from + Math.PI / 2, 3));
  }
  kit.plate(outline, 0.016, 0, { color: '#fbf7ec' }, { color: '#d9d2c0' });
  const framed = outline.map(([x, y]): Flat => [x * 0.9, y * 0.86]);
  for (const up of [1, -1]) {
    const laid = (points: readonly Flat[], lift: number, paint: Paint) => {
      const corners = points.map(([x, y]): Place => [x, y, up * lift]);
      kit.face(up > 0 ? corners : corners.reverse(), paint);
    };
    laid(framed, 0.0095, up > 0 ? { color: '#fffdf6' } : DYED);
    laid(
      [
        [0.17, 0],
        [0, 0.13],
        [-0.17, 0],
        [0, -0.13],
      ],
      0.011,
      up > 0 ? DYED : { color: '#fff4d6' }
    );
    for (const [x, y] of [
      [0.37, 0.22],
      [-0.37, -0.22],
    ]) {
      laid(
        [
          [x + 0.045, y],
          [x, y + 0.036],
          [x - 0.045, y],
          [x, y - 0.036],
        ],
        0.011,
        up > 0 ? DYED : { color: '#fff4d6' }
      );
    }
  }
}

/** A haft with a bearded head at its end, the edge of it along the way it turns. */
function axe(kit: ThingKit): void {
  kit.rod([-0.5, 0, 0], [0.42, 0, 0], 0.034, 0.028, 8, WOOD);
  wound(kit, -0.47, -0.2, 0.036, 6, LEATHER);
  kit.ball([-0.5, 0, 0], 0.045, 8, IRON);
  const edge = arc(0.3, 0.02, 0.36, 0.42, 1.95, 8).map(([x, y]): Flat => [x, y * 0.98]);
  kit.plate([[0.38, 0.03], ...edge.slice(0, -1), [0.12, 0.33], [0.2, 0.16], [0.21, 0.03]], 0.075, 0.05, STEEL, EDGE);
  kit.plate(
    [
      [0.21, -0.03],
      [0.24, -0.1],
      [0.3, -0.2],
      [0.36, -0.1],
      [0.38, -0.03],
    ],
    0.07,
    0.03,
    IRON,
    STEEL
  );
  kit.box([0.295, 0, 0], [0.19, 0.1, 0.1], 0.02, IRON);
  kit.ring([0.295, 0, 0], X, 0.056, 0.014, 12, ENAMEL);
}

function sword(kit: ThingKit): void {
  kit.blade(
    [
      { x: -0.2, wide: 0.055, thick: 0.045 },
      { x: 0.32, wide: 0.047, thick: 0.035 },
      { x: 0.44, wide: 0.034, thick: 0.02 },
      { x: 0.5, wide: 0, thick: 0 },
    ],
    STEEL,
    EDGE
  );
  kit.box([-0.215, 0, 0], [0.035, 0.27, 0.06], 0.012, GOLD);
  for (const side of [1, -1]) kit.ball([-0.215, side * 0.135, 0], 0.026, 8, GOLD);
  kit.rod([-0.23, 0, 0], [-0.43, 0, 0], 0.024, 0.022, 8, LEATHER);
  wound(kit, -0.42, -0.24, 0.025, 6, DYED);
  kit.ball([-0.46, 0, 0], 0.04, 10, GOLD);
  kit.ball([-0.215, 0, 0], 0.034, 8, ENAMEL);
}

/** The iron of a great sword: raw and dark on its flat, in the greys the hammer left, and worn bright along its edge. */
const RAW_IRON: Paint = { color: '#4a494d', metal: 0.35 };
const HAMMERED: readonly Paint[] = ['#55545a', '#3f3e43', '#5f5d61', '#47454b'].map((color) => ({
  color,
  metal: 0.35,
}));
const WORN_EDGE: Paint = { color: '#b4b5b8', metal: 0.75 };
const SCORED: Paint = { color: '#85858a', metal: 0.6 };
const FORGE_BLACK: Paint = { color: '#36373d', metal: 0.75 };
const BANDAGE: Paint = { color: '#8c7a62' };
/** Its outline: a slab as wide at its point as at its guard, cut off slantwise, its edges chipped, never two alike. */
const SLAB: readonly Flat[] = [
  [-0.235, 0.1193],
  [-0.15, 0.126],
  [-0.055, 0.1226],
  [-0.03, 0.1151],
  [0.0, 0.1252],
  [0.12, 0.1268],
  [0.2, 0.1235],
  [0.222, 0.1134],
  [0.25, 0.1243],
  [0.345, 0.126],
  [0.43, 0.0689],
  [0.5, -0.0101],
  [0.445, -0.0638],
  [0.365, -0.1235],
  [0.28, -0.1268],
  [0.17, -0.1235],
  [0.145, -0.1117],
  [0.115, -0.1243],
  [-0.02, -0.126],
  [-0.1, -0.1218],
  [-0.122, -0.1134],
  [-0.15, -0.1235],
  [-0.235, -0.1201],
];
/** Where the hammer left its marks on the flat: the corners of each, laid a hair over the slab. */
const HAMMER_MARKS: readonly (readonly Flat[])[] = [
  [
    [-0.2, 0.0798],
    [-0.09, 0.084],
    [-0.06, 0.0168],
    [-0.17, 0.0],
  ],
  [
    [-0.07, 0.084],
    [0.07, 0.0798],
    [0.05, 0.0252],
    [-0.04, 0.0168],
  ],
  [
    [0.09, 0.0823],
    [0.24, 0.084],
    [0.22, 0.0294],
    [0.07, 0.021],
  ],
  [
    [0.26, 0.0756],
    [0.34, 0.0672],
    [0.39, 0.0168],
    [0.24, 0.0252],
  ],
  [
    [-0.21, -0.0168],
    [-0.1, -0.0084],
    [-0.11, -0.0798],
    [-0.2, -0.084],
  ],
  [
    [-0.08, -0.0042],
    [0.04, 0.0042],
    [0.06, -0.0756],
    [-0.07, -0.0823],
  ],
  [
    [0.07, 0.0],
    [0.21, 0.0084],
    [0.2, -0.0798],
    [0.08, -0.084],
  ],
  [
    [0.23, 0.0042],
    [0.38, -0.0042],
    [0.34, -0.0714],
    [0.22, -0.0798],
  ],
];
/** Scores across the flat: from where to where, each a thin line of bare metal. */
const SCORES: readonly (readonly [number, number, number, number])[] = [
  [-0.12, 0.0672, 0.05, -0.0252],
  [0.1, -0.0672, 0.27, 0.0504],
  [0.16, 0.0588, 0.31, 0.0126],
  [-0.18, -0.0252, -0.05, -0.0714],
];

/**
 * A great sword that is a slab of iron before it is a sword: too broad, too thick and as wide at its point as at
 * its guard, hammered out and never dressed, its edge chipped and worn bright. Its guard is a bar of iron riveted
 * on, and its long grip is bound in rags, an end of them in the colour of the effect.
 */
function greatsword(kit: ThingKit): void {
  const HALF = 0.042;
  kit.plate(SLAB, HALF * 2, 0.029, RAW_IRON, WORN_EDGE);
  HAMMER_MARKS.forEach((mark, at) => kit.plate(mark, HALF * 2 + 0.006, 0.005, HAMMERED[at % HAMMERED.length]));
  for (const [x0, y0, x1, y1] of SCORES) {
    const long = Math.hypot(x1 - x0, y1 - y0);
    const [ax, ay] = [(-(y1 - y0) / long) * 0.0032, ((x1 - x0) / long) * 0.0032];
    kit.plate(
      [
        [x0, y0],
        [(x0 + x1) / 2 + ax, (y0 + y1) / 2 + ay],
        [x1, y1],
        [(x0 + x1) / 2 - ax, (y0 + y1) / 2 - ay],
      ],
      HALF * 2 + 0.012,
      0,
      SCORED
    );
  }
  kit.box([-0.255, 0, 0], [0.055, 0.31, 0.112], 0.011, FORGE_BLACK, STEEL);
  for (const y of [-0.105, 0, 0.105]) {
    for (const up of [1, -1]) kit.ball([-0.255, y, up * 0.055], 0.015, 6, WORN_EDGE);
  }
  kit.rod([-0.28, 0, 0], [-0.47, 0, 0], 0.029, 0.027, 8, LEATHER);
  wound(kit, -0.465, -0.29, 0.033, 8, BANDAGE);
  for (const [out, down, far] of [
    [0.05, 0.03, 0.13],
    [-0.035, 0.05, 0.1],
  ]) {
    const [from, to]: [Place, Place] = [
      [-0.45, 0.02, 0.02],
      [-0.45, -0.02, 0.02],
    ];
    const end: Place = [-0.45 - far, out, down];
    kit.face([from, to, end], DYED).face([end, to, from], DYED);
  }
  kit.box([-0.478, 0, 0], [0.036, 0.078, 0.078], 0.011, FORGE_BLACK, STEEL);
}

/** A leaf of a spearhead at the end of a shaft. */
function spearhead(kit: ThingKit, from: number, to: number, wide: number): void {
  const long = to - from;
  kit.blade(
    [
      { x: from, wide: wide * 0.25, thick: 0.03 },
      { x: from + long * 0.28, wide, thick: 0.034 },
      { x: from + long * 0.7, wide: wide * 0.62, thick: 0.022 },
      { x: to, wide: 0, thick: 0 },
    ],
    STEEL,
    EDGE
  );
}

function javelin(kit: ThingKit): void {
  kit.rod([-0.5, 0, 0], [0.32, 0, 0], 0.013, 0.017, 8, WOOD);
  kit.rod([-0.5, 0, 0], [-0.44, 0, 0], 0.004, 0.018, 8, IRON);
  spearhead(kit, 0.28, 0.5, 0.04);
  kit.rod([0.25, 0, 0], [0.31, 0, 0], 0.022, 0.018, 8, GOLD);
  wound(kit, -0.06, 0.08, 0.018, 6, DYED);
  for (const [turn, long] of [
    [0.5, 0.1],
    [2.4, 0.12],
    [4.2, 0.09],
  ]) {
    const out: Place = [0.24 - long, Math.cos(turn) * 0.035, Math.sin(turn) * 0.035];
    kit.face([[0.25, 0.012, 0], [0.25, -0.012, 0], out], DYED).face([out, [0.25, -0.012, 0], [0.25, 0.012, 0]], DYED);
  }
}

function trident(kit: ThingKit): void {
  kit.rod([-0.5, 0, 0], [0.22, 0, 0], 0.016, 0.018, 8, DARK_WOOD);
  kit.ball([-0.5, 0, 0], 0.026, 8, GOLD);
  wound(kit, -0.1, 0.06, 0.02, 6, DYED);
  spearhead(kit, 0.24, 0.5, 0.026);
  for (const side of [1, -1]) {
    const tine = (x: number, y: number): Place => [x, side * y, 0];
    kit.rod(tine(0.22, 0), tine(0.235, 0.1), 0.017, 0.015, 6, GOLD);
    kit.rod(tine(0.235, 0.1), tine(0.32, 0.115), 0.015, 0.014, 6, GOLD);
    kit.blade(
      [
        { x: 0.31, y: side * 0.115, wide: 0.012, thick: 0.02 },
        { x: 0.36, y: side * 0.112, wide: 0.024, thick: 0.024 },
        { x: 0.46, y: side * 0.1, wide: 0, thick: 0 },
      ],
      STEEL,
      EDGE
    );
  }
  kit.ball([0.22, 0, 0], 0.032, 8, ENAMEL);
}

/** A long haft and a crescent of a blade across its end, its edge along the inside of the curve. */
function scythe(kit: ThingKit): void {
  kit.rod([-0.5, -0.05, 0], [-0.1, 0.0, 0], 0.017, 0.017, 8, DARK_WOOD);
  kit.rod([-0.1, 0.0, 0], [0.42, -0.02, 0], 0.017, 0.019, 8, DARK_WOOD);
  wound(kit, -0.3, -0.18, 0.02, 5, DYED);
  kit.rod([-0.12, 0, 0], [-0.12, 0.09, 0.02], 0.012, 0.014, 6, DARK_WOOD);
  const back = arc(0.06, 0.06, 0.42, -0.16, 1.62, 12);
  const inside = arc(0.0, 0.03, 0.385, 0.05, 1.5, 12);
  kit.plate([...back, ...inside.reverse()], 0.04, 0.026, STEEL, EDGE);
  kit.box([0.42, -0.01, 0], [0.07, 0.09, 0.07], 0.015, IRON);
  kit.ball([0.42, -0.01, 0], 0.045, 8, ENAMEL);
}

function hammer(kit: ThingKit): void {
  kit.rod([-0.5, 0, 0], [0.4, 0, 0], 0.036, 0.034, 8, WOOD);
  wound(kit, -0.46, -0.16, 0.038, 7, LEATHER);
  kit.ball([-0.5, 0, 0], 0.055, 8, IRON);
  kit.box([0.32, 0, 0], [0.24, 0.4, 0.22], 0.035, IRON, STEEL);
  for (const side of [1, -1]) kit.box([0.32, side * 0.23, 0], [0.29, 0.1, 0.27], 0.035, STEEL, EDGE);
  kit.ring([0.32, 0, 0], [0, 1, 0], 0.168, 0.02, 4, GOLD);
  for (const up of [1, -1]) kit.ball([0.32, 0, up * 0.108], 0.045, 8, ENAMEL, Z, 0.5);
}

/** A stone, knocked out of round. */
function stone(kit: ThingKit): void {
  const [rings, sides] = [6, 9];
  const spot = (ring: number, side: number): Place => {
    const up = (ring / rings) * Math.PI;
    const round = ((side % sides) / sides) * Math.PI * 2;
    const pole = ring === 0 || ring === rings;
    const rough = pole ? 0.94 : 0.82 + 0.2 * Math.abs(Math.sin((side % sides) * 7.1 + ring * 3.7));
    return [
      Math.cos(up) * 0.5 * rough,
      Math.sin(up) * Math.cos(round) * 0.44 * rough,
      Math.sin(up) * Math.sin(round) * 0.4 * rough,
    ];
  };
  const greys = ['#8d8a84', '#a09c94', '#7b7872', '#94908a'];
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < sides; side++) {
      const paint = { color: greys[(ring * 5 + side * 3) % greys.length] };
      // The faces about either end come to a point there.
      if (ring > 0) kit.face([spot(ring, side), spot(ring, side + 1), spot(ring + 1, side + 1)], paint);
      if (ring < rings - 1) kit.face([spot(ring, side), spot(ring + 1, side + 1), spot(ring + 1, side)], paint);
    }
  }
}

/** A ball of iron set with spikes, a shackle at the end the chain is made fast to. */
function flail(kit: ThingKit): void {
  kit.ball([0, 0, 0], 0.32, 16, IRON);
  const ways: Place[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) ways.push([x, y, z]);
  for (const way of ways) {
    const long = Math.hypot(...way);
    const at = (far: number): Place => [(way[0] / long) * far, (way[1] / long) * far, (way[2] / long) * far];
    kit.rod(at(0.28), at(0.5), 0.085, 0, 6, STEEL);
    kit.rod(at(0.29), at(0.33), 0.1, 0.09, 8, ENAMEL);
  }
  kit.ring([-0.38, 0, 0], Z, 0.075, 0.03, 12, IRON);
}

function boomerang(kit: ThingKit): void {
  const outer: Flat[] = [];
  const inner: Flat[] = [];
  const steps = 14;
  for (let at = 0; at <= steps; at++) {
    const share = (at / steps) * 2 - 1;
    const bend = 0.36 - 0.62 * Math.pow(Math.abs(share), 1.35);
    const lean = 0.09 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(share), 7)));
    outer.push([bend + lean, share * 0.5]);
    inner.push([bend - lean, share * 0.5]);
  }
  kit.plate([...outer, ...inner.reverse()], 0.075, 0.05, WOOD, { color: '#b47b46' });
  for (const [from, to, paint] of [
    [0.56, 0.68, DYED],
    [0.72, 0.8, { color: '#f7ecd2' }],
  ] as const) {
    for (const side of [1, -1]) {
      for (const up of [1, -1]) {
        const at = (share: number, aside: number): Place => {
          const bend = 0.36 - 0.62 * Math.pow(share, 1.35);
          return [bend + aside * 0.042, side * share * 0.5, up * 0.0385];
        };
        const corners = [at(from, -1), at(from, 1), at(to, 1), at(to, -1)];
        kit.face(side * up > 0 ? corners : corners.reverse(), paint);
      }
    }
  }
}

/** A hoop of steel, its outer edge ground sharp. */
function chakram(kit: ThingKit): void {
  kit.turned(
    [0, 0, 0],
    Z,
    [
      [0, 0.33],
      [0.032, 0.345],
      [0.02, 0.41],
      [0, 0.5],
      [-0.02, 0.41],
      [-0.032, 0.345],
      [0, 0.33],
    ],
    36,
    (at) => (at === 2 || at === 3 ? EDGE : at === 0 || at === 5 ? IRON : STEEL)
  );
  for (let spot = 0; spot < 6; spot++) {
    const turn = (spot / 6) * Math.PI * 2;
    kit.ball([Math.cos(turn) * 0.375, Math.sin(turn) * 0.375, 0], 0.04, 8, ENAMEL, Z, 1.05);
  }
}

/** A round shield, domed, rimmed and bossed. */
function shield(kit: ThingKit): void {
  kit.turned(
    [0, 0, -0.04],
    Z,
    [
      [0, 0.5],
      [0.05, 0.42],
      [0.09, 0.26],
      [0.105, 0],
    ],
    32,
    (at) => (at === 1 ? { color: '#f4efe2' } : ENAMEL)
  );
  kit.turned(
    [0, 0, -0.045],
    Z,
    [
      [0.09, 0],
      [0.075, 0.26],
      [0.035, 0.42],
      [-0.01, 0.5],
    ],
    32,
    DARK_WOOD
  );
  kit.ring([0, 0, -0.035], Z, 0.49, 0.032, 32, STEEL);
  kit.ball([0, 0, 0.055], 0.12, 14, GOLD, Z, 0.75);
  for (let spot = 0; spot < 8; spot++) {
    const turn = (spot / 8) * Math.PI * 2;
    kit.ball([Math.cos(turn) * 0.34, Math.sin(turn) * 0.34, 0.03], 0.026, 6, GOLD, Z, 0.8);
  }
}

/** A sickle, the hook of its blade at the end of a short haft with a shackle at its butt. */
function sickle(kit: ThingKit): void {
  kit.rod([-0.42, 0, 0], [0.1, 0, 0], 0.036, 0.032, 8, DARK_WOOD);
  wound(kit, -0.38, -0.06, 0.038, 8, DYED);
  kit.ring([-0.46, 0, 0], Z, 0.045, 0.018, 10, IRON);
  kit.rod([0.06, 0, 0], [0.15, 0, 0], 0.045, 0.04, 8, IRON);
  const back = arc(0.16, 0.2, 0.34, -1.75, 1.35, 14);
  const inside = arc(0.1, 0.22, 0.25, -1.15, 1.05, 12);
  kit.plate([...back, ...inside.reverse()], 0.055, 0.034, STEEL, EDGE);
}

/** A round bottle with a cork, what is in it showing in the colour of the effect. */
function flask(kit: ThingKit): void {
  const glass: Paint = { color: '#ffffff', tinted: 1, metal: 0.35 };
  const pale: Paint = { color: '#e8f4f6', metal: 0.5 };
  const belly = Array.from({ length: 11 }, (_unused, at): Flat => {
    const turn = (at / 10) * 2.62;
    return [0.3 - Math.cos(turn) * 0.3, Math.sin(turn) * 0.3];
  });
  kit.turned([-0.5, 0, 0], X, belly, 18, (at) => (at < 7 ? glass : pale));
  kit.rod([0.05, 0, 0], [0.32, 0, 0], 0.125, 0.105, 14, pale);
  kit.ring([0.3, 0, 0], X, 0.115, 0.034, 14, pale);
  kit.ring([0.06, 0, 0], X, 0.13, 0.03, 14, ROPE);
  kit.rod([0.3, 0, 0], [0.5, 0, 0], 0.085, 0.105, 10, { color: '#a8794a' });
}

/** A round black bomb and its fuse. */
function bomb(kit: ThingKit): void {
  const black: Paint = { color: '#2b2f38', metal: 0.7 };
  kit.ball([-0.1, 0, 0], 0.36, 20, black);
  kit.ring([-0.1, 0, 0], X, 0.36, 0.03, 24, ENAMEL);
  kit.rod([0.22, 0, 0], [0.32, 0, 0], 0.13, 0.12, 12, IRON);
  kit.rod([0.32, 0, 0], [0.42, 0.03, 0], 0.03, 0.028, 6, ROPE);
  kit.rod([0.42, 0.03, 0], [0.5, 0.11, 0], 0.028, 0.024, 6, ROPE);
}

/** A hand grenade: a ribbed body, its lever and its ring. */
function grenade(kit: ThingKit): void {
  const body: Paint = { color: '#5a6844' };
  const dark: Paint = { color: '#3d482f' };
  const rows = 5;
  const spokes = 8;
  const ridge = (at: number): Flat => {
    const turn = (at / rows) * Math.PI;
    return [-0.14 - Math.cos(turn) * 0.34, Math.max(0.1, Math.sin(turn) * 0.27)];
  };
  kit.turned(
    [0, 0, 0],
    X,
    Array.from({ length: rows + 1 }, (_unused, at) => ridge(at)),
    16,
    dark
  );
  for (let row = 0; row < rows; row++) {
    for (let spoke = 0; spoke < spokes; spoke++) {
      const [x0, r0] = ridge(row + 0.12);
      const [x1, r1] = ridge(row + 0.88);
      const turn = (share: number) => ((spoke + share) / spokes) * Math.PI * 2;
      const at = (x: number, r: number, share: number): Place => [
        x,
        Math.cos(turn(share)) * r * 1.1,
        Math.sin(turn(share)) * r * 1.1,
      ];
      kit.face([at(x0, r0, 0.1), at(x0, r0, 0.9), at(x1, r1, 0.9), at(x1, r1, 0.1)], body);
    }
  }
  kit.rod([0.18, 0, 0], [0.34, 0, 0], 0.1, 0.085, 12, IRON);
  kit.rod([0.34, 0, 0], [0.4, 0, 0], 0.11, 0.08, 12, STEEL);
  kit.box([0.12, 0.17, 0], [0.5, 0.035, 0.09], 0.01, STEEL);
  kit.rod([0.36, 0, 0], [0.36, 0.17, 0], 0.03, 0.03, 6, STEEL);
  kit.ring([0.33, -0.2, 0], Z, 0.085, 0.017, 16, GOLD);
  kit.ring([-0.14, 0, 0], X, 0.285, 0.022, 20, ENAMEL);
}

/** A spear of state: a long leaf of a blade between two wings, bands of gold and enamel down its shaft. */
function spear(kit: ThingKit): void {
  const night: Paint = { color: '#33405c', metal: 0.7 };
  kit.rod([-0.46, 0, 0], [0.2, 0, 0], 0.014, 0.017, 8, night);
  kit.blade(
    [
      { x: -0.5, wide: 0, thick: 0 },
      { x: -0.46, wide: 0.016, thick: 0.03 },
    ],
    GOLD
  );
  for (const x of [-0.44, -0.3, -0.12, 0.04, 0.14]) kit.ring([x, 0, 0], X, 0.018, 0.008, 10, GOLD);
  for (const x of [-0.37, -0.21, 0.09]) kit.rod([x - 0.022, 0, 0], [x + 0.022, 0, 0], 0.021, 0.021, 8, ENAMEL);
  wound(kit, -0.09, 0.02, 0.018, 7, DYED);
  kit.blade(
    [
      { x: 0.19, wide: 0.022, thick: 0.034 },
      { x: 0.27, wide: 0.058, thick: 0.036 },
      { x: 0.34, wide: 0.048, thick: 0.032 },
      { x: 0.45, wide: 0.024, thick: 0.02 },
      { x: 0.5, wide: 0, thick: 0 },
    ],
    STEEL,
    EDGE
  );
  for (const side of [1, -1]) {
    kit.plate(
      [
        [0.18, side * 0.012],
        [0.2, side * 0.05],
        [0.17, side * 0.095],
        [0.26, side * 0.105],
        [0.32, side * 0.085],
        [0.255, side * 0.062],
        [0.23, side * 0.014],
      ],
      0.024,
      0.01,
      GOLD
    );
  }
  for (const up of [1, -1]) kit.ball([0.215, 0, up * 0.016], 0.022, 8, ENAMEL, Z, 0.6);
}

/** A hammer for one hand: a great block of a head on a short haft wound with leather, a loop at its end. */
function mallet(kit: ThingKit): void {
  kit.rod([-0.44, 0, 0], [0.12, 0, 0], 0.048, 0.05, 10, DARK_WOOD);
  wound(kit, -0.42, 0.06, 0.05, 9, LEATHER);
  kit.rod([-0.47, 0, 0], [-0.43, 0, 0], 0.062, 0.058, 10, GOLD);
  kit.ring([-0.53, 0, 0], Z, 0.06, 0.016, 12, LEATHER);
  kit.box([0.29, 0, 0], [0.36, 0.52, 0.34], 0.045, STEEL, EDGE);
  for (const side of [1, -1]) {
    kit.box([0.29, side * 0.31, 0], [0.42, 0.13, 0.4], 0.05, STEEL, EDGE);
    for (const up of [1, -1]) {
      const lid = (far: number, x: number, y: number): Place => [0.29 + x * 0.1, side * 0.12 + y * 0.075, up * far];
      const band = [lid(0.173, -1, -1), lid(0.173, 1, -1), lid(0.173, 1, 1), lid(0.173, -1, 1)];
      kit.face(up > 0 ? band : band.reverse(), ENAMEL);
    }
  }
  kit.rod([0.08, 0, 0], [0.125, 0, 0], 0.085, 0.1, 10, GOLD);
  for (const up of [1, -1]) kit.ball([0.29, 0, up * 0.172], 0.05, 10, GOLD, Z, 0.5);
}

/** One link of a chain, drawn long the way the chain runs. */
function link(kit: ThingKit): void {
  const round = 0.24;
  const thick = 0.085;
  const reach = 0.5 - round - thick;
  const steps = 14;
  const spine = Array.from({ length: steps }, (_unused, at): Place => {
    const turn = (at / steps) * Math.PI * 2;
    return [Math.cos(turn) * round + Math.sign(Math.cos(turn)) * reach, Math.sin(turn) * round, 0];
  });
  spine.forEach((at, index) => kit.rod(at, spine[(index + 1) % steps], thick, thick, 6, IRON));
}

/** A drop of lead at the hem of a net. */
function weight(kit: ThingKit): void {
  kit.ball([0, 0, 0], 0.42, 10, IRON);
  kit.ring([0.42, 0, 0], Z, 0.12, 0.05, 8, STEEL);
}

const BUILT: Readonly<Record<BuiltShape, (kit: ThingKit) => void>> = {
  knife,
  kunai,
  shuriken,
  card,
  axe,
  sword,
  greatsword,
  javelin,
  trident,
  scythe,
  hammer,
  stone,
  flail,
  boomerang,
  chakram,
  shield,
  sickle,
  flask,
  bomb,
  grenade,
  spear,
  mallet,
  link,
  weight,
  missile,
  cruise,
  rocket,
};

/** The shape of a thing an effect throws. */
export function thingShape(shape: BuiltShape): BufferGeometry {
  const kit = new ThingKit();
  BUILT[shape](kit);
  return kit.made();
}

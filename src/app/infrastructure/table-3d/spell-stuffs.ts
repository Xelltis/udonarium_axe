import type { SpellStuff } from '@axe/domain/tabletop/world/spell-walls';
import type { DarknessTaking } from '@axe/infrastructure/table-3d/veil';
import { colourNode } from '@axe/infrastructure/three-kit/colour-node';
import {
  abs,
  atan,
  cos,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalWorld,
  sin,
  smoothstep,
  sRGBTransferEOTF,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';

type Figure = Node<'float'>;
type Colour = ReturnType<typeof vec3>;

/** The tiles the stuffs are drawn from: soft clouds, the cracks of ice, and streaks running along the tile. */
export interface SpellTiles {
  readonly clouds: Texture;
  readonly cracks: Texture;
  readonly streaks: Texture;
}

/**
 * Where a point of a wall is: how far along it and up it, in cells, how far up of its whole height and along of its
 * whole length, from 0 to 1, whether it is of the top of it, and what its band is tinted by; and what the clock says.
 */
export interface StuffAt {
  readonly along: Figure;
  readonly up: Figure;
  readonly rise: Figure;
  readonly across: Figure;
  readonly cap: Figure;
  readonly tint: Node<'vec3'>;
  readonly seconds: Figure;
}

/** What a stuff looks like at a point of a wall: its colour, and how opaque. */
export interface StuffDrawn {
  readonly colour: Colour;
  readonly alpha: Figure;
}

/** The stuffs that move by themselves. */
export const MOVING_STUFFS: ReadonlySet<SpellStuff> = new Set([
  'flame',
  'blades',
  'force',
  'wind',
  'prism',
  'gate',
  'water',
]);

/** How each stuff takes the darkness of the table: what gives off light of its own is as bright in the dark. */
export const TAKES_LIGHT: Readonly<Record<SpellStuff, DarknessTaking>> = {
  flame: 'glow',
  ice: 'unlit',
  stone: 'lit',
  thorns: 'unlit',
  blades: 'unlit',
  force: 'glow',
  wind: 'unlit',
  prism: 'glow',
  gate: 'glow',
  water: 'unlit',
};

/** A colour told as the page tells it, from 0 to 255 each, as the scene draws it. */
function rgb(red: number, green: number, blue: number): Colour {
  return colourNode(sRGBTransferEOTF(vec3(red / 255, green / 255, blue / 255)));
}

/** How brightly a face of a wall is seen for the way it looks, so that its corners tell. */
function shade(): Figure {
  return float(0.82).add(normalWorld.x.mul(0.1)).add(normalWorld.y.mul(0.14)).sub(normalWorld.z.mul(0.06));
}

/** What a stuff looks like at a point of a wall. */
export function drawnStuff(stuff: SpellStuff, at: StuffAt, tiles: SpellTiles): StuffDrawn {
  return STUFFS[stuff](at, tiles);
}

/** Flames that lick up, white-yellow at the foot and red at their tips, over the top of which one looks into embers. */
function flame({ along, up, rise, cap, seconds }: StuffAt, { clouds }: SpellTiles): StuffDrawn {
  const broad = texture(clouds, vec2(along.mul(0.31), up.mul(0.2).sub(seconds.mul(0.42)))).r;
  const fine = texture(clouds, vec2(along.mul(0.74).add(0.37), up.mul(0.46).sub(seconds.mul(0.78)))).r;
  const lick = broad.mul(0.62).add(fine.mul(0.38));
  const heat = lick.mul(1.25).add(0.62).sub(rise.mul(1.35));
  const over = lick.mul(0.75);
  const seen = mix(heat, over, cap);
  const cool = mix(rgb(196, 42, 10), rgb(255, 138, 34), smoothstep(0.1, 0.55, seen));
  const colour = colourNode(mix(cool, rgb(255, 232, 150), smoothstep(0.7, 1.25, seen)));
  return { colour, alpha: smoothstep(0.06, 0.42, seen).mul(mix(float(0.82), float(0.5), cap)) };
}

/** Clear blue ice, whitened by the cracks across it and along its upper edge. */
function ice({ along, up, rise, cap }: StuffAt, { clouds, cracks }: SpellTiles): StuffDrawn {
  const crack = texture(cracks, vec2(along, up).mul(0.42)).r;
  const cloud = texture(clouds, vec2(along, up).mul(0.23)).r;
  const lip = smoothstep(0.93, 1, rise).mul(float(1).sub(cap)).mul(0.7);
  const white = min(float(1), max(crack.mul(0.85), lip).add(cloud.mul(0.25)));
  const colour = colourNode(mix(rgb(112, 186, 226), rgb(240, 251, 255), white)).mul(shade());
  return { colour: colourNode(colour), alpha: float(0.5).add(white.mul(0.35)) };
}

/** Courses of grey stone, each block a little lighter or darker than the next, with the joints dark. */
function stone({ along, up }: StuffAt, { clouds }: SpellTiles): StuffDrawn {
  const course = floor(up.mul(2));
  const laid = along.mul(0.9).add(fract(course.mul(0.5)));
  const block = fract(laid);
  const joint = min(
    min(block, float(1).sub(block)).mul(1.1),
    min(fract(up.mul(2)), float(1).sub(fract(up.mul(2)))).mul(0.6)
  );
  const grain = texture(clouds, vec2(along, up).mul(0.6)).r;
  const each = fract(floor(laid).mul(0.37).add(course.mul(0.61)));
  const body = mix(rgb(112, 110, 106), rgb(168, 164, 156), each.mul(0.5).add(grain.mul(0.5)));
  const joined = mix(rgb(66, 64, 62), body, smoothstep(0.015, 0.06, joint));
  return { colour: colourNode(joined), alpha: float(0.85) };
}

/** How many blades whirl by in a cell of a wall, each way. */
const BLADES_A_CELL = 1.5;

/** How many thorns there are across a cell of a wall. */
const THORNS_A_CELL = 2.4;

/**
 * How brightly a point is of one of many slivers strewn over a face, one to each square of it: tapered to both its ends
 * and turned about its middle otherwise than those beside it, by so much more.
 */
function sliverAt(along: Figure, up: Figure, more: Figure): Figure {
  const [row, col] = [floor(up), floor(along)];
  const turn = fract(sin(col.mul(127.1).add(row.mul(311.7))).mul(43758.5453))
    .mul(Math.PI * 2)
    .add(more);
  const [x, y] = [fract(along).sub(0.5), fract(up).sub(0.5)];
  const over = x.mul(cos(turn)).add(y.mul(sin(turn)));
  const off = y.mul(cos(turn)).sub(x.mul(sin(turn)));
  return float(1).sub(smoothstep(0.7, 1, abs(over).div(0.48).add(abs(off).div(0.085))));
}

/** A thicket of dark green, ragged at the top, with stems across it and the pale points of its thorns. */
function thorns({ along, up, rise, cap }: StuffAt, { clouds, cracks }: SpellTiles): StuffDrawn {
  const near = texture(clouds, vec2(along.mul(0.83).add(up.mul(0.21)), up.mul(0.9).sub(along.mul(0.17)))).r;
  const far = texture(clouds, vec2(along.mul(0.31), up.mul(0.37).add(0.4))).r;
  const leaves = near.mul(0.6).add(far.mul(0.4));
  const stems = texture(cracks, vec2(along.mul(0.47).add(up.mul(0.13)), up.mul(0.53))).r;
  const points = max(
    sliverAt(along.mul(THORNS_A_CELL), up.mul(THORNS_A_CELL), float(0)),
    sliverAt(along.mul(THORNS_A_CELL * 1.4).add(0.5), up.mul(THORNS_A_CELL * 1.4).add(0.3), float(1)).mul(0.6)
  );
  const green = mix(rgb(14, 30, 14), rgb(82, 124, 50), smoothstep(0.2, 0.8, leaves));
  const stemmed = mix(green, rgb(92, 62, 36), stems);
  const colour = colourNode(mix(stemmed, rgb(222, 214, 168), points.mul(0.85))).mul(shade());
  const ragged = smoothstep(0.02, 0.16, leaves.mul(0.42).add(1).sub(rise));
  return { colour: colourNode(colour), alpha: mix(ragged, float(1), cap).mul(0.95) };
}

/** Blades of silver whirling past either way, in the haze they stir. */
function blades({ along, up, rise, cap, seconds }: StuffAt, { clouds }: SpellTiles): StuffDrawn {
  const [across, high] = [along.mul(BLADES_A_CELL), up.mul(BLADES_A_CELL)];
  const near = sliverAt(across.sub(seconds.mul(1.6)), high, seconds.mul(9));
  const far = sliverAt(across.mul(1.3).add(seconds.mul(1.1)), high.mul(1.3).add(0.5), seconds.mul(-7));
  const haze = texture(clouds, vec2(along.mul(0.4).sub(seconds.mul(0.2)), up.mul(0.4))).r.mul(0.3);
  const seen = max(near, far.mul(0.6));
  const colour = colourNode(mix(rgb(132, 146, 162), rgb(248, 252, 255), seen));
  const lip = smoothstep(0.96, 1, rise).mul(float(1).sub(cap)).mul(0.35);
  return { colour, alpha: max(seen.mul(0.95), haze.add(0.12).add(lip)) };
}

/** Next to nothing, but for the violet it shimmers with along its edges. */
function force({ along, up, rise, across, cap, seconds }: StuffAt, { clouds }: SpellTiles): StuffDrawn {
  const drift = texture(clouds, vec2(along.mul(0.2).add(seconds.mul(0.03)), up.mul(0.2).sub(seconds.mul(0.05)))).r;
  const ends = min(across, float(1).sub(across));
  const rim = max(
    max(smoothstep(0.9, 1, rise), float(1).sub(smoothstep(0, 0.1, rise))),
    float(1)
      .sub(smoothstep(0, 0.012, ends))
      .mul(0.6)
  ).mul(float(1).sub(cap.mul(0.55)));
  const colour = colourNode(mix(rgb(150, 116, 236), rgb(222, 206, 255), rim.mul(drift)));
  return { colour, alpha: float(0.07).add(drift.mul(0.1)).add(rim.mul(0.42)) };
}

/** Streaks of white rushing up. */
function wind({ along, up, rise, cap, seconds }: StuffAt, { streaks, clouds }: SpellTiles): StuffDrawn {
  const broad = texture(streaks, vec2(up.mul(0.24).sub(seconds.mul(0.85)), along.mul(0.36))).r;
  const fine = texture(streaks, vec2(up.mul(0.4).sub(seconds.mul(1.3)), along.mul(0.8).add(0.3))).r;
  const gust = texture(clouds, vec2(along.mul(0.3), up.mul(0.2).sub(seconds.mul(0.4)))).r;
  const seen = max(broad, fine.mul(0.7));
  const fades = float(1).sub(smoothstep(0.55, 1, rise).mul(0.7).mul(float(1).sub(cap)));
  return { colour: rgb(240, 247, 250), alpha: seen.mul(0.62).add(gust.mul(0.14)).mul(fades) };
}

/** The bands of a prismatic wall, each of its own colour, shimmering. */
function prism({ along, up, tint, seconds }: StuffAt, { clouds }: SpellTiles): StuffDrawn {
  const shimmer = texture(clouds, vec2(along.mul(0.26).add(seconds.mul(0.07)), up.mul(0.3).sub(seconds.mul(0.1)))).r;
  const colour = colourNode(mix(vec3(tint), vec3(1, 1, 1), smoothstep(0.55, 1, shimmer).mul(0.55)));
  return { colour, alpha: float(0.6).add(shimmer.mul(0.25)) };
}

/** A round opening standing in the air, its rim bright, another place turning in it. */
function gate({ across, rise, cap, seconds }: StuffAt, { clouds }: SpellTiles): StuffDrawn {
  const from = vec2(across.sub(0.5).mul(2), rise.sub(0.5).mul(2));
  const out = length(from);
  const turn = atan(from.y, from.x).div(Math.PI * 2);
  const whirl = texture(
    clouds,
    vec2(turn.mul(2).add(out.mul(0.8)).sub(seconds.mul(0.05)), out.mul(0.7).sub(seconds.mul(0.09)))
  ).r;
  const rim = float(1).sub(smoothstep(0, 0.1, abs(out.sub(0.9))));
  const inside = float(1).sub(smoothstep(0.88, 0.95, out));
  const depth = mix(rgb(24, 12, 58), rgb(110, 84, 214), whirl);
  const colour = colourNode(mix(depth, rgb(232, 214, 255), rim));
  return { colour, alpha: max(inside.mul(0.86), rim).mul(float(1).sub(cap.mul(0.8))) };
}

/** Water running down, white along its crest. */
function water({ along, up, rise, cap, seconds }: StuffAt, { streaks, clouds }: SpellTiles): StuffDrawn {
  const run = texture(streaks, vec2(up.mul(0.3).add(seconds.mul(0.5)), along.mul(0.4))).r;
  const foam = texture(clouds, vec2(along.mul(0.5).add(seconds.mul(0.1)), up.mul(0.5).add(seconds.mul(0.16)))).r;
  const crest = max(smoothstep(0.72, 1, rise), cap.mul(0.55)).mul(foam);
  const white = min(float(1), run.mul(0.45).add(crest.mul(1.1)));
  const colour = colourNode(mix(rgb(32, 96, 140), rgb(236, 248, 252), white)).mul(shade());
  return { colour: colourNode(colour), alpha: float(0.62).add(white.mul(0.3)) };
}

const STUFFS: Readonly<Record<SpellStuff, (at: StuffAt, tiles: SpellTiles) => StuffDrawn>> = {
  flame,
  ice,
  stone,
  thorns,
  blades,
  force,
  wind,
  prism,
  gate,
  water,
};

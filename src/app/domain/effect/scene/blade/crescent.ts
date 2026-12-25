import { clamp } from '@axe/core/util/clamp';
import type { BladeTones } from '@axe/domain/effect/scene/blade/blade-tones';
import type { Staged } from '@axe/domain/effect/scene/choreography';
import type { EffectRibbon } from '@axe/domain/effect/scene/effect-scene';
import { glow, type Point, wayBetween } from '@axe/domain/effect/scene/parts';
import { scatter } from '@axe/domain/effect/scene/wind/wind-parts';

/*
 * The crescent a blade leaves in the air, which is what a cut is seen by. It lies along the arc the
 * blade's tip went, thick at its belly and drawn to needle points at both ends: a dark rim about it so
 * it holds over a bright table, a body of the blade's full colour, a paler band within that, and a
 * white-hot inner edge on the side of the one who swings; a glow about all of it. Behind it hang
 * afterimages of itself, each wider and dimmer; lines of speed run along the sweep inside and outside
 * it; and the air is torn off its leading point in shreds. Once the blade has passed it hangs and
 * dissolves from its tail to its head, thinning and fraying as it goes.
 */

/** The arc a blade's tip is swung along, through what it cuts and bowed back towards the one who swings it. */
export interface Swing {
  /** Where it crosses what it cuts, in table pixels. */
  readonly centre: Point;
  /** The way the tip goes as it crosses, of length one. */
  readonly travel: Point;
  /** The way back to the one who swings, of length one and square to the way the tip goes. */
  readonly toward: Point;
  /** How far the arc reaches either side of where it crosses, in table pixels. */
  readonly radius: number;
  /** How deep the arc bows back, as a share of its reach. */
  readonly depth: number;
  /** The turns the swing starts and ends at, in radians either side of where it crosses. */
  readonly from: number;
  readonly to: number;
  /** The lowest the tip goes, in table pixels up. */
  readonly lowestZ: number;
}

/** How a crescent is drawn: its colours, how thick it is at its belly, in table pixels, and how far gone it is. */
export interface CrescentLook {
  readonly tones: BladeTones;
  readonly thick: number;
  readonly alpha: number;
  /** How far it has dissolved since the blade passed, from 0 as it stops to 1 gone. */
  readonly spent: number;
  /** How far the tears of its edge have run down it, in widths. */
  readonly flowed: number;
  /** How many afterimages hang behind it. */
  readonly ghosts: number;
  /** Whether its white-hot edge is on the outside of its bow, as that of a crescent thrown through the air is; inside it without. */
  readonly leads?: boolean;
  /** How much further its dark rim stands out about its body, as a share of how thick it is; a thin rim without. */
  readonly rim?: number;
}

const STEPS = 30;
/** How far behind the crescent each afterimage hangs, in radians, and how much further out each is than the last. */
const GHOST_LAGS = 0.2;
const GHOST_OUT = 0.13;
/** How deep the wake of a blade reaches in from its edge, against how thick its crescent is said to be. */
const WAKE_DEEP = 1.35;
/** How far round a crescent has to be swept before its wake is as deep as it gets, in radians. */
const WAKE_FULL = 1.6;

/** How far along a line of speed each of its points is. */
const LINE_SHARES = Array.from({ length: 11 }, (_unused, index) => index / 10);

/** A point of a swing a turn round from where it crosses, set in from the arc towards the inside of its bow. */
export function swingPoint(swing: Swing, turn: number, inward = 0): Point {
  const { centre, travel, toward, radius, depth } = swing;
  const along = Math.sin(turn) * radius;
  const back = (1 - Math.cos(turn)) * radius * depth;
  const inAlong = -depth * Math.sin(turn);
  const inBack = Math.cos(turn);
  const size = Math.hypot(inAlong, inBack) || 1;
  const a = along + (inAlong / size) * inward;
  const b = back + (inBack / size) * inward;
  return {
    x: centre.x + travel.x * a + toward.x * b,
    y: centre.y + travel.y * a + toward.y * b,
    z: Math.max(swing.lowestZ, centre.z + travel.z * a + toward.z * b),
  };
}

/** How wide a crescent is along it: a long needle from its tail, widest behind its head, and drawn quickly to its head. */
function belly(share: number): number {
  return Math.pow(Math.sin(Math.PI * Math.pow(share, 1.7)), 0.8);
}

/** How far a crescent is torn into strands at each share of it: its tail, which was swept first, before its head. */
function tornAlong(share: number, spent: number): number {
  return 0.32 + 0.4 * Math.pow(1 - share, 1.6) + 0.95 * Math.pow(spent, 0.8);
}

/** The way out of the bow of a swing at a turn, of length one. */
function outwardAt(swing: Swing, turn: number): Point {
  const { travel, toward, depth } = swing;
  const along = depth * Math.sin(turn);
  const back = -Math.cos(turn);
  const size = Math.hypot(along, back) || 1;
  const out = {
    x: (travel.x * along + toward.x * back) / size,
    y: (travel.y * along + toward.y * back) / size,
    z: (travel.z * along + toward.z * back) / size,
  };
  const length = Math.hypot(out.x, out.y, out.z) || 1;
  return { x: out.x / length, y: out.y / length, z: out.z / length };
}

/**
 * The crescent of a swing between two turns, the blade at the later; see the head of this file. As
 * it is spent its tail runs up towards its head and it is torn away from within, strand by strand,
 * until its edge alone is left and is gone.
 */
export function crescentRibbons(swing: Swing, tail: number, head: number, look: CrescentLook): EffectRibbon[] {
  const spent = clamp(look.spent, 0, 1);
  const from = tail + (head - tail) * 0.7 * Math.pow(spent, 0.9);
  if (Math.abs(head - from) < 0.03 || spent >= 1 || look.alpha <= 0.01) return [];
  const { tones, alpha } = look;
  const shares = Array.from({ length: STEPS + 1 }, (_unused, index) => index / STEPS);
  const deep = look.thick * WAKE_DEEP * Math.min(1, Math.abs(head - from) / WAKE_FULL);
  /** A sheet along the arc, its outer edge `out` of its depth outside it and its inner one its width within. */
  const sheet = (to: number, reach: number, wider: number, out: number, look2: Partial<EffectRibbon>): EffectRibbon => {
    const swept = { ...swing, radius: swing.radius * reach };
    const turns = shares.map((share) => from + (to - from) * share);
    const widths = shares.map((share) => deep * belly(share) * wider);
    const lies = turns.map((turn) => outwardAt(swept, turn));
    const points = turns.map((turn, index) => {
      const edge = swingPoint(swept, turn);
      const set = out * widths[index] - widths[index] / 2;
      return {
        x: edge.x + lies[index].x * set,
        y: edge.y + lies[index].y * set,
        z: Math.max(swing.lowestZ, edge.z + lies[index].z * set),
      };
    });
    return { points, widths, lies, color: tones.body, alpha, blend: 'color', flowed: look.flowed, ...look2 };
  };
  const torn = shares.map((share) => tornAlong(share, spent));
  const eased = (by: number) => torn.map((value) => value + by);
  const ribbons: EffectRibbon[] = [];
  for (let ghost = Math.round(look.ghosts); ghost >= 1; ghost--) {
    const lagging = head - (head - from) * Math.min(0.7, GHOST_LAGS * ghost);
    ribbons.push(
      sheet(lagging, 1 + GHOST_OUT * ghost, 1 - 0.18 * ghost, 0, {
        color: tones.pale,
        alpha: alpha * (0.5 - 0.13 * ghost),
        torn: eased(0.22 + 0.1 * ghost),
        flowed: look.flowed + ghost * 2.1,
      })
    );
  }
  const rim = 0.05 + (look.rim ?? 0) * 0.25;
  const glows = shares.map((share) => swingPoint(swing, from + (head - from) * share, deep * belly(share) * 0.2));
  ribbons.push(
    {
      points: glows,
      widths: shares.map((share) => deep * belly(share) * 1.5),
      color: tones.glow,
      alpha: 0.34 * alpha * (1 - spent),
      blend: 'light',
      soft: 1,
    },
    sheet(head, 1, 1 + rim * 1.6, rim, { color: tones.rim, alpha: 0.9 * alpha, torn: eased(-0.06) }),
    sheet(head, 1, 1, 0, { core: tones.pale, torn })
  );
  return ribbons;
}

/**
 * Lines of speed along the sweep of a swing between two turns: thin bands lying along the arc,
 * outside it and in, each over its own stretch of it, which fade as the crescent is spent.
 */
export function speedLines(
  swing: Swing,
  tail: number,
  head: number,
  look: CrescentLook,
  cell: number,
  seed: number,
  count = 9
): EffectRibbon[] {
  const alpha = look.alpha * (1 - clamp(look.spent * 1.6, 0, 1));
  if (alpha <= 0.02 || Math.abs(head - tail) < 0.1) return [];
  const ribbons: EffectRibbon[] = [];
  for (let line = 0; line < count; line++) {
    const starts = tail + (head - tail) * 0.5 * scatter(line, seed + 1);
    const ends = Math.min(head, starts + (head - tail) * (0.35 + 0.45 * scatter(line, seed + 2)));
    const outside = line % 3 !== 0;
    const inward =
      look.thick * (outside ? -0.25 - 0.9 * scatter(line, seed + 3) : 1.15 + 0.5 * scatter(line, seed + 3));
    const points = LINE_SHARES.map((share) => swingPoint(swing, starts + (ends - starts) * share, inward));
    const fine = cell * (0.035 + 0.035 * scatter(line, seed + 4));
    ribbons.push({
      points,
      widths: LINE_SHARES.map((share) => fine * Math.sin(Math.PI * Math.pow(share, 0.8))),
      color: line % 2 === 0 ? '#ffffff' : look.tones.pale,
      alpha: 0.9 * alpha,
      blend: 'color',
    });
  }
  return ribbons;
}

/** Sparks thrown off the leading point of a blade as it swings: on the way it is going, and a little out of its bow. */
export function drawTipSparks(
  drawn: Staged,
  swing: Swing,
  head: number,
  look: CrescentLook,
  cell: number,
  seed: number
): void {
  const alpha = look.alpha * (1 - clamp(look.spent * 2.5, 0, 1));
  if (alpha <= 0.02) return;
  const tip = swingPoint(swing, head);
  const ahead = swingPoint(swing, head + 0.05);
  const { way } = wayBetween(tip, ahead);
  const out = outwardAt(swing, head);
  for (let spark = 0; spark < 12; spark++) {
    const spread = scatter(spark, seed + 5) * 0.7;
    const back = scatter(spark, seed + 6) * 0.5;
    const from = swingPoint(swing, head - back);
    const speed = cell * (9 + 12 * scatter(spark, seed + 7));
    const heading = { x: way.x + out.x * spread, y: way.y + out.y * spread, z: way.z + out.z * spread };
    drawn.motes.push({
      ...glow(
        from,
        cell * (0.05 + 0.05 * scatter(spark, seed + 8)),
        spark % 2 ? '#ffffff' : look.tones.pale,
        alpha,
        cell * 0.5
      ),
      shape: 'spark',
      velocity: { x: heading.x * speed, y: heading.y * speed, z: Math.max(0, heading.z) * speed },
      trail: 0.05,
    });
  }
}

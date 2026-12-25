import { outCubic, type Staged, within } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import { acrossOf, floorMark, glow, hueOf, lerpPoint, type Point, wayBetween } from '@axe/domain/effect/scene/parts';
import { detailOf, leftAt, offsetBy, runOf, tossedAt } from '@axe/domain/effect/scene/shot/shot-flight';
import {
  floorUnder,
  layChips,
  layDirtJet,
  layDustKick,
  layHitFlash,
  laySpray,
  layVapourRing,
} from '@axe/domain/effect/scene/shot/shot-parts';
import { buttOf, chainPoints, layChain } from '@axe/domain/effect/scene/throw/throw-chain';
import {
  asideOf,
  flownTo,
  standingWith,
  type Thrown,
  type Turned,
  turnedAt,
  turnedBy,
  weaponAt,
} from '@axe/domain/effect/scene/throw/throw-flight';
import { layRecalled } from '@axe/domain/effect/scene/throw/throw-recall';

/*
 * What becomes of a weapon where it strikes. A blade is left standing in what it struck, quivering; a
 * hammer or a stone jolts the ground, bounds back and lies; a boomerang, a hoop, a scythe or a shield
 * goes on through and swings back to the hand it was thrown from; what is on a chain is dragged back
 * along the ground, a sickle's chain first thrown round its target; what answers to the hand is called
 * back to it (see throw-recall); and a bottle bursts.
 */

/** How far a weapon left standing quivers at first, in radians, how fast, and how soon it is still. */
const QUIVER = 0.24;
const QUIVER_RATE = 52;
const QUIVER_DIES = 6;
/** How long a weapon takes to come back to the hand, at the least and at the most, in seconds. */
const BACK_S: readonly [number, number] = [0.42, 0.75];
/** How long a sickle holds its target in its chain, and a ball lies where it struck, before they are drawn back, in seconds. */
const HOLDS_S = { sickle: 0.6, flail: 0.16 } as const;
const HAULED_S = 0.3;
const STEEL_SPARKS = ['#fff4cf', '#ffd98a', '#f6faff'] as const;
const STONE_CHIPS = ['#8d8a84', '#6f6b65', '#a9a59c'] as const;

/** Lays the striking of a weapon and what comes after, at a moment from the instant it strikes. */
export function layStrike(drawn: Staged, thrown: Thrown, ramp: readonly string[]): void {
  const { shot, look, shape } = thrown;
  const since = shot.seconds - shot.lands;
  if (shape === 'bomb' || shape === 'grenade') return;
  if (look.ends === 'breaks') return layShattered(drawn, thrown, since, ramp);
  layBlow(drawn, thrown, since, ramp);
  if (look.ends === 'sticks') layStanding(drawn, thrown, since, ramp);
  else if (look.ends === 'falls') layFallen(drawn, thrown, since, ramp);
  else if (look.ends === 'returns') layReturning(drawn, thrown, since, ramp);
  else if (look.ends === 'chained') layHauled(drawn, thrown, since, ramp);
  else if (look.ends === 'recalled') layRecalled(drawn, thrown, since, ramp);
}

/** The blow itself: a star of light and sparks, the line of the cut for a blade, the ground jolted for what is heavy. */
function layBlow(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, look, power } = thrown;
  const { cell, floorZ, to } = shot;
  const seed = shot.seed + shot.index;
  const forward = cell * 0.5;
  const detail = detailOf(shot.shots);
  const heavy = look.weight === 2;
  const size = (2.4 + 0.7 * look.weight) * power * (shot.shots > 1 ? 0.75 : 1);
  const { way } = wayBetween(flownTo(thrown, 0.94), flownTo(thrown, 1));
  const back = { x: -way.x, y: -way.y, z: -way.z };
  if (look.ends === 'opens') {
    layDustKick(drawn, floorUnder(shot.aim, floorZ), cell, since, seed, 1.4 * power, forward, { count: 6 });
    return;
  }
  layHitFlash(drawn, to, floorZ, cell, since, heavy ? 0.18 : 0.14, size, ramp, seed, forward, heavy ? 8 : 5);
  if (!heavy && thrown.shape !== 'stone') layCutLine(drawn, thrown, since, ramp);
  const stony = thrown.shape === 'stone';
  laySpray(
    drawn,
    {
      at: to,
      way: back,
      spread: 1.1,
      cell,
      floorZ,
      since,
      lastsS: 0.3,
      seed: seed * 3,
      count: Math.max(5, Math.round((12 + 6 * look.weight) * power * detail)),
      fast: [5, 12],
      size: 0.09,
    },
    stony ? '#d8c9ae' : ramp[4],
    forward + 1
  );
  layChips(
    drawn,
    {
      at: to,
      way: back,
      spread: 1,
      cell,
      floorZ,
      since,
      lastsS: Math.min(0.9, shot.ends - shot.lands),
      seed: seed * 11,
      count: Math.max(3, Math.round((stony || heavy ? 11 : 6) * detail)),
      fast: [1.5, 5],
      up: [2, 5.5],
      size: stony || heavy ? [0.09, 0.22] : [0.06, 0.13],
      colors: stony || heavy ? STONE_CHIPS : STEEL_SPARKS,
      shape: stony || heavy ? 'chunk' : 'flake',
    },
    forward
  );
  const under = floorUnder(to, floorZ);
  layDustKick(drawn, under, cell, since, seed, (0.9 + 0.55 * look.weight) * power, forward, {
    count: shot.shots > 1 ? 2 : 3 + look.weight * 2,
    lastsS: 0.5 + 0.15 * look.weight,
  });
  if (heavy || shot.grade === 3) layJolt(drawn, thrown, under, since, ramp);
}

/** The line of a cut drawn through a target: long, pointed at both ends, white with an edge of the colour of the effect. */
function layCutLine(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, look, power, level, hand } = thrown;
  const lasts = 0.16;
  if (since >= lasts) return;
  const share = since / lasts;
  const { cell, to } = shot;
  const aside = asideOf(thrown);
  const leans = look.flight === 'flat' ? 0.2 : 1.1;
  const run = { x: aside.x * hand, y: aside.y * hand, z: leans };
  const long = Math.hypot(run.x, run.y, run.z);
  const line: Point = { x: run.x / long, y: run.y / long, z: run.z / long };
  const reach = cell * (1.3 + 0.25 * look.weight) * power * (0.6 + 0.4 * outCubic(share * 3));
  const middle = offsetBy(to, level, -cell * 0.1);
  const points = [-1, -0.45, 0, 0.45, 1].map((at) => {
    const on = offsetBy(middle, line, at * reach);
    return { ...on, z: Math.max(shot.floorZ + 1, on.z) };
  });
  const shapeOf = (wide: number) => [0, 0.62, 1, 0.62, 0].map((one) => one * wide * cell * power * (1 - share * 0.7));
  drawn.ribbons.push(
    { points, widths: shapeOf(0.34), color: hueOf(ramp), alpha: 0.9 * (1 - share), blend: 'color', soft: 0.3 },
    { points, widths: shapeOf(0.15), color: '#ffffff', alpha: 1 - share * 0.5, blend: 'light' }
  );
}

/** The ground jolted under a heavy blow: a ring thrown out over the floor, cracks, and dirt stood up. */
function layJolt(drawn: Staged, thrown: Thrown, under: Point, since: number, ramp: readonly string[]): void {
  const { shot, look, power } = thrown;
  const { cell } = shot;
  const seed = shot.seed + shot.index;
  const left = leftAt(shot);
  for (const [late, color] of [
    [0, '#ffffff'],
    [0.06, ramp[4]],
  ] as const) {
    const open = (since - late) / 0.4;
    if (open < 0 || open >= 1) continue;
    const reach = cell * power * (0.4 + (1 + 0.4 * look.weight) * outCubic(open));
    drawn.floor.push(floorMark('ring', under, reach, 0.22 * (1 - open), color, 0.85 * (1 - open), 'light', 0));
  }
  if (look.weight < 2) return;
  const grown = Math.min(1, since / 0.06);
  drawn.floor.push(
    floorMark('cracks', under, cell * 1.15 * power * grown, 0.3, '#241a12', 0.8 * left, 'color', seed % 89, seed)
  );
  layDirtJet(drawn, under, cell, since, seed, 1.25 * power, cell * 0.4);
  const ring = since / 0.26;
  if (ring < 1) {
    const { way } = wayBetween(flownTo(thrown, 0.94), flownTo(thrown, 1));
    layVapourRing(
      drawn,
      shot.to,
      way,
      cell * power * (0.3 + 0.75 * outCubic(ring)),
      cell * 0.16 * (1 - ring),
      '#ffffff',
      0.9 * (1 - ring),
      shot.floorZ
    );
  }
}

/** The looks a weapon lands with that leave nothing of it standing. */
const BLOWN_UP: ReadonlySet<string> = new Set(['burst', 'nova', 'mushroom']);

/** A weapon left standing in what it struck, quivering until it is still, unless it went up in what it lands with. */
function layStanding(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, shape } = thrown;
  if (BLOWN_UP.has(shot.landsIn)) return;
  const landed = turnedAt(thrown, shot.lands);
  const swung = QUIVER * Math.exp(-since * QUIVER_DIES) * Math.sin(since * QUIVER_RATE);
  const settled = shape === 'axe' ? turnedBy(landed, asideOf(thrown), 0.25) : landed;
  const turned = turnedBy(settled, asideOf(thrown), swung);
  const { way } = wayBetween(flownTo(thrown, 0.95), flownTo(thrown, 1));
  const buried = offsetBy(shot.to, way, shot.cell * 0.12);
  const burns = shot.grade === 3 ? 0.35 * Math.exp(-since * 4) : 0;
  drawn.things.push(
    weaponAt(thrown, standingWith(thrown, buried, turned), turned, hueOf(ramp), leftAt(shot), { alight: burns })
  );
}

/** A weapon thrown back off what it struck, turning over, hopping once and lying where it falls. */
function layFallen(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, level, size, shape } = thrown;
  const { cell, floorZ, to } = shot;
  const next = runOf(shot, 23);
  const aside = (next() - 0.5) * 2.4;
  const across = asideOf(thrown);
  const heavy = thrown.look.weight === 2;
  const rests = floorZ + size * (shape === 'stone' ? 0.34 : heavy ? 0.13 : 0.04);
  const up = cell * (heavy ? 4.2 : 5);
  const fall = 13 * cell;
  const back = cell * (1.6 + next());
  const velocity = {
    x: -level.x * back + across.x * aside * cell,
    y: -level.y * back + across.y * aside * cell,
    z: up,
  };
  const { at } = tossedAt(to, velocity, since, rests, fall, 0.4);
  // It comes to lie as its last hop ends, turned level just then.
  const high = Math.max(0, to.z - rests);
  const meets = Math.sqrt(up * up + 2 * fall * high);
  const lies = (up + meets) / fall + (2 * 0.4 * meets) / fall;
  const landed = turnedAt(thrown, shot.lands);
  const lead = Math.atan2(landed.way.z, landed.way.x * level.x + landed.way.y * level.y);
  const turns = lead - Math.PI * 3 * (heavy ? 1 : 2);
  const settled = outTo(since / lies);
  const tumbled = turnedBy(landed, landed.face, turns * settled);
  // What is flat comes to lie on its flat side.
  const turned = heavy || shape === 'stone' ? tumbled : turnedBy(tumbled, tumbled.way, (Math.PI / 2) * settled);
  drawn.things.push(weaponAt(thrown, at, turned, hueOf(ramp), leftAt(shot)));
}

/** How far something that slows as it goes has come, from 0 to 1. */
function outTo(share: number): number {
  const held = Math.min(1, Math.max(0, share));
  return held * (1.6 - 0.6 * held);
}

/** A weapon gone on through what it struck, swinging back by the other side to the hand, and caught. */
function layReturning(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, drawing, level, length, hand, size, shape } = thrown;
  const { cell, from, to, seconds } = shot;
  const takes = Math.min(BACK_S[1], Math.max(BACK_S[0], length / (cell * 17)));
  const room = Math.max(0.2, shot.ends - shot.lands - 0.1);
  const back = Math.min(takes, room);
  const hue = hueOf(ramp);
  const caught = (since - back) / 0.16;
  if (caught >= 0) {
    if (caught < 1) {
      drawn.motes.push({
        ...glow(from, cell * 0.8 * (1 - caught), '#ffffff', 1 - caught, cell * 0.4),
        shape: 'star',
        spin: 0.5,
      });
      drawn.motes.push(glow(from, cell * (0.6 + caught), hue, 0.6 * (1 - caught), cell * 0.3));
    }
    return;
  }
  const side = asideOf(thrown);
  const swings = -hand * length * Math.max(0.18, (drawing.swings ?? 0.1) * 1.25);
  const beyond = shape === 'shield' ? -cell * 0.4 : cell * 2.2;
  const lifts = shape === 'shield' ? cell * 2.2 : cell * 0.5;
  const outTurn = { ...offsetBy(offsetBy(to, level, beyond), side, swings * 0.55), z: to.z + lifts };
  const inTurn = { ...offsetBy(offsetBy(from, level, length * 0.3), side, swings * 1.2), z: from.z + lifts * 0.6 };
  const flownBack = (share: number): Point => {
    const a = lerpPoint(to, outTurn, share);
    const b = lerpPoint(outTurn, inTurn, share);
    const c = lerpPoint(inTurn, from, share);
    return lerpPoint(lerpPoint(a, b, share), lerpPoint(b, c, share), share);
  };
  const share = since / back;
  const at = flownBack(share);
  const turned = turnedAt(thrown, seconds);
  const round = 1 / drawing.rounds;
  for (let ghost = 1; ghost <= 3; ghost++) {
    const then = since - ghost * round * 0.08;
    if (then <= 0) break;
    const was = turnedAt(thrown, seconds - ghost * round * 0.08);
    drawn.things.push(weaponAt(thrown, flownBack(then / back), was, ramp[3], 0.3 * (1 - ghost / 4), { ghost: true }));
  }
  for (const end of [1, -1]) {
    const points: Point[] = [];
    for (let step = 0; step <= 10; step++) {
      const ago = (round * 0.42 * (10 - step)) / 10;
      if (since - ago < 0) continue;
      points.push(offsetBy(flownBack((since - ago) / back), turnedAt(thrown, seconds - ago).way, end * size * 0.42));
    }
    if (points.length < 2) continue;
    const shares = points.map((_point, nth) => (nth + 1) / points.length);
    const wide = Math.min(size * 0.2, cell * 0.34);
    drawn.ribbons.push(
      {
        points,
        widths: shares.map((s) => wide * s),
        color: hue,
        alpha: 0.55,
        alphas: shares,
        blend: 'color',
        soft: 0.45,
      },
      {
        points,
        widths: shares.map((s) => wide * 0.4 * s),
        color: ramp[4],
        core: '#ffffff',
        alpha: 0.8,
        alphas: shares,
        blend: 'light',
      }
    );
  }
  drawn.things.push(weaponAt(thrown, at, turned, hue, 1));
}

/** What is on a chain: a sickle's chain thrown round its target and pulled tight, or a ball where it fell, and then both hauled back. */
function layHauled(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, shape, level, size } = thrown;
  const { cell, from, to, aim, floorZ } = shot;
  const holds = shape === 'sickle' ? HOLDS_S.sickle : HOLDS_S.flail;
  const hauled = within(since, holds, holds + HAULED_S);
  if (hauled >= 1) return;
  const hue = hueOf(ramp);
  if (shape !== 'sickle' || hauled > 0) {
    const start =
      shape === 'sickle'
        ? offsetBy(aim, level, cell * 0.2)
        : { ...to, z: Math.max(floorZ + size * 0.34, to.z - 7 * cell * since) };
    const pulled = hauled * hauled;
    const at = {
      ...lerpPoint(start, from, pulled),
      z: lerpPoint(start, from, pulled).z + Math.sin(Math.PI * pulled) * cell * 0.5,
    };
    const turned: Turned = { way: level, face: acrossOf(level).lift };
    layChain(drawn, chainPoints(from, buttOf(thrown, at, turned), shot, 0.3 * (1 - hauled)), shot, 1);
    drawn.things.push(weaponAt(thrown, at, turned, hue, 1));
    return;
  }
  // The chain winds round the target, drawn in as it does, and the sickle swings in on the end of it.
  const winds = outCubic(within(since, 0, 0.24));
  const tight = 1 - 0.32 * within(since, 0.2, 0.34);
  const rounds = 2.3 * winds;
  const enters = Math.atan2(-level.y, -level.x);
  const coil = Array.from({ length: 34 }, (_unused, step): Point => {
    const share = step / 33;
    const turn = enters + rounds * share * Math.PI * 2;
    const out = cell * (0.78 - 0.12 * share) * tight;
    return {
      x: aim.x + Math.cos(turn) * out,
      y: aim.y + Math.sin(turn) * out,
      z: aim.z + cell * (0.42 - 0.62 * share),
    };
  });
  layChain(drawn, [...chainPoints(from, coil[0], shot, 0.2 * (1 - winds)), ...coil], shot, 1);
  const end = coil[33];
  const { way } = wayBetween(coil[31], end);
  const turned: Turned = { way, face: acrossOf(way).lift };
  drawn.things.push(weaponAt(thrown, offsetBy(end, way, size * 0.42), turned, hue, 1));
  if (since > 0.2 && since < 0.36) {
    const flash = (since - 0.2) / 0.16;
    layVapourRing(
      drawn,
      aim,
      { x: 0, y: 0, z: 1 },
      cell * (0.7 + 0.5 * flash),
      cell * 0.12 * (1 - flash),
      ramp[4],
      1 - flash,
      floorZ
    );
  }
}

/** A weapon broken to pieces where it strikes; of a bottle shards of glass, what was in it thrown up in drops and run out over the floor. */
function layShattered(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, power } = thrown;
  const bottle = thrown.shape === 'flask';
  const { cell, floorZ, to } = shot;
  const seed = shot.seed + shot.index;
  const forward = cell * 0.5;
  const hue = hueOf(ramp);
  const left = leftAt(shot);
  const under = floorUnder(to, floorZ);
  layHitFlash(drawn, to, floorZ, cell, since, 0.12, 2.2 * power, ramp, seed, forward, 5);
  layChips(
    drawn,
    {
      at: to,
      way: { x: 0, y: 0, z: 1 },
      spread: 1.4,
      cell,
      floorZ,
      since,
      lastsS: Math.min(1.3, shot.ends - shot.lands),
      seed: seed * 7,
      count: Math.max(6, Math.round(18 * detailOf(shot.shots))),
      fast: [1.5, 4.5],
      up: [1.5, 5],
      size: [0.08, 0.2],
      colors: bottle ? ['#e8f8fb', '#bfe6ee', mixColor('#e8f8fb', hue, 0.5)] : ['#d9e0e8', '#8f98a3', hue],
      shape: 'flake',
    },
    forward + 1
  );
  if (!bottle) {
    layDustKick(drawn, under, cell, since, seed, 1.1 * power, forward, { count: 4 });
    return;
  }
  const next = runOf(shot, 71);
  for (let drop = 0; drop < 20; drop++) {
    const turn = next() * Math.PI * 2;
    const fast = cell * (0.8 + 2.6 * next()) * power;
    const up = cell * (2.5 + 4 * next());
    const size = cell * (0.1 + 0.2 * next()) * power;
    const { at, lies } = tossedAt(
      to,
      { x: Math.cos(turn) * fast, y: Math.sin(turn) * fast, z: up },
      since,
      floorZ,
      13 * cell,
      0
    );
    if (lies) continue;
    drawn.motes.push({
      ...at,
      size,
      color: drop % 3 ? hue : ramp[4],
      core: ramp[5],
      alpha: 0.95,
      blend: 'color',
      shape: 'puff',
      variant: drop,
      forward,
    });
  }
  const spread = outCubic(within(since, 0.02, 0.4));
  drawn.floor.push(
    floorMark(
      'disc',
      under,
      cell * 1.15 * power * spread,
      1,
      mixColor(hue, '#000000', 0.25),
      0.5 * left,
      'color',
      seed
    ),
    floorMark('disc', under, cell * 0.8 * power * spread, 1, ramp[4], 0.3 * left, 'light', seed)
  );
}

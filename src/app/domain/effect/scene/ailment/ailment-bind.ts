import {
  afflictedOf,
  bodyVeil,
  countOf,
  onBody,
  scatter,
  shaded,
  takeHold,
} from '@axe/domain/effect/scene/ailment/ailment-parts';
import { nothingStaged, outCubic, type Stage, type Staged, within } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import { ball, floorMark, glow, type Point, smokePuff } from '@axe/domain/effect/scene/parts';
import { layChain } from '@axe/domain/effect/scene/throw/throw-chain';

/*
 * A binding: the floor cracks round the piece and chains of iron break out of it, whip up round the
 * body and draw tight all at once with a shower of sparks; two more hold them fast to the floor on
 * either side. They hold, and at every beat the piece strains against them: they shiver, a glint runs
 * up them and sparks and dust are shaken loose.
 */

/** How many times the chain winds round the body, and from where up it to where, as shares of its height. */
const WINDS = 2.6;
const CLIMBS_FROM = 0.12;
const CLIMBS_TO = 0.86;
/** How far out from the middle of the body the chain lies before it is drawn tight and after, in cells. */
const LOOSE = 0.72;
const TIGHT = 0.36;
/** How many points the chain is laid through. */
const COIL_POINTS = 40;
/** How far out from the piece the chains that hold it are made fast to the floor, in cells. */
const STAKED = 1.05;

/** A binding: see the header. */
export function drawBind(stage: Stage): Staged {
  const drawn = nothingStaged();
  const a = afflictedOf(stage, 'bind');
  if (a.shown <= 0) return drawn;
  const { cell, t } = a;
  const lit = mixColor(a.light, '#ffffff', 0.35);
  const dust = '#8d8478';
  const salt = stage.seed % 47;
  const thrown = outCubic(within(t, 0.05, Math.max(0.2, a.holdAt - 0.1)));
  const drawnTight = within(a.since, -0.08, 0);
  const squeeze = a.since >= 0 ? a.pulse : 0;
  const girth = cell * (LOOSE - (LOOSE - TIGHT) * drawnTight * drawnTight) * (1 - 0.06 * squeeze);
  const strains = a.since > 0 ? cell * 0.03 * squeeze : 0;
  const iron = { cell, floorZ: a.floor.z };

  drawn.floor.push(floorMark('disc', a.floor, cell * 1.3, 1, shaded(a.dark, 0.6), 0.5 * a.shown, 'color', 0));
  drawn.floor.push(
    floorMark('sigil', a.floor, cell * 1.15 * thrown, 0.08, a.light, 0.75 * a.shown, 'light', salt % 9, t * 0.3)
  );
  bodyVeil(drawn, a, a.dark, 0.1 + 0.16 * squeeze);

  const reached = Math.max(2, Math.ceil(COIL_POINTS * thrown));
  const coil = Array.from({ length: reached }, (_unused, step): Point => {
    const share = step / (COIL_POINTS - 1);
    const turn = salt + share * WINDS * Math.PI * 2;
    const shiver = strains * Math.sin(t * 61 + step * 1.7);
    const out = girth * (1 + 0.12 * Math.sin(share * 9)) + shiver;
    return {
      x: a.foot.x + Math.cos(turn) * out,
      y: a.foot.y + Math.sin(turn) * out,
      z: a.foot.z + a.tall * (CLIMBS_FROM + (CLIMBS_TO - CLIMBS_FROM) * share),
    };
  });
  layChain(drawn, coil, iron, a.shown);

  for (const [index, side] of [0.35, Math.PI - 0.25].entries()) {
    const hold = onBody(a, side, 0.42 + 0.12 * index, girth / cell);
    const stake = {
      x: a.floor.x + Math.cos(side) * cell * STAKED,
      y: a.floor.y + Math.sin(side) * cell * STAKED * 1.1,
      z: a.floor.z,
    };
    const slack = cell * (0.25 * (1 - drawnTight) + 0.03) + strains;
    const steps = 6;
    const points = Array.from({ length: steps + 1 }, (_unused, step): Point => {
      const share = (step / steps) * thrown;
      return {
        x: stake.x + (hold.x - stake.x) * share,
        y: stake.y + (hold.y - stake.y) * share,
        z: stake.z + (hold.z - stake.z) * share - Math.sin(Math.PI * share) * slack,
      };
    });
    layChain(drawn, points, iron, a.shown);
    drawn.floor.push(
      floorMark('cracks', stake, cell * 0.42 * thrown, 0.24, '#1c1712', 0.85 * a.shown, 'color', salt + index * 5)
    );
    drawn.floor.push(floorMark('disc', stake, cell * 0.2, 1, a.light, (0.4 + 0.5 * squeeze) * a.shown, 'light', 0));
  }

  if (a.since >= 0) {
    const at = coil[Math.min(coil.length - 1, Math.floor(a.phase * 1.4 * (coil.length - 1)))];
    if (a.phase < 0.7) {
      const left = (1 - a.phase / 0.7) * a.shown;
      drawn.motes.push(glow(at, cell * 0.55, lit, 0.9 * left, cell * 0.3));
      drawn.motes.push({ ...glow(at, cell * 0.45, '#ffffff', left, cell * 0.3 + 1), shape: 'star', spin: a.phase * 3 });
    }
    const flown = a.phase * a.every;
    const burst = a.beat === 0 ? countOf(a, 22) : countOf(a, 8);
    for (let index = 0; index < burst && flown < 0.45; index++) {
      const way = scatter(index + a.beat * 11, salt) * Math.PI * 2;
      const fast = cell * (1.6 + 3.4 * scatter(index, salt + a.beat));
      const up = cell * (0.8 + 2.4 * scatter(index + 3, salt + a.beat));
      const from = onBody(a, way, 0.2 + 0.6 * scatter(index, salt + 2), TIGHT);
      drawn.motes.push({
        ...glow(
          {
            x: from.x + Math.cos(way) * fast * flown,
            y: from.y + Math.sin(way) * fast * flown,
            z: Math.max(a.floor.z, from.z + up * flown - 4.5 * cell * flown * flown),
          },
          cell * 0.07,
          index % 2 ? '#ffffff' : lit,
          (1 - flown / 0.45) * a.shown,
          a.over + 2
        ),
        shape: 'spark',
        velocity: { x: Math.cos(way) * fast, y: Math.sin(way) * fast, z: up - 9 * cell * flown },
        trail: 0.05,
      });
    }
    const puffed = a.since / 0.6;
    for (let puff = 0; puff < 5 && puffed < 1; puff++) {
      const way = puff * 1.26 + salt;
      const out = cell * (0.4 + 0.8 * outCubic(puffed));
      const at = { x: a.floor.x + Math.cos(way) * out, y: a.floor.y + Math.sin(way) * out, z: a.floor.z + cell * 0.12 };
      drawn.motes.push(smokePuff(at, cell * (0.4 + 0.4 * puffed), dust, 0.5 * (1 - puffed) * a.shown, cell * 0.2));
    }
  }
  if (t < 0.55) {
    for (let index = 0; index < countOf(a, 14); index++) {
      const way = scatter(index, salt) * Math.PI * 2;
      const fast = cell * (0.9 + 1.4 * scatter(index, salt + 1));
      const up = cell * (2 + 2 * scatter(index, salt + 2));
      drawn.motes.push({
        ...ball(
          {
            x: a.floor.x + Math.cos(way) * (cell * 0.7 + fast * t),
            y: a.floor.y + Math.sin(way) * (cell * 0.7 + fast * t),
            z: Math.max(a.floor.z + cell * 0.03, a.floor.z + up * t - 4.5 * cell * t * t),
          },
          cell * (0.08 + 0.09 * scatter(index, salt + 3)),
          '#5a4c3e',
          Math.min(1, (0.55 - t) * 4) * a.shown,
          cell * 0.2,
          index
        ),
        shape: 'chunk',
        spin: t * 9 + index,
      });
    }
  }
  takeHold(drawn, a, lit, 0.9);
  drawn.lights.push({ ...onBody(a, 0, 0.4, 0), color: a.light, strength: 0.45 * squeeze * a.shown, reachPx: cell * 2 });
  return drawn;
}

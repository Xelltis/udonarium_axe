import { effectBlowsOf } from '@axe/domain/effect/effect-blows';
import { type EffectCast } from '@axe/domain/effect/effect-cast';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { nothingStaged, type Staged } from '@axe/domain/effect/scene/choreography';
import { sceneLingerMsOf, stageEffect } from '@axe/domain/effect/scene/effect-frame';

const CELL = 50;
const CASTER = { x: 100, y: 300 };
const TARGET = { x: 400, y: 300 };

/** A strike of a grade as the bundled one of that grade plays. */
function strikeOf(grade: 1 | 2 | 3): EffectPreset {
  const preset = new EffectPreset('preset');
  preset.kind = 'bash';
  preset.grade = grade;
  preset.durationMs = [1056, 1080, 2880][grade - 1];
  preset.colorPrimary = '#fff0c0';
  preset.colorSecondary = '#ff6a2b';
  return preset;
}

function castOf(): EffectCast {
  return {
    presetIdentifier: 'preset',
    casterIdentifier: 'caster',
    origin: { ...CASTER, z: 30 },
    targets: [{ identifier: 't0', ...TARGET, z: 0 }],
    seed: 5,
  };
}

function staged(preset: EffectPreset, elapsedMs: number): Staged {
  const drawn = nothingStaged();
  stageEffect(preset, castOf(), elapsedMs, { cellPx: CELL }, drawn);
  return drawn;
}

function stagedOnGiant(preset: EffectPreset, elapsedMs: number): Staged {
  const drawn = nothingStaged();
  stageEffect(preset, castOf(), elapsedMs, { cellPx: CELL, resolveSize: () => 4 }, drawn);
  return drawn;
}

function landsAtOf(preset: EffectPreset): number {
  return effectBlowsOf(preset)[0].atMs;
}

describe('a strike', () => {
  it('draws its fist back out on the side of the one who strikes before a jab lands', () => {
    const jab = strikeOf(1);
    const fist = staged(jab, landsAtOf(jab) * 0.5).motes.filter((mote) => mote.shape === 'puff');

    expect(fist.length).toBeGreaterThan(0);
    expect(fist.every((mote) => mote.x < TARGET.x - CELL * 0.8)).toBe(true);
  });

  it('bursts rays out of the point struck at the very instant each blow lands, as its stop holds it, and spikes out of a crushing one', () => {
    for (const grade of [1, 2, 3] as const) {
      const preset = strikeOf(grade);
      const shape = grade === 3 ? 'tongue' : 'flare';
      const burst = staged(preset, landsAtOf(preset)).motes.filter((mote) => mote.shape === shape);

      expect([grade, burst.length > 8]).toEqual([grade, true]);
    }
  });

  /** The rings of pressure of a strike: the sheets drawn right round a point. */
  const ringsOf = (drawn: Staged) =>
    drawn.ribbons.filter((ribbon) => ribbon.points.length === 41 && ribbon.lies !== undefined);

  it('throws rings of air open across the way each blow drives, carried on past the target and torn away', () => {
    const jab = strikeOf(1);
    const at = (since: number) => ringsOf(staged(jab, landsAtOf(jab) + since));
    const middleOf = (ring: ReturnType<typeof at>[number]) =>
      ring.points.reduce((sum, point) => sum + point.x, 0) / ring.points.length;

    expect(at(60).length).toBeGreaterThan(0);
    expect(middleOf(at(200)[0])).toBeGreaterThan(TARGET.x + CELL * 0.2);
    expect(at(200)[0].torn).toBeGreaterThan(at(60)[0].torn as number);
    expect(at(900)).toEqual([]);
    expect(at(60).every((ring) => ring.points.every((point) => point.z > 0))).toBe(true);
  });

  it('grows by the root of the size of its target, so its rings do not cover a giant and those beside it', () => {
    const jab = strikeOf(1);
    const reach = (drawn: Staged) => {
      const ys = ringsOf(drawn)[0].points.map((point) => point.y);
      return Math.max(...ys) - Math.min(...ys);
    };

    const ratio = reach(stagedOnGiant(jab, landsAtOf(jab) + 100)) / reach(staged(jab, landsAtOf(jab) + 100));

    expect(ratio).toBeGreaterThan(1.6);
    expect(ratio).toBeLessThan(2.6);
  });

  it('brings a swing round in a crescent through the target, from high on the side it is swung from', () => {
    const swing = strikeOf(2);
    const sweeping = staged(swing, landsAtOf(swing) - 20).ribbons;
    const points = sweeping.flatMap((ribbon) => ribbon.points);

    expect(sweeping.length).toBeGreaterThan(2);
    expect(Math.max(...points.map((point) => point.z))).toBeGreaterThan(CELL * 1.2);
    expect(Math.min(...points.map((point) => point.x))).toBeLessThan(TARGET.x - CELL * 0.3);
  });

  it('brings a swing down with a hammer, the air it swept torn into strands behind its head', () => {
    const swing = strikeOf(2);
    const hauled = staged(swing, landsAtOf(swing) - 160).things.find((thing) => thing.shape === 'mallet')!;
    const landing = staged(swing, landsAtOf(swing));
    const hammer = landing.things.find((thing) => thing.shape === 'mallet')!;
    const wake = landing.ribbons.filter((ribbon) => ribbon.lies !== undefined);

    expect(hauled.z).toBeGreaterThan(hammer.z + CELL * 0.8);
    expect(Math.hypot(hammer.x - TARGET.x, hammer.y - TARGET.y)).toBeLessThan(CELL * 1.5);
    expect(wake.length).toBeGreaterThan(1);
    expect(staged(swing, landsAtOf(swing) + 500).things).toEqual([]);
    expect(staged(strikeOf(1), landsAtOf(strikeOf(1))).things).toEqual([]);
  });

  it('drives a cone of force out of the back of what a crushing blow lands on and on past it, which no lighter blow does', () => {
    const conesOf = (preset: EffectPreset) =>
      staged(preset, landsAtOf(preset) + 100).motes.filter((mote) => mote.shape === 'jet');

    expect(conesOf(strikeOf(3)).some((mote) => mote.x > TARGET.x + CELL * 1.5)).toBe(true);
    expect(conesOf(strikeOf(1))).toEqual([]);
    expect(conesOf(strikeOf(2))).toEqual([]);
  });

  it('shatters the floor under a crushing blow in a web that spreads, and hangs the rocks it tears up before they fall', () => {
    const crush = strikeOf(3);
    const lands = landsAtOf(crush);
    const reachOfWeb = (ms: number) =>
      Math.max(
        ...staged(crush, ms)
          .floor.filter((mark) => mark.shape === 'fissure')
          .map((mark) => Math.hypot(mark.x - TARGET.x, mark.y - TARGET.y) + mark.radius)
      );
    const highRocks = (ms: number) =>
      staged(crush, ms).motes.filter((mote) => mote.shape === 'chunk' && mote.z > CELL * 1.2).length;

    expect(reachOfWeb(lands + 300)).toBeGreaterThan(reachOfWeb(lands + 40) * 1.5);
    expect(highRocks(lands + 600)).toBeGreaterThan(3);
    expect(highRocks(lands + 1600)).toBe(0);
  });

  it('drags scores along the floor behind the target the way each blow knocks it, and leaves them until it clears', () => {
    for (const grade of [1, 2, 3] as const) {
      const preset = strikeOf(grade);
      const late = staged(preset, landsAtOf(preset) + 500).floor.filter(
        (mark) => mark.shape === 'fissure' && mark.x > TARGET.x
      );

      expect([grade, late.length > 0]).toEqual([grade, true]);
      const cleared = preset.duration + sceneLingerMsOf(preset);
      expect([grade, staged(preset, cleared + 10).floor]).toEqual([grade, []]);
    }
  });
});

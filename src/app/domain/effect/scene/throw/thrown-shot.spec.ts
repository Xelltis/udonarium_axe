import type { EffectCast } from '@axe/domain/effect/effect-cast';
import { THROWN_STYLES } from '@axe/domain/effect/effect-kind';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { nothingStaged, type Staged } from '@axe/domain/effect/scene/choreography';
import { sceneLingerMsOf, stageEffect } from '@axe/domain/effect/scene/effect-frame';
import { EFFECT_FRAME_BUDGET, type EffectThing } from '@axe/domain/effect/scene/effect-scene';
import { THROWN_SEEDS } from '@axe/domain/effect/thrown-effect-seeds';
import { THROWN_LOOKS } from '@axe/domain/effect/thrown-looks';
import { projectileTiming } from '@axe/domain/effect/timeline/flight-timing';

const CELL = 50;
const HAND = { x: 100, y: 300, z: 30 };
const TARGET = { x: 600, y: 300, z: 0 };
const cast: EffectCast = {
  presetIdentifier: 'preset',
  casterIdentifier: '',
  origin: HAND,
  targets: [{ identifier: '', ...TARGET }],
  seed: 7,
};

function shot(style: string, more: Partial<EffectPreset> = {}): EffectPreset {
  const preset = new EffectPreset();
  const plain = { kind: 'projectile', projectileStyle: style, impactKind: 'impact', grade: 1, durationMs: 1000 };
  Object.assign(preset, { ...plain, ...more });
  return preset;
}

function staged(preset: EffectPreset, ms: number, resolvePicture?: (identifier: string) => string): Staged {
  const drawn = nothingStaged();
  stageEffect(preset, cast, ms, { cellPx: CELL, resolvePicture }, drawn);
  return drawn;
}

/** When the first of a preset lands, in milliseconds. */
const landsAt = (preset: EffectPreset) => projectileTiming(preset).shots[0].land * preset.duration;
/** The weapon itself, without the after-images behind it and what holds it. */
const weapon = (drawn: Staged, shape: string): EffectThing | undefined =>
  drawn.things.find((thing) => thing.shape === shape && !thing.ghost);
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('a weapon thrown', () => {
  it('flies from the hand to the target, whatever it is', () => {
    for (const style of THROWN_STYLES.filter((one) => one !== 'net' && one !== 'picture')) {
      const preset = shot(style);
      const lands = landsAt(preset);
      const early = weapon(staged(preset, lands * 0.1), style)!;
      const late = weapon(staged(preset, lands * 0.95), style)!;
      expect(far(early, HAND), style).toBeLessThan(150);
      expect(far(late, TARGET), style).toBeLessThan(150);
    }
  });

  it('is solid: its flat side looks across its length, both of length one', () => {
    for (const style of THROWN_STYLES) {
      for (const share of [0.2, 0.7, 1.05, 1.5, 2]) {
        const preset = shot(style, { grade: 3 });
        for (const { way, face } of staged(preset, landsAt(preset) * share).things) {
          expect(Math.hypot(way.x, way.y, way.z), style).toBeCloseTo(1, 3);
          expect(Math.hypot(face.x, face.y, face.z), style).toBeCloseTo(1, 3);
          expect(Math.abs(way.x * face.x + way.y * face.y + way.z * face.z), style).toBeLessThan(0.02);
        }
      }
    }
  });

  it('is left standing in the target, still once it has quivered', () => {
    const preset = shot('axe');
    const lands = landsAt(preset);
    const [then, later] = [700, 900].map((after) => weapon(staged(preset, lands + after), 'axe')!);
    expect(far(then, TARGET)).toBeLessThan(CELL * 1.5);
    expect(later.x).toBeCloseTo(then.x, 0);
    expect(later.way.x).toBeCloseTo(then.way.x, 1);
  });

  it('comes back to the hand and is gone, on its own or called', () => {
    for (const style of ['boomerang', 'spear', 'mallet']) {
      const preset = shot(style);
      const lands = landsAt(preset);
      let nearest = Infinity;
      for (let after = 200; after < 1000; after += 20) {
        const there = weapon(staged(preset, lands + after), style);
        if (there) nearest = Math.min(nearest, far(there, HAND));
      }
      expect(nearest, style).toBeLessThan(CELL * 1.2);
      expect(weapon(staged(preset, lands + 1700), style), style).toBeUndefined();
    }
  });

  it('waits where it struck before it is called back', () => {
    const preset = shot('spear');
    expect(far(weapon(staged(preset, landsAt(preset) + 300), 'spear')!, TARGET)).toBeLessThan(CELL * 2);
  });

  it('is on a chain from the hand all the way out and back', () => {
    const preset = shot('flail');
    const lands = landsAt(preset);
    for (const ms of [lands * 0.6, lands + 80, lands + 300]) {
      const links = staged(preset, ms).things.filter((thing) => thing.shape === 'link');
      expect(links.length).toBeGreaterThan(3);
      expect(Math.min(...links.map((link) => far(link, HAND)))).toBeLessThan(CELL * 0.4);
    }
  });

  it('leaves nothing standing where it goes up in a blast', () => {
    const preset = shot('kunai', { impactKind: 'burst' });
    expect(weapon(staged(preset, landsAt(preset) + 60), 'kunai')).toBeUndefined();
  });

  it('does as was chosen for it in place of its own way', () => {
    const preset = shot('axe', { thrownEnd: 'recalled' });
    expect(weapon(staged(preset, landsAt(preset) + 1700), 'axe')).toBeUndefined();
    const broken = shot('sword', { thrownEnd: 'breaks' });
    expect(weapon(staged(broken, landsAt(broken) + 30), 'sword')).toBeUndefined();
  });

  it('throws the picture chosen, turned as its tip points, and a card where there is none', () => {
    const preset = shot('picture', { thrownImageIdentifier: 'axe.png', thrownImageTurn: 90 });
    const at = landsAt(preset) * 0.5;
    const drawn = staged(preset, at, (identifier) => (identifier === 'axe.png' ? 'blob:axe' : ''));
    expect(weapon(drawn, 'picture')?.picture).toEqual({ url: 'blob:axe', turn: Math.PI / 2 });
    expect(
      weapon(
        staged(preset, at, () => ''),
        'card'
      )
    ).toBeDefined();
  });

  it('is gone by the time its look clears', () => {
    for (const style of THROWN_STYLES) {
      const preset = shot(style, { grade: 3 });
      expect(staged(preset, preset.duration + sceneLingerMsOf(preset)).things, style).toEqual([]);
    }
  });

  it('keeps within what may be drawn in a frame, thrown by the dozen at as many as it takes', () => {
    for (const seed of THROWN_SEEDS) {
      const preset = shot(seed.projectileStyle!, {
        grade: seed.grade,
        shots: seed.shots ?? 1,
        shotInterval: seed.shotInterval ?? 0,
        durationMs: seed.durationMs,
        impactKind: seed.impactKind,
        targeting: seed.targeting,
        maxTargets: seed.maxTargets,
      });
      const targets = Array.from({ length: seed.maxTargets }, (_unused, at) => ({
        identifier: '',
        x: 600,
        y: at * 150,
        z: 0,
      }));
      for (let ms = 0; ms < preset.duration; ms += 90) {
        const drawn = nothingStaged();
        stageEffect(preset, { ...cast, targets }, ms, { cellPx: CELL }, drawn);
        expect(drawn.things.length, seed.name).toBeLessThanOrEqual(EFFECT_FRAME_BUDGET.things);
        expect(drawn.motes.length, seed.name).toBeLessThanOrEqual(EFFECT_FRAME_BUDGET.motes);
        const points = drawn.ribbons.reduce((sum, ribbon) => sum + ribbon.points.length, 0);
        expect(points, seed.name).toBeLessThanOrEqual(EFFECT_FRAME_BUDGET.ribbonPoints);
      }
    }
  });

  it('comes with an effect of every kind but a picture of one’s own', () => {
    const offered = new Set(THROWN_SEEDS.map((seed) => seed.projectileStyle));
    expect(Object.keys(THROWN_LOOKS).filter((style) => !offered.has(style as never))).toEqual(['picture']);
  });
});

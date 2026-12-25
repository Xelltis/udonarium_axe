import { createEffectPreset, DEFAULT_EFFECT_PRESET_SEEDS } from '@axe/domain/effect/builtin-effect-presets';
import { type EffectCast } from '@axe/domain/effect/effect-cast';
import { type EffectKind, type SlashStyle } from '@axe/domain/effect/effect-kind';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { nothingStaged, type Staged } from '@axe/domain/effect/scene/choreography';
import { stageEffect } from '@axe/domain/effect/scene/effect-frame';
import { type EffectRibbon, type EffectThing } from '@axe/domain/effect/scene/effect-scene';

/* What the specs of the looks of a blade share: a preset of one, a cast of it from the east, and what it draws at a moment. */

export const CELL = 50;
/** Where the one target of a cast stands, and the caster, two cells to its east. */
export const TARGET = { x: 400, y: 300 };
export const CASTER = { x: 500, y: 300, z: 30 };

/** A cut of a form, in white and blue, of a grade and a length. */
export function cutOf(style: SlashStyle, durationMs = 2000, grade = 2): EffectPreset {
  const preset = bladePresetOf('slash', durationMs, grade);
  preset.slashStyle = style;
  return preset;
}

/** A preset of a kind of blade, in white and blue. */
export function bladePresetOf(kind: EffectKind, durationMs: number, grade = 2): EffectPreset {
  const preset = new EffectPreset('preset');
  preset.kind = kind;
  preset.grade = grade;
  preset.durationMs = durationMs;
  preset.staggerMs = 100;
  preset.colorPrimary = '#ffffff';
  preset.colorSecondary = '#7fd4ff';
  return preset;
}

/** The bundled effect of a name, as a room is given it. */
export function bundledOf(name: string): EffectPreset {
  return createEffectPreset(DEFAULT_EFFECT_PRESET_SEEDS.find((seed) => seed.name === name)!);
}

/** A cast on the target from the caster to its east, or from no one. */
export function castOnTarget(caster = true, seed = 11): EffectCast {
  return {
    presetIdentifier: 'preset',
    casterIdentifier: caster ? 'caster' : '',
    origin: caster ? CASTER : null,
    targets: [{ identifier: 't0', ...TARGET, z: 0 }],
    seed,
  };
}

/** What a cast draws a while after it starts, in seconds. */
export function stagedAt(preset: EffectPreset, cast: EffectCast, seconds: number): Staged {
  const drawn = nothingStaged();
  stageEffect(preset, cast, seconds * 1000, { cellPx: CELL }, drawn);
  return drawn;
}

/** How wide a band is at its widest. */
export function widestOf(ribbon: EffectRibbon): number {
  return typeof ribbon.widths === 'number' ? ribbon.widths : Math.max(...ribbon.widths);
}

/** The hard white edges among the bands drawn: laid as colour, white, and neither torn nor soft. */
export function hardEdgesOf(drawn: Staged): EffectRibbon[] {
  return drawn.ribbons.filter(
    (ribbon) => ribbon.blend === 'color' && ribbon.color === '#ffffff' && !ribbon.torn && !ribbon.soft
  );
}

/** The torn bands among those drawn: the wakes blades leave. */
export function wakesOf(drawn: Staged): EffectRibbon[] {
  return drawn.ribbons.filter((ribbon) => tornOf(ribbon) > 0);
}

/** How far a band is torn where it is torn the most. */
export function tornOf(ribbon: EffectRibbon): number {
  return typeof ribbon.torn === 'number' ? ribbon.torn : Math.max(0, ...(ribbon.torn ?? []));
}

/** How many points the bands of a crescent are drawn through, and those of a line or a seam laid straight through a target. */
export const CRESCENT_POINTS = 31;
export const CUT_POINTS = 9;

/** Whether a band is a sheet of a crescent: it lies the way the blade swept it. */
function sweptAsCrescent(ribbon: EffectRibbon | undefined): boolean {
  return ribbon?.points.length === CRESCENT_POINTS && ribbon.lies !== undefined;
}

/** The crescents drawn, one a stroke, paling to white at their edge; their rims and afterimages have no paler heart. */
export function crescentsOf(drawn: Staged): EffectRibbon[] {
  return drawn.ribbons.filter((ribbon) => sweptAsCrescent(ribbon) && ribbon.core !== undefined);
}

/** The crescents drawn and their afterimages, but not the dark rim laid under each crescent. */
export function crescentBodiesOf(drawn: Staged): EffectRibbon[] {
  return drawn.ribbons.filter((ribbon, index, all) => {
    const over = all[index + 1];
    const isRim = ribbon.core === undefined && sweptAsCrescent(over) && over.core !== undefined;
    return sweptAsCrescent(ribbon) && !isRim;
  });
}

/** Where the outer edge of a band that lies as it was swept is, at one of its points: the path of the blade itself. */
export function outerEdgeOf(ribbon: EffectRibbon, at: number): { x: number; y: number; z: number } {
  const wide = typeof ribbon.widths === 'number' ? ribbon.widths : ribbon.widths[at];
  const point = ribbon.points[at];
  const way = ribbon.lies![at];
  return { x: point.x + (way.x * wide) / 2, y: point.y + (way.y * wide) / 2, z: point.z + (way.z * wide) / 2 };
}

/** The swords drawn, solid, but not the afterimages of one. */
export function swordsOf(drawn: Staged): EffectThing[] {
  return drawn.things.filter((thing) => (thing.shape === 'sword' || thing.shape === 'greatsword') && !thing.ghost);
}

/** The point of a solid thing: its far end along the way it runs. */
export function tipOf(thing: EffectThing): { x: number; y: number; z: number } {
  const half = thing.size / 2;
  return { x: thing.x + thing.way.x * half, y: thing.y + thing.way.y * half, z: thing.z + thing.way.z * half };
}

/** The straight bands laid through a target that are white all through: the lines of impacts and the hearts of seams. */
export function whiteLinesOf(drawn: Staged): EffectRibbon[] {
  return hardEdgesOf(drawn).filter((ribbon) => ribbon.points.length === CUT_POINTS);
}

/** The seams open on a target: the straight bands of a blade's colour with a paler heart, which the line of an impact, white at heart, is not. */
export function seamsOf(drawn: Staged): EffectRibbon[] {
  return drawn.ribbons.filter(
    (ribbon) =>
      ribbon.points.length === CUT_POINTS &&
      ribbon.core !== undefined &&
      ribbon.core !== '#ffffff' &&
      ribbon.blend === 'color'
  );
}

/** How far a straight band reaches from end to end. */
export function lengthOf(ribbon: EffectRibbon): number {
  const from = ribbon.points[0];
  const to = ribbon.points[ribbon.points.length - 1];
  return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
}

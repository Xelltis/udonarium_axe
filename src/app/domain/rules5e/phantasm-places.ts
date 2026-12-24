import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { Festering } from '@axe/domain/rules5e/rules-data';

/** How far off its caster what stays where it is put may be put, where its spell does not say. */
const NEAR = 60;

/**
 * What goes on harming somebody, with where it is put, for what stays there (see `Festering.stands`): in any space its
 * caster picks within the range of its spell, as large as it is, or by itself where the one it is for stands, and as
 * high up as that one is.
 */
export function placedFor(
  battle: Battle,
  target: Fighter,
  given: Festering,
  { name, by }: { readonly name: string; readonly by: string }
): NonNullable<EffectOn['festers']> {
  if (!given.stands) return { ...given };
  const { grid } = battle.ground;
  const caster = fighterOf(battle, by) ?? target;
  const span = given.stands.feet / FEET_A_CELL;
  const { up } = target;
  const range = battle.spellOf(name)?.range;
  const within = typeof range === 'number' ? Math.max(range, FEET_A_CELL) : NEAR;
  const feetTo = (from: Fighter, at: number): number => feetBetween(grid, { ...from, up }, { at, span, up });
  const fits = (at: number): boolean => footprintOf(grid, { at, span }).length === span * span;
  const offOf = (at: number): number => (at === target.at ? -1 : feetTo(target, at));
  const spots = Array.from({ length: grid.cols * grid.rows }, (_, at) => at)
    .filter((at) => fits(at) && feetTo(caster, at) <= within)
    .sort((a, b) => offOf(a) - offOf(b) || a - b);
  const about = { is: 'puts', who: caster.id, at: target.id, name, span } as const;
  const options = spots.map((cell): AskOption => ({ id: `${cell}`, name: '', cell }));
  const itself = spots[0] ?? target.at;
  const pick = spots.length > 0 ? decide(battle, caster, about, options, () => `${itself}`) : '';
  const at = spots.find((one) => `${one}` === pick) ?? itself;
  return { ...given, place: { at, span, ...(up ? { up } : {}) } };
}

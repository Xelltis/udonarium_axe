import type { Battle, StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfSnare } from '@axe/domain/rules5e/floor-facts';
import { isSet } from '@axe/domain/rules5e/snares';
import { thingsIn } from '@axe/domain/rules5e/struck-things';

/**
 * What a spell that outlines things in light leaves (see `Spell.outlines`): the cells of every thing in its area that
 * nobody wears or carries, each of which sheds its light from there for as long as the spell lasts; nothing where there
 * is no thing there.
 */
export function outlineIn(battle: Battle, left: StandingSpell, area: readonly number[]): StandingSpell | undefined {
  const { floor, snares = [], dropped = [], edition } = battle;
  const kegs = snares.filter((one) => one.kind === 'keg' && isSet(edition, one)).flatMap(cellsOfSnare);
  const points = [
    ...thingsIn(battle, area, false).flatMap(({ spots }) => spots.map(({ at }) => at)),
    ...(floor?.things() ?? []).flatMap(({ cells }) => cells),
    ...dropped.flatMap(({ at, on }) => (on === undefined ? [at] : [])),
    ...kegs,
  ].filter((cell) => area.includes(cell));
  return points.length > 0 ? { ...left, points: [...new Set(points)] } : undefined;
}

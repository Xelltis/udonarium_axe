import { type CastBoard, isStage } from '@axe/domain/tabletop/cast-place/cast-place';
import type { StageGround } from '@axe/domain/tabletop/cast-place/stage-ground';

/**
 * What says who is in the scene besides where the pieces stand: the table, the size of its cells, its
 * benches, and its stages where each lies. Another mark means it changed under the pieces.
 */
export function castGroundMark(
  table: { readonly identifier: string; readonly gridSize: number } | null,
  places: readonly (CastBoard & StageGround)[]
): string {
  if (!table || places.length < 1) return '';
  const marks = places.map((place) => {
    if (!isStage(place)) return `${place.identifier}:${place.place}`;
    const { identifier, location, width, height, rotate } = place;
    return [identifier, place.place, location.x, location.y, width, height, rotate].join(':');
  });
  return [table.identifier, table.gridSize, ...marks.sort()].join('|');
}

/** The names of those who came or went in the order given, one that several go by said once with how many. */
export function gatheredNames(names: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => (count > 1 ? `${name}×${count}` : name)).join('、');
}

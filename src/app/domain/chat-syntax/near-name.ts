import { foldForSearch } from '@axe/core/util/search-fold';

/**
 * The name among those a speaker answers that a name nothing answers was most likely meant as, or
 * null where none is close. A name is close when it reads the same once full-width letters, case and
 * the kind of kana are set aside, or else when one character added, taken away or changed makes it
 * the same; the first of the closest is taken. A name of one character has no name one character
 * away from it that it could be told apart from, so only the first kind of closeness counts for it.
 */
export function nearestName(name: string, candidates: Iterable<string>): string | null {
  const folded = foldForSearch(name);
  let nearest: string | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    if (candidate === name) continue;
    const distance = foldedDistance(folded, foldForSearch(candidate));
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  if (nearestDistance === 0) return nearest;
  return nearestDistance === 1 && [...folded].length > 1 ? nearest : null;
}

/**
 * How many characters must be added, taken away or changed to make one folded name the other,
 * counted only as far as 2, which is already too far for a name to be meant as the other.
 */
function foldedDistance(a: string, b: string): number {
  const left = [...a];
  const right = [...b];
  if (Math.abs(left.length - right.length) > 1) return 2;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const changed = previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1);
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, changed));
    }
    previous = current;
  }
  return Math.min(previous[right.length], 2);
}

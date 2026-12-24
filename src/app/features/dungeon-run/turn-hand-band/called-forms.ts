import type { HandUse } from '@axe/domain/rules5e/hand';
import { readCallWay } from '@axe/domain/rules5e/summons';

/**
 * The ways of calling somebody up to choose what comes by, one for each creature it may be: of the kind of the way
 * taken up, as far as that may be of it, and of the first there is where nothing says.
 */
export function calledFormsOf(ways: readonly HandUse[], armed: HandUse): HandUse[] {
  const { type } = readCallWay(armed.way ?? '');
  const byForm = new Map<string, HandUse>();
  for (const one of ways) {
    const read = readCallWay(one.way ?? '');
    if (!byForm.has(read.id) || (type !== undefined && read.type === type)) byForm.set(read.id, one);
  }
  return [...byForm.values()];
}

/** The ways of calling the creature of the way taken up, one for each kind that may be of; none where it is of its own. */
export function calledKindsOf(ways: readonly HandUse[], armed: HandUse): HandUse[] {
  const { id } = readCallWay(armed.way ?? '');
  return ways.filter(({ way = '' }) => {
    const read = readCallWay(way);
    return read.id === id && read.type !== undefined;
  });
}

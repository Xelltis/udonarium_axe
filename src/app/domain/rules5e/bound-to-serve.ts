import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { EffectFrom } from '@axe/domain/rules5e/harm';
import { takeSide } from '@axe/domain/rules5e/swaying';

/**
 * Has a creature be bound to serve whoever bound it for as long as that lasts (see `HitEffect.serves`): one another spell
 * called up stays for as long as that where it would have gone before, and heeds whoever bound it; any other takes their
 * side, does as it is told, and is its own again as the time is over.
 */
export function bindToServe(battle: Battle, by: Fighter, target: Fighter, from: EffectFrom): Beat[] {
  const { turns = Infinity } = from;
  const called = target.effects.find(({ binds }) => binds);
  if (called) {
    called.turns = Math.max(called.turns ?? 0, turns);
    called.tied = undefined;
    if (called.from !== by.id) called.from = by.id;
    target.calledBy = by.id;
  }
  target.effects.push({ name: from.name, from: by.id, turns, sways: true, commanded: 'inTurn' });
  return [{ is: 'boon', who: target.id, name: from.name, on: true }, ...takeSide(battle, target)];
}

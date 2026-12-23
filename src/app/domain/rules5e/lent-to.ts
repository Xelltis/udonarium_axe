import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canSee } from '@axe/domain/rules5e/conditions';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';

/**
 * What a spell gives its caster, with whom else near it the caster has it take in, for one that says so (see
 * `Lent.chosen`): any of its own side and of those it sees, picked one after another till it wants no more of them, or
 * all of its own side where it picks none, as it does by itself.
 */
export function lentAsChosen(battle: Battle, caster: Fighter, name: string, gives: BoonGiven): BoonGiven {
  const { lends } = gives;
  if (!lends?.chosen) return gives;
  const others = battle.fighters
    .filter((one) => one !== caster && !one.dead && !one.gone)
    .filter((one) => one.side === caster.side || canSee(battle, caster, one))
    .sort((a, b) => Number(a.side !== caster.side) - Number(b.side !== caster.side));
  const picked: string[] = [];
  while (picked.length < others.length) {
    const options = others.filter(({ id }) => !picked.includes(id)).map(({ id }): AskOption => ({ id, name, who: id }));
    const pick = decide(battle, caster, { is: 'takesIn', who: caster.id, name }, options, () => PASS);
    if (pick === PASS) break;
    picked.push(pick);
  }
  return picked.length > 0 ? { ...gives, lends: { ...lends, only: picked } } : gives;
}

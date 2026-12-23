import type { AskOption } from '@axe/domain/rules5e/asking';
import { decide, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { canSee, dropEffects } from '@axe/domain/rules5e/conditions';
import type { BoonGiven, ConditionName, StirredBy } from '@axe/domain/rules5e/rules-data';

/** What a calmed mind is freed from, and proof against. */
export const CALMED: readonly ConditionName[] = ['charmed', 'frightened'];

/** What is done to somebody whose feelings are calmed: freed from charm and fright, or made indifferent to its foes. */
const WAYS = ['steadies', 'soothes'] as const;

/**
 * What a spell that calms feelings gives somebody it takes hold of (see `HitEffect.calms`), as its caster likes for each
 * of them: what keeps them from being charmed and frightened, laying aside what does that to them; or no more hostility
 * to those of its foes the caster picks. By itself it does the first to its own side, and the second to its foes. The
 * older book has it lay aside whatever does that while it lasts, and the newer one has nothing new do so at all; either
 * has it lay aside what bears on a mind gone mad or frayed as well.
 */
export function calmed(battle: Battle, by: Fighter, target: Fighter, name: string, stirredBy: StirredBy): BoonGiven {
  const options = WAYS.map((way): AskOption => ({ id: way, name, way }));
  const itself = (): string => (target.side === by.side ? 'steadies' : 'soothes');
  const pick = decide(battle, by, { is: 'ways', who: by.id, at: target.id, name }, options, itself);
  if (pick === 'steadies' || (pick !== 'soothes' && itself() === 'steadies'))
    return {
      proofAgainst: [...CALMED],
      suspends: battle.edition === '5.1' ? 'later' : true,
      stillsMad: true,
    };
  return { indifferentTo: leftAlone(battle, by, target, name), stirredBy };
}

/**
 * Those a calmed creature is made indifferent to, which its calmer picks one after another among all it is hostile to
 * till it wants no more of them: all of them where it picks none, as it does by itself.
 */
function leftAlone(battle: Battle, by: Fighter, target: Fighter, name: string): string[] {
  const hostile = battle.fighters
    .filter(({ side, dead, gone }) => side !== target.side && !dead && !gone)
    .map(({ id }) => id);
  const picked: string[] = [];
  while (hostile.length > 1 && picked.length < hostile.length) {
    const options = hostile.filter((id) => !picked.includes(id)).map((id): AskOption => ({ id, name, who: id }));
    const pick = decide(battle, by, { is: 'calms', who: by.id, at: target.id, name }, options, () => PASS);
    if (pick === PASS) break;
    picked.push(pick);
  }
  return picked.length > 0 ? picked : hostile;
}

/**
 * Has those made indifferent to others (see `BoonGiven.indifferentTo`) be so no more as one of them is attacked or
 * harmed, and as one of their side is harmed before their eyes.
 */
export function stirUp(battle: Battle, target: Fighter, by: StirredBy): Beat[] {
  const isStirred = (one: Fighter): boolean =>
    one === target || (by === 'harm' && one.side === target.side && isUp(one) && canSee(battle, one, target));
  return battle.fighters.flatMap((one) =>
    one.effects.some(({ boon }) => boon?.indifferentTo) && isStirred(one)
      ? dropEffects(one, ({ boon }) => boon?.indifferentTo !== undefined && (by === 'harm' || boon.stirredBy === by))
      : []
  );
}

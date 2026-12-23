import { type AskOption, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, fighterOf } from '@axe/domain/rules5e/battle';

/**
 * Has whoever invested its familiar with a measure of its might grant that resistance against what it is about to be
 * dealt, with a reaction: nothing where it is none such, or does not. One left to itself does so where the familiar would
 * drop, or lose half of its hit points and more.
 */
export function grantResistance(battle: Battle, familiar: Fighter, { by, name, total }: AboutToHarm): Beat[] {
  const caller = familiar.familiar ? fighterOf(battle, familiar.calledBy ?? '') : undefined;
  const invests = caller?.creature.traits?.find(({ does }) => does === 'bidsQuickly');
  if (!caller || !invests || total < 1 || familiar.dead || !canReact(caller)) return [];
  const option: AskOption = { id: invests.name, name: invests.name, reaction: true };
  const about = { is: 'damage', who: by ?? familiar.id, at: familiar.id, name, total } as const;
  if (!decides(battle, caller, about, option, () => total >= familiar.hp || total * 2 >= familiar.maxHp)) return [];
  caller.reacted = true;
  return [{ is: 'use', who: caller.id, name: invests.name, as: 'reaction', targets: [familiar.id] }];
}

/** What a familiar is about to be dealt, in all, by whom and by what. */
interface AboutToHarm {
  readonly by?: string;
  readonly name: string;
  readonly total: number;
}

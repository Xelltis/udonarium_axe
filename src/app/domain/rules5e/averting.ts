import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects, isSurprised } from '@axe/domain/rules5e/conditions';
import type { CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { chanceOfFace } from '@axe/domain/rules5e/rules-dice';

/** Keeping one's eyes off somebody till one's next turn, and looking at them again before that. */
export const LOOKS_AWAY = 'Look Away';
export const LOOKS_AGAIN = 'Look Again';

/** How likely it has to be that it fails the save for one left to itself to look away. */
const TOO_LIKELY = 0.4;

/**
 * Has a fighter look away from a creature about to ask a save of it by being looked at, where that lets one (see
 * `CreatureTrait.averts`) and it is not surprised: it is not asked, and is till its next turn what looking away comes
 * to. Nothing where it does not.
 */
export function avertEyes(battle: Battle, source: Fighter, fighter: Fighter, trait: CreatureTrait): Beat[] | null {
  const { averts, name, save, dc = 0 } = trait;
  if (!averts || !save || isSurprised(fighter) || hasBoon(fighter, 'stares')) return null;
  const { mode, bonus, lost, sure } = saveOddsOf(battle, fighter, save, { name, by: source.id });
  const fails = lost ? 1 : sure ? 0 : 1 - chanceOfFace(dc - bonus, mode);
  const option = { id: LOOKS_AWAY, name: LOOKS_AWAY };
  const about = { is: averts === 'unseen' ? 'gazes' : 'appears', who: source.id, name } as const;
  if (!decides(battle, fighter, about, option, () => fails >= TOO_LIKELY)) return null;
  fighter.effects.push({ name: LOOKS_AWAY, from: source.id, averts, until: 'targetStart' });
  return [{ is: 'use', who: fighter.id, name: LOOKS_AWAY, as: 'trait', targets: [source.id] }];
}

/** Whether a fighter keeps its eyes off somebody it may look at again before its next turn. */
export function mayLookAgain({ effects }: Fighter): boolean {
  return effects.some(({ averts }) => averts === 'unseen');
}

/** Has a fighter look again at all it kept its eyes off, and tells whom those are. */
export function lookBack(battle: Battle, fighter: Fighter): { beats: Beat[]; at: Fighter[] } {
  const from = new Set(fighter.effects.flatMap((one) => (one.averts === 'unseen' ? [one.from] : [])));
  const at = battle.fighters.filter(({ id }) => from.has(id));
  const beats = dropEffects(fighter, ({ averts }) => averts === 'unseen');
  const targets = at.map(({ id }) => id);
  return { beats: [{ is: 'use', who: fighter.id, name: LOOKS_AGAIN, as: 'trait', targets }, ...beats], at };
}

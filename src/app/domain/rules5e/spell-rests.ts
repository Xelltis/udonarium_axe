import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { restShort } from '@axe/domain/rules5e/resting';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What a creature that has rested by a spell is counted under, till it has rested long. */
function countedAs(spell: string): string {
  return `rested:${spell}`;
}

/**
 * Whether a creature has rested by a spell since its last long rest, which such a spell does for it no more than once.
 */
export function hasRestedBy({ used }: Pick<Fighter, 'used'>, spell: string | undefined): boolean {
  return spell !== undefined && (used[countedAs(spell)] ?? 0) > 0;
}

/**
 * Has a creature have what a short rest gives by a spell (see `Spell.rests`), which is one it does no longer do
 * anything for till that creature has rested long. What it has back of its own hit dice is told as healing.
 */
export function restBySpell(battle: Battle, caster: Fighter, target: Fighter, spell: string, draw: Draw): Beat[] {
  if (hasRestedBy(target, spell)) return [];
  target.used[countedAs(spell)] = 1;
  if (target.hp <= 0) return [];
  const before = target.hp;
  const thrown = restShort(target, draw);
  const beats: Beat[] = [{ is: 'rests', who: target.id, name: spell }];
  if (!thrown) return beats;
  const amount = target.hp - before;
  return [
    ...beats,
    { is: 'heal', who: target.id, by: caster.id, name: spell, amount, hp: target.hp, thrown: [thrown] },
  ];
}

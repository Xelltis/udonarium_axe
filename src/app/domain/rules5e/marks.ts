import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { allOn, dropEffects } from '@axe/domain/rules5e/conditions';
import { endSpell } from '@axe/domain/rules5e/save-holds';

/** What of a spell that marks somebody lies on that one. */
function markOf({ spell, from }: StandingSpell): (one: Fighter['effects'][number]) => boolean {
  return (one) => one.name === spell && one.from === from;
}

/**
 * Tells of each mark that goes on to another as the one it is on falls (see `StaysAsked.fallen`) whether that one has:
 * from then on its caster may move it, one that has to wait for a later turn not on the turn of its own it fell on. A
 * mark taken off one that has not fallen ends its spell.
 */
export function settleMarks(battle: Battle): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    const { marks, from, spell, fallen } = standing;
    const marked = marks === undefined || fallen ? undefined : fighterOf(battle, marks);
    if (!marked) continue;
    if (marked.dead || marked.hp <= 0) {
      standing.fallen = true;
      if (battle.turn === from) standing.round = battle.round;
    } else if (!allOn(marked).some(markOf(standing))) {
      beats.push(...endSpell(battle, from, spell, standing));
    }
  }
  return beats;
}

/** Moves a mark from the one it was on, which has fallen, to another its caster has it go on to. */
export function moveMark(battle: Battle, standing: StandingSpell, onto: Fighter): Beat[] {
  const before = fighterOf(battle, standing.marks ?? '');
  standing.marks = onto.id;
  delete standing.fallen;
  return before ? dropEffects(before, markOf(standing)) : [];
}

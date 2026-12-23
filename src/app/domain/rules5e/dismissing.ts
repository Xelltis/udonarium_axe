import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { allOn, dropEffects, isHeldBack } from '@axe/domain/rules5e/conditions';
import type { CreatureAction, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';

/**
 * A spell of a caster's own it may put an end to, by its id, or what something it wears or holds does for it, by the
 * name of that, and what of its turn that takes.
 */
export interface Dismissal {
  readonly spell: string;
  readonly takes: 'action' | 'bonus' | 'nothing';
}

/** When what a spell laid ends that goes on though the spell itself is over: in its own time, or cured. */
const IN_ITS_OWN_TIME: readonly EffectOn['until'][] = ['minute', 'hour', 'cured'];

/** Whether something that lies on a creature is a spell of a caster's as it goes on, and not what that did for good. */
function isOf(caster: Fighter, { from, until, binds, isFading, hold, boon }: EffectOn): boolean {
  if (from !== caster.id || isFading) return false;
  if (binds || hold || boon) return !IN_ITS_OWN_TIME.includes(until);
  return until !== undefined && !IN_ITS_OWN_TIME.includes(until);
}

/**
 * Whether a caster may put an end to a spell of its own before its time, and whether that takes its action: by the newer
 * rules to any that lasts some time, which takes nothing, and by either to those that say so, which takes an action.
 */
function dismissedBy({ edition }: Battle, { id, lasts, notSpell, dismissed }: Spell): Dismissal | undefined {
  if (dismissed) return { spell: id, takes: 'action' };
  if (notSpell) return undefined;
  return edition === '5.2.1' && lasts !== null && lasts > 0 ? { spell: id, takes: 'nothing' } : undefined;
}

/** What a creature wears or holds that goes on for it and that it may put an end to (see `SmallAction.quits`). */
function quitted(fighter: Fighter): Dismissal[] {
  const { actions = [], bonus = [] } = fighter.creature;
  return [...actions, ...bonus].flatMap((one): Dismissal[] => {
    if (one.kind !== 'gives' || !one.quits || !isGoingOn(fighter, one)) return [];
    const { takes, landed } = one.quits;
    return landed && (fighter.up ?? 0) > 0 ? [] : [{ spell: one.name, takes }];
  });
}

/** Whether what something does for whoever wears or holds it goes on for them now. */
export function isGoingOn(fighter: Fighter, { name }: Pick<CreatureAction, 'name'>): boolean {
  return allOn(fighter).some(isDoneBy(name));
}

/** Whether an effect is what something a creature wears or holds does for it, and not what that leaves as it is over. */
function isDoneBy(name: string): (effect: EffectOn) => boolean {
  return (effect) => effect.name === name && !effect.boon?.sinks;
}

/**
 * What a creature has going on that it may put an end to before its time: the spells it cast (see `dismissedBy`), those
 * standing and those that lie on anybody, but for the one it concentrates on, which it may let go of at any time; and
 * what the things it wears and holds do for it.
 */
export function dismissable(battle: Battle, caster: Fighter): Dismissal[] {
  if (!canAct(caster)) return [];
  const standing = [...battle.standing, ...(battle.aside ?? [])].filter(
    ({ from, forGood, settled }) => from === caster.id && !forGood && !settled
  );
  const laid = battle.fighters.flatMap((one) => allOn(one).filter((effect) => isOf(caster, effect)));
  const names = new Set([...standing.map(({ spell }) => spell), ...laid.map(({ name }) => name)]);
  return [...names]
    .flatMap((name) => {
      const spell = name === caster.holding ? undefined : battle.spellOf(name);
      return (spell && dismissedBy(battle, spell)) ?? [];
    })
    .concat(quitted(caster));
}

/**
 * Has what a thing let out lie on where it is as whoever let it out puts an end to it, for as long as that takes to be
 * gone (see `Spell.lingers`); it answers whether it does.
 */
function settleWhereItIs(battle: Battle, left: StandingSpell): boolean {
  const { lingers } = battle.spellOf(left.spell) ?? {};
  const caster = fighterOf(battle, left.from);
  if (!lingers || !caster) return false;
  left.cells = [...new Set([...footprintOf(battle.ground.grid, caster), ...cellsOfStanding(battle, left)])];
  left.centre = caster.at;
  left.turns = lingers;
  left.settled = true;
  return true;
}

/**
 * Has one left to itself put an end, once a fight is won, to what goes on for it out of the minutes a thing it wears has
 * left (see `SmallAction.byMinutes`), for those to be there in the next.
 */
export function spareMinutes(battle: Battle, fighter: Fighter): Beat[] {
  if (!(battle.asking?.byItself(fighter) ?? true)) return [];
  const { actions = [], bonus = [] } = fighter.creature;
  const byMinutes = [...actions, ...bonus].filter((one) => one.kind === 'gives' && one.byMinutes);
  const now = quitted(fighter).filter(({ spell }) => byMinutes.some(({ name }) => name === spell));
  return now.flatMap(({ spell }): Beat[] => [
    { is: 'dismisses', who: fighter.id, spell },
    ...dropEffects(fighter, isDoneBy(spell)),
  ]);
}

/** Whether a creature may put an end to something of its own as things stand: with what that takes of its turn left. */
export function mayDismiss(caster: Fighter, { takes }: Dismissal): boolean {
  const { action, bonus, pledged } = caster.spent;
  if (takes === 'nothing') return true;
  return !(takes === 'action' ? action || pledged : bonus) && !isHeldBack(caster, takes);
}

/** Has a creature put an end to something of its own, with all that comes of it, where it may (see `dismissable`). */
export function dismiss(battle: Battle, caster: Fighter, name: string, draw: Draw): Beat[] {
  const one = dismissable(battle, caster).find(({ spell }) => spell === name);
  if (!one || !mayDismiss(caster, one)) return [];
  if (one.takes !== 'nothing') caster.spent[one.takes] = true;
  const beats: Beat[] = [{ is: 'dismisses', who: caster.id, spell: name }];
  if (quitted(caster).some(({ spell }) => spell === name)) {
    return [...beats, ...dropEffects(caster, isDoneBy(name)), ...settleStanding(battle, draw)];
  }
  const left = battle.standing.find(({ spell, from }) => spell === name && from === caster.id);
  if (left && settleWhereItIs(battle, left)) return [...beats, ...settleStanding(battle, draw)];
  beats.push(...endSpell(battle, caster.id, name));
  for (const other of battle.fighters) {
    beats.push(...dropEffects(other, (effect) => effect.name === name && isOf(caster, effect)));
  }
  return [...beats, ...settleStanding(battle, draw)];
}

import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { reachesMind } from '@axe/domain/rules5e/bared-thoughts';
import {
  type Battle,
  type Beat,
  type EffectOn,
  type Fighter,
  fighterOf,
  isBloodied,
  isUp,
  type StandingSpell,
} from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { isUnread } from '@axe/domain/rules5e/closed-minds';
import { canSee, dropEffects, hasCondition, scoreOf } from '@axe/domain/rules5e/conditions';
import { type EffectFrom, grant } from '@axe/domain/rules5e/harm';
import type { DamageKind, SmallAction, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import type { Learnt } from '@axe/domain/rules5e/telling';
import { tonguesOf } from '@axe/domain/rules5e/tongues';

/** What a spell that reads minds may do: feel for them about its caster, read one, or probe deeper into that one. */
export const MIND_WORKS = ['sensesMinds', 'readsMind', 'probesMind'] as const;
export type MindWork = (typeof MIND_WORKS)[number];

/** Whom a spell that goes on reading minds has to do with, for its caster. */
export interface MindsReached {
  /** Whose mind its caster has its attention on, and the round it read that in. */
  readonly on?: string;
  readonly round?: number;
  /** Those whose minds it felt without seeing them, whom it may read unseen from then on. */
  readonly felt?: readonly string[];
}

/** One thing on somebody's mind, as far as the rules know what there is on it. */
export type Thought =
  | { readonly is: 'fears' | 'fond' | 'foe'; readonly who: string }
  | { readonly is: 'spell'; readonly name: string }
  | { readonly is: 'asleep' | 'hurt' | 'calm' }
  /** The kinds of harm it dreads, which looms large in its mind. */
  | { readonly is: 'dreads'; readonly kinds: readonly DamageKind[] };

/** How near a mind has to be to be felt or read, in feet. */
export const MIND_FEET = 30;
/** The most Intelligence a creature has that the older spell does nothing to. */
const DULL_INT = 3;

/** Whether there is anything to a mind for the spell: a language it knows, or speaks by the older rules, and wits. */
export function hasThoughts({ edition }: Battle, one: Fighter): boolean {
  if (tonguesOf(one).length < 1) return false;
  return edition !== '5.1' || (scoreOf(one, 'int') > DULL_INT && !one.creature.mute);
}

/**
 * Whether somebody may turn its attention to the mind of another by a spell: one it sees, or has felt as that went `on`,
 * that is near enough.
 */
export function mayReadMind(
  battle: Battle,
  caster: Fighter,
  target: Fighter,
  on?: Pick<StandingSpell, 'minds'>
): boolean {
  if (target === caster || target.dead || target.gone) return false;
  if (feetBetween(battle.ground.grid, caster, target) > MIND_FEET) return false;
  if (canSee(battle, caster, target)) return true;
  return on?.minds?.felt?.includes(target.id) === true && reachesMind(battle.ground, caster, target);
}

/**
 * Whether somebody may probe deeper into the mind a spell has its attention on, which has to be near enough: by the
 * newer rules on the turn after the one it was read on, and any time where no fight is on.
 */
export function mayProbe(battle: Battle, caster: Fighter, on: Pick<StandingSpell, 'minds'>): boolean {
  const { minds } = on;
  const target = minds?.on === undefined ? undefined : fighterOf(battle, minds.on);
  if (!target || !mayReadMind(battle, caster, target, on)) return false;
  return battle.edition === '5.1' || battle.leisure === true || minds?.round === battle.round - 1;
}

/** Does what a spell that reads minds does, for the spell as it goes on or as it is cast. */
export function workOnMinds(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  does: MindWork,
  { on, target, from }: { readonly on: StandingSpell; readonly target?: Fighter; readonly from: EffectFrom },
  draw: Draw
): Beat[] {
  if (!battle.standing.includes(on)) battle.standing.push(on);
  const tell = (learnt: Learnt): Beat => ({ is: 'learns', who: caster.id, name: spell.id, learnt });
  if (does === 'sensesMinds') {
    const felt = mindsAbout(battle, caster, spell);
    on.minds = { ...on.minds, felt: [...new Set([...(on.minds?.felt ?? []), ...felt.map(({ id }) => id)])] };
    return [tell({ is: 'minds', many: felt.length })];
  }
  if (does === 'readsMind') {
    if (!target || !mayReadMind(battle, caster, target, on)) return [];
    const left = leaveMind(battle, on, target);
    on.minds = { ...on.minds, on: target.id, round: battle.round };
    return [...left, tell(readMind(battle, caster, target, spell))];
  }
  const known = on.minds?.on === undefined ? undefined : fighterOf(battle, on.minds.on);
  if (!known || !mayProbe(battle, caster, on)) return [];
  if (!isOpen(battle, caster, known, spell)) return [tell({ is: 'mindless', of: known.id })];
  const against = { name: spell.id, by: caster.id, spell: true };
  const { made, beat } = rollSave(battle, known, 'wis', on.dc, against, draw);
  if (made) return [beat, ...endSpell(battle, caster.id, spell.id)];
  return [
    beat,
    tell({ is: 'mind', of: known.id, deep: true, thoughts: thoughtsOf(battle, known, true) }),
    ...grant(battle, known, { probed: true, until: 'spell' }, { ...from, turns: on.turns }, draw),
  ];
}

/** Has a spell leave the mind it probed as its caster turns to another, for which that one can do nothing any more. */
function leaveMind(battle: Battle, { spell, from, minds }: StandingSpell, to: Fighter): Beat[] {
  const last = minds?.on === undefined || minds.on === to.id ? undefined : fighterOf(battle, minds.on);
  return last ? dropEffects(last, (one) => one.boon?.probed === true && one.name === spell && one.from === from) : [];
}

/** Whether a mind has thoughts to read that nothing keeps from its reader. */
function isOpen(battle: Battle, caster: Fighter, target: Fighter, { id }: Spell): boolean {
  return hasThoughts(battle, target) && !isUnread(battle, target, { by: caster.id, name: id });
}

/** What is most on somebody's mind, or that nothing of it is to be read. */
function readMind(battle: Battle, caster: Fighter, target: Fighter, spell: Spell): Learnt {
  if (!isOpen(battle, caster, target, spell)) return { is: 'mindless', of: target.id };
  return { is: 'mind', of: target.id, thoughts: thoughtsOf(battle, target) };
}

/**
 * Those whose thoughts are felt about somebody, whom it does not see: near enough, with no wall between, and with
 * nothing that keeps where they are, or what they think, to themselves.
 */
function mindsAbout(battle: Battle, caster: Fighter, { id: name }: Spell): Fighter[] {
  return [...battle.fighters, ...(battle.about ?? [])].filter(
    (one) =>
      one !== caster &&
      isUp(one) &&
      feetBetween(battle.ground.grid, caster, one) <= MIND_FEET &&
      !canSee(battle, caster, one) &&
      hasThoughts(battle, one) &&
      reachesMind(battle.ground, caster, one) &&
      !isUnread(battle, one, { by: caster.id, name }, ['thoughts', 'place'])
  );
}

/**
 * What is on somebody's mind as far as the rules know of it: whom it fears or is fond of, the spell it keeps up, its
 * wounds, and the nearest of its enemies it sees; and where its mind is read `deep`ly, the harm it dreads.
 */
function thoughtsOf(battle: Battle, target: Fighter, deep = false): Thought[] {
  if (hasCondition(target, 'unconscious')) return [{ is: 'asleep' }];
  const by = (condition: 'frightened' | 'charmed'): string[] => [
    ...new Set(
      target.effects.flatMap((one) => (one.condition === condition && one.from !== target.id ? [one.from] : []))
    ),
  ];
  const enemies = battle.leisure
    ? []
    : battle.fighters
        .filter((one) => one.side !== target.side && isUp(one) && canSee(battle, target, one))
        .sort((a, b) => feetBetween(battle.ground.grid, target, a) - feetBetween(battle.ground.grid, target, b));
  const { vulnerable = [] } = target.creature;
  const thoughts: Thought[] = [
    ...by('frightened').map((who): Thought => ({ is: 'fears', who })),
    ...by('charmed').map((who): Thought => ({ is: 'fond', who })),
    ...(target.holding === undefined ? [] : [{ is: 'spell', name: target.holding } as const]),
    ...(isBloodied(target) ? [{ is: 'hurt' } as const] : []),
    ...enemies.slice(0, 1).map(({ id: who }): Thought => ({ is: 'foe', who })),
  ];
  const dread: Thought[] = deep && vulnerable.length > 0 ? [{ is: 'dreads', kinds: vulnerable }] : [];
  return [...(thoughts.length > 0 ? thoughts : [{ is: 'calm' } as const]), ...dread];
}

/** What lies on somebody whose mind another probes, which it may put an end to (see {@link shutOut}). */
function probeOn({ effects }: Fighter): EffectOn | undefined {
  return effects.find(({ boon }) => boon?.probed);
}

/** What somebody whose mind is probed may do about it with its action. */
export function unreadsOf(battle: Battle, fighter: Fighter): SmallAction[] {
  const probe = probeOn(fighter);
  const spell = probe && battle.spellOf(probe.name);
  return spell ? [{ kind: 'unreads', name: spell.id, text: spell.text }] : [];
}

/**
 * Has somebody whose mind is probed try to shut the one probing it out, which ends the spell: by a check of
 * intelligence against that one’s, by the older rules, and by one of arcana against the difficulty of the spell by the
 * newer.
 */
export function shutOut(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const probe = probeOn(fighter);
  if (!probe) return [];
  const { name, from: by } = probe;
  const reader = battle.edition === '5.1' ? fighterOf(battle, by) : undefined;
  const against = reader && rollCheck(battle, reader, { ability: 'int', name, at: fighter.id }, draw);
  const spellDc = battle.standing.find((one) => one.from === by && one.spell === name)?.dc ?? 10;
  const dc = against ? against.total + 1 : spellDc;
  const skill = against ? {} : { skill: 'arcana' };
  const roll = rollCheck(battle, fighter, { ability: 'int', ...skill, dc, name, at: by }, draw);
  const made = roll.total >= dc;
  const contest = reader && against ? { contest: { by: reader.id, roll: against } } : {};
  const told = { is: 'save', who: fighter.id, name, ability: 'int', roll, made, check: true, ...contest } as const;
  return [{ ...told, dc: against ? against.total : dc }, ...(made ? endSpell(battle, by, name) : [])];
}

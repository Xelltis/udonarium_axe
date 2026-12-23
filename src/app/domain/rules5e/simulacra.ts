import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { lessWorn } from '@axe/domain/rules5e/clothing';
import { isCopy } from '@axe/domain/rules5e/copy-rests';
import {
  type AttackAction,
  type Creature,
  type CreatureAction,
  type MultiAction,
  type RulesEdition,
  type SmallAction,
} from '@axe/domain/rules5e/rules-data';
import { UNARMED } from '@axe/domain/rules5e/weapons';

/** The spell that makes a copy of somebody out of snow. */
export const SIMULACRUM = 'simulacrum';
/** What it costs to give such a copy one hit point back, in pieces of gold. */
export const REPAIR_COST = 100;
/** The name such a copy is repaired by. */
export const REPAIR = 'Repair Simulacrum';

const REPAIRS: SmallAction = {
  kind: 'companion',
  name: REPAIR,
  text: 'As it next finishes a long rest it repairs its simulacrum, for 100 gold pieces of components for each hit point, as far as the gold goes.',
  bids: 'repairs',
};
const LEAVES_BE: SmallAction = {
  kind: 'companion',
  name: 'Leave Simulacrum Unrepaired',
  text: 'It does not repair its simulacrum as it next finishes a long rest after all.',
  bids: 'repairs',
};

/**
 * What a copy of somebody made of snow is, as an edition has it: all that one is then without anything magic it wears,
 * with half the hit points. By the older rules it comes with no equipment whatever, and by the newer ones it is a
 * construct that cannot cast the spell that made it.
 */
export function copyOf(original: Creature, edition: RulesEdition): Creature {
  const { bare: _, ...own } = original.bare ?? original;
  const hp = Math.max(1, Math.floor(own.hp / 2));
  if (edition === '5.1') return { ...withoutEquipment(own), hp };
  return { ...withoutCasting(own, SIMULACRUM), type: 'construct', hp };
}

/** A creature with none of the armour, the shield and the weapons it had, its bare hands left to strike with. */
function withoutEquipment(creature: Creature): Creature {
  const { actions, bonus, reactions, arms, ...rest } = lessWorn(creature, ['armour', 'shield'], '5.1');
  return {
    ...rest,
    ...(arms ? { arms: { ...arms, pack: { weapons: [] } } } : {}),
    ...(actions ? { actions: unarmed(actions) } : {}),
    ...(bonus ? { bonus: unarmed(bonus) } : {}),
    ...(reactions ? { reactions: unarmed(reactions) } : {}),
  };
}

const isArmed = (action: CreatureAction): action is AttackAction =>
  action.kind === 'attack' && (action.plus !== undefined || action.weapon === true) && action.name !== UNARMED;

/** What of some actions is left with no weapon at hand: an attack of several strikes with what blows are left. */
function unarmed(actions: readonly CreatureAction[]): CreatureAction[] {
  const gone = new Set(actions.filter(isArmed).map(({ name }) => name));
  if (gone.size < 1) return [...actions];
  return actions.flatMap((action): CreatureAction[] => {
    if (isArmed(action)) return [];
    if (action.kind !== 'multi') return [action];
    const { or: _, ...plain } = action;
    const steps = action.steps.flatMap((step) => {
      const of = step.of.filter((name) => !gone.has(name));
      if (of.length > 0) return [{ ...step, of }];
      return action.attackAction ? [{ ...step, of: [UNARMED] }] : [];
    });
    return steps.length > 0 ? [{ ...plain, steps } satisfies MultiAction] : [];
  });
}

/** A creature that casts all it did but one spell. */
function withoutCasting(creature: Creature, id: string): Creature {
  const { actions } = creature;
  if (!actions) return creature;
  return {
    ...creature,
    actions: actions.map((action) =>
      action.kind === 'spells' ? { ...action, spells: action.spells.filter(({ spell }) => spell !== id) } : action
    ),
  };
}

/**
 * Has a copy just made of somebody have spent what that one had, and be as an edition has it: by the newer rules it has
 * nothing of a rest, and no hit points back but by being repaired.
 */
export function beAsOriginal(copy: Fighter, { used }: Fighter, edition: RulesEdition): void {
  copy.used = { ...used };
  if (edition === '5.1') return;
  copy.effects = copy.effects.map((one) =>
    one.binds ? { ...one, noRest: 'any' as const, boon: { ...one.boon, unhealed: true } } : one
  );
}

/** The copy somebody has made that has hit points missing, where there is one. */
function wornCopyOf({ fighters, about = [] }: Battle, { id }: Fighter): Fighter | undefined {
  return [...fighters, ...about].find((one) => isCopy(one) && one.calledBy === id && !one.dead && one.hp < one.maxHp);
}

/** What somebody may do about a copy it has made with no fight on: have it repaired at its next long rest, or not. */
export function repairDeeds(battle: Battle, caller: Fighter): SmallAction[] {
  if (!battle.leisure || battle.edition === '5.1') return [];
  if (caller.repairs) return [LEAVES_BE];
  return (battle.purse ?? 0) >= REPAIR_COST && wornCopyOf(battle, caller) ? [REPAIRS] : [];
}

/**
 * Has those who have finished a long rest repair the copies they have made that they meant to, each as far as the gold
 * the party has goes.
 */
export function repairAtRest(battle: Battle, rested: readonly Fighter[]): Beat[] {
  return rested.flatMap((caller): Beat[] => {
    if (!caller.repairs) return [];
    caller.repairs = undefined;
    const copy = wornCopyOf(battle, caller);
    const amount = copy ? Math.min(copy.maxHp - copy.hp, Math.floor((battle.purse ?? 0) / REPAIR_COST)) : 0;
    if (!copy || amount < 1) return [];
    copy.hp += amount;
    battle.purse = (battle.purse ?? 0) - amount * REPAIR_COST;
    return [{ is: 'heal', who: copy.id, by: caller.id, name: REPAIR, amount, hp: copy.hp }];
  });
}

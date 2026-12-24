import { chanceOfCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { isAble } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, hasCondition } from '@axe/domain/rules5e/conditions';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { gearBehind, gearName } from '@axe/domain/rules5e/gear-names';
import { bring, grant } from '@axe/domain/rules5e/harm';
import type { ConditionName, CreatureSize, Escapes, RulesEdition, ThingAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Binding somebody that can do little about it with a rope, a chain or a pair of manacles, what gets one out of each,
 * and taking them off again.
 */

const TIES = ['rope', 'silk-rope', 'chain', 'manacles'] as const;
type Tie = (typeof TIES)[number];

/** What a creature has to be for somebody to bind it that would not have it. */
const HELD: readonly ConditionName[] = ['grappled', 'restrained'];
/** The sizes manacles are made for. */
const CUFFED: readonly CreatureSize[] = ['small', 'medium'];

/** What binding somebody with each takes by the newer rules; the older tell of none. */
const TAKES = {
  rope: { ability: 'dex', skill: 'sleight-of-hand', dc: 10 },
  chain: { ability: 'str', skill: 'athletics', dc: 13 },
  manacles: { ability: 'dex', skill: 'sleight-of-hand', dc: 13 },
} as const;

/** How hard each is to hit and to break, the older book telling how much each stands, and the newer nothing else. */
const THINGS = {
  rope: { ac: 11, hp: 2 },
  chain: { ac: 19, hp: 10 },
  manacles: { ac: 19, hp: 15 },
} satisfies Record<string, ThingAsked>;

/** What gets one out of each, by each book. */
const WAYS: Readonly<Record<RulesEdition, Readonly<Record<keyof typeof TAKES, NonNullable<Escapes['ways']>>>>> = {
  '5.1': {
    rope: [{ ability: 'str', dc: 17, bursts: true }],
    chain: [{ ability: 'str', dc: 20, bursts: true }],
    manacles: [
      { ability: 'dex', dc: 20 },
      { ability: 'str', dc: 20, bursts: true },
    ],
  },
  '5.2.1': {
    rope: [
      { ability: 'dex', skill: 'acrobatics', dc: 15 },
      { ability: 'str', skill: 'athletics', dc: 20, bursts: true },
    ],
    chain: [
      { ability: 'dex', skill: 'acrobatics', dc: 18 },
      { ability: 'str', skill: 'athletics', dc: 20, bursts: true },
    ],
    manacles: [
      { ability: 'dex', skill: 'sleight-of-hand', dc: 20 },
      { ability: 'str', skill: 'athletics', dc: 25, bursts: true },
    ],
  },
};

const madeAs = (id: Tie): keyof typeof TAKES => (id === 'silk-rope' ? 'rope' : id);

/** What somebody is bound with, by what it goes by; nothing for what binds nobody. */
function tieOf(id: string): Tie | undefined {
  return TIES.find((one) => one === id);
}

/** What of what the party has left somebody may be bound with. */
export function tiesLeft(battle: Battle): readonly string[] {
  return TIES.filter((id) => goodsLeft(battle, id) > 0);
}

/** Whether somebody has been bound with something of the party’s. */
function isTie({ name }: EffectOn): boolean {
  const behind = gearBehind(name);
  return behind?.deed === 'bind' && tieOf(behind.id) !== undefined;
}

/** Whether a fighter could bind another with something, were that one beside it. */
export function mayBind(fighter: Fighter, target: Fighter, id: string): boolean {
  if (target === fighter || target.dead || target.gone || target.form?.thing) return false;
  if (isAble(target) && !HELD.some((is) => hasCondition(target, is))) return false;
  if (target.effects.some((on) => isTie(on) && on.name === gearName(id, 'bind'))) return false;
  return id !== 'manacles' || CUFFED.includes(target.creature.size);
}

/** What it takes to bind somebody with something, and how likely it is to come off; nothing where it takes no roll. */
export function bindingOdds(
  battle: Battle,
  fighter: Fighter,
  id: string
): { check: (typeof TAKES)[keyof typeof TAKES]; chance: number } | undefined {
  const tie = tieOf(id);
  if (!tie || battle.edition === '5.1') return undefined;
  const check = TAKES[madeAs(tie)];
  return { check, chance: chanceOfCheck(battle, fighter, check, check.dc) };
}

/**
 * Has a fighter bind another (see {@link mayBind}): held fast by a rope or a chain about its legs, and by manacles
 * striking the worse for them, till it gets out of them or somebody takes them off.
 */
export function bind(battle: Battle, fighter: Fighter, target: Fighter, id: string, draw: Draw): Beat[] {
  const tie = tieOf(id);
  if (!tie || !mayBind(fighter, target, id)) return [];
  const name = gearName(id, 'bind');
  const made = madeAs(tie);
  const beats: Beat[] = [];
  const odds = bindingOdds(battle, fighter, id);
  if (odds) {
    const { ability, dc } = odds.check;
    const roll = rollCheck(battle, fighter, { ...odds.check, name, at: target.id }, draw);
    const isDone = roll.total >= dc;
    beats.push({ is: 'save', who: fighter.id, name, ability, dc, roll, made: isDone, check: true });
    if (!isDone) return beats;
  }
  const ways = WAYS[battle.edition][made];
  const dc = Math.min(...ways.map((way) => way.dc));
  const escapes: Escapes = { by: 'either', skilled: true, others: 'reach', ways };
  const from = { name, by: fighter.id };
  if (made !== 'manacles') {
    return [
      ...beats,
      ...bring(battle, target, { is: 'restrained', escape: dc, escapes, thing: { ...THINGS[made] } }, from),
    ];
  }
  beats.push(
    ...grant(battle, target, { attacksBadly: true, until: 'escape', escapes: { ...escapes, dc } }, from, draw)
  );
  const on = target.effects.find((one) => one.name === name && one.from === fighter.id);
  if (on) on.thing = { ...THINGS[made] };
  return beats;
}

/**
 * Whether a fighter may take off what another was bound with by its own side: it has the key of it, and knows the knot.
 */
export function mayUnbind({ ground }: Battle, fighter: Fighter, target: Fighter): boolean {
  return target.effects.some(isTie) && feetBetween(ground.grid, fighter, target) <= FEET_A_CELL;
}

/** Has a fighter take off all that another is bound with (see {@link mayUnbind}). */
export function unbind(battle: Battle, fighter: Fighter, target: Fighter): Beat[] {
  return mayUnbind(battle, fighter, target) ? dropEffects(target, isTie) : [];
}

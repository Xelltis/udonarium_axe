import { type Arming, armsMade, bothHandsOf, type CarriedWeapon, WITH_BOTH } from '@axe/domain/rules5e/arming';
import type { PactArm } from '@axe/domain/rules5e/battle';
import type { ActionStep, AttackAction, Creature, CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfItem, heldAs, type WeaponId, weaponNameOf, weaponsWith } from '@axe/domain/rules5e/weapons';

/** What any blow with the weapon somebody has by a pact is called where which it is does not matter. */
export const PACT_BLADE = 'Pact Blade';

/** What goes before the name of the weapon one made out of nothing by a pact is like. */
export const MADE_BY_PACT = 'Pact ';

/** What a weapon made out of nothing by a pact goes by, by the weapon of the tables it is like. */
export function nameOfPactMade(of: WeaponId): string {
  return `${MADE_BY_PACT}${weaponNameOf(of)}`;
}

/** Every weapon of the tables of an edition one may be made like: those to strike with from near. */
export function pactForms(edition: RulesEdition): WeaponId[] {
  return weaponsWith(edition, ({ kind }) => kind === 'melee');
}

/**
 * What a weapon is made like where nobody has said: the one a warlock does well with by its charisma, or by the older
 * rules by whichever of its strength and its dexterity is the better.
 */
export function usualForm(edition: RulesEdition, { str, dex }: Pick<Arming, 'str' | 'dex'>): WeaponId {
  return edition === '5.1' && dex > str ? 'rapier' : 'longsword';
}

/** A weapon made like one of the tables by a pact, as it is carried. */
export function pactMade(of: WeaponId): CarriedWeapon {
  return { of, count: 1, as: nameOfPactMade(of) };
}

/** Whether a blow is struck with the weapon somebody has by a pact, by the name of the blow. */
export function isByPact({ arms }: Pick<Creature, 'arms'>, name: string): boolean {
  return arms?.pact?.name !== undefined && arms.pact.name === heldAs(name);
}

/** Whether a blow is one of some, by their names, any blow with the weapon of a pact among them where they say so. */
export function isAmong(creature: Pick<Creature, 'arms'>, name: string, some: readonly string[]): boolean {
  return some.includes(name) || (some.includes(PACT_BLADE) && isByPact(creature, name));
}

/** What of a creature is made anew as the weapon it has by a pact is another. */
type Armed = Pick<Creature, 'arms' | 'actions' | 'bonus'>;

const isStruckBy = (one: CreatureAction, name: string): one is AttackAction =>
  one.kind === 'attack' && heldAs(one.name) === name;

/** The attacks of several that are struck with the weapon of a pact alone, with one more name for that or one less. */
function withSteps(actions: readonly CreatureAction[], change: (of: readonly string[]) => string[]): CreatureAction[] {
  const changed = (steps: readonly ActionStep[]): ActionStep[] =>
    steps.map((step) => (step.of.includes(PACT_BLADE) ? { ...step, of: change(step.of) } : step));
  return actions.map((one) => (one.kind === 'multi' ? { ...one, steps: changed(one.steps) } : one));
}

/** The blows of one hand and of the other made afresh for a weapon made out of nothing, the first of them all. */
function strikingWith<C extends Armed>(creature: C, arms: Arming, edition: RulesEdition, gone?: string): C {
  const made = armsMade(edition, arms);
  const now = arms.made?.as;
  const isKept = (one: CreatureAction): boolean =>
    !(gone !== undefined && isStruckBy(one, gone)) && !(one.kind === 'multi' && one.name === WITH_BOTH);
  const others = (creature.actions ?? []).filter(isKept);
  const at = others.findIndex((one) => one.kind === 'attack' && one.arm !== undefined);
  const first = at < 0 ? others.findIndex(({ kind }) => kind === 'spells') : at;
  const slot = first < 0 ? others.length : first;
  const blow = made.blows.filter(({ name }) => name === now);
  const bonus = (creature.bonus ?? []).filter(isKept);
  const isOther = (one: CreatureAction): one is AttackAction => one.kind === 'attack' && one.offHand === true;
  const has = new Set(bonus.filter(isOther).map(({ name }) => name));
  const wanted = new Set(made.other.map(({ name }) => name));
  const bonusNow = [
    ...bonus.filter((one) => !isOther(one) || one.arm === undefined || wanted.has(one.name)),
    ...made.other.filter(({ name }) => !has.has(name)),
  ];
  return {
    ...creature,
    arms,
    actions: [...others.slice(0, slot), ...bothHandsOf(made, arms.times ?? 1), ...blow, ...others.slice(slot)],
    ...(bonusNow.length > 0 || creature.bonus ? { bonus: bonusNow } : {}),
  };
}

/** Somebody more, or less, sure with every blow of a weapon they are not trained with by their calling. */
function skilledWith<C extends Armed>(creature: C, { trained, skill }: Arming, name: string, by: 1 | -1): C {
  const surer = (one: CreatureAction): CreatureAction =>
    isStruckBy(one, name) && one.arm !== undefined && trained !== 'all' && !trained.includes(one.arm)
      ? { ...one, bonus: one.bonus + skill * by }
      : one;
  const { actions, bonus } = creature;
  return {
    ...creature,
    ...(actions ? { actions: actions.map(surer) } : {}),
    ...(bonus ? { bonus: bonus.map(surer) } : {}),
  };
}

/** Somebody without the weapon they have by a pact: one made is gone, and one of magic a weapon like any other. */
function unbound<C extends Armed>(creature: C, edition: RulesEdition): C {
  const { arms, actions = [] } = creature;
  const name = arms?.pact?.name;
  if (!arms || name === undefined) return creature;
  const { made, ...others } = arms;
  const less = { ...creature, actions: withSteps(actions, (of) => of.filter((one) => one !== name)) };
  const now: Arming = { ...others, pact: { edition } };
  return made ? strikingWith(less, now, edition, name) : { ...skilledWith(less, arms, name, -1), arms: now };
}

/**
 * Somebody whose pact gives them a weapon with the one they have by it as things stand, in place of whichever they had:
 * one made like a weapon of the tables, the usual one where they have said nothing; something magic they have about
 * them; or none, where it is gone. Anybody else is as they were.
 */
function armedByPact<C extends Armed>(creature: C, pact?: PactArm): C {
  const edition = creature.arms?.pact?.edition;
  if (edition === undefined) return creature;
  const bare = unbound(creature, edition);
  const arms = bare.arms!;
  const isMagic = pact?.item !== undefined;
  if (!isMagic && pact?.gone) return bare;
  const of = pact?.of ?? usualForm(edition, arms);
  const name = isMagic ? blowOfItem(pact.item!) : nameOfPactMade(of);
  if (isMagic && !bare.actions?.some((one) => isStruckBy(one, name))) return bare;
  const now: Arming = { ...arms, pact: { edition, name }, ...(isMagic ? {} : { made: pactMade(of) }) };
  const armed = isMagic ? { ...skilledWith(bare, now, name, 1), arms: now } : strikingWith(bare, now, edition);
  return { ...armed, actions: withSteps(armed.actions ?? [], (each) => [...each, name]) };
}

/** What somebody makes their blows out of, and those, with the usual weapon of their pact. */
export function withPactOf<C extends Armed>(armed: C): C {
  return armedByPact(armed);
}

/** Somebody with the weapon their pact gives them (see {@link armedByPact}), as they are without their magic as well. */
export function withPact(creature: Creature, pact?: PactArm): Creature {
  if (!creature.arms?.pact) return creature;
  const { bare, unenchanted, enchanted } = creature;
  return {
    ...armedByPact(creature, pact),
    ...(bare ? { bare: armedByPact(bare, pact) } : {}),
    ...(unenchanted ? { unenchanted: armedByPact(unenchanted, pact) } : {}),
    ...(enchanted ? { enchanted: armedByPact(enchanted, pact) } : {}),
  };
}

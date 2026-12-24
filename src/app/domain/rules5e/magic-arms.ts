import {
  type Arming,
  armsMade,
  bothHandsOf,
  carriedAs,
  type CarriedWeapon,
  nameOfCarried,
  type WeaponKept,
  WITH_BOTH,
} from '@axe/domain/rules5e/arming';
import type {
  ActionStep,
  AttackAction,
  Creature,
  CreatureAction,
  MultiAction,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { BY_POWER, heldAs, OFF_HAND, UNARMED, weaponOf } from '@axe/domain/rules5e/weapons';

/** A weapon somebody takes up besides those they have: what its blows go by, what it is made as, and how many. */
export interface TakenUp {
  readonly name: string;
  /** The name of the plain weapon it is made as. */
  readonly of: string;
  readonly count: number;
}

/** Whether something is a blow of the hand a weapon is mostly held in. */
function isMain(one: CreatureAction): one is AttackAction {
  return one.kind === 'attack' && one.offHand !== true;
}

/**
 * Whether somebody can strike with a weapon as one they take up: with any there is where they go about with weapons of
 * the tables, and with none but those they strike with already where all that is known of them is their blows.
 */
export function mayTakeUp(
  { arms, actions = [], bonus = [] }: Creature,
  of: string,
  edition: RulesEdition,
  isHandToHand = false
): boolean {
  if (arms) {
    const kept = carriedAs(edition, of);
    return kept !== undefined && !(isHandToHand && weaponOf(edition, kept.of)?.kind === 'ranged');
  }
  const own = [...actions, ...bonus].find((one): one is AttackAction => isMain(one) && one.name === of);
  return own !== undefined && !(isHandToHand && own.to === 'ranged');
}

/**
 * A creature with one more weapon to strike with, as plain as any other of its kind and by a name of its own: with its
 * action, in any attack of several that may be made with any weapon of its, and with its other hand where that makes
 * two light ones.
 */
export function takenUp(creature: Creature, taken: TakenUp, edition: RulesEdition): Creature {
  const { arms, actions = [], bonus = [] } = creature;
  if ([...actions, ...bonus].some(({ name }) => heldAs(name) === taken.name)) return creature;
  const made = arms && carriedAs(edition, taken.of);
  return made ? armedToo(creature, arms, { ...made, ...countedAs(taken) }, edition) : likeOwn(creature, taken);
}

/**
 * A creature that may strike with a magic weapon of its in another way besides, as the magic of that lets it: with its
 * action, and in any attack of several it may strike with that weapon in.
 */
export function struckAnew(creature: Creature, name: string, change: (blow: AttackAction) => AttackAction): Creature {
  const anew = `${BY_POWER}${name}`;
  const more = (one: CreatureAction): CreatureAction[] => {
    if (one.kind === 'multi') return [withBlowToo(one, anew, ({ of }) => of.includes(name))];
    if (one.kind !== 'attack' || one.name !== name) return [one];
    return [one, { ...change(one), name: anew }];
  };
  return { ...creature, actions: (creature.actions ?? []).flatMap(more) };
}

function countedAs({ name, count }: TakenUp): Pick<CarriedWeapon, 'count' | 'as'> {
  return { as: name, count };
}

/** One of a stat block or of a sheet of its own with another weapon that strikes just as one of its does. */
function likeOwn(creature: Creature, { name, of }: TakenUp): Creature {
  const { actions, bonus } = creature;
  const more = (all: CreatureAction[]): CreatureAction[] =>
    all.flatMap((one): CreatureAction[] => {
      if (one.kind === 'multi') return [withBlowToo(one, name, ({ of: names }) => names.includes(of))];
      if (one.kind !== 'attack' || heldAs(one.name) !== of) return [one];
      return [{ ...one, name: one.name === of ? name : `${OFF_HAND}${name}` }, one];
    });
  return { ...creature, ...(actions ? { actions: more(actions) } : {}), ...(bonus ? { bonus: more(bonus) } : {}) };
}

/** One who goes about with weapons of the tables with another, all it strikes with made afresh with that among them. */
function armedToo(creature: Creature, arms: Arming, more: CarriedWeapon, edition: RulesEdition): Creature {
  const { weapons } = arms.pack;
  const like = weapons.findIndex(({ of }) => of === more.of);
  const at = like < 0 ? weapons.length : like;
  const now: Arming = {
    ...arms,
    pack: { ...arms.pack, weapons: [...weapons.slice(0, at), more, ...weapons.slice(at)] },
  };
  const made = armsMade(edition, now);
  const blow = made.blows.find(({ name }) => name === more.as);
  if (!blow) return creature;
  const name = nameOfCarried(edition, more);
  const plain = weapons.map((one: WeaponKept) => nameOfCarried(edition, one));
  const isAny = ({ of }: ActionStep): boolean =>
    plain.length > 0 ? plain.every((one) => of.includes(one)) : of.every((one) => one === UNARMED);
  const { actions = [], bonus = [] } = creature;
  const others = actions
    .filter((one) => !(one.kind === 'multi' && one.name === WITH_BOTH))
    .map((one) => (one.kind === 'multi' ? withBlowToo(one, name, isAny, plain[like]) : one));
  const before = others.findIndex((one) => isMain(one) && one.name === plain[at]);
  const after = others.reduce((last, one, index) => (isMain(one) && one.arm !== undefined ? index : last), -1);
  const main = before < 0 ? after + 1 : before;
  const first = others.findIndex((one) => isMain(one) && one.arm !== undefined);
  const both = first < 0 ? main : first;
  const off = bonus.findIndex((one) => isOfOtherHand(one));
  const free = bonus.filter((one) => !isOfOtherHand(one));
  const slot = off < 0 ? free.length : off;
  const bonusNow = [...free.slice(0, slot), ...made.other, ...free.slice(slot)];
  return {
    ...creature,
    arms: now,
    actions: [
      ...others.slice(0, both),
      ...bothHandsOf(made, arms.times ?? 1),
      ...others.slice(both, main),
      blow,
      ...others.slice(main),
    ],
    ...(bonusNow.length > 0 ? { bonus: bonusNow } : {}),
  };
}

function isOfOtherHand(one: CreatureAction): boolean {
  return one.kind === 'attack' && one.offHand === true && one.arm !== undefined;
}

/** An attack of several with one more blow to choose from in each step that lets it, before one it names if it is there. */
function withBlowToo(
  action: MultiAction,
  name: string,
  lets: (step: ActionStep) => boolean,
  before?: string
): MultiAction {
  const more = (steps: readonly ActionStep[]): ActionStep[] =>
    steps.map((step) => {
      if (!lets(step)) return step;
      const at = before === undefined ? -1 : step.of.indexOf(before);
      return { ...step, of: at < 0 ? [...step.of, name] : [...step.of.slice(0, at), name, ...step.of.slice(at)] };
    });
  const { steps, or, once } = action;
  return {
    ...action,
    steps: more(steps),
    ...(or ? { or: or.map(more) } : {}),
    ...(once ? { once: { ...once, steps: more(once.steps) } } : {}),
  };
}

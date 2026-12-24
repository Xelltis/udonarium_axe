import { type Arming, mayBeTwinned, nameOfCarried } from '@axe/domain/rules5e/arming';
import type { Battle, DroppedWeapon, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon, isTagged } from '@axe/domain/rules5e/battle';
import { isCaster, ownBlowsOf } from '@axe/domain/rules5e/gear-kit';
import { magicItemOf, placeOf } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, WeaponForm } from '@axe/domain/rules5e/rules-data';
import {
  blowOfStaff,
  handsToStrike,
  heldAs,
  isWeaponName,
  weaponOf,
  type WeaponSheet,
} from '@axe/domain/rules5e/weapons';

/** What somebody makes its blows out of, where it goes about with weapons of the tables: no creature of a stat block does. */
export function armsOfOwn({ creature }: Pick<Fighter, 'creature'>): Arming | undefined {
  return creature.arms;
}

/**
 * How many of a weapon somebody goes about with, by the name of its blow with it: where that is not counted one, or one
 * for each hand it strikes with it.
 */
export function countCarried({ edition }: Pick<Battle, 'edition'>, fighter: Fighter, name: string): number {
  const own = heldAs(name);
  const arms = armsOfOwn(fighter);
  if (arms) {
    const has = [...(arms.made ? [arms.made] : []), ...arms.pack.weapons];
    const some = has.filter((one) => nameOfCarried(edition, one) === own);
    return some.length > 0 ? some.reduce((sum, { count }) => sum + count, 0) : 1;
  }
  const { actions = [], bonus = [] } = fighter.creature;
  const blows = [...actions, ...bonus].filter((one) => one.kind === 'attack' && heldAs(one.name) === own);
  return Math.max(1, new Set(blows.map((one) => one.name)).size);
}

/** Whether something that lies on the board is missing from a fighter as it is, being its own or that of its shape. */
export function isMissedBy({ id, form }: Pick<Fighter, 'id' | 'form'>, { who, own }: DroppedWeapon): boolean {
  return who === id && !(own && form);
}

/** Whether a weapon somebody has by a pact is out of the world, or is made of magic that is stilled where they stand. */
function isPactAway({ pact, stilled, creature: { arms } }: Fighter, name: string): boolean {
  if (arms?.pact?.name === undefined || arms.pact.name !== name) return false;
  return pact?.gone === true || (stilled === true && arms.made !== undefined);
}

/**
 * How many of a weapon somebody has about it still, or of a magic thing it holds, those that lie on the board, hover out
 * of its hands, stand planted in the ground or have become a creature gone from it.
 */
export function countLeft(battle: Battle, fighter: Fighter, name: string): number {
  const own = heldAs(name);
  if (isPactAway(fighter, own)) return 0;
  const lying = (battle.dropped ?? []).filter((one) => isMissedBy(fighter, one) && heldAs(one.name) === own).length;
  const hovering = battle.standing.filter(({ spell, from }) => {
    const { releases, planted } = (from === fighter.id && battle.spellOf(spell)) || {};
    return releases === own || (planted !== undefined && gripNameOf(fighter, planted) === own);
  }).length;
  const isAbroad = ({ dead, calledBy, effects }: Fighter): boolean =>
    !dead && calledBy === fighter.id && effects.some(({ binds, name: id }) => binds && gripNameOf(fighter, id) === own);
  const abroad = battle.fighters.some(isAbroad) ? 1 : 0;
  return countCarried(battle, fighter, own) - lying - hovering - abroad;
}

/** The weapon of the table a blow of somebody's is struck with, where it goes about with that as one of the tables. */
export function sheetIn(
  { edition }: Pick<Battle, 'edition'>,
  { arm }: Pick<AttackAction, 'arm'>
): WeaponSheet | undefined {
  return arm ? weaponOf(edition, arm) : undefined;
}

/** The names of the weapons somebody strikes with, whichever hand that is in, none twice, in the order of its blows. */
export function weaponsOwned({ edition }: Pick<Battle, 'edition'>, { creature }: Pick<Fighter, 'creature'>): string[] {
  const all = [...(creature.actions ?? []), ...(creature.bonus ?? [])];
  const names = all.flatMap((one) =>
    one.kind === 'attack' && isWeaponName(edition, one.name) ? [heldAs(one.name)] : []
  );
  return [...new Set(names)];
}

/** Whether something is held to be used: a wand, a staff or a rod. */
function isOfTheHand(id: string): boolean {
  const item = magicItemOf(id);
  return item !== null && placeOf(item) === 'hand';
}

/**
 * The magic things somebody has with it that are held to be used, by what they go by in its hands (see
 * {@link gripNameOf}): wands, staffs and rods.
 */
export function heldThingsOf({ creature }: Pick<Fighter, 'creature'>): string[] {
  return (creature.gear ?? []).filter(isOfTheHand).map((id) => gripNameOf({ creature }, id));
}

/** Whether something is a magic thing somebody has with it that is held to be used, by its id. */
export function isHeldThing({ creature: { gear = [] } }: Fighter, id: string): boolean {
  return gear.includes(id) && isOfTheHand(id);
}

/**
 * What something magic goes by in somebody's hands, by its id: a staff that they strike with as well by the name of its
 * blows, which is one thing with it however it is used.
 */
export function gripNameOf({ creature: { actions = [] } }: Pick<Fighter, 'creature'>, id: string): string {
  const blow = heldAs(blowOfStaff(id));
  return actions.some(({ name }) => name === blow) ? blow : id;
}

/** Whether a shield takes a hand of somebody's: one on their arm, and none that hovers about them by itself. */
export function hasShieldUp(fighter: Fighter): boolean {
  return isTagged(fighter, 'shield') && !hasBoon(fighter, 'shieldAloft');
}

/**
 * What somebody has in its hands: weapons, by the names of its blows with them, one of a name as often as it holds it,
 * and magic things, by their ids. Those it was last seen with that it has about it still, and before that those it goes
 * about with ready, none beside a light and a shield that take both its hands.
 */
export function gripOf(battle: Battle, fighter: Fighter): string[] {
  if (fighter.lamp && hasShieldUp(fighter)) return [];
  const seen = fighter.grip ?? readyOf(battle, fighter).slice(0, fighter.lamp ? 1 : undefined);
  const held = seen.map((name) => gripNameOf(fighter, name));
  return held.filter((name, at) => {
    const before = held.slice(0, at).filter((one) => one === name).length;
    return before < countLeft(battle, fighter, name);
  });
}

/**
 * What somebody goes into a fight with in its hands: what it said it would where it still can, and else the first of
 * its weapons, with its other hand free to draw whatever it wants next. One who does better with its spells has a
 * magic thing it casts by there instead.
 */
export function readyOf(battle: Battle, fighter: Fighter): string[] {
  const isWithIt = (name: string): boolean => countLeft(battle, fighter, name) > 0;
  const things = armsOfOwn(fighter) ? heldThingsOf(fighter).filter(isWithIt) : [];
  return readyAmong(fighter, weaponsOwned(battle, fighter).filter(isWithIt), things);
}

function readyAmong(fighter: Fighter, owned: readonly string[], things: readonly string[]): string[] {
  const asked = fighter.ready?.filter((name) => owned.includes(name) || things.includes(name));
  if (asked && (asked.length > 0 || fighter.ready!.length < 1)) return asked;
  const [first] = owned;
  if (things.length > 0 && isMostlyCaster(fighter)) return [things[0]];
  return first === undefined ? [] : [first];
}

/**
 * Whether somebody has a weapon of its, by the name of its blows, or a magic thing, by its id, in its hands: whatever it
 * goes about with, for one whose hands are not counted.
 */
export function isInHand(fighter: Fighter, name: string): boolean {
  if (!armsOfOwn(fighter)) return true;
  const held = fighter.grip ?? readyAmong(fighter, weaponsOwned({ edition: '5.2.1' }, fighter), heldThingsOf(fighter));
  return held.some((one) => gripNameOf(fighter, one) === gripNameOf(fighter, name));
}

/** The form a weapon of somebody's is in, by the name of its blows, for what changes that (see `Imbued.form`). */
export function formIn({ effects }: Pick<Fighter, 'effects'>, weapon: string): WeaponForm {
  return effects.find(({ boon }) => boon?.arms?.weapon === weapon && boon.arms.form)?.boon?.arms?.form ?? 'own';
}

/** Whether somebody has at hand what something asks for: what it has to hold, and that in one of the forms it takes. */
export function isAtHand(fighter: Fighter, { holding, inForms }: Pick<AttackAction, 'holding' | 'inForms'>): boolean {
  if (holding === undefined) return true;
  return isInHand(fighter, holding) && (!inForms || inForms.includes(formIn(fighter, holding)));
}

/** Whether somebody does better with spells of its own than with any weapon of its. */
function isMostlyCaster({ creature: { bare, ...creature } }: Fighter): boolean {
  const own = bare ?? creature;
  return isCaster(own) && ownBlowsOf(own).length < 1;
}

/**
 * Every way somebody may go into a fight with something in its hands or with none: each weapon and each magic thing
 * alone, each two light weapons, a weapon in one hand and a magic thing in the other, and nothing at all.
 */
export function waysReady(battle: Battle, fighter: Fighter): string[][] {
  const arms = armsOfOwn(fighter);
  if (!arms) return [];
  const { actions = [] } = fighter.creature;
  const owned = weaponsOwned(battle, fighter);
  const lights = owned.filter((name) =>
    actions.some(
      (one) => one.kind === 'attack' && one.name === name && mayBeTwinned(battle.edition, sheetIn(battle, one))
    )
  );
  const pairs = lights.flatMap((one, at) =>
    lights.slice(at).flatMap((two) => (one !== two || countCarried(battle, fighter, one) > 1 ? [[one, two]] : []))
  );
  const things = heldThingsOf(fighter);
  const alone = [...new Set([...owned, ...things])].map((name) => [name]);
  const beside = owned
    .filter((name) => handsToStrike(battle.edition, name, false) < 2)
    .flatMap((name) => things.flatMap((thing) => (thing === name ? [] : [[name, thing]])));
  return [...alone, ...(hasShieldUp(fighter) ? [] : [...pairs, ...beside]), []];
}

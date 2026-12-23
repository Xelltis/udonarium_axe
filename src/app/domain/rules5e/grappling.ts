import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon, mayTouch } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Place } from '@axe/domain/rules5e/battle-ground';
import { heightAlong, placeBeside } from '@axe/domain/rules5e/coming-along';
import { checkBonusOf, dropEffects, holdReachOf, isChained, scoreOf, traitOf } from '@axe/domain/rules5e/conditions';
import { isWeaponBlow, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { proficiencyOf } from '@axe/domain/rules5e/gear-kit';
import { armsOfOwn, gripOf } from '@axe/domain/rules5e/grips';
import {
  AS_IT_IS,
  GRAPPLE,
  handleWeapons,
  handsLeft,
  hasBothHandsTo,
  hasHandsFor,
  heldByHand,
  planToFree,
  planToStrike,
} from '@axe/domain/rules5e/hands';
import { waysThrough } from '@axe/domain/rules5e/many-blows';
import {
  type AttackAction,
  type Creature,
  CREATURE_SIZES,
  type CreatureAction,
  type CreatureSize,
  modifierOf,
  type RulesEdition,
  type SaveAction,
  type SaveAsked,
} from '@axe/domain/rules5e/rules-data';
import { bearsSphere, bringSphere } from '@axe/domain/rules5e/shutting';
import { placeOf } from '@axe/domain/rules5e/trails';
import { handsToStrike, UNARMED } from '@axe/domain/rules5e/weapons';
import { bringWide } from '@axe/domain/rules5e/wide-spheres';

export { GRAPPLE, handsLeft, heldByHand } from '@axe/domain/rules5e/hands';
export { UNARMED } from '@axe/domain/rules5e/weapons';

/** Pushing somebody away, and throwing somebody down, as anybody may. */
export const SHOVE = 'Shove (Push)';
export const TOPPLE = 'Shove (Prone)';
/** Keeping one it has hold of from moving, and itself with it, as the older book's feat lets one do. */
export const PIN = 'Pin';

/** The creatures with hands to take hold of somebody with that strike with no weapon, by their ids in both books. */
const HANDED: ReadonlySet<string> = new Set([
  'animated-armor',
  'ape',
  'baboon',
  'barbed-devil',
  'bone-devil',
  'chain-devil',
  'clay-golem',
  'doppelganger',
  'dretch',
  'drider',
  'dryad',
  'dust-mephit',
  'ettercap',
  'flesh-golem',
  'gargoyle',
  'ghast',
  'ghoul',
  'giant-ape',
  'glabrezu',
  'green-hag',
  'grimlock',
  'half-dragon',
  'harpy',
  'hezrou',
  'homunculus',
  'horned-devil',
  'ice-devil',
  'ice-mephit',
  'imp',
  'incubus',
  'iron-golem',
  'lamia',
  'lemure',
  'lich',
  'magma-mephit',
  'magmin',
  'medusa',
  'merrow',
  'minotaur-skeleton',
  'mummy',
  'mummy-lord',
  'nalfeshnee',
  'night-hag',
  'ogre-zombie',
  'oni',
  'quasit',
  'rakshasa',
  'sahuagin-warrior',
  'satyr',
  'sea-hag',
  'shield-guardian',
  'steam-mephit',
  'stone-golem',
  'succubus',
  'succubus-incubus',
  'treant',
  'vampire',
  'vampire-spawn',
  'vrock',
  'zombie',
]);

/** Whether a creature has hands to take hold of somebody with. */
export function hasHands(battle: Battle, fighter: Fighter): boolean {
  return !hasBoon(fighter, 'bodiless') && isHanded(fighter.creature, battle.edition);
}

/** Whether somebody may do what takes hands to what is there on the ground: open a chest, pick a lock, stop a trap. */
export function mayHandle(battle: Battle, fighter: Fighter): boolean {
  return mayTouch(fighter) && hasHands(battle, fighter);
}

/** Whether a creature is one that has hands, by its stat block, or by that of the shape it is in. */
export function isHanded({ id, type, builtAs = type, actions = [] }: Creature, edition: RulesEdition): boolean {
  if (builtAs === 'humanoid' || builtAs === 'giant' || HANDED.has(id)) return true;
  return actions.some((one) => one.kind === 'attack' && isWeaponBlow(edition, one.name));
}

/** How many hands the weapons a fighter goes about with take up. */
function handsArmed(battle: Battle, fighter: Fighter): number {
  if (weaponsHeldBy(battle, fighter).length < 1) return 0;
  const { actions = [], bonus = [] } = fighter.creature;
  const both = [...actions, ...bonus].some((one) => one.kind === 'attack' && one.offHand);
  return (both ? 2 : 1) - (fighter.stowed ? 1 : 0);
}

/** Whether a fighter would have to put a weapon away to have a hand free. */
function hasToStow(battle: Battle, fighter: Fighter): boolean {
  return handsLeft(battle, fighter) - handsArmed(battle, fighter) < 1;
}

/**
 * Whether a fighter has a hand to take hold of somebody with, or may have one by putting a weapon away: which by the
 * older rules is the one thing it may handle at no cost in its turn, and by the newer goes with the attack.
 */
function mayGrab(battle: Battle, fighter: Fighter): boolean {
  if (!hasHands(battle, fighter) || handsLeft(battle, fighter) < 1) return false;
  if (armsOfOwn(fighter)) return planToFree(battle, fighter, { isAttack: isAboutToAttack(fighter) }) !== null;
  return !hasToStow(battle, fighter) || battle.edition !== '5.1' || !fighter.spent.handled;
}

/** Whether what a fighter does next may be one of the attacks of its Attack action. */
function isAboutToAttack({ spent }: Fighter): boolean {
  return !spent.action || (spent.pending?.length ?? 0) > 0;
}

/** Has a fighter put a weapon away where it takes that to have a hand free (see `mayGrab`). */
export function freeAHand(battle: Battle, fighter: Fighter): Beat[] {
  if (armsOfOwn(fighter)) return handleWeapons(battle, fighter, planToFree(battle, fighter) ?? AS_IT_IS);
  if (!hasToStow(battle, fighter)) return [];
  fighter.stowed = true;
  fighter.spent.handled = true;
  return [{ is: 'stow', who: fighter.id }];
}

/**
 * Has a fighter take the weapon it put away in hand again, as it strikes with it, or do with its hands whatever it takes
 * for a blow from near or from afar (see `planToStrike`).
 */
export function drawAgain(battle: Battle, fighter: Fighter, action: AttackAction, isFar?: boolean): Beat[] {
  if (armsOfOwn(fighter)) {
    return handleWeapons(battle, fighter, planToStrike(battle, fighter, action, isFar, false) ?? AS_IT_IS);
  }
  if (!fighter.stowed || !isWeaponBlow(battle.edition, action.name)) return [];
  fighter.stowed = undefined;
  fighter.spent.handled = true;
  return [{ is: 'stow', who: fighter.id, draws: true }];
}

/**
 * Whether a fighter has the hands to strike a blow with a weapon as it is: whoever it holds keeps one busy, and one it
 * put away it takes in hand again only in its own turn, by the older rules where it has handled nothing else in it.
 */
export function canWield(battle: Battle, fighter: Fighter, action: AttackAction, isFar?: boolean): boolean {
  if (armsOfOwn(fighter)) return hasHandsFor(battle, fighter, action, isFar);
  if (!isWeaponBlow(battle.edition, action.name)) return true;
  const isBusy = heldByHand(battle, fighter).length > 0;
  const takes = action.offHand ? 2 : handsToStrike(battle.edition, action.name, fighter.riding !== undefined);
  if (isBusy && handsLeft(battle, fighter) < takes) return false;
  if (!fighter.stowed) return true;
  return battle.turn === fighter.id && (battle.edition !== '5.1' || !fighter.spent.handled);
}

/** Whether an action is a blow a fighter has no hands to strike as it is (see `canWield`). */
export function hasNoHandsFor(battle: Battle, fighter: Fighter, action: CreatureAction): boolean {
  return action.kind === 'attack' && !canWield(battle, fighter, action);
}

/**
 * Whether a fighter has no hand left for the gestures of a spell, whom it holds by hand taking up the last, or, of one
 * whose weapons are counted, what it can neither put away nor let go of as its turn stands (see `planToFree`).
 */
export function hasFullHands(battle: Battle, fighter: Fighter): boolean {
  if (armsOfOwn(fighter)) return planToFree(battle, fighter) === null;
  return heldByHand(battle, fighter).length > 0 && handsLeft(battle, fighter) < 1;
}

/**
 * Whether a fighter strikes with both hands on a weapon that one may be struck with: with no shield, nobody held, and
 * no other weapon it strikes with in the same action.
 */
export function strikesTwoHanded(battle: Battle, fighter: Fighter): boolean {
  const arms = armsOfOwn(fighter);
  if (arms) return hasBothHandsTo(battle, fighter) && arms.duels === undefined;
  if (handsLeft(battle, fighter) < 2 || handsArmed(battle, fighter) > 1) return false;
  if (fighter.bothHands) return true;
  const { actions = [] } = fighter.creature;
  const near = new Set(
    actions.flatMap((one) =>
      one.kind === 'attack' && one.to !== 'ranged' && isWeaponBlow(battle.edition, one.name) ? [one.name] : []
    )
  );
  return !actions.some(
    (one) =>
      one.kind === 'multi' &&
      waysThrough(one).some((steps) => steps.filter(({ of }) => of.some((name) => near.has(name))).length > 1)
  );
}

/**
 * Whether a fighter whose weapons are counted strikes with one weapon in one hand and has no other in hand, as a style
 * of fighting asks it to.
 */
export function strikesWithOne(battle: Battle, fighter: Fighter): boolean {
  return gripOf(battle, fighter).length < 2 && !strikesTwoHanded(battle, fighter);
}

/** Something anybody may do with no weapon. */
export type BareAction = AttackAction | SaveAction;

/** The size of the largest creature one of a size may take hold of or shove: one size larger than it is. */
function largestFor(size: CreatureSize): CreatureSize {
  return CREATURE_SIZES[Math.min(CREATURE_SIZES.length - 1, CREATURE_SIZES.indexOf(size) + 1)];
}

/**
 * What the one it is asked of rolls against a grapple or a shove: by the older rules strength (athletics) or dexterity
 * (acrobatics), as it chooses, in a contest with the strength (athletics) of whoever does it, and by the newer a save
 * of strength or dexterity, as it chooses, against what that one is practised at and its strength, or dexterity where
 * it strikes unarmed by that.
 */
function wrestledBy(battle: Battle, fighter: Fighter): Pick<SaveAction, 'dc'> & SaveAsked {
  const { creature } = fighter;
  const either = { save: 'str', saveOr: 'dex' } as const;
  if (battle.edition === '5.1') {
    return { ...either, contested: true, skilled: true, dc: 10 + checkBonusOf(fighter, 'str', 'athletics') };
  }
  const own = [...(creature.actions ?? []), ...(creature.bonus ?? [])];
  const isNimble = own.some((one) => one.kind === 'attack' && one.name === UNARMED && one.by === 'dex');
  const strong = modifierOf(scoreOf(fighter, 'str'));
  const by = isNimble ? Math.max(strong, modifierOf(scoreOf(fighter, 'dex'))) : strong;
  return { ...either, dc: 8 + by + proficiencyOf(creature) };
}

/**
 * What a fighter may do with no weapon that no stat block tells of, as anybody may: strike unarmed, where it has no
 * such blow of its own, take hold of one with a free hand, shove one away, or shove one down.
 */
export function bareHanded(battle: Battle, fighter: Fighter): BareAction[] {
  const { creature } = fighter;
  if (creature.swarm) return [];
  const own = [...(creature.actions ?? []), ...(creature.bonus ?? [])];
  const asked = wrestledBy(battle, fighter);
  const wrestling = (name: string, more: Partial<SaveAction>): BareAction => ({
    kind: 'save',
    name,
    text: '',
    anybodys: true,
    range: FEET_A_CELL,
    targets: 1,
    maxSize: largestFor(creature.size),
    ...asked,
    ...more,
  });
  const grip = { is: 'grappled', escape: asked.dc, ...(asked.contested ? { wrestled: true } : {}) } as const;
  return [
    ...(own.some(({ name }) => name === UNARMED) ? [] : [fistOf(fighter)]),
    ...(mayGrab(battle, fighter) ? [wrestling(GRAPPLE, { needs: ['unheld'], fail: { conditions: [grip] } })] : []),
    wrestling(SHOVE, { fail: { push: FEET_A_CELL } }),
    wrestling(TOPPLE, { fail: { conditions: [{ is: 'prone' }] } }),
  ];
}

/**
 * What a fighter may do with its action to somebody it has hold of, where it has learnt to: try once more to get the
 * better of that one, both of them being restrained then till the hold is over (see `unpin`).
 */
export function pinsOf(battle: Battle, fighter: Fighter): SaveAction[] {
  if (!traitOf(fighter, 'pins') || !battle.fighters.some((one) => isGrappledBy(one, fighter))) return [];
  return [
    {
      kind: 'save',
      name: PIN,
      text: '',
      range: FEET_A_CELL,
      targets: 1,
      needs: ['held'],
      notTwice: true,
      ...wrestledBy(battle, fighter),
      fail: { conditions: [{ is: 'restrained' }], pins: true },
    },
  ];
}

/** Ends the pinning of whoever is pinned, or pins somebody, by one neither has hold of nor is held by any more. */
export function unpin(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(one, ({ name, condition, from }) => {
      if (name !== PIN || condition !== 'restrained') return false;
      const other = battle.fighters.find(({ id }) => id === from);
      return !other || !(isGrappledBy(one, other) || isGrappledBy(other, one));
    })
  );
}

/** The blow of a creature that strikes unarmed and is not trained to: one point of damage and its strength. */
function fistOf(fighter: Fighter): BareAction {
  const { creature } = fighter;
  const strong = modifierOf(creature.scores[0]);
  return {
    kind: 'attack',
    name: UNARMED,
    text: '',
    anybodys: true,
    to: 'melee',
    reach: FEET_A_CELL,
    by: 'str',
    bonus: strong + proficiencyOf(creature),
    hit: { damage: [{ dice: `${1 + strong}`, type: 'bludgeoning' }] },
  };
}

/** One a fighter has hold of that comes along as it goes, and how far off it may be for the hold to last. */
interface Towed {
  one: Fighter;
  reach: number;
  /** Whether it costs the fighter nothing to bring it. */
  isLight: boolean;
}

/**
 * Those a fighter has come along as it goes: whom it holds, unless it goes on without them (see `TurnSpent.leaves`),
 * and whom it carries off by what it holds them by. One two sizes smaller than it, or by the newer rules a tiny one,
 * costs it nothing to bring, nor does one no larger than it is for whoever has learnt to wrestle by those.
 */
function towedBy(battle: Battle, fighter: Fighter): Towed[] {
  const sizeOf = (one: Fighter): number => CREATURE_SIZES.indexOf(one.creature.size);
  const smaller = traitOf(fighter, 'wrestles') ? 0 : 2;
  return battle.fighters.flatMap((one) => {
    if (one === fighter || one.dead || one.gone || isChained(one)) return [];
    const hold = one.effects.find(({ condition, from }) => condition === 'grappled' && from === fighter.id);
    const isCarried =
      one.effects.some(({ carried, from }) => carried && from === fighter.id) || bearsSphere(battle, fighter, one);
    if (!isCarried && (!hold || fighter.spent.leaves)) return [];
    const isSmall =
      sizeOf(one) <= sizeOf(fighter) - smaller || (battle.edition !== '5.1' && one.creature.size === 'tiny');
    return [{ one, reach: hold ? holdReachOf(fighter, hold) : FEET_A_CELL, isLight: isCarried || isSmall }];
  });
}

/** Those who come along with a fighter as it goes, and so stay as near to it as they were (see `dragAlong`). */
export function broughtBy(battle: Battle, fighter: Fighter): Fighter[] {
  return towedBy(battle, fighter).map(({ one }) => one);
}

function isGrappledBy({ effects }: Fighter, { id }: Fighter): boolean {
  return effects.some(({ condition, from, carried }) => condition === 'grappled' && from === id && !carried);
}

/** What bringing along those it holds adds to each foot of a step of a fighter's. */
export interface Drag {
  /** How many times over it counts, the speed of who drags being halved by the older rules. */
  times: number;
  /** The feet more each foot costs by the newer rules, one for each it drags. */
  more: number;
}

const NO_DRAG: Drag = { times: 1, more: 0 };

/**
 * What a step to a cell so high `up` costs a fighter more for those it drags with it, or carries up in the air: nothing
 * where it stays in reach of them as they stand on the ground.
 */
export function dragOf(battle: Battle, fighter: Fighter, up = fighter.up): (to: number) => Drag {
  if (traitOf(fighter, 'abducts')) return () => NO_DRAG;
  const heavy = towedBy(battle, fighter).filter(({ isLight }) => !isLight);
  if (heavy.length < 1) return () => NO_DRAG;
  const { grid } = battle.ground;
  const rose = (up ?? 0) - (fighter.up ?? 0);
  return (to) => {
    const space = { at: to, span: fighter.span, up };
    const dragged = heavy.filter(
      ({ one, reach }) => heightAlong(one, up, rose) > 0 || feetBetween(grid, space, one) > reach
    ).length;
    if (dragged < 1) return NO_DRAG;
    return battle.edition === '5.1' ? { times: 2, more: 0 } : { times: 1, more: dragged };
  };
}

/**
 * Has those a fighter brings along come after it as it has gone out of reach of them, or risen so many feet, or sunk:
 * each to the nearest space within reach of it, as high up as it comes there with it (see `heightAlong`), with room for
 * it and nobody in it, where there is one. Tells from where each was brought.
 */
export function dragAlong(battle: Battle, fighter: Fighter, rose = 0): { one: Fighter; from: Place }[] {
  const { grid } = battle.ground;
  const towed = towedBy(battle, fighter).flatMap(({ one, reach }) => {
    const from = placeOf(one);
    const { up: now = 0 } = from;
    const up = heightAlong(one, fighter.up, rose);
    if (up === now && feetBetween(grid, fighter, one) <= reach) return [];
    const place = placeBeside(battle, one, fighter, reach, up);
    if (!place || (place.at === from.at && (place.up ?? 0) === now)) return [];
    Object.assign(one, place);
    bringSphere(battle, one);
    return [{ one, from }];
  });
  return [...towed, ...bringWide(battle, fighter)];
}

/** Has a fighter let go of somebody it holds, which it may at any time and at no cost. */
export function release(fighter: Fighter, held: Fighter): Beat[] {
  return dropEffects(held, ({ condition, from }) => condition === 'grappled' && from === fighter.id);
}

/** Those a fighter may let go of. */
export function releasable({ fighters }: Battle, fighter: Fighter): Fighter[] {
  return fighters.filter((one) => !one.dead && !one.gone && isGrappledBy(one, fighter));
}

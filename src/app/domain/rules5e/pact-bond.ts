import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, PactArm } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { gripOf } from '@axe/domain/rules5e/grips';
import { handleWeapons, planToFree } from '@axe/domain/rules5e/hands';
import { emptyArms } from '@axe/domain/rules5e/imbued';
import { isMagicArm } from '@axe/domain/rules5e/magic-items';
import { pactForms, usualForm, withPact } from '@axe/domain/rules5e/pact-arms';
import { ROUNDS_A_MINUTE } from '@axe/domain/rules5e/rounds';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import { blowOfItem, heldAs, type WeaponId, weaponNamed, weaponNameOf } from '@axe/domain/rules5e/weapons';

/** How far a weapon may be from whoever has it by a pact for as long as they like, in feet. */
const NEAR_FT = 5;

/** What the weapon somebody has by a pact goes by, or nothing where there is none now. */
function pactNameOf({ creature: { arms } }: Fighter): string | undefined {
  return arms?.pact?.name;
}

/** The magic weapons somebody has with them to strike from near with, by their ids, the one bound already left out. */
function bindable({ edition }: Battle, fighter: Fighter): string[] {
  const { gear = [] } = fighter.creature;
  return [...new Set(gear)].filter(
    (id) =>
      isMagicArm(id) &&
      weaponNamed(edition, blowOfItem(id))?.kind === 'melee' &&
      (fighter.pact?.item !== id || fighter.pact.gone === true)
  );
}

/** Whether somebody may do something with the weapon of their pact as things stand. */
export function mayBond(battle: Battle, fighter: Fighter, { bonds }: SmallAction): boolean {
  const { form, outside, creature } = fighter;
  if (form || outside || fighter.stilled || creature.arms?.pact === undefined) return false;
  const name = pactNameOf(fighter);
  const isHere = name !== undefined && !fighter.pact?.gone;
  switch (bonds) {
    case 'binds':
      return bindable(battle, fighter).some((id) => id !== fighter.pact?.item);
    case 'breaks':
      return fighter.pact?.item !== undefined;
    case 'dismisses':
      return isHere;
    default:
      return (isHere && gripOf(battle, fighter).includes(name)) || planToFree(battle, fighter) !== null;
  }
}

/** Has somebody have another weapon by their pact, or none, from now on. */
function become(fighter: Fighter, pact: PactArm): void {
  fighter.pact = pact;
  fighter.creature = withPact(fighter.creature, pact);
}

/** Takes the weapon of a pact out of the hands of whoever has it and off the floor, for one that is gone. */
function letGo(battle: Battle, fighter: Fighter): void {
  const name = pactNameOf(fighter);
  if (name === undefined) return;
  battle.dropped = battle.dropped?.filter((one) => one.who !== fighter.id || heldAs(one.name) !== name);
  fighter.grip = gripOf(battle, fighter).filter((one) => one !== name);
  emptyArms(fighter, name);
}

/** Has the weapon somebody has by a pact be gone, one of magic staying what it is by the newer rules. */
function endPact(battle: Battle, fighter: Fighter): Beat[] {
  const name = pactNameOf(fighter);
  if (name === undefined || fighter.pact?.gone) return [];
  const { item, of } = fighter.pact ?? {};
  const isLeft = item !== undefined && battle.edition !== '5.1';
  if (!isLeft) letGo(battle, fighter);
  become(fighter, isLeft ? { gone: true } : { ...(item ? { item } : {}), ...(of ? { of } : {}), gone: true });
  return [{ is: 'bonds', who: fighter.id, name, as: isLeft ? 'broken' : 'gone' }];
}

/** Does with the weapon of a pact what somebody has chosen to do. */
export function bond(battle: Battle, fighter: Fighter, action: SmallAction): Beat[] {
  const { bonds, name: by } = action;
  if (!mayBond(battle, fighter, action)) return [];
  const { id: who, pact } = fighter;
  if (bonds === 'dismisses') return endPact(battle, fighter);
  if (bonds === 'breaks') {
    const name = pactNameOf(fighter) ?? blowOfItem(pact?.item ?? '');
    become(fighter, { gone: true });
    return [{ is: 'bonds', who, name, as: 'broken' }];
  }
  const items = bindable(battle, fighter);
  if (bonds === 'binds') {
    const ends = endPact(battle, fighter).filter(() => pact?.item === undefined);
    const options = items.map((id) => ({ id, name: id }));
    const picked = decide(battle, fighter, { is: 'bonds', who, name: by }, options, () => items[0]);
    const item = items.includes(picked) ? picked : items[0];
    become(fighter, { item });
    return [...ends, { is: 'bonds', who, name: blowOfItem(item), as: 'bound' }];
  }
  return makeAnew(battle, fighter, by, battle.edition === '5.1' ? [] : items);
}

/**
 * Has the weapon of a pact be in the hand of whoever has that, the one they had before being it no more: like whichever
 * they pick of the tables, or something magic they carry, by the newer rules; the magic weapon they bound comes back by
 * the older ones where there is one.
 */
function makeAnew(battle: Battle, fighter: Fighter, by: string, items: readonly string[]): Beat[] {
  const { edition } = battle;
  const { id: who, pact } = fighter;
  const isBound = edition === '5.1' && pact?.item !== undefined;
  const usual = pact?.of ?? usualForm(edition, fighter.creature.arms!);
  const forms = pactForms(edition);
  const options = [
    ...items.map((id) => ({ id, name: id })),
    ...[usual, ...forms.filter((one) => one !== usual)].map((id) => ({
      id: id as string,
      name: weaponNameOf(id),
      thing: 'weapon' as const,
    })),
  ];
  const own = (): string => items[0] ?? usual;
  const picked = isBound ? '' : decide(battle, fighter, { is: 'bonds', who, name: by }, options, own);
  const chosen = picked === PASS || !options.some(({ id }) => id === picked) ? own() : picked;
  if (items.includes(chosen)) {
    if (pact?.item === undefined) letGo(battle, fighter);
    become(fighter, { item: chosen });
    return [{ is: 'bonds', who, name: blowOfItem(chosen), as: 'bound' }];
  }
  if (isBound || pact?.item === undefined) letGo(battle, fighter);
  const plan = planToFree(battle, fighter);
  if (!plan) return [];
  const beats = handleWeapons(battle, fighter, plan);
  const of = chosen as WeaponId;
  become(fighter, isBound ? { item: pact!.item } : { of });
  const name = pactNameOf(fighter);
  if (name === undefined) return beats;
  fighter.grip = [name, ...gripOf(battle, fighter).filter((one) => one !== name)];
  return [...beats, { is: 'bonds', who, name, as: 'made' }];
}

/**
 * Has the weapon of a pact be gone that has been farther from whoever has it than a step for a minute, or the bond with
 * it be over, as so many rounds go by.
 */
export function strainPact(battle: Battle, fighter: Fighter, rounds: number): Beat[] {
  const name = pactNameOf(fighter);
  if (name === undefined || fighter.pact?.gone) return [];
  const isFar = battle.dropped?.some(
    (one) =>
      one.who === fighter.id &&
      heldAs(one.name) === name &&
      feetBetween(battle.ground.grid, fighter, { at: one.at, span: 1 }) > NEAR_FT
  );
  const { apart: _, ...pact } = fighter.pact ?? {};
  const apart = isFar ? (fighter.pact?.apart ?? 0) + rounds : 0;
  if (apart >= ROUNDS_A_MINUTE) return endPact(battle, fighter);
  if (apart > 0) fighter.pact = { ...pact, apart };
  else if (fighter.pact?.apart !== undefined) fighter.pact = Object.keys(pact).length > 0 ? pact : undefined;
  return [];
}

/** Has nothing be left of a pact with a weapon as whoever has it dies: one made is gone, and one of magic theirs no more. */
export function endPactAtDeath(battle: Battle, fighter: Fighter): void {
  const name = pactNameOf(fighter);
  if (name === undefined) return;
  if (fighter.creature.arms?.made) letGo(battle, fighter);
  become(fighter, { gone: true });
}

/** What the weapon of a pact is worth to have again to one left to itself: nothing while it has it. */
export function worthOfPactMade(fighter: Fighter, { bonds }: SmallAction): number {
  return bonds === 'makes' && pactNameOf(fighter) === undefined ? 6 : 0;
}

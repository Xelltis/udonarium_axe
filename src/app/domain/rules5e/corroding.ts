import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Corroded, Corrodible, DroppedWeapon, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, foesOf, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { doSave, isMagical, takesHoldOf } from '@axe/domain/rules5e/blows';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { isWeaponBlow, shareLostWithout, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { blowNamed, isOwn } from '@axe/domain/rules5e/gear-kit';
import type { AttackAction, Corroding, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { reactionOf } from '@axe/domain/rules5e/stood-by';
import {
  armourLostBy,
  armourOn,
  holdsPlainShield,
  isArmourRuined,
  isPlainWeapon,
  isRuined,
  isShieldRuined,
  isShooting,
  isWeaponOf,
  isWornOf,
  WEAPON_RUINED,
} from '@axe/domain/rules5e/wearing';

/** Whether no magic is in a weapon somebody strikes a blow with, of its own or by a spell on it for now. */
function isPlain(fighter: Fighter, name: string): boolean {
  const blow = blowNamed(fighter.creature, name);
  return blow !== undefined && isPlainWeapon(fighter.creature, blow) && !isMagical(fighter, blow);
}

/**
 * What of what somebody wears and holds may corrode: what is of the things told and made of what it has to be, with no
 * magic in it and not ruined yet. Of a character of somebody's own nobody knows more than that it may wear armour.
 */
export function corrodiblesOf(battle: Battle, target: Fighter, { things, made }: Corroding): Corrodible[] {
  const { creature } = target;
  if (isOwn(creature)) return things.includes('armour') ? [{ what: 'armour' }] : [];
  const found: Corrodible[] = [];
  const isOf = (what: 'armour' | 'shield'): boolean =>
    things.includes(what) && (!made || isWornOf(creature, made, what));
  if (isOf('armour') && armourOn(creature) && !isArmourRuined(target)) found.push({ what: 'armour' });
  if (isOf('shield') && holdsPlainShield(creature) && !isShieldRuined(target)) found.push({ what: 'shield' });
  if (!things.includes('weapon')) return found;
  const weapons = weaponsHeldBy(battle, target).filter(
    (name) => isPlain(target, name) && (!made || isWeaponOf(name, made))
  );
  return [...found, ...weapons.map((item): Corrodible => ({ what: 'weapon', item }))];
}

/** A fighter with one of its things the worse by one more than it is, and by how much that is in all. */
function worn(fighter: Fighter, { what, item = '' }: Corrodible): { corroded: Corroded; less: number } {
  const { corroded = {}, creature } = fighter;
  if (what === 'weapon') {
    const less = (corroded.weapons?.[item] ?? 0) + 1;
    return { corroded: { ...corroded, weapons: { ...corroded.weapons, [item]: less } }, less };
  }
  if (what === 'shield') {
    const less = (corroded.shield ?? 0) + 1;
    return { corroded: { ...corroded, shield: less }, less };
  }
  const of = armourOn(creature);
  if (!of) return { corroded, less: 0 };
  const less = (corroded.armour?.of === of ? corroded.armour.less : 0) + 1;
  return { corroded: { ...corroded, armour: { of, less } }, less };
}

/** Has something of somebody's be the worse by one more, till it is ruined; of one's own hero that is only told of. */
function corrode(target: Fighter, one: Corrodible, name: string): Beat {
  if (isOwn(target.creature)) return { is: 'corrode', who: target.id, name, ...one, less: 1, unsure: true };
  const { corroded, less } = worn(target, one);
  target.corroded = corroded;
  const ruined = isRuined(corroded, one) ? { ruined: true as const } : {};
  return { is: 'corrode', who: target.id, name, ...one, less, ...ruined };
}

/**
 * How much the worse somebody is for something of theirs corroding once more: by so much as it takes off their armour
 * class, or by one for the weapon they would miss the most, and more than either as it is ruined by it.
 */
function lossBy(battle: Battle, target: Fighter, one: Corrodible): number {
  if (isOwn(target.creature)) return 1;
  const { corroded, less } = worn(target, one);
  if (one.what !== 'weapon') return armourLostBy({ ...target, corroded }) - armourLostBy(target);
  const share = shareLostWithout(battle, target, one.item ?? '');
  return share * (less >= WEAPON_RUINED ? RUINED_WEAPON : 1);
}

/** How much worse being without a weapon is than having it hit or harm the less by one. */
const RUINED_WEAPON = 5;

/** The thing of somebody's they would be the worst for the corroding of, and how much so; nothing where none may. */
export function mostCorroded(
  battle: Battle,
  target: Fighter,
  corroding: Corroding
): { readonly one: Corrodible; readonly loss: number } | undefined {
  return corrodiblesOf(battle, target, corroding)
    .map((one) => ({ one, loss: lossBy(battle, target, one) }))
    .reduce<{ one: Corrodible; loss: number } | undefined>(
      (best, now) => (best && best.loss >= now.loss ? best : now),
      undefined
    );
}

const idOf = ({ what, item }: Corrodible): string => (item === undefined ? what : `${what}/${item}`);

/**
 * Has one thing of somebody's corrode by what another does to them: the one that other picks, where it may be any of
 * several, or else the one they would be the worst for.
 */
export function corrodeOne(battle: Battle, by: Fighter, target: Fighter, corroding: Corroding, name: string): Beat[] {
  const all = corrodiblesOf(battle, target, corroding);
  if (all.length < 1) return [];
  const itself = (): string => {
    const most = mostCorroded(battle, target, corroding);
    return most ? idOf(most.one) : PASS;
  };
  const options = all.map((one): AskOption => ({ id: idOf(one), name: one.item ?? '', thing: one.what }));
  const about = { is: 'corrodes', who: by.id, at: target.id, name } as const;
  const pick = all.length < 2 ? idOf(all[0]) : decide(battle, by, about, options, itself);
  const one = all.find((it) => idOf(it) === pick);
  return one ? [corrode(target, one, name)] : [];
}

/**
 * Has the weapon a blow was struck with corrode by what the one it hit is made of (see `CreatureTrait.corrodes`), be it
 * thrown. One that shoots touches nobody, and nobody knows whether a weapon of one's own hero from afar does.
 */
export function corrodeStriker(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  { far, dealt }: { readonly far: boolean; readonly dealt: boolean }
): Beat[] {
  const isKnown = !isOwn(attacker.creature);
  const item = action.struckWith ?? action.name;
  if (far && (!isKnown || isShooting(item))) return [];
  if ((isKnown && !isWeaponBlow(battle.edition, item)) || !isPlain(attacker, item)) return [];
  return (target.creature.traits ?? []).flatMap(({ name, corrodes }) => {
    if (!corrodes || (corrodes.dealing && !dealt)) return [];
    const { made } = corrodes;
    if (made && isKnown && !isWeaponOf(item, made)) return [];
    return [corrode(attacker, { what: 'weapon', item }, name)];
  });
}

/**
 * Has somebody an attack just hit do something else it does to one near it, with its reaction, where it has such a
 * reaction (see `Reacting`): to whoever hit it, where it may be done to that one, and else to the one it does best to.
 */
export function lashOut(battle: Battle, fighter: Fighter, by: Fighter, beats: readonly Beat[], draw: Draw): Beat[] {
  const blow = beats.find((beat) => beat.is === 'attack' && beat.target === fighter.id && beat.hit);
  const found = blow ? reactionOf(fighter, 'lash') : undefined;
  if (!found || blow?.is !== 'attack') return [];
  const { name } = found.action;
  const lash = fighter.creature.actions?.find(
    (one): one is SaveAction => one.kind === 'save' && one.name === found.reacting.by
  );
  const corroding = lash?.fail?.corrodes;
  if (!lash || !corroding) return [];
  const near = foesOf(battle, fighter).filter(
    (one) =>
      feetBetween(battle.ground.grid, fighter, one) <= (lash.range ?? FEET_A_CELL) &&
      takesHoldOf(battle, fighter, one, lash)
  );
  const lossOf = (one: Fighter): number =>
    (mostCorroded(battle, one, corroding)?.loss ?? 0) + (one === by ? Infinity : 0);
  const best = near.reduce<Fighter | undefined>(
    (most, one) => (most && lossOf(most) >= lossOf(one) ? most : one),
    undefined
  );
  if (!best) return [];
  const options = near.map(({ id }): AskOption => ({ id, name, who: id, reaction: true }));
  const about = { is: 'hit', who: by.id, at: fighter.id, name: blow.name } as const;
  const pick = decide(battle, fighter, about, options, () => best.id);
  if (!near.some(({ id }) => id === pick)) return [];
  takeReaction(fighter);
  return doSave(battle, fighter, { ...lash, name }, { targets: [pick] }, 'reaction', draw);
}

/** The weapons that lie near enough for a fighter to ruin at a touch by something it does, no magic being in them. */
export function ruinablesOf(battle: Battle, fighter: Fighter, { range, made, sighted }: SmallAction): DroppedWeapon[] {
  return (battle.dropped ?? []).filter(({ who, name, at }) => {
    const owner = fighterOf(battle, who);
    const spot = { at, span: 1 };
    if (!owner || !isPlain(owner, name) || (made && !isWeaponOf(name, made))) return false;
    if (feetBetween(battle.ground.grid, fighter, spot) > (range ?? FEET_A_CELL)) return false;
    return !sighted || canSeeAt(battle, fighter, spot);
  });
}

/** Has a fighter ruin a weapon that lies on a cell by something it does, where it may (see `ruinablesOf`). */
export function ruin(battle: Battle, fighter: Fighter, action: SmallAction, at: number): Beat[] {
  const found = ruinablesOf(battle, fighter, action).find((one) => one.at === at);
  const owner = found && fighterOf(battle, found.who);
  if (!found || !owner) return [];
  const { name: item } = found;
  battle.dropped = battle.dropped?.filter((one) => one !== found);
  owner.corroded = { ...owner.corroded, weapons: { ...owner.corroded?.weapons, [item]: WEAPON_RUINED } };
  const less = WEAPON_RUINED;
  return [{ is: 'corrode', who: owner.id, name: action.name, what: 'weapon', item, less, ruined: true }];
}

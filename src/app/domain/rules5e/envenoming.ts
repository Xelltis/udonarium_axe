import { ammoFor, ownAmmoIn } from '@axe/domain/rules5e/ammo';
import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { gearBehind, gearName } from '@axe/domain/rules5e/gear-names';
import { weaponsOwned } from '@axe/domain/rules5e/grips';
import { askSaves, grant, inflict } from '@axe/domain/rules5e/harm';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import { BASIC_POISON } from '@axe/domain/rules5e/poison-vials';
import { poisonThem } from '@axe/domain/rules5e/poisons';
import type { AttackAction, SaveAsked, Venomed } from '@axe/domain/rules5e/rules-data';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { AMMO_KINDS, type AmmoKind, isStruckWith, weaponNamed } from '@axe/domain/rules5e/weapons';

/**
 * Poison put on what cuts or pierces, a weapon, some ammunition, a trap or caltrops, and what comes of it as somebody is harmed
 * by that: one vial of the basic sort is put on three pieces of ammunition and dries within a minute, and a dose of any
 * other is put on one, and stays till it has got into somebody.
 */

/** How many pieces of ammunition a vial of the basic poison is put on, and a dose of any other. */
const PIECES = 3;
/** The rounds the basic poison stays wet for. */
const MINUTE = 10;

/** What may be laid down with a poison on it, that wounds whoever steps on it. */
const LAID_OUT = ['hunting-trap', 'caltrops'] as const satisfies readonly GearId[];

/** What the basic poison does by the older rules, each time it gets into somebody, and by the newer the once. */
const EARLIER: SaveAsked = { save: 'con', dc: 10, fail: { damage: [{ dice: '1d4', type: 'poison' }] } };
const LATER = { damage: [{ dice: '1d4', type: 'poison' as const }] };

/** Whether a poison gets at somebody by a hit alone, with no wound: so does the basic sort of the older rules. */
function getsInByHit({ edition }: Pick<Battle, 'edition'>, id: string): boolean {
  return edition === '5.1' && id === BASIC_POISON;
}

/**
 * What a poison may be put on, of what somebody has of its own: a weapon by its name, or some ammunition by its kind.
 * It goes on what cuts or pierces, and on a stone to sling where a hit is enough for it; and all but the basic sort on
 * what the party has to lay down for others to step on as well (`laid`), for the one that lays it.
 */
export function envenomable(
  battle: Battle,
  fighter: Fighter,
  id: string
): { weapons: string[]; ammo: AmmoKind[]; laid: GearId[] } {
  const { edition } = battle;
  const isByHit = getsInByHit(battle, id);
  const isSharp = (name: string): boolean => {
    const sheet = weaponNamed(edition, name);
    return !!sheet && !sheet.shoots && !!sheet.damage && sheet.damage[1] !== 'bludgeoning';
  };
  const own = new Set(ownAmmoIn(fighter).map(({ kind }) => kind));
  return {
    weapons: weaponsOwned(battle, fighter).filter(isSharp),
    ammo: AMMO_KINDS.filter((kind) => own.has(kind) && (isByHit || kind !== 'stone')),
    laid: id === BASIC_POISON ? [] : LAID_OUT.filter((good) => goodsLeft(battle, good) > 0),
  };
}

/** Whether somebody has anything about it that a poison may be put on. */
export function mayEnvenom(battle: Battle, fighter: Fighter, id: string): boolean {
  const { weapons, ammo, laid } = envenomable(battle, fighter, id);
  return weapons.length + ammo.length + laid.length > 0;
}

/**
 * Has somebody put a poison on a weapon of its own, on some of its ammunition or on what it lays down next, whichever
 * it picks (see {@link envenomable}); one weapon has but one poison on it.
 */
export function envenom(battle: Battle, fighter: Fighter, id: string, draw: Draw): Beat[] {
  const { weapons, ammo, laid } = envenomable(battle, fighter, id);
  const isBasic = id === BASIC_POISON;
  const pieces = isBasic ? PIECES : 1;
  const options = [
    ...weapons.map((name) => ({ id: name, name, thing: 'weapon' as const })),
    ...ammo.map((kind) => ({ id: kind, name: kind, thing: 'ammo' as const, count: pieces })),
    ...laid.map((good) => ({ id: good, name: good, thing: 'good' as const })),
  ];
  if (options.length < 1) return [];
  const name = gearName(id, 'coat');
  const itself = (): string => options[0].id;
  const picked =
    options.length < 2 ? '' : decide(battle, fighter, { is: 'coats', who: fighter.id, name }, options, itself);
  const pick = options.some((one) => one.id === picked) ? picked : itself();
  const shot = ammo.find((kind) => kind === pick);
  const good = laid.find((one) => one === pick);
  const on = shot ? { ammo: shot, left: pieces } : good ? { laid: good } : { weapon: pick };
  const venomed: Venomed = { of: id, ...on };
  const dry = dropEffects(fighter, ({ boon }) => isOn(boon?.venomed, venomed));
  const others = fighter.effects.filter((one) => one.name === name);
  const turns = isBasic ? MINUTE : ROUNDS_WITHOUT_END;
  const beats = grant(battle, fighter, { venomed }, { name, by: fighter.id, turns }, draw);
  fighter.effects.push(...others);
  return [...dry, ...beats];
}

/** Has what somebody has just laid down carry the poison they put on it for that (see {@link envenom}), if any. */
export function envenomLaid(fighter: Fighter, laid: StandingSpell): void {
  const good = gearBehind(laid.spell)?.id;
  const on = fighter.effects.find(({ boon }) => boon?.venomed?.laid !== undefined && boon.venomed.laid === good);
  if (!on) return;
  laid.venom = on.boon?.venomed?.of;
  dropEffects(fighter, (one) => one === on);
}

/** Has whoever takes up what was laid down with poison on it have that on it still, for when it is laid down again. */
export function keepVenom(fighter: Fighter, { spell, venom, from }: StandingSpell): void {
  const laid = LAID_OUT.find((good) => good === gearBehind(spell)?.id);
  if (venom === undefined || !laid) return;
  const boon = { venomed: { of: venom, laid } };
  fighter.effects.push({ name: gearName(venom, 'coat'), from, boon, turns: ROUNDS_WITHOUT_END });
}

/** Has the poison on what was laid down get into whoever that wounded, which is gone from it with that. */
export function biteWithVenom(
  battle: Battle,
  by: Fighter,
  laid: StandingSpell,
  target: Fighter,
  dealt: readonly Beat[],
  draw: Draw
): Beat[] {
  const { venom } = laid;
  if (venom === undefined || !isWounded(dealt, target)) return [];
  delete laid.venom;
  return poisonThem(battle, by, [target], venom, draw);
}

/** Whether two poisons are on the same thing. */
function isOn(one: Venomed | undefined, other: Venomed): boolean {
  return one !== undefined && one.weapon === other.weapon && one.ammo === other.ammo && one.laid === other.laid;
}

/** The poison a blow is struck with, on its weapon or on the piece it is shot with. */
function venomOn(
  battle: Battle,
  fighter: Fighter,
  action: AttackAction
): (EffectOn & { boon: { venomed: Venomed } }) | undefined {
  const kind = ammoFor(battle, action);
  return fighter.effects.find((one): one is EffectOn & { boon: { venomed: Venomed } } => {
    const venomed = one.boon?.venomed;
    if (!venomed) return false;
    if (venomed.weapon === undefined) return kind !== undefined && venomed.ammo === kind;
    return kind === undefined && isStruckWith(fighter.creature, action, venomed.weapon);
  });
}

/**
 * The poison somebody strikes a blow with, by what it goes by, or nothing: a piece it is on is shot with that blow,
 * whether that hits or not.
 */
export function venomStruckWith(battle: Battle, fighter: Fighter, action: AttackAction): string | undefined {
  const on = venomOn(battle, fighter, action);
  if (!on) return undefined;
  const { venomed } = on.boon;
  if (venomed.left === undefined) return venomed.of;
  if (venomed.left > 1) on.boon = { ...on.boon, venomed: { ...venomed, left: venomed.left - 1 } };
  else dropEffects(fighter, (one) => one === on);
  return venomed.of;
}

/**
 * What the poison a blow was struck with does to whoever that hit, where it cut or pierced it at all (`dealt`): the
 * dose is gone from the weapon with that. Where a hit is enough for it, it stays on till it dries.
 */
export function deliverVenom(
  battle: Battle,
  fighter: Fighter,
  target: Fighter,
  {
    action,
    venom,
    dealt,
    crit,
  }: { action: AttackAction; venom: string | undefined; dealt: readonly Beat[]; crit: boolean },
  draw: Draw
): Beat[] {
  if (venom === undefined) return [];
  const name = gearName(venom);
  if (getsInByHit(battle, venom)) {
    return askSaves(battle, fighter, [target], EARLIER, { name, withBlow: true, origin: fighter }, draw);
  }
  if (!isWounded(dealt, target)) return [];
  const on = venomOn(battle, fighter, action);
  const dry = on?.boon.venomed.weapon !== undefined ? dropEffects(fighter, (one) => one === on) : [];
  if (venom !== BASIC_POISON)
    return [...dry, ...poisonThem(battle, fighter, [target], venom, draw, { withBlow: true })];
  return [...dry, ...inflict(battle, fighter, target, LATER, { name, by: fighter.id }, { crit }, draw)];
}

/** Whether what a creature was just dealt cut or pierced it. */
function isWounded(dealt: readonly Beat[], { id }: Fighter): boolean {
  return dealt.some(
    (beat) =>
      beat.is === 'hurt' &&
      beat.who === id &&
      beat.parts.some(({ type, amount }) => amount > 0 && (type === 'piercing' || type === 'slashing'))
  );
}

/** Washes the poison off whatever those under water altogether have it on. */
export function washOff(battle: Battle): Beat[] {
  const isOn = ({ boon, name }: EffectOn): boolean => boon?.venomed !== undefined && gearBehind(name) !== null;
  return battle.fighters
    .filter((one) => one.effects.some(isOn) && isUnderwater(battle, one))
    .flatMap((one) => dropEffects(one, isOn));
}

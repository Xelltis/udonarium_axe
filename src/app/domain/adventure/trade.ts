import { coinsIn, COPPER_A_GOLD, type RunPouch, withCoins } from '@axe/domain/adventure/run-pouch';
import { ownAmmoLeft } from '@axe/domain/rules5e/ammo';
import type { Pack, Quiver } from '@axe/domain/rules5e/arming';
import type { Battle, Corroded, Fighter } from '@axe/domain/rules5e/battle';
import { ammoIn, silveredOf, weaponsIn, withAmmo, withWeapons } from '@axe/domain/rules5e/carried-arms';
import { allOf, countOf, goodOf, type Goods, unpacked, without } from '@axe/domain/rules5e/gear-goods';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { armsOfOwn, isMissedBy } from '@axe/domain/rules5e/grips';
import { isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import { clothesAmong, itemBehind, magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import {
  ammoBehind,
  ammoWare,
  animalBehind,
  magicBehind,
  magicWare,
  SILVERING,
  soldFor,
  type Ware,
  wareOf,
  weaponBehind,
  weaponWare,
} from '@axe/domain/rules5e/wares';
import { AMMO_KINDS, heldAs, type WeaponId, weaponNameOf } from '@axe/domain/rules5e/weapons';

/**
 * What is done in a shop: something bought or sold, a weapon or ammunition silvered; and, by whoever runs the
 * adventure, something handed over for nothing, or money given and taken.
 */
export const TRADE_WAYS = ['buy', 'sell', 'silver', 'give', 'coins'] as const;
export type TradeWay = (typeof TRADE_WAYS)[number];

/** One thing asked for in a shop. */
export interface TradeAsked {
  readonly is: TradeWay;
  /**
   * How many: as many lots of a ware as are bought or given, as many pieces of it as are sold or silvered, or the
   * copper pieces given, less than nothing for those that are taken.
   */
  readonly count: number;
  /** Which ware, by what it goes by; blank for money. */
  readonly id: string;
}

/**
 * Why something a party has cannot be sold: the book has no price for it; some of what it does has been used and has
 * not come back yet, or a kit is not whole any more; it has corroded; nobody knows what it is; its curse does not let
 * go of whoever has it; the magic somebody wears is on it; or it lies on the floor, or holds somebody or something.
 */
export const SALE_BARS = ['priceless', 'used', 'spoiled', 'unknown', 'cursed', 'enchanted', 'away'] as const;
export type SaleBar = (typeof SALE_BARS)[number];

/**
 * What of a party's goes into a trade: what they carry between them, and what the one who trades carries to fight with.
 */
export interface Trader {
  /** What the party carries between them, with what it has of goods written down. */
  readonly pouch: RunPouch & { readonly goods: Goods };
  /** The weapons and the ammunition of the one who trades, as many as are left; none for one whose own are not kept. */
  readonly pack?: Pack;
  /** What of those cannot be sold, by what it goes by among the wares. */
  readonly barred: Readonly<Record<string, SaleBar>>;
  /** How many of some goods or animals are there to be sold, where some of them are in use. */
  readonly free: Goods;
  /** How many animals of each kind go with the party that are its own, by what they go by among the wares. */
  readonly animals?: Goods;
}

/** What a trade goes by. */
export interface TradeRules {
  readonly edition: RulesEdition;
  readonly spellOf: (id: string) => Spell | undefined;
}

/** The most of anything that is asked for at once, and the most money that changes hands so. */
const MOST_AT_ONCE = 999;
const MOST_COPPER = 1e9;

/** Writes what is asked for in a shop, for the seat that runs the adventure. */
export function writeTrade({ is, count, id }: TradeAsked): string {
  return `${is} ${count} ${id}`;
}

/** Reads what {@link writeTrade} wrote, or null for what it never would. */
export function readTrade(written: string): TradeAsked | null {
  const [, way, digits, id] = /^([a-z]+) (-?\d+) (.*)$/.exec(written) ?? [];
  const is = TRADE_WAYS.find((one) => one === way);
  const count = Number(digits);
  if (!is) return null;
  if (is === 'coins') return id === '' && count !== 0 && Math.abs(count) <= MOST_COPPER ? { is, count, id } : null;
  return id !== '' && count >= 1 && count <= MOST_AT_ONCE ? { is, count, id } : null;
}

/**
 * Those of a party's things that somebody trades, as they stand now: with the ammunition as it is left, and without the
 * armour and the shield they have on that are magic, which are none of those their pack has.
 */
export function traderOf(pouch: RunPouch, battle: Battle, fighter: Fighter, worn: readonly string[]): Trader {
  const { goods = {} } = battle;
  const pack = armsOfOwn(fighter)?.pack;
  const free = Object.fromEntries(Object.keys(goods).map((id) => [id, goodsLeft(battle, id)]));
  if (!pack) return { pouch: { ...pouch, goods }, barred: {}, free };
  const left = (isSilvered: boolean): Quiver =>
    Object.fromEntries(
      AMMO_KINDS.flatMap((kind) => {
        const count = ownAmmoLeft(fighter, isSilvered ? `silvered/${kind}` : kind);
        return count > 0 ? [[kind, count]] : [];
      })
    );
  const { ammo: _, silvered: __, armour, shield, ...arms } = pack;
  const magic = clothesAmong(worn);
  const [ammo, silvered] = [left(false), left(true)];
  return {
    pouch: { ...pouch, goods },
    pack: {
      ...arms,
      ...(armour && !magic.armour ? { armour } : {}),
      ...(shield && !magic.shield ? { shield } : {}),
      ...(Object.keys(ammo).length > 0 ? { ammo } : {}),
      ...(Object.keys(silvered).length > 0 ? { silvered } : {}),
    },
    barred: Object.fromEntries(
      pack.weapons.flatMap(({ of }) => {
        const bar = barOf(battle, fighter, of, worn);
        return bar ? [false, true].map((isSilvered) => [weaponWare(of, isSilvered), bar]) : [];
      })
    ),
    free,
  };
}

function barOf(battle: Battle, fighter: Fighter, of: WeaponId, worn: readonly string[]): SaleBar | undefined {
  const name = weaponNameOf(of);
  const isItsOwn = (blow: string): boolean => heldAs(blow) === name;
  if (Object.keys(fighter.corroded?.weapons ?? {}).some(isItsOwn)) return 'spoiled';
  if ((battle.dropped ?? []).some((one) => isMissedBy(fighter, one) && isItsOwn(one.name))) return 'away';
  const isOn = (id: string): boolean => {
    const item = itemBehind(id);
    return item?.toldBy === 'blow' && isItsOwn(item.of);
  };
  return worn.some(isOn) ? 'enchanted' : undefined;
}

/** How many of a ware somebody trading has. */
export function countHad({ pouch, pack, animals = {} }: Trader, id: string): number {
  const weapon = weaponBehind(id);
  const ammo = ammoBehind(id);
  const magic = magicBehind(id);
  if (weapon && pack) return weaponsIn(pack, weapon.isSilvered ? silveredOf(weapon.of) : { of: weapon.of });
  if (ammo && pack) return ammoIn(pack, { kind: ammo.kind, silvered: ammo.isSilvered });
  if (magic !== undefined) return Object.hasOwn(pouch.items, magic) ? pouch.items[magic] : 0;
  return countOf(animalBehind(id) ? animals : pouch.goods, id);
}

/** Those trading with so many more pieces of a ware, or fewer for a number below nothing, which there have to be. */
function withMore(trader: Trader, id: string, more: number): Trader {
  const { pouch, pack } = trader;
  const weapon = weaponBehind(id);
  const ammo = ammoBehind(id);
  const magic = magicBehind(id);
  if (weapon && pack)
    return { ...trader, pack: withWeapons(pack, weapon.isSilvered ? silveredOf(weapon.of) : { of: weapon.of }, more) };
  if (ammo && pack) return { ...trader, pack: withAmmo(pack, { kind: ammo.kind, silvered: ammo.isSilvered }, more) };
  if (magic !== undefined) return { ...trader, pouch: { ...pouch, items: changed(pouch.items, magic, more) } };
  if (animalBehind(id)) return { ...trader, animals: changed(trader.animals ?? {}, id, more) };
  return { ...trader, pouch: { ...pouch, goods: changed(pouch.goods, id, more) } };
}

function changed(goods: Goods, id: string, more: number): Goods {
  return more >= 0 ? allOf(goods, { [id]: more }) : (without(goods, id, -more) ?? goods);
}

function paying(trader: Trader, copper: number): Trader | null {
  const left = coinsIn(trader.pouch) - copper;
  return left < 0 ? null : { ...trader, pouch: { ...withCoins(trader.pouch, left), goods: trader.pouch.goods } };
}

/** What comes of something asked for in a shop, or null for what cannot be done as things stand. */
export function traded(trader: Trader, asked: TradeAsked, rules: TradeRules): Trader | null {
  const { is, count, id } = asked;
  if (is === 'coins') return paying(trader, -count);
  if (is === 'give') return given(trader, id, count, rules);
  if (is === 'silver') return silvered(trader, id, count, rules);
  const ware = wareOf(id, rules.edition, rules.spellOf);
  if (!ware) return null;
  if (is === 'buy') return paying(given(trader, id, count, rules)!, ware.cost * count);
  const mayGo = count % ware.least === 0 && count <= sellableOf(trader, id, rules).count;
  return mayGo ? paying(withMore(trader, id, -count), -soldFor(ware, count)) : null;
}

/** Those trading with so many lots of something more, for nothing: of what a shop sells, or of what is only found. */
function given(trader: Trader, id: string, lots: number, { edition, spellOf }: TradeRules): Trader | null {
  const ware = wareOf(id, edition, spellOf);
  if (!ware) return goodOf(id, edition) || magicItemOf(magicBehind(id) ?? '') ? withMore(trader, id, lots) : null;
  const weapon = weaponBehind(id);
  if (weapon) return withMore(withoutSpoiled(trader, weapon.of), id, lots);
  if (!goodOf(id, edition)) return withMore(trader, id, ware.lot * lots);
  const { pouch } = trader;
  return { ...trader, pouch: { ...pouch, goods: allOf(pouch.goods, unpacked(id, edition, lots)) } };
}

/** Those trading without the weapons of a kind that have corroded, which are cast off as there is a new one. */
function withoutSpoiled(trader: Trader, of: WeaponId): Trader {
  const { pack, barred } = trader;
  const isSpoiled = pack && barred[weaponWare(of)] === 'spoiled';
  return isSpoiled ? { ...trader, pack: { ...pack, weapons: pack.weapons.filter((one) => one.of !== of) } } : trader;
}

/** What somebody has that is corroded once they have a new weapon of a kind in place of one that was. */
export function corrodedBeside({ weapons = {}, ...others }: Corroded, of: WeaponId): Corroded | undefined {
  const name = weaponNameOf(of);
  const left = Object.fromEntries(Object.entries(weapons).filter(([blow]) => heldAs(blow) !== name));
  const all = { ...others, ...(Object.keys(left).length > 0 ? { weapons: left } : {}) };
  return Object.keys(all).length > 0 ? all : undefined;
}

/**
 * What silver on so many plain weapons of a kind, or on so many pieces of plain ammunition, costs, in copper pieces.
 */
export function silverCost(id: string, count: number): number {
  return SILVERING.cost * (ammoBehind(id) ? Math.ceil(count / SILVERING.shots) : count);
}

function silvered(trader: Trader, id: string, count: number, { edition }: TradeRules): Trader | null {
  const weapon = weaponBehind(id);
  const ammo = ammoBehind(id);
  const isPlain = (weapon && !weapon.isSilvered) || (ammo && !ammo.isSilvered);
  if (edition !== '5.1' || !isPlain || countHad(trader, id) < count || trader.barred[id]) return null;
  const now = weapon ? weaponWare(weapon.of, true) : ammoWare(ammo!.kind, true);
  return paying(withMore(withMore(trader, id, -count), now, count), silverCost(id, count));
}

/** How many of something could be sold, and why no more of it, or none, where that is less than there are. */
export function sellableOf(
  trader: Trader,
  id: string,
  { edition, spellOf }: TradeRules
): { readonly count: number; readonly bar?: SaleBar } {
  const { pouch, pack, barred, free } = trader;
  const had = countHad(trader, id);
  const magic = magicBehind(id);
  const none = (bar: SaleBar) => ({ count: 0, bar });
  if (magic !== undefined && isUnknown(magic)) return none('unknown');
  const ware = wareOf(id, edition, spellOf);
  if (!ware) return none('priceless');
  if (magic !== undefined) {
    if (Object.values(pouch.cursed ?? {}).some((those) => those.includes(trueName(magic)))) return none('cursed');
    const fresh = had - (pouch.kept?.[magic]?.length ?? 0);
    return fresh < had ? { count: Math.max(0, fresh), bar: 'used' } : { count: had };
  }
  if (Object.hasOwn(barred, id)) return none(barred[id]);
  const isOfPack = pack && (weaponBehind(id) || ammoBehind(id));
  const there = isOfPack || !Object.hasOwn(free, id) ? had : Math.min(had, free[id]);
  const whole = there - (there % ware.least);
  if (whole === had) return { count: had };
  return { count: whole, bar: there < had ? 'away' : 'used' };
}

/** What those trading have that a shop might take, by what each goes by, in the order they are told of. */
export function thingsHad({ pouch, pack, animals = {} }: Trader): string[] {
  const arms = (pack?.weapons ?? []).flatMap(({ of, metal }) =>
    metal === 'adamantine' ? [] : [weaponWare(of, metal === 'silvered')]
  );
  const shots = AMMO_KINDS.flatMap((kind) => [
    ...(pack?.ammo?.[kind] ? [ammoWare(kind)] : []),
    ...(pack?.silvered?.[kind] ? [ammoWare(kind, true)] : []),
  ]);
  const goods = Object.keys(pouch.goods);
  const items = Object.keys(pouch.items).map(magicWare);
  return [...new Set([...arms, ...shots, ...Object.keys(animals), ...goods, ...items])];
}

/** How many lots of a ware there is money for. */
export function lotsPaidFor(pouch: RunPouch, { cost }: Ware): number {
  return cost > 0 ? Math.min(MOST_AT_ONCE, Math.floor(coinsIn(pouch) / cost)) : MOST_AT_ONCE;
}

/** So many copper pieces in gold, silver and copper, as they are told. */
export function coinsTold(copper: number): { readonly gold: number; readonly silver: number; readonly copper: number } {
  const change = copper % COPPER_A_GOLD;
  return { gold: Math.floor(copper / COPPER_A_GOLD), silver: Math.floor(change / 10), copper: change % 10 };
}

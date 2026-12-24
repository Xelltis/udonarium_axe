import { ownAmmoIn } from '@axe/domain/rules5e/ammo';
import { bardingAmong } from '@axe/domain/rules5e/barding';
import { boonsOf, type Fighter } from '@axe/domain/rules5e/battle';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { goodOf, type Goods } from '@axe/domain/rules5e/gear-goods';
import { armsOfOwn, countCarried } from '@axe/domain/rules5e/grips';
import { CREATURE_SIZES, type CreatureSize, type RulesEdition, type Spell } from '@axe/domain/rules5e/rules-data';
import { ammoWare, magicWare, wareOf, weightFor } from '@axe/domain/rules5e/wares';
import { heldAs, weaponNamed, weaponOf } from '@axe/domain/rules5e/weapons';

/** How many pounds one carries for each point of its strength, by its size: as many in both books. */
const A_POINT: Readonly<Record<CreatureSize, number>> = {
  tiny: 7.5,
  small: 15,
  medium: 15,
  large: 30,
  huge: 60,
  gargantuan: 120,
};
/** The traits that have one count as a size larger for what it can carry. */
const LARGER_TO_CARRY: readonly string[] = ['Powerful Build', 'Beast of Burden'];
/** How many coins there are to a pound. */
const COINS_A_POUND = 50;
const COPPER_A_GOLD = 100;
const COPPER_A_SILVER = 10;

/** How many pounds somebody can carry, by its strength, its size and what is on it. */
export function carriedAtMost(fighter: Fighter): number {
  const { size, traits = [] } = fighter.creature;
  const larger = traits.some(({ name }) => LARGER_TO_CARRY.includes(name)) ? 1 : 0;
  const at = Math.min(CREATURE_SIZES.indexOf(size) + larger, CREATURE_SIZES.length - 1);
  const twice = boonsOf(fighter).some(({ carriesTwice }) => carriesTwice) ? 2 : 1;
  return scoreOf(fighter, 'str') * A_POINT[CREATURE_SIZES[at]] * twice;
}

/** How many pounds one of a size weighs in the body, as the older book tells of its peoples: a halfling, and a human. */
const BODY: Readonly<Record<CreatureSize, number>> = {
  tiny: 5,
  small: 40,
  medium: 165,
  large: 1000,
  huge: 8000,
  gargantuan: 60000,
};
/** The peoples whom it tells something else of. */
const BODY_OF: Readonly<Record<string, number>> = { dwarf: 150, elf: 120, dragonborn: 250, 'half-orc': 215 };

/** How many pounds somebody weighs with nothing on. */
export function bodyWeightOf({ creature: { size, tags = [] } }: Pick<Fighter, 'creature'>): number {
  const told = Object.keys(BODY_OF).find((people) => tags.includes(people));
  return told ? BODY_OF[told] : BODY[size];
}

/** How many pounds the weapons, the ammunition and the armour weigh that somebody goes about with. */
export function weightOfOwn(fighter: Fighter, edition: RulesEdition): number {
  const { creature } = fighter;
  const pack = armsOfOwn(fighter)?.pack;
  const names = new Set((creature.actions ?? []).flatMap((one) => (one.kind === 'attack' ? [heldAs(one.name)] : [])));
  const weapons = pack
    ? pack.weapons.reduce((sum, { of, count }) => sum + (weaponOf(edition, of)?.weight ?? 0) * count, 0)
    : [...names].reduce(
        (sum, name) => sum + (weaponNamed(edition, name)?.weight ?? 0) * countCarried({ edition }, fighter, name),
        0
      );
  const shots = ownAmmoIn(fighter).reduce((sum, { kind, count }) => {
    const ware = wareOf(ammoWare(kind), edition, () => undefined);
    return sum + (ware ? weightFor(ware, count) : 0);
  }, 0);
  const worn = [
    bardingAmong(fighter.clad ?? []) ? undefined : creature.wears,
    creature.tags?.includes('shield') ? 'shield' : undefined,
    ...(fighter.clad ?? []),
  ];
  return worn.reduce<number>((sum, id) => sum + (id ? (goodOf(id, edition)?.weight ?? 0) : 0), weapons + shots);
}

/** What a party has between them that weighs something. */
export interface SharedLoad {
  /** Their money, in copper pieces, carried in as few coins of gold, silver and copper as it comes to. */
  readonly copper: number;
  readonly goods?: Goods;
  /** What is magic among it, by what it goes by. */
  readonly items?: Readonly<Record<string, number>>;
}

/** How many pounds what a party has between them weighs. */
export function weightOfShared(
  { copper, goods = {}, items = {} }: SharedLoad,
  edition: RulesEdition,
  spellOf: (id: string) => Spell | undefined
): number {
  const change = copper % COPPER_A_GOLD;
  const coins = Math.floor(copper / COPPER_A_GOLD) + Math.floor(change / COPPER_A_SILVER) + (change % COPPER_A_SILVER);
  const weigh = ([id, count]: readonly [string, number]): number => {
    const ware = wareOf(id, edition, spellOf);
    return ware ? weightFor(ware, count) : 0;
  };
  const magic = Object.entries(items).map(([id, count]) => [magicWare(id), count] as const);
  return [...Object.entries(goods), ...magic].reduce((sum, one) => sum + weigh(one), coins / COINS_A_POUND);
}

/** How much some have on them between them, and how much they can carry, in pounds. */
export interface Burden {
  readonly load: number;
  readonly most: number;
}

/** What each of a party goes about with and what they have between them weighs together, against all they can carry. */
export function burdenOf(
  party: readonly Fighter[],
  shared: SharedLoad,
  edition: RulesEdition,
  spellOf: (id: string) => Spell | undefined
): Burden {
  const own = party.reduce((sum, one) => sum + weightOfOwn(one, edition), 0);
  const stowed = party.reduce((sum, one) => sum + boonsOf(one).reduce((all, { stows = 0 }) => all + stows, 0), 0);
  return {
    load: own + Math.max(0, weightOfShared(shared, edition, spellOf) - stowed),
    most: party.reduce((sum, one) => sum + carriedAtMost(one), 0),
  };
}

/** Whether some have more on them than they can carry, and get on by no more than five feet in a round for it. */
export function isLaden({ load, most }: Burden): boolean {
  return load > most;
}

/**
 * Whether something could not even be dragged along on top of what some have on them: twice what they carry is the
 * most.
 */
export function isTooMuch({ load, most }: Burden, more: number): boolean {
  return more > 0 && load + more > 2 * most;
}

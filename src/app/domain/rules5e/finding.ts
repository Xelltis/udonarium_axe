import { MAGIC_TRAPS } from '@axe/domain/rules5e/auras';
import {
  type Battle,
  boonsOf,
  type Fighter,
  homeOf,
  isHere,
  isUp,
  traitBoonsOf,
  traitCounts,
} from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { isUnfound } from '@axe/domain/rules5e/closed-minds';
import type { CompassWay } from '@axe/domain/rules5e/compelled';
import { canSee, canSeeAt } from '@axe/domain/rules5e/conditions';
import { weaponsOn } from '@axe/domain/rules5e/dropped-weapons';
import {
  cellsOfSnare,
  everybody,
  feetToSpot,
  type FloorThing,
  hasLinePastDoors,
  hiddenTraps,
  nearestOf,
  type Quarry,
  type Sought,
  type Spot,
} from '@axe/domain/rules5e/floor-facts';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import type { Snare, SnareKind } from '@axe/domain/rules5e/snares';
import { isWeaponId, weaponNamed, weaponsWith } from '@axe/domain/rules5e/weapons';

/** What there is about one that something on it finds: magic, poison, or hallowed ground. */
export type FindableSort = 'magic' | 'poison' | 'hallowed';

/**
 * What something on a creature lets it find for as long as it lasts, as near as so many feet: where each of a sort is
 * or, where that cannot be told, that there is any; or the way to the nearest of what it is asked after (`way`), which
 * is anybody its caster has `met`, or any thing it knows (`thing`), till that is chosen (see `seekWaysOf`), and nothing
 * beyond what `bars` it.
 */
export type Finds =
  | { readonly sort: FindableSort; readonly feet: number }
  | { readonly way: Quarry | 'met' | 'thing'; readonly feet: number; readonly bars?: 'runningWater' };

/** The traps with poison to them, spikes smeared with it besides. */
const POISONED: readonly SnareKind[] = ['darts', 'needle'];

/** One thing found by what is on a creature. */
export type Finding = { readonly by: string } & (
  | { readonly sort: FindableSort; readonly cells: readonly number[]; readonly spot: Spot }
  /** That there is any of a sort about, where nothing tells where. */
  | { readonly sort: FindableSort; readonly cells?: undefined }
  /** The way to the nearest of what is asked after; nothing beside it, and none told where there is none in reach. */
  | { readonly of: Quarry; readonly way?: CompassWay; readonly feet?: number; readonly spot?: Spot }
);

/** What somebody finds as things stand, by everything on it that lets it, or by its nature (see `BoonGiven.finds`). */
export function findingsOf(battle: Battle, fighter: Fighter): Finding[] {
  const own = traitBoonsOf(fighter.creature).filter((trait) => traitCounts(fighter, trait));
  return [...fighter.effects, ...own].flatMap(({ name: by, boon }) =>
    (boon?.finds ?? []).flatMap((one): Finding[] => {
      if ('way' in one) {
        if (one.way === 'met' || one.way === 'thing') return [];
        const nearest = nearestOf(battle, fighter, one.way, one.feet, one.bars);
        return [{ by, of: one.way, ...(nearest ?? {}) }];
      }
      const spots = SPOTS[one.sort](battle, fighter)
        .filter((spot) => !spot.fighter || !isUnfound(battle, spot.fighter, { by: fighter.id, name: by }))
        .filter((spot) => isInReach(battle, fighter, spot, one.feet));
      const told = spots.filter((spot) => isTold(battle, fighter, by, one.sort, spot));
      const isMore = told.length < spots.length;
      return [
        ...told.map((spot) => ({ by, sort: one.sort, cells: spot.cells, spot })),
        ...(isMore ? [{ by, sort: one.sort }] : []),
      ];
    })
  );
}

/** What stands before what a way of casting a spell looks for: a thing or a sort of creature it may be asked after. */
const SEEKS = 'seek-';
/**
 * What stands before the kind of creature, the one, or the kind of weapon a way of casting a spell that finds one looks
 * for; whose weapon it is follows that after the last of these.
 */
const [SEEKS_KIND, SEEKS_ONE, SEEKS_ARM, WHOSE] = [`${SEEKS}kind@`, `${SEEKS}one@`, `${SEEKS}arm@`, '@'];

/** Whether a way of casting a spell is what that looks for. */
export function isSeeking(way: string): boolean {
  return way.startsWith(SEEKS);
}

/** What a way of casting a spell that finds something looks for, by the way; nothing for any other way. */
export function quarryOfWay(way: string): Quarry | undefined {
  if (!isSeeking(way)) return undefined;
  if (way.startsWith(SEEKS_KIND)) return { kind: way.slice(SEEKS_KIND.length) };
  if (way.startsWith(SEEKS_ONE)) return { one: way.slice(SEEKS_ONE.length) };
  if (!way.startsWith(SEEKS_ARM)) return way.slice(SEEKS.length) as Sought;
  const [arm, ...of] = way.slice(SEEKS_ARM.length).split(WHOSE);
  if (!isWeaponId(arm)) return undefined;
  return of.length > 0 ? { arm, of: of.join(WHOSE) } : { arm };
}

/** The things of a floor a spell that finds a thing may be asked after, by the kind they are of. */
const LOCATED: readonly Sought[] = [
  'treasureChest',
  'sarcophagus',
  'coffin',
  'mineCart',
  'bookshelf',
  'wardrobe',
  'barrel',
  'crate',
  'storageJars',
  'lever',
  'holyFountain',
  'shrine',
  'keg',
];

/**
 * The ways a spell that finds something its caster names may be cast. For a creature known to it, one for each of its
 * own party and of those it has seen up close (see `noteMet`), and one for each kind those were of. For a thing, one for
 * each kind there is on a floor and each kind of weapon, and one for each weapon it knows whose is. For what lives, one
 * for each kind of beast and of plant that is a creature, and one for a tree. Nothing for any other spell.
 */
export function seekWaysOf(battle: Battle, caster: Fighter, spell: Spell): { spell: Spell; way: string }[] | undefined {
  const { gives, works } = spell;
  if (works?.does === 'tells' && works.telling.what === 'where' && works.telling.of === 'living') {
    const { telling } = works;
    return livingWays(battle).map((way) => {
      const quarry = quarryOfWay(way);
      return { spell: { ...spell, works: { ...works, telling: { ...telling, of: quarry ? [quarry] : [] } } }, way };
    });
  }
  const isOpen = (one: Finds): boolean => 'way' in one && (one.way === 'met' || one.way === 'thing');
  const open = gives?.finds?.find(isOpen);
  if (!gives || !open) return undefined;
  const ways = 'way' in open && open.way === 'met' ? metWays(battle, caster) : thingWays(battle, caster);
  return ways.map((way) => {
    const quarry = quarryOfWay(way);
    const finds = gives.finds?.map((one) => (isOpen(one) && quarry ? { ...one, way: quarry } : one));
    return { spell: { ...spell, gives: { ...gives, finds } }, way };
  });
}

function metWays(battle: Battle, caster: Fighter): string[] {
  const { kinds = [], ones = [] } = caster.met ?? {};
  const known = everybody(battle).filter(
    (one) => one.id !== caster.id && isUp(one) && (homeOf(one) === homeOf(caster) || ones.includes(one.id))
  );
  return [...kinds.map((id) => `${SEEKS_KIND}${id}`), ...known.map(({ id }) => `${SEEKS_ONE}${id}`)];
}

/**
 * Each kind of thing there may be on a floor, each kind of weapon of the book, and those of which it is known whose they
 * are: what one of the party has lost, and what creatures seen up close have on them or have lost.
 */
function thingWays(battle: Battle, caster: Fighter): string[] {
  const { edition, dropped = [] } = battle;
  const { ones = [] } = caster.met ?? {};
  const isOfUs = (one: Fighter): boolean => homeOf(one) === homeOf(caster);
  const known = everybody(battle).filter((one) => isOfUs(one) || ones.includes(one.id));
  const whose = known.flatMap((one) => {
    const lost = dropped.flatMap(({ who, name }) => (who === one.id ? [name] : []));
    const arms = [...lost, ...(isOfUs(one) ? [] : weaponsOn(battle, one))].map(
      (name) => weaponNamed(edition, name)?.id
    );
    return [...new Set(arms)].flatMap((arm) => (arm ? [`${SEEKS_ARM}${arm}${WHOSE}${one.id}`] : []));
  });
  return [
    ...LOCATED.map((one) => `${SEEKS}${one}`),
    ...weaponsWith(edition, () => true).map((id) => `${SEEKS_ARM}${id}`),
    ...whose,
  ];
}

/** Each kind of beast and of plant that is a creature the book has, and a tree. */
function livingWays({ bestiary }: Battle): string[] {
  const all = bestiary?.all.filter(({ type }) => type === 'beast' || type === 'plant') ?? [];
  return [`${SEEKS}tree`, ...new Set(all.map(({ id }) => `${SEEKS_KIND}${id}`))];
}

/** Whether anything on a creature lets it find something. */
export function isFinding(fighter: Fighter): boolean {
  return boonsOf(fighter).some(({ finds }) => finds !== undefined);
}

/** Whether a spot is as near as so many feet, with nothing thicker than a door before it. */
function isInReach(battle: Battle, fighter: Fighter, spot: Spot, feet: number): boolean {
  if (feetToSpot(battle, fighter, spot).feet > feet) return false;
  const footings: readonly Footing[] = spot.fighter ? [spot.fighter] : spot.cells.map((at) => ({ at, span: 1 }));
  return footings.some((to) => hasLinePastDoors(battle, fighter, to));
}

/**
 * Whether somebody comes to know where a thing found is, and not only that it is there: what bears magic, once it has
 * looked for the auras of that by the spell that senses it (see `aurasAbout`), where it sees it.
 */
function isTold(
  battle: Battle,
  fighter: Fighter,
  by: string,
  sort: FindableSort,
  { fighter: one, thing, cells }: Spot
): boolean {
  if (sort !== 'magic') return true;
  const left = battle.standing.find(({ spell, from }) => spell === by && from === fighter.id);
  if (left && !left.looked) return false;
  if (one) return canSee(battle, fighter, one);
  return thing?.magic !== 'within' && cells.some((cell) => canSeeAt(battle, fighter, { at: cell, span: 1 }));
}

/**
 * What there is of each sort on the floor, whatever is between it and whoever looks, but what its own party brought.
 */
const SPOTS: Readonly<Record<FindableSort, (battle: Battle, fighter: Fighter) => Spot[]>> = {
  magic: (battle, fighter) => [
    ...others(battle, fighter)
      .filter(({ effects, called }) => called || effects.some(({ name }) => battle.spellOf(name)))
      .map((one) => on(battle, one)),
    ...battle.standing
      .filter(({ from }) => !isOfTheParty(battle, fighter, from))
      .map(({ cells, at }) => ({ cells: cells ?? (at === undefined ? [] : [at]) }))
      .filter(({ cells }) => cells.length > 0),
    ...trapsAmong(battle, ({ kind }) => MAGIC_TRAPS[kind] !== undefined),
    ...thingsWhere(battle, ({ magic }) => magic !== undefined),
  ],
  poison: (battle, fighter) => [
    ...everybody(battle)
      .filter((one) => isHere(one) && one !== fighter)
      .filter((one) => isIll(one) || (homeOf(one) !== homeOf(fighter) && isVenomous(one.creature)))
      .map((one) => on(battle, one)),
    ...trapsAmong(battle, ({ kind, poisoned }) => POISONED.includes(kind) || poisoned === true),
    ...(battle.snares ?? []).filter(({ kind }) => kind === 'filth').map((snare) => ({ cells: snare.cells, snare })),
    ...thingsWhere(battle, ({ needle, foul }) => needle === true || foul === true),
  ],
  hallowed: (battle) => [
    ...thingsWhere(battle, ({ hallowed }) => hallowed === true),
    ...battle.standing.flatMap(({ spell, cells = [] }) =>
      cells.length > 0 && battle.spellOf(spell)?.hallows ? [{ cells }] : []
    ),
  ],
};

function on({ ground: { grid } }: Battle, fighter: Fighter): Spot {
  return { cells: footprintOf(grid, fighter), fighter };
}

/** Everybody about who is up and of no party of somebody's. */
function others(battle: Battle, fighter: Fighter): Fighter[] {
  return everybody(battle).filter((one) => isUp(one) && homeOf(one) !== homeOf(fighter));
}

function isOfTheParty(battle: Battle, fighter: Fighter, id: string): boolean {
  const one = everybody(battle).find((other) => other.id === id);
  return one !== undefined && homeOf(one) === homeOf(fighter);
}

function trapsAmong(battle: Battle, isOne: (snare: Snare) => boolean): Spot[] {
  return hiddenTraps(battle)
    .filter(isOne)
    .map((snare: Snare) => ({ cells: snare.from === undefined ? cellsOfSnare(snare) : [snare.from], snare }));
}

function thingsWhere({ floor }: Battle, isOne: (thing: FloorThing) => boolean): Spot[] {
  return (floor?.things() ?? []).filter(isOne).map((thing) => ({ cells: thing.cells, thing }));
}

/** Whether somebody has a sickness, or carries one for others to catch. */
function isIll({ effects, carries }: Fighter): boolean {
  return carries !== undefined || effects.some(({ ails }) => ails === 'disease');
}

/** Whether what a creature does poisons, by the harm it deals or by leaving whoever it is done to poisoned. */
export function isVenomous({ actions = [], bonus = [], reactions = [], traits = [] }: Creature): boolean {
  const poisons = (one: unknown): boolean => {
    if (typeof one !== 'object' || one === null) return false;
    const { type, is } = one as { type?: unknown; is?: unknown };
    return type === 'poison' || is === 'poisoned' || Object.values(one).some(poisons);
  };
  return poisons([actions, bonus, reactions, traits]);
}

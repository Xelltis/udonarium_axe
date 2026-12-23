import { chanceOfCheck, type CheckAsked, rollCastingCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Battle, type Beat, canAct, type Fighter, mayTouch } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { checkBonusOf } from '@axe/domain/rules5e/conditions';
import { undoLock } from '@axe/domain/rules5e/door-spells';
import { FIXTURE_SORTS, fixtureIdOf, fixtureOfId, type FixtureSort } from '@axe/domain/rules5e/fixture-ids';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { goodsLeft, hasGoodsAtHand } from '@axe/domain/rules5e/gear-held';
import { isAtHand } from '@axe/domain/rules5e/grips';
import { BURST } from '@axe/domain/rules5e/handling';
import { cellsOfStone } from '@axe/domain/rules5e/rolling-stones';
import type { CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { chanceOfFace, type Draw, rollD20 } from '@axe/domain/rules5e/rules-dice';
import { isRolling } from '@axe/domain/rules5e/snare-rules';
import { isBeside } from '@axe/domain/rules5e/snare-stops';
import { calledSnare, foundOf, groundAfter, hasLid, isSet, type Snare } from '@axe/domain/rules5e/snares';
import { endPull } from '@axe/domain/rules5e/stone-faces';
import type { ThingTakes } from '@axe/domain/rules5e/wall-sections';

/** What a door or a thing that is opened is made of. */
export type FixtureMade = 'wood' | 'stone' | 'iron' | 'glass';

/** Something of a place that may be struck, burst open, or have magic turned on it. */
export interface Fixture {
  /** The name it goes by as a target (see `fixtureIdOf`). */
  readonly id: string;
  readonly sort: FixtureSort;
  readonly cells: readonly number[];
  readonly ac: number;
  /** The hit points it has left; none for what nothing breaks. */
  readonly hp: number;
  readonly takes: ThingTakes;
  /** What a check of strength to burst it open has to come to, where strength does that. */
  readonly bursts?: number;
  /** Whether it is magic, for a spell that harms or unmakes only what is not. */
  readonly isMagic?: true;
  /** What a check to dispel the magic of it has to come to. */
  readonly dispelled?: number;
}

/** How hard what is made of something is to hit. */
const AC_OF: Readonly<Record<FixtureMade, number>> = { glass: 13, wood: 15, stone: 17, iron: 19 };

type FixtureSize = 'tiny' | 'small' | 'medium' | 'large';

/** The hit points of a thing of a size: a fragile one, and one that stands something. */
const HP_OF: Readonly<Record<FixtureSize, readonly [fragile: number, resilient: number]>> = {
  tiny: [2, 5],
  small: [3, 10],
  medium: [4, 18],
  large: [5, 27],
};

/** What a check to burst a door or a lid open has to come to, by what that is made of. */
const BURSTS: Readonly<Record<FixtureMade, number>> = { glass: 5, wood: 15, stone: 20, iron: 20 };
/** How much harder one is to burst open that magic keeps shut, by the older rules. */
const LOCKED_BY_MAGIC = 10;

/** What a check has to come to for magic to be dispelled that keeps a trap going, by what that is on. */
const STATUE_UNDONE = 13;
const FACE_UNDONE = 18;

/** The great stone of a trap that rolls. */
const STONE = { ac: 17, hp: 100, takes: { threshold: 10 } } as const;

interface ThingMade {
  readonly made: FixtureMade;
  readonly size: FixtureSize;
  readonly isFragile?: true;
}

/** What the things of a floor that are opened are made of, and how large they are. */
const THINGS: Readonly<Partial<Record<string, ThingMade>>> = {
  treasureChest: { made: 'wood', size: 'small' },
  sarcophagus: { made: 'stone', size: 'large' },
  coffin: { made: 'wood', size: 'medium' },
  mineCart: { made: 'iron', size: 'large' },
  bookshelf: { made: 'wood', size: 'medium' },
  wardrobe: { made: 'wood', size: 'medium' },
  barrel: { made: 'wood', size: 'medium' },
  crate: { made: 'wood', size: 'medium' },
  storageJars: { made: 'glass', size: 'small', isFragile: true },
};

/** What the way of bursting a sort of thing open is named with. */
const WAY = 'burst-';

/** Everything of the place that may be struck or have magic turned on it, and is not broken yet. */
export function fixturesAbout(battle: Battle): Fixture[] {
  return asWorn(battle).filter(({ hp, dispelled }) => hp > 0 || dispelled !== undefined);
}

/**
 * The doors and the things of the place that are broken and stand there all the same as the board was read, for whoever
 * runs the adventure to take the one off the table and open the other.
 */
export function brokenAbout(battle: Battle): Fixture[] {
  return asWorn(battle).filter((one) => isSettledLater(one) && one.hp <= 0);
}

/** Everything of the place with the hit points it has left. */
function asWorn(battle: Battle): Fixture[] {
  const all = [...doorsAbout(battle), ...thingsStood(battle), ...ofSnares(battle)];
  return all.map((one) => ({ ...one, hp: Math.max(0, one.hp - (battle.worn?.[one.id] ?? 0)) }));
}

/** What of the place a name is of, where it stands there unbroken. */
export function fixtureNamed(battle: Battle, id: string): Fixture | undefined {
  return fixtureOfId(id) && fixturesAbout(battle).find((one) => one.id === id);
}

/** The leaves of the doors that are locked or that magic or a spike keeps shut, and the locks. */
function doorsAbout({ ground, locks = [], edition, standing, spellOf }: Battle): Fixture[] {
  const isJammed = (cell: number): boolean =>
    standing.some(({ bolts, spell, cells = [] }) => bolts && cells.includes(cell) && spellOf(spell)?.mundane === true);
  const isBolted = (cell: number): boolean => ground.bolted?.has(cell) === true && groundIs(ground, cell, GROUND.door);
  const shut = locks.filter(({ picked, sealed }) => !picked && !sealed);
  const leaves = [...new Set([...shut.flatMap(({ cells }) => cells), ...[...(ground.bolted ?? [])].filter(isBolted)])];
  const doors = leaves.map((cell): Fixture => {
    const made: FixtureMade = groundIs(ground, cell, GROUND.opaque) ? 'wood' : 'iron';
    const more = edition === '5.1' && isBolted(cell) && !isJammed(cell) ? LOCKED_BY_MAGIC : 0;
    return {
      ...standsAs('door', cell, [cell], { made, size: 'medium' }),
      bursts: BURSTS[made] + more,
    };
  });
  return [...doors, ...shut.map(({ cells }) => standsAs('lock', cells[0], cells, { made: 'iron', size: 'tiny' }))];
}

/** What is there to be opened, by its kind. */
function thingsStood({ floor }: Battle): Fixture[] {
  return (floor?.things() ?? []).flatMap(({ id, kind, cells }): Fixture[] => {
    const as = THINGS[kind];
    return as ? [{ ...standsAs('thing', `${kind}:${id}`, cells, as), bursts: BURSTS[as.made] }] : [];
  });
}

/** What there is to strike or to undo of the traps the party knows of: a lid, a statue, a stone, or a face of stone. */
function ofSnares({ edition, ground, snares = [] }: Battle): Fixture[] {
  return snares.flatMap((snare): Fixture[] => {
    const { id, kind, cells, from } = snare;
    if (isRolling(snare))
      return [{ id: fixtureIdOf('stone', id), sort: 'stone', cells: cellsOfStone(ground, snare), ...STONE }];
    if (!isSet(edition, snare)) return [];
    const found = foundOf(edition, snare);
    if (hasLid(snare) && (snare.known || snare.shut)) {
      return [standsAs('lid', id, cells, { made: 'stone', size: cells.length > 1 ? 'large' : 'medium' })];
    }
    if (kind === 'statue' && from !== undefined && found.length > 0) {
      const statue = standsAs('statue', id, [from], { made: 'stone', size: 'medium' });
      return [{ ...statue, isMagic: true, ...(edition === '5.1' ? { dispelled: STATUE_UNDONE } : {}) }];
    }
    if (kind === 'maw' && from !== undefined && snare.draws) {
      return [
        {
          id: fixtureIdOf('face', id),
          sort: 'face',
          cells: [from],
          ac: 0,
          hp: 0,
          takes: {},
          isMagic: true,
          dispelled: FACE_UNDONE,
        },
      ];
    }
    return [];
  });
}

/** One thing as it stands whole, by what it is made of and how large it is. */
function standsAs(
  sort: FixtureSort,
  key: string | number,
  cells: readonly number[],
  { made, size, isFragile }: ThingMade
): Fixture {
  return { id: fixtureIdOf(sort, key), sort, cells, ac: AC_OF[made], hp: HP_OF[size][isFragile ? 0 : 1], takes: {} };
}

/**
 * Has something of the place be left with so many hit points, and be broken where that is none: a door is gone from its
 * doorway, one whose lock is broken is only shut, a lid and a stone are in pieces, a statue breathes fire no more, and
 * what was shut in a thing lies open.
 */
export function wearFixture(battle: Battle, id: string, hp: number): void {
  const one = fixtureNamed(battle, id);
  if (!one || one.hp <= 0) return;
  battle.worn = { ...battle.worn, [id]: (battle.worn?.[id] ?? 0) + one.hp - Math.max(0, hp) };
  if (hp > 0) return;
  breakApart(battle, one);
  if (isSettledLater(one)) return;
  const { [id]: _, ...worn } = battle.worn;
  battle.worn = worn;
}

/**
 * Whether something of the place that is broken is still to be taken off the table or opened there (see `brokenAbout`);
 * of anything else its lock or its trap tells of itself that it is broken.
 */
function isSettledLater({ sort }: Fixture): boolean {
  return sort === 'door' || sort === 'thing';
}

function breakApart(battle: Battle, { id, sort, cells }: Fixture): void {
  const key = fixtureOfId(id)?.key;
  const snare = battle.snares?.find((other) => other.id === key);
  switch (sort) {
    case 'door':
      clearDoorway(battle, cells);
      break;
    case 'lock':
      undoLock(battle, cells[0]);
      break;
    case 'lid':
      if (snare) openUp(battle, snare);
      break;
    case 'statue':
      if (snare) snare.off = true;
      break;
    case 'stone':
      if (snare) delete snare.rolling;
      break;
    case 'thing':
    case 'face':
      break;
  }
}

/** Leaves nothing in the doorway a leaf hung in, nor anything of a lock there; the other leaf of a door still hangs. */
function clearDoorway(battle: Battle, leaf: readonly number[]): void {
  const cells = battle.ground.cells.slice();
  for (const cell of leaf) cells[cell] &= ~(GROUND.solid | GROUND.door | GROUND.opaque | GROUND.barred);
  const bolted = battle.ground.bolted && new Set([...battle.ground.bolted].filter((cell) => !leaf.includes(cell)));
  battle.ground = { ...battle.ground, cells, ...(bolted ? { bolted } : {}) };
  battle.locks = battle.locks
    ?.map((lock) => ({ ...lock, cells: lock.cells.filter((cell) => !leaf.includes(cell)) }))
    .filter((lock) => lock.cells.length > 0);
}

/** Has a pit stand open for good, with nothing left to shut over it. */
function openUp(battle: Battle, snare: Snare): void {
  snare.cover = 'lid';
  snare.known = true;
  snare.sprung = Math.max(1, snare.sprung ?? 0);
  delete snare.shut;
  battle.ground = groundAfter(battle.ground, [snare]);
}

/** What somebody may burst open from where it stands, by strength. */
export function burstable(battle: Battle, who: Fighter): Fixture[] {
  if (!mayTouch(who)) return [];
  return fixturesAbout(battle).filter(({ bursts, cells }) => bursts !== undefined && isBeside(battle, who, cells));
}

/** What the ram of the party adds to a check to break a door down, which is the better with somebody else at it too. */
const RAM = { plus: 4, better: 'helped' } as const;
/** What a crowbar does for a check of strength wherever it gives any leverage. */
const LEVER = { better: true } as const;
/**
 * The tools of a trade a door or something shut is pried open with by the newer rules, and what that has to come to.
 */
const PRYING = ['carpenters-tools', 'smiths-tools'] as const;
const PRIED_DC = 20;

/** What somebody has to hand for bursting something of a sort open: of its own, and of what its party has. */
function helpToBurst(battle: Battle, who: Fighter, sort: FixtureSort): NonNullable<CreatureTrait['forces']>[] {
  const own = (who.creature.traits ?? []).flatMap((trait) =>
    trait.forces && isAtHand(who, trait) ? [trait.forces] : []
  );
  const has = (id: GearId): boolean => hasGoodsAtHand(battle, who) && goodsLeft(battle, id) > 0;
  return [...own, ...(has('crowbar') ? [LEVER] : []), ...(sort === 'door' && has('portable-ram') ? [RAM] : [])];
}

/**
 * The check somebody makes to burst something of a sort open: one of strength, by the newer rules with athletics, with
 * what it has to hand for it, the better where a friend beside it helps where that takes one.
 */
function checkToBurst(battle: Battle, who: Fighter, sort: FixtureSort): CheckAsked {
  const { ground, edition, fighters } = battle;
  const isHelped = fighters.some(
    (one) => one !== who && one.side === who.side && canAct(one) && feetBetween(ground.grid, one, who) <= FEET_A_CELL
  );
  const tools = helpToBurst(battle, who, sort);
  const more = Math.max(0, ...tools.map(({ plus = 0 }) => plus));
  const isEased = tools.some(({ better }) => better === true || (better === 'helped' && isHelped));
  const skill = edition === '5.1' ? undefined : 'athletics';
  return {
    ability: 'str',
    ...(skill ? { skill } : {}),
    ...(more > 0 ? { plus: checkBonusOf(who, 'str', skill) + more } : {}),
    ...(isEased ? { better: 1 } : {}),
  };
}

/** One way of getting something open by strength: the check that takes, and what that has to come to. */
interface Force {
  readonly asked: CheckAsked;
  readonly dc: number;
}

/** Prying something open with the tools of a trade, whoever knows how to use those, as the newer rules have it. */
function pryingOpen(battle: Battle, who: Fighter): Force[] {
  if (battle.edition === '5.1' || !hasGoodsAtHand(battle, who)) return [];
  const isEased = goodsLeft(battle, 'crowbar') > 0;
  return PRYING.filter((tool) => goodsLeft(battle, tool) > 0).map((tool) => {
    const trained = who.creature.tools?.[tool];
    const plus = checkBonusOf(who, 'str') + (trained ?? 0);
    const asked = {
      ability: 'str',
      plus,
      tool,
      ...(trained ? { isTrained: true } : {}),
      ...(isEased ? { better: 1 } : {}),
    } as const;
    return { asked, dc: PRIED_DC };
  });
}

/** The way of getting something open by strength that comes off the likeliest for somebody, where there is any. */
export function bestForce(battle: Battle, who: Fighter, { bursts, sort }: Fixture): Force | undefined {
  if (bursts === undefined) return undefined;
  const ways: Force[] = [{ asked: checkToBurst(battle, who, sort), dc: bursts }, ...pryingOpen(battle, who)];
  const chance = ({ asked, dc }: Force): number => chanceOfCheck(battle, who, asked, dc);
  return ways.sort((a, b) => chance(b) - chance(a))[0];
}

/** The sorts of things somebody has beside it to burst open, each as the name of a way of doing so. */
export function waysToBurst(battle: Battle, who: Fighter): string[] {
  return [...new Set(burstable(battle, who).map(({ sort }) => wayToBurst(sort)))];
}

/** What bursting one sort of thing open goes by as a way of doing that. */
export function wayToBurst(sort: FixtureSort): string {
  return `${WAY}${sort}`;
}

/** The sort of thing a way of bursting something open is of, or nothing for the way of anything else. */
export function burstOfWay(way: string): FixtureSort | undefined {
  return FIXTURE_SORTS.find((sort) => wayToBurst(sort) === way);
}

/** Has somebody try to burst open what gives way the easiest of what is beside it, or of one sort of that. */
export function burstBest(battle: Battle, who: Fighter, draw: Draw, way?: string): Beat[] {
  const [best] = burstable(battle, who)
    .filter(({ sort }) => way === undefined || wayToBurst(sort) === way)
    .sort((a, b) => (a.bursts ?? 0) - (b.bursts ?? 0));
  return best ? burst(battle, who, best.id, draw) : [];
}

/** How likely somebody bursts something open at one go. */
export function chanceToBurst(battle: Battle, who: Fighter, fixture: Fixture): number {
  const best = bestForce(battle, who, fixture);
  return best ? chanceOfCheck(battle, who, best.asked, best.dc) : 0;
}

/** Has somebody try to burst something open beside it, by its name, which breaks it where the check is made. */
export function burst(battle: Battle, who: Fighter, id: string, draw: Draw): Beat[] {
  const one = burstable(battle, who).find((other) => other.id === id);
  const best = one && bestForce(battle, who, one);
  if (!best) return [];
  const { asked, dc } = best;
  const roll = rollCheck(battle, who, { ...asked, dc, name: BURST }, draw);
  const made = roll.total >= dc;
  if (made) wearFixture(battle, id, 0);
  return [{ is: 'burst', who: who.id, thing: id, dc, roll, made }];
}

/** What each charge put into a head of force that rams something makes the check of that better by. */
const RAMMED_A_CHARGE = 5;

/** How likely a head of force with so many charges in it breaks something that takes so much. */
export function chanceToRam(charges: number, bursts: number): number {
  return chanceOfFace(bursts - charges * RAMMED_A_CHARGE, 'plain');
}

/**
 * Has a head of force ram something, by its name, which breaks it where the check of strength that makes comes to what
 * it takes: nothing about whoever sent it out helps or hinders that.
 */
export function ram(battle: Battle, { id: who }: Fighter, thing: string, charges: number, draw: Draw): Beat[] {
  const dc = fixtureNamed(battle, thing)?.bursts;
  if (dc === undefined) return [];
  const bonus = charges * RAMMED_A_CHARGE;
  const { faces, face } = rollD20('plain', draw);
  const total = face + bonus;
  if (total >= dc) wearFixture(battle, thing, 0);
  return [{ is: 'burst', who, thing, dc, roll: { faces, mode: 'plain', bonus, total }, made: total >= dc }];
}

/**
 * Has magic turned on a trap undo what goes by magic of it, by a check of the caster's spellcasting ability against what
 * the older book gives for each: a statue breathes fire no more, and a face of stone draws nobody any more.
 */
export function undoMagic(
  battle: Battle,
  caster: Fighter,
  by: { readonly name: string; readonly plus: number },
  { id, sort, dispelled }: Fixture,
  draw: Draw
): Beat[] {
  const snare = battle.snares?.find((one) => one.id === fixtureOfId(id)?.key);
  if (dispelled === undefined || !snare) return [];
  const check = rollCastingCheck(battle, caster, by.plus, dispelled, by.name, draw);
  if (!check.made) return [check.beat];
  if (sort === 'statue') snare.off = true;
  else delete snare.draws;
  const undone: Beat = { is: 'disarm', who: caster.id, name: calledSnare(snare.kind), made: true };
  return [check.beat, undone, ...endPull(battle, snare.id)];
}

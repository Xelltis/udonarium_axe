import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { hangFrom, harmOfFall } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { flies, hasBoon, homeOf, isStillCreature, isUp } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  cellsOfArea,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  hasLine,
  hasSight,
  isEthereal,
  originOf,
  reachesUpTo,
} from '@axe/domain/rules5e/battle-ground';
import { exposeToFire } from '@axe/domain/rules5e/burning-webs';
import { lowestOf } from '@axe/domain/rules5e/climbing-gear';
import { armourOf, hasCondition, lookModeOf, passivePerceptionOf, speedOf } from '@axe/domain/rules5e/conditions';
import { standDread } from '@axe/domain/rules5e/dread';
import { catchFalling, landSoftly, sinksBy } from '@axe/domain/rules5e/feather-falls';
import { askSaves, bring, type DamagePart, die, hurt, kindsOf } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { slowFall } from '@axe/domain/rules5e/lessening';
import { nobodyCalled } from '@axe/domain/rules5e/nobody';
import { comeUnderStones, releaseStone, type StoneRolling } from '@axe/domain/rules5e/rolling-stones';
import {
  type ConditionGiven,
  type DamageKind,
  type DamageRoll,
  type EffectArea,
  type HitEffect,
  type RulesEdition,
  type SaveAction,
  type SaveAsked,
  type ThingAsked,
} from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie, type RollMode } from '@axe/domain/rules5e/rules-dice';
import { expose, mayCatch } from '@axe/domain/rules5e/sicknesses';
import {
  cluesOf,
  forceOf,
  goesOf,
  type SnareClue,
  type SnareClueId,
  type SnareCover,
  type SnareDanger,
} from '@axe/domain/rules5e/snare-rules';

/**
 * The traps the rules tell of: a ceiling that comes down, a net, a statue that breathes fire, a pit under a
 * lid with and without spikes, darts out of the walls, a needle in a lock, a stone that rolls, and a mouth of stone with
 * a sphere of annihilation in it. A keg of powder is kept among them, as it goes off like one: at a light put to it, and
 * at any fire that comes over it. So is a fissure a quake opened, which stands open like a pit that has gone off, and
 * filth with the plague of the sewers in it, which anybody sees, and which whoever wades into it may catch that of. So
 * too is a way a spell opened down through the floor, for as long as that lasts (see `openingOf`).
 */
export const SNARE_KINDS = [
  'roof',
  'net',
  'statue',
  'pit',
  'spikes',
  'darts',
  'needle',
  'keg',
  'fissure',
  'opening',
  'stone',
  'maw',
  'filth',
  'terrors',
  'rift',
] as const;
export type SnareKind = (typeof SNARE_KINDS)[number];

/** A trap that has been set. */
export interface Snare {
  id: string;
  kind: SnareKind;
  /** The cells that set it off where one of the party steps on them; none for what is set on a lock, and for a keg. */
  cells: number[];
  /** The cells it comes down on, where they are not those that set it off. */
  over?: number[];
  /** The cell of the statue it comes out of, or of the keg. */
  from?: number;
  /** How hard it strikes, by the level of those it was set for, from 0 to 3. */
  tier: number;
  /**
   * What comes up for whoever first looks over the ground it lies in, as everybody goes by the same roll, and
   * what comes up beside it for one who goes slowly. It is rolled as the trap is set, for every seat to come to
   * the same.
   */
  look?: readonly [number, number];
  /** What came up as well for whoever pores over the ground there, or over what is woven into it. */
  pored?: readonly [number, number];
  /** How much harm it is meant to do by the older rules; it is as the book prints it where this is left out. */
  danger?: SnareDanger;
  /** What lies over a pit by the older rules: a lid, where this is left out. */
  cover?: SnareCover;
  /** Whether the spikes of a pit have poison smeared on them. */
  poisoned?: true;
  /** Whether a mouth of stone has a spell on it that draws whoever sees it. */
  draws?: true;
  /** Whether the party knows of it, and steps round it. */
  known?: boolean;
  /**
   * What was found of it. Where this is left out, a trap the party knows of has all there is to it plain, but what tells
   * nothing of where not to tread.
   */
  found?: readonly SnareClueId[];
  /** How many times it has gone off. */
  sprung?: number;
  /** In whose turn it went off last, as it does once in each. */
  last?: string;
  /** Whether it was seen to, and does nothing any more. */
  off?: boolean;
  /** Whether a rope hangs down into it, for a pit that stands open. */
  roped?: boolean;
  /** How many feet down its floor is, where that does not go by how hard it strikes. */
  deep?: number;
  /** Whether its lid has shut again over whoever fell in. */
  shut?: true;
  /** The stone of it that rolls (see `StoneRolling`). */
  rolling?: StoneRolling;
  /** Those of the party who stand in it, for filth, and have come to it already for as long as they do. */
  trod?: readonly string[];
}

/** The levels traps get harder after. */
const TIERS = [4, 10, 16];

/** How far off somebody makes out a trap that is plain to them, in feet, and how near they look the ground over. */
const NOTICED_FEET = 30;
const LOOKED_OVER_FEET = 10;

/** What a trap is told of by in what happens in a fight, so that it is taken for no action of that name. */
const CALLED = 'snare-';

/** How many feet down the floor of a pit is. */
const DEPTHS = [10, 30, 60, 120];

/** The net of the gear of the books: how hard it is to hit, and how much of being cut it takes to have it let go. */
export const NET = { ac: 10, hp: 5, immune: ['bludgeoning'] } satisfies ThingAsked;
/** The net that falls by the older rules: what all of it stands, and what it takes to get out of it. */
const EARLIER_NET_HP = 20;
const EARLIER_NET_DC = 10;
/** The most darts that hit one at a time by the newer rules. */
const MOST_DARTS = 3;

/** What putting a light to a keg of powder goes by. */
const LIGHT_KEG: HouseName = 'light-keg';
/** How far about it a keg of powder goes up, and how far off one may be lit from, in feet. */
const BLAST_FEET = 10;
const LIT_FROM_FEET = 60;
const BLASTS = ['3d6', '6d6', '10d6', '14d6'];
const BLAST_DC = [12, 14, 16, 18];

/** The area a keg of powder goes up over, about the cell it stands on. */
const BLAST: EffectArea = { shape: 'sphere', size: BLAST_FEET };

/** A keg of powder that goes up, the cell it stands on, and the cells that takes in. */
export interface Blast {
  readonly keg: Snare;
  readonly at: number;
  readonly cells: readonly number[];
}

/** An area a trap goes off over, as the blast of a keg or the breath of a statue: what it is, where from and toward. */
interface Reach {
  readonly area: EffectArea;
  readonly from: Footing;
  readonly at: number;
}

/** How hard the traps set for a party of a level strike. */
export function tierOf(level: number): number {
  return TIERS.filter((last) => level > last).length;
}

/** What a trap of a kind goes by in what happens in a fight. */
export function calledSnare(kind: SnareKind): string {
  return `${CALLED}${kind}`;
}

/** The trap something in a fight was told to be done by, or null where it was none. */
export function snareCalled(name: string): SnareKind | null {
  return SNARE_KINDS.find((kind) => calledSnare(kind) === name) ?? null;
}

/** Whether a trap may still go off. */
export function isSet(edition: RulesEdition, snare: Snare): boolean {
  return !snare.off && (snare.sprung ?? 0) < goesOf(edition, snare);
}

/** What was found of a trap (see `Snare.found`): all that shows, of one that has gone off. */
export function foundOf(edition: RulesEdition, snare: Snare): readonly SnareClueId[] {
  const { found = [], known, sprung = 0 } = snare;
  if (sprung < 1 && (!known || snare.found)) return found;
  const plain = cluesOf(edition, snare).flatMap(({ id, blind }) => (blind ? [] : [id]));
  return [...new Set([...found, ...plain])];
}

/** Whether the party knows anything of a trap at all, if not where one had better not tread. */
export function isKnownOf({ known, found = [] }: Snare): boolean {
  return known === true || found.length > 0;
}

/** A keg of powder that stands on a cell, as strong as one for a party of a tier is. */
export function kegAt(id: string, at: number, tier: number): Snare {
  return { id, kind: 'keg', cells: [], from: at, tier, known: true };
}

/** What those about a keg that goes up are asked for, and what it does to them. */
export function blastAsked({ tier }: Snare): SaveAsked & { dc: number; fail: HitEffect } {
  const nth = tierWithin(tier);
  return { save: 'dex', dc: BLAST_DC[nth], half: true, fail: { damage: [{ dice: BLASTS[nth], type: 'fire' }] } };
}

/** The kegs somebody could put a light to from where they stand, the nearest first. */
export function kegsInReach({ edition, ground, snares = [] }: Battle, who: Footing): Snare[] {
  if (isEthereal(who)) return [];
  const feetTo = ({ from = -1 }: Snare): number => feetBetween(ground.grid, who, { at: from, span: 1 });
  return snares
    .filter((snare) => snare.kind === 'keg' && snare.from !== undefined && isSet(edition, snare))
    .filter((keg) => feetTo(keg) <= LIT_FROM_FEET && hasLine(ground, who, { at: keg.from!, span: 1 }))
    .sort((a, b) => feetTo(a) - feetTo(b));
}

/** Putting a light to a keg of powder from afar, as something to do in a turn. */
export function lightingOf(keg: Snare): SaveAction {
  return {
    kind: 'save',
    name: LIGHT_KEG,
    text: '',
    keg: true,
    ...blastAsked(keg),
    area: { shape: 'sphere', size: BLAST_FEET, range: LIT_FROM_FEET },
  };
}

/** Puts a light to the keg of powder on a cell, which goes up with whatever others that sets off. */
export function lightKeg(
  battle: Battle,
  who: Fighter,
  at: number,
  draw: Draw,
  as: Extract<Beat, { is: 'use' }>['as'] = 'action'
): Beat[] {
  return [
    { is: 'use', who: who.id, name: LIGHT_KEG, as, targets: [], aim: at, types: ['fire'] },
    ...burn(battle, [at], who, draw),
  ];
}

/**
 * The kegs that go up where fire comes over some cells: those that stand there, and those the fire of these comes over.
 */
export function blastsFrom({ edition, ground, snares = [] }: Battle, cells: readonly number[]): Blast[] {
  const kegs = snares.filter((snare) => snare.kind === 'keg' && isSet(edition, snare));
  const blasts: Blast[] = [];
  const burning = new Set(cells);
  for (const cell of burning) {
    for (const keg of kegs) {
      if (keg.from !== cell || blasts.some((blast) => blast.keg === keg)) continue;
      const blast = { keg, at: cell, cells: cellsOfBlast(ground, cell) };
      blasts.push(blast);
      for (const one of blast.cells) burning.add(one);
    }
  }
  return blasts;
}

/**
 * Those who stand or lie on one of some cells, being creatures still, no higher up or lower down than an area reaches
 * where they are in one.
 */
function standingOn({ fighters, ground }: Battle, cells: readonly number[], reach?: Reach): Fighter[] {
  const struck = new Set(cells);
  return fighters.filter(
    (one) =>
      isStillCreature(one) &&
      footprintOf(ground.grid, one).some((cell) => struck.has(cell)) &&
      (!reach || reachesUpTo(ground, reach.area, reach.from, reach.at, one))
  );
}

/** Those a keg going up catches. */
export function caughtByBlast(battle: Battle, { at, cells }: Blast): Fighter[] {
  return standingOn(battle, cells, blastAt(at));
}

/** The blast of a keg that stands on a cell. */
function blastAt(at: number): Reach {
  return { area: BLAST, from: { at, span: 1 }, at };
}

/** Whether something burns what it touches. */
export function isFiery(effect: HitEffect | undefined): boolean {
  return kindsOf(effect).includes('fire');
}

/**
 * Has the kegs go up that fire somebody brought comes to, one after another, and the webs burn where that or the fire
 * of those comes over them (see `exposeToFire`).
 */
export function burn(battle: Battle, cells: readonly number[], who: Fighter, draw: Draw): Beat[] {
  const blasts = blastsFrom(battle, cells);
  return [
    ...exposeToFire(battle, [...cells, ...blasts.flatMap((blast) => blast.cells)]),
    ...blasts.flatMap(({ keg }) => spring(battle, keg, who, draw)),
  ];
}

/** The traps that leave a hole in the floor. */
const HOLES: readonly SnareKind[] = ['pit', 'spikes', 'fissure', 'opening'];

/** Whether a trap has left a hole in the floor that nobody walks over. */
export function isOpenPit({ kind, sprung = 0 }: Snare): boolean {
  return HOLES.includes(kind) && sprung > 0;
}

/** Whether a trap has brought down what nobody crosses quickly. */
function isRubble({ kind, sprung = 0 }: Snare): boolean {
  return kind === 'roof' && sprung > 0;
}

/** The ground as the traps that have gone off left it: a hole where the floor gave way, and slow going over rubble. */
export function groundAfter(ground: BattleGround, snares: readonly Snare[]): BattleGround {
  const changed = snares.filter((snare) => isOpenPit(snare) || isRubble(snare));
  if (changed.length < 1) return ground;
  const cells = ground.cells.slice();
  for (const snare of changed)
    for (const cell of snare.over ?? snare.cells) {
      if (!isOpenPit(snare)) cells[cell] |= GROUND.rough;
      else if (snare.shut) cells[cell] = (cells[cell] & ~GROUND.gap) | GROUND.lidded;
      else cells[cell] = (cells[cell] & ~GROUND.lidded) | GROUND.gap;
    }
  const pits = changed.filter(isOpenPit).map((snare) => ({ cells: snare.over ?? snare.cells, deep: depthOf(snare) }));
  const others = (ground.pits ?? []).filter((one) => !pits.some(({ cells: [at] }) => one.cells.includes(at)));
  return { ...ground, cells, ...(pits.length > 0 ? { pits: [...others, ...pits] } : {}) };
}

/** Lays the lid of a pit over it again, or has it stand open. */
export function shutLid(battle: Battle, snare: Snare, isShut: boolean): void {
  if (isShut) snare.shut = true;
  else delete snare.shut;
  battle.ground = groundAfter(battle.ground, [snare]);
}

/** How many feet below the ground the floor of a pit is. */
export function depthOf({ tier, deep }: Snare): number {
  return deep ?? DEPTHS[tierWithin(tier)];
}

/** Whether a creature sets foot on nothing that lies on the ground: in the air, if barely, or on the ethereal plane. */
export function isOffFloor(fighter: Fighter): boolean {
  return flies(fighter) || isEthereal(fighter) || (fighter.up ?? 0) > 0 || hasBoon(fighter, 'floats');
}

/** Whether a trap is a pit with a lid over it, and not a cloth, or one whose lid a spring shut again. */
export function hasLid({ kind, cover, ...snare }: Snare): boolean {
  if (kind !== 'pit' && kind !== 'spikes') return false;
  return cover !== 'cloth' && (snare.shut === true || !isOpenPit({ kind, cover, ...snare }));
}

/** The pit a cell is of whose lid the party knows of, or that shut over somebody. */
export function lidAt({ snares = [], edition }: Battle, at: number): Snare | undefined {
  return snares.find(
    (snare) =>
      snare.cells.includes(at) &&
      hasLid(snare) &&
      isSet(edition, snare) &&
      (snare.known === true || snare.shut === true)
  );
}

/**
 * Whether a trap would go off under one of the party who set foot on it as things are: not filth, nor a mouth of stone,
 * which one has to go into, nor a pit whose lid magic holds shut (see `BattleGround.bolted`).
 */
export function isUnderfoot({ edition, ground: { bolted } }: Battle, snare: Snare): boolean {
  if (snare.kind === 'filth' || snare.kind === 'maw' || !isSet(edition, snare)) return false;
  return !hasLid(snare) || !snare.cells.some((cell) => bolted?.has(cell));
}

/**
 * The cells one of the party does not set foot on for the traps they know of there, where it sets foot on any. Filth is
 * none of those: it is gone round as long as there is a way, and waded into where somebody will (see `cellsOfFilth`).
 */
export function shutBySnares(battle: Battle, fighter: Fighter): Set<number> {
  if (fighter.side !== 'party' || isOffFloor(fighter)) return new Set();
  const isShut = (snare: Snare): boolean => snare.known === true && isUnderfoot(battle, snare);
  return new Set((battle.snares ?? []).flatMap((snare) => (isShut(snare) ? snare.cells : [])));
}

/** A roll of two dice for a trap to be noticed by, as {@link Snare.look} keeps it. */
export function lookRolled(draw: Draw): [number, number] {
  return [rollDie(20, draw), rollDie(20, draw)];
}

/**
 * Whether nobody is in a fight, so that there is time to look the ground over as one goes: what takes an action in a
 * fight (see {@link findSnares} and {@link studySnares}) everybody does then by whatever they come to, by the one roll.
 */
function isAfoot({ turn, leisure }: Battle): boolean {
  return turn === '' || leisure === true;
}

/** What is left to be found of a trap as things stand. */
export function cluesLeft(edition: RulesEdition, snare: Snare): readonly SnareClue[] {
  const found = foundOf(edition, snare);
  return cluesOf(edition, snare).filter(
    ({ id, after }) => !found.includes(id) && (after === undefined || found.includes(after))
  );
}

/** The face of two dice rolled for everybody that counts for one who rolls so. */
function faceOf(mode: RollMode, faces: readonly [number, number]): number {
  return mode === 'advantage' ? Math.max(...faces) : mode === 'disadvantage' ? Math.min(...faces) : faces[0];
}

/**
 * Whether somebody would find one thing of a trap with it before their eyes: by what they see without looking for it
 * (see `passivePerceptionOf`), or, where they are by it and no fight is on, by looking the ground over and poring over it
 * (see {@link isAfoot}), the worse either way where the light there is poor for their eyes. Going quietly is going
 * slowly, which the newer rules let one look the better for.
 */
function wouldFind(battle: Battle, snare: Snare, { by, dc }: SnareClue, who: Fighter, isBy: boolean): boolean {
  const { look, pored, cells } = snare;
  if (by === 'sight') return true;
  const spot = cells.length > 0 ? { at: cells[0], span: 1 } : undefined;
  if (by === 'perception') {
    if (passivePerceptionOf(battle, who, 'sight', spot) >= dc) return true;
    if (!isBy || !look || !isAfoot(battle)) return false;
    const mode = lookModeOf(battle, who, who.hidden !== undefined && battle.edition !== '5.1' ? 1 : 0, spot);
    return who.creature.passivePerception - 10 + faceOf(mode, look) >= dc;
  }
  if (!isBy || !pored || !isAfoot(battle)) return false;
  const { mode, bonus } = checkOddsOf(battle, who, { ability: 'int', skill: by });
  return faceOf(mode, pored) + bonus >= dc;
}

/** Whether somebody would find out by themselves where a trap before their eyes is (see {@link wouldFind}). */
export function wouldNotice(battle: Battle, snare: Snare, who: Fighter, isBy = true): boolean {
  return cluesLeft(battle.edition, snare).some((clue) => !clue.blind && wouldFind(battle, snare, clue, who, isBy));
}

/** Where one thing of a trap is to be looked at. */
function spotsOfClue({ cells, from }: Snare, { onSource }: SnareClue): readonly number[] {
  return from !== undefined && onSource !== undefined ? [from] : cells;
}

/** Whether somebody has one thing of a trap in sight from a space, as near as so many feet. */
function hasInSight({ ground }: Battle, snare: Snare, clue: SnareClue, here: Footing, within: number): boolean {
  return spotsOfClue(snare, clue).some((cell) => {
    const there = { at: cell, span: 1 };
    return feetBetween(ground.grid, here, there) <= (clue.onSource ?? within) && hasSight(ground, here, there);
  });
}

/** What of a trap somebody finds by themselves from a cell they stand on. */
function noticedOf(battle: Battle, snare: Snare, who: Fighter, at = who.at): SnareClue[] {
  if (homeOf(who) !== 'party' || !isUp(who) || !isSet(battle.edition, snare)) return [];
  const here = { at, span: who.span };
  return cluesLeft(battle.edition, snare).filter((clue) => {
    if (!wouldFind(battle, snare, clue, who, true)) return false;
    const within = wouldFind(battle, snare, clue, who, false) ? NOTICED_FEET : LOOKED_OVER_FEET;
    return hasInSight(battle, snare, clue, here, within);
  });
}

/** Whether somebody notices a trap nobody knows of from a cell they stand on. */
export function noticesSnare(battle: Battle, snare: Snare, who: Fighter, at = who.at): boolean {
  return !snare.known && noticedOf(battle, snare, who, at).some(({ blind }) => !blind);
}

/** Has the party know of what one of them found of a trap. */
function foundBy(battle: Battle, snare: Snare, who: Fighter, clues: readonly SnareClue[]): Beat {
  const ids = clues.map(({ id }) => id);
  const isSource = clues.every(({ onSource }) => onSource !== undefined) && snare.from !== undefined;
  snare.found = [...foundOf(battle.edition, snare), ...ids];
  if (clues.some(({ blind }) => !blind)) snare.known = true;
  const cells = isSource ? [snare.from!] : snare.cells;
  return { is: 'spotted', who: who.id, name: calledSnare(snare.kind), cells, clues: ids };
}

/** Has the party know of the traps some of them notice from where they stand. */
export function spotSnares(battle: Battle, lookers: readonly Fighter[] = battle.fighters): Beat[] {
  return (battle.snares ?? []).flatMap((snare) =>
    lookers.flatMap((one): Beat[] => {
      const clues = noticedOf(battle, snare, one);
      return clues.length > 0 ? [foundBy(battle, snare, one, clues)] : [];
    })
  );
}

/**
 * Has one of the party find what there is to be found of the traps about by looking for them, by what they notice of a
 * place: of those in sight of where they stand, as far off as one is made out at all.
 */
export function findSnares(battle: Battle, who: Fighter, noticed: (spot: Footing) => number): Beat[] {
  return lookInto(battle, who, NOTICED_FEET, ({ by, dc }, spots) => {
    return by === 'sight' || (by === 'perception' && spots.some((at) => noticed({ at, span: 1 }) >= dc));
  });
}

/** The skills one looks into a trap with by thinking about it. */
export type Pored = 'investigation' | 'arcana';

/**
 * What one of the party finds of the traps it stands by as it pores over the ground and what is about it, by what its
 * check of a skill came to.
 */
export function studySnares(battle: Battle, who: Fighter, skill: Pored, total: number): Beat[] {
  return lookInto(battle, who, LOOKED_OVER_FEET, ({ by, dc }) => by === skill && total >= dc);
}

/** Whether there is something of a trap to pore over by a skill that one of the party knows of, as a glyph is. */
export function hasToPoreOver(battle: Battle, who: Fighter, skill: Pored): boolean {
  return (battle.snares ?? []).some(
    (snare) =>
      isSet(battle.edition, snare) &&
      cluesLeft(battle.edition, snare).some(
        (clue) =>
          clue.by === skill && clue.after !== undefined && hasInSight(battle, snare, clue, who, LOOKED_OVER_FEET)
      )
  );
}

/** Has one of the party find those things of the traps in sight and near enough that it would. */
function lookInto(
  battle: Battle,
  who: Fighter,
  within: number,
  finds: (clue: SnareClue, spots: readonly number[]) => boolean
): Beat[] {
  if (homeOf(who) !== 'party') return [];
  return (battle.snares ?? []).flatMap((snare): Beat[] => {
    if (!isSet(battle.edition, snare)) return [];
    const clues = cluesLeft(battle.edition, snare).filter(
      (clue) => hasInSight(battle, snare, clue, who, within) && finds(clue, spotsOfClue(snare, clue))
    );
    return clues.length > 0 ? [foundBy(battle, snare, who, clues)] : [];
  });
}

/** Whether a trap goes off under somebody: under one of the party alone, as whoever lives there knows of it. */
export function setsOff(battle: Battle, snare: Snare, who: Fighter, before: number): boolean {
  if (homeOf(who) !== 'party' || isOffFloor(who) || snare.last === turnOf(battle)) return false;
  if (snare.kind !== 'filth' && !isUnderfoot(battle, snare)) return false;
  const was = new Set(footprintOf(battle.ground.grid, { at: before, span: who.span }));
  const isOn = (cell: number): boolean => snare.cells.includes(cell);
  return footprintOf(battle.ground.grid, who).some((cell) => isOn(cell) && !was.has(cell));
}

/**
 * Sets off whatever somebody has just stepped on, or comes to with a stone that rolls there, and answers whether that is
 * the end of their walk.
 */
export function stepOnSnares(
  battle: Battle,
  who: Fighter,
  before: number,
  draw: Draw
): { beats: Beat[]; ends: boolean } {
  const beats: Beat[] = comeUnderStones(battle, who, before, draw);
  let ends = false;
  for (const snare of battle.snares ?? []) {
    if (!isUp(who) || !setsOff(battle, snare, who, before)) continue;
    if (snare.kind === 'filth') {
      beats.push(...wade(battle, snare, who, draw));
      continue;
    }
    beats.push(...spring(battle, snare, who, draw));
    ends ||= isOpenPit(snare) || speedOf(battle, who) === 0;
  }
  return { beats, ends: ends || !isUp(who) };
}

/** Has somebody come into filth: it may catch the plague of the sewers of that, where it is one that does. */
export function wade(battle: Battle, filth: Snare, who: Fighter, draw: Draw): Beat[] {
  filth.trod = [...new Set([...(filth.trod ?? []), who.id])];
  if (!mayCatch(who, 'sewer-plague')) return [];
  const { cells } = filth;
  return [
    { is: 'sprung', who: who.id, name: calledSnare('filth'), at: cells[0] ?? who.at, cells },
    ...expose(battle, who, 'sewer-plague', undefined, draw),
  ];
}

/**
 * Has those of the party who have come into filth with no fight on do so (see {@link wade}), each once for as long as it
 * stands in it, and answers whether who stands in it is another than it was.
 */
export function wadeAfoot(battle: Battle, filth: Snare, party: readonly Fighter[], draw: Draw): [Beat[], boolean] {
  const { trod: before = [], cells } = filth;
  const isIn = (one: Fighter): boolean =>
    isUp(one) && !isOffFloor(one) && footprintOf(battle.ground.grid, one).some((cell) => cells.includes(cell));
  const now = party.filter(isIn);
  const beats = now.filter(({ id }) => !before.includes(id)).flatMap((one) => wade(battle, filth, one, draw));
  const trod = now.map(({ id }) => id);
  if (trod.length > 0) filth.trod = trod;
  else delete filth.trod;
  return [beats, trod.length !== before.length || trod.some((id) => !before.includes(id))];
}

/**
 * Sets off what goes off at the start of the turn of whoever is on it by then, as well as under whoever steps on it: a
 * statue that breathes fire, by the newer rules.
 */
export function beginOnSnares(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  if (battle.edition === '5.1' || homeOf(who) !== 'party' || isOffFloor(who)) return [];
  const under = footprintOf(battle.ground.grid, who);
  return (battle.snares ?? [])
    .filter((snare) => snare.kind === 'statue' && isSet(battle.edition, snare) && snare.last !== turnOf(battle))
    .filter(({ cells }) => cells.some((cell) => under.includes(cell)))
    .flatMap((snare) => (isUp(who) ? spring(battle, snare, who, draw) : []));
}

/** Sets a trap off under one of the party, or at the hand of the one who opened what it was set on. */
export function spring(battle: Battle, snare: Snare, who: Fighter, draw: Draw): Beat[] {
  const { edition } = battle;
  const isOld = edition === '5.1';
  const tier = tierWithin(snare.tier);
  const { dc, dice = '0' } = forceOf(edition, snare, tier);
  const source = standInFor(snare, who);
  const reach = reachOf(battle, snare, tier);
  const isPath = snare.kind === 'darts' && !isOld;
  const cells = reach
    ? cellsOfArea(battle.ground, reach.area, reach.from, reach.at)
    : isPath
      ? pathOfDarts(battle, snare)
      : (snare.over ?? (snare.cells.length > 0 ? snare.cells : [who.at]));
  const caught = (): Fighter[] => standingOn(battle, cells, reach);
  const origin = reach && originOf(reach.area, reach.from, reach.at);
  const ask = (targets: Fighter[], asked: SaveAsked): Beat[] =>
    askSaves(battle, source, targets, asked, { name: source.creature.id, origin }, draw);
  const dodge = (type: DamageKind): SaveAsked => ({
    save: 'dex',
    dc,
    half: true,
    fail: { damage: [{ dice, type }] },
  });
  snare.known = true;
  snare.sprung = (snare.sprung ?? 0) + 1;
  snare.last = turnOf(battle);
  delete snare.shut;
  battle.ground = groundAfter(battle.ground, [snare]);

  const strikes = (): Beat[] => {
    switch (snare.kind) {
      case 'roof':
        return ask(caught(), dodge('bludgeoning'));
      case 'statue':
        return ask(caught(), dodge('fire'));
      case 'net':
        return ask(isOld ? caught() : [who], netAsked(edition, snare, dc));
      case 'pit':
      case 'spikes':
      case 'fissure':
      case 'opening':
        return fallInto(battle, snare, who, draw);
      case 'darts':
        if (isOld) return shootDarts(battle, source, snare, tier, draw);
        return caught()
          .filter(({ up = 0 }) => up >= 0)
          .flatMap((one) => ask([one], { ...dodge('poison'), half: false, fail: { damage: volley(dice, draw) } }));
      case 'needle':
        return prick(battle, snare, source, who, ask, draw);
      case 'keg':
        return ask(caught(), blastAsked(snare));
      case 'stone':
        return releaseStone(battle, snare, draw);
      case 'maw':
        return swallowUp(battle, who, draw);
      case 'filth':
        return expose(battle, who, 'sewer-plague', undefined, draw);
      case 'terrors':
      case 'rift':
        return standDread(battle, snare.kind, [who], { name: source.creature.id, at: snare.cells[0] ?? who.at }, draw);
    }
  };
  const beats: Beat[] = [
    { is: 'sprung', who: who.id, name: source.creature.id, at: snare.from ?? snare.cells[0] ?? who.at, cells },
    ...strikes(),
  ];
  for (const one of battle.fighters)
    for (const effect of one.effects) if (effect.from === source.id) effect.from = one.id;
  return snare.kind === 'statue' ? [...beats, ...burn(battle, cells, who, draw)] : beats;
}

/**
 * What a net that comes down asks of whoever is under it, and does to them: by the older rules it holds everybody, and
 * knocks down whoever is not strong enough; by the newer it holds whoever does not get clear of it, which a creature as
 * large as a house does with no roll. It may be cut open, as the thing it is.
 */
function netAsked(edition: RulesEdition, { id }: Snare, dc: number): SaveAsked {
  if (edition !== '5.1') return { save: 'dex', dc, sureFor: 'huge', fail: { conditions: [heldByNet(NET, dc, true)] } };
  const thing = { ac: NET.ac, hp: EARLIER_NET_HP, parts: { type: 'slashing' as const, hp: NET.hp }, whole: id };
  return {
    save: 'str',
    dc,
    fail: { conditions: [{ is: 'prone' }] },
    both: { conditions: [heldByNet(thing, EARLIER_NET_DC, false)] },
  };
}

/** Being held by a net, that one gets out of by a check of strength, with athletics or without, and others help one out of. */
export function heldByNet(thing: ThingAsked, escape: number, skilled: boolean): ConditionGiven {
  return { is: 'restrained', escape, escapes: { by: 'str', skilled, others: 'reach' }, thing };
}

/** So many darts as hit one that is in the path of them, by what each does. */
function volley(each: string, draw: Draw): DamageRoll[] {
  const darts = rollDie(MOST_DARTS, draw);
  const [count, face] = each.split('d');
  return [{ dice: `${darts * Number(count)}d${face}`, type: 'poison' }];
}

/**
 * The cells the darts of a trap fly through: straight from the wall on one side of the plate to that on the other,
 * where the two are the nearest together.
 */
export function pathOfDarts({ ground }: Pick<Battle, 'ground'>, { cells: [plate] }: Snare): number[] {
  const { cols, rows } = ground.grid;
  const [col, row] = [plate % cols, Math.floor(plate / cols)];
  const along = (byCol: number, byRow: number): number[] => {
    const cells: number[] = [];
    for (let [x, y] = [col + byCol, row + byRow]; x >= 0 && y >= 0 && x < cols && y < rows; x += byCol, y += byRow) {
      const cell = y * cols + x;
      if (groundIs(ground, cell, GROUND.solid | GROUND.door)) break;
      cells.push(cell);
    }
    return cells;
  };
  const [across, down] = [
    [...along(-1, 0).reverse(), plate, ...along(1, 0)],
    [...along(0, -1).reverse(), plate, ...along(0, 1)],
  ];
  return across.length <= down.length ? across : down;
}

/** Whatever goes into the mouth of a face of stone being nothing any more. */
function swallowUp(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const beats = die(battle, who, draw);
  if (!who.dead) return beats;
  who.dust = true;
  return [...beats, { is: 'dusts', who: who.id }];
}

/** Somebody falling into a pit whose lid gave way under them, which a spring shuts again over them where it has one. */
function fallInto(battle: Battle, snare: Snare, who: Fighter, draw: Draw): Beat[] {
  const beats = fallIn(battle, snare, who, draw);
  if (isOpenPit(snare) && goesOf(battle.edition, snare) === Infinity) shutLid(battle, snare, true);
  return beats;
}

/** Harm of one kind rolled for, with twice the dice of it for a telling blow. */
function rolledPart(type: DamageKind, dice: string, draw: Draw, crit = false): DamagePart {
  const thrown = rollDice(dice, draw, crit ? 2 : 1);
  return { type, amount: thrown.total, thrown };
}

/**
 * The open pit under a space of somebody's that has nothing left to stand on there, or nothing; what stands on a floor
 * laid over one is not over it (see `GROUND.lidded`), nor is one wider than a way a spell opened down through the floor.
 */
export function pitUnder(battle: Battle, space: Footing): Snare | undefined {
  const { ground } = battle;
  const isDown = (space.up ?? 0) < 0;
  const cells = footprintOf(ground.grid, space).filter((cell) => isDown || !groundIs(ground, cell, GROUND.lidded));
  return (battle.snares ?? []).find((snare) => {
    if (!isOpenPit(snare) || (snare.kind === 'opening' && space.span > 1)) return false;
    return (snare.over ?? snare.cells).some((cell) => cells.includes(cell));
  });
}

/** How many feet below the ground what a creature would come down on lies: none, but over an open pit. */
export function depthUnder(battle: Battle, space: Footing): number {
  const pit = pitUnder(battle, space);
  return pit ? depthOf(pit) : 0;
}

/**
 * Somebody falling to the floor of a pit from as high as it is, or from the brink of it, who lies there in a fight. It
 * is harmed by a die for each ten feet it falls, and by what the pit is set with. Others may have it fall slowly as it
 * begins to (see `catchFalling`), unless they were `asked` already, and one that anchored itself falls only so far.
 */
export function fallIn(battle: Battle, snare: Snare, who: Fighter, draw: Draw, asked = false): Beat[] {
  if (lowestOf(who) > -depthOf(snare)) return hangFrom(battle, who, draw);
  const { kind } = snare;
  const tier = tierWithin(snare.tier);
  const diceOf = (): number => harmOfFall(who, (who.up ?? 0) + depthOf(snare));
  const caught = asked ? [] : catchFalling(battle, [{ one: who, dice: diceOf() }], draw);
  const dice = diceOf();
  const isSoft = sinksBy(who) !== undefined;
  who.up = -depthOf(snare);
  who.climbing = undefined;
  if (who.dead) return caught;
  const parts = dice > 0 ? [rolledPart('bludgeoning', `${dice}d6`, draw)] : [];
  const slowed = slowFall(battle, who, parts[0]?.amount ?? 0);
  if (slowed.off > 0) parts[0] = { ...parts[0], amount: parts[0].amount - slowed.off };
  const { dc: against, dice: spiked = '0', venom } = forceOf(battle.edition, snare, tier);
  if (kind === 'spikes') parts.push(rolledPart('piercing', spiked, draw));
  const name = calledSnare(kind);
  const harmed = parts.length > 0 ? hurt(battle, who, parts, { name }, draw) : [];
  const isPierced = harmed.some((beat) => beat.is === 'hurt' && beat.who === who.id && isPiercedBy(beat));
  if (snare.poisoned && venom && isPierced && isUp(who)) {
    const asked: SaveAsked = {
      save: 'con',
      dc: against,
      half: true,
      fail: { damage: [{ dice: venom, type: 'poison' }] },
    };
    harmed.push(...askSaves(battle, standInFor(snare, who), [who], asked, { name }, draw));
  }
  const beats = [...caught, ...landSoftly(who), ...slowed.beats, ...harmed];
  const isUnharmed = isSoft || ((slowed.off > 0 || dice === 0) && parts.every(({ amount }) => amount <= 0));
  if (isUp(who) && battle.turn !== '' && !isUnharmed && !hasCondition(who, 'prone'))
    beats.push(...bring(battle, who, { is: 'prone' }, { name, by: who.id }));
  return beats;
}

/** Whether any of what somebody was dealt went into them. */
function isPiercedBy({ parts }: Extract<Beat, { is: 'hurt' }>): boolean {
  return parts.some(({ type, amount }) => type === 'piercing' && amount > 0);
}

/** Four darts let fly, each at any of those within ten feet of the plate. */
function shootDarts(battle: Battle, source: Fighter, snare: Snare, tier: number, draw: Draw): Beat[] {
  const { dc, dice = '0', toHit = 0 } = forceOf(battle.edition, snare, tier);
  const beats: Beat[] = [];
  for (let dart = 0; dart < 4; dart++) {
    const near = battle.fighters.filter((one) => isUp(one) && feetBetween(battle.ground.grid, source, one) <= 10);
    if (near.length < 1) break;
    const target = near[Math.floor(draw() * near.length)];
    const face = rollDie(20, draw);
    const ac = armourOf(target);
    const crit = face === 20;
    const hit = crit || (face > 1 && face + toHit >= ac);
    beats.push({
      is: 'attack',
      who: target.id,
      target: target.id,
      name: source.creature.id,
      roll: { faces: [face], mode: 'plain', bonus: toHit, total: face + toHit },
      ac,
      hit,
      crit,
      far: true,
      types: ['piercing', 'poison'],
    });
    if (!hit) continue;
    const parts = [rolledPart('piercing', '1d4', draw, crit)];
    beats.push(...hurt(battle, target, parts, { name: source.creature.id, crit, struck: { by: 'body' } }, draw));
    if (!isUp(target)) continue;
    const poison: SaveAsked = { save: 'con', dc, half: true, fail: { damage: [{ dice, type: 'poison' }] } };
    beats.push(...askSaves(battle, source, [target], poison, { name: source.creature.id }, draw));
  }
  return beats;
}

/** A needle in the hand of whoever opened the lock, and what it was dipped in. */
function prick(
  battle: Battle,
  snare: Snare,
  source: Fighter,
  who: Fighter,
  ask: (targets: Fighter[], asked: SaveAsked) => Beat[],
  draw: Draw
): Beat[] {
  const { dc, dice = '0' } = forceOf(battle.edition, snare, tierWithin(snare.tier));
  const sick = { is: 'poisoned', until: 'hour' } as const;
  if (battle.edition !== '5.1') {
    const fail = { damage: [{ dice, type: 'poison' as const }], conditions: [sick] };
    return ask([who], { save: 'con', dc, half: true, fail });
  }
  const parts: DamagePart[] = [{ type: 'piercing', amount: 1 }, rolledPart('poison', dice, draw)];
  const beats = hurt(battle, who, parts, { name: source.creature.id }, draw);
  return isUp(who) ? [...beats, ...ask([who], { save: 'con', dc, fail: { conditions: [sick] } })] : beats;
}

/** The area a trap goes off over where it goes off over one: the blast of a keg, or the breath of a statue. */
function reachOf({ edition }: Battle, snare: Snare, tier: number): Reach | undefined {
  if (snare.from === undefined) return undefined;
  if (snare.kind === 'keg') return blastAt(snare.from);
  if (snare.kind !== 'statue') return undefined;
  const size = edition === '5.1' ? 30 : [15, 30, 60, 120][tier];
  return { area: { shape: 'cone', size }, from: { at: snare.from, span: 1 }, at: snare.cells[0] };
}

/** The cells a keg that stands on one of them goes up over. */
function cellsOfBlast(ground: BattleGround, at: number): number[] {
  const { area, from } = blastAt(at);
  return cellsOfArea(ground, area, from, at);
}

/** How hard a trap strikes, of as many ways as there are. */
export function tierWithin(tier: number): number {
  return Math.min(TIERS.length, Math.max(0, tier));
}

/** What tells one turn of a fight from another, and all the time there is no fight from any. */
export function turnOf({ round, turn }: Battle): string {
  return turn === '' ? 'afoot' : `${round}/${turn}`;
}

/** Nobody at all, for a trap to be dealt out by. */
export function standInFor({ id, kind, from, cells }: Snare, who: Fighter): Fighter {
  return nobodyCalled(`${CALLED}${id}`, calledSnare(kind), from ?? cells[0] ?? who.at);
}

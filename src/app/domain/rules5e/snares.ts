import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterFrom, homeOf, isUp } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  cellsOfArea,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  hasLine,
} from '@axe/domain/rules5e/battle-ground';
import { armourOf, flies, hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { askSaves, bring, type DamagePart, hurt, kindsOf } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import {
  type Creature,
  type DamageKind,
  type HitEffect,
  modifierOf,
  type RulesEdition,
  type SaveAction,
  type SaveAsked,
} from '@axe/domain/rules5e/rules-data';
import { type Draw, rollD20, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';

/**
 * The traps the rules tell of: a ceiling that comes down, a net, a statue that breathes fire, a pit under a
 * lid with and without spikes, darts out of the walls, and a needle in a lock. A keg of powder is kept among
 * them, as it goes off like one: at a light put to it, and at any fire that comes over it.
 */
export const SNARE_KINDS = ['roof', 'net', 'statue', 'pit', 'spikes', 'darts', 'needle', 'keg'] as const;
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
  /** Whether the party knows of it, and steps round it. */
  known?: boolean;
  /** How many times it has gone off. */
  sprung?: number;
  /** In whose turn it went off last, as it does once in each. */
  last?: string;
  /** Whether it was seen to, and does nothing any more. */
  off?: boolean;
}

/** What the rules say of a trap of a kind. */
interface SnareRules {
  /** What it takes to notice it. */
  readonly notice: number;
  /** What it takes to see to it, where it takes a roll at all. */
  readonly disarm?: number;
  /** How many times it goes off, where that is not for ever. */
  readonly times?: number;
}

const RULES: Readonly<Record<RulesEdition, Readonly<Record<SnareKind, SnareRules>>>> = {
  '5.1': {
    roof: { notice: 10, disarm: 15, times: 1 },
    net: { notice: 10, disarm: 15, times: 1 },
    statue: { notice: 15 },
    pit: { notice: 15, times: 1 },
    spikes: { notice: 15, times: 1 },
    darts: { notice: 15, times: 1 },
    needle: { notice: 20, disarm: 15, times: 1 },
    keg: { notice: 0, times: 1 },
  },
  '5.2.1': {
    roof: { notice: 11, times: 1 },
    net: { notice: 11, times: 1 },
    statue: { notice: 15 },
    pit: { notice: 15, times: 1 },
    spikes: { notice: 15, times: 1 },
    darts: { notice: 15, times: 3 },
    needle: { notice: 15, disarm: 15, times: 1 },
    keg: { notice: 0, times: 1 },
  },
};

/** The levels traps get harder after. */
const TIERS = [4, 10, 16];

/** How far off somebody makes out a trap that is plain to them, in feet, and how near they look the ground over. */
const NOTICED_FEET = 30;
const LOOKED_OVER_FEET = 10;

/** What a trap is told of by in what happens in a fight, so that it is taken for no action of that name. */
const CALLED = 'snare-';

const FALLS = ['1d6', '3d6', '6d6', '12d6'];
const CRUSHES = ['4d10', '10d10', '18d10'];
const NET_DC = [10, 12, 14, 16];
const DART_DICE = [1, 2, 4, 7];
const SPIKES: Readonly<Record<RulesEdition, readonly string[]>> = {
  '5.1': ['2d10', '2d10', '4d10', '10d10'],
  '5.2.1': ['2d8', '3d8', '8d8', '13d8'],
};

/** What putting a light to a keg of powder goes by. */
const LIGHT_KEG: HouseName = 'light-keg';
/** How far about it a keg of powder goes up, and how far off one may be lit from, in feet. */
const BLAST_FEET = 10;
const LIT_FROM_FEET = 60;
const BLASTS = ['3d6', '6d6', '10d6', '14d6'];
const BLAST_DC = [12, 14, 16, 18];

/** A keg of powder that goes up, and the cells that takes in. */
export interface Blast {
  readonly keg: Snare;
  readonly cells: readonly number[];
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
export function isSet(edition: RulesEdition, { kind, sprung = 0, off }: Snare): boolean {
  return !off && sprung < (RULES[edition][kind].times ?? Infinity);
}

/** What a roll to see to a trap of a kind has to come to, or null where it takes none. */
export function disarmDcOf(edition: RulesEdition, kind: SnareKind): number | null {
  return RULES[edition][kind].disarm ?? null;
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
export function lightKeg(battle: Battle, who: Fighter, at: number, draw: Draw): Beat[] {
  return [
    { is: 'use', who: who.id, name: LIGHT_KEG, as: 'action', targets: [], aim: at, types: ['fire'] },
    ...burn(battle, [at], who, draw),
  ];
}

/** The kegs that go up where fire comes over some cells: those that stand there, and those the fire of these comes over. */
export function blastsFrom({ edition, ground, snares = [] }: Battle, cells: readonly number[]): Blast[] {
  const kegs = snares.filter((snare) => snare.kind === 'keg' && isSet(edition, snare));
  const blasts: Blast[] = [];
  const burning = new Set(cells);
  for (const cell of burning) {
    for (const keg of kegs) {
      if (keg.from !== cell || blasts.some((blast) => blast.keg === keg)) continue;
      const blast = { keg, cells: cellsOfBlast(ground, cell) };
      blasts.push(blast);
      for (const one of blast.cells) burning.add(one);
    }
  }
  return blasts;
}

/** Those who are up and stand on one of some cells. */
export function standingOn({ fighters, ground }: Battle, cells: readonly number[]): Fighter[] {
  const struck = new Set(cells);
  return fighters.filter((one) => isUp(one) && footprintOf(ground.grid, one).some((cell) => struck.has(cell)));
}

/** Whether something burns what it touches. */
export function isFiery(effect: HitEffect | undefined): boolean {
  return kindsOf(effect).includes('fire');
}

/** Has the kegs go up that fire somebody brought comes to, one after another. */
export function burn(battle: Battle, cells: readonly number[], who: Fighter, draw: Draw): Beat[] {
  return blastsFrom(battle, cells).flatMap(({ keg }) => spring(battle, keg, who, draw));
}

/** Whether a trap has left a hole in the floor that nobody walks over. */
export function isOpenPit({ kind, sprung = 0 }: Snare): boolean {
  return (kind === 'pit' || kind === 'spikes') && sprung > 0;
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
    for (const cell of snare.over ?? snare.cells) cells[cell] |= isOpenPit(snare) ? GROUND.gap : GROUND.rough;
  return { grid: ground.grid, cells };
}

/** The cells one of the party does not set foot on for the traps they know of there. */
export function shutBySnares({ edition, snares = [] }: Battle, { side }: Pick<Fighter, 'side'>): Set<number> {
  if (side !== 'party') return new Set();
  return new Set(snares.flatMap((snare) => (snare.known && isSet(edition, snare) ? snare.cells : [])));
}

/** A roll of two dice for a trap to be noticed by, as {@link Snare.look} keeps it. */
export function lookRolled(draw: Draw): [number, number] {
  return [rollDie(20, draw), rollDie(20, draw)];
}

/**
 * Whether somebody would notice a trap with it before their eyes: by what they see without looking for it, or,
 * where they are by it, by looking the ground over. Going quietly is going slowly, which the newer rules let
 * one look the better for.
 */
export function wouldNotice(
  edition: RulesEdition,
  { kind, look }: Snare,
  { creature: { passivePerception }, hidden }: Fighter,
  isBy = true
): boolean {
  const { notice } = RULES[edition][kind];
  if (passivePerception >= notice) return true;
  if (!isBy || !look) return false;
  const face = hidden !== undefined && edition !== '5.1' ? Math.max(...look) : look[0];
  return passivePerception - 10 + face >= notice;
}

/** Whether somebody notices a trap nobody knows of from a cell they stand on. */
export function noticesSnare({ ground, edition }: Battle, snare: Snare, who: Fighter, at = who.at): boolean {
  if (snare.known || snare.cells.length < 1 || !isSet(edition, snare)) return false;
  if (homeOf(who) !== 'party' || !isUp(who) || !wouldNotice(edition, snare, who)) return false;
  const within = wouldNotice(edition, snare, who, false) ? NOTICED_FEET : LOOKED_OVER_FEET;
  const here = { at, span: who.span };
  return snare.cells.some((cell) => {
    const there = { at: cell, span: 1 };
    return feetBetween(ground.grid, here, there) <= within && hasLine(ground, here, there);
  });
}

/** Has the party know of the traps some of them notice from where they stand. */
export function spotSnares(battle: Battle, lookers: readonly Fighter[] = battle.fighters): Beat[] {
  return (battle.snares ?? []).flatMap((snare): Beat[] => {
    const who = lookers.find((one) => noticesSnare(battle, snare, one));
    if (!who) return [];
    snare.known = true;
    return [{ is: 'spotted', who: who.id, name: calledSnare(snare.kind), cells: snare.cells }];
  });
}

/** Whether a trap goes off under somebody: under one of the party alone, as whoever lives there knows of it. */
export function setsOff(battle: Battle, snare: Snare, who: Fighter, before: number): boolean {
  if (homeOf(who) !== 'party' || flies(who) || !isSet(battle.edition, snare) || snare.last === turnOf(battle))
    return false;
  const was = new Set(footprintOf(battle.ground.grid, { at: before, span: who.span }));
  const isOn = (cell: number): boolean => snare.cells.includes(cell);
  return footprintOf(battle.ground.grid, who).some((cell) => isOn(cell) && !was.has(cell));
}

/** Sets off whatever somebody has just stepped on, and answers whether that is the end of their walk. */
export function stepOnSnares(
  battle: Battle,
  who: Fighter,
  before: number,
  draw: Draw
): { beats: Beat[]; ends: boolean } {
  const beats: Beat[] = [];
  let ends = false;
  for (const snare of battle.snares ?? []) {
    if (!isUp(who) || !setsOff(battle, snare, who, before)) continue;
    beats.push(...spring(battle, snare, who, draw));
    ends ||= isOpenPit(snare) || speedOf(battle, who) === 0;
  }
  return { beats, ends: ends || !isUp(who) };
}

/** Sets a trap off under one of the party, or at the hand of the one who opened what it was set on. */
export function spring(battle: Battle, snare: Snare, who: Fighter, draw: Draw): Beat[] {
  const { edition } = battle;
  const isOld = edition === '5.1';
  const tier = tierWithin(snare.tier);
  const source = standInFor(snare, who);
  const cells = cellsStruck(battle, snare, who, tier);
  const caught = (): Fighter[] => standingOn(battle, cells);
  const ask = (targets: Fighter[], asked: SaveAsked): Beat[] =>
    askSaves(battle, source, targets, asked, { name: source.creature.id }, draw);
  const crush = (low: string): string => (tier === 0 ? low : CRUSHES[tier - 1]);
  snare.known = true;
  snare.sprung = (snare.sprung ?? 0) + 1;
  snare.last = turnOf(battle);
  battle.ground = groundAfter(battle.ground, [snare]);

  const strikes = (): Beat[] => {
    switch (snare.kind) {
      case 'roof':
        return ask(caught(), {
          save: 'dex',
          dc: isOld ? 15 : [13, 15, 17, 19][tier],
          half: true,
          fail: { damage: [{ dice: crush(isOld ? '4d10' : '2d10'), type: 'bludgeoning' }] },
        });
      case 'statue':
        return ask(caught(), {
          save: 'dex',
          dc: isOld ? 13 : 15,
          half: true,
          fail: { damage: [{ dice: crush(isOld ? '4d10' : '2d10'), type: 'fire' }] },
        });
      case 'net': {
        const dc = NET_DC[tier];
        return ask(isOld ? caught() : [who], {
          save: isOld ? 'str' : 'dex',
          dc,
          fail: { conditions: [{ is: 'restrained', escape: dc }, ...(isOld ? [{ is: 'prone' as const }] : [])] },
        });
      }
      case 'pit':
      case 'spikes':
        return fallIn(battle, snare.kind, who, tier, draw);
      case 'darts':
        if (isOld) return shootDarts(battle, source, draw);
        return ask([who], {
          save: 'dex',
          dc: 13,
          fail: { damage: [{ dice: `${rollDie(3, draw) * DART_DICE[tier]}d6`, type: 'poison' }] },
        });
      case 'needle':
        return prick(battle, source, who, tier, ask, draw);
      case 'keg':
        return ask(caught(), blastAsked(snare));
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

/** What somebody's hand at a trap comes to: it is seen to, or goes off where that takes a roll and the roll fails. */
export function disarm(battle: Battle, snare: Snare, who: Fighter, draw: Draw): Beat[] {
  const dc = disarmDcOf(battle.edition, snare.kind);
  const name = calledSnare(snare.kind);
  if (dc === null) {
    snare.off = true;
    return [{ is: 'disarm', who: who.id, name, made: true }];
  }
  const { skills, scores } = who.creature;
  const skill = skills?.['sleight-of-hand'];
  const mode = skill === undefined ? 'disadvantage' : 'plain';
  const bonus = skill ?? modifierOf(scores[1]);
  const { faces, face } = rollD20(mode, draw);
  const total = face + bonus;
  const made = total >= dc;
  if (made) snare.off = true;
  const tried: Beat = { is: 'disarm', who: who.id, name, dc, roll: { faces, mode, bonus, total }, made };
  return made ? [tried] : [tried, ...spring(battle, snare, who, draw)];
}

/** Harm of one kind rolled for, with twice the dice of it for a telling blow. */
function rolledPart(type: DamageKind, dice: string, draw: Draw, crit = false): DamagePart {
  const thrown = rollDice(dice, draw, crit ? 2 : 1);
  return { type, amount: thrown.total, thrown };
}

/** Somebody going down a hole in the floor, who lies at the bottom of it in a fight. */
function fallIn(battle: Battle, kind: SnareKind, who: Fighter, tier: number, draw: Draw): Beat[] {
  const parts = [rolledPart('bludgeoning', FALLS[tier], draw)];
  if (kind === 'spikes') parts.push(rolledPart('piercing', SPIKES[battle.edition][tier], draw));
  const name = calledSnare(kind);
  const beats = hurt(battle, who, parts, { name }, draw);
  if (isUp(who) && battle.turn !== '' && !hasCondition(who, 'prone'))
    beats.push(...bring(battle, who, { is: 'prone' }, { name, by: who.id }));
  return beats;
}

/** Four darts let fly, each at any of those within ten feet of the plate. */
function shootDarts(battle: Battle, source: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (let dart = 0; dart < 4; dart++) {
    const near = battle.fighters.filter((one) => isUp(one) && feetBetween(battle.ground.grid, source, one) <= 10);
    if (near.length < 1) break;
    const target = near[Math.floor(draw() * near.length)];
    const face = rollDie(20, draw);
    const ac = armourOf(target);
    const crit = face === 20;
    const hit = crit || (face > 1 && face + 8 >= ac);
    beats.push({
      is: 'attack',
      who: target.id,
      target: target.id,
      name: source.creature.id,
      roll: { faces: [face], mode: 'plain', bonus: 8, total: face + 8 },
      ac,
      hit,
      crit,
      far: true,
      types: ['piercing', 'poison'],
    });
    if (!hit) continue;
    const parts = [rolledPart('piercing', '1d4', draw, crit)];
    beats.push(...hurt(battle, target, parts, { name: source.creature.id, crit }, draw));
    if (!isUp(target)) continue;
    const poison: SaveAsked = { save: 'con', dc: 15, half: true, fail: { damage: [{ dice: '2d10', type: 'poison' }] } };
    beats.push(...askSaves(battle, source, [target], poison, { name: source.creature.id }, draw));
  }
  return beats;
}

/** A needle in the hand of whoever opened the lock, and what it was dipped in. */
function prick(
  battle: Battle,
  source: Fighter,
  who: Fighter,
  tier: number,
  ask: (targets: Fighter[], asked: SaveAsked) => Beat[],
  draw: Draw
): Beat[] {
  const sick = { is: 'poisoned', until: 'hour' } as const;
  if (battle.edition !== '5.1') {
    const dice = ['1d10', '2d10', '4d10', '10d10'][tier];
    const dc = [11, 13, 15, 17][tier];
    return ask([who], {
      save: 'con',
      dc,
      half: true,
      fail: { damage: [{ dice, type: 'poison' }], conditions: [sick] },
    });
  }
  const parts: DamagePart[] = [{ type: 'piercing', amount: 1 }, rolledPart('poison', '2d10', draw)];
  const beats = hurt(battle, who, parts, { name: source.creature.id }, draw);
  return isUp(who) ? [...beats, ...ask([who], { save: 'con', dc: 15, fail: { conditions: [sick] } })] : beats;
}

/** The cells a trap strikes as it goes off. */
function cellsStruck({ edition, ground }: Battle, snare: Snare, who: Fighter, tier: number): number[] {
  if (snare.kind === 'keg' && snare.from !== undefined) return cellsOfBlast(ground, snare.from);
  if (snare.kind !== 'statue' || snare.from === undefined)
    return snare.over ?? (snare.cells.length > 0 ? snare.cells : [who.at]);
  const size = (edition === '5.1' ? [30, 30, 60, 120] : [15, 30, 60, 120])[tier];
  return cellsOfArea(ground, { shape: 'cone', size }, { at: snare.from, span: 1 }, snare.cells[0]);
}

/** The cells a keg that stands on one of them goes up over. */
function cellsOfBlast(ground: BattleGround, at: number): number[] {
  return cellsOfArea(ground, { shape: 'sphere', size: BLAST_FEET }, { at, span: 1 }, at);
}

/** How hard a trap strikes, of as many ways as there are. */
function tierWithin(tier: number): number {
  return Math.min(TIERS.length, Math.max(0, tier));
}

/** What tells one turn of a fight from another, and all the time there is no fight from any. */
function turnOf({ round, turn }: Battle): string {
  return turn === '' ? 'afoot' : `${round}/${turn}`;
}

/** Nobody at all, for a trap to be dealt out by. */
function standInFor({ id, kind, from, cells }: Snare, who: Fighter): Fighter {
  const nobody: Creature = {
    id: calledSnare(kind),
    name: calledSnare(kind),
    size: 'tiny',
    type: 'construct',
    alignment: 'unaligned',
    ac: 10,
    initiative: 0,
    hp: 1,
    hitDice: '1d4',
    speed: { walk: 0 },
    scores: [10, 10, 10, 10, 10, 10],
    saves: [0, 0, 0, 0, 0, 0],
    passivePerception: 0,
    cr: 0,
    xp: 0,
  };
  return fighterFrom(`${CALLED}${id}`, 'foes', nobody, from ?? cells[0] ?? who.at, 1);
}

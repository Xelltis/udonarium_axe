import { type Battle, type Beat, type Fighter, type RollAid, type StoreWait } from '@axe/domain/rules5e/battle';
import { foundInFlask } from '@axe/domain/rules5e/captives';
import { allOn } from '@axe/domain/rules5e/conditions';
import { knowsDevices } from '@axe/domain/rules5e/device-lore';
import { tellOf } from '@axe/domain/rules5e/harm';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { trueName } from '@axe/domain/rules5e/item-names';
import { isOfItsWearer, type ItemStore, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { storeNamed, storesOf } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';
import { spellsFound } from '@axe/domain/rules5e/spells-in-things';
import { itemOfBlow } from '@axe/domain/rules5e/weapons';

const HOUR_S = 60 * 60;
const DAY_S = 24 * HOUR_S;
const ROUND_S = 6;
const ROUNDS_A_MINUTE = 10;

/**
 * The hours of a day the things that fill again each day do so at. The books name them by the sun alone: here it rises
 * at six and sets at six, whatever the season.
 */
const FILLS_AT = { dawn: 6 * HOUR_S, dusk: 18 * HOUR_S, midnight: 0 } as const;

/** Whether it is night at some time of the story, which it is from when the sun sets till it rises. */
export function isNightAt(now: number): boolean {
  const hour = now % DAY_S;
  return hour < FILLS_AT.dawn || hour >= FILLS_AT.dusk;
}

/** The seconds there are from some time of the story till the sun sets next. */
export function tillDusk(now: number): number {
  return DAY_S - ((((now - FILLS_AT.dusk) % DAY_S) + DAY_S) % DAY_S);
}

/** How one store of something magic stands: how much is spent of it, and how that comes back (see `StoreWait`). */
export interface StoreState extends StoreWait {
  readonly used: number;
}

/** How everything something holds stands, by what each store of it is counted under. */
export type ItemState = Readonly<Record<string, StoreState>>;

/** What tells how much of all it has somebody has spent. */
type Holding = Pick<Fighter, 'used' | 'stores'>;

/** Some time that goes by, in the seconds of the story. */
export interface TimeSpan {
  readonly from: number;
  readonly to: number;
}

/** How many times the clock comes to an hour of the day in a span of time, the end of it taken in and its start not. */
function timesPast({ from, to }: TimeSpan, at: number): number {
  return Math.max(0, Math.floor((to - at) / DAY_S) - Math.floor((from - at) / DAY_S));
}

/** How many times the sun rises in a span of time. */
export function dawnsIn(span: TimeSpan): number {
  return timesPast(span, FILLS_AT.dawn);
}

/** What is spent of a store with so much of it come back, as many times as it is to. */
function filled({ dice }: ItemStore, used: number, times: number, draw: Draw): number {
  let left = used;
  for (let at = 0; at < times && left > 0; at++) left = dice === undefined ? 0 : left - rollDice(dice, draw).total;
  return Math.max(0, left);
}

/**
 * How a store stands once some time has gone by, for the first seconds of which each thing it does that goes on still
 * (`inUse`) did. What comes back at an hour of the day does so each time that comes, by its dice; what comes back after
 * some hours does so as those are over for each use, which are thrown for as they begin to count; what fills by lying
 * idle does so for each so many hours it did; and what fills steadily does so one at a time, as long as any is left. One
 * that is full counts nothing.
 */
export function storeAfter(
  store: ItemStore,
  state: StoreState,
  span: TimeSpan,
  inUse: readonly number[],
  draw: Draw
): StoreState {
  const { used } = state;
  const seconds = Math.max(0, span.to - span.from);
  switch (store.back) {
    case 'dawn':
    case 'dusk':
    case 'midnight':
      return { used: filled(store, used, timesPast(span, FILLS_AT[store.back]), draw) };
    case 'hours':
      return used > 0 ? waited(store, state, seconds, inUse, draw) : { used };
    case 'idle': {
      if (used <= 0) return { used };
      const each = hoursOf(store, draw);
      const unused = (state.unused ?? 0) + Math.max(0, seconds - Math.max(0, ...inUse));
      const left = filled(store, used, Math.floor(unused / each), draw);
      return left > 0 ? { used: left, unused: unused % each } : { used: left };
    }
    case 'steady': {
      if (used <= 0 || used >= store.most) return { used };
      const { each = 1 } = store;
      const gone = (state.unused ?? 0) + seconds;
      const left = Math.max(0, used - Math.floor(gone / each));
      return left > 0 ? { used: left, unused: gone % each } : { used: left };
    }
    default:
      return state;
  }
}

/** The seconds of the hours a store takes to fill, thrown for where the book has dice for them. */
function hoursOf({ hours = '24' }: ItemStore, draw: Draw): number {
  return Math.max(1, rollDice(hours, draw).total) * HOUR_S;
}

/**
 * How a store that fills after hours stands once some have gone by, each use of it by itself (see {@link storeAfter}):
 * those of one that counts from the end of what it does begin to count as that is over, the shortest first.
 */
function waited(
  store: ItemStore,
  { used, waits = [] }: StoreState,
  seconds: number,
  inUse: readonly number[],
  draw: Draw
): StoreState {
  const atOnce = store.from === 'empty';
  const counted = atOnce ? (used >= store.most ? 1 : 0) : used;
  const open = Math.max(0, counted - waits.length);
  const goesOn = store.from === 'end' && open > 0 ? [...inUse].sort((a, b) => a - b).slice(-open) : [];
  const begun = [...Array<number>(open - goesOn.length).fill(0), ...goesOn.filter((one) => one < seconds)];
  const going = [...waits, ...begun.map((from) => hoursOf(store, draw) + from)];
  const left = going.map((wait) => wait - seconds).filter((wait) => wait > 0);
  const back = going.length - left.length;
  const now = atOnce && back > 0 ? 0 : Math.max(0, used - back);
  return { used: now, ...(left.length > 0 && now > 0 ? { waits: left } : {}) };
}

/** A creature as it is of itself, in no other shape and with the magic it wears at work. */
function ownSelf({ unshaped, creature }: Fighter): Creature {
  const own = unshaped ?? creature;
  return own.enchanted ?? own;
}

/** What somebody wears and holds that is magic, whatever shape they are in and whether its magic is stilled or not. */
export function gearOn(fighter: Fighter): readonly string[] {
  return ownSelf(fighter).gear ?? [];
}

/** For how many seconds more each of what somebody does by something magic goes on, by what that is counted under. */
function secondsInUse({ fighters, about = [] }: Battle, { id }: Fighter, name: string): readonly number[] {
  const its = [...fighters, ...about].flatMap((one) =>
    one.dead ? [] : allOn(one).filter((effect) => effect.name === name && effect.from === id)
  );
  return its.map(({ turns }) => (turns ?? Infinity) * ROUND_S);
}

/**
 * Has what everybody has on them fill again as some time goes by (see {@link storeAfter}): each store once, whoever has
 * the thing. It is asked before what lies on them is worn down by that time. What they have on is told by `wornOf`, where
 * they may have more on them than does anything to them.
 */
export function refill(
  battle: Battle,
  span: TimeSpan,
  draw: Draw,
  wornOf: (fighter: Fighter) => readonly string[] = gearOn
): Beat[] {
  const beats: Beat[] = [];
  for (const fighter of [...battle.fighters, ...(battle.about ?? [])]) {
    for (const id of wornOf(fighter)) {
      for (const [name, store] of storesOf(id, battle.edition)) {
        const state = stateOf(fighter, name);
        const after = storeAfter(store, state, span, secondsInUse(battle, fighter, name), draw);
        setState(fighter, name, after);
        const count = state.used - after.used;
        if (count < 1 || store.hitPoints) continue;
        const of = store.charges ? 'charges' : store.minutes ? 'minutes' : 'uses';
        beats.push({ is: 'refills', who: fighter.id, name, of, count, left: store.most - after.used });
      }
    }
  }
  return beats;
}

function stateOf({ used, stores }: Fighter, name: string): StoreState {
  return { ...stores?.[name], used: used[name] ?? 0 };
}

function setState(fighter: Holding, name: string, { used, ...wait }: StoreState): void {
  if (used > 0) fighter.used[name] = used;
  else delete fighter.used[name];
  const { [name]: _, ...others } = fighter.stores ?? {};
  const now = Object.keys(wait).length > 0 ? { ...others, [name]: wait } : others;
  fighter.stores = Object.keys(now).length > 0 ? now : undefined;
}

/** What goes with something from hand to hand: how all it holds stands, but for what is counted of whoever has it. */
export function stateTaken(fighter: Fighter, id: string, edition: RulesEdition): ItemState | undefined {
  const states: Record<string, StoreState> = {};
  for (const [name, store] of storesOf(id, edition)) {
    if (isOfItsWearer(store)) continue;
    const state = stateOf(fighter, name);
    if (state.used > 0) states[name] = state;
    setState(fighter, name, { used: 0 });
  }
  return Object.keys(states).length > 0 ? states : undefined;
}

/** Has something stand with whoever has just put it on as it did before, or as good as new where nothing is told. */
export function stateGiven(fighter: Holding, id: string, edition: RulesEdition, state: ItemState = {}): void {
  for (const [name, store] of storesOf(id, edition)) {
    if (!isOfItsWearer(store)) setState(fighter, name, state[name] ?? { used: 0 });
  }
}

/** How something stands as it is found: as good as new, but for what the book throws dice for how much is left of. */
export function asFound(
  id: string,
  edition: RulesEdition,
  draw: Draw,
  spells: readonly Spell[] = []
): ItemState | undefined {
  const states = [...storesOf(id, edition)].flatMap(([name, { most, found, filled, spells: levels, captive }]) => {
    if (captive) {
      const inIt = foundInFlask(edition, draw);
      return inIt ? [[name, { used: 1, spells: [inIt] }] as const] : [];
    }
    if (levels !== undefined) {
      const inIt = spellsFound(spells, Math.min(most, Math.max(0, rollDice(levels, draw).total)), most, draw);
      const used = inIt.reduce((sum, { known }) => sum + (known.level ?? 0), 0);
      return used > 0 ? [[name, { used, spells: inIt }] as const] : [];
    }
    const used =
      filled !== undefined
        ? rollDice(filled, draw).total
        : found === undefined
          ? 0
          : most - rollDice(found, draw).total;
    return used > 0 ? [[name, { used }] as const] : [];
  });
  return states.length > 0 ? Object.fromEntries(states) : undefined;
}

/** How something nobody wears stands once some time has gone by, or nothing once it is as good as new. */
export function stateAfter(
  id: string,
  edition: RulesEdition,
  state: ItemState,
  span: TimeSpan,
  draw: Draw
): ItemState | undefined {
  const after = Object.entries(state).flatMap(([name, one]) => {
    const store = storesOf(id, edition).get(name);
    const now = store && storeAfter(store, one, span, [], draw);
    return now && now.used > 0 ? [[name, now] as const] : [];
  });
  return after.length > 0 ? Object.fromEntries(after) : undefined;
}

/** How much is spent of something altogether, to tell the fullest of several from the rest. */
export function spentOf(state: ItemState | undefined): number {
  return Object.values(state ?? {}).reduce((sum, { used }) => sum + used, 0);
}

/**
 * What somebody has used that a long rest does not give back: what is counted of the things they wear and not of
 * themselves, and fills by the hour of the day, after some hours or not at all (see `ItemStore.back`).
 */
export function outlastingRest(used: Readonly<Record<string, number>>, edition: RulesEdition): Record<string, number> {
  return Object.fromEntries(
    Object.entries(used).filter(([name]) => {
      const store = storeNamed(name, edition);
      return store !== undefined && !isOfItsWearer(store);
    })
  );
}

/**
 * Counts off what goes on for minutes out of a store (see `ItemStore.minutes`) those it has taken, each begun counting
 * as one: an effect on somebody has as many turns left as minutes are left there.
 */
export function drawMinutes(fighter: Fighter, name: string, turns: number, edition: RulesEdition): void {
  const store = storeNamed(name, edition);
  if (!store?.minutes) return;
  const left = Math.max(0, Math.floor((turns - 1) / ROUNDS_A_MINUTE));
  fighter.used[name] = Math.max(fighter.used[name] ?? 0, store.most - left);
}

/** How many turns what has just begun going on for minutes may, by those left in its store with the one begun. */
export function turnsLeftIn(fighter: Fighter, name: string, edition: RulesEdition): number | undefined {
  const store = storeNamed(name, edition);
  if (!store?.minutes) return undefined;
  return Math.max(0, store.most - (fighter.used[name] ?? 0) + 1) * ROUNDS_A_MINUTE;
}

/** What the die has to come up for the charges of a thing to stay in it. */
const SPARED_AT = 6;

/**
 * Rolls for the charges somebody has just taken out of a thing, for one that knows how magic items work by the newer
 * rules: on a six they are back in it.
 */
export function spareCharges(battle: Battle, fighter: Fighter, name: string, taken: number, draw: Draw): Beat[] {
  const isAsked = battle.edition !== '5.1' && knowsDevices(fighter.creature);
  if (!isAsked || !storeNamed(name, battle.edition)?.charges) return [];
  const beats: Beat[] = [];
  const face = throwFor(battle, fighter, '1d6', name, draw, tellOf(beats)).total;
  const isSpared = face >= SPARED_AT;
  if (isSpared) fighter.used[name] = Math.max(0, (fighter.used[name] ?? 0) - taken);
  return [...beats, { is: 'spares', who: fighter.id, name, face, isSpared }];
}

/**
 * Rolls the d20 somebody rolls who has just spent the last charge of something the books have that asked of (see
 * `LastCharge`): on a 1 it is gone, or no more than a thing of its kind, and on a 20 it has some charges back.
 */
export function rollForLast(battle: Battle, fighter: Fighter, name: string, draw: Draw): Beat[] {
  const store = storeNamed(name, battle.edition);
  if (!store?.last || (fighter.used[name] ?? 0) < store.most) return [];
  const { breaks, regains, always } = store.last;
  if (always) return breaks ? breakItem(battle, fighter, name, breaks) : [];
  const beats: Beat[] = [];
  const face = throwFor(battle, fighter, '1d20', name, draw, tellOf(beats)).total;
  const told = { is: 'empties', who: fighter.id, name: wholeOfPart(name).id, face } as const;
  if (face === 1 && breaks) return [...beats, { ...told, breaks }, ...breakItem(battle, fighter, name, breaks, true)];
  if (face !== 20 || !regains) return [...beats, told];
  const count = Math.min(store.most, throwFor(battle, fighter, regains, name, draw, tellOf(beats)).total);
  fighter.used[name] = store.most - count;
  return [...beats, { ...told, count }];
}

/**
 * Takes charges out of a thing for what somebody does about a die, which tells of nothing but with the roll: whether
 * they stayed in it all the same, or it broke as the last of them was spent.
 */
export function chargedFor(
  battle: Battle,
  fighter: Fighter,
  name: string,
  count: number,
  draw: Draw
): Pick<RollAid, 'spared' | 'breaks'> {
  fighter.used[name] = (fighter.used[name] ?? 0) + count;
  const spared = spareCharges(battle, fighter, name, count, draw);
  if (spared.some((beat) => beat.is === 'spares' && beat.isSpared)) return { spared: true };
  const last = rollForLast(battle, fighter, name, draw);
  return last.some((beat) => (beat.is === 'empties' && beat.breaks) || beat.is === 'broken') ? { breaks: true } : {};
}

/**
 * Has something somebody wears or holds be gone, be nothing magic any more, or be something else: what it does is
 * theirs no longer at once, and the rest of it is settled as what came of the doing is written down (see `GearCame`).
 */
export function breakItem(battle: Battle, fighter: Fighter, name: string, as: string, isTold = false): Beat[] {
  const its = wholeOfPart(name).id;
  const id = gearOn(fighter).find((one) => trueName(one) === its);
  if (id === undefined) return [];
  battle.gearCame = [...(battle.gearCame ?? []), { who: fighter.id, id, as }];
  stripOf(fighter, its);
  if (as === 'gone') fighter.grip = fighter.grip?.filter((one) => wholeOfPart(itemOfBlow(one) ?? one).id !== its);
  return isTold ? [] : [{ is: 'broken', who: fighter.id, name: id, as }];
}

/** Has something, and all it does for or to whoever has it, be on them no more, in whatever shape they are. */
export function stripOf(fighter: Fighter, id: string): void {
  for (const whose of ['creature', 'unshaped', 'unshifted'] as const) {
    const creature = fighter[whose];
    if (creature) fighter[whose] = without(creature, id);
  }
}

/** A creature without anything a thing had it do, neither that thing nor the curse of it among what it wears. */
function without(creature: Creature, id: string): Creature {
  const isIts = ({ name, pool = name }: { name: string; pool?: string }): boolean =>
    [name, pool].some((one) => wholeOfPart(itemOfBlow(one) ?? one).id === id);
  const left = <T extends { name: string }>(all: T[] | undefined): T[] | undefined => all?.filter((one) => !isIts(one));
  const { actions, bonus, reactions, traits, things, gear, enchanted } = creature;
  return {
    ...creature,
    ...(actions ? { actions: left(actions) } : {}),
    ...(bonus ? { bonus: left(bonus) } : {}),
    ...(reactions ? { reactions: left(reactions) } : {}),
    ...(traits ? { traits: left(traits) } : {}),
    ...(things ? { things: left(things) } : {}),
    ...(gear ? { gear: gear.filter((one) => wholeOfPart(trueName(one)).id !== id) } : {}),
    ...(enchanted ? { enchanted: without(enchanted, id) } : {}),
  };
}

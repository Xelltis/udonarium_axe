import { type Battle, type Beat, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { countOf } from '@axe/domain/rules5e/gear-goods';
import { takeGoods } from '@axe/domain/rules5e/gear-held';
import { burnsOil, fullOf, type Lamp, type LampId, LAMPS, type LyingLamp, toldOf } from '@axe/domain/rules5e/lamps';

/** What a party has to light, and what becomes of that as it burns (see `lamps`). */

/** What feeds a lamp or a lantern, by the flask. */
const OIL = 'oil';

/** How many of a kind the party has that do not burn, and could be lit: those begun first, and no lamp without oil. */
export function unlitOf(battle: Battle, id: LampId): number {
  const { goods, lights } = battle;
  if (!goods || !lights) return 0;
  const begun = (lights.begun[id] ?? []).length;
  if (!burnsOil(id)) return begun + countOf(goods, id);
  const idle = countOf(goods, id) - inUse(battle, id);
  if (idle < 1) return 0;
  return lights.endless ? idle : Math.min(idle, begun + countOf(goods, OIL));
}

function inUse({ fighters, about = [], lights }: Battle, id: LampId): number {
  const held = [...fighters, ...about].filter(({ lamp }) => lamp?.id === id).length;
  return held + (lights?.lying ?? []).filter((one) => one.id === id).length;
}

/** The kinds of light the party has any of to light. */
export function lampsToLight(battle: Battle): LampId[] {
  return LAMPS.filter((id) => unlitOf(battle, id) > 0);
}

/**
 * Takes a light of a kind out of what the party has, for it to burn: one begun, and else a fresh one, or a flask of oil
 * to fill one with. Null where there is none.
 */
export function takeLamp(battle: Battle, id: LampId): Lamp | null {
  const { lights } = battle;
  if (!lights || unlitOf(battle, id) < 1) return null;
  const [left, ...others] = lights.begun[id] ?? [];
  if (left !== undefined) {
    battle.lights = { ...lights, begun: { ...lights.begun, [id]: others.length > 0 ? others : undefined } };
    return { id, left };
  }
  if (!(lights.endless && burnsOil(id))) takeGoods(battle, burnsOil(id) ? OIL : id);
  return { id, left: fullOf(id) };
}

/** Puts a light that burns no more among what the party has, for what is left of it to be burnt later. */
export function stowLamp(battle: Battle, { id, left }: Lamp): void {
  const { lights } = battle;
  if (!lights || left <= 0) return;
  battle.lights = { ...lights, begun: { ...lights.begun, [id]: [left, ...(lights.begun[id] ?? [])] } };
}

/** Has somebody have a light in its hand that lay on the floor. */
export function takeUpLamp(battle: Battle, fighter: Fighter, lying: LyingLamp): Beat[] {
  const { at: _at, by: _by, seat: _seat, ...lamp } = lying;
  leaveNoMore(battle, lying);
  fighter.lamp = lamp;
  return [toldOf(fighter.id, lamp, 'taken')];
}

/** Has a light be on the floor no more. */
export function leaveNoMore(battle: Battle, lying: LyingLamp): void {
  if (battle.lights) battle.lights = { ...battle.lights, lying: battle.lights.lying.filter((one) => one !== lying) };
}

/**
 * Has the light in somebody's hand burn for so many rounds. What burns down with no fight on is followed by another of
 * the same kind, lit by the last of it, for as long as the party has any.
 */
export function burnHeld(battle: Battle, fighter: Fighter, rounds: number, isFighting: boolean): Beat[] {
  const { lamp, id } = fighter;
  if (!lamp || battle.lights?.endless) return [];
  let left = lamp.left - rounds;
  const isBurnt = left <= 0;
  fighter.lamp = undefined;
  while (left <= 0) {
    const next = isFighting ? null : takeLamp(battle, lamp.id);
    if (!next) return [toldOf(id, lamp, 'burnt')];
    left += next.left;
  }
  fighter.lamp = { ...lamp, left };
  return isBurnt ? [toldOf(id, lamp, 'next')] : [];
}

/** Has the lights on the floor burn for so many rounds, those alone somebody left there where that is told. */
export function burnLying(battle: Battle, rounds: number, by?: string): Beat[] {
  const { lights } = battle;
  if (!lights || lights.endless || lights.lying.length < 1) return [];
  const burnt = lights.lying.map((one) =>
    by === undefined || one.by === by ? { ...one, left: one.left - rounds } : one
  );
  battle.lights = { ...lights, lying: burnt.filter(({ left }) => left > 0) };
  return burnt.filter(({ left }) => left <= 0).map((one) => toldOf(one.by, one, 'burnt'));
}

/** Has the light in somebody's hand burn no more, and be put away with what is left of it. */
export function putOutHeld(battle: Battle, fighter: Fighter, does: 'out' | 'doused' = 'out'): Beat[] {
  const { lamp, id } = fighter;
  if (!lamp) return [];
  fighter.lamp = undefined;
  stowLamp(battle, lamp);
  return [toldOf(id, lamp, does)];
}

/** Has those of some who hold a light put it out, and answers which of them had what, by their ids. */
export function putOutAll(battle: Battle, fighters: readonly Fighter[]): Record<string, LampId> {
  const lit = fighters.flatMap((one) => (one.lamp ? [[one.id, one.lamp.id] as const] : []));
  for (const one of fighters) putOutHeld(battle, one);
  return Object.fromEntries(lit);
}

/** Has those who put a light out light one of its kind again, where they are up to it and there is any. */
export function lightAgain(battle: Battle, fighters: readonly Fighter[], lit: Readonly<Record<string, LampId>>): void {
  for (const one of fighters) {
    const id = lit[one.id];
    if (id && !one.lamp && isUp(one)) one.lamp = takeLamp(battle, id) ?? undefined;
  }
}

/** Has a light on the floor burn no more, and be there for the party to light again. */
export function putOutLying(battle: Battle, lying: LyingLamp, who: string, does: 'out' | 'doused' = 'out'): Beat[] {
  leaveNoMore(battle, lying);
  stowLamp(battle, lying);
  return [toldOf(who, lying, does)];
}

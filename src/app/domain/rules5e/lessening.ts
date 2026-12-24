import type { AskAbout, AskOption } from '@axe/domain/rules5e/asking';
import { decide, decides, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, foesOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { rangeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { isReady, isWeaponBlow, strike } from '@axe/domain/rules5e/blows';
import { canSee, traitOf } from '@axe/domain/rules5e/conditions';
import { hasHandFree } from '@axe/domain/rules5e/hands';
import {
  askSaves,
  comesThrough,
  type DamagePart,
  dealtIn,
  type HarmFrom,
  howTaken,
  tellOf,
} from '@axe/domain/rules5e/harm';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import {
  type AttackAction,
  type CreatureTrait,
  type DamageKind,
  type Lessening,
  type MissileThrown,
  STEEL,
} from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import { amountTaken } from '@axe/domain/rules5e/taken';

/** The least share of what an attack or anything else deals that one left to itself spends its reaction to be spared. */
const WORTH_A_REACTION = 0.3;
/** How many points one left to itself keeps for what else they are for, unless what they do brings somebody down. */
const POINTS_KEPT = 2;
/** How far off one may turn what is left of an attack from near on somebody, and of one from afar. */
const TURNED = { near: 5, far: 60 } as const;
/** The sizes whose missiles are too big to be held in one hand. */
const TOO_BIG: readonly string[] = ['huge', 'gargantuan'];

/** An attack that hit somebody, as they may still take less of it. */
export interface HitToLessen {
  readonly action: AttackAction;
  readonly far: boolean;
}

/** What is left of what an attack deals once whoever it hit did what it may about that. */
export interface Lessened {
  readonly parts: DamagePart[];
  readonly beats: Beat[];
  /** What did away with all of it, where something did, and the kind of damage it was. */
  readonly gone?: { readonly trait: Lessener; readonly type: DamageKind };
}

/** What somebody has that takes something off an attack, or off any harm: of a trait of theirs, or a reaction. */
type Lessener = Pick<CreatureTrait, 'name' | 'pool' | 'cost'> & { lessens: Lessening };

/** What a creature may take something off an attack with: its traits, and its reactions that it has back. */
function lessenersOf(target: Fighter): Lessener[] {
  const { traits = [], reactions = [] } = target.creature;
  const ready = reactions.flatMap((one): Lessener[] =>
    one.kind === 'reacts' && one.lessens && isReady(target, one)
      ? [{ name: one.name, cost: 0, lessens: one.lessens }]
      : []
  );
  return [...traits.flatMap((one): Lessener[] => (one.lessens ? [{ ...one, lessens: one.lessens }] : [])), ...ready];
}

/**
 * Has somebody an attack hit take less of what it deals with their reaction, where they have what does that and are
 * asked to or settle on it themselves. What it takes off comes off the damage as it was rolled, before what halves it.
 * One left to itself does so where it is spared a good share, or kept on its feet.
 */
export function lessen(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  hit: HitToLessen,
  parts: DamagePart[],
  draw: Draw
): Lessened {
  const as = { parts, beats: [] };
  const total = parts.reduce((sum, { amount }) => sum + amount, 0);
  if (total <= 0 || !canReact(target)) return as;
  const trait = lessenersOf(target).find(({ lessens }) => isLessenedBy(lessens, hit, parts));
  if (!trait) return as;
  const { name, lessens } = trait;
  const about: AskAbout = { is: 'damage', who: attacker.id, at: target.id, name: hit.action.name, total };
  const option: AskOption = { id: name, name, dice: `-${lessens.dice}`, reaction: true };
  const spared = Math.min(total, averageOf(lessens.dice));
  if (!decides(battle, target, about, option, () => isWorthSparing(target, spared, total))) return as;
  takeReaction(target);
  if (target.creature.reactions?.some((one) => one.name === name && one.recharge !== undefined)) target.used[name] = 1;
  const beats: Beat[] = [{ is: 'use', who: target.id, name, as: 'reaction', targets: [attacker.id] }];
  const left = takenOff(parts, throwFor(battle, target, lessens.dice, name, draw, tellOf(beats)).total);
  const isGone = left.every(({ amount }) => amount <= 0);
  return { parts: left, beats, ...(isGone ? { gone: { trait, type: parts[0].type } } : {}) };
}

/** What is dealt, less so much of it, off the first of it first. */
function takenOff(parts: readonly DamagePart[], off: number): DamagePart[] {
  let more = Math.max(0, off);
  return parts.map((part) => {
    const less = Math.min(part.amount, more);
    more -= less;
    return { ...part, amount: part.amount - less };
  });
}

/**
 * What is dealt somebody, less what they take off that with their reaction, whatever it is they are dealt it by (see
 * `Lessening.of`), for as many times as what does that has. It comes off the damage before what halves it. One left to
 * itself does so where at least half of what it may take off is there to be, and that spares it a good share or keeps it
 * on its feet.
 */
export function shrugOff(
  battle: Battle,
  target: Fighter,
  parts: DamagePart[],
  from: HarmFrom,
  draw: Draw
): Omit<Lessened, 'gone'> {
  const trait = lessenersOf(target).find(({ name, lessens }) => lessens.of === 'harm' && usesLeftOf(target, name) > 0);
  if (!trait || from.loss || target.dead || target.gone || !canReact(target)) return { parts, beats: [] };
  const comesTo = (all: readonly DamagePart[]): number => comesThrough(battle, target, all, from);
  const total = comesTo(parts);
  if (total < 1) return { parts, beats: [] };
  const { name, lessens } = trait;
  const about: AskAbout = {
    is: 'damage',
    who: from.by ?? target.id,
    at: target.id,
    name: from.name,
    total: Math.floor(total),
  };
  const option: AskOption = {
    id: name,
    name,
    dice: `-${lessens.dice}`,
    reaction: true,
    left: usesLeftOf(target, name),
  };
  const mean = averageOf(lessens.dice);
  const spared = total - comesTo(takenOff(parts, mean));
  const isWorth = (): boolean =>
    parts.reduce((sum, { amount }) => sum + amount, 0) * 2 >= mean && isWorthSparing(target, spared, total);
  if (!decides(battle, target, about, option, isWorth)) return { parts, beats: [] };
  takeReaction(target);
  target.used[name] = (target.used[name] ?? 0) + 1;
  const beats: Beat[] = [{ is: 'use', who: target.id, name, as: 'reaction', targets: [target.id] }];
  const { total: off, sides, faces, plus } = throwFor(battle, target, lessens.dice, name, draw, tellOf(beats));
  const sum = parts.reduce((all, { amount }) => all + amount, 0);
  return {
    parts: takenOff(parts, off),
    beats: [...beats, { is: 'dulled', who: target.id, name, by: Math.min(sum, off), thrown: [{ sides, faces, plus }] }],
  };
}

/** Whether something takes anything off an attack, by what it deals and by whether it is a missile. */
function isLessenedBy({ of }: Lessening, { action, far }: HitToLessen, parts: readonly DamagePart[]): boolean {
  if (of === 'any' || of === 'harm') return of === 'any';
  if (of === 'missile') return far && isWeaponBlow(action);
  return (far || of !== 'ranged') && parts.some(({ type, amount }) => amount > 0 && STEEL.includes(type));
}

function isWorthSparing({ hp, tempHp }: Fighter, spared: number, total: number): boolean {
  const all = hp + tempHp;
  return spared >= total * WORTH_A_REACTION || (total >= all && total - spared < all);
}

/**
 * What somebody that took no harm of an attack at all goes on to do with what is left of it, for a point of what that
 * takes: turns its force on one it sees, near by where the attack came from near, or throws the missile it caught, which
 * takes a hand it has free. One left to itself does so out of plenty, or where that brings somebody down, at whoever
 * attacked it where it may.
 */
export function turnOn(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  hit: HitToLessen,
  { trait, type }: NonNullable<Lessened['gone']>,
  draw: Draw
): Beat[] {
  const { name, pool = name, cost = 1, lessens } = trait;
  const back = lessens?.back;
  const left = usesLeftOf(target, pool);
  if (!back || left < cost || !isUp(target)) return [];
  const blow = 'missile' in back ? missileOf(back, name, hit, type) : undefined;
  if ('missile' in back && (!blow || !isCaught(battle, attacker, target))) return [];
  const whom = foesOf(battle, target).filter((one) => {
    const feet = feetBetween(battle.ground.grid, target, one);
    if (!isUp(one) || !canSee(battle, target, one) || !hasLine(battle.ground, target, one)) return false;
    if (blow) return rangeOfBlow(blow, feet) !== null;
    const own = 'missile' in back ? undefined : back.feet;
    return feet <= (own ?? (hit.far ? TURNED.far : TURNED.near));
  });
  if (whom.length < 1) return [];
  const isWorth = ({ hp }: Fighter): boolean => cost < 1 || left - cost >= POINTS_KEPT || averageOf(back.dice) >= hp;
  const first = [...whom].sort((a, b) => Number(b === attacker) - Number(a === attacker) || a.hp - b.hp).find(isWorth);
  const about: AskAbout = { is: 'turned', who: attacker.id, at: target.id, name: hit.action.name };
  const options = whom.map(({ id }): AskOption => ({ id, name, who: id, ...(cost < 1 ? {} : { left }) }));
  const pick = decide(battle, target, about, options, () => first?.id ?? PASS);
  const other = whom.find(({ id }) => id === pick);
  if (!other) return [];
  if (cost > 0) target.used[pool] = (target.used[pool] ?? 0) + cost;
  const told: Beat = { is: 'use', who: target.id, name, as: 'reaction', targets: [other.id] };
  if (blow) return [told, ...strike(battle, target, blow, other, draw)];
  if ('missile' in back) return [told];
  const { save, dc, dice, type: own = type } = back;
  const fail = { damage: [{ dice, type: own }] };
  return [
    told,
    ...askSaves(battle, target, [other], { save, dc, fail }, { name, by: target.id, origin: target }, draw),
  ];
}

/** Whether somebody may catch the missile of another: one that is held in one hand, with a hand of its own that is free. */
function isCaught(battle: Battle, { creature }: Fighter, catcher: Fighter): boolean {
  return !TOO_BIG.includes(creature.size) && hasHandFree(battle, catcher);
}

/**
 * The attack a missile that was caught is thrown back with: its own die, or that of whoever throws it where it is
 * better.
 */
function missileOf(
  { bonus, dice, plus }: MissileThrown,
  name: string,
  { action }: HitToLessen,
  type: DamageKind
): AttackAction {
  const own = /^\d+d\d+/.exec(action.hit?.damage?.[0]?.dice ?? '')?.[0];
  const die = own && averageOf(own) > averageOf(dice) ? own : dice;
  return {
    kind: 'attack',
    name,
    text: '',
    to: 'ranged',
    bonus,
    range: [20, 60],
    weapon: true,
    hit: { damage: [{ dice: `${die}+${plus}`, type }] },
  };
}

/**
 * The resistance somebody takes against a kind of damage as it is dealt them, with their reaction, for the rest of the
 * turn it is: one kind of what they are dealt, of those they have none against. One left to itself takes it against what
 * it is dealt the most of, where that spares it a good share or keeps it on its feet.
 */
export function wardAgainst(battle: Battle, target: Fighter, parts: readonly DamagePart[], from: HarmFrom): Beat[] {
  const ward = traitOf(target, 'wardsItself');
  if (!ward || from.loss || target.dead || target.gone || !canReact(target)) return [];
  const { name } = ward;
  const dealt = new Map<DamageKind, number>();
  for (const { type, amount } of parts) {
    const how = howTaken(target, type, from.magical ?? false, dealtIn(battle, from));
    if (!how.none && !how.half && amount > 0) dealt.set(type, (dealt.get(type) ?? 0) + amountTaken(how, amount));
  }
  const kinds = [...dealt.keys()].sort((a, b) => (dealt.get(b) ?? 0) - (dealt.get(a) ?? 0));
  if (kinds.length < 1) return [];
  const total = [...dealt.values()].reduce((sum, amount) => sum + amount, 0);
  const about: AskAbout = {
    is: 'damage',
    who: from.by ?? target.id,
    at: target.id,
    name: from.name,
    total: Math.floor(total),
  };
  const options = kinds.map((type): AskOption => ({ id: type, name, against: type, reaction: true }));
  const pick = decide(battle, target, about, options, () =>
    isWorthSparing(target, (dealt.get(kinds[0]) ?? 0) / 2, total) ? kinds[0] : PASS
  );
  const type = kinds.find((one) => one === pick);
  if (!type) return [];
  takeReaction(target);
  target.effects.push({ name, from: target.id, until: 'turnEnd', boon: { resists: [type], until: 'turnEnd' } });
  return [
    { is: 'use', who: target.id, name, as: 'reaction', targets: [target.id] },
    { is: 'boon', who: target.id, name, on: true },
  ];
}

/**
 * How much of a fall somebody is spared by its reaction, and the telling of it (see `CreatureTrait.does`, `slowsFall`):
 * nothing where it has nothing for that. One left to itself always does so.
 */
export function slowFall(battle: Battle, one: Fighter, dealt: number): { off: number; beats: Beat[] } {
  const slows = dealt > 0 && canReact(one) ? traitOf(one, 'slowsFall') : undefined;
  if (!slows) return { off: 0, beats: [] };
  const { name, heals = 0 } = slows;
  const about: AskAbout = { is: 'damage', who: one.id, at: one.id, name: 'falling', total: dealt };
  if (!decides(battle, one, about, { id: name, name, dice: `-${heals}`, reaction: true }, () => true))
    return { off: 0, beats: [] };
  takeReaction(one);
  return {
    off: Math.min(dealt, heals),
    beats: [{ is: 'use', who: one.id, name, as: 'reaction', targets: [one.id] }],
  };
}

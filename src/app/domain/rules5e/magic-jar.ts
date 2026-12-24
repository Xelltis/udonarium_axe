import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { cellsInCircle } from '@axe/domain/rules5e/circles';
import { GONE, letGo, LOSES_TURN, stopActing } from '@axe/domain/rules5e/conditions';
import { growInto } from '@axe/domain/rules5e/growing';
import { HIT_DICE } from '@axe/domain/rules5e/hit-dice';
import { outlastingRest } from '@axe/domain/rules5e/item-charges';
import { bareOf, hamperedBy, housedAs, SOUL_FEET, soulOf } from '@axe/domain/rules5e/jar-bodies';
import { inOwnShape } from '@axe/domain/rules5e/own-shapes';
import { comeOutOf, isPossessed } from '@axe/domain/rules5e/possessing';
import {
  type BoonGiven,
  type Creature,
  ROUNDS_WITHOUT_END,
  type RulesEdition,
  type SmallAction,
} from '@axe/domain/rules5e/rules-data';
import { HOSTS, slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import type { WornApart } from '@axe/domain/rules5e/wearing';
import { asTheyGo, secondsToDon } from '@axe/domain/rules5e/worn-in-shape';

/** The spell that has its caster's soul leave its body for a container, by its id. */
export const MAGIC_JAR = 'magic-jar';

/** How hard the container is to strike, and the hit points it has: a tiny, stout thing of crystal or glass. */
export const JAR_AC = 13;
export const JAR_HP = 5;

/** The spells that keep whoever they ward from being possessed, whatever they ward from besides. */
const WARDS: readonly string[] = ['protection-from-evil-and-good', 'magic-circle'];

/** Where the soul of one who has left its body is: what it left, and whose body it is in, where it is in any. */
export interface Outside {
  /** The body it left, by the id that goes by in the fight meanwhile. */
  readonly left: string;
  /** Whose body it is in, by the id of that one, whose own soul is in the container. */
  readonly host?: string;
  /** Whether it has got out of what that body wore that hampered it (see `hamperedBy`). */
  readonly doffed?: true;
}

/** What of a fighter is its body, and goes to whoever comes to be in that. */
const BODILY = [
  'at',
  'span',
  'up',
  'overhead',
  'within',
  'creature',
  'unshaped',
  'unshifted',
  'ungrown',
  'grownBy',
  'outgrew',
  'form',
  'shift',
  'lessened',
  'hp',
  'maxHp',
  'sapped',
  'tempHp',
  'stilled',
  'climbing',
  'unclad',
  'unworn',
  'stores',
  'stowed',
  'grip',
  'lamp',
  'bothHands',
  'ready',
  'quiver',
  'strewn',
  'corroded',
  'things',
  'heads',
  'saved',
  'failed',
  'steady',
  'hurtBy',
  'harmed',
  'churned',
  'stirred',
  'noticedBy',
  'hidden',
  'crossed',
  'escaped',
  'rests',
  'dry',
  'carries',
  'eating',
  'fare',
  'bears',
  'diedOn',
  'deadFor',
  'dust',
  'statue',
  'risen',
  'headless',
  'dead',
] as const satisfies readonly (keyof Fighter)[];

/** What of what something gives is laid on the mind of one, and not on its body. */
const OF_MIND: readonly (keyof BoonGiven)[] = [
  'obeys',
  'compelled',
  'worded',
  'flees',
  'addled',
  'wavers',
  'engrossed',
  'indifferentTo',
  'stillsMad',
  'dear',
  'haunted',
  'harmless',
  'noTongue',
  'noMagic',
  'closedMind',
  'bared',
  'probed',
];

/** Whether an effect lies on the soul of the one it is on, which it goes along with, and not on the body. */
function isOnSoul(one: EffectOn): boolean {
  const { name, condition, boon, mad, sways, wild, flees, averts, draws, binds } = one;
  if (name === GONE || name === LOSES_TURN || condition === 'charmed' || condition === 'frightened') return true;
  if (mad || sways || wild || flees || averts || draws || binds) return true;
  return boon !== undefined && OF_MIND.some((key) => boon[key] !== undefined);
}

/** Whether an effect is the spell itself on somebody: on a body left behind, or on one another’s soul is in. */
function isOfJar({ name, from }: EffectOn, soul: string): boolean {
  return name === MAGIC_JAR && from === soul;
}

/** Whether the soul of a fighter is in a container: its caster's own, or that of whoever's body the caster is in. */
export function isInJar({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ jarred }) => jarred);
}

/** Whether a fighter is one whose own soul is in the container of its spell, and has its turns there. */
export function isSoulInJar(fighter: Pick<Fighter, 'effects' | 'outside'>): boolean {
  return fighter.outside !== undefined && isInJar(fighter);
}

/** The container somebody's soul went into, as it stands. */
export function jarOf({ standing }: Pick<Battle, 'standing'>, soul: Pick<Fighter, 'id'>): StandingSpell | undefined {
  return standing.find(({ jar, from }) => jar !== undefined && from === soul.id);
}

/** The body somebody has left. */
export function leftBodyOf(battle: Battle, { outside }: Fighter): Fighter | undefined {
  return outside && fighterOf(battle, outside.left);
}

/** Whose body somebody's soul is in, that one's own being in the container. */
export function hostOf(battle: Battle, { outside }: Fighter): Fighter | undefined {
  return outside?.host === undefined ? undefined : fighterOf(battle, outside.host);
}

const JAR_ID = /^jar:(.+)$/;

/** The name the container somebody's soul went into goes by as a target. */
export function jarIdOf(soul: string): string {
  return `jar:${soul}`;
}

/** Whose soul went into the container a name is of; nothing for the name of anything else. */
export function jarOwnerOf(id: string): string | undefined {
  return JAR_ID.exec(id)?.[1];
}

/** Where the container somebody's soul went into is: where whoever is in it is. */
export function placeOfJar(battle: Battle, who: string): Footing | undefined {
  const soul = fighterOf(battle, who);
  const within = soul?.outside && (isInJar(soul) ? soul : hostOf(battle, soul));
  return within && { at: within.at, span: 1 };
}

/** What a fighter truly is, under whatever shape and size it has. */
export function truthOf({ unshaped, unshifted, ungrown, creature }: Fighter): Creature {
  return unshaped ?? unshifted ?? ungrown ?? creature;
}

/** Has a fighter truly be something, under whatever shape and size its body has. */
export function beTruly(fighter: Fighter, own: Creature, edition: RulesEdition): void {
  if (fighter.unshaped) {
    fighter.unshaped = own;
    return;
  }
  const isGrown = fighter.ungrown !== undefined;
  fighter.ungrown = undefined;
  fighter.unshifted = own.shifts ? own : undefined;
  if (!own.shifts) fighter.shift = undefined;
  fighter.creature = inOwnShape(own, fighter.shift);
  if (isGrown) growInto(fighter, edition);
}

/**
 * Has what lies on a body and what it is go from one who was in it to one who is now, with the hit dice it has spent
 * and how what it wears stands.
 */
function moveBody(battle: Battle, from: Fighter, to: Fighter): void {
  Object.assign(to, Object.fromEntries(BODILY.map((key) => [key, from[key]])));
  const isBodily = (one: EffectOn): boolean => !isOnSoul(one);
  const byItself = (one: EffectOn): EffectOn =>
    one.from === from.id && one.condition !== undefined ? { ...one, from: to.id } : one;
  to.effects.push(...from.effects.filter(isBodily).map(byItself));
  from.effects = from.effects.filter(isOnSoul);
  const aside = [...(to.suspended ?? []), ...(from.suspended ?? []).filter(isBodily).map(byItself)];
  const kept = (from.suspended ?? []).filter(isOnSoul);
  to.suspended = aside.length > 0 ? aside : undefined;
  from.suspended = kept.length > 0 ? kept : undefined;
  const ofBody = Object.keys(from.used).filter((key) => key.startsWith(HIT_DICE));
  for (const key of [...ofBody, ...Object.keys(outlastingRest(from.used, battle.edition))]) {
    if (from.used[key] !== undefined) to.used[key] = from.used[key];
    delete from.used[key];
  }
  goAlong(battle, from.id, to.id);
}

/** Has what goes about with a body, or is inside of it, do so with whoever is in it now. */
function goAlong(battle: Battle, was: string, is: string): void {
  for (const one of battle.standing) {
    if (one.carried === was) one.carried = is;
    if (one.shell?.whom === was) one.shell.whom = is;
    if (one.shell?.by === was) one.shell.by = is;
  }
  for (const one of battle.dropped ?? []) if (one.who === was) one.who = is;
  for (const one of battle.fighters) {
    if (one.within === was) one.within = is;
    for (const on of one.effects) if (on.swallowed && on.from === was) on.from = is;
  }
}

/** Puts a soul into a container on a cell, where nothing gets at it. */
function putInJar(soul: Fighter, at: number, by: string, own: Creature): void {
  const nothing = Object.fromEntries(BODILY.map((key) => [key, undefined]));
  const { maxHp } = soul;
  Object.assign(soul, nothing, { at, span: 1, creature: own, hp: maxHp, maxHp, tempHp: 0, gone: true });
  soul.effects.push({ name: GONE, from: by, jarred: true });
}

/** Takes a soul out of the container it is in. */
function takeOutOfJar(soul: Fighter): void {
  soul.effects = soul.effects.filter(({ jarred }) => !jarred);
  if (!soul.effects.some(({ name }) => name === GONE)) soul.gone = undefined;
}

/** What the uses of what a creature does by what it is are counted under. */
function countedUnder({ actions = [], bonus = [], reactions = [], legendary = [], traits = [] }: Creature): string[] {
  return [...actions, ...bonus, ...reactions, ...legendary, ...traits].flatMap((one) => [
    one.name,
    ...('pool' in one && one.pool ? [one.pool] : []),
    ...(one.kind === 'spells' ? (one.spells ?? []).map(({ spell }) => `spell:${spell}`) : []),
  ]);
}

const SLOT = /^slot:(\d+)$/;
const HOSTS_SLOT = new RegExp(`^slot:${HOSTS}/(\\d+)$`);

/** Has one in the body of another have used what that has used of what it does, its slots apart from its own. */
function takeOnUses(soul: Fighter, body: Fighter): void {
  for (const [key, count] of Object.entries(body.used)) {
    const slot = SLOT.exec(key)?.[1];
    soul.used[slot === undefined ? key : slotKeyOf({ apart: HOSTS }, slot)] ??= count;
  }
}

/** Has a body that is its own again have used what was used of what it does while another was in it. */
function giveUsesOver(soul: Fighter, body: Fighter, host: Creature, own: Creature): void {
  const isOwn = new Set(countedUnder(bareOf(own)));
  for (const key of new Set([...countedUnder(bareOf(host)), ...Object.keys(body.used)])) {
    if (SLOT.test(key)) continue;
    if (soul.used[key] === undefined) delete body.used[key];
    else body.used[key] = soul.used[key];
    if (!isOwn.has(key)) delete soul.used[key];
  }
  for (const [key, count] of Object.entries(soul.used)) {
    const slot = HOSTS_SLOT.exec(key)?.[1];
    if (slot === undefined) continue;
    body.used[slotKeyOf(undefined, slot)] = count;
    delete soul.used[key];
  }
}

/** Whether something wards a creature from any soul that would come into its body, or at it in its sleep. */
export function isWardedFromSouls(battle: Battle, body: Fighter): boolean {
  if (body.effects.some(({ name }) => WARDS.includes(name))) return true;
  return battle.standing.some((one) => WARDS.includes(one.spell) && cellsInCircle(battle, one, body) > 0);
}

/** Whether a soul in a container may try to go into the body of somebody, who has to have a soul of its own in it. */
export function mayEnter(battle: Battle, soul: Fighter, body: Fighter): boolean {
  if (body === soul || body.dead || body.gone || body.outside || body.leftBy !== undefined) return false;
  return !isPossessed(body) && !isWardedFromSouls(battle, body);
}

/** Has somebody in the body of another be what that makes of it. */
export function beHoused(soul: Fighter, host: Creature, edition: RulesEdition): void {
  const own = soul.unhoused;
  const body = asTheyGo(host, soul, edition);
  if (own) beTruly(soul, housedAs(body, own, { edition, isDoffed: soul.outside?.doffed }), edition);
}

/** Has a soul out of its body be what it is of itself in the container. */
export function beInJar(soul: Fighter, dc: number): void {
  if (soul.unhoused) soul.creature = soulOf(soul.unhoused, dc);
}

/**
 * Has the soul of a caster leave its body, which stays where it is with `left` for all that is done to it, and go into
 * the container there.
 */
export function goIntoJar(battle: Battle, soul: Fighter, left: Fighter, dc: number): Beat[] {
  const own = truthOf(soul);
  const { at } = soul;
  moveBody(battle, soul, left);
  Object.assign(soul, { hp: left.hp, maxHp: left.maxHp, unhoused: own, outside: { left: left.id } });
  Object.assign(soul, { dodging: undefined, poised: undefined, chant: undefined, begun: undefined });
  putInJar(soul, at, soul.id, soulOf(own, dc));
  return [{ is: 'soul', who: soul.id, does: 'leaves', body: left.id }, ...letGo(battle, soul)];
}

/**
 * Has a soul in a container go into the body of somebody, whose own goes into the container for it: what lies on the
 * body goes on doing so, and whoever is in it does as it would there for the rest of its turn.
 */
export function takeBody(battle: Battle, soul: Fighter, body: Fighter): Beat[] {
  const jar = jarOf(battle, soul);
  if (!jar || !soul.outside || !isInJar(soul) || !mayEnter(battle, soul, body)) return [];
  const beats: Beat[] = [{ is: 'soul', who: soul.id, does: 'takes', body: body.id }, ...stopActing(battle, body)];
  const own = truthOf(body);
  const { at } = soul;
  const { hp, maxHp } = body;
  Object.assign(body, { dodging: undefined, poised: undefined, chant: undefined, begun: undefined });
  takeOutOfJar(soul);
  moveBody(battle, body, soul);
  if (battle.edition === '5.1') takeOnUses(soul, body);
  Object.assign(body, { hp, maxHp, unhoused: own });
  putInJar(body, at, soul.id, own);
  soul.outside = { left: soul.outside.left, host: body.id };
  beHoused(soul, own, battle.edition);
  soul.effects.push({ name: MAGIC_JAR, from: soul.id, level: jar.level, turns: ROUNDS_WITHOUT_END });
  return beats;
}

/**
 * Has a soul leave the body of another, whose own is in it again, as that is by now: what it got out of there is for
 * that one to put on again. The one that has left is nowhere till it is put somewhere.
 */
export function leaveHost(battle: Battle, soul: Fighter, host: Fighter): Beat[] {
  const beats = isPossessed(soul) ? comeOutOf(battle, soul) : [];
  const own = host.unhoused ?? host.creature;
  const off = soul.outside?.doffed ? [...(soul.unworn ?? []), ...hampering(battle, soul, host)] : [];
  soul.effects = soul.effects.filter((one) => !isOfJar(one, soul.id));
  takeOutOfJar(host);
  if (battle.edition === '5.1' && soul.unhoused) giveUsesOver(soul, host, own, soul.unhoused);
  moveBody(battle, soul, host);
  if (off.length > 0) Object.assign(host, { unclad: secondsToDon(own, off), unworn: off });
  beTruly(host, asTheyGo(own, host, battle.edition), battle.edition);
  Object.assign(host, { unhoused: undefined, spent: freshTurn(), reacted: undefined });
  soul.outside = soul.outside && { left: soul.outside.left };
  return [...beats, { is: 'soul', who: host.id, does: 'back', body: soul.id }];
}

/** Puts a soul that has left the body of another back into the container, on a cell. */
export function backInJar(battle: Battle, soul: Fighter, at: number, dc: number): Beat[] {
  const left = leftBodyOf(battle, soul);
  Object.assign(soul, { hp: left?.hp ?? 1, maxHp: left?.maxHp ?? soul.maxHp, dodging: undefined, poised: undefined });
  putInJar(soul, at, soul.id, soul.creature);
  beInJar(soul, dc);
  return letGo(battle, soul);
}

/** Has one in the body of another go back into the container, the other in its own again. */
function goBack(battle: Battle, soul: Fighter): Beat[] {
  const jar = jarOf(battle, soul);
  const host = hostOf(battle, soul);
  if (!jar || !host) return [];
  const { at } = host;
  return [
    ...leaveHost(battle, soul, host),
    { is: 'soul', who: soul.id, does: 'returns', body: host.id },
    ...backInJar(battle, soul, at, jar.dc),
  ];
}

/**
 * Has a soul be in its own body again, as that is by now, dead even; what it was in ends, and what stood for its body
 * is there no more.
 */
export function goHome(battle: Battle, soul: Fighter): Beat[] {
  const left = leftBodyOf(battle, soul);
  const beats = left && isPossessed(left) ? comeOutOf(battle, left) : [];
  const ended = dropStanding(battle, ({ jar, from }) => jar === undefined || from !== soul.id);
  takeOutOfJar(soul);
  const own = soul.unhoused;
  Object.assign(soul, { outside: undefined, unhoused: undefined });
  if (!left) {
    if (own) beTruly(soul, own, battle.edition);
    return [...beats, ...ended, { is: 'soul', who: soul.id, does: 'home' }];
  }
  left.effects = left.effects.filter((one) => !isOfJar(one, soul.id));
  moveBody(battle, left, soul);
  Object.assign(left, { hp: 0, dead: true, effects: [], leftBy: undefined });
  return [
    ...beats,
    ...ended,
    { is: 'soul', who: soul.id, does: 'home', body: left.id },
    { is: 'vanish', who: left.id },
  ];
}

/** Whether the spell still holds a soul out of its body: the container whole, and nothing of it ended by magic. */
export function holdsSoul(battle: Battle, soul: Fighter): boolean {
  const left = leftBodyOf(battle, soul);
  const isOn = (one: Fighter): boolean => [...one.effects, ...(one.suspended ?? [])].some((on) => isOfJar(on, soul.id));
  if (!left || !isOn(left) || (jarOf(battle, soul)?.jar?.hp ?? 0) <= 0) return false;
  if (soul.outside?.host === undefined) return isInJar(soul);
  const host = hostOf(battle, soul);
  return host !== undefined && isInJar(host) && isOn(soul);
}

/** Whether somebody whose soul is out of its body may do one of the things it does so, as things stand. */
export function mayFlit(battle: Battle, soul: Fighter, { flits }: SmallAction): boolean {
  if (!soul.outside) return false;
  const { grid } = battle.ground;
  if (flits === 'doffs') return hostOf(battle, soul) !== undefined;
  if (flits === 'jar') {
    const host = hostOf(battle, soul);
    return host !== undefined && feetBetween(grid, soul, host) <= SOUL_FEET;
  }
  const left = leftBodyOf(battle, soul);
  return isInJar(soul) && left !== undefined && !left.dead && feetBetween(grid, soul, left) <= SOUL_FEET;
}

/**
 * Does one of the things somebody whose soul is out of its body does so: goes home, back into the container, or gets
 * out of the armour of the body it is in.
 */
export function flit(battle: Battle, soul: Fighter, action: SmallAction): Beat[] {
  if (!mayFlit(battle, soul, action)) return [];
  if (action.flits === 'body') return goHome(battle, soul);
  if (action.flits === 'jar') return goBack(battle, soul);
  const host = hostOf(battle, soul);
  if (!host || !soul.outside) return [];
  soul.outside = { ...soul.outside, doffed: true };
  beHoused(soul, host.unhoused ?? host.creature, battle.edition);
  return [{ is: 'soul', who: soul.id, does: 'doffs', body: host.id, off: hampering(battle, soul, host) }];
}

/** What the body of another has on as it goes about that hampers the one in it, or did till that one got out of it. */
function hampering({ edition }: Battle, soul: Fighter, host: Fighter): WornApart[] {
  const body = asTheyGo(host.unhoused ?? host.creature, soul, edition);
  return hamperedBy(bareOf(body), bareOf(soul.unhoused ?? body), edition);
}

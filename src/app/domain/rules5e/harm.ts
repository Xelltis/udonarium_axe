import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, homeOf, isDown, isTagged, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import { cellsOfArea, footprintOf, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { rollAgain, rollSave, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import {
  boonsOf,
  dropEffects,
  GONE,
  hasCondition,
  letGo,
  SLOWED,
  stopHolding,
  traitOf,
  vanish,
} from '@axe/domain/rules5e/conditions';
import type {
  Ability,
  BoonGiven,
  ConditionGiven,
  DamageKind,
  DamageRoll,
  EffectEnd,
  HitEffect,
  SaveAsked,
} from '@axe/domain/rules5e/rules-data';
import {
  averageOf,
  averageOfBetter,
  type DiceThrown,
  Draw,
  rollD20,
  rollDice,
  thrownOf,
} from '@axe/domain/rules5e/rules-dice';

/** So much damage of one kind. */
export interface DamagePart {
  type: DamageKind;
  amount: number;
  /** The dice it was rolled on, where it was. */
  thrown?: DiceThrown;
}

/** Where harm comes from. */
export interface HarmFrom {
  by?: string;
  name: string;
  crit?: boolean;
  /** Whether it is struck with magic, which wounds what plain steel does not. */
  magical?: boolean;
}

/** The name of the effect that lays a fallen adventurer out. */
export const FALLEN = 'fallen';

const STEEL: readonly DamageKind[] = ['bludgeoning', 'piercing', 'slashing'];

/** How a creature takes a kind of damage: as it comes, half of it, none of it, or twice it. */
export function takesAs(target: Fighter, type: DamageKind, magical: boolean): 1 | 0.5 | 0 | 2 {
  const { immune, resists, vulnerable } = target.creature;
  const plain = !magical && STEEL.includes(type);
  if (immune?.includes(type) || (plain && immune?.includes('nonmagical'))) return 0;
  if (boonsOf(target).some((boon) => boon.immune?.includes(type))) return 0;
  const weak = vulnerable?.includes(type) ?? false;
  const tough =
    resists?.includes(type) ||
    (plain && resists?.includes('nonmagical')) ||
    hasCondition(target, 'petrified') ||
    boonsOf(target).some((boon) => boon.resists?.includes(type) || boon.resistsOneOf?.[0] === type);
  if (weak && tough) return 1;
  return weak ? 2 : tough ? 0.5 : 1;
}

/** The kind of damage to deal out of several, the one the target takes worst. */
export function kindFor(target: Fighter, type: DamageRoll['type'], first: DamageKind, magical: boolean): DamageKind {
  if (type === 'same') return first;
  if (!Array.isArray(type)) return type;
  return type.reduce((best, one) => (takesAs(target, one, magical) > takesAs(target, best, magical) ? one : best));
}

/** Deals damage to a creature, and everything that follows from it. */
export function hurt(battle: Battle, target: Fighter, parts: DamagePart[], from: HarmFrom, draw: Draw): Beat[] {
  if (target.dead || target.gone) return [];
  const shown: { type: DamageKind; amount: number; as?: 'half' | 'none' | 'twice' }[] = [];
  let sum = 0;
  for (const { type, amount } of parts) {
    const as = takesAs(target, type, from.magical ?? false);
    const dealt = Math.floor(amount * as);
    sum += dealt;
    const note = as === 0.5 ? 'half' : as === 0 ? 'none' : as === 2 ? 'twice' : undefined;
    shown.push({ type, amount: dealt, ...(note ? { as: note } : {}) });
    if (dealt > 0) (target.hurtBy ??= []).push(type);
  }
  const soaked = Math.min(target.tempHp, sum);
  target.tempHp -= soaked;
  const worn = Math.min(target.form?.hp ?? 0, sum - soaked);
  if (target.form?.hp !== undefined) target.form.hp -= worn;
  const dealt = sum - soaked - worn;
  const wasDown = isDown(target);
  const over = dealt - target.hp;
  const ward = !wasDown && dealt > 0 && over >= 0 ? target.effects.find((one) => one.boon?.wardsDeath) : undefined;
  target.hp = ward ? 1 : Math.max(0, target.hp - dealt);
  const beats: Beat[] = [
    {
      is: 'hurt',
      who: target.id,
      ...(from.by ? { by: from.by } : {}),
      name: from.name,
      amount: sum,
      parts: shown,
      hp: target.hp,
      tempHp: target.tempHp,
      ...thrownOf(...parts.map(({ thrown }) => thrown)),
    },
  ];
  if (sum <= 0) return beats;
  if (ward) beats.push(...dropEffects(target, (one) => one === ward));
  target.spent.struck = true;
  if (target.form?.hp !== undefined && target.form.hp <= 0)
    beats.push(...dropEffects(target, (one) => one.shapes === true));
  beats.push(...dropEffects(target, (one) => one.until === 'hurt'));
  const harmer = fighterOf(battle, from.by ?? '');
  if (harmer) {
    beats.push(
      ...dropEffects(target, (one) => one.until === 'harmed' && fighterOf(battle, one.from)?.side === harmer.side)
    );
  }
  if (wasDown) return [...beats, ...failDying(battle, target, from.crit ? 2 : 1, over >= target.maxHp)];
  if (target.hp <= 0) {
    return [...beats, ...fedBy(battle, target, from), ...fall(battle, target, over, shown, from, draw)];
  }
  beats.push(...shakeSway(battle, target, draw));
  if (target.holding) {
    const dc = Math.min(30, Math.max(10, Math.floor(sum / 2)));
    const save = rollSave(battle, target, 'con', dc, { name: target.holding }, draw);
    beats.push(save.beat);
    if (!save.made) beats.push(...stopHolding(battle, target));
  }
  return beats;
}

/** The temporary hit points one gains for bringing a foe down, where its calling gives it any. */
function fedBy(battle: Battle, target: Fighter, { by }: HarmFrom): Beat[] {
  const winner = battle.fighters.find((one) => one.id === by);
  const amount = winner && winner.side !== target.side ? (traitOf(winner, 'feedsOnKill')?.heals ?? 0) : 0;
  if (!winner || winner.dead || amount <= winner.tempHp) return [];
  winner.tempHp = amount;
  return [{ is: 'shielded', who: winner.id, amount, tempHp: amount }];
}

function fall(battle: Battle, target: Fighter, over: number, parts: DamagePart[], from: HarmFrom, draw: Draw): Beat[] {
  if (traitOf(target, 'undeadFortitude') && !from.crit && !parts.some((part) => part.type === 'radiant')) {
    const sum = parts.reduce((all, part) => all + part.amount, 0);
    const save = rollSave(battle, target, 'con', 5 + sum, { name: 'Undead Fortitude' }, draw);
    if (save.made) {
      target.hp = 1;
      return [save.beat, { is: 'heal', who: target.id, name: 'Undead Fortitude', amount: 1, hp: 1 }];
    }
    return [save.beat, ...die(battle, target, draw)];
  }
  if (homeOf(target) === 'foes' || target.called || over >= target.maxHp) return die(battle, target, draw);
  const beats: Beat[] = [{ is: 'down', who: target.id }];
  target.saved = 0;
  target.failed = 0;
  target.steady = undefined;
  target.hidden = undefined;
  target.effects.push({ name: FALLEN, from: target.id, condition: 'unconscious' });
  if (!hasCondition(target, 'prone')) target.effects.push({ name: 'prone', from: target.id, condition: 'prone' });
  return [...beats, ...stopHolding(battle, target), ...letGo(battle, target)];
}

function failDying(battle: Battle, target: Fighter, times: number, outright: boolean): Beat[] {
  target.steady = undefined;
  target.failed = (target.failed ?? 0) + times;
  const failed = Math.min(3, target.failed);
  const beats: Beat[] = [{ is: 'deathSave', who: target.id, face: 0, saved: target.saved ?? 0, failed }];
  if (failed < 3 && !outright) return beats;
  target.dead = true;
  return [...beats, { is: 'dead', who: target.id }];
}

/** Kills a creature outright, with whatever its death sets off. */
export function die(battle: Battle, target: Fighter, draw: Draw): Beat[] {
  if (target.dead) return [];
  if (target.hp > 0 && target.effects.some((one) => one.boon?.wardsDeath)) {
    return dropEffects(target, (one) => one.boon?.wardsDeath === true);
  }
  if (target.called) return [...vanish(target), ...stopHolding(battle, target), ...letGo(battle, target)];
  target.hp = 0;
  target.dead = true;
  const beats: Beat[] = [{ is: 'dead', who: target.id }, ...stopHolding(battle, target), ...letGo(battle, target)];
  for (const other of battle.fighters) {
    beats.push(...dropEffects(other, (one) => one.from === target.id && one.condition === 'frightened'));
  }
  const burst = traitOf(target, 'deathBurst');
  if (!burst?.area || !burst.fail || !burst.save) return beats;
  const cells = new Set(cellsOfArea(battle.ground, burst.area, target, target.at));
  const caught = battle.fighters.filter(
    (one) => one.id !== target.id && isUp(one) && footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell))
  );
  beats.push({
    is: 'use',
    who: target.id,
    name: burst.name,
    as: 'trait',
    targets: caught.map((one) => one.id),
    cells: [...cells],
    area: burst.area,
    types: kindsOf(burst.fail),
  });
  const asked: SaveAsked = { save: burst.save, dc: burst.dc, fail: burst.fail, half: burst.half };
  beats.push(...askSaves(battle, target, caught, asked, { name: burst.name }, draw));
  return beats;
}

/** The kinds of damage an effect deals. */
export function kindsOf(effect: HitEffect | undefined): DamageKind[] {
  const found = new Set<DamageKind>();
  for (const { type } of effect?.damage ?? []) {
    if (type === 'same') continue;
    if (Array.isArray(type)) found.add(type[0]);
    else found.add(type);
  }
  return [...found];
}

/**
 * Gives the shape a creature is in hit points back, by the older rules, under which the shape is what is
 * healed while it lasts; answers how many of those given went to it, which is all of them.
 */
function mendShape(battle: Battle, { form }: Fighter, amount: number): number {
  if (battle.edition !== '5.1' || form?.hp === undefined || form.maxHp === undefined) return 0;
  form.hp = Math.min(form.maxHp, form.hp + amount);
  return amount;
}

/** Gives a creature hit points back, up to all it has, and puts one who is down back up. */
export function heal(
  battle: Battle,
  target: Fighter,
  amount: number,
  name: string,
  by?: string,
  thrown?: DiceThrown
): Beat[] {
  if (target.dead || target.gone || amount <= 0) return [];
  const wasDown = target.hp <= 0;
  const before = target.hp;
  const mended = mendShape(battle, target, amount);
  target.hp = Math.min(target.maxHp, target.hp + amount - mended);
  const beats: Beat[] = [
    {
      is: 'heal',
      who: target.id,
      ...(by ? { by } : {}),
      name,
      amount: target.hp - before + mended,
      hp: target.hp,
      ...thrownOf(thrown),
    },
  ];
  if (!wasDown) return beats;
  target.saved = undefined;
  target.failed = undefined;
  target.steady = undefined;
  return [...beats, { is: 'up', who: target.id }, ...dropEffects(target, (one) => one.name === FALLEN)];
}

/** Where an effect comes from, and how it is shaken off. */
export interface EffectFrom {
  name: string;
  by: string;
  save?: { ability: Ability; dc: number };
  /** Turns a spell lasts, and whether it is held by concentrating. */
  turns?: number;
  held?: boolean;
}

function lastingOf(battle: Battle, until: EffectEnd | undefined, from: EffectFrom, target: Fighter): Partial<EffectOn> {
  const held = from.held ? { held: true } : {};
  switch (until) {
    case 'minute':
      return { until, turns: 10, fresh: battle.turn === from.by, ...held };
    case 'hour':
      return { until, turns: 600, fresh: battle.turn === from.by, ...held };
    case 'spell':
      return { until, turns: from.turns ?? 10, fresh: battle.turn === from.by, ...held };
    case 'sourceStart':
      return { until };
    case 'sourceEnd':
      return { until, fresh: battle.turn === from.by };
    case 'targetEnd':
      return { until, fresh: battle.turn === target.id };
    case 'targetStart':
      return { until };
    case 'hurt':
    case 'harmed':
      return { until, turns: from.turns ?? 10, fresh: battle.turn === from.by, ...held };
    default:
      return { ...(until ? { until } : {}), ...held };
  }
}

/** Whether a creature cannot be brought under a condition. */
export function isProofAgainst(battle: Battle, target: Fighter, condition: ConditionGiven['is'], by: string): boolean {
  if (target.creature.conditionImmune?.includes(condition)) return true;
  if (boonsOf(target).some((boon) => boon.proofAgainst?.some((one) => one === condition))) return true;
  if (condition !== 'charmed' && condition !== 'frightened') return false;
  const type = fighterOf(battle, by)?.creature.type;
  return type !== undefined && boonsOf(target).some((boon) => boon.wardedFrom?.includes(type));
}

/** Whether magic is kept from holding somebody still, which a spell is the magic the rules here know of. */
function isFreeOf(battle: Battle, target: Fighter, condition: ConditionGiven['is'], name: string): boolean {
  if (condition !== 'paralyzed' && condition !== 'restrained') return false;
  return traitOf(target, 'freeAction') !== undefined && battle.spellOf(name) !== undefined;
}

/** Brings a creature under a condition. */
export function bring(
  battle: Battle,
  target: Fighter,
  given: ConditionGiven,
  from: EffectFrom,
  worse?: HitEffect
): Beat[] {
  if (target.dead || target.gone || isProofAgainst(battle, target, given.is, from.by)) return [];
  if (isFreeOf(battle, target, given.is, from.name)) return [];
  const already = hasCondition(target, given.is);
  target.effects = target.effects.filter(
    (one) => !(one.name === from.name && one.condition === given.is && one.from === from.by)
  );
  const until = given.until ?? (given.is === 'prone' ? undefined : given.escape ? 'escape' : undefined);
  target.effects.push({
    name: from.name,
    from: from.by,
    condition: given.is,
    ...lastingOf(battle, until, from, target),
    ...((given.saveEnds || worse) && from.save ? { save: from.save } : {}),
    ...(given.escape ? { escape: given.escape } : {}),
    ...(given.until === 'escape' && !given.escape && from.save ? { escape: from.save.dc } : {}),
    ...(worse ? { worse } : {}),
  });
  if (already) return [];
  const beats: Beat[] = [{ is: 'condition', who: target.id, name: from.name, condition: given.is, on: true }];
  if (hasCondition(target, 'invisible') && given.is === 'invisible') return beats;
  if (['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].includes(given.is)) {
    beats.push(...stopHolding(battle, target), ...letGo(battle, target));
    target.dodging = undefined;
  }
  if (given.is === 'unconscious' && !hasCondition(target, 'prone')) {
    beats.push(...bring(battle, target, { is: 'prone' }, { name: from.name, by: from.by }));
  }
  return beats;
}

/** Lays a boon, or a bane, on a creature. */
export function grant(battle: Battle, target: Fighter, boon: BoonGiven, from: EffectFrom, draw: Draw): Beat[] {
  if (target.dead || target.gone) return [];
  const beats: Beat[] = [];
  const same = (one: EffectOn): boolean => one.name === from.name && one.boon !== undefined;
  const had = target.effects.find(same)?.boon?.hp ?? 0;
  target.effects = target.effects.filter((one) => !same(one));
  if (boon.tempHp) {
    const thrown = rollDice(boon.tempHp, draw);
    const amount = thrown.total;
    if (amount > target.tempHp) {
      target.tempHp = amount;
      beats.push({ is: 'shielded', who: target.id, amount, tempHp: amount, ...thrownOf(thrown) });
    }
  }
  const more = (boon.hp ?? 0) - had;
  target.maxHp += more;
  if (more > 0) beats.push(...heal(battle, target, more, from.name, from.by));
  const lasting = lastingOf(battle, boon.until ?? 'spell', from, target);
  target.effects.push({
    name: from.name,
    from: from.by,
    boon: { ...boon },
    ...lasting,
    ...(boon.saveEnds && from.save ? { save: from.save } : {}),
    ...(boon.actionEnds && from.save ? { shakes: from.save } : {}),
    ...(boon.sanctuary && from.save ? { dc: from.save.dc } : {}),
  });
  for (const condition of boon.conditions ?? []) {
    beats.push({ is: 'condition', who: target.id, name: from.name, condition, on: true });
  }
  if (boon.addled) target.reacted = true;
  const freed = boon.proofAgainst;
  if (freed) beats.push(...dropEffects(target, (one) => one.condition !== undefined && freed.includes(one.condition)));
  if (!boon.conditions?.length) beats.push({ is: 'boon', who: target.id, name: from.name, on: true });
  return beats;
}

/** Whether what an effect is added for holds. */
export interface EffectWhen {
  advantage?: boolean;
  charged?: boolean;
  far?: boolean;
  /** How many feet the one striking has run straight at the target. */
  run?: number;
  crit?: boolean;
  /** Whether the die of the attack came up 20. */
  twenty?: boolean;
  /** A share of the damage that is dealt, where a save took some off. */
  share?: number;
  magical?: boolean;
  /** Damage added to the first roll: what a spell adds for its caster's ability. */
  plus?: number;
  /** Whether the first roll is thrown twice and the better kept. */
  twice?: boolean;
  /** The rolls already thrown, for everybody caught by them to be dealt the same. */
  shared?: ReadonlyMap<DamageRoll, DamageThrown>;
}

type DamageThrown = ReturnType<typeof rollDice>;

function holds(battle: Battle, roll: DamageRoll, attacker: Fighter, target: Fighter, when: EffectWhen): boolean {
  if (roll.vs && !roll.vs.includes(target.creature.type)) return false;
  if (roll.not?.includes(target.creature.type)) return false;
  const key = roll.when ?? roll.instead;
  switch (key) {
    case undefined:
      return true;
    case 'advantage':
      return when.advantage ?? false;
    case 'bloodied':
      return attacker.hp * 2 <= attacker.maxHp;
    case 'hurt':
      return target.hp < target.maxHp;
    case 'charge':
      return when.charged ?? false;
    case 'grappled':
      return target.effects.some((one) => one.condition === 'grappled' && one.from === attacker.id);
    case 'twoHands':
      return false;
    case 'range':
      return when.far ?? false;
    case 'twenty':
      return when.twenty ?? false;
  }
}

/** The rolls of an effect that are made, the ones that take another's place put there. */
export function rollsOf(
  battle: Battle,
  effect: HitEffect,
  attacker: Fighter,
  target: Fighter,
  when: EffectWhen
): DamageRoll[] {
  const rolls: DamageRoll[] = [];
  for (const roll of effect.damage ?? []) {
    if (!holds(battle, roll, attacker, target, when)) continue;
    if (roll.instead) rolls.splice(0, 1, roll);
    else rolls.push(roll);
  }
  if (effect.charged && (when.run ?? 0) >= effect.charged.moved) rolls.push(...(effect.charged.damage ?? []));
  return rolls;
}

/** What an effect deals on the average to a target, with everything it takes less or more of. */
export function averageHarm(
  battle: Battle,
  effect: HitEffect,
  attacker: Fighter,
  target: Fighter,
  when: EffectWhen
): number {
  const rolls = rollsOf(battle, effect, attacker, target, when);
  const first = firstKind(rolls);
  let sum = 0;
  rolls.forEach((roll, at) => {
    const type = kindFor(target, roll.type, first, when.magical ?? false);
    const averageEach = at === 0 && when.twice ? averageOfBetter : averageOf;
    const average =
      averageEach(roll.dice, when.crit && roll.when !== 'twenty' ? 2 : 1) + (at === 0 ? (when.plus ?? 0) : 0);
    sum += average * takesAs(target, type, when.magical ?? false);
  });
  return sum;
}

function firstKind(rolls: DamageRoll[]): DamageKind {
  const type = rolls[0]?.type;
  if (Array.isArray(type)) return type[0];
  return type === undefined || type === 'same' ? 'bludgeoning' : type;
}

/** A roll of an effect thrown: twice the dice of it for a telling blow, or all of it twice for the better. */
function thrownFor({ dice }: DamageRoll, crit: boolean, twice: boolean, draw: Draw): DamageThrown {
  const once = rollDice(dice, draw, crit ? 2 : 1);
  if (!twice) return once;
  const again = rollDice(dice, draw, crit ? 2 : 1);
  return again.total > once.total ? again : once;
}

/** Deals an effect to a creature: its damage, its conditions, and everything else it brings. */
export function inflict(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  effect: HitEffect,
  from: EffectFrom,
  when: EffectWhen,
  draw: Draw,
  worse?: HitEffect
): Beat[] {
  const beats: Beat[] = [];
  const rolls = rollsOf(battle, effect, attacker, target, when);
  const first = firstKind(rolls);
  const parts: DamagePart[] = rolls.map((roll, at) => {
    const doubled = when.crit === true && roll.when !== 'twenty';
    const thrown = when.shared?.get(roll) ?? thrownFor(roll, doubled, at === 0 && when.twice === true, draw);
    const plus = at === 0 ? (when.plus ?? 0) : 0;
    return {
      type: kindFor(target, roll.type, first, when.magical ?? false),
      amount: Math.floor((thrown.total + plus) * (when.share ?? 1)),
      thrown: plus === 0 ? thrown : { ...thrown, plus: thrown.plus + plus },
    };
  });
  if (parts.length > 0) {
    const before = target.hp + target.tempHp;
    beats.push(...hurt(battle, target, parts, { by: attacker.id, name: from.name, ...when }, draw));
    const taken = before - target.hp - target.tempHp;
    if (effect.maxHpDown && taken > 0 && !target.dead) {
      const lost = Math.min(taken, target.maxHp - 1);
      target.maxHp -= lost;
      target.maxHpLost = (target.maxHpLost ?? 0) + lost;
    }
    if (effect.drain && taken > 0) beats.push(...heal(battle, attacker, taken, from.name, attacker.id));
    if (effect.killsAtMost && !target.dead && target.hp <= effect.killsAtMost) beats.push(...die(battle, target, draw));
  }
  if (target.dead || target.hp <= 0) return beats;
  if (isKilledOutright(effect, target)) return [...beats, ...die(battle, target, draw)];
  const given = [...(effect.conditions ?? [])];
  if (effect.charged && (when.run ?? 0) >= effect.charged.moved) given.push(...(effect.charged.conditions ?? []));
  for (const one of given) beats.push(...bring(battle, target, one, from, worse));
  if (effect.unholds) beats.push(...stopHolding(battle, target));
  const push = effect.push ?? (effect.charged && (when.run ?? 0) >= effect.charged.moved ? effect.charged.push : 0);
  if (push) beats.push(...shove(battle, attacker, target, push));
  if (effect.slowed) {
    target.effects = target.effects.filter((one) => one.name !== SLOWED);
    target.effects.push({ name: SLOWED, from: attacker.id, ...lastingOf(battle, 'sourceStart', from, target) });
  }
  if (effect.gives) beats.push(...grant(battle, target, effect.gives, from, draw));
  if (effect.later) {
    target.effects.push({
      name: from.name,
      from: from.by,
      later: effect.later.damage,
      ...lastingOf(battle, effect.later.until, from, target),
    });
  }
  if (effect.sways) beats.push(...sway(battle, attacker, target, from));
  if (effect.gone) {
    target.gone = true;
    target.effects.push({
      name: GONE,
      from: from.by,
      ...(effect.wayOut ? { wayOut: { ...effect.wayOut, name: from.name } } : {}),
      ...lastingOf(battle, 'spell', from, target),
    });
    beats.push({ is: 'gone', who: target.id });
  }
  if (effect.loses && battle.turn !== target.id) {
    target.effects.push({
      name: effect.loses === 'turn' ? LOSES_TURN : LOSES_ACTION,
      from: from.by,
      until: 'targetEnd',
    });
  }
  return beats;
}

/** Charms a creature into fighting for the side of another, where it is not of it and can be charmed. */
function sway(battle: Battle, source: Fighter, target: Fighter, from: EffectFrom): Beat[] {
  if (target.home !== undefined || target.side === source.side) return [];
  if (isProofAgainst(battle, target, 'charmed', source.id)) return [];
  target.effects.push({
    name: from.name,
    from: from.by,
    condition: 'charmed',
    sways: true,
    onHurt: from.save,
    ...lastingOf(battle, 'spell', from, target),
  });
  target.home = target.side;
  target.side = source.side;
  return [
    { is: 'condition', who: target.id, name: from.name, condition: 'charmed', on: true },
    { is: 'sway', who: target.id, by: source.id, on: true },
  ];
}

/** The save one whose will was taken rolls again as it is hurt, which gives it its will back where it is made. */
function shakeSway(battle: Battle, target: Fighter, draw: Draw): Beat[] {
  const on = target.effects.find((one) => one.sways && one.onHurt);
  if (!on?.onHurt) return [];
  const against = { name: on.name, spell: battle.spellOf(on.name) !== undefined, brings: ['charmed' as const] };
  const save = rollSave(battle, target, on.onHurt.ability, on.onHurt.dc, against, draw);
  return [save.beat, ...(save.made ? dropEffects(target, (one) => one === on) : [])];
}

/** Whether an effect is the end of a creature for being no harder to beat than it is. */
export function isKilledOutright({ killsOfChallenge }: HitEffect, { creature }: Fighter): boolean {
  return killsOfChallenge !== undefined && creature.cr <= killsOfChallenge;
}

/** The names of the effects that take a turn, or the action of one, away. */
export const LOSES_TURN = 'loses turn';
export const LOSES_ACTION = 'loses action';

/** Moves a creature straight away from another, or toward it, until something is in the way. */
export function shove(battle: Battle, from: Fighter, target: Fighter, feet: number): Beat[] {
  const { grid } = battle.ground;
  const taken = new Set(othersAbout(battle, target).flatMap((other) => footprintOf(grid, other)));
  const midOf = (one: Fighter, at: number): { x: number; y: number } => ({
    x: (at % grid.cols) + one.span / 2,
    y: Math.floor(at / grid.cols) + one.span / 2,
  });
  const source = midOf(from, from.at);
  const way = [target.at];
  for (let left = Math.abs(feet); left >= 5; left -= 5) {
    const here = midOf(target, target.at);
    const dx = here.x - source.x;
    const dy = here.y - source.y;
    const far = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    const stepX = Math.round(dx / far) * Math.sign(feet);
    const stepY = Math.round(dy / far) * Math.sign(feet);
    const col = (target.at % grid.cols) + stepX;
    const row = Math.floor(target.at / grid.cols) + stepY;
    if ((stepX === 0 && stepY === 0) || col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = row * grid.cols + col;
    const spot = { at: next, span: target.span };
    if (footprintOf(grid, spot).length < target.span ** 2) break;
    if (
      footprintOf(grid, spot).some(
        (cell) => taken.has(cell) || groundIs(battle.ground, cell, GROUND.solid | GROUND.gap)
      )
    )
      break;
    target.at = next;
    way.push(next);
  }
  if (way.length === 1) return [];
  return [{ is: 'walk', who: target.id, way, feet: 0, how: 'pushed' }, ...letGoAll(battle)];
}

function letGoAll(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => (one.dead || one.gone ? [] : letGo(battle, one)));
}

/** What a save is asked by. */
export interface AskedBy extends Partial<EffectFrom> {
  name: string;
  spell?: boolean;
  eased?: boolean;
  plus?: number;
  dc?: number;
}

/** What a save is rolled against: what asks for it, and what failing it brings. */
export function againstOf(
  { fail, worse, harderOn }: Pick<SaveAsked, 'fail' | 'worse' | 'harderOn'>,
  { name, spell, eased }: Pick<AskedBy, 'name' | 'spell' | 'eased'>
): SaveAgainst {
  const brings = [...(fail?.conditions ?? []), ...(worse?.conditions ?? [])].map(({ is }) => is);
  return { name, spell, eased, brings, deals: kindsOf(fail), ...(harderOn ? { harderOn } : {}) };
}

/** Asks every one of some creatures for a save, and deals each what it comes to. */
export function askSaves(
  battle: Battle,
  source: Fighter,
  targets: Fighter[],
  asked: SaveAsked,
  from: AskedBy,
  draw: Draw
): Beat[] {
  const beats: Beat[] = [];
  const dc = asked.dc ?? from.dc ?? 10;
  const effectFrom: EffectFrom = {
    name: from.name,
    by: source.id,
    save: { ability: asked.save, dc },
    turns: from.turns,
    held: from.held,
  };
  const shared = new Map<DamageRoll, DamageThrown>();
  for (const roll of asked.fail?.damage ?? []) shared.set(roll, rollDice(roll.dice, draw));
  for (const target of targets) {
    if (target.dead || target.gone) continue;
    const against = { ...againstOf(asked, from), grave: isGrave(target, asked) };
    const save = rollSave(battle, target, asked.save, dc, against, draw);
    beats.push(save.beat);
    const spry = asked.save === 'dex' && asked.half === true && traitOf(target, 'evasion') !== undefined;
    if (!save.made) {
      const atOnce = asked.worse && asked.worseBy !== undefined && save.by >= asked.worseBy;
      const effect = atOnce && asked.worse ? mergeOf(asked.fail ?? {}, asked.worse) : (asked.fail ?? {});
      const later = asked.worse && asked.worseBy === undefined ? asked.worse : undefined;
      const when = { magical: true, plus: from.plus, shared, ...(spry ? { share: 0.5 } : {}) };
      beats.push(...inflict(battle, source, target, effect, effectFrom, when, draw, later));
      beats.push(...keepShape(battle, target, asked, effectFrom));
    } else if (asked.half && !spry) {
      const when = { magical: true, plus: from.plus, shared, share: 0.5 };
      beats.push(...inflict(battle, source, target, { damage: asked.fail?.damage }, effectFrom, when, draw));
    }
    if (save.made && asked.made) {
      beats.push(...inflict(battle, source, target, asked.made, effectFrom, { magical: true }, draw));
    }
    if (asked.both && !target.dead && target.hp > 0) {
      beats.push(...inflict(battle, source, target, asked.both, effectFrom, { magical: true }, draw));
    }
  }
  return beats;
}

/**
 * Turns one who failed a save that keeps shapes back into its own shape, where it is one of those it keeps, and
 * keeps it in that while it is in the area of what asked it.
 */
function keepShape(battle: Battle, target: Fighter, { keepsShape }: SaveAsked, from: EffectFrom): Beat[] {
  if (!keepsShape || (keepsShape === 'shifted' ? !target.form : !isTagged(target, keepsShape))) return [];
  const beats = dropEffects(target, (one) => one.shapes === true);
  if (!target.effects.some((one) => one.keepsShape && one.name === from.name && one.from === from.by)) {
    target.effects.push({
      name: from.name,
      from: from.by,
      keepsShape: true,
      ...lastingOf(battle, 'leaves', from, target),
    });
  }
  return beats;
}

function mergeOf(fail: HitEffect, worse: HitEffect): HitEffect {
  return {
    ...fail,
    ...worse,
    damage: [...(fail.damage ?? []), ...(worse.damage ?? [])],
    conditions: [...(fail.conditions ?? []), ...(worse.conditions ?? [])],
  };
}

function isGrave(target: Fighter, asked: SaveAsked): boolean {
  const crippling = [...(asked.fail?.conditions ?? []), ...(asked.worse?.conditions ?? [])].some((one) =>
    ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious', 'restrained', 'charmed'].includes(one.is)
  );
  if (crippling || asked.fail?.gone) return true;
  const harm = (asked.fail?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
  return harm >= target.hp * 0.25;
}

/** A death save, rolled at the start of the turn of one who is down. */
export function saveAgainstDeath(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!isDown(fighter) || fighter.steady || homeOf(fighter) !== 'party') return [];
  const closer = traitOf(fighter, 'woundCloser');
  if (closer && battle.edition === '5.1') {
    fighter.steady = true;
    return [{ is: 'steady', who: fighter.id }];
  }
  const mode = battle.edition === '5.2.1' && traitOf(fighter, 'survivor') ? 'advantage' : 'plain';
  const thrown = rollAgain(fighter, mode, rollD20(mode, draw), draw, 10);
  const { again } = thrown;
  const face = closer ? Math.max(10, thrown.face) : thrown.face;
  const rolled = { is: 'deathSave' as const, who: fighter.id, face, ...(again ? { again } : {}) };
  if (face === 20) {
    return [{ ...rolled, saved: fighter.saved ?? 0, failed: fighter.failed ?? 0 }, ...heal(battle, fighter, 1, FALLEN)];
  }
  if (face >= 10) fighter.saved = (fighter.saved ?? 0) + 1;
  else fighter.failed = (fighter.failed ?? 0) + (face === 1 ? 2 : 1);
  const beats: Beat[] = [
    { ...rolled, saved: Math.min(3, fighter.saved ?? 0), failed: Math.min(3, fighter.failed ?? 0) },
  ];
  if ((fighter.failed ?? 0) >= 3) {
    fighter.dead = true;
    beats.push({ is: 'dead', who: fighter.id });
  } else if ((fighter.saved ?? 0) >= 3) {
    fighter.steady = true;
    beats.push({ is: 'steady', who: fighter.id });
  }
  return beats;
}

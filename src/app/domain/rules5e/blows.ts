import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, groundFilledBy, isDown, isUp } from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  coverBetween,
  feetBetween,
  type Footing,
  footprintOf,
  hasLine,
  hasRoom,
} from '@axe/domain/rules5e/battle-ground';
import {
  BlowRange,
  castingAbilityOf,
  countsNow,
  hasFriendBeside,
  modeOfBlow,
  rangeOfBlow,
  rollAgain,
  rollAttack,
  rollSave,
} from '@axe/domain/rules5e/battle-rolls';
import { ridersOf, withRiders } from '@axe/domain/rules5e/blow-riders';
import {
  armourOf,
  boonsOf,
  canAct,
  canSee,
  dropEffects,
  hasBoon,
  isHelplessToBlows,
  stopHolding,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { askSaves, die, grant, heal, hurt, inflict, isProofAgainst, kindsOf, takesAs } from '@axe/domain/rules5e/harm';
import type {
  ActionStep,
  AttackAction,
  CreatureAction,
  DamageRoll,
  EffectArea,
  HitEffect,
  SaveAsked,
  Spell,
  SpellKnown,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { CREATURE_SIZES, modifierOf } from '@axe/domain/rules5e/rules-data';
import {
  diceOf,
  diceText,
  Draw,
  highestOf,
  moreDice,
  rollD20,
  rollDice,
  rollDie,
  type RollMode,
} from '@axe/domain/rules5e/rules-dice';
import { formFor, shapeInto } from '@axe/domain/rules5e/shapes';
import { burn, isFiery } from '@axe/domain/rules5e/snares';
import { callUp } from '@axe/domain/rules5e/summons';

/** What somebody can do, out of everything written for it. */
export interface Use {
  as: 'action' | 'bonus' | 'reaction' | 'legendary';
  action: CreatureAction;
  /** The spell cast by it, with what its caster adds. */
  cast?: SpellCast;
  /** Whether it is one of the blows of an attack already begun. */
  pending?: boolean;
  /** The blows it comes to, for an attack of several that may be struck two ways. */
  steps?: ActionStep[];
  /** The spell still in the air it strikes with. */
  standing?: StandingSpell;
}

/** A spell as one caster casts it. */
export interface SpellCast {
  spell: Spell;
  known: SpellKnown;
  /** The level it is cast at. */
  level: number;
  /** The level of slot it takes, where it takes one. */
  slot?: number;
  /** The way of the spell's it is cast, where the spell has several; `spell` is then the spell that way. */
  way?: string;
  dc: number;
  bonus: number;
  /** The caster's modifier, for what adds it. */
  plus: number;
}

/** What a use is turned on. */
export interface Aim {
  targets?: string[];
  /** The cell an area is put at or turned toward, or a step is taken to. */
  at?: number;
}

/** How hard a spell of a creature is to resist, and what it adds to hit: what is written, or what its score gives. */
export function castingOf(fighter: Fighter, action: SpellsAction): { dc: number; bonus: number; plus: number } {
  const { scores, saves, cr } = fighter.creature;
  const main = [
    action,
    ...((fighter.creature.actions ?? []).filter((one) => one.kind === 'spells') as SpellsAction[]),
    ...(fighter.creature.traits ?? []).filter((one) => one.kind === 'spells'),
  ].find((one) => one.ability !== undefined);
  const at = main?.ability ? ['str', 'dex', 'con', 'int', 'wis', 'cha'].indexOf(main.ability) : -1;
  const plus = at >= 0 ? modifierOf(scores[at]) : Math.max(...scores.slice(3).map(modifierOf));
  const skill = 2 + Math.floor(Math.max(0, Math.ceil(cr) - 1) / 4);
  const best = Math.max(...saves.slice(3), plus + skill);
  return { dc: action.dc ?? main?.dc ?? 8 + best, bonus: action.bonus ?? main?.bonus ?? best, plus };
}

/** An attack made by a creature on another, with all that comes of it. */
export function strike(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  draw: Draw,
  more: {
    magical?: boolean;
    plus?: number;
    from?: { held?: boolean; turns?: number; dc?: number };
    drain?: boolean;
    /** Whether a miss deals half of the damage all the same. */
    grazes?: boolean;
    /** Whether it is the attack of a cantrip. */
    cantrip?: boolean;
    /** Whether it is the attack of a spell. */
    spell?: boolean;
  } = {}
): Beat[] {
  if (target.dead || target.gone || attacker.dead) return [];
  const feet = feetBetween(battle.ground.grid, attacker, target);
  const range = rangeOfBlow(action, feet) ?? { far: action.to === 'ranged', long: false };
  const beats: Beat[] = [];
  const ward = target.effects.find((one) => one.boon?.sanctuary);
  if (ward) {
    const save = rollSave(battle, attacker, 'wis', ward.dc ?? 12, { name: ward.name, spell: true }, draw);
    beats.push(save.beat);
    if (!save.made) return beats;
  }
  if (traitOf(attacker, 'reckless') && !range.far && battle.turn === attacker.id) attacker.spent.reckless = true;
  const turned = more.spell && traitOf(target, 'spellWard') ? { worse: 1 } : {};
  const mode = modeOfBlow(battle, attacker, target, range, turned);
  const cover = coverBetween(battle.ground, attacker, target);
  const ac = armourOf(target) + cover + (range.far ? (traitOf(target, 'missileWard')?.bonus ?? 0) : 0);
  const keen = traitOf(attacker, 'sharpCrit');
  const critFrom = keen ? (keen.crit ?? 19) : 20;
  const rolled = rollAttack(attacker, action.bonus, ac, mode, critFrom, draw);
  let { hit } = rolled;
  const crit = hit && !traitOf(target, 'critProof') && (rolled.crit || (feet <= 5 && isHelplessToBlows(target)));
  attacker.hidden = undefined;
  const answer = hit && !rolled.crit ? turnAside(battle, attacker, target, rolled.roll.total - ac, range, draw) : null;
  if (answer?.turned) hit = false;
  beats.push({
    is: 'attack',
    who: attacker.id,
    target: target.id,
    name: action.name,
    roll: rolled.roll,
    ac: ac + (answer?.more ?? 0),
    hit,
    crit: crit && hit,
    far: range.far,
    types: kindsOf(action.hit),
  });
  if (answer) beats.push(...answer.beats);
  beats.push(...spendOnce(battle, attacker, target));
  beats.push(...dropEffects(attacker, (one) => one.boon?.endsOnAct === true || one.boon?.sanctuary === true));
  if (!hit) {
    if (!more.grazes) return beats;
    const half = { magical: true, share: 0.5, far: range.far };
    const from = { name: action.name, by: attacker.id };
    return [...beats, ...inflict(battle, attacker, target, plainOf(action.hit) ?? {}, from, half, draw)];
  }
  if (action.paidOnHit) {
    const key = action.pool ?? action.name;
    attacker.used[key] = (attacker.used[key] ?? 0) + 1;
  }
  if (hitsImage(target, draw)) return [...beats, { is: 'boon', who: target.id, name: 'mirror-image', on: false }];
  const spared = action.spares?.some((kind) => isOfKind(target, kind)) ?? false;
  const small = fits(target, action.maxSize);
  const magical = more.magical === true || isMagical(attacker, action);
  const riders = ridersOf(battle, attacker, target, action, { far: range.far, spell: more.magical === true });
  const effect = withRiders(
    withDivine(
      battle,
      attacker,
      withSneak(battle, attacker, target, withCharge(attacker, action, small ? action.hit : plainOf(action.hit)), mode),
      !more.magical || (battle.edition === '5.2.1' && more.cantrip === true)
    ),
    riders
  );
  const weapon = boonsOf(attacker).reduce((sum, boon) => sum + (boon.weapon ?? 0), 0);
  const dodged = crit ? false : dodgesHalf(battle, attacker, target);
  if (dodged) beats.push({ is: 'use', who: target.id, name: 'Uncanny Dodge', as: 'reaction', targets: [attacker.id] });
  const share = (hasBoon(attacker, 'weak') ? 0.5 : 1) * (dodged ? 0.5 : 1);
  const from = {
    name: action.name,
    by: attacker.id,
    held: more.from?.held,
    turns: more.from?.turns,
    ...(more.from?.dc ? { save: { ability: 'con' as const, dc: more.from.dc } } : {}),
  };
  if (target.hp * 2 <= target.maxHp) attacker.spent.blooded = true;
  const twice = throwsTwice(attacker, more.magical === true);
  if (twice) attacker.spent.savaged = true;
  const before = target.hp + target.tempHp;
  const trample = chargeSaveOf(attacker, action);
  beats.push(
    ...inflict(
      battle,
      attacker,
      target,
      effect,
      from,
      {
        advantage: mode === 'advantage',
        far: range.far,
        run: attacker.spent.run,
        crit,
        twenty: rolled.twenty,
        magical,
        plus: (more.plus ?? 0) + weapon,
        twice,
        ...(share < 1 ? { share } : {}),
      },
      draw
    )
  );
  if (more.drain) {
    beats.push(
      ...heal(battle, attacker, Math.floor((before - target.hp - target.tempHp) / 2), action.name, attacker.id)
    );
  }
  beats.push(...dropEffects(attacker, (one) => riders.spent.includes(one)));
  attacker.spent.run = undefined;
  if (trample && isUp(target)) {
    beats.push(...askSaves(battle, attacker, [target], trample, { name: action.name }, draw));
  }
  const then = action.then;
  if (then && !spared && isAskedOf(target, then)) {
    beats.push(...askSaves(battle, attacker, [target], then, { name: action.name }, draw));
  }
  if (rolled.twenty && action.onTwenty) {
    beats.push(...atTwenty(battle, attacker, target, action, before - target.hp - target.tempHp, draw));
  }
  if (!range.far) beats.push(...burnToucher(battle, attacker, target, draw));
  return beats;
}

/** Whether a save that follows a blow is asked of whoever it hit. */
function isAskedOf(target: Fighter, then: SaveAsked): boolean {
  if (!isUp(target) || !takesHoldOf(target, then)) return false;
  return then.atMostHp === undefined || target.hp <= then.atMostHp;
}

/**
 * Whether somebody is of those an effect takes hold of at all: of its kinds where it names any, none of those
 * it spares, and no larger than the largest it holds.
 */
export function takesHoldOf(target: Fighter, asked: Pick<SaveAsked, 'only' | 'spares' | 'maxSize'>): boolean {
  if (!fits(target, asked.maxSize) || spares(target, asked.spares)) return false;
  return !asked.only || asked.only.some((kind) => isOfKind(target, kind));
}

/** The kinds of creature with no head to lose. */
const HEADLESS: readonly string[] = ['ooze', 'plant', 'elemental'];

/**
 * What a 20 on the die does with a weapon that does more for it: a save asked, temporary hit points for
 * whoever struck by what the blow dealt, or a head off. One with legendary actions or resistance, one with
 * no head, and one no blade cuts keeps its head and is dealt more instead.
 */
function atTwenty(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  dealt: number,
  draw: Draw
): Beat[] {
  const { then, beheads, feeds } = action.onTwenty ?? {};
  const beats: Beat[] = [];
  const from = { name: action.name, by: attacker.id };
  if (feeds && dealt > 0 && !feeds.not.includes(target.creature.type)) {
    attacker.tempHp = Math.max(attacker.tempHp, feeds.tempHp);
  }
  if (then && isAskedOf(target, then)) beats.push(...askSaves(battle, attacker, [target], then, from, draw));
  if (!beheads || target.dead || target.gone) return beats;
  const { creature } = target;
  const keeps =
    (creature.legendary?.length ?? 0) > 0 ||
    traitOf(target, 'legendaryResistance') !== undefined ||
    creature.swarm === true ||
    HEADLESS.includes(creature.type) ||
    takesAs(target, 'slashing', true) === 0;
  if (!keeps) return [...beats, ...die(battle, target, draw)];
  return [...beats, ...inflict(battle, attacker, target, { damage: [beheads] }, from, { magical: true }, draw)];
}

/** Whether a blow is struck with magic, by what it is struck with or by who strikes it. */
export function isMagical(attacker: Fighter, { magical }: AttackAction): boolean {
  return magical === true || traitOf(attacker, 'magicWeapons') !== undefined || hasBoon(attacker, 'weapon');
}

/** Whether the dice of the next blow somebody lands are thrown twice, which those of a spell never are. */
export function throwsTwice(attacker: Fighter, isSpell: boolean): boolean {
  return !isSpell && !attacker.spent.savaged && traitOf(attacker, 'savageAttacker') !== undefined;
}

/** What an attack does to somebody too big for the rest of it. */
function plainOf(hit: HitEffect | undefined): HitEffect | undefined {
  return hit?.damage ? { damage: hit.damage } : undefined;
}

function withCharge(attacker: Fighter, action: AttackAction, hit: HitEffect | undefined): HitEffect {
  const charge = traitOf(attacker, 'charge');
  if (!charge || charge.with !== action.name || (attacker.spent.run ?? 0) < (charge.moved ?? 20)) return hit ?? {};
  return { ...hit, damage: [...(hit?.damage ?? []), ...(charge.hit?.damage ?? [])] };
}

/** The save a run straight at somebody asks of them, where a trait does. */
function chargeSaveOf(attacker: Fighter, action: AttackAction): SaveAsked | undefined {
  const charge = traitOf(attacker, 'charge');
  if (!charge || charge.with !== action.name || (attacker.spent.run ?? 0) < (charge.moved ?? 20)) return undefined;
  return charge.then;
}

function withSneak(battle: Battle, attacker: Fighter, target: Fighter, hit: HitEffect, mode: RollMode): HitEffect {
  const sneak = traitOf(attacker, 'sneakAttack');
  if (!sneak?.dice || attacker.spent.sneaked || mode === 'disadvantage') return hit;
  if (mode !== 'advantage' && !hasFriendBeside(battle, attacker, target)) return hit;
  attacker.spent.sneaked = true;
  return { ...hit, damage: [...(hit.damage ?? []), { dice: sneak.dice, type: 'same' }] };
}

/** The dice of a strike blessed by a god, which a blow with a weapon, or a cantrip by the newer rules, deals once in its own turn. */
function withDivine(battle: Battle, attacker: Fighter, hit: HitEffect, may: boolean): HitEffect {
  const blessed = traitOf(attacker, 'divineStrike');
  if (!blessed?.dice || !may || attacker.spent.blessed || battle.turn !== attacker.id) return hit;
  attacker.spent.blessed = true;
  return { ...hit, damage: [...(hit.damage ?? []), { dice: blessed.dice, type: 'radiant' }] };
}

/** The kind of those who never sleep, as elves, and those nothing tires. */
export const SLEEPLESS = 'sleepless';

/** The kind of those nothing can charm, whom what works by charming leaves be. */
export const CHARMLESS = 'charmless';

/** Whether a creature is of a kind an effect does not touch, by its type or by a word in its tags. */
export function isOfKind({ creature: { type, tags, conditionImmune } }: Fighter, kind: string): boolean {
  if (kind === CHARMLESS) return conditionImmune?.includes('charmed') === true;
  if (kind === SLEEPLESS) return tags?.includes('elf') === true || conditionImmune?.includes('exhaustion') === true;
  return type === kind || tags?.includes(kind) === true;
}

function spares(target: Fighter, kinds: readonly string[] | undefined): boolean {
  return kinds?.some((kind) => isOfKind(target, kind)) ?? false;
}

function fits(target: Fighter, most: (typeof CREATURE_SIZES)[number] | undefined): boolean {
  return most === undefined || CREATURE_SIZES.indexOf(target.creature.size) <= CREATURE_SIZES.indexOf(most);
}

function spendOnce(battle: Battle, attacker: Fighter, target: Fighter): Beat[] {
  return [
    ...dropEffects(
      target,
      (one) =>
        one.boon?.once === true &&
        (one.boon.easyToHit === true || one.boon.hardToHit === true) &&
        (!one.boon.ownOnly || one.from === attacker.id) &&
        countsNow(battle, one)
    ),
    ...dropEffects(
      attacker,
      (one) =>
        one.boon?.once === true &&
        (one.boon.attacksBadly === true || one.boon.attacksWell === true || one.boon.rolls !== undefined)
    ),
  ];
}

/** Whether a blow strikes a likeness of its target instead, which goes out. */
function hitsImage(target: Fighter, draw: Draw): boolean {
  const images = target.effects.find((one) => (one.boon?.images ?? 0) > 0);
  if (!images?.boon?.images) return false;
  let caught = false;
  for (let at = 0; at < images.boon.images && !caught; at++) caught = rollDie(6, draw) >= 3;
  if (!caught) return false;
  images.boon = { ...images.boon, images: images.boon.images - 1 };
  if (images.boon.images === 0) target.effects = target.effects.filter((one) => one !== images);
  return true;
}

function burnToucher(battle: Battle, attacker: Fighter, target: Fighter, draw: Draw): Beat[] {
  if (feetBetween(battle.ground.grid, attacker, target) > 5 || attacker.dead) return [];
  const beats: Beat[] = [];
  const hide = traitOf(target, 'hurtsToucher');
  if (hide?.fail) {
    beats.push(
      ...inflict(battle, target, attacker, hide.fail, { name: hide.name, by: target.id }, { magical: true }, draw)
    );
  }
  for (const boon of boonsOf(target)) {
    if (!boon.burnsToucher) continue;
    const thrown = rollDice(boon.burnsToucher, draw);
    const type = boon.resists?.[0] === 'fire' ? 'cold' : 'fire';
    beats.push(
      ...hurt(
        battle,
        attacker,
        [{ type, amount: thrown.total, thrown }],
        { by: target.id, name: 'fire-shield', magical: true },
        draw
      )
    );
  }
  return beats;
}

function dodgesHalf(battle: Battle, attacker: Fighter, target: Fighter): boolean {
  if (!traitOf(target, 'uncannyDodge') || target.reacted || !canAct(target) || !canSee(battle, target, attacker)) {
    return false;
  }
  target.reacted = true;
  return true;
}

/** A reaction that turns a hit into a miss, where it can: a parry, or a shield thrown up by a spell. */
function turnAside(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  by: number,
  range: BlowRange,
  draw: Draw
): { turned: boolean; more: number; beats: Beat[] } | null {
  if (target.reacted || !canAct(target) || by < 0) return null;
  for (const action of target.creature.reactions ?? []) {
    if (action.kind !== 'parry' || !isReady(target, action)) continue;
    if (range.far && action.range === undefined) continue;
    if (action.ac && by < action.ac && canSee(battle, target, attacker)) {
      if (action.perDay !== undefined) target.used[action.name] = (target.used[action.name] ?? 0) + 1;
      target.reacted = true;
      return {
        turned: true,
        more: action.ac,
        beats: [{ is: 'use', who: target.id, name: action.name, as: 'reaction', targets: [attacker.id] }],
      };
    }
  }
  const shield = reactionSpell(battle, target, (spell) => spell.kind === 'gives' && (spell.gives?.ac ?? 0) > 0);
  const more = shield?.cast?.spell.gives?.ac ?? 0;
  if (!shield?.cast || by >= more) return null;
  target.reacted = true;
  spend(target, shield);
  const { spell } = shield.cast;
  return {
    turned: true,
    more,
    beats: [
      {
        is: 'use',
        who: target.id,
        name: spell.name,
        as: 'reaction',
        targets: [target.id],
        spell: spell.id,
        ...(shield.cast.slot ? { slot: shield.cast.slot } : {}),
      },
      ...grant(battle, target, spell.gives ?? {}, { name: spell.id, by: target.id, turns: 1 }, draw),
    ],
  };
}

/** A spell somebody can cast as a reaction, of a sort, with what it takes to cast it still there. */
export function reactionSpell(battle: Battle, fighter: Fighter, wanted: (spell: Spell) => boolean): Use | undefined {
  return castsOf(battle, fighter, 'reaction').find((use) => use.cast && wanted(use.cast.spell));
}

const LISTS = { action: 'actions', bonus: 'bonus', reaction: 'reactions', legendary: 'legendary' } as const;

/** The lists of spells a creature may cast one way. */
function spellLists(fighter: Fighter, as: Use['as']): SpellsAction[] {
  const { creature } = fighter;
  const own = (creature[LISTS[as]] ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  if (as === 'legendary') return own;
  const traits = (creature.traits ?? [])
    .filter((one) => one.kind === 'spells')
    .map((one) => ({ ...one, kind: 'spells', spells: one.spells ?? [] }) as SpellsAction);
  const main = (creature.actions ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  return as === 'action' ? [...own, ...traits] : [...own, ...main, ...traits];
}

/**
 * Every spell a creature can cast one way right now, the slot it takes chosen for it. A use of spells that
 * casts several is `paid` for from its second cast on, and gives one of them over to a spell of its swap
 * at most once.
 */
export function castsOf(battle: Battle, fighter: Fighter, as: Use['as'], paid?: SpellsAction): Use[] {
  const found: Use[] = [];
  for (const action of spellLists(fighter, as)) {
    if (action !== paid && !isReady(fighter, action)) continue;
    const casting = castingOf(fighter, action);
    const listed = (fighter.creature[LISTS[as]] ?? []).includes(action);
    const swaps = fighter.spent.spellSwapped === action.name ? [] : (action.swap ?? []);
    for (const known of [...action.spells, ...swaps]) {
      const spell = armed(fighter, battle.spellOf(known.spell));
      if (!spell || spell.kind === 'text' || spell.cast === 'long') continue;
      if (!(listed && as !== 'action') && spell.cast !== (as === 'legendary' ? 'action' : as)) continue;
      if (known.perDay !== undefined && (fighter.used[`spell:${spell.id}`] ?? 0) >= known.perDay) continue;
      if (action !== paid && !affords(fighter, action, known)) continue;
      if (known.slot === undefined || known.slot === 0) {
        for (const cast of waysOf(spell)) {
          found.push({ as, action, cast: { ...cast, known, level: known.level ?? spell.level, ...casting } });
        }
        continue;
      }
      if (battle.turn === fighter.id && fighter.spent.slot && as !== 'reaction') continue;
      for (const slot of slotsLeft(fighter, action, known.slot)) {
        if (slot > known.slot && !growsWithSlot(spell)) break;
        for (const cast of waysOf(spell)) {
          found.push({ as, action, cast: { ...cast, known, level: slot, slot, ...casting } });
        }
        if (as === 'reaction') break;
      }
    }
  }
  return found;
}

/** A spell as one who holds weapons casts it: one struck with a weapon reaches as far as they do, and is not there without one. */
function armed(fighter: Fighter, spell: Spell | undefined): Spell | undefined {
  if (!spell?.blow) return spell;
  const range = weaponReachOf(fighter);
  return range === null ? undefined : { ...spell, range };
}

/** A spell each way it may be cast, the first of them the one taken where nobody chooses; itself where it has but one. */
export function waysOf(spell: Spell): { spell: Spell; way?: string }[] {
  if (!spell.ways?.length) return [{ spell }];
  return spell.ways.map(({ id, ...put }) => ({ spell: { ...spell, ...put }, way: id }));
}

/** Whether what casts a spell has the uses left that one cast of it takes. */
function affords(fighter: Fighter, action: SpellsAction, { cost = 1 }: SpellKnown): boolean {
  if (action.perDay === undefined || cost <= 1) return true;
  return (fighter.used[action.pool ?? action.name] ?? 0) + cost <= action.perDay;
}

/** Whether a spell does more out of a slot above its own: more harm and the like, or more or stronger ones called up. */
function growsWithSlot({ slot, summon }: Spell): boolean {
  return slot !== undefined || (summon !== undefined && (!!summon.more || !!summon.at || !!summon.block));
}

/**
 * Casts on oneself, as a fight begins, what one's book has cast so beforehand, each out of a slot left for
 * it. What it brings lasts as the spell does, and a spell held by concentrating is held.
 */
export function castAhead(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const action of spellLists(fighter, 'action')) {
    const { dc } = castingOf(fighter, action);
    for (const known of action.spells.filter(({ ahead }) => ahead)) {
      const spell = battle.spellOf(known.spell);
      const [slot] = known.slot ? slotsLeft(fighter, action, known.slot) : [];
      if (!spell || (known.slot && slot === undefined)) continue;
      if (slot) fighter.used[`slot:${slot}`] = (fighter.used[`slot:${slot}`] ?? 0) + 1;
      if (spell.kind !== 'gives' || (spell.concentration && fighter.holding)) continue;
      if (spell.concentration) fighter.holding = spell.id;
      const from = { name: spell.id, by: fighter.id, turns: spell.lasts ?? 600, held: spell.concentration };
      beats.push(
        ...grant(battle, fighter, spell.gives ?? {}, { ...from, save: { ability: spell.save ?? 'wis', dc } }, draw)
      );
    }
  }
  return beats;
}

/** The highest level of slot a fighter has any of, spent or not. */
export function highestSlotOf({ creature: { actions } }: Fighter): number {
  const levels = (actions ?? []).flatMap((action) => (action.kind === 'spells' ? Object.keys(action.slots ?? {}) : []));
  return Math.max(0, ...levels.map(Number));
}

/** The levels of slot still left that are enough for a spell. */
function slotsLeft(fighter: Fighter, action: SpellsAction, least: number): number[] {
  return Object.entries(action.slots ?? {})
    .map(([level, count]) => ({ level: Number(level), left: count - (fighter.used[`slot:${level}`] ?? 0) }))
    .filter(({ level, left }) => level >= least && left > 0)
    .map(({ level }) => level)
    .sort((a, b) => a - b);
}

/** Whether an action is there to take: not used up, not waiting to come back, not one of another shape. */
export function isReady(fighter: Fighter, action: CreatureAction): boolean {
  if (action.form && /^humanoid form only$/i.test(action.form)) return false;
  const used = fighter.used[action.pool ?? action.name] ?? 0;
  if (action.recharge !== undefined) return used === 0;
  return action.perDay === undefined || action.kind === 'spells'
    ? used < (action.perDay ?? Infinity)
    : used < action.perDay;
}

/** Counts a use off what runs out: the slot, the uses in a day, the breath that has to come back. */
export function spend(fighter: Fighter, use: Use): void {
  const { action, cast } = use;
  const isPaid = use.pending === true && action.kind === 'spells' && (action.casts ?? 1) > 1;
  const onHit = action.kind === 'attack' && action.paidOnHit === true;
  if (!isPaid && !onHit && (action.recharge !== undefined || action.perDay !== undefined)) {
    const key = action.pool ?? action.name;
    fighter.used[key] = (fighter.used[key] ?? 0) + (cast?.known.cost ?? 1);
  }
  if (!cast) return;
  if (action.kind === 'spells' && action.swap?.includes(cast.known)) fighter.spent.spellSwapped = action.name;
  if (cast.known.perDay !== undefined) {
    fighter.used[`spell:${cast.spell.id}`] = (fighter.used[`spell:${cast.spell.id}`] ?? 0) + 1;
  }
  if (cast.slot) {
    fighter.used[`slot:${cast.slot}`] = (fighter.used[`slot:${cast.slot}`] ?? 0) + 1;
    fighter.spent.slot = true;
  }
}

/** How many tiers a cantrip has grown by, for the level or the challenge of who casts it. */
function tierOf(level: number): number {
  return level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0;
}

/** An effect with the first of its dice grown. */
function grown(effect: HitEffect | undefined, more: string | undefined, times: number): HitEffect {
  if (!effect?.damage || !more || times <= 0) return effect ?? {};
  const [first, ...rest] = effect.damage;
  return { ...effect, damage: [{ ...first, dice: moreDice(first.dice, more, times) }, ...rest] };
}

/** A spell the way it comes out at the level it is cast at. */
export interface SpellScaled {
  hit: HitEffect;
  fail: HitEffect;
  dice?: string;
  targets: number;
  rays: number;
  darts: number;
  tempHp: number;
  /** What it adds to the blows of the one it is on, where it adds anything. */
  hits?: DamageRoll[];
}

/** Scales a spell to the level it is cast at, and a cantrip to who casts it. */
export function scaled(fighter: Fighter, { spell, level }: SpellCast): SpellScaled {
  const above = Math.max(0, level - spell.level);
  const tier = spell.level === 0 ? tierOf(fighter.creature.cr) : 0;
  const more = spell.level === 0 ? spell.cantrip : spell.slot?.dice;
  const times = spell.level === 0 ? tier : above;
  return {
    hit: grown(spell.hit, more, times),
    fail: grown(spell.fail, more, times),
    ...(spell.dice ? { dice: more ? moreDice(spell.dice, more, times) : spell.dice } : {}),
    targets: (spell.targets ?? 1) + (spell.slot?.targets ?? 0) * above,
    rays: (spell.rays ?? 1) + (spell.slot?.rays ?? 0) * above + (spell.cantripRays ?? 0) * tier,
    darts: (spell.darts ?? 0) + (spell.slot?.darts ?? 0) * above,
    tempHp: (spell.slot?.tempHp ?? 0) * above,
    ...(spell.gives?.hits ? { hits: grown({ damage: spell.gives.hits }, more, times).damage } : {}),
  };
}

/** How many of some shots go to one of those they are shared out among, told by its place among them. */
export function shotsFor(shots: number, among: number, index: number): number {
  return Math.floor(shots / among) + (index < shots % among ? 1 : 0);
}

/** The feet a spell reaches to what it is turned on. */
export function rangeOfSpell(spell: Spell): number {
  if (spell.kind === 'step') return spell.distance ?? 30;
  return spell.range ?? 0;
}

/** Whether what a spell strikes with is its own magic, and not a weapon swung as part of it. */
export function castsMagic(spell: Spell): boolean {
  return spell.blow === undefined;
}

/** The blows with a weapon somebody holds, one for each weapon. */
function weaponsOf(fighter: Fighter): AttackAction[] {
  return (fighter.creature.actions ?? []).filter(
    (one): one is AttackAction => one.kind === 'attack' && one.plus !== undefined && !one.offHand
  );
}

/** How far the weapons somebody holds reach, the farthest of them, or null for one who holds none. */
export function weaponReachOf(fighter: Fighter): number | null {
  const weapons = weaponsOf(fighter);
  if (weapons.length === 0) return null;
  return Math.max(...weapons.map((one) => Math.max(one.reach ?? 5, ...(one.range ?? []))));
}

/**
 * The blow a spell strikes with a weapon the caster holds: the weapon that reaches so far without being
 * the worse for it, the first of them where no distance is told, struck by the ability the spell is cast
 * with in place of the weapon's own.
 */
function weaponBlow(fighter: Fighter, cast: SpellCast, feet: number | undefined): AttackAction | undefined {
  const { spell } = cast;
  const rank = (one: AttackAction): number => {
    if (feet === undefined) return 0;
    const range = rangeOfBlow(one, feet);
    return !range ? 3 : !range.far ? 0 : range.long ? 2 : 1;
  };
  const ranked = weaponsOf(fighter).map((one) => ({ one, rank: rank(one) }));
  const weapon = ranked.find(({ rank: at }) => at === Math.min(...ranked.map((each) => each.rank)))?.one;
  if (!weapon) return undefined;
  const shift = cast.plus - (weapon.plus ?? 0);
  const [first, ...rest] = weapon.hit?.damage ?? [];
  const dice = first ? diceOf(first.dice) : null;
  const tier = tierOf(fighter.creature.cr);
  const more = spell.blow?.more;
  const damage = [
    ...(first
      ? [
          {
            ...first,
            dice: dice ? diceText({ ...dice, plus: dice.plus + shift }) : first.dice,
            type: spell.as ?? first.type,
          },
        ]
      : []),
    ...rest,
    ...(more && tier > 0 ? [{ ...more, dice: moreDice(more.dice, more.dice, tier - 1) }] : []),
  ];
  return { ...weapon, name: spell.name, text: spell.text, bonus: weapon.bonus + shift, hit: { ...weapon.hit, damage } };
}

/** The attack a spell makes, in the shape of any other; `feet` is how far off what it is made on stands. */
export function attackOfSpell(fighter: Fighter, cast: SpellCast, feet?: number): AttackAction {
  const { spell } = cast;
  const blow = spell.blow ? weaponBlow(fighter, cast, feet) : undefined;
  if (blow) return blow;
  const range = rangeOfSpell(spell);
  const near = spell.to === 'melee' || (range <= 5 && spell.to !== 'ranged');
  const reach = spell.stays?.as === 'bonus' ? 5 : Math.max(5, range);
  return {
    kind: 'attack',
    name: spell.name,
    text: spell.text,
    to: near ? 'melee' : 'ranged',
    bonus: cast.bonus,
    ...(near ? { reach } : { range: [Math.max(range, 30), Math.max(range, 30)] as [number, number] }),
    hit: scaled(fighter, cast).hit,
  };
}

/** Whether a space is open ground with nobody standing in it, where a thing that takes it up may be put. */
function isOpenSpace(battle: Battle, space: Footing): boolean {
  const { grid } = battle.ground;
  const cells = footprintOf(grid, space);
  return (
    hasRoom(battle.ground, space) &&
    ![...battle.fighters, ...(battle.about ?? [])].some(
      (one) => !one.dead && footprintOf(grid, one).some((cell) => cells.includes(cell))
    )
  );
}

/**
 * Whether the middle of an area may be put at a cell: within its reach of whoever puts it, and in their sight,
 * and where nobody stands for one that takes up the space. One called down again from under what a spell
 * left reaches as far from where that was made as it says.
 */
export function mayPutAreaAt(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  at: number,
  standing?: StandingSpell
): boolean {
  const { ground } = battle;
  const spot = { at, span: area.span ?? 1 };
  const { from, feet } = areaReachOf(battle, fighter, area, standing);
  if (area.unoccupied && !isOpenSpace(battle, spot)) return false;
  return feetBetween(ground.grid, from, spot) <= feet && hasLine(ground, fighter, spot);
}

/** Where the middle of an area is put out from, and how many feet from there it may go (see `mayPutAreaAt`). */
export function areaReachOf(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  standing?: StandingSpell
): { from: Footing; feet: number } {
  const under = standing && battle.spellOf(standing.spell)?.stays?.under;
  return under !== undefined && standing?.centre !== undefined
    ? { from: { at: standing.centre, span: 1 }, feet: under }
    : { from: fighter, feet: area.range ?? 0 };
}

/** The area a spell covers, with how far off it may be put. */
export function areaOfSpell(spell: Spell, level = spell.level): EffectArea | undefined {
  if (!spell.area) return undefined;
  const size = spell.area.size + (spell.slot?.size ?? 0) * Math.max(0, level - spell.level);
  return { ...spell.area, size, range: spell.area.range ?? spell.range ?? 0 };
}

/** Everybody an area catches, the ones an effect spares left out. */
export function caughtIn(
  battle: Battle,
  source: Fighter,
  area: EffectArea,
  at: number,
  asked: Pick<SaveAsked, 'spares' | 'only' | 'maxSize'>,
  foesOnly: boolean
): { cells: number[]; caught: Fighter[] } {
  const cells = cellsOfArea(battle.ground, area, source, at);
  const set = new Set(cells);
  const caught = battle.fighters.filter(
    (one) =>
      !one.dead &&
      !one.gone &&
      (one.id !== source.id || (area.shape !== 'emanation' && (area.range ?? 0) > 0)) &&
      (!foesOnly || one.side !== source.side) &&
      takesHoldOf(one, asked) &&
      footprintOf(battle.ground.grid, one).some((cell) => set.has(cell))
  );
  return { cells, caught };
}

/** Whether a spell lets its caster choose whom it touches, by what it is or by what the caster has learnt. */
export function choosesWhom(caster: Fighter, spell: Spell, area: EffectArea): boolean {
  if (spell.school === 'evocation' && traitOf(caster, 'sculptSpells')) return true;
  return spell.stays?.enemies === true || (area.shape === 'emanation' && spell.stays !== undefined);
}

/**
 * Whether one damage roll of a spell adds the caster's modifier: an evocation of one who has learnt that, or
 * a spell that deals the kind of harm one is akin to.
 */
export function isEmpowered(caster: Fighter, spell: Spell): boolean {
  if (spell.school === 'evocation' && traitOf(caster, 'empoweredEvocation') !== undefined) return true;
  if (spell.level === 0 && traitOf(caster, 'potentSpellcasting') !== undefined) return true;
  const akin = traitOf(caster, 'elementalAffinity')?.deals;
  return akin !== undefined && kindsOf(spell.hit ?? spell.fail ?? { damage: spell.damage }).includes(akin);
}

/** What every ray of a spell adds of the caster's modifier, for one who has learnt to make that spell hurt more. */
function agonyOf(caster: Fighter, { spell, plus }: SpellCast): number {
  return traitOf(caster, 'agonizing')?.with === spell.id ? Math.max(0, plus) : 0;
}

/** Whether a spell hurts those it misses or who resist it by half, being a cantrip of one who has learnt that. */
export function isPotent(caster: Fighter, { level }: Spell): boolean {
  return level === 0 && traitOf(caster, 'potentCantrip') !== undefined;
}

/** Somebody's try at breaking a spell off as it is cast, where there is somebody to make it. */
function countered(battle: Battle, caster: Fighter, cast: SpellCast, draw: Draw): { beats: Beat[]; stopped: boolean } {
  if (cast.level < 2) return { beats: [], stopped: false };
  for (const other of battle.fighters) {
    if (other.side === caster.side || other.reacted || !canAct(other)) continue;
    if (feetBetween(battle.ground.grid, other, caster) > 60 || !canSee(battle, other, caster)) continue;
    const use = reactionSpell(battle, other, (spell) => spell.kind === 'counter');
    if (!use?.cast) continue;
    other.reacted = true;
    spend(other, use);
    const beats: Beat[] = [
      {
        is: 'use',
        who: other.id,
        name: use.cast.spell.name,
        as: 'reaction',
        targets: [caster.id],
        spell: use.cast.spell.id,
        ...(use.cast.slot ? { slot: use.cast.slot } : {}),
      },
    ];
    if (battle.edition === '5.1') {
      if (cast.level <= use.cast.level) return { beats, stopped: true };
      const bonus = use.cast.plus;
      const { faces, face, again } = rollAgain(other, 'plain', rollD20('plain', draw), draw);
      const total = face + bonus;
      const dc = 10 + cast.level;
      const roll = { faces, mode: 'plain' as const, bonus, total, ...(again ? { again } : {}) };
      const made = total >= dc;
      const name = use.cast.spell.name;
      beats.push({ is: 'save', who: other.id, name, ability: castingAbilityOf(other), dc, roll, made });
      return { beats, stopped: made };
    }
    const save = rollSave(battle, caster, 'con', use.cast.dc, { name: use.cast.spell.name, spell: true }, draw);
    beats.push(save.beat);
    if (!save.made && cast.slot) {
      caster.used[`slot:${cast.slot}`] = Math.max(0, (caster.used[`slot:${cast.slot}`] ?? 1) - 1);
    }
    return { beats, stopped: !save.made };
  }
  return { beats: [], stopped: false };
}

/**
 * Casts a spell, or calls down once more what one its caster left to come again does: that is no casting, so
 * nothing counters it, and the caster's hold on the spell and what it left stay as they were.
 */
export function castSpell(battle: Battle, caster: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { cast } = use;
  if (!cast) return [];
  const { spell } = cast;
  const again = use.standing !== undefined;
  const size = scaled(caster, cast);
  const targets = (aim.targets ?? [])
    .map((id) => fighterOf(battle, id))
    .filter((one): one is Fighter => one !== undefined)
    .slice(0, Math.max(size.targets, size.rays, size.darts, 1));
  const area = areaOfSpell(spell, cast.level);
  const at = aim.at ?? targets[0]?.at ?? caster.at;
  const beats: Beat[] = [
    {
      is: 'use',
      who: caster.id,
      name: spell.name,
      as: use.as,
      targets: targets.map((one) => one.id),
      spell: spell.id,
      ...(cast.slot ? { slot: cast.slot } : {}),
      ...(area ? { area, aim: at, cells: cellsOfArea(battle.ground, area, caster, at) } : { aim: at }),
      types: kindsOf(spell.hit ?? spell.fail ?? { damage: spell.damage }),
    },
  ];
  if (!again) {
    const answer = countered(battle, caster, cast, draw);
    beats.push(...answer.beats);
    if (answer.stopped) return beats;
  }
  beats.push(...dropEffects(caster, (one) => one.boon?.endsOnAct === true || one.boon?.sanctuary === true));
  if (spell.concentration && !again) {
    beats.push(...stopHolding(battle, caster));
    caster.holding = spell.id;
  }
  const empowered = isEmpowered(caster, spell) ? cast.plus : 0;
  const from = {
    name: spell.id,
    by: caster.id,
    spell: true,
    eased: spell.eased,
    dc: cast.dc,
    turns: spell.lasts ?? 600,
    held: spell.concentration,
    plus: (spell.plusAbility ? cast.plus : 0) + empowered,
  };
  const granted = { ...from, save: { ability: spell.save ?? ('wis' as const), dc: cast.dc } };
  const grazes = isPotent(caster, spell);
  const asked: SaveAsked = {
    ...spell,
    save: spell.save ?? 'dex',
    dc: cast.dc,
    fail: size.fail,
    half: spell.half || grazes,
  };
  let appeared: string[] = [];
  switch (spell.kind) {
    case 'attack': {
      for (let ray = 0; ray < size.rays; ray++) {
        const target = targets[ray % Math.max(1, targets.length)];
        if (!target || (target.dead && targets.every((one) => one.dead))) break;
        const alive = target.dead ? targets.find((one) => !one.dead) : target;
        if (!alive) break;
        const action = attackOfSpell(caster, cast, feetBetween(battle.ground.grid, caster, alive));
        beats.push(
          ...strike(battle, caster, { ...action, name: spell.id }, alive, draw, {
            magical: castsMagic(spell),
            plus: (spell.plusAbility ? cast.plus : 0) + (ray === 0 ? empowered : 0) + agonyOf(caster, cast),
            from: { held: spell.concentration, turns: spell.lasts ?? 600, dc: cast.dc },
            drain: spell.drain,
            grazes,
            cantrip: spell.level === 0,
            spell: castsMagic(spell),
          })
        );
      }
      if (spell.burst?.area && targets[0]) {
        const { caught } = caughtIn(battle, targets[0], { ...spell.burst.area, range: 5 }, targets[0].at, {}, false);
        beats.push(
          ...askSaves(
            battle,
            caster,
            [targets[0], ...caught.filter((one) => one !== targets[0])],
            spell.burst,
            from,
            draw
          )
        );
      }
      break;
    }
    case 'save':
      if (area) {
        const { cells, caught } = caughtIn(battle, caster, area, at, spell, choosesWhom(caster, spell, area));
        const chosen = spell.targets ? caught.filter((one) => one.side !== caster.side).slice(0, size.targets) : caught;
        if (!spell.stays?.quiet) {
          beats.push(...askSaves(battle, caster, chosen, asked, from, draw));
          if (spell.stays?.once) appeared = chosen.map((one) => one.id);
        }
        if (isFiery(asked.fail)) beats.push(...burn(battle, area.unoccupied ? [at] : cells, caster, draw));
      } else {
        const held = targets.filter((one) => takesHoldOf(one, spell));
        beats.push(...askSaves(battle, caster, held, asked, from, draw));
      }
      break;
    case 'darts': {
      for (const [index, target] of targets.entries()) {
        if (traitOf(target, 'dartProof')) continue;
        const parts = Array.from({ length: shotsFor(size.darts, targets.length, index) }, (_, dart) => {
          const thrown = rollDice(spell.damage?.[0].dice ?? '1d4+1', draw);
          const more = index === 0 && dart === 0 ? empowered : 0;
          const told = { ...thrown, plus: thrown.plus + more };
          return { type: 'force' as const, amount: thrown.total + more, thrown: told };
        });
        beats.push(...hurt(battle, target, parts, { by: caster.id, name: spell.id, magical: true }, draw));
      }
      break;
    }
    case 'heal':
      for (const target of targets) {
        const gentle = traitOf(caster, 'discipleOfLife') && cast.slot ? 2 + cast.slot : 0;
        const dice = size.dice ?? '1d8';
        const thrown = traitOf(caster, 'supremeHealing') ? highestOf(dice) : rollDice(dice, draw);
        const plus = (spell.plusAbility ? cast.plus : 0) + gentle;
        const told = { ...thrown, plus: thrown.plus + plus };
        beats.push(...heal(battle, target, thrown.total + plus, spell.id, caster.id, told));
      }
      break;
    case 'gives':
    case 'mark': {
      const gives = { ...spell.gives };
      if (gives.tempHp && size.tempHp) gives.tempHp = moreDice(gives.tempHp, `${size.tempHp}`);
      if (size.hits) gives.hits = size.hits;
      if (gives.heartens !== undefined) gives.heartens += from.plus;
      for (const target of spell.on === 'self' ? [caster] : targets) {
        beats.push(...grant(battle, target, gives, granted, draw));
      }
      break;
    }
    case 'step':
      if (aim.at !== undefined) {
        const way = [caster.at, aim.at];
        caster.at = aim.at;
        beats.push({ is: 'walk', who: caster.id, way, feet: 0, how: 'step' });
      }
      break;
    case 'cure':
      for (const target of targets) {
        beats.push(
          ...dropEffects(
            target,
            (one) => one.condition !== undefined && spell.conditions?.includes(one.condition) === true
          )
        );
      }
      break;
    case 'raise':
      for (const target of targets) {
        if (!target.dead || target.called) continue;
        target.dead = undefined;
        beats.push(...heal(battle, target, spell.hp ?? 1, spell.id, caster.id));
      }
      break;
    case 'steady':
      for (const target of targets) {
        if (!isDown(target)) continue;
        target.steady = true;
        beats.push({ is: 'steady', who: target.id });
      }
      break;
    case 'sleep':
      if (area) beats.push(...lull(battle, caster, area, at, size.dice ?? '5d8', from, draw));
      break;
    case 'word':
      for (const target of targets) {
        if (spell.hpAtMost !== undefined && target.hp > spell.hpAtMost) continue;
        if (!takesHoldOf(target, spell)) continue;
        if (spell.kills) beats.push(...die(battle, target, draw));
        else beats.push(...inflict(battle, caster, target, spell.fail ?? {}, granted, { magical: true }, draw));
      }
      break;
    case 'dispel':
      for (const target of targets) {
        beats.push(...dropEffects(target, (one) => battle.spellOf(one.name) !== undefined));
      }
      break;
    case 'summon':
      beats.push(...callUp(battle, caster, cast, at, draw));
      break;
    case 'shape': {
      const asked = spell.shape;
      for (const target of asked?.on === 'self' ? [caster] : targets) {
        const form = asked && !target.dead && formFor(battle, caster, asked, target);
        if (!form) continue;
        if (target.side !== caster.side) {
          const against = { name: spell.id, spell: true };
          const save = rollSave(battle, target, spell.save ?? 'wis', cast.dc, against, draw);
          beats.push(save.beat);
          if (save.made) continue;
        }
        const hp = asked.hp === 'level' ? { hp: Math.floor(caster.creature.cr) } : {};
        const lasting = { name: spell.id, by: caster.id, held: spell.concentration, mind: asked.mind, ...hp };
        beats.push(...shapeInto(target, form, { ...lasting, ...(spell.lasts ? { turns: spell.lasts } : {}) }));
      }
      break;
    }
    case 'counter':
    case 'text':
      break;
  }
  if (spell.stays && !again) {
    const left: StandingSpell = {
      spell: spell.id,
      from: caster.id,
      level: cast.level,
      dc: cast.dc,
      bonus: cast.bonus,
      plus: cast.plus,
      turns: spell.lasts ?? 600,
      ...(spell.concentration ? { held: true } : {}),
      ...(spell.stays.as === 'bonus' ? { at } : {}),
      ...(spell.stays.as === 'again' ? { centre: caster.at } : {}),
      ...(spell.stays.moves?.later ? { round: battle.round } : {}),
      ...(spell.stays.as === 'zone' && area && area.range
        ? { cells: cellsOfArea(battle.ground, area, caster, at), centre: at }
        : {}),
      ...(appeared.length > 0 ? { caught: appeared } : {}),
      ...(spell.stays.fills && area && at !== undefined ? { fills: { at, span: area.span ?? 1 } } : {}),
    };
    battle.standing.push(left);
    battle.ground = groundFilledBy(battle.ground, [left]);
  }
  return beats;
}

/** The older sleep: so many hit points of creatures, the weakest first. */
function lull(
  battle: Battle,
  caster: Fighter,
  area: EffectArea,
  at: number,
  dice: string,
  from: { name: string; by: string; turns: number },
  draw: Draw
): Beat[] {
  let left = rollDice(dice, draw).total;
  const { caught } = caughtIn(battle, caster, area, at, {}, false);
  const beats: Beat[] = [];
  for (const target of caught.filter(isUp).sort((a, b) => a.hp - b.hp)) {
    if (target.creature.type === 'undead' || isProofAgainst(battle, target, 'charmed', caster.id)) continue;
    if (traitOf(target, 'feyAncestry')) continue;
    if (target.hp > left) break;
    left -= target.hp;
    beats.push(
      ...inflict(battle, caster, target, { conditions: [{ is: 'unconscious', until: 'hurt' }] }, from, {}, draw)
    );
  }
  return beats;
}

/**
 * Makes a creature's action other than an attack, a spell, or one of several blows. Any keg of powder its fire
 * comes over goes up.
 */
export function doSave(
  battle: Battle,
  fighter: Fighter,
  action: CreatureAction & { kind: 'save' },
  aim: Aim,
  as: Use['as'],
  draw: Draw
): Beat[] {
  const at = aim.at ?? fighterOf(battle, aim.targets?.[0] ?? '')?.at ?? fighter.at;
  const area = action.area ? { ...action.area, range: action.area.range ?? 0 } : undefined;
  const found = area ? caughtIn(battle, fighter, area, at, action, action.choosy === true) : null;
  const targets = (found ? found.caught : (aim.targets ?? []).map((id) => fighterOf(battle, id))).filter(
    (one): one is Fighter => one !== undefined
  );
  const chosen = found && action.targets ? targets.slice(0, action.targets) : targets;
  return [
    {
      is: 'use',
      who: fighter.id,
      name: action.name,
      as,
      targets: chosen.map((one) => one.id),
      ...(area && found ? { area, aim: at, cells: found.cells } : {}),
      types: kindsOf(action.fail),
    },
    ...dropEffects(fighter, (one) => one.boon?.endsOnAct === true),
    ...askSaves(battle, fighter, chosen, action, { name: action.name }, draw),
    ...(found && isFiery(action.fail) ? burn(battle, found.cells, fighter, draw) : []),
  ];
}

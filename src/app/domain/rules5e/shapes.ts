import type { Battle, Beat, EffectOn, Fighter, FighterForm, GearInShape } from '@axe/domain/rules5e/battle';
import { homeOf, isTagged, othersAbout } from '@axe/domain/rules5e/battle';
import { footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { hasSeenBeast } from '@axe/domain/rules5e/beasts-met';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { levelIn } from '@axe/domain/rules5e/callings';
import { beInShape } from '@axe/domain/rules5e/changing';
import { dropEffects, traitOf } from '@axe/domain/rules5e/conditions';
import { isInWater } from '@axe/domain/rules5e/immersion';
import { isKeptByChange, keptByChange } from '@axe/domain/rules5e/kept-in-change';
import { inOwnShape, shapeMetIn } from '@axe/domain/rules5e/own-shapes';
import type { Creature, RulesEdition, ShapeAsked, ShapeKept, Spell } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE, CREATURE_SIZES, modifierOf } from '@axe/domain/rules5e/rules-data';
import { slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import { harmARound, mightOf } from '@axe/domain/rules5e/summons';
import { turnedThingsFor } from '@axe/domain/rules5e/turned-things';
import { keptInShape } from '@axe/domain/rules5e/wild-shapes';
import { wornInShape } from '@axe/domain/rules5e/worn-in-shape';

/** The scores of the mind, by their places among the six. */
const OF_THE_MIND = [3, 4, 5];

/** The speed in feet a creature that swims has out of water where it can do no more there than flounder. */
const LEAST_WALK = 5;

/** What the books call a creature casting spells of its own, which is none of what one who shape changes gains. */
const SPELLCASTING = 'Spellcasting';

/** A shape as one who keeps all its features takes it: an average one of its sort, that has learnt no spells. */
function unlearned(form: Creature): Creature {
  const isKept = ({ kind, name }: { kind?: string; name: string }): boolean =>
    kind !== 'spells' || name !== SPELLCASTING;
  return { ...form, traits: form.traits?.filter(isKept), actions: form.actions?.filter(isKept) };
}

/**
 * Whether one that keeps its mind in a shape cannot speak in it: one that keeps all its features, or changed by the older
 * rules as a druid does, where the shape itself does not; and none that keeps its spells, whatever it is in the shape of.
 */
function voiceIn({ mute, tongues = [] }: Creature, keeps: ShapeKept | undefined): Pick<Creature, 'mute'> {
  if (keeps === 'spells') return { mute: undefined };
  const speaksAsShape = keeps === 'features' || keeps === 'people';
  return speaksAsShape && (mute || tongues.length < 1) ? { mute: true } : {};
}

/**
 * A creature in the shape of another: everything the shape is but its legendary actions, with its own mind, and the
 * languages it understands, where it keeps that, and with what else it keeps (see `keptInShape` and `keptByChange`) or
 * wears (see `wornInShape`). How hard it is to beat and what beating it is worth stay its own.
 */
export function shapedOf(
  own: Creature,
  of: Creature,
  { mind, keeps, legendary, gear }: Omit<FighterForm, 'id'>,
  edition: RulesEdition
): Creature {
  const form = keeps === 'features' ? unlearned(of) : of;
  const bare = own.bare ?? own;
  const isKept = (at: number): boolean => mind === true && OF_THE_MIND.includes(at);
  const scores = form.scores.map((score, at) => (isKept(at) ? bare.scores[at] : score));
  const shaped: Creature = {
    ...form,
    alignment: own.alignment,
    scores,
    saves: form.saves.map((save, at) => save + modifierOf(scores[at]) - modifierOf(form.scores[at])),
    cr: own.cr,
    ...(own.callings ? { callings: own.callings } : {}),
    xp: own.xp,
    ...(mind ? { tongues: own.tongues, ...voiceIn(form, keeps) } : {}),
    ...(legendary ? {} : { legendary: undefined, legendaryUses: undefined, lair: undefined }),
    ...(!keeps
      ? {}
      : isKeptByChange(keeps)
        ? keptByChange(own, form, scores, keeps)
        : keptInShape(own, form, scores, keeps)),
  };
  if (shaped.type !== form.type) shaped.builtAs = form.type;
  return gear === 'worn' ? wornInShape(own, shaped, form, edition) : shaped;
}

/** Whether there is room for a shape where somebody stands, by the size of it and by whether it flies. */
function roomAbout(battle: Battle, target: Fighter): (form: Creature) => boolean {
  const { ground } = battle;
  const known = new Map<string, boolean>();
  const look = (span: number, flies: boolean): boolean => {
    const spot = { at: target.at, span };
    if (!hasRoom(ground, spot, flies)) return false;
    const taken = new Set(othersAbout(battle, target).flatMap((one) => footprintOf(ground.grid, one)));
    return !footprintOf(ground.grid, spot).some((cell) => taken.has(cell));
  };
  return ({ size, speed }) => {
    const span = CELLS_OF_SIZE[size];
    if (span <= target.span) return true;
    const flies = (speed.fly ?? 0) > 0;
    const key = `${span}/${flies}`;
    const has = known.get(key) ?? look(span, flies);
    known.set(key, has);
    return has;
  };
}

/**
 * The shapes a spell may turn somebody into as it stands, of those there is room for there: by what the spell says of
 * their kind, their size and their challenge, no swarm among them but one it names; or the things it may (see
 * `turnedThingsFor`). None for one that the spell turns into nothing.
 */
export function formsFor(battle: Battle, caster: Fighter, asked: ShapeAsked, target: Fighter): Creature[] {
  if (target.effects.some((one) => one.keepsShape) || traitOf(target, 'immutable')) return [];
  if (asked.spares?.some((tag) => isTagged(target, tag))) return [];
  if (asked.living && target.hp <= 0) return [];
  const own = target.unshaped ?? target.creature;
  if (asked.things) return turnedThingsFor(own.size);
  const most = asked.most === 'own' ? own.cr : asked.most === 'caster' ? caster.creature.cr : asked.most;
  const { bestiary } = battle;
  const among = asked.only ? asked.only.flatMap((id) => bestiary?.of({ id }) ?? []) : (bestiary?.all ?? []);
  const largest = asked.maxSize === undefined ? Infinity : CREATURE_SIZES.indexOf(asked.maxSize);
  const hasRoomFor = roomAbout(battle, target);
  return among.filter(
    (one) =>
      (!one.swarm || asked.only?.includes(one.id) === true) &&
      one.cr <= most &&
      (asked.kinds?.includes(one.type) ?? true) &&
      !asked.never?.includes(one.type) &&
      (!asked.seen || hasSeenBeast(battle, caster, one)) &&
      CREATURE_SIZES.indexOf(one.size) <= largest &&
      !(asked.noFly && one.speed.fly) &&
      !(asked.noSwim && one.speed.swim) &&
      hasRoomFor(one)
  );
}

/** The shapes given, the strongest first, in the order they are chosen from. */
export function strongestFirst(forms: readonly Creature[]): Creature[] {
  return [...forms].sort((a, b) => b.cr - a.cr || a.id.localeCompare(b.id));
}

/** Each shape whoever casts a spell on itself may choose by it, as a way of its own to cast it, the strongest first. */
export function shapeWaysOf(battle: Battle, caster: Fighter, spell: Spell): { spell: Spell; way: string }[] {
  const { shape } = spell;
  if (!shape) return [];
  return strongestFirst(formsFor(battle, caster, shape, caster)).map(({ id }) => ({
    spell: { ...spell, shape: { ...shape, only: [id] } },
    way: id,
  }));
}

/**
 * Whether a shape gets about where somebody is: one that swims and can hardly go otherwise does only in water, out of
 * which most of its sort suffocate too.
 */
function getsAbout(battle: Battle, target: Fighter): (form: Creature) => boolean {
  const isWet = isInWater(battle, target);
  return ({ speed }) => isWet || !speed.swim || (speed.fly ?? 0) > 0 || (speed.walk ?? 0) > LEAST_WALK;
}

/**
 * The shape a spell turns somebody into as its caster would have it, of those that get about where it is: the strongest
 * it allows for one of its own side, the weakest for one it is against, and the thing hardest to break, of those there
 * is room for where it stands; but for the one of an id, where it is to be another.
 */
export function formFor(
  battle: Battle,
  caster: Fighter,
  asked: ShapeAsked,
  target: Fighter,
  but?: string
): Creature | undefined {
  const isBest = asked.things || target.side === caster.side;
  const worth = asked.things ? ({ hp, ac }: Creature): number => hp * 100 + ac : mightOf;
  const isAtHome = getsAbout(battle, target);
  return formsFor(battle, caster, asked, target)
    .filter((one) => one.id !== but && isAtHome(one))
    .sort((a, b) => (isBest ? worth(b) - worth(a) : worth(a) - worth(b)) || a.id.localeCompare(b.id))[0];
}

/** Has a creature that has shapes of its own be what it is without any, as something turns it into another creature. */
function leaveOwnShape(target: Fighter): void {
  if (!target.unshifted) return;
  target.creature = target.unshifted;
  target.ungrown = undefined;
  target.shift = undefined;
  target.unshifted = undefined;
}

/**
 * Has somebody be in a shape, in place of any it is in already, with the hit points of its own that has, where it has
 * any, and its mind or its own.
 */
export function takeOn(target: Fighter, form: Creature, how: Omit<FighterForm, 'id'>, edition: RulesEdition): void {
  if (target.unshaped) {
    target.creature = target.unshaped;
    target.unshifted = undefined;
    target.shift = undefined;
  }
  leaveOwnShape(target);
  target.unshaped = target.creature;
  target.creature = shapedOf(target.creature, form, how, edition);
  target.form = { id: form.id, ...how };
  target.span = CELLS_OF_SIZE[form.size];
  if (!target.creature.shifts) return;
  target.unshifted = target.creature;
  target.creature = inOwnShape(target.creature);
}

/**
 * Has a curse make somebody what it does in place of its dropping to 0 hit points (see `BoonGiven.turnsInto`), which it
 * is till the curse is lifted, on the side of the foes; nothing for one no such curse is on, or that is that already.
 */
export function turnByCurse(battle: Battle, target: Fighter): Beat[] | undefined {
  const curse = target.effects.find(({ boon, shapes }) => boon?.turnsInto !== undefined && !shapes);
  const { creature, hp } = curse?.boon?.turnsInto ?? {};
  const form = creature === undefined ? undefined : battle.bestiary?.of({ id: creature });
  if (!curse || !form || hp === undefined) return undefined;
  const { id: who } = target;
  const { name, from: by } = curse;
  const beats = dropEffects(target, (one) => one.shapes === true);
  takeOn(target, form, {}, battle.edition);
  beInShape(target, shapeMetIn(form), battle.edition);
  curse.shapes = true;
  target.hp = hp;
  beats.push(
    { is: 'shape', who, name, into: form.id, by, called: form.name },
    { is: 'heal', who, name, amount: hp, hp }
  );
  if (target.shift) beats.push({ is: 'changes', who, into: target.shift, span: target.span, quiet: true });
  if (homeOf(target) === 'foes') return beats;
  curse.sways = true;
  target.home = 'party';
  target.side = 'foes';
  return [...beats, { is: 'sway', who, by, on: true, turned: true }];
}

/** What turns somebody into a shape, and how: what it is under then, and what of its own it keeps. */
export interface ShapedBy {
  name: string;
  by: string;
  held?: boolean;
  turns?: number;
  mind?: boolean;
  keeps?: ShapeKept;
  /**
   * The hit points of the shape, where they are not those of what it is; `own` where it has none but those of whoever
   * has it.
   */
  hp?: number | 'own';
  level?: number;
  while?: ShapeAsked['while'];
  /** What else its spell says of the shape and of how it ends (see `ShapeAsked`), and whether it may last on for good. */
  asked?: Pick<ShapeAsked, 'things' | 'legendary' | 'mute' | 'endsBare' | 'again' | 'quits'>;
  /** What becomes of what one goes about with, where that is chosen (see `gearInShape`). */
  gear?: GearInShape;
  outlasts?: boolean;
}

/** How somebody is in a shape by what a spell says of that. */
function formBy({ things, legendary, mute }: NonNullable<ShapedBy['asked']>): Omit<FighterForm, 'id'> {
  return {
    ...(things ? { thing: true } : {}),
    ...(legendary ? { legendary } : {}),
    ...(mute ? { mute } : {}),
  };
}

/**
 * Turns somebody into a shape by what something does, for as long as that lasts or the shape has hit points. One turned
 * into a thing is incapacitated for as long.
 */
export function shapeInto(target: Fighter, form: Creature, from: ShapedBy, edition: RulesEdition): Beat[] {
  const beats = dropEffects(target, (one) => one.shapes === true);
  const hp = from.hp ?? form.hp;
  const { asked = {} } = from;
  const how: Omit<FighterForm, 'id'> = {
    ...(hp === 'own' ? {} : { hp, maxHp: hp }),
    ...(from.mind ? { mind: true } : {}),
    ...(from.keeps ? { keeps: from.keeps } : {}),
    ...formBy(asked),
    ...(from.gear ? { gear: from.gear } : {}),
  };
  takeOn(target, form, how, edition);
  target.effects.push({
    name: from.name,
    from: from.by,
    shapes: true,
    ...(from.held ? { held: true } : {}),
    ...(from.turns === undefined ? {} : { turns: from.turns }),
    ...(from.level === undefined ? {} : { level: from.level }),
    ...(from.while === 'up' ? { whileUp: true } : from.while === 'awake' ? { whileAwake: true } : {}),
    ...(asked.things ? { condition: 'incapacitated' } : {}),
    ...(asked.endsBare ? { endsBare: true } : {}),
    ...(asked.again ? { reshapes: true } : {}),
    ...(asked.quits ? { quits: true } : {}),
    ...(from.outlasts ? { outlasts: true } : {}),
  });
  return [...beats, { is: 'shape', who: target.id, name: from.name, into: form.id, by: from.by, called: form.name }];
}

/** Has somebody back in the shape something keeps it in, that was laid aside for a while (see `EffectOn.shape`). */
export function takeOnAgain(battle: Battle, target: Fighter, one: EffectOn): Beat[] {
  const { shape, name, from: by } = one;
  const form = shape && battle.bestiary?.of({ id: shape.id });
  if (!shape || !form) return [];
  const { id: _, ...how } = shape;
  takeOn(target, form, how, battle.edition);
  delete one.shape;
  return [{ is: 'shape', who: target.id, name, into: form.id, by, called: form.name }];
}

/** Whether somebody has any slot left to cast a spell out of, and cannot in a shape. */
function givesUpCasting({ creature: { actions, traits }, used }: Fighter): boolean {
  if (traits?.some(({ does }) => does === 'beastSpells')) return false;
  return (actions ?? []).some(
    (one) =>
      one.kind === 'spells' &&
      Object.entries(one.slots ?? {}).some(([level, count]) => count > (used[slotKeyOf(one, level)] ?? 0))
  );
}

/**
 * What a caster would gain by a spell that turns somebody into a shape, were it cast on that one. A shape it chooses for
 * itself and cannot cast in is worth nothing to it as long as it has a slot left, unless it is badly hurt and the shape
 * has hit points to lose before its own; one that has none and that no druid takes is worth nothing in a fight, being
 * taken to pass for another; and what one deals less a round in a shape than as itself is taken off what that is worth.
 */
export function worthOfShape(battle: Battle, caster: Fighter, { spell }: SpellCast, target: Fighter): number {
  const asked = spell.shape;
  if (!asked || target.form) return 0;
  const form = formFor(battle, caster, asked, target);
  if (!form) return 0;
  const own = mightOf(target.creature);
  if (target.side !== caster.side) return Math.max(0, own - (asked.things ? 0 : mightOf(form)));
  if (asked.things || (asked.hp === 'own' && !asked.temp)) return 0;
  const isSafer = asked.temp !== 'level' && target.hp * 2 <= target.maxHp;
  if (!castsIn(asked) && givesUpCasting(target) && !isSafer) return 0;
  const spare = asked.temp ? Math.max(0, tempHpOf(asked, caster, form) - target.tempHp) : form.hp;
  const lost = Math.max(0, harmARound(target.creature) - harmARound(form));
  return Math.max(0, spare * 0.5 + Math.max(0, mightOf(form) - own) - lost);
}

/** The temporary hit points a shape brings whoever takes it by a spell, where it brings any (see `ShapeAsked.temp`). */
export function tempHpOf({ temp }: ShapeAsked, caster: Fighter, form: Creature): number {
  if (!temp) return 0;
  const { creature } = caster;
  return temp === 'form' ? form.hp : levelIn(creature, 'druid') || Math.floor(creature.cr);
}

/** Whether one who keeps what a spell lets it keep in a shape goes on casting its own spells in it. */
function castsIn({ keeps }: ShapeAsked): boolean {
  return keeps === 'spells' || keeps === 'features';
}

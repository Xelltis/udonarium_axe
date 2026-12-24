import type { Battle, Beat, EffectOn, Fighter, StandingSpell, ThingLeft } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf, hasLine } from '@axe/domain/rules5e/battle-ground';
import { breakToy, TOY_BODY, toyAt, toyIdOf, toysAbout } from '@axe/domain/rules5e/clockwork';
import { armourOf, dropEffects } from '@axe/domain/rules5e/conditions';
import { coverAt } from '@axe/domain/rules5e/cover';
import { doubledOf, doubleIdOf, doubleOf, goThroughDouble } from '@axe/domain/rules5e/doubles';
import { fixtureOfId, type FixtureSort } from '@axe/domain/rules5e/fixture-ids';
import { type Fixture, fixtureNamed, fixturesAbout, wearFixture } from '@axe/domain/rules5e/fixtures';
import { breakTie } from '@axe/domain/rules5e/gear-held';
import { heldByThing, thingOf, thingsLeft, thingTaken, wearThing } from '@axe/domain/rules5e/had-things';
import { type DamagePart, type EffectWhen, type HarmFrom, partsOf } from '@axe/domain/rules5e/harm';
import {
  imprisonmentOn,
  leastToBreak,
  placesOfPrison,
  prisonerOfId,
  prisonIdOf,
} from '@axe/domain/rules5e/imprisoning';
import { handIdOf, handOwnerOf, handsAbout, handSpaceOf, heldByHandOf } from '@axe/domain/rules5e/made-hands';
import { JAR_AC, jarIdOf, jarOwnerOf, placeOfJar } from '@axe/domain/rules5e/magic-jar';
import type { AttackAction, DamageKind, HitEffect, Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, thrownOf } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import {
  breakSection,
  harmSection,
  sectionIn,
  sectionKindOf,
  sectionsIn,
  sectionsStanding,
  type StruckSection,
  thingParts,
  type ThingTakes,
} from '@axe/domain/rules5e/wall-sections';
import { runBetween } from '@axe/domain/rules5e/walls';

/**
 * Something that may be struck and broken and is no creature: a section of a wall a spell left, what holds somebody
 * fast, as webs do, what a creature has that may be broken apart from it, a hand a spell made, the container a soul
 * is in, or something of the place, as a door is (see `Fixture`).
 */
export interface StruckThing {
  /** The name it goes by as a target. */
  readonly id: string;
  /** Where it may be struck at: any of these. */
  readonly spots: readonly Footing[];
  /** The hit points it has left, or for a wall of layers how many of those. */
  readonly hp: number;
  readonly ac: number;
  readonly takes: ThingTakes;
  /** Whom it holds, where it holds anybody. */
  readonly holds?: string;
  /** Whose it is, where it is of a creature. */
  readonly of?: string;
  /** The section of a wall it is, where it is one. */
  readonly section?: StruckSection;
  /** Whether it is an object with no magic to it, and no part of anybody. */
  readonly isPlain: boolean;
  /** Whether it is of force (see `Spell.ofForce`). */
  readonly isForce?: true;
  /** What a check to dispel the magic of it has to come to, where a trap goes by that (see `Fixture.dispelled`). */
  readonly dispelled?: number;
  /** What a check of strength to break it has to come to, where strength does that (see `Fixture.bursts`). */
  readonly bursts?: number;
}

const TIE_ID = /^tie:([^|]+)\|([^|]+)\|(.+)$/;
const HAD_ID = /^had:([^|]+)\|([^|]+?)(?:\|(\d+))?$/;

/** The name what holds somebody fast goes by as a target: whom it holds, who laid it, and what laid it. */
export function tieIdOf(who: string, { from, name }: Pick<EffectOn, 'from' | 'name'>): string {
  return `tie:${who}|${from}|${name}`;
}

/** The name one of what a creature has goes by as a target: whose it is, what it is, and which of several alike. */
export function hadIdOf(owner: Fighter, name: string, nth: number): string {
  const isOne = thingsLeft(owner, name).length < 2;
  return isOne ? `had:${owner.id}|${name}` : `had:${owner.id}|${name}|${nth}`;
}

/**
 * What the name of a thing tells of it, but for a section of a wall (see `sectionOfId`): what holds somebody, one of
 * what a creature has, the hand of somebody's spell, the container somebody's soul went into, what a spell imprisons
 * somebody in, the double a spell made of somebody, a toy that goes about by itself, or something of the place; nothing
 * for the name of anything else, as of a creature.
 */
export function thingOfId(
  id: string
):
  | { is: 'tie'; who: string; from: string; name: string }
  | { is: 'had'; of: string; name: string; nth?: number }
  | { is: 'hand'; of: string }
  | { is: 'jar'; of: string }
  | { is: 'prison'; who: string }
  | { is: 'double'; of: string }
  | { is: 'toy'; at: number }
  | { is: 'fixture'; sort: FixtureSort; key: string; kind?: string }
  | undefined {
  const fixture = fixtureOfId(id);
  if (fixture) return { is: 'fixture', ...fixture };
  const doubled = doubledOf(id);
  if (doubled !== undefined) return { is: 'double', of: doubled };
  const toy = toyAt(id);
  if (toy !== undefined) return { is: 'toy', at: toy };
  const prisoner = prisonerOfId(id);
  if (prisoner !== undefined) return { is: 'prison', who: prisoner };
  const by = handOwnerOf(id);
  if (by !== undefined) return { is: 'hand', of: by };
  const soul = jarOwnerOf(id);
  if (soul !== undefined) return { is: 'jar', of: soul };
  const tie = TIE_ID.exec(id);
  if (tie) return { is: 'tie', who: tie[1], from: tie[2], name: tie[3] };
  const had = HAD_ID.exec(id);
  if (!had) return undefined;
  return { is: 'had', of: had[1], name: had[2], ...(had[3] === undefined ? {} : { nth: Number(had[3]) }) };
}

/** Whether an attack may be made at a thing: not one the book has struck at a creature, nor at one that is some way. */
export function strikesThings({ creaturesOnly, needs, onlyAt }: AttackAction): boolean {
  return creaturesOnly !== true && needs === undefined && onlyAt === undefined;
}

/** What is left of the thing of its own that holds somebody by an effect, where it is one that is not broken. */
export function ownOf({ thing }: EffectOn): ThingLeft | undefined {
  return thing && 'ac' in thing && thing.hp > 0 ? thing : undefined;
}

/** What of a thing holds somebody by an effect, to be struck: where the one it holds is, who is in it. */
function tieOn(who: Fighter, on: EffectOn): StruckThing | undefined {
  const own = ownOf(on);
  if (!own || who.gone) return undefined;
  const { ac, hp } = own;
  return { id: tieIdOf(who.id, on), spots: [who], hp, ac, takes: own, holds: who.id, isPlain: true };
}

/**
 * One of what a creature has, to be struck: where the creature is, and while it holds somebody anywhere between the two
 * of them, and where that one is.
 */
function hadBy(battle: Battle, owner: Fighter, name: string, nth: number): StruckThing | undefined {
  const asked = thingOf(owner, name);
  const hp = thingsLeft(owner, name)[nth] ?? 0;
  if (!asked || hp <= 0 || owner.gone || owner.dead) return undefined;
  const held = heldByThing(battle, owner, name, nth)?.who;
  return {
    id: hadIdOf(owner, name, nth),
    spots: held ? [owner, ...between(battle, owner, held), held] : [owner],
    hp,
    ac: asked.ac,
    takes: asked,
    of: owner.id,
    isPlain: !asked.magic && !asked.part,
    ...(held ? { holds: held.id } : {}),
  };
}

/** The hand a spell made, to be struck: it is where it hovers, and takes harm as any object does. */
function ofHand(battle: Battle, standing: StandingSpell): StruckThing | undefined {
  const { from, hand } = standing;
  const spell = battle.spellOf(standing.spell);
  if (!hand || hand.hp <= 0 || !spell?.hand) return undefined;
  const [held] = heldByHandOf(battle, from);
  return {
    id: handIdOf(from),
    spots: [handSpaceOf(standing)],
    hp: hand.hp,
    ac: spell.hand.ac,
    takes: {},
    of: from,
    isPlain: false,
    ...(spell.ofForce ? { isForce: true as const } : {}),
    ...(held ? { holds: held.id } : {}),
  };
}

/** The container a soul is in, to be struck: a thing of crystal or glass, where whoever is in it is. */
function ofJar(battle: Battle, { from, jar }: StandingSpell): StruckThing | undefined {
  const at = placeOfJar(battle, from);
  if (!jar || jar.hp <= 0 || !at) return undefined;
  return { id: jarIdOf(from), spots: [at], hp: jar.hp, ac: JAR_AC, takes: {}, of: from, isPlain: false };
}

/** The toys that go about by themselves, each to be struck where it is (see `roveToys`). */
function toysToStrike(battle: Battle): StruckThing[] {
  return toysAbout(battle).map((at) => ({
    id: toyIdOf(at),
    spots: [{ at, span: 1 }],
    ...TOY_BODY,
    takes: {},
    isPlain: true,
  }));
}

/** The containers souls are in that stand about. */
function jarsAbout(battle: Battle): StruckThing[] {
  return battle.standing.flatMap((one) => (one.jar ? (ofJar(battle, one) ?? []) : []));
}

/**
 * What a spell imprisons a creature in, for magic to be turned on (see `placesOfPrison`): nothing strikes it, nor breaks
 * it.
 */
function ofPrison(battle: Battle, prisoner: Fighter): StruckThing | undefined {
  const spots = placesOfPrison(battle, prisoner);
  if (spots.length < 1) return undefined;
  return { id: prisonIdOf(prisoner.id), spots, hp: 1, ac: 0, takes: {}, holds: prisoner.id, isPlain: false };
}

/**
 * The double a spell made of somebody, for one taken in by it to strike at: as hard to hit as that one is, and nothing
 * harms it (see `goThroughDouble`).
 */
export function ofDouble(battle: Battle, { from, centre: at, double }: StandingSpell): StruckThing | undefined {
  const caster = fighterOf(battle, from);
  if (!double || at === undefined || !caster) return undefined;
  const spots = [{ at, span: double.span }];
  return { id: doubleIdOf(from), spots, hp: 1, ac: armourOf(caster), takes: {}, of: from, isPlain: false };
}

/** What spells imprison creatures in, that magic of a level turned on it puts an end to. */
export function prisonsAbout(battle: Battle, level: number): StruckThing[] {
  return battle.fighters.flatMap((one) => {
    const on = imprisonmentOn(one);
    return on && level >= leastToBreak(battle, on.bound) ? (ofPrison(battle, one) ?? []) : [];
  });
}

/** The spaces between two creatures on the straight way from the one to the other, as high up as the lower of them. */
function between({ ground: { grid } }: Battle, from: Fighter, to: Fighter): Footing[] {
  const ends = new Set([...footprintOf(grid, from), ...footprintOf(grid, to)]);
  const up = Math.min(from.up ?? 0, to.up ?? 0);
  return runBetween(grid, middleOf(from, grid.cols), middleOf(to, grid.cols))
    .filter((cell) => !ends.has(cell))
    .map((at) => ({ at, span: 1, ...(up > 0 ? { up } : {}) }));
}

function middleOf({ at, span }: Footing, cols: number): number {
  const in_ = Math.floor((span - 1) / 2);
  return at + in_ * cols + in_;
}

/** A section of a wall as a thing to be struck. */
export function ofSection(section: StruckSection): StruckThing {
  const { id, section: stretch, asked } = section;
  return {
    id,
    spots: stretch.cells.map((at) => ({ at, span: 1 })),
    hp: stretch.hp,
    ac: asked.sections?.ac ?? 10,
    takes: asked,
    section,
    isPlain: asked.plain === true,
  };
}

/**
 * Whether a spell may be cast at a thing: one that unmakes what it is cast at only at what has no magic, or is force;
 * and one that dispels magic at what a spell put there, a section of a wall for the whole of it, a hand, a container or
 * what it imprisons somebody in, at which nothing else is cast; or at a trap that goes by magic. What breaks things by
 * strength is turned on those that gives way to (see `Spell.rams`).
 */
export function castsAt({ kind, dispelsOne, objects, unmakes, rams }: Spell, struck: StruckThing): boolean {
  const isPrison = prisonerOfId(struck.id) !== undefined;
  const isSpells = struck.section !== undefined || handOwnerOf(struck.id) !== undefined || isPrison;
  if (kind === 'dispel') {
    return !dispelsOne && (isSpells || struck.dispelled !== undefined || jarOwnerOf(struck.id) !== undefined);
  }
  if (isPrison) return false;
  if (rams) return struck.bursts !== undefined && (rams === 'any' || struck.isPlain);
  return objects === 'target' && (!unmakes || struck.isPlain || struck.isForce === true);
}

/** Has things be broken by a spell that unmakes them outright (see `Spell.unmakes`), whatever they would take. */
export function unmakeThings(battle: Battle, by: Fighter, struck: readonly StruckThing[]): Beat[] {
  return struck.flatMap(({ id, section }): Beat[] => {
    const told: Beat = { is: 'unmade', who: by.id, thing: id };
    if (!section) return [told, ...leaveWith(battle, id, 0)];
    breakSection(battle, section);
    return [told];
  });
}

/** The thing a name is of, where it is there on the board still unbroken, to be struck. */
export function thingIn(battle: Battle, id: string): StruckThing | undefined {
  const section = sectionIn(battle, id);
  if (section) return ofSection(section);
  const named = thingOfId(id);
  if (!named) return undefined;
  if (named.is === 'fixture') {
    const fixture = fixtureNamed(battle, id);
    return fixture && ofFixture(fixture);
  }
  if (named.is === 'had') {
    const owner = fighterOf(battle, named.of);
    return owner && hadBy(battle, owner, named.name, named.nth ?? 0);
  }
  if (named.is === 'hand') {
    const hand = handsAbout(battle).find(({ from }) => from === named.of);
    return hand && ofHand(battle, hand);
  }
  if (named.is === 'jar') {
    const jar = battle.standing.find((one) => one.jar && one.from === named.of);
    return jar && ofJar(battle, jar);
  }
  if (named.is === 'toy') return toysToStrike(battle).find((one) => one.id === id);
  if (named.is === 'prison') {
    const prisoner = fighterOf(battle, named.who);
    return prisoner && ofPrison(battle, prisoner);
  }
  if (named.is === 'double') {
    const made = doubleOf(battle, named.of);
    return made && ofDouble(battle, made);
  }
  const who = fighterOf(battle, named.who);
  const on = who?.effects.find((one) => one.from === named.from && one.name === named.name && ownOf(one));
  return who && on && tieOn(who, on);
}

/**
 * The thing that holds somebody by an effect on that one, to be struck: one of its own, one of what a creature has, or
 * the hand of a spell.
 */
export function thingHolding(battle: Battle, who: Fighter, on: EffectOn): StruckThing | undefined {
  if (handOwnerOf(on.from) !== undefined) return thingIn(battle, on.from);
  const taken = thingTaken(on);
  if (!taken) return thingIn(battle, tieIdOf(who.id, on));
  const owner = fighterOf(battle, on.from);
  return owner && hadBy(battle, owner, taken.of, taken.nth);
}

/**
 * Everything on the board that may be struck but for walls: what holds each creature fast, what each has, of several
 * alike that hold nobody the one with the fewest hit points left alone, the hands of spells, the containers of souls,
 * and the toys that go about.
 */
export function thingsAbout(battle: Battle): StruckThing[] {
  const hands = handsAbout(battle).flatMap((one) => ofHand(battle, one) ?? []);
  const had = battle.fighters.flatMap((one) => [
    ...one.effects.flatMap((on) => tieOn(one, on) ?? []),
    ...(one.creature.things ?? []).flatMap(({ name }) => {
      const all = thingsLeft(one, name).flatMap((_, nth) => hadBy(battle, one, name, nth) ?? []);
      const free = all.filter(({ holds }) => !holds).sort((a, b) => a.hp - b.hp);
      return [...all.filter(({ holds }) => holds), ...free.slice(0, 1)];
    }),
  ]);
  return [...had, ...hands, ...jarsAbout(battle), ...toysToStrike(battle)];
}

/** Something of the place as a thing to be struck, or to have magic turned on it. */
export function ofFixture({ id, cells, hp, ac, takes, isMagic, dispelled, bursts }: Fixture): StruckThing {
  const spots = cells.map((at) => ({ at, span: 1 }));
  return {
    id,
    spots,
    hp,
    ac,
    takes,
    isPlain: !isMagic,
    ...(dispelled === undefined ? {} : { dispelled }),
    ...(bursts === undefined ? {} : { bursts }),
  };
}

/** Everything of the place that may be struck, as its doors are, or have magic turned on it (see `fixturesAbout`). */
export function thingsOfPlace(battle: Battle): StruckThing[] {
  return fixturesAbout(battle).map(ofFixture);
}

/** Every section of a wall that stands unbroken on the board, to be struck. */
export function thingsOfWalls(battle: Battle): StruckThing[] {
  return sectionsStanding(battle).map(ofSection);
}

/** What one a thing keeps hold of may be held by: that itself, and whoever it is of. */
export function holdersOf({ id, of }: StruckThing): string[] {
  return of === undefined ? [id] : [id, of];
}

/** Whether one that something may be turned on is a thing, and no creature. */
export function isStruckThing(one: Fighter | StruckThing): one is StruckThing {
  return 'takes' in one;
}

/**
 * The things an area does its harm to where it harms things too: the unbroken sections of walls that stand on any of
 * some cells, those of walls that are no magic alone where it is only such things that are harmed; the webs that hold
 * somebody there, as nobody wears or carries those; what there is of the place itself; the toys that go about there; and
 * the hands of spells and the containers of souls there, where what is magic is harmed too.
 */
export function thingsIn(battle: Battle, cells: readonly number[], plainOnly: boolean): StruckThing[] {
  const made = plainOnly ? [] : [...handsIn(battle, cells), ...jarsIn(battle, cells)];
  const place = thingsOfPlace(battle).filter(
    ({ hp, isPlain, spots }) => hp > 0 && (isPlain || !plainOnly) && spots.some(({ at }) => cells.includes(at))
  );
  const toys = toysToStrike(battle).filter(({ spots }) => spots.some(({ at }) => cells.includes(at)));
  return [...sectionsIn(battle, cells, plainOnly).map(ofSection), ...tiesIn(battle, cells), ...place, ...made, ...toys];
}

/** The hands of spells whose space lies on any of some cells. */
function handsIn(battle: Battle, cells: readonly number[]): StruckThing[] {
  const on = new Set(cells);
  return handsAbout(battle)
    .filter((one) => footprintOf(battle.ground.grid, handSpaceOf(one)).some((cell) => on.has(cell)))
    .flatMap((one) => ofHand(battle, one) ?? []);
}

/** The containers of souls that stand on any of some cells. */
function jarsIn(battle: Battle, cells: readonly number[]): StruckThing[] {
  return jarsAbout(battle).filter(({ spots }) => spots.some(({ at }) => cells.includes(at)));
}

/** What of its own holds somebody whose space lies on any of some cells, on the ground. */
function tiesIn(battle: Battle, cells: readonly number[]): StruckThing[] {
  const on = new Set(cells);
  return battle.fighters
    .filter((one) => one.within === undefined && footprintOf(battle.ground.grid, one).some((cell) => on.has(cell)))
    .flatMap((one) => one.effects.flatMap((each) => tieOn(one, each) ?? []));
}

/**
 * Where a thing is struck at from somewhere, how far off that is and what is before it: the nearest of where it may be
 * struck, of those with nothing in the way where there is any, and of those as near the one with the least before it.
 */
export function spotOf(
  battle: Battle,
  from: Footing,
  { spots, section }: StruckThing
): { at: Footing; feet: number; cover: 0 | 2 | 5 } {
  const { ground } = battle;
  const clear = section ? spots : spots.filter((one) => hasLine(ground, from, one));
  return (clear.length > 0 ? clear : spots)
    .map((at) => ({ at, feet: feetBetween(ground.grid, from, at), cover: coverAt(battle, from, at) }))
    .reduce((best, one) => (one.feet < best.feet || (one.feet === best.feet && one.cover < best.cover) ? one : best));
}

/**
 * Deals damage to a thing, as it takes each kind (see `harmSection` for a section of a wall). What holds somebody and
 * is left with no hit points holds that one no more. Everything goes through the double of somebody.
 */
export function harmThing(battle: Battle, struck: StruckThing, parts: readonly DamagePart[], from: HarmFrom): Beat[] {
  if (struck.section) return harmSection(battle, struck.section, parts, from);
  if (doubledOf(struck.id) !== undefined) return goThroughDouble(battle, struck.id, from.by);
  const left = thingIn(battle, struck.id)?.hp;
  if (left === undefined) return [];
  const shown = thingParts(battle, struck.takes, parts, from);
  const sum = shown.reduce((all, { amount }) => all + amount, 0);
  const hp = Math.max(0, left - sum);
  const isParted = part(battle, struck.id, shown);
  const told: Beat = {
    is: 'struck',
    who: struck.id,
    ...(from.by ? { by: from.by } : {}),
    name: from.name,
    amount: sum,
    parts: shown,
    hp,
    broken: hp <= 0 || isParted,
    ...thrownOf(...parts.map((one) => one.thrown)),
  };
  return [told, ...leaveWith(battle, struck.id, hp, isParted)];
}

/**
 * Parts what holds somebody by as much of the damage it was dealt as parts it, and answers whether it has it hold that
 * one no more (see `ThingAsked.parts`).
 */
function part(battle: Battle, id: string, dealt: readonly { type: DamageKind; amount: number }[]): boolean {
  const own = tieNamed(battle, id)?.own;
  if (!own?.parts) return false;
  const { type, hp } = own.parts;
  own.parted = dealt.reduce((sum, one) => sum + (one.type === type ? one.amount : 0), own.parted ?? 0);
  return own.parted >= hp;
}

/** What holds somebody by an effect, by the name that goes by as a target: whom, by which effect, and what is left of it. */
function tieNamed(battle: Battle, id: string): { who: Fighter; on: EffectOn; own: ThingLeft } | undefined {
  const named = thingOfId(id);
  const who = named?.is === 'tie' ? fighterOf(battle, named.who) : undefined;
  if (named?.is !== 'tie' || !who) return undefined;
  const on = who.effects.find((one) => one.from === named.from && one.name === named.name && ownOf(one));
  const own = on && ownOf(on);
  return own && { who, on, own };
}

/** Has a thing that is no section of a wall be left with so many hit points, with what comes of it being broken. */
function leaveWith(battle: Battle, id: string, hp: number, isParted = false): Beat[] {
  const named = thingOfId(id);
  if (named?.is === 'had') {
    const owner = fighterOf(battle, named.of);
    return owner ? wearThing(battle, owner, named.name, named.nth ?? 0, hp) : [];
  }
  if (named?.is === 'jar') {
    const jar = battle.standing.find((one) => one.jar && one.from === named.of)?.jar;
    if (jar) jar.hp = hp;
    return [];
  }
  if (named?.is === 'prison' || named?.is === 'double') return [];
  if (named?.is === 'toy') return hp > 0 ? [] : breakToy(battle, named.at);
  if (named?.is === 'fixture') {
    wearFixture(battle, id, hp);
    return [];
  }
  if (named?.is === 'hand') {
    const standing = battle.standing.find((one) => one.hand && one.from === named.of);
    if (!standing?.hand) return [];
    standing.hand.hp = hp;
    return hp > 0 ? [] : endSpell(battle, named.of, standing.spell);
  }
  const tie = tieNamed(battle, id);
  if (!tie) return [];
  const { who, on, own } = tie;
  const isOfIt = (one: EffectOn): boolean => one === on || (own.whole !== undefined && ownOf(one)?.whole === own.whole);
  for (const { effects } of battle.fighters)
    for (const one of effects) if (isOfIt(one)) one.thing = { ...ownOf(one)!, hp };
  if (hp <= 0) {
    breakTie(battle, on.name);
    return battle.fighters.flatMap((one) => dropEffects(one, isOfIt));
  }
  return isParted ? dropEffects(who, (one) => one === on) : [];
}

/**
 * Deals things what a save asked of them deals: a thing has no ability to make a save with, and fails it (as the newer
 * books have it, which the older are read by here), taking it all, with the rolls thrown for everything it is dealt to.
 */
export function harmThings(
  battle: Battle,
  source: Fighter,
  struck: readonly StruckThing[],
  effect: HitEffect | undefined,
  from: HarmFrom,
  when: EffectWhen,
  draw: Draw
): Beat[] {
  if (!effect?.damage) return [];
  return struck.flatMap((one) =>
    harmThing(battle, one, partsOf(battle, effect, source, undefined, when, draw, sectionKindOf(one.takes)), from)
  );
}

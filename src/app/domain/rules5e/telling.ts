import { type Aura, aurasAbout } from '@axe/domain/rules5e/auras';
import { type Battle, type Beat, type Fighter, isUp, KEPT_WHEN, type KeptWhen } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine, hasSight } from '@axe/domain/rules5e/battle-ground';
import { isUnfound } from '@axe/domain/rules5e/closed-minds';
import { COMPASS, type CompassWay } from '@axe/domain/rules5e/compelled';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { CREATURE_TYPES } from '@axe/domain/rules5e/creature-types';
import {
  cellsOfSnare,
  everybody,
  feetToSpot,
  hiddenTraps,
  nearestOf,
  type Quarry,
  type Sought,
  SOUGHT_THINGS,
  spotsOf,
} from '@axe/domain/rules5e/floor-facts';
import { type Identified, identify } from '@axe/domain/rules5e/identifying';
import { hasInformant, type Informant } from '@axe/domain/rules5e/informants';
import type { Thought } from '@axe/domain/rules5e/reading-minds';
import type { DamageKind, Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import type { SnareKind } from '@axe/domain/rules5e/snares';
import { knowsOf } from '@axe/domain/rules5e/trodden-ground';

/**
 * What a spell may be asked besides after something: which kind of creature is the most common, and whose lore it is.
 */
const ASKED_OF_MANY = ['commonBeast', 'commonPeople', 'legends'] as const;
/** What a spell may be asked that nothing on a floor tells, so that whoever runs the adventure answers it. */
const ASKED_OF_MASTER = ['commonPlant', 'minerals', 'settlements', 'portals', 'planes'] as const;
/** What may set a glyph off: one it does not spare stepping on it, or coming so near it, in feet. */
export const TRIGGERS = ['steps', 'within10', 'within20', 'within30', 'within60'] as const;
export type GlyphTrigger = (typeof TRIGGERS)[number];
export const QUESTIONS = [...ASKED_OF_MANY, ...ASKED_OF_MASTER, ...TRIGGERS, ...KEPT_WHEN] as const;
/** Something a spell may be asked. */
export type Question = Sought | (typeof QUESTIONS)[number];

/** Whether something named is what sets a glyph off, or what a spell kept in another waits for, and no question. */
function isTrigger(one: Question): one is GlyphTrigger | KeptWhen {
  return ([...TRIGGERS, ...KEPT_WHEN] as readonly Question[]).includes(one);
}

/** Whether a name is that of something a spell may be asked. */
export function isQuestion(name: string): name is Question {
  return ([...QUESTIONS, ...SOUGHT_THINGS, ...CREATURE_TYPES] as readonly string[]).includes(name);
}

/**
 * What a caster asks of a spell that answers questions: some of those it may be asked, and others in words of its own.
 */
export interface Asked {
  readonly of: readonly Question[];
  readonly words: readonly string[];
}

/** What a spell may be asked by its caster: so many questions at the most, and others in words where it takes those. */
export interface Asking {
  readonly of: readonly Question[];
  readonly most: number;
  readonly words?: true;
  /**
   * What is said with it, where it is not a question: what another is to do, or what is to end the spell, in words, or
   * what sets off a glyph, or what a spell kept in another waits for.
   */
  readonly says?: 'deed' | 'ending' | 'trigger' | 'when' | 'message' | 'memory' | 'image' | 'place' | 'wish';
  /** Whether it is cast with nothing said as well. */
  readonly mayOmit?: true;
}

/** The longest question in words, in characters. */
export const LONGEST_QUESTION = 200;

/**
 * What a spell asks after for its caster, told of once as it is cast: what danger the traps in sight of it are
 * (`traps`), how going to a place would turn out (`omen`), where the nearest of what it is asked after is (`where`),
 * how far off besides where it is told `exact`ly, what spells are on somebody (`spells`), what about it bears magic
 * (`auras`), what an `item` is, or what its caster asks it (`answers`), of the land about alone where it speaks `ofLand`, and with a yes or a no where it says no more than
 * that. One whose asking `again` before a long rest may fail either stays `silent` then or tells what comes to mind at
 * `random`.
 */
export type Telling = { readonly again?: 'random' | 'silent' } & (
  | { readonly what: 'traps' | 'omen' | 'spells' | 'auras' }
  | { readonly what: 'item'; readonly item: string }
  /** Of what is `living`, a kind of beast or plant is named as it is cast (see `seekWaysOf`). */
  | {
      readonly what: 'where';
      readonly of: readonly Quarry[] | 'living';
      readonly exact?: true;
      readonly within?: number;
    }
  | ({
      readonly what: 'answers';
      readonly yesOrNo?: true;
      readonly ofLand?: true;
      readonly from?: Informant;
    } & Asking)
);

/** What the caster of a spell may ask it, or nothing where it answers no questions of theirs. */
export function askingOf({ works, fail, endsWhen, says }: Spell): Asking | undefined {
  if (says) return { of: [], most: 1, words: true, says, mayOmit: true };
  if (fail?.gives?.worded) return { of: [], most: 1, words: true, says: 'deed' };
  if (endsWhen)
    return { of: [], most: 1, words: true, says: 'ending', ...(endsWhen === 'may' ? { mayOmit: true } : {}) };
  if (works?.does === 'inscribes') return { of: TRIGGERS, most: 1, says: 'trigger', mayOmit: true };
  if (works?.does === 'keeps')
    return { of: KEPT_WHEN.filter((one) => one !== 'said'), most: 1, words: true, says: 'when', mayOmit: true };
  if (works?.does !== 'tells' || works.telling.what !== 'answers') return undefined;
  const { of, most, words } = works.telling;
  return { of, most, ...(words ? { words } : {}) };
}

/** Whether a spell may be asked all of that at once: something, no more than it answers, and nothing it does not. */
export function mayAsk({ of, most, words }: Asking, asked: Asked): boolean {
  const count = asked.of.length + asked.words.length;
  if (count < 1 || count > most || new Set(asked.of).size < asked.of.length) return false;
  if (!asked.of.every((one) => of.includes(one))) return false;
  return asked.words.every((one) => words === true && one.trim() !== '' && one.length <= LONGEST_QUESTION);
}

/** How going somewhere would turn out: well, ill, both of them, or neither. */
export const OMENS = ['weal', 'woe', 'both', 'neither'] as const;
export type Omen = (typeof OMENS)[number];

/** One thing a spell has told its caster. */
export type Learnt =
  /** The traps sensed: what dangers those built are, and what spells were laid for whoever comes there, where any were. */
  | { readonly is: 'traps'; readonly kinds: readonly SnareKind[]; readonly spells?: readonly string[] }
  | { readonly is: 'omen'; readonly omen: Omen }
  | {
      readonly is: 'where';
      readonly of: Quarry;
      readonly way?: CompassWay;
      readonly feet?: number;
      readonly here?: true;
    }
  | { readonly is: 'none'; readonly of: Question | Quarry }
  | { readonly is: 'whether'; readonly of: Sought; readonly any: boolean }
  | { readonly is: 'spells'; readonly on: string; readonly spells: readonly string[] }
  | { readonly is: 'auras'; readonly auras: readonly Aura[] }
  | ({ readonly is: 'item' } & Identified)
  /** How many minds are felt about that are out of sight, what is on the mind of one read, or that it tells nothing. */
  | { readonly is: 'minds'; readonly many: number }
  | { readonly is: 'mind'; readonly of: string; readonly deep?: true; readonly thoughts: readonly Thought[] }
  | { readonly is: 'mindless'; readonly of: string }
  /** Which creature of a kind there is most of about, by its id. */
  | { readonly is: 'common'; readonly of: 'commonBeast' | 'commonPeople'; readonly creature: string }
  /** What whoever runs the adventure is to answer, and whether that is to be of no worth. */
  | { readonly is: 'asked'; readonly of: Question; readonly astray?: true }
  | { readonly is: 'asked'; readonly words: string; readonly astray?: true }
  | {
      readonly is: 'legend';
      readonly type: CreatureType;
      readonly weak: readonly DamageKind[];
      readonly proof: readonly DamageKind[];
    }
  /** Nothing at all: no legend is about, no answer comes, or the land is not nature's own. */
  | { readonly is: 'nothing'; readonly why: 'legend' | 'silence' | 'built' | 'informant' };

/** How near a place whatever turns going there to good or ill is, in feet. */
const OMEN_FEET = 30;
/** How many of a hundred each casting after the first adds to the odds of no true answer. */
const EACH_AGAIN = 25;
/** How far off, in feet, the land about is known of where it is underground. */
const LAND_FEET = 300;

/** What a spell a caster asks something of counts its castings by, till the next long rest. */
function askedOf({ id }: Spell): string {
  return `asked:${id}`;
}

/**
 * What a spell that asks after something tells its caster, pointed at a place or at somebody where it is, or `asked`
 * what its caster asks it; the first it may be asked where nothing is told of that.
 */
export function tellOf(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  {
    at = caster.at,
    target = caster,
    asked,
  }: { readonly at?: number; readonly target?: Fighter; readonly asked?: Asked },
  draw: Draw
): Beat[] {
  const { works } = spell;
  if (works?.does !== 'tells') return [];
  const tell = (learnt: Learnt): Beat => ({ is: 'learns', who: caster.id, name: spell.id, learnt });
  const { telling } = works;
  const { again } = telling;
  const asking = askingOf(spell);
  const told = asked ?? { of: asking?.of.slice(0, asking.most) ?? [], words: [] };
  if (again) {
    const times = caster.used[askedOf(spell)] ?? 0;
    caster.used[askedOf(spell)] = times + 1;
    if (times > 0 && rollDie(100, draw) <= times * EACH_AGAIN) {
      return again === 'silent' ? [tell({ is: 'nothing', why: 'silence' })] : atRandom(telling, told, draw).map(tell);
    }
  }
  if (telling.what === 'answers') return answersTo(battle, caster, telling, told).map(tell);
  return learntBy(battle, caster, spell, telling, { at, target }).map(tell);
}

/**
 * What a spell answers to what it is asked, by what there is on the floor; the rest is for whoever runs the adventure.
 */
function answersTo(
  battle: Battle,
  caster: Fighter,
  { yesOrNo, ofLand, from }: Extract<Telling, { what: 'answers' }>,
  { of, words }: Asked
): Learnt[] {
  if (from && !hasInformant(battle, caster, from)) return [{ is: 'nothing', why: 'informant' }];
  if (ofLand && !battle.floor?.natural) return [{ is: 'nothing', why: 'built' }];
  const within = ofLand ? LAND_FEET : undefined;
  const answers = of.flatMap((one): Learnt[] => {
    if (isTrigger(one)) return [];
    if (isOfMaster(one)) return [{ is: 'asked', of: one }];
    if (one === 'legends') return legendsOn(battle, caster);
    if (one === 'commonBeast' || one === 'commonPeople') return [mostCommon(battle, caster, one, within)];
    if (yesOrNo) return [{ is: 'whether', of: one, any: spotsOf(battle, caster, one).length > 0 }];
    return [whereIs(battle, caster, one, within)];
  });
  return [...answers, ...words.map((one): Learnt => ({ is: 'asked', words: one }))];
}

function isOfMaster(one: Question): one is (typeof ASKED_OF_MASTER)[number] {
  return (ASKED_OF_MASTER as readonly string[]).includes(one);
}

/** Which beasts, or which folk that talk, there are the most of within so many feet of somebody. */
function mostCommon(battle: Battle, caster: Fighter, of: 'commonBeast' | 'commonPeople', within = Infinity): Learnt {
  const count = new Map<string, number>();
  for (const { fighter, cells } of spotsOf(battle, caster, 'foes')) {
    if (!fighter || feetToSpot(battle, caster, { cells, fighter }).feet > within) continue;
    const { id, type, tongues = [] } = fighter.creature;
    if (of === 'commonBeast' ? type === 'beast' : type !== 'beast' && tongues.length > 0) {
      count.set(id, (count.get(id) ?? 0) + 1);
    }
  }
  const [most] = [...count].sort(([, a], [, b]) => b - a);
  return most ? { is: 'common', of, creature: most[0] } : { is: 'none', of };
}

/** What is truly to be told. */
function learntBy(
  battle: Battle,
  caster: Fighter,
  spell: Pick<Spell, 'id'>,
  asked: Exclude<Telling, { what: 'answers' }>,
  { at, target }: { readonly at: number; readonly target: Fighter }
): Learnt[] {
  switch (asked.what) {
    case 'traps':
      return [{ is: 'traps', ...trapsInSight(battle, caster) }];
    case 'omen':
      return [{ is: 'omen', omen: omenAt(battle, caster, at) }];
    case 'spells':
      return [{ is: 'spells', on: target.id, spells: spellsOn(battle, target) }];
    case 'auras':
      return [{ is: 'auras', auras: aurasAbout(battle, caster, spell.id) }];
    case 'item':
      return [{ is: 'item', ...identify(battle, caster, asked.item) }];
    case 'where':
      if (asked.of === 'living') return [];
      return asked.of.map((of) => whereIs(battle, caster, of, asked.within, asked.exact));
  }
}

/** Where the nearest of what is asked after is, and how far off where that is told `exact`ly. */
function whereIs(battle: Battle, caster: Fighter, of: Quarry, within?: number, exact?: true): Learnt {
  const nearest = nearestOf(battle, caster, of, within);
  if (!nearest) return { is: 'none', of };
  const { way, feet } = nearest;
  return { is: 'where', of, ...(way ? { way } : { here: true }), ...(exact ? { feet } : {}) };
}

/** The spell that lets its caster know of whoever comes where it was laid, which is none that harms anybody. */
const ALARM = 'alarm';

/**
 * What dangers the traps are that somebody has a line of sight to within the range of the spell: those built, and those
 * laid by a spell for whoever comes there, as a glyph is, or an alarm, that it does not know of.
 */
function trapsInSight(battle: Battle, caster: Fighter): Omit<Extract<Learnt, { is: 'traps' }>, 'is'> {
  const { grid } = battle.ground;
  const sees = (cells: readonly number[]): boolean =>
    cells
      .map((at) => ({ at, span: 1 }))
      .some((to) => feetBetween(grid, caster, to) <= TRAPS_FEET && hasSight(battle.ground, caster, to));
  const set = hiddenTraps(battle).filter((snare) => sees(cellsOfSnare(snare)));
  const needles = (battle.floor?.things() ?? []).filter(({ needle, cells }) => needle && sees(cells));
  const laid = battle.standing.filter(
    (one) =>
      one.from !== caster.id &&
      (one.spell === ALARM || !knowsOf(battle, one, caster)) &&
      sees([...(one.cells ?? []), ...(one.centre === undefined ? [] : [one.centre])])
  );
  const spells = [...new Set(laid.map(({ spell }) => spell))];
  return {
    kinds: [...new Set([...set.map(({ kind }) => kind), ...needles.map((): SnareKind => 'needle')])],
    ...(spells.length > 0 ? { spells } : {}),
  };
}

/** How far off traps are sensed, in feet. */
const TRAPS_FEET = 120;

/**
 * How going to a place would turn out in the half an hour that follows: ill, where foes are about it or a trap nobody
 * knows of; well, where there is anything worth having, or a spring that heals.
 */
function omenAt(battle: Battle, caster: Fighter, at: number): Omen {
  const place = { at, span: 1 };
  const isAbout = (of: Sought): boolean =>
    spotsOf(battle, caster, of).some(
      (spot) =>
        feetToSpot(battle, place, spot).feet <= OMEN_FEET &&
        spot.cells.some((cell) => hasLine(battle.ground, place, { at: cell, span: 1 }))
    );
  const [isIll, isWell] = [isAbout('foes') || isAbout('traps'), isAbout('riches') || isAbout('holyFountain')];
  if (isIll) return isWell ? 'both' : 'woe';
  return isWell ? 'weal' : 'neither';
}

/** Whoever about is a legend: what kind of creature it is, and what hurts it the more or not at all. */
function legendsOn(battle: Battle, { id: by, side }: Fighter): Learnt[] {
  const legends = everybody(battle)
    .filter((one) => isUp(one) && one.side !== side && (one.creature.legendary?.length ?? 0) > 0)
    .filter((one) => !isUnfound(battle, one, { by, divines: true }, ['kind']));
  if (legends.length < 1) return [{ is: 'nothing', why: 'legend' }];
  return legends.map(({ creature: { type, vulnerable = [], immune = [] } }) => ({
    is: 'legend',
    type,
    weak: vulnerable,
    proof: immune.filter((kind) => kind !== 'nonmagical'),
  }));
}

/** The spells somebody is under, each once. */
function spellsOn(battle: Battle, { effects }: Fighter): string[] {
  return [...new Set(effects.flatMap(({ name }) => (battle.spellOf(name) ? [name] : [])))];
}

/**
 * What comes to mind of itself, in place of true answers: a way off for what is asked after, an omen otherwise, and no
 * worth in what whoever runs the adventure answers.
 */
function atRandom(telling: Telling, { of, words }: Asked, draw: Draw): Learnt[] {
  if (telling.what !== 'answers') return [{ is: 'omen', omen: OMENS[rollDie(OMENS.length, draw) - 1] }];
  return [
    ...of.map((one): Learnt => {
      if (!isSought(one)) return { is: 'asked', of: one, astray: true };
      return { is: 'where', of: one, way: COMPASS[rollDie(COMPASS.length, draw) - 1] };
    }),
    ...words.map((one): Learnt => ({ is: 'asked', words: one, astray: true })),
  ];
}

function isSought(one: Question): one is Sought {
  return !(QUESTIONS as readonly string[]).includes(one);
}

import { type AskAbout, type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, RollAid, RolledAgain, RollShown } from '@axe/domain/rules5e/battle';
import { canAct, canReact, fighterOf, homeOf, isUp, orderIn, takeReaction } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { bendsFreely } from '@axe/domain/rules5e/bending';
import { canSee, isProofAgainst, traitOf } from '@axe/domain/rules5e/conditions';
import { isFavoredFoe } from '@axe/domain/rules5e/favored-foes';
import { isAtHand } from '@axe/domain/rules5e/grips';
import { hears } from '@axe/domain/rules5e/hushed';
import { INSPIRATION, isInspired, spendInspiration } from '@axe/domain/rules5e/inspiration';
import { rolledInspired, throwFor } from '@axe/domain/rules5e/inspired-dice';
import { rollForLast, spareCharges } from '@axe/domain/rules5e/item-charges';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { resistancesOf } from '@axe/domain/rules5e/lairs';
import { atLeast, type LeastRolled } from '@axe/domain/rules5e/least-rolls';
import { storeNamed } from '@axe/domain/rules5e/magic-items';
import type {
  Ability,
  ConditionName,
  CreatureTrait,
  Mending,
  TestKind,
  TraitName,
} from '@axe/domain/rules5e/rules-data';
import {
  averageOf,
  chanceOfDice,
  chanceOfFace,
  type DiceThrown,
  type Draw,
  rollD20,
  rollDice,
  rollDie,
  type RollMode,
} from '@axe/domain/rules5e/rules-dice';
import { mostUsesOf } from '@axe/domain/rules5e/stores';

/** The least chance of it coming off at which somebody left to itself spends what lets it mend a test of its side. */
const WORTH_ANOTHER = 0.4;
/** The same for spoiling one of the other side's, or helping one with what helps either. */
const WORTH_SPOILING = 0.5;
/** Every d20 test there is. */
const ALL_TESTS: readonly TestKind[] = ['attack', 'check', 'save'];

/** A d20 somebody rolled, with the die of it that was rolled again. */
export interface TestRoll {
  readonly faces: number[];
  readonly face: number;
  readonly again?: RolledAgain;
}

/** A d20 test as it came up, and what it takes for it to come off. */
export interface TestRolled {
  readonly kind: TestKind;
  readonly mode: RollMode;
  readonly rolled: TestRoll;
  /** What is added to the die, the dice of the boons on whoever rolled counted in, and those dice. */
  readonly added: number;
  readonly boons?: readonly DiceThrown[];
  readonly aids?: readonly RollAid[];
  /** What it has to come to; nothing where nobody knows that yet, as of the first roll of a contest. */
  readonly dc?: number;
  /** The least face an attack is a critical hit on. */
  readonly critFrom?: number;
  /** The English name of the attack, or of what the test is against, and whom that is at or from. */
  readonly name?: string;
  readonly at?: string;
  readonly ability?: Ability;
  readonly skill?: string;
  /** Whether it is the save of one who is dying. */
  readonly dying?: boolean;
  /** Whether it is the attack roll of a spell. */
  readonly spell?: boolean;
  /** Whether what it is a save against is a spell aimed at whoever makes it alone. */
  readonly alone?: boolean;
  /** Whether failing it is bad enough to spend what there is few of. */
  readonly grave?: boolean;
  /** The conditions failing it brings. */
  readonly brings?: readonly ConditionName[];
  /** Whether it is the save one makes to go on concentrating. */
  readonly holds?: boolean;
  /** What it comes to at the least, by what of whoever rolled it. */
  readonly least?: readonly LeastRolled[];
  /** Whether it fails whatever it comes to, and whether nothing at all comes of what is done about it. */
  readonly lost?: boolean;
  readonly settled?: boolean;
}

/** What a d20 test came to once everybody has done about it what they would. */
export interface TestSettled {
  readonly roll: RollShown;
  /** The face the die it stands by has. */
  readonly face: number;
  /** Whether it comes off; nothing where nobody knows yet what it has to come to. */
  readonly made?: boolean;
  /** Whether it was made to come off whatever it came to. */
  readonly chosen: boolean;
}

/** A test while things are done about it. */
interface Standing {
  mode: RollMode;
  faces: number[];
  face: number;
  added: number;
  boons: readonly DiceThrown[];
  again?: RolledAgain;
  aids: readonly RollAid[];
  chosen: boolean;
  /** How many times it has been rolled again, so that those who let it be are asked about the new roll. */
  thrown: number;
}

/** One of the dice added to a roll: which of those thrown together, and which die among them. */
interface DieAt {
  readonly roll: number;
  readonly nth: number;
}

/** Something somebody has that does something about a test. */
interface Mender {
  /** What it goes by among all there is to do about the same test. */
  readonly id: string;
  readonly fighter: Fighter;
  readonly name: string;
  readonly mending: Mending;
  /** Whether it has any die of the roll thrown again, those added to it as well as the d20 (see `eachDie`). */
  readonly anyDie?: true;
  /** Which of the dice added to the roll it has thrown again, where that is not the d20. */
  readonly die?: DieAt;
  /** How many uses are left, where they are counted. */
  readonly left?: number;
  /** Whether one left to itself spends it at such a chance of its turning the test. */
  readonly isWorth: (test: TestRolled, odds: number) => boolean;
  readonly spend: () => void;
}

/**
 * What some traits, which the books' own creatures have by a name, do about a test, and how often where they do not
 * say.
 */
const KNOWN: Partial<Readonly<Record<TraitName, (trait: CreatureTrait) => { mending: Mending; most?: number }>>> = {
  indomitable: ({ bonus }) => ({ mending: { tests: ['save'], how: 'again', ...(bonus ? { plus: bonus } : {}) } }),
  legendaryResistance: () => ({ mending: { tests: ['save'], how: 'comes' } }),
  savesAnyway: ({ save }) => ({
    mending: { tests: ['save'], how: 'comes', reaction: true, ...(save ? { save } : {}) },
  }),
};
/** Those of them spent on any save that is grave, however little hope there is. */
const LAST_RESORTS: readonly (TraitName | undefined)[] = ['indomitable', 'legendaryResistance'];

/**
 * Has a d20 that came up a 1 rolled again by one with luck, who has no say in it as nothing is worse than a 1; the new
 * roll stands. Of two d20s it is the one that came up so, whichever of them counts.
 */
export function againByLuck(fighter: Fighter, mode: RollMode, rolled: TestRoll, draw: Draw): TestRoll {
  const luck = rolled.faces.includes(1) ? traitOf(fighter, 'luck') : undefined;
  if (!luck) return rolled;
  return { ...dieAgain(mode, rolled, draw), again: { by: luck.name, from: 1 } };
}

/** A d20 test with one die of it rolled again: of two the lower, which there is the most to gain by either way. */
function dieAgain(mode: RollMode, { faces }: Pick<TestRoll, 'faces'>, draw: Draw): { faces: number[]; face: number } {
  const at = faces.indexOf(Math.min(...faces));
  const anew = faces.map((one, index) => (index === at ? rollDie(20, draw) : one));
  return { faces: anew, face: mode === 'advantage' ? Math.max(...anew) : Math.min(...anew) };
}

/**
 * The one place everything done about a d20 test after the die has come up goes through: what whoever rolled it may do
 * about it, and then the others in the order they act in, each of them asked or settling it for themselves (see
 * `decide`). What has to be settled on before it is told whether the test comes off comes first, and is asked whether
 * it does or not. One who lets the test be is asked no second time, unless it is rolled again or turns out otherwise.
 * No die is thrown where nobody does anything.
 */
export function afterTest(battle: Battle, who: Fighter, test: TestRolled, draw: Draw): TestSettled {
  const standing: Standing = {
    mode: test.mode,
    ...test.rolled,
    added: test.added,
    boons: test.boons ?? [],
    aids: test.aids ?? [],
    chosen: false,
    thrown: 0,
  };
  const passed = new Set<string>();
  const added = new Set<string>();
  for (;;) {
    const turn = test.settled ? null : nextToAct(battle, who, test, standing, passed, added);
    if (!turn) break;
    const { fighter, menders, isTold, key } = turn;
    const pick = decide(
      battle,
      fighter,
      aboutTest(who, test, standing, isTold),
      menders.map((one) => optionOf(one, fighter, who, standing)),
      () => menders.find((one) => isMeant(one, who) && one.isWorth(test, oddsOf(one, who, test, standing)))?.id ?? PASS
    );
    const mender = menders.find(({ id }) => id === pick);
    if (!mender) {
      passed.add(key);
      continue;
    }
    mend(battle, mender, who, test, standing, draw);
    if (mender.mending.dice || mender.mending.spells) added.add(`${fighter.id}/${mender.name}`);
  }
  const { faces, face, mode, again, boons, aids, chosen } = standing;
  const raised = [...aids, ...raisedBy(test, standing)];
  return {
    face,
    made: comesOff(test, standing),
    chosen,
    roll: {
      faces,
      mode,
      bonus: standing.added,
      total: totalOf(test, standing),
      ...(again ? { again } : {}),
      ...(boons.length > 0 ? { boons } : {}),
      ...(raised.length > 0 ? { aids: raised } : {}),
    },
  };
}

/** What a test comes to as it stands, which is no less than what the one who rolled it has it come to. */
function totalOf({ least = [] }: TestRolled, { face, added }: Standing): number {
  return atLeast(face, added, least);
}

/** What had a test come to more than its die and what is added to that did. */
function raisedBy({ least = [] }: TestRolled, { face, added }: Standing): RollAid[] {
  const total = atLeast(face, added, least);
  if (total <= face + added) return [];
  const by = least.find((one) => atLeast(face, added, [one]) === total);
  if (!by) return [];
  return [{ by: by.by, ...(by.die === undefined ? { least: { total } } : { from: face, least: { die: by.die } }) }];
}

/** Whether a test comes off as it stands: an attack never on a 1, and always on a face it is a critical hit on. */
function comesOff(test: TestRolled, standing: Standing): boolean | undefined {
  const { kind, dc, critFrom = 20, lost } = test;
  const { face, chosen } = standing;
  if (chosen) return true;
  if (lost) return false;
  if (dc === undefined) return undefined;
  if (kind === 'attack' && (face === 1 || face >= critFrom)) return face !== 1;
  return totalOf(test, standing) >= dc;
}

/** Whoever is the next that may do something about a test and has not let it be, with all they may. */
function nextToAct(
  battle: Battle,
  who: Fighter,
  test: TestRolled,
  standing: Standing,
  passed: ReadonlySet<string>,
  added: ReadonlySet<string>
): { fighter: Fighter; menders: readonly Mender[]; isTold: boolean; key: string } | null {
  const made = comesOff(test, standing);
  const isUntold = ({ untold, anyTime }: Mending): boolean =>
    untold === true || (anyTime === true && made === undefined);
  const others = orderIn(battle).flatMap((id) => (id === who.id ? [] : (fighterOf(battle, id) ?? [])));
  for (const isTold of [false, true]) {
    if (isTold && made === undefined) return null;
    for (const fighter of [who, ...others]) {
      const key = `${fighter.id}/${isTold ? made : ''}/${standing.thrown}`;
      if (passed.has(key)) continue;
      const menders = mendersOf(battle, fighter)
        .filter(
          (one) =>
            isUntold(one.mending) !== isTold &&
            !added.has(`${fighter.id}/${one.name}`) &&
            bearsOnTest(battle, one, who, test) &&
            !isSureAnyway(one, who, test, standing)
        )
        .flatMap((one) => (one.anyDie ? eachDie(one, who, test, standing) : [one]))
        .filter((one) => !isTold || oddsOf(one, who, test, standing) > 0);
      if (menders.length > 0) return { fighter, menders, isTold, key };
    }
  }
  return null;
}

/**
 * What has any die of a roll thrown again, once for every die it may be: the d20, and each of those whoever rolled it
 * threw with that, to add to it or to take off, the likeliest to turn the test first.
 */
function eachDie(mender: Mender, who: Fighter, test: TestRolled, standing: Standing): Mender[] {
  const thrown = standing.boons.slice(0, test.boons?.length ?? 0);
  const others = thrown.flatMap(({ faces, sides, less }, roll) =>
    faces.flatMap((face, nth) =>
      (less ? face > 1 : face < sides) ? [{ ...mender, id: `${mender.name}/${roll}/${nth}`, die: { roll, nth } }] : []
    )
  );
  const odds = (one: Mender): number => oddsOf(one, who, test, standing);
  return [...(Math.min(...standing.faces) < 20 ? [mender] : []), ...others].sort((a, b) => odds(b) - odds(a));
}

/** Whether what somebody has would help whoever rolled a test, and not spoil it. */
function helps({ fighter, mending: { how } }: Mender, who: Fighter): boolean {
  return how === 'takes' ? false : how === 'either' ? fighter.side === who.side : true;
}

/** Whether what somebody has does a test the good or the harm its side would have done to it. */
function isMeant(mender: Mender, who: Fighter): boolean {
  return helps(mender, who) === (mender.fighter.side === who.side);
}

/** Whether dice would make no difference to a test whatever they came to, as everybody sees by its face alone. */
function isSureAnyway(mender: Mender, who: Fighter, test: TestRolled, { face, chosen }: Standing): boolean {
  if (!mender.mending.dice) return false;
  if (test.lost || chosen) return true;
  if (test.kind !== 'attack') return false;
  return helps(mender, who) ? face === 1 : face >= (test.critFrom ?? 20);
}

/** Whether what somebody has does anything about a test of that sort, whoever's it is, from where it stands. */
function bearsOnTest(battle: Battle, mender: Mender, who: Fighter, test: TestRolled): boolean {
  const { tests, save, brings, spells, favored, against } = mender.mending;
  if (!tests.includes(test.kind) || (save && save !== test.ability) || (spells && !test.spell)) return false;
  if (brings && !brings.some((one) => test.brings?.includes(one))) return false;
  if (favored && !isOnFavored(battle, mender.fighter, test)) return false;
  if (against && !isAgainstAny(battle, against, who, test)) return false;
  return reachesTo(battle, mender, who);
}

/**
 * Whether a save is against a spell of one of some schools, or against what a creature of some kinds does to another:
 * going on concentrating is against neither.
 */
function isAgainstAny(
  battle: Battle,
  { schools = [], kinds = [], alone: isLone }: NonNullable<Mending['against']>,
  who: Fighter,
  { name = '', at, holds, alone }: TestRolled
): boolean {
  if (holds) return false;
  const spell = battle.spellOf(name);
  if (spell && !spell.notSpell && schools.includes(spell.school) && (alone || !isLone)) return true;
  const by = at === undefined ? undefined : fighterOf(battle, at);
  return by !== undefined && by !== who && countsAsOneOf(by.creature, kinds);
}

/** Whether a test is a roll of somebody's own turn at one it hunts before all others. */
function isOnFavored(battle: Battle, fighter: Fighter, { at }: TestRolled): boolean {
  const target = at === undefined ? undefined : fighterOf(battle, at);
  return battle.turn === fighter.id && target !== undefined && isFavoredFoe(fighter, target);
}

/**
 * Whether somebody may do what it has about what another rolls, by whose it is, how far off they are and its reaction.
 * One of its own that something has fight for the other side is a friend of its still, and a foe as well.
 */
function reachesTo(battle: Battle, { fighter, mending }: Mender, who: Fighter): boolean {
  const { whose, feet, sees, heard, reaction, able } = mending;
  const isWith = fighter.side === who.side;
  const isFriend = isWith || homeOf(fighter) === homeOf(who);
  const isMeant = whose === 'any' || (whose === 'foes' && !isWith) || (whose === 'friends' && isFriend);
  if (fighter === who ? whose === 'foes' : !isMeant) return false;
  if ((reaction && !canReact(fighter)) || (able && !canAct(fighter))) return false;
  if (heard && (!hears(battle, who, fighter) || isProofAgainst(battle, who, 'charmed', fighter.id))) return false;
  if (fighter === who) return true;
  if (!isUp(fighter) || (sees && !canSee(battle, fighter, who))) return false;
  return feet === undefined || feetBetween(battle.ground.grid, fighter, who) <= feet;
}

/**
 * What those near somebody take off a roll of damage it made, each of them asked or settling it for themselves, and the
 * telling of it. One left to itself does so to keep up one of its side whom that much damage would bring down.
 */
export function cutDamage(
  battle: Battle,
  roller: Fighter,
  target: Fighter | undefined,
  { name, total }: { readonly name: string; readonly total: number },
  draw: Draw
): { cut: number; beats: Beat[] } {
  let cut = 0;
  const beats: Beat[] = [];
  for (const id of orderIn(battle)) {
    const fighter = fighterOf(battle, id);
    const menders = fighter ? mendersOf(battle, fighter).filter((one) => one.mending.harm) : [];
    const ways = menders.filter((one) => cut < total && reachesTo(battle, one, roller));
    if (!fighter || ways.length < 1) continue;
    const about: AskAbout = {
      is: 'damage',
      who: roller.id,
      name,
      total: total - cut,
      ...(target && { at: target.id }),
    };
    const keepsUp = ({ mending: { dice = '' } }: Mender): boolean => {
      const hp = target?.side === fighter.side ? target.hp : 0;
      return total - cut >= hp && total - cut - averageOf(dice) < hp;
    };
    const options = ways.map((one) => optionOf(one, fighter, roller));
    const pick = decide(battle, fighter, about, options, () => ways.find(keepsUp)?.id ?? PASS);
    const way = ways.find((one) => one.id === pick);
    if (!way) continue;
    way.spend();
    beats.push({ is: 'use', who: fighter.id, name: way.name, as: 'reaction', targets: [roller.id] });
    const tell = (beat: Beat): void => void beats.push(beat);
    cut += throwFor(battle, fighter, way.mending.dice ?? '', way.name, draw, tell).total;
  }
  return { cut, beats };
}

/** Has whoever holds a spell by concentrating on it hold it no more, all it was cast for being done. */
function letGoOf(battle: Battle, { name, from, held }: EffectOn): void {
  const holder = held ? fighterOf(battle, from) : undefined;
  if (holder?.holding === name) holder.holding = undefined;
}

/** Everything somebody has left that does something about a d20 test, what is spent the most lightly first. */
function mendersOf(battle: Battle, fighter: Fighter): Mender[] {
  const menders: Mender[] = [];
  if (battle.edition === '5.2.1' && isInspired(battle, fighter)) {
    menders.push({
      id: INSPIRATION[battle.edition],
      name: INSPIRATION[battle.edition],
      fighter,
      mending: { tests: ALL_TESTS, how: 'again', oneDie: true, anyTime: true },
      anyDie: true,
      left: 1,
      isWorth: ({ kind, grave }, odds) => (kind !== 'save' || grave === true) && odds >= WORTH_ANOTHER,
      spend: () => spendInspiration(battle, fighter),
    });
  }
  for (const effect of fighter.effects) {
    const { aid: dice, aidFor } = effect.boon ?? {};
    if (!dice) continue;
    menders.push({
      id: effect.name,
      fighter,
      name: effect.name,
      mending: aidFor
        ? { tests: aidFor, how: 'add', dice, anyTime: true }
        : { tests: ALL_TESTS, how: 'add', dice, untold: battle.edition === '5.1' },
      isWorth: ({ dc }, odds) => (aidFor !== undefined && dc === undefined) || odds >= WORTH_ANOTHER,
      spend: () => {
        fighter.effects = fighter.effects.filter((one) => one !== effect);
        letGoOf(battle, effect);
      },
    });
  }
  for (const trait of [...(fighter.creature.traits ?? []), ...reactionsAbout(fighter)]) {
    const known = trait.does && KNOWN[trait.does]?.(trait);
    const mends = trait.mends ?? (known ? [known.mending] : []);
    if (mends.length < 1 || !isAtHand(fighter, trait)) continue;
    const key = trait.pool ?? trait.name;
    const most = perDayOf(battle, fighter, trait) ?? known?.most ?? mostUsesOf(fighter.creature, key);
    const isFree = trait.bends !== undefined && bendsFreely(battle, fighter);
    const cost = isFree ? 0 : (trait.cost ?? 1);
    const left = most === undefined ? undefined : most - (fighter.used[key] ?? 0);
    if (left !== undefined && left < cost) continue;
    for (const mending of mends) {
      menders.push({
        id: trait.name,
        fighter,
        name: trait.name,
        mending,
        ...(left === undefined ? {} : { left }),
        isWorth: worthOf(trait, mending, left),
        spend: () => {
          if (mending.reaction) takeReaction(fighter);
          if (left !== undefined && cost > 0) fighter.used[key] = (fighter.used[key] ?? 0) + cost;
          if (isFree) fighter.spent.bentFree = true;
        },
      });
    }
  }
  return menders.sort((one, other) => rankOf(one.mending) - rankOf(other.mending));
}

/** How often a day somebody has the use of a trait: of coming through a save as a legend does, more in its lair. */
function perDayOf({ ground }: Battle, fighter: Fighter, { does, perDay }: CreatureTrait): number | undefined {
  return does === 'legendaryResistance' ? resistancesOf(ground.grid, fighter, perDay) : perDay;
}

/** What a creature does about a d20 test that its book lists among its reactions, as what a trait lets it do is. */
function reactionsAbout({ creature: { reactions = [] } }: Fighter): CreatureTrait[] {
  return reactions.flatMap(({ name, text, perDay, ...one }) =>
    one.kind === 'reacts' && one.mends ? [{ name, text, mends: one.mends, ...(perDay ? { perDay } : {}) }] : []
  );
}

/** Gives back what somebody may do again as a turn of its own starts, or as it rolls for who acts first. */
export function renewUses(fighter: Fighter, when: NonNullable<CreatureTrait['renews']>): void {
  for (const { name, pool, renews } of fighter.creature.traits ?? []) {
    if (renews === when) delete fighter.used[pool ?? name];
  }
}

/** How soon one left to itself spends something, the soonest first. */
function rankOf({ how, keeps, oneDie }: Mending): number {
  if (keeps) return 0;
  return how === 'comes' ? 5 : how === 'twenty' ? 4 : how !== 'again' ? 1 : oneDie ? 2 : 3;
}

/**
 * When one left to itself spends what it has: what costs it nothing it will miss wherever there is any hope, and what
 * it has few of where that is likely enough to do, and on a save only where failing it would be grave.
 */
function worthOf(trait: CreatureTrait, { how, keeps }: Mending, left: number | undefined): Mender['isWorth'] {
  if (keeps || trait.renews === 'turn' || trait.does === 'savesAnyway' || left === undefined) return () => true;
  const isSpoiling = how === 'takes' || how === 'either';
  const least = LAST_RESORTS.includes(trait.does) ? 0 : isSpoiling ? WORTH_SPOILING : WORTH_ANOTHER;
  return ({ kind, grave }, odds) => (kind !== 'save' || grave === true) && odds >= least;
}

/**
 * The chance that what somebody has turns a test the way they want it, which is none where it goes that way already.
 */
function oddsOf(mender: Mender, who: Fighter, test: TestRolled, standing: Standing): number {
  if (comesOff(test, standing) === helps(mender, who)) return 0;
  const { how, dice, plus = 0, better, oneDie } = mender.mending;
  if (how === 'comes') return 1;
  const { dc, kind, critFrom = 20 } = test;
  const { faces, added } = standing;
  if (test.lost || dc === undefined) return 0;
  if (mender.die) return oddsOfDie(mender.die, test, standing);
  const need = kind === 'attack' ? Math.min(critFrom, Math.max(2, dc - added)) : dc - added;
  if (how === 'twenty') return need <= 20 ? 1 : 0;
  if (how === 'again') {
    const anew = kind === 'attack' ? Math.min(critFrom, Math.max(2, dc - added - plus)) : dc - added - plus;
    if (!oneDie) return chanceOfFace(anew, betterMode(standing.mode, better));
    const isHeldBack = standing.mode === 'disadvantage' && Math.max(...faces) < anew;
    return isHeldBack ? 0 : chanceOfFace(anew, 'plain');
  }
  if (isSureAnyway(mender, who, test, standing) || !dice) return 0;
  const over = totalOf(test, standing) - dc;
  return helps(mender, who) ? chanceOfDice(dice, -over) : chanceOfDice(dice, over + 1);
}

/** The chance that one of the dice added to a test turns it as that is thrown again. */
function oddsOfDie({ roll, nth }: DieAt, test: TestRolled, standing: Standing): number {
  const { sides, faces, less } = standing.boons[roll];
  if (test.kind === 'attack' && standing.face === 1) return 0;
  const short = (test.dc ?? 0) - totalOf(test, standing);
  const good = less ? faces[nth] - short : sides + 1 - (faces[nth] + short);
  return Math.min(1, Math.max(0, good / sides));
}

/** A way to roll with one more reason for the better. */
function betterMode(mode: RollMode, better: boolean | undefined): RollMode {
  if (!better) return mode;
  return mode === 'disadvantage' ? 'plain' : 'advantage';
}

/** Does what somebody has about a test, and spends it. */
function mend(battle: Battle, mender: Mender, who: Fighter, test: TestRolled, standing: Standing, draw: Draw): void {
  const { fighter, name, mending, die } = mender;
  const { how, dice, plus = 0, better, oneDie } = mending;
  const whose = fighter === who ? {} : { who: fighter.id };
  const from = oneDie ? Math.min(...standing.faces) : standing.face;
  if (die) {
    throwAgain(die, name, standing, draw);
  } else if (how === 'again') {
    standing.mode = betterMode(standing.mode, better);
    const anew = oneDie ? dieAgain(standing.mode, standing, draw) : rollD20(standing.mode, draw);
    Object.assign(standing, anew);
    standing.added += plus;
    standing.thrown++;
    if (fighter === who && !standing.again) standing.again = { by: name, from };
    else standing.aids = [...standing.aids, { by: name, ...whose, from }];
  } else if (how === 'twenty') {
    standing.faces = standing.faces.map((one, at) => (at === standing.faces.indexOf(from) ? 20 : one));
    standing.face = 20;
    standing.aids = [...standing.aids, { by: name, ...whose, from, turned: true }];
  } else if (how === 'comes') {
    standing.chosen = true;
    standing.aids = [...standing.aids, { by: name, ...whose, comes: true }];
  } else {
    const isLess = !helps(mender, who);
    const asThrown = [rollDice(dice ?? '', draw)];
    const { throws, again } = rolledInspired(battle, fighter, asThrown, { is: 'dice', name }, draw);
    const { total, sides, faces, plus: more } = throws[0];
    const adds = isLess ? -total : total;
    standing.added += adds;
    standing.boons = [...standing.boons, { sides, faces, plus: more, ...(isLess ? { less: true } : {}) }];
    const rethrown = again
      ? [{ by: again.by, ...whose, from: again.from, die: { sides: again.sides, to: again.to } }]
      : [];
    standing.aids = [...standing.aids, { by: name, ...whose, adds }, ...rethrown];
  }
  if (mending.keeps && !comesOff(test, standing)) return;
  mender.spend();
  const isSpared = spareCharges(battle, fighter, name, 1, draw).some((beat) => beat.is === 'spares' && beat.isSpared);
  const isBroken = !isSpared && isOutForGood(battle, fighter, name);
  if (isBroken) rollForLast(battle, fighter, name, draw);
  const more = isSpared ? { spared: true } : isBroken ? { breaks: true as const } : undefined;
  if (more) standing.aids = standing.aids.map((aid) => (aid.by === name ? { ...aid, ...more } : aid));
}

/** Whether the last of what a thing holds is spent, and that breaks it with no roll of any die (see `LastCharge`). */
function isOutForGood({ edition }: Battle, { used }: Fighter, name: string): boolean {
  const store = storeNamed(name, edition);
  return store?.last?.always === true && (used[name] ?? 0) >= store.most;
}

/** Has one of the dice added to a test thrown again, for what it adds or takes off now. */
function throwAgain({ roll, nth }: DieAt, by: string, standing: Standing, draw: Draw): void {
  const boon = standing.boons[roll];
  const from = boon.faces[nth];
  const to = rollDie(boon.sides, draw);
  const faces = boon.faces.map((face, at) => (at === nth ? to : face));
  standing.added += boon.less ? from - to : to - from;
  standing.boons = standing.boons.map((one, at) => (at === roll ? { ...boon, faces } : one));
  standing.aids = [...standing.aids, { by, from, die: { sides: boon.sides, to } }];
  standing.thrown++;
}

/** What an ask about a test says of it: not what it has to come to, nor whether it does, where that is not told yet. */
function aboutTest(who: Fighter, test: TestRolled, standing: Standing, isTold: boolean): AskAbout {
  const { kind, dying, at, name, ability, skill, dc } = test;
  const { faces } = standing;
  return {
    is: dying ? 'death' : kind,
    who: who.id,
    ...(at === undefined ? {} : { at }),
    ...(name === undefined ? {} : { name }),
    ...(ability === undefined ? {} : { ability }),
    ...(skill === undefined ? {} : { skill }),
    faces,
    total: totalOf(test, standing),
    ...(isTold ? { dc, made: comesOff(test, standing) } : {}),
  };
}

/** What somebody has, as it is offered to them, with the die it is to throw again where there are several. */
function optionOf(mender: Mender, fighter: Fighter, who: Fighter, standing?: Standing): AskOption {
  const { id, name, left, mending, die, anyDie } = mender;
  const { dice, reaction } = mending;
  const isLess = fighter !== who && !helps(mender, who);
  const boon = die && standing?.boons[die.roll];
  const hasOthers = anyDie === true && (standing?.boons.length ?? 0) > 0;
  return {
    id,
    name,
    ...(boon ? { dice: `d${boon.sides}`, face: boon.faces[die.nth] } : {}),
    ...(hasOthers && !boon ? { dice: 'd20', face: Math.min(...(standing?.faces ?? [])) } : {}),
    ...(dice ? { dice: `${isLess ? '-' : '+'}${dice}` } : {}),
    ...(left === undefined ? {} : { left }),
    ...(reaction ? { reaction } : {}),
  };
}

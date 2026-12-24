import type { Battle, Fighter, GearInShape } from '@axe/domain/rules5e/battle';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { FissureRun } from '@axe/domain/rules5e/fissure-lines';
import type { LooseKind } from '@axe/domain/rules5e/loose-things';
import type { Ability, ConditionName, DamageKind } from '@axe/domain/rules5e/rules-data';

/** What somebody answers who does none of what they are asked about. */
export const PASS = '-';

/**
 * What an ask is about: a d20 test as it came up, a death save among them; an attack one `swings` itself, before it is
 * rolled; one that `cleaves` into another; an orb of one's that `leaps` on from whom it struck; one that `breaks` into
 * a horde with another after it; one about to be rolled at somebody beside one, whom one goes at that had its attack or
 * its spell `averted`, one that `hit`, one's own that `struck` somebody, or the `damage` it rolled, or the `dice` it
 * threw for anything else; a spell somebody `casts`; somebody who `leaves` one's reach, comes `near` as their turn
 * begins, or `stops` near one as they end it, or a move; somebody who `attacked` one, or who `harmed` one, or whose
 * attack one took no harm of and has `turned`; somebody who did what one was `poised` for; whom one `gives` what a
 * feature of its lets it; which of the `ways` of a spell it has it do to one; the `kinds` of creature a spell of its is
 * against; which weapon it `wields` for what it does; what it `shoots` with a weapon; what it `rids` itself, or
 * somebody else, of; what of somebody's one `corrodes` or `heats`; the rage one `surprised` may go into before all
 * else; when a guardian is to cast what one `stores` in it; whom what one's spell left `forces` to roll a save; which
 * of the `shapes` a spell of its may turn one more into, and what becomes of what it `wears` in the shape it takes; the
 * order all act in; who of those with the same number, where one `ties` with others, acts first; where one `escapes` to
 * out of a wall that has shut it in; which side of a wall that cuts it one is `shoved` to; a spell that `raised` one
 * who may get up by it; what one `orders` somebody in its power to do; whether one that is `beyond` a gate comes back
 * through it; whether what a spell of its left to go off later `bursts` now; whom the `bolts` a spell of its calls
 * strike, one after another; or whom what a spell of its sent out `strikes` from where it is put; where on the board
 * one `puts` what a spell of its makes; whom a creature one `calms` is to leave alone; whom besides itself a spell of
 * its `takesIn`; where whom one takes along comes out `besides` one; whether a quake of its opens `fissures`, where the
 * ground `splits` for each of them, and whether it `topples` the structures there; somebody one `fells` from near, whom
 * one may knock out; a save one's own side asks of one that `yields` where it lets it fail; the `tempHp` somebody is
 * given while it has others; what one `urges` a creature to do; which resistance of one it calls up that one `shares`
 * with it; whether one off on another plane `comesHome`; how many of what one has in hand it `handsOver`; or who of those one has made is `bidden` what it commands;
 * what one `drawn` through a gate by its name does about it; what keeps one that `falls` on its feet; where one `goesOff`
 * to right after what it did in the turn of another; whether one that rests `mends` itself with one more of its
 * hit dice, how much of what it has spent it `regains` by something then, and whether it `staysIn` a shape as it rests;
 * whether it `kindles` a weapon it holds as a fight begins; how much of what a weapon adds `guards` it; whether it
 * `quenches` the flames about it by the cold of one it draws; which of several things in a place it `fetches`, and
 * where it `fetchesTo`; what of its own one `coats` with a poison; whether one `lands` on its feet as its mount falls;
 * whom one `unseats`, striking at a mount that leaves its reach or at whoever is on that; whether one `bears` somebody
 * on its back; whether what one casts on itself alone goes to its `steed` as well; which
 * shield one `dons`; what one saved against it `deflects` back; what moves one it `braces` itself against; what of somebody's `engulfs` one; whether one
 * `swears` to bring down whom it shoots at; what of a card that `fates` one has it do; which of its `legends` one
 * lives up to at the end of the turn of another; or whether one that `plunges` is caught, told of what the fall comes to
 * on the average.
 */
export const ASK_SORTS = [
  'attack',
  'check',
  'save',
  'death',
  'swings',
  'cleaves',
  'leaps',
  'breaks',
  'aimed',
  'averted',
  'hit',
  'struck',
  'damage',
  'dice',
  'casts',
  'leaves',
  'near',
  'gazes',
  'appears',
  'stops',
  'close',
  'lit',
  'attacked',
  'missed',
  'harmed',
  'turned',
  'poised',
  'gives',
  'ways',
  'kinds',
  'gaits',
  'heights',
  'wields',
  'shoots',
  'rids',
  'corrodes',
  'heats',
  'surprised',
  'stores',
  'order',
  'ties',
  'escapes',
  'shoved',
  'forces',
  'shapes',
  'wears',
  'raised',
  'orders',
  'commandsKin',
  'beyond',
  'bursts',
  'bolts',
  'strikes',
  'puts',
  'calms',
  'takesIn',
  'handsOver',
  'moves',
  'comesBack',
  'comesHome',
  'lets',
  'fells',
  'yields',
  'tempHp',
  'urges',
  'shares',
  'bidden',
  'drawn',
  'besides',
  'fissures',
  'splits',
  'topples',
  'haunts',
  'mends',
  'regains',
  'staysIn',
  'falls',
  'goesOff',
  'kindles',
  'guards',
  'quenches',
  'fetches',
  'fetchesTo',
  'coats',
  'lands',
  'unseats',
  'bears',
  'steed',
  'dons',
  'bonds',
  'harms',
  'makes',
  'deflects',
  'braces',
  'engulfs',
  'swears',
  'fates',
  'legends',
  'plunges',
] as const;

/** One of what an ask is about. */
export type AskSort = (typeof ASK_SORTS)[number];

/** What somebody has to know to settle on what they do. */
export interface AskAbout {
  readonly is: AskSort;
  /** Who does what it is about, or rolled it. */
  readonly who: string;
  /** Whom they do it to, or who has them roll it. */
  readonly at?: string;
  /** The English name of the attack, the spell or whatever else it is, and the level a spell is cast at. */
  readonly name?: string;
  readonly level?: number;
  /** What a save or a check is of. */
  readonly ability?: Ability;
  readonly skill?: string;
  /** The faces that came up, and what they come to with all that is added. */
  readonly faces?: readonly number[];
  readonly total?: number;
  /** What it has to come to, and whether it does: left out where that is not told yet (see `Mending.untold`). */
  readonly dc?: number;
  readonly made?: boolean;
  /** How many more it is to pick, where it picks one after another; or how much one has already of what it is given. */
  readonly left?: number;
  /** The cells of what it is about that is not on the board yet: a wall, or the fissures open already. */
  readonly cells?: readonly number[];
  /** How many cells across what it puts is, where that is not as large as whoever is asked. */
  readonly span?: number;
  /** The cell the places to pick are told of from, where that is not where whoever is asked stands. */
  readonly from?: number;
}

/** One thing somebody may do about it. */
export interface AskOption {
  /** What it goes by in the answer. */
  readonly id: string;
  /** The English name of the feature, the spell or the action it is; the one of a creature, where it is to pick one. */
  readonly name: string;
  readonly who?: string;
  /** The dice it adds, or takes off, being below nothing; or the die it throws again, and what that has come up as. */
  readonly dice?: string;
  readonly face?: number;
  /** What of what somebody wears or holds it is, where it is to pick one: a weapon goes by the name of its blow,
   * ammunition by what it is counted by, and any other of the goods of the party by what it goes by among those. */
  readonly thing?: 'armour' | 'shield' | 'weapon' | 'ammo' | 'good';
  /** The kind of thing standing loose on the floor it is, where it is to pick one. */
  readonly stands?: LooseKind;
  /** Whether it has what it is about rolled with advantage. */
  readonly eases?: true;
  /** The kind of damage it is against, or the condition it is about, where it is to pick one. */
  readonly against?: DamageKind;
  readonly condition?: ConditionName;
  /** The ability it is about, where it is to pick one. */
  readonly ability?: Ability;
  /** The kind of creature it is against, where it is to pick those. */
  readonly creature?: CreatureType;
  /** How many feet up it is, where it is to pick a height. */
  readonly feet?: number;
  /** The cell it goes to, where it is to pick a place on the board. */
  readonly cell?: number;
  /** The cell at the other end of it, and the way it runs, where it runs across the board. */
  readonly to?: number;
  readonly runs?: FissureRun;
  /** The way it is done, where it may be done several ways (see `SpellWay`). */
  readonly way?: string;
  /** The creature it is the shape of, or the thing, by its id, where it is to pick one (see `ShapeAsked.picked`). */
  readonly form?: string;
  /** What becomes of what it goes about with in a shape, where it is to pick that (see `gearInShape`). */
  readonly gear?: GearInShape;
  /** How many of a thing it is, where it is to pick how many. */
  readonly count?: number;
  /** How much it adds to the armour class of whoever is asked, in place of adding that to what they strike with. */
  readonly ac?: number;
  /** The level of the slot it takes, and how many uses are left. */
  readonly slot?: number;
  readonly left?: number;
  /** Whom it is turned on, where it is one of several things to do and not somebody to pick. */
  readonly at?: string;
  /** How many of the uses left altogether it takes, where that is more than one. */
  readonly takes?: number;
  /** How many of those uses it takes, where it is to pick how many (see `SpellKnown.upTo`). */
  readonly charges?: number;
  /** The magic item the spell is cast with, or whether it is read off a scroll. */
  readonly castWith?: string;
  readonly scroll?: true;
  /** What the one it is to pick rolled for who acts first. */
  readonly initiative?: number;
  /** Whether it takes the reaction of whoever does it. */
  readonly reaction?: boolean;
}

/** Something somebody is asked, who may always do none of it. */
export interface Asked {
  /** What tells it from every other ask of the same run of the fight. */
  readonly key: string;
  /** Who is asked. */
  readonly who: string;
  readonly about: AskAbout;
  readonly options: readonly AskOption[];
}

/** What somebody settled on when they were asked. */
export interface Answer {
  readonly key: string;
  readonly pick: string;
}

/** Who is asked in a fight, and what was answered so far. */
export interface Asking {
  /** Whether a creature settles everything for itself, nobody being there to be asked for it. */
  readonly byItself: (fighter: Fighter) => boolean;
  /** What was answered, in the order it was asked. */
  readonly answers: readonly Answer[];
  /** How many of the answers have been gone by. */
  at: number;
}

/**
 * Thrown where somebody has to be asked before the fight goes on. All that was done since the board was read is let go,
 * and done again from the same draws with the answer at hand (see `taped`).
 */
export class AskedNow extends Error {
  constructor(
    readonly asked: Asked,
    /** The answers that still hold, before this one. */
    readonly answers: readonly Answer[]
  ) {
    super(asked.key);
  }
}

/** Who is asked in a fight that is run again with these answers. */
export function askingWith(byItself: Asking['byItself'], answers: readonly Answer[]): Asking {
  return { byItself, answers, at: 0 };
}

/**
 * What somebody does out of what they may, by the name of it, or `PASS`: what was answered for it, where it was asked
 * already; what it settles on for itself, where nobody is there to be asked; and otherwise somebody is asked now. An
 * answer to anything else than what is asked, as one to a board that was moved about since, is let go with all after
 * it.
 */
export function decide(
  battle: Battle,
  fighter: Fighter,
  about: AskAbout,
  options: readonly AskOption[],
  itself: () => string
): string {
  const { asking } = battle;
  if (!asking) return itself();
  const key = [asking.at, about.is, fighter.id, about.who, about.at ?? '', about.name ?? ''].join('/');
  const answer = asking.answers[asking.at];
  if (answer?.key === key && (answer.pick === PASS || options.some(({ id }) => id === answer.pick))) {
    asking.at++;
    return answer.pick;
  }
  if (asking.byItself(fighter)) return itself();
  throw new AskedNow({ key, who: fighter.id, about, options }, asking.answers.slice(0, asking.at));
}

/** Whether somebody does the one thing they may, asked or by themselves (see `decide`). */
export function decides(
  battle: Battle,
  fighter: Fighter,
  about: AskAbout,
  option: AskOption,
  itself: () => boolean
): boolean {
  return decide(battle, fighter, about, [option], () => (itself() ? option.id : PASS)) === option.id;
}

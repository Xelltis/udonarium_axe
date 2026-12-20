import { type BattleGround, type Footing, footprintOf, GROUND } from '@axe/domain/rules5e/battle-ground';
import type {
  Ability,
  ActionStep,
  BoonGiven,
  ConditionName,
  Creature,
  DamageKind,
  DamageRoll,
  EffectArea,
  EffectEnd,
  HitEffect,
  RulesEdition,
  Spell,
  WayOut,
} from '@axe/domain/rules5e/rules-data';
import type { DiceThrown, RollMode } from '@axe/domain/rules5e/rules-dice';
import type { Snare } from '@axe/domain/rules5e/snares';

/** The two sides of a fight. */
export type BattleSide = 'party' | 'foes';

/** Something a creature is under for a while: a condition, or what a spell does to it. */
export interface EffectOn {
  /** The English name of the action, the trait or the spell it comes from. */
  name: string;
  /** Who brought it. */
  from: string;
  condition?: ConditionName;
  boon?: BoonGiven;
  until?: EffectEnd;
  /** How many turns of the one who brought it are left to it; nothing for one that does not count. */
  turns?: number;
  /** Whether the turn it was brought in is still going on, whose end does not count. */
  fresh?: boolean;
  /** The save rolled at the end of each turn, which ends it. */
  save?: { ability: Ability; dc: number };
  /** The difficulty of breaking loose, with an action. */
  escape?: number;
  /** The difficulty of striking at one who is warded. */
  dc?: number;
  /** The damage it deals as it comes due. */
  later?: DamageRoll[];
  /** Whether it ends as the one who brought it stops concentrating. */
  held?: boolean;
  /** What becomes of one who fails the save a second time. */
  worse?: HitEffect;
  /** Whether the one it is on was called up by it, and goes once it ends. */
  binds?: boolean;
  /** Whether it keeps the one it is on in another shape, which it takes back once it ends. */
  shapes?: boolean;
  /** Whether it keeps the one it is on in its own shape, so that it takes no other while it lasts. */
  keepsShape?: boolean;
  /** Whether the one it called up turns on the one who brought it, rather than going, as that one stops concentrating. */
  turnsOn?: boolean;
  /** Whether it has the one it is on fight for the side of the one it is from. */
  sways?: boolean;
  /** The save rolled again each time the one it is on is hurt, which ends it where it is made. */
  onHurt?: { ability: Ability; dc: number };
  /** The save the one it is on may spend its action on, which ends it where it is made. */
  shakes?: { ability: Ability; dc: number };
  /**
   * The check the one it keeps out of the fight spends its action on, which ends the spell where it is made,
   * and the name of that spell.
   */
  wayOut?: WayOut & { name: string };
}

/** A shape a creature has been turned into, as is kept of it. */
export interface FighterForm {
  /** The creature of the books it is turned into. */
  id: string;
  /** Hit points of the shape, which go before its own, and all it had; nothing where the shape has none of its own. */
  hp?: number;
  maxHp?: number;
  /** Whether it keeps its mind: its Intelligence, Wisdom and Charisma, and what it has learnt. */
  mind?: boolean;
}

/**
 * What one called up is, as it is written down: a creature of the books, or the stat block of a spell, which
 * the level it was cast at and its caster's numbers make.
 */
export interface CalledUp {
  id: string;
  block?: CalledBlock;
}

/** The numbers a stat block of a spell is made by. */
export interface CalledBlock {
  level: number;
  /** The caster's spell attack bonus, save difficulty, spellcasting modifier and proficiency bonus. */
  bonus: number;
  dc: number;
  plus: number;
  prof: number;
  /** What of its kinds it is, where the block is of several: a spider or a wasp, a fiend or a fey. */
  form?: string;
}

/** The creatures a fight may call up or turn somebody into. */
export interface Bestiary {
  /** All the creatures of the books, to choose from. */
  readonly all: readonly Creature[];
  /** One called up as it is written down, or undefined for one the books have no such creature for. */
  of(called: CalledUp): Creature | undefined;
}

/** What a creature has done so far in its turn. */
export interface TurnSpent {
  action?: boolean;
  bonus?: boolean;
  /** Feet moved, the cost of rough ground counted. */
  feet: number;
  /** Feet added by dashing. */
  dashed: number;
  /** Whether nobody gets a blow at it for leaving their reach. */
  slipped?: boolean;
  /** Feet run in a straight line at the end of its last walk, and toward which cell. */
  run?: number;
  /** What is left of an attack of several blows. */
  pending?: ActionStep[];
  /** What the blows left may be given up for. */
  swap?: string[];
  /** The spells that may be, where only some of them are. */
  swapSpells?: string[];
  /** The spells by whose use a spell of its swap was cast, which allows no second. */
  spellSwapped?: string;
  /** Whether a spell slot was used, of which there is one a turn. */
  slot?: boolean;
  /** Whether it struck recklessly, and is struck at as easily. */
  reckless?: boolean;
  /** Whether the dice of a sneak attack were dealt, which they may be once in anybody's turn. */
  sneaked?: boolean;
  /** Whether the dice of a divine strike were dealt, which they may be once in its own turn. */
  blessed?: boolean;
  /** Whether what its calling adds to one blow in each of its turns was dealt. */
  preyed?: boolean;
  /** Whether the dice of a blow were thrown twice for the better, which they may be as often. */
  savaged?: boolean;
  /** Whether it struck with a light weapon, for the other hand to strike after it. */
  light?: boolean;
  /** Whether it struck the one blow more that being hastened gives. */
  hasted?: boolean;
  /** Whether it hurt somebody who was already down to half. */
  blooded?: boolean;
  /** Whether it has been hurt since its turn began. */
  struck?: boolean;
  /** How many walks it has taken, so that it does not walk for ever. */
  walks: number;
}

/** One creature in a fight. Everything but {@link Fighter.creature} is kept between its turns. */
export interface Fighter extends Footing {
  id: string;
  side: BattleSide;
  /** The side it is of where its will is its own, while another has it fight for theirs. */
  home?: BattleSide;
  creature: Creature;
  hp: number;
  maxHp: number;
  /** How much of its most hit points was taken from it, which a long rest gives back. */
  maxHpLost?: number;
  tempHp: number;
  initiative: number;
  effects: EffectOn[];
  spent: TurnSpent;
  /** Whether its reaction is gone until its turn comes round. */
  reacted?: boolean;
  /** Whether it is dodging until its turn comes round. */
  dodging?: boolean;
  /** What its hiding came to, while nobody has found it. */
  hidden?: number;
  /** What it rolled to go quietly, which it goes by each time it does until there is a fight or a rest. */
  crept?: number;
  /** How often each thing that runs out was used. */
  used: Record<string, number>;
  /** The spell it is holding by concentrating. */
  holding?: string;
  /** Legendary actions used since its last turn. */
  legendaryUsed?: number;
  /** Death saves made and failed, by one of the party who is down. */
  saved?: number;
  failed?: number;
  /** Whether it is down and no longer dying. */
  steady?: boolean;
  dead?: boolean;
  /** Kinds of damage dealt to it since its last turn, for what stops its wounds closing. */
  hurtBy?: DamageKind[];
  /** Whether it is taken out of the world by a spell. */
  gone?: boolean;
  /** Whether it moves in the fight at all; one that only stands there is struck at and no more. */
  idle?: boolean;
  /** What it was called up as by a spell, and by whom; nothing for one that came of itself. */
  called?: CalledUp;
  calledBy?: string;
  /** The shape it has been turned into, while it is. */
  form?: FighterForm;
  /** What it is in its own shape, while it is in another. Not kept: it is made again from what it is. */
  unshaped?: Creature;
}

/** A spell that stays where it was cast. */
export interface StandingSpell {
  spell: string;
  from: string;
  /** The cells it lies on; nothing for one that goes about with its caster. */
  cells?: number[];
  /** The cell its middle stands on, for an area that moves. */
  centre?: number;
  /** The cell a weapon of force hovers at. */
  at?: number;
  level: number;
  dc: number;
  bonus: number;
  plus: number;
  turns: number;
  held?: boolean;
  /** Who it has caught this turn. */
  caught?: string[];
  /** The round it was cast in, for what its caster may move only on its later turns. */
  round?: number;
  /** The space it fills, which nobody passes through or stops in. */
  fills?: Footing;
  /** The damage it has dealt in all, for one that is gone after so much. */
  dealt?: number;
}

/** A fight: the ground, everybody in it, and whose turn it is. */
export interface Battle {
  edition: RulesEdition;
  ground: BattleGround;
  fighters: Fighter[];
  /** Those about who are no part of it, whom nobody turns on and nobody walks over either. */
  about?: readonly Fighter[];
  standing: StandingSpell[];
  /** The traps of the ground, those gone off and those the party knows nothing of with them. */
  snares?: Snare[];
  /** What the party carries between them that may be used up, by what each thing goes by, and how many of it. */
  pouch?: Record<string, number>;
  round: number;
  /** Whose turn it is. */
  turn: string;
  /** The spell of an id, in the edition the fight is fought by. */
  spellOf: (id: string) => Spell | undefined;
  /** The creatures that may be called up or turned into, in the edition the fight is fought by; none where it has no books at hand. */
  bestiary?: Bestiary;
  /** Whether somebody who ended a walk on a cell would bring more enemies upon its side, where there are any to. */
  rouses?: (fighter: Fighter, cell: number) => boolean;
}

/** A die that was rolled again: what it was rolled again by, and what it had come up as. */
export interface RolledAgain {
  by: string;
  from: number;
}

/** What somebody's roll against a difficulty came to. */
export interface RollShown {
  faces: number[];
  mode: RollMode;
  bonus: number;
  total: number;
  again?: RolledAgain;
  /** The dice that what is laid on somebody adds to the roll or takes from it, which `bonus` counts in. */
  boons?: readonly DiceThrown[];
}

/**
 * One thing that happens in a fight, in the order it happens.
 *
 * The rules change the fight as they go and tell of it in these; whoever shows the fight plays them
 * one after another. Where dice came to a thing they are told of with it, the same ones with each thing
 * that one throw of them came to.
 */
export type Beat =
  | { is: 'turn'; who: string; round: number }
  | { is: 'walk'; who: string; way: number[]; feet: number; how: 'walk' | 'fly' | 'step' | 'pushed' }
  /** A caster's lasting area rolling some feet away from it. */
  | { is: 'drift'; who: string; spell: string; feet: number }
  /** A caster moving what its spell left some feet. */
  | { is: 'shift'; who: string; spell: string; feet: number }
  | { is: 'stand'; who: string }
  | { is: 'open'; who: string; cell: number }
  | {
      is: 'use';
      who: string;
      name: string;
      as: 'action' | 'bonus' | 'reaction' | 'legendary' | 'trait';
      targets: string[];
      spell?: string;
      slot?: number;
      cells?: number[];
      area?: EffectArea;
      aim?: number;
      types?: DamageKind[];
    }
  | {
      is: 'attack';
      who: string;
      target: string;
      name: string;
      roll: RollShown;
      ac: number;
      hit: boolean;
      crit: boolean;
      far: boolean;
      types: DamageKind[];
    }
  | {
      is: 'save';
      who: string;
      name: string;
      ability: Ability;
      dc: number;
      roll: RollShown;
      made: boolean;
      /** Whether it was made by choosing to. */
      chosen?: boolean;
    }
  | {
      is: 'hurt';
      who: string;
      by?: string;
      name: string;
      amount: number;
      parts: { type: DamageKind; amount: number; as?: 'half' | 'none' | 'twice' }[];
      hp: number;
      tempHp: number;
      thrown?: readonly DiceThrown[];
    }
  | {
      is: 'heal';
      who: string;
      by?: string;
      name: string;
      amount: number;
      hp: number;
      thrown?: readonly DiceThrown[];
    }
  | { is: 'shielded'; who: string; amount: number; tempHp: number; thrown?: readonly DiceThrown[] }
  | { is: 'condition'; who: string; name: string; condition: ConditionName; on: boolean }
  | { is: 'boon'; who: string; name: string; on: boolean }
  | { is: 'down' | 'dead' | 'up' | 'steady' | 'gone' | 'back'; who: string }
  /** A death save, its face nothing where it was failed by being struck. */
  | { is: 'deathSave'; who: string; face: number; saved: number; failed: number; again?: RolledAgain }
  | { is: 'recharge'; who: string; name: string; face: number; ready: boolean }
  | { is: 'hide'; who: string; total: number; roll?: RollShown }
  | { is: 'lose'; who: string; spell: string }
  /** What a spell left going, as it has done all it may. */
  | { is: 'fade'; who: string; spell: string }
  /** A trap going off under somebody: where it comes from, and the cells it strikes. */
  | { is: 'sprung'; who: string; name: string; at: number; cells: number[] }
  /** Somebody noticing a trap before it goes off. */
  | { is: 'spotted'; who: string; name: string; cells: number[] }
  /** Somebody seeing to a trap, with the roll where that takes one. */
  | { is: 'disarm'; who: string; name: string; dc?: number; roll?: RollShown; made: boolean }
  /** Somebody calling another up by a spell, which comes into the fight where it stands. */
  | {
      is: 'summon';
      who: string;
      as: string;
      called: CalledUp;
      /** What the books call it. */
      name: string;
      at: number;
      spell: string;
      initiative: number;
    }
  /** One called up going, as the spell it was called by ends or it drops. */
  | { is: 'vanish'; who: string }
  /** One called up turning on the side of the one who called it. */
  | { is: 'turnOn'; who: string }
  /** One whose wits are scattered rolling its d10 as its turn starts, and what the face has it do. */
  | { is: 'addled'; who: string; name: string; face: number; does: 'wander' | 'still' | 'strike' | 'free' }
  /** One coming to fight for the side of another whose will has taken its own, or coming back to its own. */
  | { is: 'sway'; who: string; by: string; on: boolean }
  /**
   * Somebody taking another shape by what something does, the creature of `into`, which the books call
   * `called`, or taking back its own where `into` is nothing.
   */
  | { is: 'shape'; who: string; name: string; into: string | null; by?: string; called?: string };

/** The fighter of an id. */
export function fighterOf(battle: Battle, id: string): Fighter | undefined {
  return battle.fighters.find((one) => one.id === id);
}

/** Nothing done yet. */
export function freshTurn(): TurnSpent {
  return { feet: 0, dashed: 0, walks: 0 };
}

/** A creature coming into a fight at a cell, whole and with everything to spend. */
export function fighterFrom(
  id: string,
  side: BattleSide,
  creature: Creature,
  at: number,
  span: number,
  initiative = creature.initiative + 10
): Fighter {
  return {
    id,
    side,
    creature,
    at,
    span,
    hp: creature.hp,
    maxHp: creature.hp,
    tempHp: 0,
    initiative,
    effects: [],
    spent: freshTurn(),
    used: {},
  };
}

/** Whether a creature has a word among its tags as it is now: in another shape, among the tags of that. */
export function isTagged({ creature }: Fighter, tag: string): boolean {
  return creature.tags?.includes(tag) === true;
}

/** Whether a fighter is still up and in the fight. */
export function isUp(fighter: Fighter): boolean {
  return !fighter.dead && !fighter.gone && fighter.hp > 0;
}

/** Whether a fighter lies dying or steady, and may still be brought back up. */
export function isDown(fighter: Fighter): boolean {
  return !fighter.dead && !fighter.gone && fighter.hp <= 0;
}

/** The ground with the spaces the spells left fill made solid, so that nobody passes through them or stops there. */
export function groundFilledBy(ground: BattleGround, standing: readonly StandingSpell[]): BattleGround {
  return withSpaces(ground, standing, true);
}

/**
 * Takes away the spells left that are not to be kept, opening again the spaces they filled, each of which
 * was open ground where it was put.
 */
export function dropStanding(battle: Battle, keep: (one: StandingSpell) => boolean): void {
  const gone = battle.standing.filter((one) => !keep(one));
  if (gone.length < 1) return;
  battle.standing = battle.standing.filter(keep);
  battle.ground = withSpaces(battle.ground, gone, false);
}

/** The ground with the spaces some spells left fill made solid, or open again. */
function withSpaces(ground: BattleGround, standing: readonly StandingSpell[], filled: boolean): BattleGround {
  const spaces = standing.flatMap(({ fills }) => (fills ? footprintOf(ground.grid, fills) : []));
  if (spaces.length < 1) return ground;
  const cells = ground.cells.slice();
  for (const cell of spaces) cells[cell] = filled ? cells[cell] | GROUND.solid : cells[cell] & ~GROUND.solid;
  return { grid: ground.grid, cells };
}

/** Everybody else who takes up room on the board, whether they have a part in the fight or not. */
export function othersAbout(battle: Battle, fighter: Fighter): Fighter[] {
  return [...battle.fighters, ...(battle.about ?? [])].filter((one) => one.id !== fighter.id && !one.dead && !one.gone);
}

/** The side a fighter is of by itself, whoever it is made to fight for now. */
export function homeOf({ side, home }: Pick<Fighter, 'side' | 'home'>): BattleSide {
  return home ?? side;
}

/** Everybody a fighter is against who is up. */
export function foesOf(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter((one) => one.side !== fighter.side && isUp(one));
}

/** Everybody on a fighter's side who is up, itself left out. */
export function friendsOf(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter((one) => one.side === fighter.side && one.id !== fighter.id && isUp(one));
}

/**
 * Whether a fight is over, and who is left standing; those a spell called up for somebody, and those made to
 * fight for a side not their own, do not keep it going.
 */
export function winnerOf(battle: Battle): BattleSide | null {
  const standing = (side: BattleSide): boolean =>
    battle.fighters.some((one) => one.side === side && isUp(one) && !one.calledBy && one.home === undefined);
  if (!standing('foes')) return 'party';
  return standing('party') ? null : 'foes';
}

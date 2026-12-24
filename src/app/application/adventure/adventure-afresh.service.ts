import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureCampService, type CampSheet } from '@axe/application/adventure/adventure-camp.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { pickLabelOf, type PickOption, pickOptionsOf } from '@axe/application/adventure/pick-names';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN, type TranslateFn } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { type HeroKey, readRulesKey } from '@axe/domain/adventure/rules-key';
import { creatureClad, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { gearAtWork } from '@axe/domain/adventure/run-gear';
import { readRunPouch, writeFocus } from '@axe/domain/adventure/run-pouch';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { callingsBy, hitDieOf, hitDieSides } from '@axe/domain/rules5e/adventurers';
import { homeOf, isItsOwn } from '@axe/domain/rules5e/battle';
import {
  type AfreshAsked,
  asChosen,
  type ChangedBy,
  changeSpell,
  pickOne,
  type PickOpen,
  picksOpen,
  readAfresh,
  spellsAfresh,
} from '@axe/domain/rules5e/choosing-afresh';
import type { ChoiceMade, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { readyOf, waysReady } from '@axe/domain/rules5e/grips';
import { ROLLED } from '@axe/domain/rules5e/leveling';
import { namesIn, namesKeptBy, writeName } from '@axe/domain/rules5e/protectors';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import { copyingOf, copyInto } from '@axe/domain/rules5e/scribing';

const GROUP = 'feature.dungeonRun';
/** What the choice of what the next short rest is given to goes by, among those somebody has. */
const FOCUS = 'focus';
/** What the choice of what somebody goes into a fight with in its hands goes by, and that of nothing at all. */
const ARMS = 'arms';
const BARE = 'none';

/** Something there is to choose from, by what tells it from the rest and what it is called. */
export interface AfreshNamed {
  readonly id: string;
  readonly name: string;
}

/** Something of its calling somebody may choose anew, as it is laid out. */
export interface AfreshPick {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly PickOption[];
  /** Whether it came with a level gained, to be chosen until that is settled on. */
  readonly isGrown?: true;
}

/** A spell somebody may give up or have in place of another, with the level it is written at. */
export interface AfreshSpell extends AfreshNamed {
  readonly level: number;
}

/** One of the ways somebody may change its spells, as it is laid out. */
export interface AfreshSpells extends ChangedBy {
  readonly gone: readonly AfreshSpell[];
  /** What it may have in place of each of those, in the order of their levels. */
  readonly comeFor: (gone: string) => readonly AfreshSpell[];
  readonly seconds: number;
}

/** A spell somebody may copy off a scroll into its book. */
export interface AfreshCopy extends AfreshNamed {
  readonly seconds: number;
  readonly gold: number;
  readonly dc: number;
}

/** One whose name may stand in the book of somebody. */
export interface AfreshName extends AfreshNamed {
  readonly isIn: boolean;
}

/** Everything somebody may choose anew, and see to about its book, as things stand. */
export interface AfreshSheet {
  readonly mark: string;
  readonly picks: readonly AfreshPick[];
  readonly spells: readonly AfreshSpells[];
  readonly copies: readonly AfreshCopy[];
  /** Whose names are in its book and whose might be, and how many it has room for; null for one with no such book. */
  readonly names: { readonly all: readonly AfreshName[]; readonly most: number } | null;
  /** Whether it has grown and has not settled yet on what it chose with that. */
  readonly isGrown: boolean;
  /** How the party goes about it with no fight on, as it may settle that; null for one that has no say in it. */
  readonly camp: CampSheet | null;
}

/** What an adventurer of the books is by the rules, one whose choices are written with it. */
type ChosenKey = HeroKey & { readonly seed: string };

/**
 * What those of the party choose anew as they finish a rest, and what they see to about their books with no fight on:
 * the features and the spells they have ready, what they copy off scrolls, whose names they write, and what they go into
 * a fight with in their hands.
 */
@Injectable({ providedIn: 'root' })
export class AdventureAfreshService {
  private readonly camp = inject(AdventureCampService);
  private readonly clock = inject(AdventureClockService);
  private readonly fights = inject(AdventureFightService);
  private readonly gears = inject(AdventureGearService);
  private readonly spells = inject(AdventureSpellService);
  private readonly chat = inject(ChatMessageService);
  private readonly pieceNames = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether there is anything for somebody to choose anew or to see to about its book as things stand. */
  mayChoose(board: AdventureBoard, one: RunCast): boolean {
    const { battle } = board;
    const { fighter } = one;
    if (!isItsOwn(fighter)) return false;
    const key = keyOf(one);
    return (
      this.camp.maySettle(one) ||
      (key !== null && picksOpen(fighter, board.shelf.choicesOf(key)).length > 0) ||
      spellsAfresh(battle, fighter).length > 0 ||
      namesKeptBy(fighter) !== undefined ||
      copyingOf(battle, fighter).length > 0 ||
      this.focusPick(board, one).length > 0 ||
      this.armsPick(board, one, board.words, this.t).length > 0
    );
  }

  /** Everything somebody may choose anew and see to about its book as things stand, in the words of this screen. */
  sheetOf(board: AdventureBoard, one: RunCast): AfreshSheet {
    const { battle, words, shelf } = board;
    const { fighter, mark } = one;
    const key = keyOf(one);
    const kept = namesKeptBy(fighter);
    const named = (id: string): AfreshSpell => ({ id, name: words.doing(id), level: shelf.spellOf(id)?.level ?? 0 });
    const listed = (ids: readonly string[]): AfreshSpell[] =>
      ids.map(named).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    return {
      mark,
      picks: [
        ...this.focusPick(board, one),
        ...this.armsPick(board, one, words, this.t),
        ...(key
          ? picksOpen(fighter, shelf.choicesOf(key)).map((open) => laidOut(open, words, this.t, shelf.spellOf))
          : []),
      ],
      spells: spellsAfresh(battle, fighter).map(({ by, calling, gone, comeFor, seconds }) => ({
        by,
        ...(calling === undefined ? {} : { calling }),
        gone: listed(gone),
        comeFor: (id) => listed(comeFor(id)),
        seconds,
      })),
      copies: copyingOf(battle, fighter).map(({ spell, seconds, cost, dc }) => ({
        id: spell,
        name: words.doing(spell),
        seconds,
        gold: cost,
        dc,
      })),
      names: kept ? { all: this.nameable(board, one), most: kept.most } : null,
      isGrown: fighter.grownFrom !== undefined && key !== null,
      camp: this.camp.maySettle(one) ? this.camp.sheetOf(board, one) : null,
    };
  }

  /**
   * Has one of the party choose something anew, or see to something about its book, as a seat wrote it down (see
   * `writeAfresh`), where it may as things stand: the time that takes goes by, and the room is told.
   *
   * Asked of the seat that runs the adventure alone.
   */
  choose(board: AdventureBoard, one: RunCast, what: string): void {
    const asked = readAfresh(what);
    if (!asked || !isItsOwn(one.fighter) || this.camp.choose(board, one, asked)) return;
    switch (asked.is) {
      case 'pick':
        if (asked.id === FOCUS) this.gears.focus(board, one, asked.option);
        else if (asked.id === ARMS) this.arm(board, one, asked.option);
        else this.pick(board, one, asked);
        break;
      case 'settle':
        this.settle(board, one);
        break;
      case 'spell':
        this.change(board, one, asked);
        break;
      case 'name':
        this.write(board, one, asked.who);
        break;
      case 'copy':
        this.copy(board, one, asked.spell);
        break;
    }
  }

  /** What somebody may give their next short rest to, laid out as a choice, where there is anything. */
  private focusPick(board: AdventureBoard, one: RunCast): AfreshPick[] {
    if (one.ally) return [];
    const { now, open } = this.gears.focusOf(board, one);
    if (open.length < 1) return [];
    const said = (key: string, what = ''): string => this.t(`${GROUP}.explore.afresh.focus.${key}`, { what });
    return [
      {
        id: FOCUS,
        label: said('label'),
        value: writeFocus(now),
        options: [
          { id: writeFocus(null), name: said('none') },
          ...open.map((focus) => ({ id: writeFocus(focus), name: said(focus.to, board.words.item(focus.id)) })),
        ],
      },
    ];
  }

  /** What somebody may go into the next fight with in its hands, laid out as a choice, where there is more than one. */
  private armsPick({ battle }: AdventureBoard, { fighter }: RunCast, words: RulesWords, t: TranslateFn): AfreshPick[] {
    const ways = waysReady(battle, fighter);
    if (ways.length < 2) return [];
    const said = (key: string, params: Record<string, unknown> = {}): string =>
      t(`${GROUP}.explore.afresh.arms.${key}`, params);
    const nameOf = ([one, other]: readonly string[]): string => {
      if (one === undefined) return said('none');
      if (other === undefined) return words.action(one);
      return one === other
        ? said('two', { what: words.action(one) })
        : t(`${GROUP}.pick.both`, { one: words.action(one), other: words.action(other) });
    };
    return [
      {
        id: ARMS,
        label: said('label'),
        value: writeArms(readyOf(battle, fighter)),
        options: ways.map((way) => ({ id: writeArms(way), name: nameOf(way) })),
      },
    ];
  }

  private arm(board: AdventureBoard, one: RunCast, option: string): void {
    const { battle, words } = board;
    const { fighter, piece } = one;
    const [open] = this.armsPick(board, one, words.said(), encodeI18nMessage);
    const way = waysReady(battle, fighter).find((each) => writeArms(each) === option);
    if (!open || !way || open.value === option) return;
    fighter.ready = [...way];
    this.keep(board, one);
    const chosen = open.options.find(({ id }) => id === option)?.name ?? option;
    this.say('choosesAnew', { name: saidNameOf(piece), label: open.label, what: chosen });
  }

  private pick(board: AdventureBoard, one: RunCast, { id, option }: Extract<AfreshAsked, { is: 'pick' }>): void {
    const { fighter, piece } = one;
    const key = keyOf(one);
    if (!key) return;
    const choices = board.shelf.choicesOf(key);
    const open = picksOpen(fighter, choices).find((each) => each.id === id);
    const picks = pickOne(fighter, choices, key.picks ?? {}, { id, option });
    if (!open || !picks) return;
    const reached = { ...key, picks };
    this.dress(board, one, this.worn(board, one, key), reached);
    const { label, options } = laidOut(open, board.words.said(), encodeI18nMessage, board.shelf.spellOf);
    const chosen = options.find((each) => each.id === option)?.name ?? option;
    const name = saidNameOf(piece);
    if (option === ROLLED) {
      const level = open.from;
      const calling = callingsBy(key.role, key.level, valuesOf(choices))[level - 1];
      this.say('rollsHitPoints', { name, level, die: hitDieSides(calling), face: hitDieOf(key, level, calling) });
    } else this.say('choosesAnew', { name, label, what: chosen });
  }

  /** Has somebody settle on what it chose as it grew. */
  private settle(board: AdventureBoard, one: RunCast): void {
    if (one.fighter.grownFrom === undefined) return;
    delete one.fighter.grownFrom;
    this.keep(board, one);
  }

  private change(board: AdventureBoard, one: RunCast, asked: Extract<AfreshAsked, { is: 'spell' }>): void {
    const { fighter, piece, mark } = one;
    const { gone, come } = asked;
    const key = readRulesKey(piece.rulesKey);
    const was = this.worn(board, one, key);
    const seconds = changeSpell(board.battle, fighter, asked, gone, come);
    if (seconds === null || !key) return;
    this.dress(board, one, was, key);
    this.spells.settle(board, [{ is: 'readied', who: mark, spell: come, instead: gone, stays: true }]);
    this.clock.goBy(board.run, seconds);
  }

  private copy(board: AdventureBoard, one: RunCast, spell: string): void {
    const { battle } = board;
    const copying = copyingOf(battle, one.fighter).find((each) => each.spell === spell);
    if (!copying) return;
    this.spells.settle(board, copyInto(battle, one.fighter, spell, this.fights.draw));
    this.clock.goBy(board.run, copying.seconds);
  }

  private write(board: AdventureBoard, one: RunCast, who: string): void {
    const { fighter, piece } = one;
    if (!writeName(board.battle, fighter, who)) return;
    this.keep(board, one);
    const names = this.nameable(board, one, true).filter(({ isIn }) => isIn);
    this.say(names.length > 0 ? 'keepsNames' : 'keepsNoNames', {
      name: saidNameOf(piece),
      names: encodeI18nList(
        names.map(({ name }) => name),
        encodeI18nMessage(`${GROUP}.rules.comma`)
      ),
    });
    this.clock.goBy(board.run, ROUND_S);
  }

  /** Those whose names may stand in the book of somebody, under the names they go by. */
  private nameable({ battle, cast }: AdventureBoard, { fighter }: RunCast, isSaid = false): AfreshName[] {
    const names = namesIn(battle, fighter);
    return cast
      .filter((each) => !each.band && homeOf(each.fighter) === homeOf(fighter))
      .map(({ mark, piece }) => ({
        id: mark,
        name: isSaid ? saidNameOf(piece) : this.pieceNames.shown(piece),
        isIn: names.includes(mark),
      }));
  }

  /**
   * What somebody of the books is as it stands, with what it wears and what it has chosen; nothing for one of
   * somebody’s own.
   */
  private worn({ run, shelf }: AdventureBoard, one: RunCast, key: ReturnType<typeof readRulesKey>): Creature | null {
    if (!key || 'own' in key) return null;
    const gear = gearAtWork(readRunPouch(run.pouch), one.piece.sceneKey, shelf.edition);
    const creature = creatureClad(shelf, key, { gear });
    return creature ? asChosen(creature, one.fighter, (id): Spell | undefined => shelf.spellOf(id)) : null;
  }

  /** Writes what somebody is now on its sheet, in place of what it was, and how it stands. */
  private dress(
    board: AdventureBoard,
    one: RunCast,
    was: Creature | null,
    key: NonNullable<ReturnType<typeof readRulesKey>>
  ): void {
    const is = this.worn(board, one, key);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        if (was && is) growSheet(one.piece, was, is, { key, t: this.t, words: board.words });
        keepFighters(board.run, [one.fighter]);
      })
    );
  }

  private keep({ run }: AdventureBoard, { fighter }: RunCast): void {
    GameObject.unwatched(() => keepFighters(run, [fighter]));
  }

  private say(key: string, params: Record<string, unknown>): void {
    this.chat.sendSystemNotice('adventure', encodeI18nMessage(`${GROUP}.said.${key}`, params));
  }
}

/** What an adventurer is by the rules, where what it chooses may be written with that; null for anybody else. */
function keyOf({ piece }: RunCast): ChosenKey | null {
  const key = readRulesKey(piece.rulesKey);
  return key && 'role' in key && key.seed !== undefined ? { ...key, seed: key.seed } : null;
}

/** What some choices came to, by their names. */
function valuesOf(choices: readonly ChoiceMade[]): ClassPicks {
  return Object.fromEntries(choices.map(({ id, value }) => [id, value]));
}

/** Some things in hand as a choice of them is written down. */
function writeArms(names: readonly string[]): string {
  return names.length > 0 ? names.join('+') : BARE;
}

/** A choice with everything of it called by its name, in the words handed over. */
function laidOut(
  open: PickOpen,
  words: RulesWords,
  t: TranslateFn,
  spellOf: (id: string) => Spell | undefined
): AfreshPick {
  const { id, from, are, value, options, isGrown } = open;
  const label = pickLabelOf(open, t);
  return {
    id,
    label: isGrown ? t(`${GROUP}.pick.grown`, { label, level: from }) : label,
    value,
    options: pickOptionsOf(options, are, t, words, spellOf),
    ...(isGrown ? { isGrown } : {}),
  };
}

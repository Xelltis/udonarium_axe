import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService, armedOf, bareOf, selfOf } from '@axe/application/adventure/adventure-gear.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { GameObject } from '@axe/core/sync/game-object';
import {
  armourPutOn,
  armourTakenOff,
  isPractisedWith,
  mayChangeArmour,
  packUnder,
  wouldWear,
} from '@axe/domain/adventure/run-armour';
import { keepFighters, keepStanding, type RunCast } from '@axe/domain/adventure/run-board';
import { cladBar, cladIn, cladOff } from '@axe/domain/adventure/run-clad';
import {
  attunedTo,
  focusBar,
  focused,
  focusOf,
  isStuck,
  learned,
  magicClothesOf,
  putAway,
  strip,
  wear,
  wearingBar,
} from '@axe/domain/adventure/run-gear';
import { type GearFocus, type RunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { Pack } from '@axe/domain/rules5e/arming';
import { bardingAmong } from '@axe/domain/rules5e/barding';
import { isItsOwn } from '@axe/domain/rules5e/battle';
import { coat, coatablesOf, readCoating } from '@axe/domain/rules5e/coating';
import { endUnworn } from '@axe/domain/rules5e/donning';
import { type ArmourId, doffingS, donningS, isArmourId, isArmourName } from '@axe/domain/rules5e/gear-armour';
import { allOf } from '@axe/domain/rules5e/gear-goods';
import { isHooved } from '@axe/domain/rules5e/hooves';
import { stateGiven, stateTaken } from '@axe/domain/rules5e/item-charges';
import { isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import {
  clothesAmong,
  isAttuned,
  itemBehind,
  learnedName,
  suitsWearer,
  takenOffFor,
} from '@axe/domain/rules5e/magic-items';
import { thoseOn } from '@axe/domain/rules5e/mounted';
import { potionFor } from '@axe/domain/rules5e/potions-aside';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { bardingOf, tackPlaceOf } from '@axe/domain/rules5e/tack';

/** How many shoes there are to a set, each put on and taken off by itself. */
const SHOES = 4;

/**
 * What the party does with what it carries while no fight is on: potions tasted and drunk, what is magic put on and
 * taken off, and what each of them gives their next short rest to. Only the seat that runs the adventure does any of it,
 * on the word of whoever plays the one it is for.
 */
@Injectable({ providedIn: 'root' })
export class AdventurePouchService {
  private readonly fights = inject(AdventureFightService);
  private readonly gears = inject(AdventureGearService);
  private readonly spells = inject(AdventureSpellService);
  private readonly stage = inject(AdventureStageService);
  private readonly chat = inject(ChatMessageService);

  /** Has one of the party drink a potion, or whoever is there for it pour it into them where they lie. */
  drink(board: AdventureBoard, { fighter }: RunCast, id: string): void {
    const pouring = potionFor(board.battle, fighter, id);
    const by = board.cast.find((one) => one.fighter === pouring?.by);
    if (pouring && by) this.spells.cast(board, by, pouring.order);
  }

  /** Has one of the party taste every potion in the pouch nobody knows what it is, which tells them what each does. */
  taste(board: AdventureBoard, { piece }: RunCast): void {
    const pouch = this.gears.pouchOf(board);
    const tasted = Object.keys(pouch.items).filter((id) => isUnknown(id) && isDrunk(id));
    if (tasted.length < 1) return;
    this.gears.write(
      board,
      tasted.reduce((all, id) => learned(all, id, 'trial'), pouch)
    );
    const said = board.words.said();
    this.say('tastes', {
      name: saidNameOf(piece),
      what: encodeI18nList(
        tasted.map((id) => said.item(learnedName(id, 'trial'))),
        encodeI18nMessage('feature.dungeonRun.rules.comma')
      ),
    });
  }

  /**
   * Has one of the party put something on, what they wore in its place going back in the pouch. What nobody knew is
   * known once somebody has it on, unless it does nothing for anybody not attuned to it; and one that is any good to
   * whoever tries it on not at all goes back in the pouch. What they put on that they have yet to be attuned to they
   * give their next short rest to, where they meant that for nothing else yet. An animal has the tack of the goods put
   * on it, and horseshoes. Answers how many seconds that took.
   */
  putOn(board: AdventureBoard, one: RunCast, id: string): number {
    const { edition } = board.shelf;
    const { mark, piece, fighter } = one;
    if (tackPlaceOf(id)) return this.saddle(board, one, id);
    if (isArmourId(id)) return this.clothe(board, one, id, 'putOn');
    const pouch = this.gears.pouchOf(board);
    const bare = armedOf(fighter);
    if (one.ally && !isHooved(bare)) return 0;
    if ((pouch.items[id] ?? 0) < 1 || wearingBar(pouch, mark, bare, id, edition)) return 0;
    const name = saidNameOf(piece);
    const said = board.words.said();
    if (!suitsWearer(bare, id, edition)) {
      this.say('triesInVain', { name, what: said.item(id) });
      return 0;
    }
    const on = wear(pouch, mark, id, edition, (off) => stateTaken(fighter, off, edition));
    if (!on) return 0;
    const off = takenOffFor(wornBy(pouch, mark), id);
    stateGiven(fighter, id, edition, on.state);
    const asks = isAttuned(trueName(id), edition) && !attunedTo(pouch, mark, edition).includes(id);
    let after = on.pouch;
    if (isUnknown(id) && !asks) after = learned(after, id, 'trial');
    const focus: GearFocus = { id, to: isUnknown(id) ? 'learn' : 'attune' };
    if (!focusOf(after, mark) && !focusBar(after, mark, selfOf(fighter), focus, edition)) {
      after = focused(after, mark, focus);
    }
    const { pack } = this.gears.traderOf(board, one);
    this.keep(board, one, after);
    const took = this.outOfPlain(board, one, id, pack);
    const now = wornBy(after, mark).find((each) => trueName(each) === trueName(id)) ?? id;
    if (isUnknown(id))
      this.say(isUnknown(now) ? 'triesOn' : 'findsOut', { name, what: said.item(id), is: said.item(now) });
    else this.say(one.ally ? 'clads' : asks ? 'putOnUnattuned' : 'putOn', { name, what: said.item(now) });
    this.endOff(board, one, off);
    return this.shoeing(one, edition) + took;
  }

  /**
   * Has the plain armour or the plain shield of one of the party be among the goods again, whose place something magic
   * they put on has taken, by what they `had` to fight with, and answers how many seconds it took to change the one for
   * the other.
   */
  private outOfPlain(board: AdventureBoard, one: RunCast, id: string, had: Pack | undefined): number {
    const { edition } = board.shelf;
    const { pouch } = this.gears.traderOf(board, one);
    const on = clothesAmong([id]);
    if (!had || (!on.armour && !on.shield)) return 0;
    const { pack, off } = packUnder(had, [id]);
    if (off.length > 0) {
      const goods = allOf(pouch.goods, Object.fromEntries(off.map((each) => [each, 1])));
      this.gears.write(board, { ...pouch, goods });
      this.gears.rearm(board, one, pack);
    }
    const was = on.armour && had.armour ? { armour: had.armour } : {};
    return doffingS(was, edition, this.isHelped(board, one)) + donningS(on);
  }

  /** Whether another of the party is there to help one of them out of armour. */
  private isHelped({ cast }: AdventureBoard, one: RunCast): boolean {
    return cast.some((other) => !other.band && other !== one && isItsOwn(other.fighter));
  }

  /**
   * Has one of the party in its own shape and its own body put on a suit of armour of the goods, or take up a shield, or
   * take off what they have on, with whatever magic is in that, unless its curse keeps it on them. Answers how many
   * seconds that takes, less by the older rules for one another of the party helps out of armour.
   */
  private clothe(board: AdventureBoard, one: RunCast, id: ArmourId, doing: 'putOn' | 'takeOff'): number {
    const { shelf, words } = board;
    const { edition } = shelf;
    const { mark, piece, fighter } = one;
    const { pack, pouch: held } = this.gears.traderOf(board, one);
    if (one.ally || !pack || !mayChangeArmour(fighter)) return 0;
    const bare = bareOf(fighter);
    const name = saidNameOf(piece);
    const said = words.said();
    if (doing === 'putOn' && !wouldWear(bare, id)) {
      this.say('willNotWear', { name, what: said.good(id) });
      return 0;
    }
    const place = isArmourName(id) ? 'armour' : 'shield';
    const magic = magicClothesOf(held, mark, place);
    if (magic && isStuck(held, mark, magic)) {
      this.say('cannotTakeOff', { name, what: said.item(magic) });
      return 0;
    }
    const change = doing === 'putOn' ? armourPutOn : armourTakenOff;
    const changed = change(pack, held.goods, id, { edition, isHelped: this.isHelped(board, one) });
    if (!changed) return 0;
    const plain = magic ? strip(held, mark, magic, edition, stateTaken(fighter, magic, edition)) : null;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.gears.write(board, { ...(plain ?? held), goods: changed.goods });
        this.gears.rearm(board, one, changed.pack);
      })
    );
    const isNew = doing === 'putOn' && !isPractisedWith(bare, id);
    this.say(isNew ? 'putOnUnpractised' : doing, { name, what: said.good(id) });
    this.endOff(board, one, magic ? [magic] : []);
    const off = doing === 'putOn' && magic ? clothesAmong([magic]) : {};
    return doffingS(off, edition, this.isHelped(board, one)) + changed.seconds;
  }

  /** Has an animal of the party's have a saddle or other tack of the goods put on it: armour takes its time. */
  private saddle(board: AdventureBoard, { mark, piece, fighter }: RunCast, id: string): number {
    const { battle, words } = board;
    const pouch = this.gears.pouchOf(board);
    const on = cladBar(battle, fighter, id)
      ? null
      : cladIn({ ...pouch, goods: pouch.goods ?? battle.goods ?? {} }, mark, id);
    if (!on) return 0;
    const was = bardingAmong(fighter.clad ?? []);
    this.gears.write(board, on);
    this.say('clads', { name: saidNameOf(piece), what: words.said().good(id) });
    const armour = bardingOf(id);
    const off = was ? doffingS({ armour: was }, board.shelf.edition, true) : 0;
    return armour ? off + donningS({ armour }) : 0;
  }

  /** Has an animal have a saddle or other tack taken off it, unless somebody sits there. */
  private unsaddle(board: AdventureBoard, { mark, piece, fighter }: RunCast, id: string): number {
    const { battle, words } = board;
    const pouch = this.gears.pouchOf(board);
    if (thoseOn(battle, fighter).length > 0) return 0;
    const off = cladOff({ ...pouch, goods: pouch.goods ?? battle.goods ?? {} }, mark, id);
    if (!off) return 0;
    this.gears.write(board, off);
    this.say('unclads', { name: saidNameOf(piece), what: words.said().good(id) });
    return doffingS({ armour: bardingOf(id) }, board.shelf.edition, true);
  }

  /** How long it takes to put horseshoes on an animal or to take them off, by the newer book: an action for each shoe. */
  private shoeing({ ally }: RunCast, edition: RulesEdition): number {
    return ally && edition !== '5.1' ? SHOES * ROUND_S : 0;
  }

  /**
   * Has one of the party put an oil on a weapon or on ammunition of their own (see `coat`), and answers whether they did.
   * A weapon that is one of magic for good from then on they have on them as such at once.
   */
  coat(board: AdventureBoard, one: RunCast, what: string): boolean {
    const { battle, shelf } = board;
    const { mark, piece, fighter } = one;
    const { oil, id } = readCoating(what);
    const shot = coatablesOf(battle, fighter).find((each) => each.id === id)?.count;
    const done = coat(battle, fighter, oil, id, this.fights.draw);
    if (!done) return false;
    const said = board.words.said();
    const thing = shot === undefined ? said.action(id) : said.shots({ [id]: shot });
    const pouch: RunPouch = { ...this.gears.pouchOf(board), items: { ...battle.pouch } };
    const { made } = done;
    const on =
      made &&
      wear(putAway(pouch, made, undefined), mark, made, shelf.edition, (off) =>
        stateTaken(fighter, off, shelf.edition)
      );
    this.keep(board, one, on ? on.pouch : pouch);
    this.say('coats', { name: saidNameOf(piece), what: thing, oil: said.item(oil) });
    if (done.beats.length > 0) this.stage.showAtOnce(board, done.beats);
    return true;
  }

  /**
   * Has one of the party take something off and put it back in the pouch, but for one whose curse keeps it on them, or an
   * animal have some of its tack taken off it. Answers how many seconds that took.
   */
  takeOff(board: AdventureBoard, one: RunCast, id: string): number {
    const { edition } = board.shelf;
    const { mark, piece, fighter } = one;
    if (tackPlaceOf(id)) return this.unsaddle(board, one, id);
    if (isArmourId(id)) return this.clothe(board, one, id, 'takeOff');
    const pouch = this.gears.pouchOf(board);
    if (!wornBy(pouch, mark).includes(id)) return 0;
    const what = { name: saidNameOf(piece), what: board.words.said().item(id) };
    if (isStuck(pouch, mark, id)) {
      this.say('cannotTakeOff', what);
      return 0;
    }
    const after = strip(pouch, mark, id, edition, stateTaken(fighter, id, edition));
    if (!after) return 0;
    this.keep(board, one, after);
    this.say(one.ally ? 'unclads' : 'takeOff', what);
    this.endOff(board, one, [id]);
    return this.shoeing(one, edition) + doffingS(clothesAmong([id]), edition, this.isHelped(board, one));
  }

  /** Writes down what the party has now, and how what one of them has on them stands. */
  private keep(board: AdventureBoard, { fighter }: RunCast, pouch: RunPouch): void {
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepFighters(board.run, [fighter]);
        this.gears.write(board, pouch);
      })
    );
  }

  /** Has what some things gave one of the party be over as those come off them, and shows what comes of that. */
  private endOff(board: AdventureBoard, { fighter }: RunCast, off: readonly string[]): void {
    const before = fighter.effects;
    const over = endUnworn(fighter, off);
    if (fighter.effects.length === before.length) return;
    const beats = [...over, ...settleStanding(board.battle, this.fights.draw)];
    GameObject.unwatched(() => keepStanding(board.run, board.battle.standing));
    this.stage.showAtOnce(board, beats);
  }

  private say(key: string, params: Record<string, unknown>): void {
    this.chat.sendSystemNotice('adventure', encodeI18nMessage(`feature.dungeonRun.said.${key}`, params));
  }
}

/** Whether something is drunk, or put on something out of a vial, and so can be tasted. */
function isDrunk(id: string): boolean {
  const item = itemBehind(id);
  return item?.sort === 'potion' && !item.thrown && item.arms !== 'shot';
}

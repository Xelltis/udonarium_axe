import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService, bareOf, selfOf } from '@axe/application/adventure/adventure-gear.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { GameObject } from '@axe/core/sync/game-object';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { cladBar, cladIn, cladOff } from '@axe/domain/adventure/run-clad';
import {
  attunedTo,
  focusBar,
  focused,
  focusOf,
  isStuck,
  learned,
  putAway,
  strip,
  wear,
  wearingBar,
} from '@axe/domain/adventure/run-gear';
import { type GearFocus, type RunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { coat, coatablesOf, readCoating } from '@axe/domain/rules5e/coating';
import { isHooved } from '@axe/domain/rules5e/hooves';
import { stateGiven, stateTaken } from '@axe/domain/rules5e/item-charges';
import { isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import { isAttuned, itemBehind, learnedName, suitsWearer } from '@axe/domain/rules5e/magic-items';
import { thoseOn } from '@axe/domain/rules5e/mounted';
import { potionFor } from '@axe/domain/rules5e/potions-aside';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { tackPlaceOf } from '@axe/domain/rules5e/tack';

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
    const pouch = this.gears.pouchOf(board);
    const bare = bareOf(fighter);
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
    stateGiven(fighter, id, edition, on.state);
    const asks = isAttuned(trueName(id), edition) && !attunedTo(pouch, mark, edition).includes(id);
    let after = on.pouch;
    if (isUnknown(id) && !asks) after = learned(after, id, 'trial');
    const focus: GearFocus = { id, to: isUnknown(id) ? 'learn' : 'attune' };
    if (!focusOf(after, mark) && !focusBar(after, mark, selfOf(fighter), focus, edition)) {
      after = focused(after, mark, focus);
    }
    this.keep(board, one, after);
    const now = wornBy(after, mark).find((each) => trueName(each) === trueName(id)) ?? id;
    if (isUnknown(id))
      this.say(isUnknown(now) ? 'triesOn' : 'findsOut', { name, what: said.item(id), is: said.item(now) });
    else this.say(one.ally ? 'clads' : asks ? 'putOnUnattuned' : 'putOn', { name, what: said.item(now) });
    return this.shoeing(one, edition);
  }

  /** Has an animal of the party's have a saddle or other tack of the goods put on it. */
  private saddle(board: AdventureBoard, { mark, piece, fighter }: RunCast, id: string): number {
    const { battle, words } = board;
    const pouch = this.gears.pouchOf(board);
    const on = cladBar(battle, fighter, id)
      ? null
      : cladIn({ ...pouch, goods: pouch.goods ?? battle.goods ?? {} }, mark, id);
    if (!on) return 0;
    this.gears.write(board, on);
    this.say('clads', { name: saidNameOf(piece), what: words.said().good(id) });
    return 0;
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
    return 0;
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
    return this.shoeing(one, edition);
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

  private say(key: string, params: Record<string, unknown>): void {
    this.chat.sendSystemNotice('adventure', encodeI18nMessage(`feature.dungeonRun.said.${key}`, params));
  }
}

/** Whether something is drunk, or put on something out of a vial, and so can be tasted. */
function isDrunk(id: string): boolean {
  const item = itemBehind(id);
  return item?.sort === 'potion' && !item.thrown && item.arms !== 'shot';
}

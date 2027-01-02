import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureDreadService } from '@axe/application/adventure/adventure-dread.service';
import { AdventureLeavingsService } from '@axe/application/adventure/adventure-leavings.service';
import { AdventureLeverService } from '@axe/application/adventure/adventure-lever.service';
import { AdventureSurpriseService } from '@axe/application/adventure/adventure-surprise.service';
import { AdventureWonderService } from '@axe/application/adventure/adventure-wonder.service';
import { holdingOf } from '@axe/application/adventure/floor-holdings';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { callPieceWord } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { keepPouch, type RunCast } from '@axe/domain/adventure/run-board';
import { foundInto } from '@axe/domain/adventure/run-gear';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import {
  blocksByThing,
  isBy,
  isOpenable,
  isTouched,
  isWonder,
  type OpenedKind,
  readRunThings,
  type RunThing,
  type TouchedKind,
} from '@axe/domain/adventure/run-things';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { type Fighter, isUp, mayTouch } from '@axe/domain/rules5e/battle';
import { mayHandle } from '@axe/domain/rules5e/grappling';
import { asUnknown } from '@axe/domain/rules5e/item-names';
import { magicItemOf, mayRead } from '@axe/domain/rules5e/magic-items';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** How near something, in cells, one has to be to put a hand to it. */
const IN_REACH = 1;

/** Something of a floor that is there to be opened still, drunk of, prayed at or pulled, and the block it stands as. */
export interface Untouched {
  readonly thing: RunThing & { readonly kind: TouchedKind };
  readonly block: Terrain;
}

/**
 * The chests, the coffins and whatever else of a floor has something in it, its springs, its shrines and its lever.
 * Only the seat that runs the adventure opens any of it, on the word of whoever plays the one who does, and
 * what there is in it is worked out only then.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLootService {
  private readonly chat = inject(ChatMessageService);
  private readonly dreads = inject(AdventureDreadService);
  private readonly leavings = inject(AdventureLeavingsService);
  private readonly levers = inject(AdventureLeverService);
  private readonly surprises = inject(AdventureSurpriseService);
  private readonly wonders = inject(AdventureWonderService);

  /** What of a floor nobody has put a hand to yet, of which one that is gone from the table is none. */
  untouched({ run, table, grid }: AdventureBoard): Untouched[] {
    const standsAs = blocksByThing(table.terrains, grid.sizePx);
    return readRunThings(run.things).flatMap((thing) => {
      if (thing.done || !isTouched(thing)) return [];
      const block = standsAs(thing);
      return block ? [{ thing, block }] : [];
    });
  }

  /**
   * Whether one of the party can put a hand to something, or to some cells of the floor, from where they stand: one
   * with no hands to nothing but a spring and a shrine.
   */
  reaches(
    { battle }: AdventureBoard,
    { thing }: { readonly thing: RunThing | Pick<RunThing, 'x' | 'y' | 'w' | 'h'> },
    who: Fighter
  ): boolean {
    const takesNoHands = 'kind' in thing && isWonder(thing);
    return (takesNoHands ? mayTouch(who) : mayHandle(battle, who)) && isBy(battle.ground, thing, who, IN_REACH);
  }

  /**
   * Has one of the party open something, puts what there is in it in the pouch, and tells the room: over the
   * one who did of what is magic, or of the gold where nothing is, as little has room there, and of all of it
   * in the chat. Whatever waits in it for whoever opens it does so first, and one that only looked like a
   * chest has nothing in it. A spring, a shrine and a lever do what they do for them instead. Opened from `afar`, with a
   * hand of magic, it need not be in their reach, and no needle in the lock of it finds anybody.
   */
  open(board: AdventureBoard, one: RunCast, id: string, { afar = false }: { readonly afar?: boolean } = {}): void {
    const found = this.untouched(board).find(({ thing }) => thing.id === id);
    if (!found || !(afar || this.reaches(board, found, one.fighter))) return;
    const { thing, block } = found;
    if (isWonder(thing)) {
      if (!this.wonders.touch(board, one, thing)) return;
      this.useUp(board, thing);
      void this.leavings.leave(thing.kind, block);
      return;
    }
    if (!afar && isOpenable(thing)) this.surprises.prick(board, one, { thing, block });
    this.useUp(board, thing);
    if (!isOpenable(thing)) {
      void this.leavings.leave(thing.kind, block);
      this.levers.pull(board, one, thing);
      return;
    }
    if (this.surprises.rouse(board, one, { thing, block })) return;
    void this.leavings.leave(thing.kind, block);
    this.take(board, one, thing);
    this.dreads.comeOut(board, thing, [one]);
  }

  /** Puts it down that what there was to do with something has been done. */
  private useUp({ run }: AdventureBoard, { id }: RunThing): void {
    const things = readRunThings(run.things).map((other) => (other.id === id ? { ...other, done: true } : other));
    GameObject.unwatched(() => (run.things = JSON.stringify(things)));
  }

  /**
   * Puts what there is in something in the pouch of the party, and tells the room. Of what is magic they know no more
   * than that it is, but for a scroll one of them can make out.
   */
  private take(board: AdventureBoard, { piece }: RunCast, thing: RunThing & { readonly kind: OpenedKind }): void {
    const { run, words } = board;
    const held = holdingOf(board, thing);
    const loot = { ...held, items: held.items.map((id) => (isMadeOut(board, id) ? id : asUnknown(id))) };
    const draw = seededRandom(seedOf(`${Number(run.seed) || 0}/${run.floor}/${thing.id}/stands`));
    const { edition, spells } = board.shelf;
    GameObject.unwatched(() => keepPouch(run, foundInto(readRunPouch(run.pouch), loot, edition, draw, spells)));

    const said = words.said();
    const items = [...new Set(loot.items)].map((what) => {
      const count = loot.items.filter((one) => one === what).length;
      return count > 1
        ? encodeI18nList([said.item(what), encodeI18nMessage('feature.dungeonRun.pouch.count', { count })], '')
        : said.item(what);
    });
    const gold = loot.gold > 0 ? [encodeI18nMessage('feature.dungeonRun.pouch.gold', { count: loot.gold })] : [];
    const over = items.length > 0 ? items : gold;
    callPieceWord({
      identifier: piece.identifier,
      word: over.length > 0 ? inALine(over) : encodeI18nMessage('feature.dungeonRun.over.empty'),
      tone: over.length > 0 ? 'good' : 'plain',
    });
    const told = {
      opened: say(`opened.${thing.kind}`, { name: saidNameOf(piece) }),
      what: inALine([...gold, ...items]),
    };
    this.chat.sendSystemNotice('adventure', say(over.length > 0 ? 'found' : 'foundNothing', told));
  }
}

/** Whether one of the party can tell what something is as they find it: a scroll of a spell they could read. */
function isMadeOut({ shelf, cast }: AdventureBoard, id: string): boolean {
  const item = magicItemOf(id);
  const spell = item?.sort === 'scroll' ? shelf.spellOf(item.of) : undefined;
  if (!spell) return false;
  return cast.some(({ band, fighter }) => !band && isUp(fighter) && mayRead(fighter.creature, spell));
}

function inALine(parts: readonly string[]): string {
  return encodeI18nList(parts, encodeI18nMessage('feature.dungeonRun.rules.comma'));
}

function say(key: string, params: Record<string, unknown>): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}

import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureLeavingsService } from '@axe/application/adventure/adventure-leavings.service';
import { AdventureLeverService } from '@axe/application/adventure/adventure-lever.service';
import { AdventureSurpriseService } from '@axe/application/adventure/adventure-surprise.service';
import { AdventureWonderService } from '@axe/application/adventure/adventure-wonder.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { callPieceWord } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { keepPouch, type RunCast } from '@axe/domain/adventure/run-board';
import { lootOf } from '@axe/domain/adventure/run-loot';
import { intoPouch, readRunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import {
  blockOf,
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
import { type Fighter, isUp } from '@axe/domain/rules5e/battle';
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
  private readonly leavings = inject(AdventureLeavingsService);
  private readonly levers = inject(AdventureLeverService);
  private readonly surprises = inject(AdventureSurpriseService);
  private readonly wonders = inject(AdventureWonderService);

  /** What of a floor nobody has put a hand to yet, of which one that is gone from the table is none. */
  untouched({ run, table, grid }: AdventureBoard): Untouched[] {
    return readRunThings(run.things).flatMap((thing) => {
      if (thing.done || !isTouched(thing)) return [];
      const block = blockOf(table.terrains, thing, grid.sizePx);
      return block ? [{ thing, block }] : [];
    });
  }

  /** Whether one of the party can put a hand to something, or to some cells of the floor, from where they stand. */
  reaches(
    { battle }: AdventureBoard,
    { thing }: { readonly thing: Pick<RunThing, 'x' | 'y' | 'w' | 'h'> },
    who: Fighter
  ): boolean {
    return isUp(who) && isBy(battle.ground, thing, who, IN_REACH);
  }

  /**
   * Has one of the party open something, puts what there is in it in the pouch, and tells the room: over the
   * one who did of what is magic, or of the gold where nothing is, as little has room there, and of all of it
   * in the chat. Whatever waits in it for whoever opens it does so first, and one that only looked like a
   * chest has nothing in it. A spring, a shrine and a lever do what they do for them instead.
   */
  open(board: AdventureBoard, one: RunCast, id: string): void {
    const found = this.untouched(board).find(({ thing }) => thing.id === id);
    if (!found || !this.reaches(board, found, one.fighter)) return;
    const { thing, block } = found;
    if (isWonder(thing)) {
      if (!this.wonders.touch(board, one, thing)) return;
      this.useUp(board, thing);
      void this.leavings.leave(thing.kind, block);
      return;
    }
    this.useUp(board, thing);
    if (!isOpenable(thing)) {
      void this.leavings.leave(thing.kind, block);
      this.levers.pull(board, one, thing);
      return;
    }
    const opened = { thing, block };
    this.surprises.prick(board, one, opened);
    if (this.surprises.rouse(board, one, opened)) return;
    void this.leavings.leave(thing.kind, block);
    this.take(board, one, thing);
  }

  /** Puts it down that what there was to do with something has been done. */
  private useUp({ run }: AdventureBoard, { id }: RunThing): void {
    const things = readRunThings(run.things).map((other) => (other.id === id ? { ...other, done: true } : other));
    GameObject.unwatched(() => (run.things = JSON.stringify(things)));
  }

  /** Puts what there is in something in the pouch of the party, and tells the room. */
  private take(board: AdventureBoard, { piece }: RunCast, thing: RunThing & { readonly kind: OpenedKind }): void {
    const { run, cast, shelf, words } = board;
    const pouch = readRunPouch(run.pouch);
    const loot = lootOf({
      thing,
      floor: run.floor,
      seed: Number(run.seed) || 0,
      treasure: readRunOptions(run.options).treasure,
      edition: shelf.edition,
      party: cast.flatMap(({ band, fighter: one }) => (band ? [] : [one.creature])),
      spells: shelf.spells,
      had: [...Object.keys(pouch.items), ...Object.values(pouch.worn).flat()],
    });
    GameObject.unwatched(() => keepPouch(run, intoPouch(pouch, loot)));

    const said = words.said();
    const items = loot.items.map((what) => said.item(what));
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

function inALine(parts: readonly string[]): string {
  return encodeI18nList(parts, encodeI18nMessage('feature.dungeonRun.rules.comma'));
}

function say(key: string, params: Record<string, unknown>): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}

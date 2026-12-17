import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureSurpriseService } from '@axe/application/adventure/adventure-surprise.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { callPieceWord } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { keepPouch, type RunCast } from '@axe/domain/adventure/run-board';
import { lootOf } from '@axe/domain/adventure/run-loot';
import { intoPouch, readRunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import {
  blockOf,
  isBy,
  isOpenable,
  type OpenedKind,
  readRunThings,
  type RunThing,
} from '@axe/domain/adventure/run-things';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { OPENED_LOOKS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { type Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

/** How near something, in cells, one has to be to open it. */
const IN_REACH = 1;

/** Something of a floor that is there to be opened still, and the block it stands as. */
export interface Unopened {
  readonly thing: RunThing & { readonly kind: OpenedKind };
  readonly block: Terrain;
}

/**
 * The chests, the coffins and whatever else of a floor has something in it. Only the seat that runs the
 * adventure opens any of it, on the word of whoever plays the one who does, and what there is in it is
 * worked out only then.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLootService {
  private readonly chat = inject(ChatMessageService);
  private readonly models = inject(BundledModelIntakeService);
  private readonly store = inject(ObjectStore);
  private readonly surprises = inject(AdventureSurpriseService);

  /** What of a floor nobody has opened yet, of which one that is gone from the table is none. */
  unopened({ run, table, grid }: AdventureBoard): Unopened[] {
    return readRunThings(run.things).flatMap((thing) => {
      if (thing.done || !isOpenable(thing)) return [];
      const block = blockOf(table.terrains, thing, grid.sizePx);
      return block ? [{ thing, block }] : [];
    });
  }

  /** Whether one of the party can open something from where they stand. */
  reaches({ battle }: AdventureBoard, { thing }: Unopened, who: Fighter): boolean {
    return isUp(who) && isBy(battle.ground, thing, who, IN_REACH);
  }

  /**
   * Has one of the party open something, puts what there is in it in the pouch, and tells the room: over the
   * one who did of what is magic, or of the gold where nothing is, as little has room there, and of all of it
   * in the chat. Whatever waits in it for whoever opens it does so first, and one that only looked like a
   * chest has nothing in it.
   */
  open(board: AdventureBoard, one: RunCast, id: string): void {
    const { run } = board;
    const found = this.unopened(board).find(({ thing }) => thing.id === id);
    if (!found || !this.reaches(board, found, one.fighter)) return;
    const opened = readRunThings(run.things).map((other) => (other.id === id ? { ...other, done: true } : other));
    GameObject.unwatched(() => (run.things = JSON.stringify(opened)));
    this.surprises.prick(board, one, found);
    if (this.surprises.rouse(board, one, found)) return;
    void this.leaveOpen(found);
    this.take(board, one, found);
  }

  /**
   * Has the block something stands as look as it does once it has been opened, or lie there broken for
   * anybody to walk over, as soon as that look is read. One whose look cannot be read stays as it was.
   */
  private async leaveOpen({ thing, block }: Unopened): Promise<void> {
    const look = OPENED_LOOKS[thing.kind];
    if (!look || !block.modelIdentifier) return;
    const model = await this.models.identifierOf(look.model);
    if (!model || this.store.get(block.identifier) !== block) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        block.modelIdentifier = model;
        block.height = look.height;
        if (look.isWreck) block.mode = TerrainViewState.FLOOR;
      })
    );
  }

  /** Puts what there is in something in the pouch of the party, and tells the room. */
  private take(board: AdventureBoard, { piece }: RunCast, { thing }: Unopened): void {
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

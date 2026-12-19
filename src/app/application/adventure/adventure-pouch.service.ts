import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { keepFighters, keepPouch, type RunCast } from '@axe/domain/adventure/run-board';
import { putOn, readRunPouch, type RunPouch, takeOff, wornBy } from '@axe/domain/adventure/run-pouch';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { gearRefusal, withGear } from '@axe/domain/rules5e/magic-items';
import { drink } from '@axe/domain/rules5e/uses';

/**
 * What the party does with what it carries while no fight is on: potions drunk, and what is magic put on and
 * taken off. Only the seat that runs the adventure does any of it, on the word of whoever plays the one it is
 * for.
 */
@Injectable({ providedIn: 'root' })
export class AdventurePouchService {
  private readonly fights = inject(AdventureFightService);
  private readonly stage = inject(AdventureStageService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  /** Has one of the party drink a potion, or pours it into them where they lie. */
  drink(board: AdventureBoard, { fighter }: RunCast, id: string): void {
    const { run, battle } = board;
    const beats = drink(battle, fighter, id, this.fights.draw);
    if (beats.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepFighters(run, [fighter]);
        keepPouch(run, { ...readRunPouch(run.pouch), items: battle.pouch ?? {} });
        this.stage.showAtOnce(board, beats);
      })
    );
  }

  /** Has one of the party put something on, what they wore in its place going back in the pouch. */
  putOn(board: AdventureBoard, one: RunCast, id: string): void {
    const pouch = readRunPouch(board.run.pouch);
    const { creature } = one.fighter;
    if (gearRefusal(creature, wornBy(pouch, one.mark), id, board.shelf.edition)) return;
    this.change(board, one, pouch, putOn(pouch, one.mark, id), 'putOn', id);
  }

  /** Has one of the party take something off and put it back in the pouch. */
  takeOff(board: AdventureBoard, one: RunCast, id: string): void {
    const pouch = readRunPouch(board.run.pouch);
    this.change(board, one, pouch, takeOff(pouch, one.mark, id), 'takeOff', id);
  }

  /**
   * Writes down what one of the party wears now, and on the sheet of one of the books' what that makes of
   * their numbers and their blows. Nobody writes over the sheet of somebody's own.
   */
  private change(
    { run, shelf, words }: AdventureBoard,
    { mark, piece }: RunCast,
    before: RunPouch,
    after: RunPouch | null,
    what: 'putOn' | 'takeOff',
    id: string
  ): void {
    if (!after) return;
    const key = readRulesKey(piece.rulesKey);
    const bare = key && 'role' in key ? shelf.creatureOf(key) : undefined;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        if (key && bare) {
          const [from, to] = [before, after].map((pouch) => withGear(bare, wornBy(pouch, mark), shelf.edition));
          growSheet(piece, from, to, { key, t: this.t, words });
        }
        keepPouch(run, after);
      })
    );
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nMessage(`feature.dungeonRun.said.${what}`, { name: saidNameOf(piece), what: words.said().item(id) })
    );
  }
}

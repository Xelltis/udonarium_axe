import { inject, Injectable } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { escapedOf, sparedOf } from '@axe/domain/adventure/run-board';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunBands, type RunEnd } from '@axe/domain/adventure/run-records';
import {
  BEAT_MS,
  felledOf,
  hoursAndMinutes,
  playedUntil,
  readRunTally,
  type RunTally,
} from '@axe/domain/adventure/run-tally';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * What a party has come to on an adventure, counted as it goes and told to the room as it ends. Only the
 * seat that runs the adventure writes any of it down.
 */
@Injectable({ providedIn: 'root' })
export class AdventureTallyService {
  private readonly chat = inject(ChatMessageService);
  private readonly store = inject(ObjectStore);

  /** What the party has done so far, the floor it is on counted in. */
  now(run: DungeonRun): RunTally {
    const tally = readRunTally(run.tally);
    if (run.end) return tally;
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter);
    const here = felledOf(readRunBands(run.bands), pieces, escapedOf(run), sparedOf(run));
    return {
      ...tally,
      foes: tally.foes + here.foes,
      bosses: tally.bosses + here.bosses,
      ms: run.isPaused ? tally.ms : playedUntil(tally.ms, Number(run.clock) || 0, Date.now()),
    };
  }

  /** Writes down the time played, once there is enough of it to be worth the writing. */
  beat(run: DungeonRun): void {
    const now = Date.now();
    if (run.end || Math.abs(now - (Number(run.clock) || 0)) < BEAT_MS) return;
    const { ms } = this.now(run);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        run.tally = JSON.stringify({ ...readRunTally(run.tally), ms });
        run.clock = now;
      })
    );
  }

  /** Counts in all that was done on the floor the party is about to leave, whose foes go with it. */
  leaveFloor(run: DungeonRun): void {
    const tally = this.now(run);
    run.tally = JSON.stringify({ ...tally, floors: tally.floors + 1 });
    run.clock = Date.now();
  }

  /** Writes down that an adventure is over and how, with all that came of it, and tells the room. */
  close(run: DungeonRun, end: RunEnd): void {
    if (run.end) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        run.tally = JSON.stringify(this.now(run));
        run.over = end;
      })
    );
    this.tell(run, end);
  }

  /** Tells the room what came of an adventure, one that was over or one that was left. */
  tell(run: DungeonRun, how: RunEnd | 'left'): void {
    const { foes, bosses, ms } = this.now(run);
    const zone = encodeI18nMessage(`feature.dungeonRun.zone.${adventureZoneOf(run.zone).id}`);
    const { gold } = readRunPouch(run.pouch);
    const { hours, minutes } = hoursAndMinutes(ms);
    const time = encodeI18nMessage(`feature.dungeonRun.result.${hours > 0 ? 'hours' : 'minutes'}`, { hours, minutes });
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nList(
        [
          encodeI18nMessage(`feature.dungeonRun.said.over.${how}`, { zone, floor: run.floor }),
          encodeI18nMessage('feature.dungeonRun.said.result', { time, foes, bosses, gold, seed: run.seed }),
        ],
        '\n'
      )
    );
  }
}

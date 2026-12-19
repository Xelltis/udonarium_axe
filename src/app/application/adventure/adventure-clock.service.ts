import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRoomBefore, readRunFight } from '@axe/domain/adventure/run-records';
import {
  dayOf,
  HOUR_S,
  readRunTime,
  ROUND_S,
  type RunTime,
  timeOn,
  WAKE_DIE,
  walkSeconds,
  writeRunTime,
} from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { Config } from '@axe/domain/peer/config';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/conditions';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** Where the party stood when the board was last looked over, and on which floor. */
interface Footing {
  readonly floor: string;
  readonly at: ReadonlyMap<string, number>;
}

/**
 * The time in the story of the adventure the room is on: it goes on as the party walks, fights, sees to
 * things and rests, those of the party who lie fallen come round with it, and the room's clock shows it
 * while the adventure has the clock.
 *
 * Asked of the seat that runs the adventure alone, which writes the time with the rest of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureClockService {
  private readonly stage = inject(AdventureStageService);
  private readonly chat = inject(ChatMessageService);

  /** Where the dice come from, for a test to load them. */
  draw: Draw = Math.random;

  private footing: Footing | null = null;

  /** The time of an adventure as it stands. */
  timeOf(run: DungeonRun): RunTime {
    return readRunTime(run.storyTime);
  }

  /**
   * Has so many seconds go by. Those of the party who lie fallen come round on time, with a hit point,
   * and the room is told so.
   */
  pass(board: AdventureBoard, seconds: number, { wears = true } = {}): void {
    const { time, woken } = timeOn(this.withWakes(board, this.timeOf(board.run)), seconds);
    this.write(board.run, time);
    this.wake(board, woken);
    if (wears) this.wear(board, seconds);
  }

  /**
   * Has the spells that called somebody up or keep somebody in another shape run out with no fight on, where
   * their time is up: a fight counts their rounds itself.
   */
  private wear(board: AdventureBoard, seconds: number): void {
    const fighters = board.cast.map(({ fighter }) => fighter);
    const beats = wearBetweenFights(fighters, seconds / ROUND_S);
    GameObject.unwatched(() => GameObject.batch(() => keepFighters(board.run, fighters)));
    if (beats.length > 0) this.stage.showAtOnce(board, beats);
  }

  /**
   * Has each of the party who lies fallen, and steady, roll for the hours after which they come round, and
   * answers what is to be said of it. One who has been brought up in the meantime has no time to come round by.
   */
  fallen(board: AdventureBoard): string[] {
    const before = this.timeOf(board.run);
    const time = this.withWakes(board, before);
    if (time === before) return [];
    this.write(board.run, time);
    return board.cast.flatMap(({ mark, piece }) => {
      const at = time.wakes[mark];
      if (at === undefined || before.wakes[mark] === at) return [];
      return [say('fallen', { name: saidNameOf(piece), hours: Math.round((at - time.now) / HOUR_S) })];
    });
  }

  /**
   * Has the time the party took to walk where it stands now go by: as long as the one who went furthest
   * since the board was looked over last took, at their pace. Nothing goes by while a fight is on, whose
   * rounds are counted instead, nor as the party comes to another floor.
   */
  walked(board: AdventureBoard): void {
    const { run, cast, grid } = board;
    const floor = `${run.identifier} ${run.floor} ${run.tableIdentifier}`;
    const party = cast.filter(({ band, fighter }) => !band && isUp(fighter));
    const last = this.footing?.floor === floor ? this.footing.at : null;
    this.footing = { floor, at: new Map(party.map(({ mark, fighter }) => [mark, fighter.at])) };
    if (!last || readRunFight(run.fight)) return;
    let seconds = 0;
    for (const { mark, fighter } of party) {
      const from = last.get(mark);
      if (from === undefined || from === fighter.at) continue;
      const feet = feetBetween(grid, { at: from, span: fighter.span }, fighter);
      seconds = Math.max(seconds, walkSeconds(feet, fighter.hidden !== undefined));
    }
    if (seconds > 0) this.pass(board, seconds);
  }

  /** Writes when a long rest was had, from its beginning to its end. */
  rested(run: DungeonRun, began: number): void {
    const time = this.timeOf(run);
    this.write(run, { ...time, longBegan: began, longEnded: time.now });
  }

  /** Has the room's clock show the time of an adventure, where the adventure took the clock over. */
  show(run: DungeonRun): void {
    if (!readRoomBefore(run.before)?.gameClock) return;
    const { day, minutes } = dayOf(this.timeOf(run).now);
    const clock = Config.instance.gameClock;
    if (clock.mode === 'hours' && clock.day === day && clock.minutes === minutes) return;
    Config.instance.gameClock = { ...clock, mode: 'hours', day, minutes };
  }

  /** The time with a time to come round by for each of the party who lies fallen and has none, and none for the rest. */
  private withWakes(board: AdventureBoard, time: RunTime): RunTime {
    const party = board.cast.filter(({ band }) => !band);
    const fallen = (one: RunCast): boolean => !one.fighter.dead && one.fighter.hp <= 0;
    const wakes: Record<string, number> = {};
    for (const one of party) {
      if (!fallen(one)) continue;
      wakes[one.mark] = time.wakes[one.mark] ?? time.now + rollDie(WAKE_DIE, this.draw) * HOUR_S;
    }
    const same =
      Object.keys(wakes).length === Object.keys(time.wakes).length &&
      Object.entries(wakes).every(([mark, at]) => time.wakes[mark] === at);
    return same ? time : { ...time, wakes };
  }

  private write(run: DungeonRun, time: RunTime): void {
    const text = writeRunTime(time);
    if (run.storyTime !== text) run.storyTime = text;
    this.show(run);
  }

  /** Has those of the party who come round now get up with a hit point, and tells the room. */
  private wake(board: AdventureBoard, marks: readonly string[]): void {
    const woken = board.cast.filter(({ band, mark, fighter }) => !band && marks.includes(mark) && !fighter.dead);
    if (woken.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of woken) {
          fighter.hp = Math.max(1, fighter.hp);
          dressFighter(piece, fighter, () => true, board.words);
        }
        keepFighters(
          board.run,
          woken.map(({ fighter }) => fighter)
        );
      })
    );
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nList(
        woken.map(({ piece }) => say('wakes', { name: saidNameOf(piece) })),
        '\n'
      )
    );
  }
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}

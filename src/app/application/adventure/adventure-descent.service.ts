import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { AdventureFloorService } from '@axe/application/adventure/adventure-floor.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureSoulsService } from '@axe/application/adventure/adventure-souls.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { callSceneFade } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepStanding } from '@axe/domain/adventure/run-board';
import {
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readRunOptions,
  readRunStanding,
  type RunBand,
} from '@axe/domain/adventure/run-records';
import { isPartyAtStairs, stairsOf } from '@axe/domain/adventure/run-things';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isItsOwn } from '@axe/domain/rules5e/battle';
import { withoutAnchor } from '@axe/domain/rules5e/climbing-gear';
import { goneAlong } from '@axe/domain/rules5e/lasting-areas';
import { asRulesEdition } from '@axe/domain/rules5e/rules-data';
import { SCENE_FADE } from '@axe/domain/scene/board-scene-parts';
import { piecesByKey } from '@axe/domain/scene/scene-cast';

/**
 * The party going down the stairs to the next floor, with all they have and as they are. Only the seat that
 * runs the adventure has them go, on the word of any seat that may say so.
 */
@Injectable({ providedIn: 'root' })
export class AdventureDescentService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly called = inject(AdventureCalledService);
  private readonly chat = inject(ChatMessageService);
  private readonly floors = inject(AdventureFloorService);
  private readonly lamps = inject(AdventureLampsService);
  private readonly seat = inject(AdventureSeatService);
  private readonly souls = inject(AdventureSoulsService);
  private readonly store = inject(ObjectStore);
  private readonly tallies = inject(AdventureTallyService);

  /** Whether the next floor is being built, for a second word not to build another. */
  private isGoing = false;

  /**
   * Whether a seat may have the party go down: whoever leads at any time, and one who plays one of the party
   * once everybody on their feet stands by the stairs.
   */
  mayAsk(board: AdventureBoard, seat: PeerCursor): boolean {
    if (this.adventure.mayLead(seat)) return true;
    const isTheirs = board.cast.some(
      (one) => !one.band && !one.ally && isItsOwn(one.fighter) && this.adventure.mayPlay(one.piece, seat)
    );
    return isTheirs && this.isGathered(board);
  }

  /** Whether everybody of the party on their feet stands by the stairs. */
  isGathered({ cast, battle, run }: AdventureBoard): boolean {
    const party = cast.flatMap(({ band, ally, fighter }) => (!band && !ally && isItsOwn(fighter) ? [fighter] : []));
    return isPartyAtStairs(battle.ground, run.things, party);
  }

  /**
   * Builds the next floor and has the party go down to it, the one they leave taken away unless those are
   * kept. Answers whether they went: they stay where they are if a fight begins before there is a floor to go
   * down to, or if it cannot be built.
   */
  async descend(run: DungeonRun): Promise<boolean> {
    if (this.isGoing || !this.mayGo(run)) return false;
    this.isGoing = true;
    try {
      this.chat.sendSystemNotice('adventure', encodeI18nMessage('feature.dungeonRun.said.descending'));
      const floor = run.floor + 1;
      const tools = await this.floors.toolsOf(asRulesEdition(run.edition));
      const built = await this.floors.build({
        zone: zoneOfFloor(floor).id,
        floor,
        seed: Number(run.seed) || 0,
        options: readRunOptions(run.options),
      });
      if (this.mayGo(run)) {
        callSceneFade();
        await delay(SCENE_FADE.inMs);
      }
      if (!this.mayGo(run)) {
        this.floors.discard(built);
        return false;
      }

      const left = run.table;
      GameObject.unwatched(() =>
        GameObject.batch(() => {
          const along = this.souls.takenAlong(run);
          this.leave(run, along);
          run.zone = zoneOfFloor(floor).id;
          run.floor = floor;
          this.floors.settle(run, built, this.partyOf(run), tools, this.called.alliesOf(run));
          this.souls.settle(run, along);
        })
      );
      this.floors.enter(run);
      if (left && !readRunOptions(run.options).keepsFloors) this.floors.remove(left);
      return true;
    } catch (error) {
      Logger.warn('[Adventure] the next floor could not be built', error);
      this.chat.sendSystemNotice('adventure', encodeI18nMessage('feature.dungeonRun.said.noFloor'));
      return false;
    } finally {
      this.isGoing = false;
    }
  }

  /** Whether the party may go down as things stand: there are stairs, nobody fights, and one of them is up to walk. */
  private mayGo(run: DungeonRun): boolean {
    if (DungeonRun.current() !== run || run.isLost || !this.seat.runs() || readRunFight(run.fight)) return false;
    const board = stairsOf(run.things) && this.boards.read(run);
    return !!board && board.cast.some(({ band, ally, fighter }) => !band && !ally && isItsOwn(fighter));
  }

  /**
   * Counts in what was done on the floor, and takes its foes away with all that was kept of them, how worn what stands
   * there is, and what spells have left there but for what goes about with somebody, and the foes in a container taken
   * along. Nobody goes on anchored to anything there.
   */
  private leave(run: DungeonRun, along: readonly RunBand[]): void {
    this.tallies.leaveFloor(run);
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    const taken = along.flatMap(({ pieces }) => pieces);
    const foes = readRunBands(run.bands).flatMap(({ pieces }) => pieces);
    for (const mark of foes) if (!taken.includes(mark)) named.get(mark)?.destroy();
    const lost = readMarks(run.allies).filter((mark) => named.get(mark)?.location.name === GRAVEYARD_LOCATION);
    for (const mark of lost) named.get(mark)?.destroy();
    if (lost.length > 0) run.allies = JSON.stringify(readMarks(run.allies).filter((mark) => !lost.includes(mark)));
    const kept = readFightersKept(run.fighters);
    const heroes = [...readMarks(run.heroes), ...readMarks(run.allies), ...taken];
    const going = heroes.flatMap((mark) => {
      const was = kept[mark];
      return was ? [[mark, was.effects ? { ...was, effects: withoutAnchor(was.effects) } : was]] : [];
    });
    run.fighters = JSON.stringify(Object.fromEntries(going));
    keepStanding(run, goneAlong(readRunStanding(run.standing)));
    this.lamps.leave(run);
  }

  /** Those of the party who stand on the table, or lie there. */
  private partyOf(run: DungeonRun): GameCharacter[] {
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return readMarks(run.heroes).flatMap((mark) => {
      const piece = named.get(mark);
      return piece?.location.name === 'table' ? [piece] : [];
    });
  }
}

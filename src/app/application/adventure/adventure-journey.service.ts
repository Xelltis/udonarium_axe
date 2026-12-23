import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { countryWords, paceWords } from '@axe/application/adventure/camp-words';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { partyLoad } from '@axe/domain/adventure/party-load';
import { climeAbroad, keepCarried, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import { HOUR_S } from '@axe/domain/adventure/run-time';
import { isHere, isUp } from '@axe/domain/rules5e/battle';
import { isLaden } from '@axe/domain/rules5e/burdens';
import { findWay, forage, gallop, gallopOf, type Journey, milesIn, paceOver } from '@axe/domain/rules5e/journeys';

/** The most hours a party travels at once. */
export const MOST_HOURS = 16;

/**
 * The party of an adventure travelling over land for some hours, by the book it is played by: how far it gets at the
 * pace it chose, whoever sees to it finding the way and something to eat, and what so many hours on its feet in a day
 * and the weather out there do to it. The board stays as it is.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureJourneyService {
  private readonly boards = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly rests = inject(AdventureRestService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    this.deeds.handle('journey', (run, deed) => this.travel(run, deed));
  }

  /** Has the party travel, unless it may not leave now. */
  go(board: AdventureBoard, { country, hours, road, gallop: isGalloping }: Journey): void {
    if (hours < 1 || hours > MOST_HOURS || this.rests.barOf(board) !== null) return;
    this.deeds.do(board.run, {
      is: 'journey',
      country,
      hours,
      ...(road ? { road } : {}),
      ...(isGalloping ? { gallop: true } : {}),
    });
  }

  /**
   * Whether the party may have its mounts gallop for the first hour of its way (see `gallopOf`), which none does that
   * has more to carry than it can.
   */
  gallopOf(board: AdventureBoard): 'may' | 'tired' | null {
    const { run, cast, battle } = board;
    if (isLaden(partyLoad(run, cast, battle))) return null;
    return gallopOf(
      battle,
      this.walkersOf(board).map(({ fighter }) => fighter)
    );
  }

  private travel(run: DungeonRun, asked: Journey): void {
    const board = this.boards.read(run);
    if (!board || this.rests.barOf(board) !== null) return;
    const { battle } = board;
    battle.clime = climeAbroad(run);
    const walkers = this.walkersOf(board);
    if (walkers.length < 1) return;
    const { errands = {}, pace: chosen = 'plain' } = readRunCamp(run.camp);
    const { draw } = this.clock;
    const party = walkers.map(({ fighter }) => fighter);
    const journey: Journey = { ...asked, gallop: asked.gallop === true && this.gallopOf(board) === 'may' };
    const pace = paceOver(battle, party, chosen, journey);
    const at = (errand: string): RunCast[] => walkers.filter(({ mark }) => errands[mark] === errand);
    const miles = milesIn(battle, party, pace, journey, isLaden(partyLoad(run, board.cast, battle)));
    const { beats, isLost } = findWay(battle, party, at('navigate')[0]?.fighter, pace, journey, draw);
    for (const { fighter } of at('forage')) beats.push(...forage(battle, fighter, pace, journey, draw));
    beats.push(...this.clock.march(board, walkers, journey.hours * HOUR_S));
    const ridden = journey.gallop ? gallop(battle, party) : [];
    GameObject.unwatched(() => {
      keepFighters(run, [...new Set([...party, ...ridden])]);
      keepCarried(run, battle);
    });
    const said = { country: countryWords(this.t, journey.country), hours: journey.hours };
    this.chat.sendSystemNotice(
      'adventure',
      isLost ? say('astray', said) : say('travelled', { ...said, miles, pace: paceWords(this.t, pace) })
    );
    this.rests.show(board, beats);
    this.clock.goBy(run, journey.hours * HOUR_S, { away: 'abroad' });
  }

  /** Those of the party who go on their own feet, or wings. */
  private walkersOf({ cast }: AdventureBoard): RunCast[] {
    return cast.filter(({ band, fighter }) => !band && !fighter.called && isUp(fighter) && isHere(fighter));
  }
}

function say(key: string, params: Record<string, unknown>): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}

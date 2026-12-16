import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { Logger } from '@axe/core/logging/logger';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepBattle, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, type RunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type Beat, isUp, winnerOf } from '@axe/domain/rules5e/battle';
import { takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';

/** How many things somebody does by itself in one turn at the most, so that no turn can go on for ever. */
export const MOST_STEPS = 40;
/** How many presses of the round it takes at the most to come to somebody's turn, past the ends of two rounds. */
const MOST_PRESSES = 8;

/** Whether one of an adventure takes its turns by itself: a foe unless a hand plays it, one of the party where asked to. */
export function actsByItself({ piece, band }: Pick<RunCast, 'piece' | 'band'>): boolean {
  return band ? piece.autoPlay !== '0' : piece.autoPlay === '1';
}

/**
 * Plays the turns of a fight on the seat that runs the adventure: what happens as each begins and ends,
 * whatever those who act by themselves do in theirs, and the round pressed on as they are done. The turn
 * of one a hand plays is begun and left to it.
 *
 * Everything is worked out anew from the table before each thing done, so a piece moved or healed by hand
 * meanwhile is taken as it stands, and another seat may take over between any two.
 */
@Injectable({ providedIn: 'root' })
export class AdventureTurnService {
  private readonly boards = inject(AdventureBoardService);
  private readonly fights = inject(AdventureFightService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly seat = inject(AdventureSeatService);
  private readonly stage = inject(AdventureStageService);
  private readonly turns = inject(TurnOrderService);
  private readonly store = inject(ObjectStore);

  private isPlaying = false;
  /** How many things the one whose turn it is has done by itself. */
  private steps = 0;
  /** How often the round was pressed since it last came to somebody of the fight; past the most, it is left to a hand. */
  private presses = 0;

  /** Plays the fight of an adventure on until it is over, stopped, or somebody's whose turn is played by hand. */
  async play(run: DungeonRun): Promise<void> {
    if (this.isPlaying) return;
    this.isPlaying = true;
    try {
      while (await this.goOn(run));
    } catch (error) {
      Logger.warn('[Adventure] a turn could not be played', error);
    } finally {
      this.isPlaying = false;
    }
  }

  /** Does the next thing there is to do, and answers whether there may be more. */
  private async goOn(run: DungeonRun): Promise<boolean> {
    if (this.turns.phase === 'idle') this.presses = 0;
    if (DungeonRun.current() !== run || run.isPaused || !this.seat.runs() || this.turns.phase === 'idle') return false;
    const fight = readRunFight(run.fight);
    const board = fight && this.boards.read(run);
    if (!fight || !board) return false;

    for (const one of board.cast) if (one.band && one.fighter.dead) this.stage.fall(board, one);
    const winner = winnerOf(board.battle);
    if (winner) {
      this.fights.finish(run, winner);
      return false;
    }
    if (this.turns.phase !== 'acting' || !this.turns.currentIdentifier) return this.press();

    const current = board.cast.find(({ piece }) => piece.identifier === this.turns.currentIdentifier);
    if (!current || !board.battle.fighters.includes(current.fighter)) {
      const piece = this.store.get(this.turns.currentIdentifier);
      const isOfIt = piece instanceof GameCharacter && fight.order.includes(piece.sceneKey);
      return (current !== undefined || isOfIt) && this.press();
    }
    this.presses = 0;
    if (current.fighter.dead) return this.press();
    if (fight.who !== current.mark || fight.round !== board.battle.round) return this.open(board, fight, current);

    if (!isUp(current.fighter)) return this.press();
    if (!actsByItself(current)) return false;
    const beats = this.steps < MOST_STEPS ? takeStep(board.battle, current.fighter, this.fights.draw) : null;
    if (!beats) return this.press();
    this.steps++;
    await this.show(board, fight, beats);
    return true;
  }

  /** Ends the turn played last and begins the one the round is at, whoever has seen the party meanwhile joining in. */
  private async open(board: AdventureBoard, fight: RunFight, current: RunCast): Promise<boolean> {
    const { run, battle } = board;
    const { draw } = this.fights;
    const before = board.cast.find(({ mark, fighter }) => mark === fight.who && battle.fighters.includes(fighter));
    const beats: Beat[] = before ? endTurn(battle, before.fighter, draw) : [];
    if (before) {
      for (const one of board.cast) {
        if (one === before || !battle.fighters.includes(one.fighter) || !actsByItself(one)) continue;
        beats.push(...takeLegendary(battle, one.fighter, draw));
      }
    }
    beats.push(...beginTurn(battle, current.fighter, draw));
    this.steps = 0;
    await this.show(board, { ...fight, who: current.mark, round: battle.round }, beats);
    const now = this.boards.read(run);
    if (now) this.fights.join(run, this.lookout.noticing(now));
    return true;
  }

  private async show(board: AdventureBoard, fight: RunFight, beats: readonly Beat[]): Promise<void> {
    GameObject.unwatched(() => GameObject.batch(() => keepBattle(board.run, board.battle, fight)));
    await this.stage.show(board, beats);
  }

  private press(): boolean {
    if (++this.presses > MOST_PRESSES) return false;
    this.turns.next({ trusted: true });
    return true;
  }
}

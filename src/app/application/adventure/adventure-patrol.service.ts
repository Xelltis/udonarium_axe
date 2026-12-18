import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { GameObject } from '@axe/core/sync/game-object';
import { cellsTooNear } from '@axe/domain/adventure/bands-apart';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { planRound } from '@axe/domain/adventure/patrol';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How long a step of a round takes where it is seen, in ms: a stroll beside the pace of a fight. */
export const ROUND_STEP_MS = 260;

/**
 * Walks the bands that keep a round about a floor while no fight is on, a little way at a time. Asked of
 * the seat that runs the adventure alone; a fight breaking out, or the adventure being stopped, ends a
 * round where it has come to.
 */
@Injectable({ providedIn: 'root' })
export class AdventurePatrolService {
  private readonly boards = inject(AdventureBoardService);
  private readonly seat = inject(AdventureSeatService);

  /** Where the dice come from, for a test to load them. */
  draw: Draw = Math.random;

  /** Where each band stood as this seat first saw it, by the band, which its round keeps about. */
  private readonly posts = new Map<string, number>();
  private isWalking = false;

  /** Has every band that keeps a round walk on a little. */
  async round(run: DungeonRun): Promise<void> {
    if (this.isWalking || run.isPaused || !this.seat.runs()) return;
    const board = this.boards.read(run);
    if (!board || !this.mayGoOn(board)) return;
    this.isWalking = true;
    try {
      const taken = new Set(
        board.cast.flatMap(({ fighter }) => (fighter.dead ? [] : footprintOf(board.grid, fighter)))
      );
      await Promise.all(patrolsOf(board).map((members) => this.walk(board, members, taken)));
    } finally {
      this.isWalking = false;
    }
  }

  private async walk(board: AdventureBoard, members: readonly RunCast[], taken: Set<number>): Promise<void> {
    const { run, battle, grid } = board;
    const [{ band, fighter }] = members;
    const key = `${run.identifier} ${run.floor} ${band?.id}`;
    const post = this.posts.get(key) ?? fighter.at;
    this.posts.set(key, post);
    const walkers = members.map((one) => one.fighter);
    for (const one of walkers) for (const cell of footprintOf(grid, one)) taken.delete(cell);
    const others = board.cast.filter((one) => one.band && one.band.id !== band?.id && !one.fighter.dead);
    const near = cellsTooNear(
      battle.ground,
      others.map((one) => one.fighter.at)
    );
    const ways = planRound(battle.ground, walkers, new Set([...taken, ...near]), post, this.draw);
    ways.forEach((way, index) => {
      const at = way.at(-1) ?? walkers[index].at;
      for (const cell of footprintOf(grid, { at, span: walkers[index].span })) taken.add(cell);
    });
    this.boards.shade(board, ways.flat());
    const last = Math.max(...ways.map(({ length }) => length)) - 1;
    for (let step = 1; step <= last; step++) {
      if (!this.mayGoOn(board)) return;
      const moves = members.flatMap(({ piece, fighter: walker }, index) => {
        const at = ways[index][step];
        if (at === undefined) return [];
        const isSeen = !this.isInstant(run) && this.boards.isSeen(board, { ...walker, at });
        return isSeen || step === ways[index].length - 1 ? [{ piece, at, isSeen }] : [];
      });
      GameObject.unwatched(() =>
        GameObject.batch(() => moves.forEach(({ piece, at }) => this.boards.stand(board, piece, at)))
      );
      if (moves.some(({ isSeen }) => isSeen)) await new Promise((resolve) => setTimeout(resolve, ROUND_STEP_MS));
    }
  }

  private mayGoOn(board: AdventureBoard): boolean {
    return !board.run.isPaused && this.seat.runs() && this.boards.isExplored(board);
  }

  private isInstant(run: DungeonRun): boolean {
    return document.hidden || readRunOptions(run.options).pace === 'instant';
  }
}

/** Those of each band that keeps a round who are there to walk it, but for a band a hand has hold of. */
function patrolsOf({ cast }: AdventureBoard): RunCast[][] {
  const carried = new Set(PeerCursor.linkedCursors().map(({ carrying }) => carrying));
  const bands = new Map<string, RunCast[]>();
  for (const one of cast) {
    const { band, fighter } = one;
    if (!band || band.mood !== 'patrol' || band.roused || band.stung || !isUp(fighter)) continue;
    bands.set(band.id, [...(bands.get(band.id) ?? []), one]);
  }
  return [...bands.values()].filter((members) => members.every((one) => actsByItself(one) && !carried.has(one.mark)));
}

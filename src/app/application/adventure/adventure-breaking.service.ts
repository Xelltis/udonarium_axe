import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLockService } from '@axe/application/adventure/adventure-lock.service';
import { AdventureLootService } from '@axe/application/adventure/adventure-loot.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureWallsService } from '@axe/application/adventure/adventure-walls.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepSnares, keepStanding, keepWorn, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunWorn } from '@axe/domain/adventure/run-records';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { batter } from '@axe/domain/rules5e/battering';
import { type Beat, isUp } from '@axe/domain/rules5e/battle';
import { fixtureOfId } from '@axe/domain/rules5e/fixture-ids';
import { brokenAbout, burst } from '@axe/domain/rules5e/fixtures';

/**
 * What of a floor is broken: the doors and the chests, the lids of pits and the statues that breathe fire, burst open
 * by strength or struck to pieces while no fight is on, and what a fight or a spell has broken taken off the table. A
 * door is gone, as is a section of a wall a spell left for good, and what was shut in a chest is there to be had. Only
 * the seat that runs the adventure does any of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureBreakingService {
  private readonly boards = inject(AdventureBoardService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly fights = inject(AdventureFightService);
  private readonly locks = inject(AdventureLockService);
  private readonly loot = inject(AdventureLootService);
  private readonly stage = inject(AdventureStageService);
  private readonly walls = inject(AdventureWallsService);

  constructor() {
    this.deeds.handle('broken', (run) => this.settle(run));
  }

  /** Has one of the party try to burst something beside them open, and answers how long that takes, in seconds. */
  burst(board: AdventureBoard, one: RunCast, id: string): number {
    this.keep(board, one, burst(board.battle, one.fighter, id, this.fights.draw));
    return ROUND_S;
  }

  /** Has one of the party strike at something beside them till it is in pieces, and answers how long that takes. */
  batter(board: AdventureBoard, one: RunCast, id: string): number {
    const { beats, rounds } = batter(board.battle, one.fighter, id, this.fights.draw);
    this.keep(board, one, beats);
    return Math.max(1, rounds) * ROUND_S;
  }

  /**
   * Takes off the table the doors and the sections of walls that were broken since it was looked at last, and once no
   * fight is on has what is in the chests that were be the party's, whoever of them is up having opened them, or else
   * the one named.
   */
  settle(run: DungeonRun, by?: string): void {
    this.walls.fell(run);
    const worn = readRunWorn(run.worn);
    const board = Object.keys(worn).length > 0 ? this.boards.read(run) : null;
    if (!board) return;
    const broken = brokenAbout(board.battle);
    const doors = broken.flatMap(({ sort, cells }) => (sort === 'door' ? cells : []));
    const leaves = [...new Set(doors.flatMap((cell) => this.boards.doorAt(board, cell) ?? []))];
    const things = run.fight ? [] : broken.filter(({ sort }) => sort === 'thing');
    const settled = [...broken.filter(({ sort }) => sort === 'door'), ...things].map(({ id }) => id);
    if (settled.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const leaf of leaves) leaf.destroy();
        const left = Object.entries(worn).filter(([id]) => !settled.includes(id));
        keepWorn(run, Object.fromEntries(left));
      })
    );
    if (leaves.length > 0) SoundEffect.play(PresetSound.damageLarge);
    const heroes = board.cast.filter(({ band, fighter }) => !band && isUp(fighter));
    const opener = heroes.find(({ mark }) => mark === by) ?? heroes[0];
    for (const { id } of opener ? things : []) {
      const now = this.boards.read(run);
      if (now) this.loot.open(now, opener, fixtureOfId(id)?.key ?? '', { afar: true });
    }
  }

  /** Writes down and shows what came of somebody being at something with no fight on. */
  private keep(board: AdventureBoard, { mark }: RunCast, beats: readonly Beat[]): void {
    const { run, battle } = board;
    if (beats.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepWorn(run, battle.worn);
        keepStanding(run, battle.standing);
        if (battle.snares) keepSnares(run, battle.snares);
        this.locks.keep(board);
      })
    );
    this.stage.showAtOnce(board, beats);
    this.settle(run, mark);
  }
}

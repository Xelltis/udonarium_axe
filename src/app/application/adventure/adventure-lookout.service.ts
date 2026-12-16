import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DoorService } from '@axe/application/tabletop/door.service';
import type { MoveWarden } from '@axe/application/tabletop/move-warden.service';
import { PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { makesOut, stepsUnseen, type Watcher } from '@axe/domain/adventure/lookout';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, readRunOptions } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { cellColRow, cellIndexAt, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { landingHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainCovers } from '@axe/domain/tabletop/terrain-box';

/**
 * The party going about a floor while no fight is on: a piece put down or walked along a way goes as far
 * as it could walk, by what has been seen of the floor, and stops where a foe first makes it out, or at
 * a shut door, which it opens.
 *
 * The seat that moves a piece sees to this itself, so that the piece never stands where it could not
 * have come; whether a foe has made anybody out is then for the seat that runs the adventure to say.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLookoutService implements MoveWarden {
  private readonly boards = inject(AdventureBoardService);
  private readonly vision = inject(VisionService);
  private readonly doors = inject(DoorService);
  private readonly steps = inject(PieceStepService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** Where everybody stood as the hand took a piece up, by the marks of their pieces. */
  private lifting = new Map<string, number>();

  lifted(piece: GameCharacter): void {
    const board = this.board();
    const taken = board?.cast.find((one) => one.piece === piece);
    if (!board || !taken) return;
    this.lifting = new Map(board.cast.map(({ mark, fighter }) => [mark, fighter.at]));
    const mine = PeerCursor.myCursor;
    if (mine) mine.carrying = taken.mark;
  }

  released(): void {
    const mine = PeerCursor.myCursor;
    if (mine?.carrying) mine.carrying = '';
    this.lifting.clear();
  }

  setDown(pieces: readonly GameCharacter[]): void {
    const board = this.board();
    if (!board || this.goesAsItLikes(board) || readRunFight(board.run.fight)) return;
    let isStuck = false;
    for (const one of board.cast) {
      const from = this.lifting.get(one.mark);
      const to = one.fighter.at;
      if (one.band || !pieces.includes(one.piece) || from === undefined || from === to) continue;
      const way = wayTo(reachOf(board.battle.ground, { at: from, span: one.fighter.span, opens: true }, Infinity), to);
      const steps = way.length > 1 ? this.stepsOf(board, one, way) : 0;
      if (way.length < 2) isStuck = true;
      if (way.length < 2 || steps < way.length - 1) this.stand(board, one.piece, way[steps] ?? from);
    }
    if (isStuck) this.snackbar.show(this.t('feature.dungeonRun.noWay'));
  }

  walk(piece: GameCharacter, way: readonly CellPoint[]): Promise<void> | null {
    const board = this.board();
    const walker = board?.cast.find((one) => one.piece === piece);
    if (!board || !walker || walker.band || this.goesAsItLikes(board) || readRunFight(board.run.fight)) return null;
    const cells = way.map(({ x, y }) => cellIndexAt(board.grid, x, y));
    return this.walkOn(board, piece, cells.slice(1, this.stepsOf(board, walker, cells) + 1));
  }

  /** The bands that make out one of the party now, by their names, pieces still carried by a hand left out. */
  noticing(board: AdventureBoard): string[] {
    const carried = new Set(PeerCursor.linkedCursors().map(({ carrying }) => carrying));
    const party = board.cast.filter(({ mark, band, fighter }) => !band && isUp(fighter) && !carried.has(mark));
    const bands = new Set<string>();
    for (const { band, fighter } of board.cast) {
      if (!band || band.roused || bands.has(band.id)) continue;
      const watcher = { fighter, mood: band.mood };
      if (party.some((hero) => makesOut(board.battle, watcher, hero.fighter))) bands.add(band.id);
    }
    return [...bands];
  }

  private async walkOn(board: AdventureBoard, piece: GameCharacter, cells: readonly number[]): Promise<void> {
    for (const [index, cell] of cells.entries()) {
      if (readRunFight(board.run.fight)) return;
      await this.steps.step(piece, board.table, board.grid, cell, index === cells.length - 1);
    }
  }

  /** How many steps of a way one of the party takes, opening the door that stops it. */
  private stepsOf(board: AdventureBoard, { fighter, piece }: RunCast, way: readonly number[]): number {
    const { battle } = board;
    let steps = way.length - 1;
    const door = way.findIndex((cell) => groundIs(battle.ground, cell, GROUND.door));
    if (door > 0) steps = Math.min(steps, door - 1);
    const unseen = way.findIndex((cell, at) => at > 0 && !this.vision.isCellShown(board.grid, cell));
    if (unseen > 0) steps = Math.min(steps, unseen - 1);
    if (readRunOptions(board.run.options).stopsAtNotice) {
      if (!piece.lightEnabled) this.boards.shade(board, way);
      const seen = stepsUnseen(battle, this.watchersOf(board), { ...fighter, at: way[0] }, way.slice(0, steps + 1));
      if (seen !== null) steps = seen;
    }
    const others = new Set(
      board.cast.filter((one) => one.piece !== piece && !one.fighter.dead).map((one) => one.fighter.at)
    );
    while (steps > 0 && others.has(way[steps])) steps--;
    if (door > 0 && steps === door - 1) this.openDoorAt(board, way[door]);
    return steps;
  }

  private watchersOf({ cast }: AdventureBoard): Watcher[] {
    return cast.flatMap(({ band, fighter }) => (band && !band.roused ? [{ fighter, mood: band.mood }] : []));
  }

  private openDoorAt({ table, grid }: AdventureBoard, cell: number): void {
    const { col, row } = cellColRow(grid, cell);
    const x = (col + 0.5) * grid.sizePx;
    const y = (row + 0.5) * grid.sizePx;
    const door = table.terrains.find((terrain) => terrain.isDoor && terrainCovers(terrain, grid.sizePx, x, y));
    if (door instanceof Terrain) this.doors.setOpenByMechanism(door, true);
  }

  private stand({ table, grid }: AdventureBoard, piece: GameCharacter, cell: number): void {
    const { col, row } = cellColRow(grid, cell);
    const x = col * grid.sizePx;
    const y = row * grid.sizePx;
    const half = (Math.max(1, piece.size) * grid.sizePx) / 2;
    piece.location = { ...piece.location, x, y };
    piece.posZ = landingHeightAt(table.terrains, grid.sizePx, x + half, y + half, grid.type);
  }

  /** Whether this seat moves pieces about as it likes: a game master who leads the adventure rather than going on it. */
  private goesAsItLikes({ run }: AdventureBoard): boolean {
    return PeerCursor.isMyselfGameMaster && !readRunOptions(run.options).masterExplores;
  }

  private board(): AdventureBoard | null {
    const run = DungeonRun.current();
    return run && this.boards.read(run);
  }
}

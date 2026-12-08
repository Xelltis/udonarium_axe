import { FIRST_TABLE, SAMPLE_PARTIES, SAMPLE_PIECES } from '@axe/application/tabletop/tabletop-default-setup';
import { TUTORIAL_PARTS } from '@axe/application/tabletop/tutorial-board';
import type { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** The objects held under some names, leaving out the names nothing is held under now. */
function heldUnder(store: ObjectStore, identifiers: readonly string[]): GameObject[] {
  return identifiers
    .map((identifier) => store.get(identifier))
    .filter((object): object is GameObject => object !== null);
}

/**
 * Whether this seat may take the tutorial away: where it may take each of its boards away, which takes
 * off everything set on them first (`WhiteBoardService.mayTakeDown`).
 */
export function mayPutAwayTutorial(boards: WhiteBoardService, store: ObjectStore): boolean {
  return heldUnder(store, TUTORIAL_PARTS).every((part) => !(part instanceof WhiteBoard) || boards.mayTakeDown(part));
}

/**
 * Takes the tutorial off the table in one go: the boards, the note, and the dice, coin, crate and
 * light they speak of, where this seat may (see {@link mayPutAwayTutorial}). The sample pieces stay to
 * be played with, and whatever was set on a board is put back on the table where it appeared to be.
 * Answers how many things were taken away.
 */
export function putAwayTutorial(boards: WhiteBoardService, store: ObjectStore): number {
  if (!mayPutAwayTutorial(boards, store)) return 0;
  const parts = heldUnder(store, TUTORIAL_PARTS);
  for (const part of parts) {
    if (part instanceof WhiteBoard) boards.clear(part);
  }
  for (const part of parts) part.destroy();
  return parts.length;
}

/**
 * Clears the first table down to a blank one, where this seat may put the tutorial away (see
 * {@link mayPutAwayTutorial}): the tutorial goes, the sample pieces and their two parties go, all the
 * ground is laid flat and its paint taken off, and the table loses its picture and shows its grid, as a
 * new table is made with. The pieces put on the table since stay where they are.
 */
export function clearToBlankTable(boards: WhiteBoardService, store: ObjectStore): void {
  if (!mayPutAwayTutorial(boards, store)) return;
  putAwayTutorial(boards, store);
  for (const sample of heldUnder(store, [...SAMPLE_PIECES, ...SAMPLE_PARTIES])) sample.destroy();
  const table = store.get<GameTable>(FIRST_TABLE);
  if (!table) return;
  table.imageIdentifier = ImageFile.Empty.identifier;
  table.gridShow = true;
  const ground = groundFieldOn(table);
  if (!ground) return;
  for (const chunk of ground.readChunks()) {
    ground.writeChunk({ cx: chunk.cx, cy: chunk.cy, heights: new Int16Array(GROUND_CHUNK_SAMPLE_COUNT), paint: null });
  }
}

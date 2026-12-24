import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepRoused, readRoused, type RousedThing, thingsByBlock } from '@axe/domain/adventure/run-objects';
import { readRunThings } from '@axe/domain/adventure/run-things';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { Beat } from '@axe/domain/rules5e/battle';
import { cellColRow, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** What becomes of a thing as the life goes out of it (see `Beat`, of one that vanishes). */
type Left = Extract<Beat, { is: 'vanish' }>['leaves'];

/**
 * The things of a floor that magic puts life into: the block one stood as is taken off the table for as long as it goes
 * about as a piece, and stands again where that piece was last as the life goes out of it, with what was in it. Whoever
 * asks writes to the room, inside one writing with the rest of what is shown.
 */
@Injectable({ providedIn: 'root' })
export class AdventureObjectsService {
  private readonly serializer = inject(ObjectSerializer);

  /** Takes the block of a thing off the table that goes about by a mark from now on, and gives back what it was drawn as. */
  rouse({ run, grid, table }: AdventureBoard, mark: string, id: string): Pick<Terrain, 'modelIdentifier'> | undefined {
    const { terrains } = table;
    const block = terrains.find(({ identifier }) => identifier === id);
    if (!block) return undefined;
    const thing = thingsByBlock(run.things, grid, terrains).get(block);
    const { out, harm } = readRoused(run.roused);
    const taken: RousedThing = { xml: block.toXml(), floor: run.floor, ...(thing ? { thing } : {}) };
    const { [id]: _, ...rest } = harm;
    keepRoused(run, { out: { ...out, [mark]: taken }, harm: rest });
    if (thing) run.things = JSON.stringify(readRunThings(run.things).filter((one) => one.id !== thing.id));
    const { modelIdentifier } = block;
    block.destroy();
    return { modelIdentifier };
  }

  /**
   * Has the thing that went about by a mark stand again where its piece is, with the harm that came to it; nothing of it
   * where that broke it, unless something was in it, which is there to be had then.
   */
  layDown(run: DungeonRun, mark: string, piece: GameCharacter | undefined, left: Left = { harm: 0 }): void {
    const { out, harm } = readRoused(run.roused);
    const { [mark]: roused, ...rest } = out;
    if (!roused) return;
    const { table } = run;
    const thing = roused.floor === run.floor ? roused.thing : undefined;
    const block = table && !(left.isBroken && !thing) ? this.blockOf(roused) : null;
    if (table && block) {
      if (piece) {
        const { x, y } = piece.location;
        block.location = { ...block.location, x, y };
        block.posZ = piece.posZ;
      }
      table.appendChild(block);
      const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
      const at = thing && cellIndexAt(grid, block.location.x + 1, block.location.y + 1);
      if (thing && at !== undefined && at >= 0) {
        const { col, row } = cellColRow(grid, at);
        run.things = JSON.stringify([...readRunThings(run.things), { ...thing, x: col, y: row }]);
      }
    }
    const worn = block && !thing && left.harm > 0 ? { [block.identifier]: left.harm } : {};
    keepRoused(run, { out: rest, harm: { ...harm, ...worn } });
  }

  /** Has everything that still goes about stand again where its piece is, as an adventure ends. */
  layAllDown(run: DungeonRun, named: ReadonlyMap<string, GameCharacter>): void {
    for (const mark of Object.keys(readRoused(run.roused).out)) this.layDown(run, mark, named.get(mark));
  }

  private blockOf({ xml }: RousedThing): Terrain | null {
    const block = this.serializer.parseXml(xml);
    return block instanceof Terrain ? block : null;
  }
}

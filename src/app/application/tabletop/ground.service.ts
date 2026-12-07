import { computed, inject, Injectable, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { applyGroundDab, GroundDab } from '@axe/domain/tabletop/ground/ground-brush';
import { GROUND_SAMPLES_PER_CELL, GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { ensureGroundFieldOn, groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import {
  FLAT_GROUND,
  GroundSurface,
  groundSurfaceOf,
  lowestGroundPxIn,
} from '@axe/domain/tabletop/ground/ground-surface';

/**
 * The raised, sunk and painted ground of the table in view, which what stands on the floor stands
 * on. A piece keeps the height it is put at over the board, as a version that knows nothing of the
 * ground reads it; the ground is added where it is drawn and judged.
 */
@Injectable({ providedIn: 'root' })
export class GroundService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);

  /**
   * The ground of the table in view; flat where it keeps none. Follows every change to its chunks
   * through the ground they hang on, whose version moves with each of them, and which table is in
   * view, but not the table's own version, which moves with every block, light or picture on it.
   */
  readonly surface = computed<GroundSurface>(() => {
    this.tabletop.tableInView();
    this.objectChange.collectionOf('ground-field')();
    this.objectChange.collectionOf('ground-chunk')();
    const field = groundFieldOn(this.tabletop.currentTable);
    if (!field) return FLAT_GROUND;
    this.objectChange.versionOf(field.identifier)();
    return groundSurfaceOf(field.readChunks());
  });

  /** Made here so this seat says it knows the ground from the moment its cursor is here, and a master shaping it knows whom it reaches. */
  private readonly protocolMarks = inject(ProtocolMarksService);

  /**
   * The others linked to the room now whose version knows nothing of the ground, to whom the table is
   * flat and what stands on it stands on the board, counted as every such notice counts them
   * (`ProtocolMarksService.seatsWithout`).
   */
  readonly unawarePeers = computed<readonly PeerCursor[]>(() => this.protocolMarks.seatsWithout('groundProtocol'));

  /** How high the ground stands at a point of the board, in table pixels. */
  heightPxAt(x: number, y: number): number {
    const gridSize = untracked(this.tabletop.currentTableVersion).gridSize;
    if (!(gridSize > 0)) return 0;
    return untracked(this.surface).heightAt(x / gridSize, y / gridSize) * gridSize;
  }

  /**
   * The shares of paint the sample nearest a point of the board wears, the point in table pixels, four
   * of them in the order of `GROUND_PAINT_LAYERS`, or null where it wears none.
   */
  paintPxAt(x: number, y: number): Uint8Array | null {
    const gridSize = untracked(this.tabletop.currentTableVersion).gridSize;
    if (!(gridSize > 0)) return null;
    return untracked(this.surface).paintAt(
      Math.round((x / gridSize) * GROUND_SAMPLES_PER_CELL),
      Math.round((y / gridSize) * GROUND_SAMPLES_PER_CELL)
    );
  }

  /** How far the ground under a box of the board lifts what stands on it, in table pixels (`lowestGroundPxIn`). */
  lowestPxIn(x: number, y: number, width: number, height: number): number {
    const gridSize = untracked(this.tabletop.currentTableVersion).gridSize;
    return lowestGroundPxIn(untracked(this.surface), gridSize, x, y, width, height);
  }

  /**
   * Lays a dab of the brush on the ground of the table in view, keeping the chunks it changes on the
   * table, and hands them back. The change syncs to every peer.
   */
  dab(dab: GroundDab): GroundChunkData[] {
    const table = this.tabletop.currentTable;
    if (!table.identifier) return [];
    const field = ensureGroundFieldOn(table);
    const changed = applyGroundDab(field.readChunks(), dab);
    for (const chunk of changed) field.writeChunk(chunk);
    return changed;
  }
}

import { inject, Injectable } from '@angular/core';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { applyGroundDab, type GroundDab } from '@axe/domain/tabletop/ground/ground-brush';
import { GROUND_CHUNK_SAMPLE_COUNT, type GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { ensureGroundFieldOn, groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';

/**
 * Lays a dab of the brush on the ground of a table, keeping the chunks it changes on the table, and hands them back.
 * The change syncs to every peer.
 */
export function dabGround(table: GameTable, dab: GroundDab): GroundChunkData[] {
  if (!table.identifier) return [];
  const field = ensureGroundFieldOn(table);
  const changed = applyGroundDab(field.readChunks(), dab);
  for (const chunk of changed) field.writeChunk(chunk);
  return changed;
}

/**
 * The strokes of the brush that shapes and paints the ground of the table in view, laid as it is set (see
 * `GroundBrushService`): a stroke is the dabs laid from a press to its letting go. Only the band of the brush lays any,
 * which has them read once the brush is first taken up.
 */
@Injectable({ providedIn: 'root' })
export class GroundStrokeService {
  private readonly brush = inject(GroundBrushService);
  private readonly ground = inject(GroundService);
  private readonly tabletop = inject(TabletopService);

  private stroke: { level: number; before: Map<string, GroundChunkData | null> } | null = null;

  /** Starts a stroke at a point of the board, in cells, laying its first dab there. */
  begin(x: number, y: number): void {
    this.stroke = { level: this.ground.surface().heightAt(x, y), before: new Map() };
    this.dab(x, y);
  }

  /** Lays a dab of the stroke under way at a point of the board, in cells. */
  dab(x: number, y: number): void {
    const stroke = this.stroke;
    const table = this.tabletop.currentTable;
    if (!stroke || !table.identifier) return;
    const { kind, radius, strength, layer } = this.brush.settings();
    const dab: GroundDab = { kind, x, y, radius, strength, layer, level: stroke.level };
    const field = groundFieldOn(table);
    const kept = new Map((field?.readChunks() ?? []).map((chunk) => [`${chunk.cx},${chunk.cy}`, chunk]));
    for (const chunk of dabGround(table, dab)) {
      const key = `${chunk.cx},${chunk.cy}`;
      if (!stroke.before.has(key)) stroke.before.set(key, kept.get(key) ?? null);
    }
  }

  /** Ends the stroke under way, which is taken back with the rest of what this seat did to the table. */
  end(): void {
    this.stroke = null;
  }

  /** Takes back the stroke under way as though it had not been laid. */
  cancel(): void {
    const stroke = this.stroke;
    this.stroke = null;
    if (stroke) this.restore(stroke.before);
  }

  /** Puts the chunks a stroke changed back as they were, flat where they were not kept. */
  private restore(before: Map<string, GroundChunkData | null>): void {
    const table = this.tabletop.currentTable;
    if (before.size < 1 || !table.identifier) return;
    const field = ensureGroundFieldOn(table);
    for (const [key, chunk] of before) {
      const [cx, cy] = key.split(',').map(Number);
      field.writeChunk(chunk ?? { cx, cy, heights: new Int16Array(GROUND_CHUNK_SAMPLE_COUNT), paint: null });
    }
  }
}

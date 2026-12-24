import { distanceBetween, type ZonePoint } from '@axe/domain/tabletop/zone/zone-geometry';
import type { ZonePieceInput, ZoneState } from '@axe/domain/tabletop/zone/zone-state';

interface SeenPiece {
  readonly point: ZonePoint;
  /** The zone it was in when it was seen there, or empty. */
  readonly zone: string;
  /** When its token was last seen to move; none since it was first seen. */
  readonly movedAt: number | null;
}

/**
 * What was last seen of the pieces and zones on a table, which tells a token carried from one a zone
 * drew back from or grew over: the zones themselves hold only where everything is now.
 */
export class ZoneWatch {
  private readonly pieces = new Map<string, SeenPiece>();
  private readonly zones = new Map<string, { readonly centre: ZonePoint; readonly reach: number }>();
  private readonly drawnBack = new Set<string>();

  /** Takes in where everything is now, noting which tokens moved and which zones drew back or moved off. */
  note(pieces: readonly ZonePieceInput[], state: ZoneState, now: number): void {
    const here = new Set(pieces.map((piece) => piece.id));
    for (const id of this.pieces.keys()) if (!here.has(id)) this.pieces.delete(id);
    for (const piece of pieces) {
      const seen = this.pieces.get(piece.id);
      const moved = seen !== undefined && !sameSpot(seen.point, piece.point);
      this.pieces.set(piece.id, {
        point: piece.point,
        zone: state.zoneOf(piece.id)?.id ?? '',
        movedAt: moved ? now : (seen?.movedAt ?? null),
      });
    }
    const standing = new Set(state.zones.map((zone) => zone.id));
    for (const id of this.zones.keys()) if (!standing.has(id)) this.zones.delete(id);
    for (const { id, shape } of state.zones) {
      const seen = this.zones.get(id);
      if (seen && (shape.reach < seen.reach || distanceBetween(shape.centre, seen.centre) > 0)) this.drawnBack.add(id);
      this.zones.set(id, { centre: shape.centre, reach: shape.reach });
    }
  }

  /** Whether a token stands where it stood when it was last seen in the zone its piece says it is in. */
  stayed(pieceId: string, zoneId: string, point: ZonePoint): boolean {
    const seen = this.pieces.get(pieceId);
    return seen !== undefined && zoneId !== '' && seen.zone === zoneId && sameSpot(seen.point, point);
  }

  /** Whether a token was seen to move at a time or since. */
  movedSince(pieceId: string, time: number): boolean {
    const movedAt = this.pieces.get(pieceId)?.movedAt ?? null;
    return movedAt !== null && movedAt >= time;
  }

  /** Whether any zone has drawn back or moved off since they were last asked for. */
  get hasDrawnBack(): boolean {
    return this.drawnBack.size > 0;
  }

  /** The zones that have drawn back or moved off since they were last asked for, which are then forgotten. */
  takeDrawnBack(): string[] {
    const ids = [...this.drawnBack];
    this.drawnBack.clear();
    return ids;
  }
}

function sameSpot(a: ZonePoint, b: ZonePoint): boolean {
  return a.x === b.x && a.y === b.y;
}

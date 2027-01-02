import { inject, Injectable } from '@angular/core';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { findReferencedElement } from '@axe/domain/data/element-reference';
import { type FirePiece, type FireReport, lineOfFire } from '@axe/domain/tabletop/zone/line-of-fire';
import { snapshotAround } from '@axe/domain/tabletop/zone/zone-queries';
import type { ZonePieceInput } from '@axe/domain/tabletop/zone/zone-state';

/** Whether a piece has something by a name on it: a buff, or an entry of its sheet. */
function hasNamed(piece: GameCharacter, name: string): boolean {
  if (name.length < 1) return false;
  if (piece.buffs.find(name) !== null) return true;
  return piece.rootDataElement ? findReferencedElement(piece.rootDataElement, name) !== null : false;
}

/** What stands in the way of a shot on a table that plays zones. Only the panel that tells of it reads this. */
@Injectable({ providedIn: 'root' })
export class LineOfFireService {
  private readonly zones = inject(EngagementZoneService);

  /**
   * What stands between a shooter and a target as zones have it, and who the shot may land on; null
   * where the room does not play zones.
   */
  between(shooter: GameCharacter, target: GameCharacter): FireReport | null {
    const snapshot = this.zones.snapshot();
    if (!snapshot) return null;
    const { state, pieces, world } = snapshotAround(snapshot, shooter.identifier);
    const fireOf = (piece: ZonePieceInput): FirePiece => ({
      id: piece.id,
      point: state.pointOf(piece.id) ?? piece.point,
      side: piece.side,
      zone: state.zoneOf(piece.id)?.id ?? '',
      inside: state.insideOf(piece.id).map((zone) => zone.id),
      offField: piece.offField,
    });
    const from = pieces.find((piece) => piece.id === shooter.identifier);
    const to = snapshot.pieces.find((piece) => piece.id === target.identifier);
    if (!from || !to) return null;
    return lineOfFire({
      shooter: fireOf(from),
      target: fireOf(to),
      pieces: pieces.map(fireOf),
      zones: state.zones.map((zone) => ({ id: zone.id, shape: zone.shape, members: zone.members })),
      blockRadiusPx: world.rules.blockRadiusM * world.pxPerMetre,
      pxPerMetre: world.pxPerMetre,
      clear: hasNamed(shooter, world.rules.clearName),
    });
  }
}

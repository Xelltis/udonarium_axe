import { inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { RideService } from '@axe/application/tabletop/ride.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** Why a piece may not set out on a move, in words for whoever asked it to, by a hand or by a key. */
@Injectable({ providedIn: 'root' })
export class MoveRefusalService {
  private readonly ride = inject(RideService);
  private readonly zones = inject(EngagementZoneService);
  private readonly names = inject(PieceNameService);
  private readonly objectStore = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether the room holds pieces to a way they could have walked, so that every move is worked out first. */
  isStrict(): boolean {
    return this.objectStore.get<Config>('Config')?.moveStrict === true;
  }

  /** Why a piece makes no moves of its own: it rides behind or is carried, or is a mount nobody rides. Null where it does. */
  ofSeat(piece: GameCharacter): string | null {
    const seat = this.ride.seatOf(piece);
    const carriedBy = seat === 'passenger' || seat === 'cargo' ? this.ride.mountOf(piece) : null;
    const unridden = piece.mountable === '1' && !this.ride.riderOf(piece) && !PeerCursor.isMyselfGameMaster;
    if (!carriedBy && !unridden) return null;
    return this.t(carriedBy ? 'feature.ride.carriedInPlace' : 'feature.ride.noRider', {
      name: this.names.shown(piece),
      mount: carriedBy ? this.names.shown(carriedBy) : '',
    });
  }

  /** Why the rules on riding, or a zone that holds it, keep a piece where it is just now; null where none does. */
  ofRules(piece: GameCharacter): string | null {
    const refusal = this.ride.moveRefusal(piece);
    if (refusal) {
      const mount = this.ride.mountOf(piece) ?? this.ride.leftMountOf(piece);
      return this.t(`feature.ride.${refusal}`, {
        name: this.names.shown(piece),
        mount: mount ? this.names.shown(mount) : '',
      });
    }
    return this.isHeldByZone(piece) ? this.heldNotice(piece) : null;
  }

  private heldNotice(piece: GameCharacter): string {
    const held = this.objectStore.get<GameCharacter>(piece.grabbedBy);
    const holder = held instanceof GameCharacter ? held : null;
    const how = piece.downed === '1' ? 'down' : piece.heldFast === '1' ? 'heldFast' : holder ? 'grabbed' : 'held';
    return this.t(`feature.zone.${how}InPlace`, {
      name: this.names.shown(piece),
      holder: holder ? this.names.shown(holder) : '',
    });
  }

  /**
   * Whether an engagement zone holds the piece whatever kind of move it makes, in a room that holds
   * pieces to the way they could walk. The game master may still carry it.
   */
  private isHeldByZone(piece: GameCharacter): boolean {
    return this.isStrict() && !PeerCursor.isMyselfGameMaster && this.zones.kindFor(piece, '') === null;
  }
}

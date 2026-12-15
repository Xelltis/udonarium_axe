import { inject, Injectable } from '@angular/core';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * Whether this screen's view may be carried off to a piece the reader did not ask to go to, as a
 * turn beginning or the game master's call to look carries it.
 *
 * Only to a piece on the table this reader can see: a view carried off to a piece in the dark, under
 * the fog, in stealth or put out of sight would tell where it stands. Not while the reader is in the
 * middle of something on the table, holding a piece, planning a move, picking an effect's targets,
 * shaping the ground, or looking out of or after a piece; nor while a recording is played back here
 * or the screen is an overlay for streaming.
 */
@Injectable({ providedIn: 'root' })
export class ViewCarryService {
  private readonly objectStore = inject(ObjectStore);
  private readonly overlay = inject(OverlayModeService);
  private readonly vision = inject(VisionService);
  private readonly held = inject(HeldPieceService);
  private readonly movePlanner = inject(MovePlannerService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly groundBrush = inject(GroundBrushService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly thirdPerson = inject(ThirdPersonService);

  /** The piece by this identifier, where this screen's view may be carried off to it now; null where it may not. */
  pieceToCarryTo(identifier: string): GameCharacter | null {
    if (!this.mayCarryOff()) return null;
    const piece = this.objectStore.get<GameCharacter>(identifier);
    if (!(piece instanceof GameCharacter) || piece.location.name !== 'table') return null;
    if (!this.vision.mayBeListed(piece)) return null;
    return piece;
  }

  /**
   * Whether this screen's view may be carried off just now, anywhere on the table: not in a recording
   * played back here, nor on an overlay, nor while the reader is in the middle of something.
   */
  mayCarryOff(): boolean {
    return !isNetworkIsolated() && !this.overlay.active() && !this.busy();
  }

  /** Whether the reader is in the middle of something on the table a gliding view would spoil. */
  private busy(): boolean {
    return (
      this.held.held() !== null ||
      this.movePlanner.isPlanning() ||
      this.effectTargeting.isPicking() ||
      this.groundBrush.active() ||
      this.firstPerson.showing() ||
      this.thirdPerson.following()
    );
  }
}

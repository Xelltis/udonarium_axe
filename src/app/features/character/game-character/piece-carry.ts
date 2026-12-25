import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { MoveRefusalService } from '@axe/application/tabletop/move-refusal.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { RideService } from '@axe/application/tabletop/ride.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { MultiMovableService } from '@axe/application/ui/multi-movable.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { benchIdOf } from '@axe/domain/tabletop/tabletop-object';
import { MovableDirective } from '@axe/ui/directives/movable.directive';

/** What carrying a piece across the table asks of the piece and of the room. */
export interface PieceCarrySources {
  readonly movePlan: MovePlannerService;
  readonly ride: RideService;
  readonly zones: EngagementZoneService;
  readonly moveRange: MoveRangeService;
  readonly triggers: TriggerFireService;
  readonly warden: MoveWardenService;
  readonly links: PieceLinksService;
  readonly castPlaces: CastPlaceService;
  readonly multiMovable: MultiMovableService;
  readonly snackbar: SnackbarService;
  readonly refusals: MoveRefusalService;
  /** The piece carried, or null while none is bound. */
  readonly character: () => GameCharacter | null;
  /** Whether the piece is locked in place. */
  readonly locked: () => boolean;
  /** What carries the piece under the pointer, once the view is up. */
  readonly movable: () => MovableDirective | undefined;
}

/**
 * A piece carried across the table: taken up or turned away as the room's rules have it, raised
 * while it is carried, and settled where it is put down.
 */
export class PieceCarry {
  /** Whether a piece was put down and what follows from where it stands is still to be settled. */
  private putDownPending = false;

  constructor(private readonly from: PieceCarrySources) {}

  /**
   * Working a move out, rather than carrying the piece to where it should end up.
   *
   * The press is turned away rather than followed: a planned move leaves the piece standing
   * while the way is drawn, and a piece that came along with the hand would be standing
   * somewhere the way was never drawn from. Turned away once the press has finished being
   * taken up, not in the middle of it: the drag puts the piece's transition and its
   * collidable layer aside after saying it has started, and a refusal that arrives first is
   * undone by the very setting up it refused.
   *
   * A room that holds pieces to a way they could have walked works out every move, since
   * being sent back after the fact and being shown the way beforehand are the same rule, and
   * having them behave differently only depending on which hand opened the move made two
   * features out of one.
   *
   * Shift asks for the other kind of move to the room's own: the way drawn out beforehand
   * where a press would carry the piece, and the piece carried where a press would draw it.
   *
   * A piece waiting on a bench is not on the map to walk it, and is carried onto it wherever it is to come
   * in, whatever the room's own kind of move.
   */
  grab(event: PointerEvent): void {
    if (event.altKey || this.waitsOnBench()) return;
    if (this.asksForTheOtherMove(event) === this.isStrictMove()) return;
    const character = this.from.character();
    if (!character || this.from.locked()) return;
    const { movePlan, refusals, snackbar } = this.from;
    if (!movePlan.begin(character)) {
      const why = refusals.ofSeat(character) ?? refusals.ofRules(character);
      if (why === null) return;
      queueMicrotask(() => this.from.movable()?.cancel());
      snackbar.show(why);
      return;
    }
    queueMicrotask(() => this.from.movable()?.cancel());
  }

  /** Brings the piece to the top and plays the pick-up sound when a drag or turn starts. */
  lift(): void {
    this.from.character()?.toTopmost();
    SoundEffect.play(PresetSound.piecePick);
  }

  /** Plays the put-down sound when a drag or turn ends. */
  setDown(): void {
    SoundEffect.play(PresetSound.piecePut);
  }

  /** Starts carrying the piece: raises it, shows how far it may move and fires its pick-up triggers. */
  pickUp(): void {
    this.lift();
    const character = this.from.character();
    if (!character) return;
    if (!this.waitsOnBench()) this.from.moveRange.show(character);
    this.from.triggers.pickedUp(character);
    this.from.warden.current?.lifted(character);
  }

  /**
   * Puts the carried piece down: plays the put-down sound and hides the move range. What follows
   * from where it was put down waits for the press to end, when it stands where it snapped to.
   */
  putDown(): void {
    this.setDown();
    this.from.moveRange.hide();
    this.putDownPending = true;
  }

  /**
   * Hides the move range once the press on the piece ends, whether or not it was dragged. A piece
   * put down stands where it snapped to by then, and what follows from that is settled from there.
   */
  letGo(): void {
    this.from.moveRange.hide();
    if (this.putDownPending) {
      this.putDownPending = false;
      this.from.movable()?.commitPosition();
      this.settlePutDown();
    }
    this.from.warden.current?.released();
  }

  /**
   * Settles where a piece was put down: those it carries come along, and those the pieces moved with
   * it in a selection carry, these written where they stand first, so one carried with it is stood on
   * it rather than left where it was dragged; it gets off a mount it was put down off, its put-down
   * triggers fire, and a fight or a seat on a mount where it stands is offered. All that comes along
   * is brought before the triggers fire, so ground that carries the piece off has the last word. One put
   * down on a bench waits there, with nobody beside it to fight or ride. Where somebody has a say in how
   * pieces get about, as an adventure has, they are put where it lets them stand before any of this.
   */
  private settlePutDown(): void {
    const character = this.from.character();
    if (!character) return;
    const moved = [character, ...this.from.multiMovable.carriedFollowersFor(character.identifier)];
    this.from.warden.current?.setDown(moved);
    this.from.links.carryBoundAll(moved);
    this.from.ride.afterPutDown(character);
    this.from.castPlaces.settle(moved);
    this.from.triggers.putDown(character);
    if (this.waitsOnBench()) return;
    this.from.zones.offerFight(character);
    this.from.ride.offerStoodOn(character);
  }

  /**
   * Whether the press asks for the other kind of move to the one the room works in.
   *
   * Shift asks for it. In a room that holds pieces to a way they could have walked, it is the
   * game master's to ask: a rule anybody at the table could step out of by holding a key down
   * is not a rule the table is held to.
   */
  private asksForTheOtherMove(event: PointerEvent): boolean {
    if (!event.shiftKey) return false;
    return !this.isStrictMove() || PeerCursor.isMyselfGameMaster;
  }

  /** Whether the piece waits on a bench beside the table rather than standing on the map. */
  private waitsOnBench(): boolean {
    const character = this.from.character();
    return character !== null && benchIdOf(character) !== '';
  }

  private isStrictMove(): boolean {
    return this.from.refusals.isStrict();
  }
}

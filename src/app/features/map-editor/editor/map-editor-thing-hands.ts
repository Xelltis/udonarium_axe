import { signal } from '@angular/core';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import type { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';

/** What is held down along with the pointer. */
export interface HandKeys {
  /** Picks more, or takes away from what is picked. */
  readonly adding: boolean;
  /** Leaves a thing right where it is let go; pressed on a thing, carries a copy of it off. */
  readonly free: boolean;
}

/** What a press on the map has begun: carrying what is picked, or drawing a box over what to pick. */
type Hold =
  | { readonly kind: 'carry' }
  | { readonly kind: 'lay' }
  | { readonly kind: 'band'; readonly from: MapSpot; readonly had: ReadonlySet<string> };

/**
 * What a press, a drag and a release over the map do to the things on it. Each answers whether it had
 * to do with a thing: where it had not, the press is for what is drawn on the floor under them.
 */
export class MapEditorThingHands {
  private hold: Hold | null = null;

  /** The box being drawn over the things to pick, corner to corner, or null. */
  readonly band = signal<{ from: MapSpot; to: MapSpot } | null>(null);

  constructor(private readonly things: MapEditorThings) {}

  /**
   * Begins what a press at a point asks for: sets down what is held, takes hold of the thing under it,
   * or, once nothing else was there to press (`onBareGround`), starts a box over the things to pick.
   * Seen aslant, the thing pressed is not the one over the floor there, and is told apart (`thing`).
   */
  down(
    at: MapSpot,
    keys: HandKeys,
    onBareGround: () => boolean,
    thing: SceneThing | null = this.things.at(at)
  ): boolean {
    if (this.things.inHand()) {
      this.things.bring(at, keys.free);
      if (this.things.laying() !== 'one') {
        this.things.beginStroke(at, keys.free && this.things.laying() === 'strew');
        this.hold = { kind: 'lay' };
        return true;
      }
      this.things.setDown();
      return true;
    }
    if (thing) {
      const isPicked = this.things.pickedNow().has(thing.id);
      if (keys.adding || !isPicked) this.things.pick([thing.id], keys.adding);
      if (keys.free && !keys.adding) this.things.copy({ x: 0, y: 0 });
      this.things.takeHold(at);
      this.hold = { kind: 'carry' };
      return true;
    }
    if (!keys.adding) this.things.pick([]);
    if (onBareGround()) return false;
    this.hold = { kind: 'band', from: at, had: keys.adding ? this.things.pickedNow() : new Set() };
    return true;
  }

  /** Whether what was begun carries things about the map. */
  isCarrying(): boolean {
    return this.hold?.kind === 'carry';
  }

  /** Goes on with what was begun, or shows where what is held would be set down. */
  move(at: MapSpot, keys: HandKeys): boolean {
    const { hold } = this;
    if (hold?.kind === 'lay') {
      this.things.bring(at);
      this.things.strokeTo(at);
    } else if (hold?.kind === 'carry') this.things.carry(at, keys.free);
    else if (hold) {
      this.band.set({ from: hold.from, to: at });
      this.things.pickWithin(hold.from, at, hold.had);
    } else if (this.things.inHand()) this.things.bring(at, keys.free);
    else return false;
    return true;
  }

  /** Ends what was begun. */
  up(): boolean {
    const { hold } = this;
    if (!hold) return false;
    this.hold = null;
    this.band.set(null);
    if (hold.kind === 'carry') this.things.letGo();
    if (hold.kind === 'lay') this.things.endStroke();
    return true;
  }

  /** Calls off what was begun, lets go of what is held and leaves nothing picked; answers whether there was any of it. */
  callOff(): boolean {
    const had = this.hold !== null || this.things.inHand() !== null || this.things.pickedNow().size > 0;
    if (this.hold?.kind === 'carry') this.things.putBack();
    if (this.hold?.kind === 'lay') this.things.callOffStroke();
    this.hold = null;
    this.band.set(null);
    this.things.hold(null);
    this.things.pick([]);
    return had;
  }
}

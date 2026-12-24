import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import {
  type HandPicks,
  HandTurnService,
  NONE_TOGGLED,
  picksOver,
  type PicksToggled,
  toggledOver,
} from '@axe/application/adventure/hand-turn.service';
import { isClearOf, placeSpotsBy, type PlacesPut, placesPutBy, placeUnder } from '@axe/domain/rules5e/hand-places';

/**
 * The places a hand puts a spell it has taken up at one by one, for one that comes in several, before that is cast:
 * lights each hovering by itself, spheres each bursting at a point of its own, cubes laid against one another; or those
 * a spell calls up, each where it is to appear, the ones left over coming about them. A cell
 * pressed has a place put there, and one pressed that lies in a place has that taken away again; the spell is cast at
 * them all at once then, once there are enough of them and each is near enough another. What is put stays as the same
 * spell is cast otherwise, and is gone once another is taken up.
 */
@Injectable({ providedIn: 'root' })
export class HandPlacesService {
  private readonly hand = inject(HandTurnService);

  /** What has been taken up that comes in several places, or null while nothing has. */
  private readonly armed = computed(() => {
    const armed = this.hand.armed();
    return armed?.asks === 'places' ? armed : null;
  });

  /** Whether places are being put, one by one. */
  readonly isPutting = computed(() => this.armed() !== null);
  /** How many there may be at once. */
  readonly most = computed(() => this.armed()?.most ?? 0);

  private readonly of = computed(() => {
    const armed = this.armed();
    return armed && [this.hand.turn()?.current.mark, armed.sort, armed.name].join('/');
  });
  private readonly put = linkedSignal<string | null, readonly number[]>({
    source: this.of,
    computation: () => [],
  });
  private readonly toggled = linkedSignal<string | null, PicksToggled>({
    source: this.of,
    computation: () => NONE_TOGGLED,
  });

  /** Every cell one may be put at, whichever of them have one. */
  readonly spots = computed<ReadonlySet<number>>(() => {
    const turn = this.hand.turn();
    const armed = this.armed();
    return new Set(turn && armed ? placeSpotsBy(turn.battle, turn.current.fighter, armed.key) : []);
  });

  /** The cells they are put at so far, in the order they were, those one may be put at no more left out, and any too many. */
  readonly points = computed<readonly number[]>(() => {
    const spots = this.spots();
    const put = this.put().filter((cell) => spots.has(cell));
    return put.slice(0, this.most());
  });
  /** Whether there are as many as there may be. */
  readonly isFull = computed(() => this.points().length >= this.most());

  /** What those put so far come to, or null while none are being put. */
  readonly so = computed<PlacesPut | null>(() => this.putAt(this.points()));

  /** Whom it is cast on of those it catches at them, as picked so far, or null where its caster picks nobody. */
  readonly picks = computed<HandPicks | null>(() => {
    const so = this.so();
    return so && picksOver(so.taken, this.toggled());
  });

  /** The cell pointed at that one more would be put at by a press, or null where a press would put none. */
  readonly next = computed<number | null>(() => {
    const { cell } = this.hand.pointed();
    return cell !== null && this.underAt(cell) === null && this.mayPutAt(cell) ? cell : null;
  });

  /** What they come to with one more where one would be put, for that to be seen before it is. */
  readonly shown = computed<PlacesPut | null>(() => {
    const next = this.next();
    return next === null ? this.so() : this.putAt([...this.points(), next]);
  });

  /** Whether it may be cast at them as they are now. */
  readonly isReady = computed(() => this.so()?.isFit === true && this.picks()?.isReady !== false);

  /** Whether a press at a cell does anything: in a place, or where there may be one more. */
  takes(cell: number | null): boolean {
    return cell !== null && (this.underAt(cell) !== null || this.mayPutAt(cell));
  }

  /** Puts a place at a cell, or takes away the one the cell lies in. */
  press(cell: number | null): void {
    if (cell === null || !this.takes(cell)) return;
    const points = this.points();
    const under = this.underAt(cell);
    this.put.set(under === null ? [...points, cell] : points.filter((one) => one !== under));
  }

  /** Has somebody it catches on or off it, where its caster picks whom (see `HandTurnService.togglePick`). */
  togglePick(who: string): void {
    const picks = this.picks();
    if (picks) this.toggled.update((toggled) => toggledOver(picks, toggled, who));
  }

  /** Casts it at all those put. */
  cast(): void {
    if (this.isReady()) this.hand.putAtPlaces(this.points(), this.picks());
  }

  /** Whether one more may be put at a cell, over none of those put so far. */
  private mayPutAt(cell: number): boolean {
    if (this.isFull() || !this.spots().has(cell)) return false;
    const turn = this.hand.turn();
    const armed = this.armed();
    return (
      turn !== null && armed !== null && isClearOf(turn.battle, turn.current.fighter, armed.key, this.points(), cell)
    );
  }

  /** The place a cell lies in, or null for none. */
  private underAt(cell: number): number | null {
    const turn = this.hand.turn();
    const armed = this.armed();
    return turn && armed && placeUnder(turn.battle, turn.current.fighter, armed.key, this.points(), cell);
  }

  private putAt(points: readonly number[]): PlacesPut | null {
    const turn = this.hand.turn();
    const armed = this.armed();
    return turn && armed && placesPutBy(turn.battle, turn.current.fighter, armed.key, points);
  }
}

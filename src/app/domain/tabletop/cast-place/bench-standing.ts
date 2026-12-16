import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { type CastBoard, isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { benchIdOf, locationOnBench, type TabletopLocation } from '@axe/domain/tabletop/table-surface';

/**
 * A place as it is written for a piece set on a bench there, or set down there off any bench where
 * `bench` is null: out of sight of everybody but the master on a bench only the master sees, and out on
 * the table for all once it is off one. One off a bench keeps the face it stands on.
 */
export function locationFor(location: TabletopLocation, bench: CastBoard | null): TabletopLocation {
  if (bench) {
    const name = isMastersBench(bench) ? CONCEALED_LOCATION : 'table';
    return locationOnBench({ name, x: location.x, y: location.y }, bench.identifier);
  }
  const { bench: _left, ...off } = location;
  const waited = location.name === CONCEALED_LOCATION && benchIdOf({ location }) !== '';
  return waited ? { ...off, name: 'table' } : off;
}

/** A seat in the room, as far as choosing who keeps the benches in order for the rest needs to know. */
export interface CastKeeperSeat {
  readonly peerId: string;
  readonly gameMaster: boolean;
  /** Whether the seat may change the table at all, which a guest's may not. */
  readonly edits: boolean;
}

/**
 * The seat that puts the benches in order after a change another seat made, the same one on every seat:
 * the first of the masters by its peer id, who may move every piece, or of the players where no master
 * is in the room. Null where neither is.
 */
export function castKeeperOf(seats: readonly CastKeeperSeat[]): string | null {
  const first = (some: readonly CastKeeperSeat[]) => some.map((seat) => seat.peerId).sort()[0] ?? null;
  return first(seats.filter((seat) => seat.gameMaster)) ?? first(seats.filter((seat) => seat.edits));
}

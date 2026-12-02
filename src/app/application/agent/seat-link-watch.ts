/** How long a seat stays out of the room before its link is told to be down, in milliseconds. */
export const SEAT_AWAY_MS = 60_000;

/** How far back a seat's leaving and coming back is counted, in milliseconds. */
export const SEAT_UNSTABLE_SPAN_MS = 10 * 60_000;

/** How many times a seat leaves and comes back within {@link SEAT_UNSTABLE_SPAN_MS} before its link is told to be unstable. */
export const SEAT_UNSTABLE_RETURNS = 4;

/** How long a seat whose link was told to be in trouble stays after coming back before it is told to be back, in milliseconds. */
export const SEAT_SETTLED_MS = 30_000;

/** Why a seat's link is told to be in trouble: out of the room for a while, or in and out of it over and over. */
export type SeatLinkTrouble = 'away' | 'unstable';

/** What is told of a seat's link, by the seat's name. */
export type SeatLinkNews =
  | { readonly kind: 'seat_link_trouble'; readonly seat: string; readonly reason: SeatLinkTrouble }
  | { readonly kind: 'seat_link_back'; readonly seat: string };

/** How a seat watched stands. */
interface Watched {
  name: string;
  here: boolean;
  /** Whether the seat's being out now counts against its link: it was not watching the room as it went. */
  counts: boolean;
  /** When it came back, each time within the span counted, oldest first. */
  returns: number[];
  /** When it last came back, by this device's clock. */
  backAt: number;
  /** Whether its link was told to be in trouble and not yet told to be back. */
  troubled: boolean;
  /** Whether it was told to be away and not yet told to be back. */
  awayTold: boolean;
  /** Whether its link was told to be unstable, and the seat has not stayed in a whole span since. */
  unstableTold: boolean;
  /** The wait for it to be out long enough, or to have stayed long enough after coming back. */
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * The links of the other seats of a room, as an AI linked to this seat is told of them, read from the
 * seats leaving the room and coming back. A seat out for {@link SEAT_AWAY_MS} is told to be away, and
 * one that came back {@link SEAT_UNSTABLE_RETURNS} times within {@link SEAT_UNSTABLE_SPAN_MS} is told
 * to be unstable, once until it has stayed in for a whole span since it last came back. A seat told of
 * either is told to be back once it has stayed for {@link SEAT_SETTLED_MS}. A seat watching the room
 * that leaves counts for nothing. Only the seats it was told are in the room are watched, from when it
 * is told; it holds a timer only for a seat out of the room or settling back in.
 */
export class SeatLinkWatch {
  private readonly seats = new Map<string, Watched>();

  constructor(private readonly tell: (news: SeatLinkNews) => void) {}

  /**
   * A seat is in the room: one watched that was out has come back, which counts against its link
   * where its going did, and one not watched yet is watched from now.
   *
   * @param key what tells the person apart, the same however often they come and go
   */
  cameIn(key: string, name: string): void {
    const seat = this.seats.get(key);
    if (!seat) {
      this.seats.set(key, {
        name,
        here: true,
        counts: false,
        returns: [],
        backAt: 0,
        troubled: false,
        awayTold: false,
        unstableTold: false,
        timer: null,
      });
      return;
    }
    seat.name = name;
    if (seat.here) return;
    seat.here = true;
    this.stopWaiting(seat);
    const now = Date.now();
    seat.backAt = now;
    if (seat.counts) {
      seat.returns = [...seat.returns.filter((at) => now - at < SEAT_UNSTABLE_SPAN_MS), now];
      if (seat.returns.length >= SEAT_UNSTABLE_RETURNS && !seat.unstableTold) {
        seat.unstableTold = true;
        seat.troubled = true;
        this.tell({ kind: 'seat_link_trouble', seat: name, reason: 'unstable' });
      }
    }
    if (!seat.troubled) return;
    seat.timer = setTimeout(() => {
      seat.timer = null;
      seat.troubled = false;
      seat.awayTold = false;
      this.tell({ kind: 'seat_link_back', seat: seat.name });
    }, SEAT_SETTLED_MS);
  }

  /**
   * A seat watched has gone out of the room. Unless it was watching the room as it went, it is told to
   * be away once it has stayed out for a while, unless it was told so already and has not been told to
   * be back since.
   *
   * @param watching whether the seat was one watching the room
   */
  wentOut(key: string, name: string, watching: boolean): void {
    const seat = this.seats.get(key);
    if (!seat || !seat.here) return;
    seat.name = name;
    seat.here = false;
    this.stopWaiting(seat);
    if (seat.unstableTold && Date.now() - seat.backAt >= SEAT_UNSTABLE_SPAN_MS) seat.unstableTold = false;
    seat.counts = !watching;
    if (!seat.counts || seat.awayTold) return;
    seat.timer = setTimeout(() => {
      seat.timer = null;
      seat.troubled = true;
      seat.awayTold = true;
      this.tell({ kind: 'seat_link_trouble', seat: seat.name, reason: 'away' });
    }, SEAT_AWAY_MS);
  }

  /** Lets go of every seat watched, and of every timer. */
  forget(): void {
    for (const seat of this.seats.values()) this.stopWaiting(seat);
    this.seats.clear();
  }

  private stopWaiting(seat: Watched): void {
    if (seat.timer !== null) clearTimeout(seat.timer);
    seat.timer = null;
  }
}

import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { ChohanDice, pushHistory, readDice, readHistory, writeDice } from '@axe/domain/chohan/chohan-rules';

/** The identifier of the room's one chō-han table. */
export const CHOHAN_TABLE_IDENTIFIER = 'ChohanTable';

/**
 * Where a round stands: none is open, bets are being taken under the overturned cup, or the cup is
 * up and the throw is known.
 */
export type ChohanPhase = 'idle' | 'open' | 'shown';

/**
 * The room's chō-han table: whose cup is down, the throw once it is shown, and the throws before it.
 *
 * It is synced to every seat but saved with no room and kept out of recordings, being a pastime
 * between the people at the table rather than part of the session. The bets are not here: each seat
 * writes its own on its cursor, so no two seats write the same thing at once.
 */
@SyncObject('chohan-table')
export class ChohanTable extends GameObject {
  /** Which round is open or was last shown, a fresh id each time the cup goes down; empty before any. */
  @SyncVar() round = '';
  /** `open` while bets are taken, `shown` once the cup is up, empty while no round is open. */
  @SyncVar() phase = '';
  /** The seat that put the cup down, by peer id. */
  @SyncVar() dealer = '';
  /** The throw of the round shown, as `a,b`; empty until then, so no seat holds it before. */
  @SyncVar() dice = '';
  /** The throws before, newest first, as `a,b;a,b;…`. */
  @SyncVar() history = '';
  /** When the round last changed, for every screen to play what happened once. */
  @SyncVar() changedAt = 0;

  /** Where the round stands. */
  get currentPhase(): ChohanPhase {
    return this.phase === 'open' || this.phase === 'shown' ? this.phase : 'idle';
  }

  /** The throw shown, or null while none is. */
  get shownDice(): ChohanDice | null {
    return this.currentPhase === 'shown' ? readDice(this.dice) : null;
  }

  /** The throws the room remembers, newest first. */
  get pastThrows(): ChohanDice[] {
    return readHistory(this.history);
  }

  /** Puts the cup down for a new round, with the seat that did it as the dealer. */
  open(round: string, dealer: string, at: number): void {
    this.round = round;
    this.dealer = dealer;
    this.dice = '';
    this.phase = 'open';
    this.changedAt = at;
  }

  /** Lifts the cup on a throw and puts it first among the throws remembered. */
  show(dice: ChohanDice, at: number): void {
    this.dice = writeDice(dice);
    this.history = pushHistory(this.history, dice);
    this.phase = 'shown';
    this.changedAt = at;
  }

  /** Calls the round off with no throw, so every bet on it comes to nothing. */
  sweep(at: number): void {
    this.dice = '';
    this.phase = '';
    this.changedAt = at;
  }
}

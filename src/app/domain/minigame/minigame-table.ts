import { SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { pushFacesHistory, readFaces, readFacesHistory, writeFaces } from '@axe/domain/minigame/minigame-dice';

/**
 * Where a round stands at one of the room's games of chance: none is open, bets are being taken with
 * the dice under the cup, or the cup is up and the throw is known.
 */
export type MinigamePhase = 'idle' | 'open' | 'shown';

/**
 * The room's table at one of its games of chance: who put the cup down, the throw once it is shown,
 * and the throws before it. Each game's table says how many dice it throws.
 *
 * It is synced to every seat but saved with no room and kept out of recordings, being a pastime
 * between the people at the table rather than part of the session. The bets are not here: each seat
 * writes its own on its cursor, so no two seats write the same thing at once.
 */
export abstract class MinigameTable<Dice extends readonly number[]> extends GameObject {
  /** Which round is open or was last shown, a fresh id each time the cup goes down; empty before any. */
  @SyncVar() round = '';
  /** `open` while bets are taken, `shown` once the cup is up, empty while no round is open. */
  @SyncVar() phase = '';
  /** The seat that put the cup down, by peer id. */
  @SyncVar() dealer = '';
  /** The throw of the round shown, as `a,b,…`; empty until then, so no seat holds it before. */
  @SyncVar() dice = '';
  /** The throws before, newest first, as `a,b,…;a,b,…;…`. */
  @SyncVar() history = '';
  /** When the round last changed, for every screen to play what happened once. */
  @SyncVar() changedAt = 0;

  /** How many dice the game throws. */
  protected abstract readonly dieCount: Dice['length'];

  /** Where the round stands. */
  get currentPhase(): MinigamePhase {
    return this.phase === 'open' || this.phase === 'shown' ? this.phase : 'idle';
  }

  /** The throw shown, or null while none is. */
  get shownDice(): Dice | null {
    return this.currentPhase === 'shown' ? (readFaces(this.dice, this.dieCount) as Dice | null) : null;
  }

  /** The throws the room remembers, newest first. */
  get pastThrows(): Dice[] {
    return readFacesHistory(this.history, this.dieCount) as unknown as Dice[];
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
  show(dice: Dice, at: number): void {
    this.dice = writeFaces(dice);
    this.history = pushFacesHistory(this.history, dice);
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

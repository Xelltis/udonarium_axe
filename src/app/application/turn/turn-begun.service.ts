import { DestroyRef, inject, Injectable } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { EventChannel, type ReadableChannel } from '@axe/core/event/event-channel';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { readTurnStart, TurnState } from '@axe/domain/tabletop/turn-state';

/**
 * How lately a turn has to have begun to be worth telling of.
 *
 * A screen joining the room, or coming back after the connection dropped, is told the turn as
 * it stands on the same event a turn being handed over arrives on. Without this it would tell
 * of a turn that began before it was there. The same span the chat's notes allow.
 */
const JUST_BEGUN_MS = 30_000;

/** A turn that has just begun, as whoever sits at this screen is to be told of it. */
export interface TurnBegun {
  /** The piece whose turn it is. */
  readonly piece: GameCharacter;
  /** Whether it is this user's own character, and not one of the master's side. */
  readonly mine: boolean;
  /** What tells this turn from every other, the same on every screen. */
  readonly mark: string;
}

/**
 * Tells of each turn as it begins, once however often the room tells of it: the one place that decides
 * which turns a screen says anything of, whether by a sound or a notice.
 *
 * Nothing is told of a turn that goes by itself on an adventure, which nobody need be told of, nor
 * while a recording is played back on this screen or the screen is an overlay for streaming.
 */
@Injectable({ providedIn: 'root' })
export class TurnBegunService {
  private readonly adventure = inject(AdventureRunService);
  private readonly objectStore = inject(ObjectStore);
  private readonly overlay = inject(OverlayModeService);
  private readonly told = new EventChannel<TurnBegun>();
  private lastTold = '';

  /** Each turn worth telling of, as it begins. */
  readonly begun$: ReadableChannel<TurnBegun> = this.told;

  constructor() {
    inject(ObjectChangeService).onObjectChangedForIdentifier('TurnState', () => this.turnChanged(), inject(DestroyRef));
  }

  private turnChanged(): void {
    const mark = this.objectStore.get<TurnState>('TurnState')?.turnStart ?? '';
    if (mark === this.lastTold) return;
    const started = readTurnStart(mark);
    if (!started || Date.now() - started.at > JUST_BEGUN_MS) return;
    this.lastTold = mark;
    if (isNetworkIsolated() || this.overlay.active()) return;

    const piece = this.objectStore.get<GameCharacter>(started.identifier);
    if (!(piece instanceof GameCharacter) || this.adventure.goesByItself(piece)) return;
    const mine = !piece.isNpc && piece.owner.length > 0 && piece.owner === PeerCursor.myUserId;
    this.told.emit({ piece, mine, mark });
  }
}

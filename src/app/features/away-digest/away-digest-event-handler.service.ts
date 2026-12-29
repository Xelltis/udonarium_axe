import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { AwayDigestStateService } from '@axe/application/away/away-digest-state.service';
import { HandheldSeatService } from '@axe/application/handheld/handheld-seat.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { type AwayLine, type AwayMark, digestSince, readMarks } from '@axe/domain/away/away-digest';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { canViewTab } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** How often it is written down that the reader is looking, in milliseconds. */
const NOTE_MS = 60_000;
/** How long nothing more has to have been said for all that was said meanwhile to have come in. */
const QUIET_MS = 3000;
/** How long that is waited for at most. */
const PATIENCE_MS = 60_000;
/** How long it is remembered where a table stood that the reader has not come back to. */
const KEPT_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * Tells a reader who comes back to a table after a while what went on there meanwhile: how much was said, rolled and
 * whispered to them, and how the turn moved on. Where the table stood when they last looked is kept in this browser.
 */
@Injectable({ providedIn: 'root' })
export class AwayDigestEventHandlerService {
  private readonly document = inject(DOCUMENT);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly vision = inject(VisionService);

  private readonly state = inject(AwayDigestStateService);

  /** The room the reader is in, once all that was said in it meanwhile has come in; empty before then. */
  private settled = '';
  private entering: { readonly room: string; readonly since: number; lastAt: number } | null = null;

  constructor() {
    if (inject(HandheldSeatService).isActive()) return;
    const destroyRef = inject(DestroyRef);
    this.objectChange.networkOpen$.subscribe(() => this.enter(), destroyRef);
    this.objectChange.messageAdded$.subscribe(() => {
      if (this.entering) this.entering.lastAt = Date.now();
    }, destroyRef);
    const round = setInterval(() => this.settle(), 1000);
    const noting = setInterval(() => this.isShown && this.note(), NOTE_MS);
    const turned = () => (this.isShown ? this.look() : this.note());
    const left = () => this.note();
    this.document.addEventListener('visibilitychange', turned);
    this.document.defaultView?.addEventListener('pagehide', left);
    destroyRef.onDestroy(() => {
      clearInterval(round);
      clearInterval(noting);
      this.document.removeEventListener('visibilitychange', turned);
      this.document.defaultView?.removeEventListener('pagehide', left);
    });
    this.enter();
  }

  private get isShown(): boolean {
    return this.document.visibilityState === 'visible';
  }

  private enter(): void {
    const room = roomNow();
    if (room === this.settled) return;
    this.settled = '';
    this.state.tell(null);
    this.entering = room ? { room, since: Date.now(), lastAt: Date.now() } : null;
  }

  /** Looks once everything said meanwhile is here: somebody is reached, and nothing more has come for a while. */
  private settle(): void {
    if (!this.entering) return;
    const { room, since, lastAt } = this.entering;
    if (room !== roomNow()) return this.enter();
    const now = Date.now();
    const isReached = Network.instance.peerIds.length > 0 || Network.isAuthorityOpen;
    if (now - since < PATIENCE_MS && (!isReached || now - lastAt < QUIET_MS)) return;
    this.entering = null;
    this.settled = room;
    if (this.isShown) this.look();
  }

  /** Weighs the table against where it stood, and takes down where it stands now. */
  private look(): void {
    if (!this.settled || isNetworkIsolated()) return;
    const digest = digestSince(this.marks()[this.settled] ?? null, this.standing(), this.lines());
    if (digest) this.state.tell(digest);
    this.note();
  }

  private note(): void {
    if (!this.settled || this.settled !== roomNow() || isNetworkIsolated()) return;
    writeLocal(STORAGE_KEYS.awayMarks, JSON.stringify({ ...this.marks(), [this.settled]: this.standing() }));
  }

  private marks(): Record<string, AwayMark> {
    try {
      return readMarks(JSON.parse(readLocal(STORAGE_KEYS.awayMarks) ?? '{}'), Date.now(), KEPT_MS);
    } catch {
      return {};
    }
  }

  private standing(): AwayMark {
    const { round, currentIdentifier } = this.turnOrder.progress();
    const piece = this.objectStore.get(currentIdentifier);
    const isTold = piece instanceof GameCharacter && this.vision.mayBeListed(piece);
    return { at: Date.now(), round, turn: isTold ? saidNameOf(piece) : '' };
  }

  private lines(): AwayLine[] {
    const seat = PeerCursor.mySeat;
    return this.objectStore
      .getObjects(ChatTab)
      .filter((tab) => canViewTab(tab, seat))
      .flatMap((tab) => tab.children)
      .filter((line): line is ChatMessage => line instanceof ChatMessage && line.isShownInChat && !line.isSystemMessage)
      .filter((line) => !line.isSystem || line.isDicebot)
      .map((line) => ({
        identifier: line.identifier,
        at: line.timestamp,
        isRoll: line.isDicebot,
        isToMe: line.isDirect,
        isMine: line.isSendFromSelf,
      }));
  }
}

/** What tells this room from any other: its key on a room server, or its id and its name. */
function roomNow(): string {
  const room = Network.peerContext;
  if (!room?.isRoom || !Network.isOpen) return '';
  return Network.roomKey || `${room.roomId} ${room.roomName}`;
}

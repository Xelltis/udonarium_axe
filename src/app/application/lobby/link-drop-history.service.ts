import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { LINK_DROPS_KEPT, LinkDrop } from '@axe/domain/peer/link-drop';

/**
 * This seat's own history of the drops of its link to the room server that went on long enough for
 * the reader to be told, kept on this device alone for as long as the session lasts: nothing of it is
 * synchronised, saved or written to the chat. It times each drop itself, from the first word that the
 * link is down to the word that it is back, and keeps one when told to record it, as the reader is
 * told the link came back. A session that ends or gives way to another, as on leaving the room or
 * going into another, takes its history with it.
 */
@Injectable({ providedIn: 'root' })
export class LinkDropHistoryService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly kept = signal<readonly LinkDrop[]>([]);
  /** When the drop under way was first known; null while the link is up. */
  private droppedAt: number | null = null;
  /** The drop the link has just come back from, until the next word of the link. */
  private ended: LinkDrop | null = null;

  /** The drops recorded in this session, the newest first, at most {@link LINK_DROPS_KEPT} of them. */
  readonly drops = this.kept.asReadonly();

  constructor() {
    this.objectChange.peerReconnect$.subscribe(({ peerId, state }) => {
      if (peerId !== Network.peerId || Network.authorityPeerId === null) return;
      if (state === 'retrying') {
        this.droppedAt ??= Date.now();
        this.ended = null;
        return;
      }
      const at = this.droppedAt;
      this.droppedAt = null;
      this.ended = state === 'failed' || at === null ? null : { at, ms: Math.max(0, Date.now() - at) };
    }, this.destroyRef);
    this.objectChange.networkOpen$.subscribe(() => this.clear(), this.destroyRef);
    this.objectChange.networkError$.subscribe(() => this.clear(), this.destroyRef);
  }

  /**
   * Records the drop the link to the room server has just come back from, if it has. Called as the
   * word that the link is back is handled, which this service has heard by then, as it began
   * listening before whoever injected it.
   */
  record(): void {
    const drop = this.ended;
    if (drop === null) return;
    this.ended = null;
    this.kept.update((drops) => [drop, ...drops].slice(0, LINK_DROPS_KEPT));
  }

  /** Forgets every drop, and the one under way. */
  clear(): void {
    this.droppedAt = null;
    this.ended = null;
    if (this.kept().length > 0) this.kept.set([]);
  }
}

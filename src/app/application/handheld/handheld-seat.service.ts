import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { loadIdentity, saveIdentity } from '@axe/core/storage/identity-storage';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { generateUuid } from '@axe/core/util/uuid';
import { asksForHandheld, type HandheldLink, parseHandheldLink } from '@axe/domain/handheld/handheld-link';
import { DEFAULT_PEER_ROLE } from '@axe/domain/peer/peer-role';

/** What a phone remembers of the code it read, to come back by it. */
interface HandheldPass {
  readonly code: string;
  readonly pass: string;
  readonly userId: string;
}

/**
 * Whether this page is held in hand: opened on a phone by the code a seat shows, to be the second screen of whoever sits
 * there or the only one of somebody who comes in by it. It is known from the address before anything starts, as it says
 * who the reader is and that there is no table to draw.
 */
@Injectable({ providedIn: 'root' })
export class HandheldSeatService {
  private readonly hash = inject(DOCUMENT).defaultView?.location.hash ?? '';
  readonly link: HandheldLink | null = parseHandheldLink(this.hash);
  readonly isActive = signal(asksForHandheld(this.hash)).asReadonly();
  /** The user whose second screen this is, as whom everything here is read and written; empty on any other page. */
  readonly actsFor = this.link?.way === 'screen' ? this.link.from : '';
  private held = this.link ? this.remembered(this.link.code) : null;

  /** The word this phone made up to be known by, the same as long as it comes by the same code. */
  get pass(): string {
    return this.held?.pass ?? '';
  }

  /** Remembers the user id this phone is here under, to come back as the same once the page is closed. */
  rememberUser(userId: string): void {
    if (!this.held || !userId || this.held.userId === userId) return;
    this.held = { ...this.held, userId };
    this.write(this.held);
  }

  private remembered(code: string): HandheldPass {
    const kept = this.read();
    const held = kept?.code === code ? kept : { code, pass: generateUuid(), userId: '' };
    if (held !== kept) this.write(held);
    if (held.userId && !loadIdentity()) {
      saveIdentity({ userId: held.userId, roomId: '', roomName: '', role: DEFAULT_PEER_ROLE, reConnectPass: '' });
    }
    return held;
  }

  private read(): HandheldPass | null {
    try {
      const held = JSON.parse(readLocal(STORAGE_KEYS.handheldPass) ?? 'null') as Partial<HandheldPass> | null;
      if (typeof held?.code !== 'string' || typeof held.pass !== 'string') return null;
      return { code: held.code, pass: held.pass, userId: typeof held.userId === 'string' ? held.userId : '' };
    } catch {
      return null;
    }
  }

  private write(held: HandheldPass): void {
    writeLocal(STORAGE_KEYS.handheldPass, JSON.stringify(held));
  }
}

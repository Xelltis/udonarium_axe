import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { YokiAskService } from '@axe/application/yoki/yoki-ask.service';
import type { YokiDoor } from '@axe/domain/yoki/yoki-door';
import { AXE_READY, readYokiSession, YOKI_SESSION, type YokiSession } from '@axe/domain/yoki/yoki-session';

/** How long the page that opened this one is waited on: it reads the session anew before it hands it over. */
const ANSWER_MS = 60_000;
/** How often it is looked whether that page is still there, as nothing comes from one that was closed. */
const LOOK_MS = 1000;

/**
 * Why no session came: the page that opened this one is closed (`closed`) or says nothing (`silent`), the address is none
 * that may be used, the session is handed over in a way this app does not know yet, or it holds nothing to be read.
 */
export type YokiProblem = 'closed' | 'silent' | 'unusable' | 'newer' | 'unread';

export type YokiDoorState =
  | { readonly at: 'waiting' }
  | { readonly at: 'handed'; readonly session: YokiSession; readonly origin: string }
  | { readonly at: 'failed'; readonly problem: YokiProblem };

/**
 * Takes a session from the page of Yoki that opened this one.
 *
 * It says once that it is ready, and only to the origin the address named. It takes one answer: from that origin, from
 * the very window that opened this page, and with the word the address gave. Anything else that is posted here is let
 * by without a trace. Once the session is here the way back to that window is cut and the address cleared.
 */
@Injectable({ providedIn: 'root' })
export class YokiDoorService {
  private readonly window = inject(DOCUMENT).defaultView!;
  private readonly ask = inject(YokiAskService);

  private readonly moved = signal<YokiDoorState>({ at: 'waiting' });
  readonly state = this.moved.asReadonly();
  private stop: () => void = () => undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    const { asked } = this.ask;
    if (typeof asked === 'string') this.fail(asked);
    else if (asked) this.listen(asked);
  }

  /** Turns the session down, or puts the door away once the room was laid out. */
  leave(): void {
    this.stop();
    this.cutOff();
    this.ask.standing.set(false);
  }

  private listen({ origin, nonce }: YokiDoor): void {
    const opener = this.window.opener as Window | null;
    if (!opener || opener.closed) return this.fail('closed');
    const hear = (event: MessageEvent<unknown>): void => {
      if (event.origin !== origin || event.source !== opener) return;
      const said = event.data as { type?: unknown; v?: unknown; nonce?: unknown } | null;
      if (said?.type !== YOKI_SESSION || said.nonce !== nonce) return;
      this.stop();
      this.cutOff();
      if (said.v !== 1) return this.fail('newer');
      const session = readYokiSession(said);
      if (session) this.moved.set({ at: 'handed', session, origin });
      else this.fail('unread');
    };
    const tooLate = setTimeout(() => this.fail('silent'), ANSWER_MS);
    const looking = setInterval(() => opener.closed && this.fail('closed'), LOOK_MS);
    this.stop = () => {
      clearTimeout(tooLate);
      clearInterval(looking);
      this.window.removeEventListener('message', hear);
    };
    this.window.addEventListener('message', hear);
    opener.postMessage({ type: AXE_READY, v: 1, nonce }, origin);
  }

  private fail(problem: YokiProblem): void {
    this.stop();
    this.cutOff();
    this.moved.set({ at: 'failed', problem });
  }

  private cutOff(): void {
    this.window.opener = null;
    this.ask.clearAddress();
  }
}

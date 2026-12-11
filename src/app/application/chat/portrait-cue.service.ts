import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PORTRAIT_CUE_MS, type PortraitCue, portraitCueOf } from '@axe/domain/chat/portrait-cue';

/** What a line said a moment ago asks of the portrait it stands, while it still may. */
export interface HeardPortraitCue extends PortraitCue {
  /** New for every line heard, so a second line from the same place moves the portrait again. */
  readonly key: number;
}

/**
 * What the lines said a moment ago ask of the portraits they stand in the chat windows' bands: how
 * each moves and the mark over it, for {@link PORTRAIT_CUE_MS} from when its line was said.
 *
 * Only lines said now are heard: one that arrives from before, as the log does on joining or a room
 * read back does, has no time left and asks nothing. Each place keeps the latest line's cue alone.
 */
@Injectable({ providedIn: 'root' })
export class PortraitCueService {
  private readonly objectStore = inject(ObjectStore);
  private readonly clock = inject(ChatClockService);

  private readonly heard = signal<ReadonlyMap<string, HeardPortraitCue>>(new Map());
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private nextKey = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(ObjectChangeService).messageAdded$.subscribe((event) => this.hear(event.messageIdentifier), destroyRef);
    destroyRef.onDestroy(() => {
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
    });
  }

  /** The cues standing over a tab's places now, by place. */
  cuesOf(tab: string): ReadonlyMap<number, HeardPortraitCue> {
    const cues = new Map<number, HeardPortraitCue>();
    for (const [at, cue] of this.heard()) if (at.startsWith(`${tab}\n`)) cues.set(cue.pos, cue);
    return cues;
  }

  private hear(messageIdentifier: string): void {
    const message = this.objectStore.get<ChatMessage>(messageIdentifier);
    if (!(message instanceof ChatMessage)) return;
    const cue = portraitCueOf(message);
    if (!cue) return;
    const left = PORTRAIT_CUE_MS - (this.clock.now() - message.timestamp);
    if (left <= 0) return;
    const at = `${message.tabIdentifier}\n${cue.pos}`;
    const key = ++this.nextKey;
    clearTimeout(this.timers.get(at));
    this.timers.set(
      at,
      setTimeout(() => {
        this.timers.delete(at);
        if (this.heard().get(at)?.key === key) this.write(at, null);
      }, left)
    );
    this.write(at, { ...cue, key });
  }

  private write(at: string, cue: HeardPortraitCue | null): void {
    const next = new Map(this.heard());
    if (cue) next.set(at, cue);
    else next.delete(at);
    this.heard.set(next);
  }
}

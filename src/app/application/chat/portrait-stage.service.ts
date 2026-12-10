import { computed, Injectable, signal } from '@angular/core';

/** The portraits a chat docked at an edge of the screen stands at the foot of the table: those of the tab it shows. */
export interface StagedPortraits {
  /** The identifier of the chat tab the docked chat shows, whose portraits stand. */
  readonly tab: string;
  /** Whether the pointer is over the docked chat. */
  readonly hovered: boolean;
}

/**
 * The portraits of the chats docked at an edge of the screen, which stand at the foot of the table
 * rather than in their windows: an edge leaves no room over a window's head, and a docked chat's
 * writing no room for a band of them. Each docked chat says here which tab it shows and whether the
 * pointer is over it for as long as it stays docked, and the stage at the foot of the table reads it.
 */
@Injectable({ providedIn: 'root' })
export class PortraitStageService {
  private readonly stood = signal<ReadonlyMap<object, StagedPortraits>>(new Map());

  /** Whether any docked chat stands its portraits on the stage. */
  readonly staged = computed(() => this.stood().size > 0);

  /** The tabs whose portraits stand on the stage, each once, in the order their chats were docked. */
  readonly tabs = computed<readonly string[]>(() => [...new Set([...this.stood().values()].map((at) => at.tab))], {
    equal: (a, b) => a.length === b.length && a.every((tab, index) => tab === b[index]),
  });

  /** Whether the pointer is over a docked chat that shows the tab. */
  hovered(tab: string): boolean {
    for (const at of this.stood().values()) if (at.tab === tab && at.hovered) return true;
    return false;
  }

  /** Stands the portraits of a docked chat, known by the chat itself, or moves them to the tab it shows now. */
  stand(chat: object, portraits: StagedPortraits): void {
    const was = this.stood().get(chat);
    if (was && was.tab === portraits.tab && was.hovered === portraits.hovered) return;
    const next = new Map(this.stood());
    next.set(chat, { tab: portraits.tab, hovered: portraits.hovered });
    this.stood.set(next);
  }

  /** Takes the portraits of a chat off the stage, as it floats again or goes. */
  leave(chat: object): void {
    if (!this.stood().has(chat)) return;
    const next = new Map(this.stood());
    next.delete(chat);
    this.stood.set(next);
  }
}

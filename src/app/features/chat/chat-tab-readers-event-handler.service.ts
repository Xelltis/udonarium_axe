import { DestroyRef, inject, Injectable } from '@angular/core';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { ChatTabReadersService } from '@axe/application/chat/chat-tab-readers.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { coalesce } from '@axe/core/util/debounce';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { hasChosenReaders } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** How long after a seat comes, goes or takes a name the tabs' readers are looked through again. */
const REVIEW_REST_MS = 500;

/** How long the offer to let somebody back into a tab stays on screen, in milliseconds. */
const OFFER_MS = 15000;

/** A tab somebody back in the room could read under another id. */
interface LostReading {
  readonly tab: ChatTab;
  readonly goneUserId: string;
}

/**
 * Tells the game master when somebody comes in under the name of a reader chosen for a tab who had
 * left, and offers to let them read it: with SkyWay a person back another day is another user, and
 * would otherwise find the tab gone. It only ever offers, once for each seat and tab, as anybody may
 * go by any name.
 *
 * On the game master's own screen it also keeps the names the readers go by on their tabs, so that one
 * who changed theirs is known by it once they have left.
 */
@Injectable({ providedIn: 'root' })
export class ChatTabReadersEventHandlerService {
  private readonly readers = inject(ChatTabReadersService);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** The offers made already, by tab, reader and seat. */
  private readonly offered = new Set<string>();

  constructor() {
    const destroyRef = inject(DestroyRef);
    const review = coalesce(() => this.review(), REVIEW_REST_MS);
    inject(ObjectChangeService).onObjectChangedForAlias(
      [PeerCursor.aliasName, ChatTab.aliasName],
      () => review(),
      destroyRef
    );
    destroyRef.onDestroy(() => review.cancel());
  }

  /** Looks through the tabs with readers chosen, keeping their names and offering what was lost. */
  private review(): void {
    if (!PeerCursor.isMyselfGameMaster) return;
    const lost = new Map<string, { name: string; readings: LostReading[] }>();
    for (const tab of ChatTabList.instance.chatTabs) {
      if (!hasChosenReaders(tab) || !this.readers.mayChoose(tab)) continue;
      const seats = this.readers.seats(tab);
      for (const seat of seats) if (seat.chosen) tab.noteReaderName(seat.userId, seat.name);
      for (const gone of this.readers.absent(tab)) {
        const back = seats.find((seat) => !seat.chosen && seat.name.length > 0 && seat.name === gone.name);
        const key = `${tab.identifier} ${gone.userId} ${back?.userId}`;
        if (!back || this.offered.has(key)) continue;
        this.offered.add(key);
        const known = lost.get(back.userId) ?? { name: back.name, readings: [] };
        known.readings.push({ tab, goneUserId: gone.userId });
        lost.set(back.userId, known);
      }
    }
    for (const [userId, { name, readings }] of lost) this.offer(userId, name, readings);
  }

  private offer(userId: string, name: string, readings: readonly LostReading[]): void {
    const tabs = readings.map(({ tab }) => this.t('feature.chat.tabReaders.tab', { name: this.tabNames.nameOf(tab) }));
    this.snackbar.show(this.t('feature.chat.tabReaders.wasReader', { name, tabs: tabs.join('') }), {
      ms: OFFER_MS,
      action: {
        label: this.t('feature.chat.tabReaders.letBack'),
        run: () => {
          for (const { tab, goneUserId } of readings) this.readers.handOver(tab, goneUserId, userId);
        },
      },
    });
  }
}

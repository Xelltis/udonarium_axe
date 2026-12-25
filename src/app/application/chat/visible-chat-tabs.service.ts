import { computed, inject, Injectable } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { canViewTab } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** The chat tabs this reader may read, the one list every view of the chat offers its tabs from. */
@Injectable({ providedIn: 'root' })
export class VisibleChatTabsService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly chatMessageService = inject(ChatMessageService);

  /**
   * The tabs this reader may read, by their role or as one chosen to read them, in the order the room
   * lists them.
   *
   * It follows the tabs coming and going, the order they are listed in, each tab's own settings and
   * the reader's role, any of which can take a tab away. A new list is given whenever any of those
   * changes, whether or not the tabs in it are the same, so what is drawn from a tab is drawn again.
   */
  readonly tabs = computed<ChatTab[]>(() => {
    this.objectChange.collectionOf(ChatTab.aliasName)();
    this.objectChange.versionOf(ChatTabList.instance.identifier)();
    this.objectChange.trackMyCursor();
    for (const tab of this.chatMessageService.chatTabs) this.objectChange.versionOf(tab.identifier)();
    return this.readableNow();
  });

  /**
   * The same list read afresh rather than as last followed, for whatever changes the tabs and reads
   * them again in the same turn, before the room has announced the change.
   */
  readableNow(): ChatTab[] {
    const seat = PeerCursor.mySeat;
    return this.chatMessageService.chatTabs.filter((tab) => canViewTab(tab, seat));
  }
}

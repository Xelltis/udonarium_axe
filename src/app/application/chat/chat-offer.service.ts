import { inject, Injectable } from '@angular/core';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatOfferKind, mayHandRound, writeChatOffer } from '@axe/domain/chat/chat-offer';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { canRoleSpeakTab } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** Why a setting was not handed round. */
export const CHAT_OFFER_SEND_REFUSALS = ['notAllowed', 'noTab', 'tooLarge', 'empty'] as const;

export type ChatOfferSendRefusal = (typeof CHAT_OFFER_SEND_REFUSALS)[number];

export type ChatOfferSent = { readonly sent: ChatMessage } | { readonly refused: ChatOfferSendRefusal };

/**
 * Handing a setting of the reader's own round the chat, whatever kind it is: the role is asked
 * whether it may, the line goes to the tab being read where the reader may speak there, and what
 * would be longer than a line may carry is not sent at all. Each kind builds what it hands round
 * and the words that stand in for it; taking it again is the reader's of each kind.
 */
@Injectable({ providedIn: 'root' })
export class ChatOfferService {
  private readonly chat = inject(ChatMessageService);
  private readonly activeTab = inject(ActiveChatTabService);

  /** Hands a setting round the tab being read, under words saying what it is. */
  handRound(kind: ChatOfferKind, body: unknown, words: string): ChatOfferSent {
    const role = PeerCursor.myRole;
    if (!mayHandRound(kind, role)) return { refused: 'notAllowed' };
    const tab = this.tabFor();
    if (!tab) return { refused: 'noTab' };
    const offer = writeChatOffer(kind, body);
    if (!offer) return { refused: 'tooLarge' };
    const sent = this.chat.sendOffer(tab, words, offer);
    return sent ? { sent } : { refused: 'noTab' };
  }

  /** The tab being read where the reader may speak in it, else the first tab of the room they may speak in. */
  private tabFor(): ChatTab | null {
    const role = PeerCursor.myRole;
    const reading = this.activeTab.current();
    if (reading && canRoleSpeakTab(reading, role)) return reading;
    return this.chat.chatTabs.find((tab) => canRoleSpeakTab(tab, role)) ?? null;
  }
}

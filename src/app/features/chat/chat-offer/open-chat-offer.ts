import { PanelService } from '@axe/application/ui/panel.service';
import { ChatOfferKind } from '@axe/domain/chat/chat-offer';

/** The mark and the words of the button a line handing a setting round shows, by what it hands round. */
export const CHAT_OFFER_BUTTONS: Readonly<Record<ChatOfferKind | 'unreadable', { icon: string; labelKey: string }>> = {
  hotbarPage: { icon: 'keyboard', labelKey: 'feature.chatOffer.open.hotbarPage' },
  panelLayout: { icon: 'view_quilt', labelKey: 'feature.chatOffer.open.panelLayout' },
  unreadable: { icon: 'help_outline', labelKey: 'feature.chatOffer.open.unreadable' },
};

/**
 * Opens what a line hands round to be looked at, and taken with a press, in a panel of its own. The
 * panel and the readers it brings arrive only when it is first asked for, so a chat with no such
 * line never fetches them. One stands at a time, showing the line asked for last.
 */
export function openChatOffer(panels: PanelService, lineIdentifier: string, title: string): void {
  panels.openLazy(
    () => import('@axe/features/chat/chat-offer/chat-offer-panel.component').then((m) => m.ChatOfferPanelComponent),
    { title, width: 360, height: 460, single: 'chat-offer' },
    (panel) => panel.show(lineIdentifier)
  );
}

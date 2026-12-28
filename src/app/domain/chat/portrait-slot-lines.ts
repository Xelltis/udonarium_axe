import type { ChatMessage } from '@axe/domain/chat/chat-message';
import type { ChatTab } from '@axe/domain/chat/chat-tab';

/**
 * The lines that stood the pictures in a tab's portrait slots there, slot by slot: for each slot asked
 * after, the last line said to everyone from that slot with the picture and the name standing there
 * now, as `ChatTab.addMessage` stands them.
 *
 * The tab keeps nothing beside its pictures and their names, so what else is to be known of one, its
 * effects and the piece it was said as, is read off the line. A slot not asked after, and one whose line
 * has gone from the tab, has none. The tab is read from its last line back, once for every slot asked after.
 */
export function portraitSlotLines(tab: ChatTab, slots: Iterable<number>): (ChatMessage | null)[] {
  const pictures = tab.imageIdentifier;
  const names = tab.imageCharacterName;
  const stood = pictures.map((): ChatMessage | null => null);
  const wanted = new Set([...slots].filter((slot) => (pictures[slot] ?? '') !== ''));
  const lines = tab.chatMessages;
  for (let at = lines.length - 1; at >= 0 && wanted.size > 0; at--) {
    const line = lines[at];
    const slot = Number(line.imagePos);
    if (!wanted.has(slot) || `${line.to ?? ''}` !== '') continue;
    if (line.imageIdentifier !== pictures[slot] || line.name !== names[slot]) continue;
    wanted.delete(slot);
    stood[slot] = line;
  }
  return stood;
}

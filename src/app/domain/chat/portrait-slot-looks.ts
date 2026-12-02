import type { ChatTab } from '@axe/domain/chat/chat-tab';

/**
 * The effects the pictures standing in a tab's portrait slots show, slot by slot, as the codes the
 * lines that stood them there kept: for each slot asked after, the last line said to everyone from
 * that slot with the picture and the name standing there now, as `ChatTab.addMessage` stands them.
 *
 * The tab keeps no effects of its own beside its pictures, so a line that changed the picture in a
 * slot after one with effects had stood there, a line of a version that kept no copy among them,
 * leaves no effects behind it. A slot not asked after, and one whose line has gone from the tab,
 * shows none. The tab is read from its last line back, once for every slot asked after.
 */
export function portraitSlotLooks(tab: ChatTab, slots: Iterable<number>): string[] {
  const pictures = tab.imageIdentifier;
  const names = tab.imageCharacterName;
  const looks = pictures.map(() => '');
  const wanted = new Set([...slots].filter((slot) => (pictures[slot] ?? '') !== ''));
  const lines = tab.chatMessages;
  for (let at = lines.length - 1; at >= 0 && wanted.size > 0; at--) {
    const line = lines[at];
    const slot = Number(line.imagePos);
    if (!wanted.has(slot) || `${line.to ?? ''}` !== '') continue;
    if (line.imageIdentifier !== pictures[slot] || line.name !== names[slot]) continue;
    wanted.delete(slot);
    looks[slot] = `${line.pictureEffects ?? ''}`;
  }
  return looks;
}

import type { ChatMessage } from '@axe/domain/chat/chat-message';
import { vnEmoteOf, type VnEmotionMark, type VnPortraitEmote } from '@axe/domain/visual-novel/vn-emote';
import { toPortraitSlot } from '@axe/domain/visual-novel/vn-portrait-position';

/** How long a portrait in a chat window's band moves, and the mark over it stays, from when its line was said. */
export const PORTRAIT_CUE_MS = 4_000;

/** What a line asks of the portrait it stands in a chat window's band. */
export interface PortraitCue {
  /** The place across the band the portrait stands in, from 0 at the left. */
  readonly pos: number;
  /** How the line asks the portrait to move. */
  readonly portraitEmote: VnPortraitEmote;
  /** The mark the line puts over the portrait. */
  readonly emotionMark: VnEmotionMark;
}

/**
 * What a line asks of the portrait it stands, or null where it stands none: a line said to everyone
 * with a portrait, from a place, as the tab stands its speaker's portrait there (see
 * `ChatTab.addMessage`). The tool's answers, deleted lines and the narration, places and scene changes
 * of novel mode stand nobody.
 */
export function portraitCueOf(line: ChatMessage): PortraitCue | null {
  if (line.isDicebot || line.isDirect || line.isPseudoDeleted || !line.isShownInChat) return null;
  if (`${line.imageIdentifier ?? ''}`.length < 1) return null;
  const pos = toPortraitSlot(line.imagePos);
  if (pos === null) return null;
  const emote = vnEmoteOf(line.vnEmote, `${line.text ?? ''}`);
  if (emote.kind !== 'normal') return null;
  return { pos, portraitEmote: emote.portraitEmote, emotionMark: emote.emotionMark };
}

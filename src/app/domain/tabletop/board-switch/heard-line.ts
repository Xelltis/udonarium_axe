import type { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { heardTextOf, wordsFitting } from '@axe/domain/tabletop/board-switch/heard-words';
import type { SwitchHeard, SwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { vnBodyOf } from '@axe/domain/visual-novel/vn-emote';

/** A line of the chat as the switches listening hear it. */
export interface HeardLine {
  /** What it says, as `heardTextOf` reads it. */
  readonly text: string;
  /** The tab it was said in, by identifier. */
  readonly tab: string;
  /** Whether it is a dice bot's answer to a roll. */
  readonly dice: boolean;
  /** Whether a game master said it, or rolled what it answers, a line a switch says being the master's. */
  readonly master: boolean;
}

/**
 * A line as the switches hear it, or null for one no switch hears: one said to some alone, one kept
 * back as a secret roll and its answer are, one in a tab the players may not read, a notice of the
 * tool, one written down from what was said in a voice call, and one deleted. `rolled` is the line a
 * dice bot's answer answers, which has to be one a switch could hear as well. A line a switch says in
 * the voice of the room is no notice, and is heard.
 */
export function heardLineOf(line: ChatMessage, rolled: ChatMessage | null): HeardLine | null {
  const tab = line.parent;
  if (!(tab instanceof ChatTab) || !tab.plCanView) return null;
  if (isKeptBack(line) || (rolled && isKeptBack(rolled))) return null;
  if (line.isTranscribed || (line.isSystemMessage && !isMastersWords(line))) return null;
  const said = rolled ?? line;
  return {
    text: heardTextOf(vnBodyOf(line.vnEmote, line.sentStamp ? line.saidWithStamp : line.text)),
    tab: tab.identifier,
    dice: line.isDicebot,
    master: said.senderRole === PeerRole.GameMaster || isMastersWords(said),
  };
}

function isKeptBack(line: ChatMessage): boolean {
  return line.isDirect || line.isSecret || line.isPseudoDeleted;
}

function isMastersWords(line: ChatMessage): boolean {
  return `${line.mastersWords ?? ''}`.length > 0;
}

/**
 * The words of a switch a line is heard as, in the order they are written: none where the switch does
 * not listen to whoever said it, or to the tab it was said in.
 */
export function wordsHeardIn(heard: SwitchHeard, line: HeardLine): SwitchWord[] {
  if (heard.from === 'dice' && !line.dice) return [];
  if (heard.from === 'master' && !line.master) return [];
  if (heard.tab.length > 0 && heard.tab !== line.tab) return [];
  return wordsFitting(heard.words, line.text).map((at) => heard.words[at]);
}

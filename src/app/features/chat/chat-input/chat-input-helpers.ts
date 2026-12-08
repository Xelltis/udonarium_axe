import { Network } from '@axe/core/network/network';
import { isHtmlElement, isHtmlTag } from '@axe/core/util/dom-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CHAT_INPUT_ATTR } from '@axe/features/chat/chat-input/chat-text-field';

/**
 * Whether a character may be picked as the speaker in this seat's chat input.
 *
 * Characters in the graveyard never speak, and neither do those in the private inventory of another
 * connected peer. Anywhere else a character marked as non-talking is left out too, unless
 * `ignoreNonTalk` is set, as it is for inputs that offer only characters.
 */
export function allowsChat(gameCharacter: GameCharacter, myPeerId: string, ignoreNonTalk = false): boolean {
  switch (gameCharacter.location.name) {
    case 'table':
      return ignoreNonTalk || !gameCharacter.nonTalkFlag;
    case myPeerId:
      if (!ignoreNonTalk && gameCharacter.nonTalkFlag) return false;
      return true;
    case 'graveyard':
      return false;
    default:
      if (!ignoreNonTalk && gameCharacter.nonTalkFlag) return false;
      for (const conn of Network.instance.peerContexts) {
        if (conn.isOpen && gameCharacter.location.name === conn.peerId) {
          return false;
        }
      }
      return true;
  }
}

/**
 * Whether the keys belong to the field the caret sits in rather than to the window around it.
 *
 * The tab shortcut is bound to the window rather than to the chat input, so it also reaches the
 * fields beside it — a tab name, a sheet value — where Ctrl+arrow is how you step over a word.
 * The chat input itself is the one place the shortcut is meant to work from.
 */
export function editsTextInPlace(target: EventTarget | null): boolean {
  if (!isHtmlElement(target)) return false;
  if (target.closest(`[${CHAT_INPUT_ATTR}]`)) return false;
  if (target.isContentEditable) return true;
  if (isHtmlTag(target, 'textarea')) return true;
  if (!isHtmlTag(target, 'input')) return false;
  return !NON_TEXT_INPUT_TYPES.has(target.type);
}

const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** Where the line holding a place in a text starts: right after the line break before it, or at the start. */
export function lineStartOf(text: string, at: number): number {
  return at > 0 ? text.lastIndexOf('\n', at - 1) + 1 : 0;
}

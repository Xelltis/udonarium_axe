export const CHAT_LOG_STYLES = [
  'standard',
  'parchment',
  'washi',
  'gothic',
  'eerie',
  'noir',
  'neon',
  'terminal',
  'cosmos',
  'military',
  'steampunk',
  'ocean',
  'messenger',
  'notebook',
  'pop',
  'coc',
  'text',
] as const;

export type ChatLogStyle = (typeof CHAT_LOG_STYLES)[number];

export type RichChatLogStyle = Exclude<ChatLogStyle, 'standard' | 'coc' | 'text'>;

export const DEFAULT_CHAT_LOG_STYLE: ChatLogStyle = 'standard';

/** Whether a stored value names a known log style, for reading a saved preference back. */
export function isChatLogStyle(value: unknown): value is ChatLogStyle {
  return typeof value === 'string' && (CHAT_LOG_STYLES as readonly string[]).includes(value);
}

/**
 * Whether the style is one of the themed layouts `renderRichChatLog` draws, rather than the
 * standard or the classic `coc` one, or plain text.
 */
export function isRichChatLogStyle(style: ChatLogStyle): style is RichChatLogStyle {
  return style !== 'standard' && style !== 'coc' && style !== 'text';
}

/** Whether the log is written as plain text, saved as a `.txt` file, rather than as a page. */
export function isPlainChatLogStyle(style: ChatLogStyle): style is 'text' {
  return style === 'text';
}

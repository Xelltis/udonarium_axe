import { clamp } from '@axe/core/util/clamp';
import { withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import type { ReadsLine } from '@axe/domain/chat/speech-bubble';

export interface ChatTickerPathSegment {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly length: number;
  readonly degrees: 0 | 90 | 180 | 270;
}

export interface ChatTickerPath {
  readonly margin: number;
  readonly perimeter: number;
  readonly segments: readonly ChatTickerPathSegment[];
}

export interface ChatTickerPoint {
  readonly x: number;
  readonly y: number;
  readonly degrees: 0 | 90 | 180 | 270;
}

export interface ChatTickerMessageLike {
  readonly name?: string;
  readonly text?: string;
  readonly isDirect?: boolean;
  readonly isSecret?: boolean;
  readonly isSystem?: boolean;
  readonly isPseudoDeleted?: boolean;
}

export const MAX_CHAT_TICKER_REPETITIONS = 8;

/**
 * Positive path orientation keeps the glyph tops facing inward: bottom, right, top, then left.
 * Animation subtracts travelled pixels from the path distance, making the bottom edge move right-to-left.
 */
export function makeChatTickerPath(width: number, height: number, fontSize: number): ChatTickerPath | null {
  const margin = Math.round(fontSize * 0.85) + 9;
  const horizontal = width - margin * 2;
  const vertical = height - margin * 2;
  if (!(horizontal > 0) || !(vertical > 0)) return null;

  const segments: readonly ChatTickerPathSegment[] = [
    { x: margin, y: height - margin, dx: 1, dy: 0, length: horizontal, degrees: 0 },
    { x: width - margin, y: height - margin, dx: 0, dy: -1, length: vertical, degrees: 270 },
    { x: width - margin, y: margin, dx: -1, dy: 0, length: horizontal, degrees: 180 },
    { x: margin, y: margin, dx: 0, dy: 1, length: vertical, degrees: 90 },
  ];
  return { margin, perimeter: horizontal * 2 + vertical * 2, segments };
}

/** Wraps a distance along the ticker's path into 0 up to the perimeter; a path with no length gives 0. */
export function normalizeTickerDistance(distance: number, perimeter: number): number {
  if (!(perimeter > 0)) return 0;
  return ((distance % perimeter) + perimeter) % perimeter;
}

/** Where a glyph stands at a distance along the ticker's path, and which way it is turned there. */
export function pointAtChatTickerDistance(path: ChatTickerPath, distance: number): ChatTickerPoint {
  let remaining = normalizeTickerDistance(distance, path.perimeter);
  for (const segment of path.segments) {
    if (remaining <= segment.length) {
      return {
        x: segment.x + segment.dx * remaining,
        y: segment.y + segment.dy * remaining,
        degrees: segment.degrees,
      };
    }
    remaining -= segment.length;
  }
  const first = path.segments[0];
  return { x: first.x, y: first.y, degrees: first.degrees };
}

/**
 * Distributes as many copies as fit around the perimeter without crowding them.
 * Short messages therefore fill all four edges, while long messages automatically use fewer copies.
 */
export function makeChatTickerRepeatOffsets(
  perimeter: number,
  textWidth: number,
  minimumGap: number
): readonly number[] {
  if (!(perimeter > 0) || !(textWidth > 0)) return [];
  const gap = Number.isFinite(minimumGap) ? Math.max(0, minimumGap) : 0;
  const fitCount = Math.floor(perimeter / (textWidth + gap));
  const count = clamp(fitCount, 1, MAX_CHAT_TICKER_REPETITIONS);
  const interval = perimeter / count;
  return Array.from({ length: count }, (_, index) => interval * index);
}

/**
 * The text a chat line runs as in the ticker: `name：text` on one line, read as whoever sees it does,
 * followed by a separator mark, the chat's decorations left out.
 *
 * Whispers, secret rolls, system lines, pseudo-deleted lines and lines with no words give null,
 * meaning they are never shown in the ticker.
 */
export function formatChatTickerMessage(message: ChatTickerMessageLike, read: ReadsLine): string | null {
  if (message.isDirect || message.isSecret || message.isSystem || message.isPseudoDeleted) return null;
  const text = withoutChatDecoration(read(message.text ?? ''))
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  const name = (message.name ?? '').replace(/\s+/g, ' ').trim();
  return `${name ? `${name}：` : ''}${text}　◆`;
}

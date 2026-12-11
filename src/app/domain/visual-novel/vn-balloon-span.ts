import type { ScreenSpan } from '@axe/domain/ui/screen-box';

/**
 * Where across the screen a balloon `width` wide, what its shape reaches to the sides and all, stands
 * over a speaker whose middle is at `centre`: centred over it, and slid along to stay in `room`, as
 * `.vn-balloon` slides it (see `styles/visual-novel.css`). One wider than its room stands at the
 * room's left, as the styles' clamp leaves it.
 */
export function vnBalloonSpan(centre: number, width: number, room: ScreenSpan): ScreenSpan {
  const left = Math.max(room.left, Math.min(centre - width / 2, room.right - width));
  return { left, right: left + width };
}

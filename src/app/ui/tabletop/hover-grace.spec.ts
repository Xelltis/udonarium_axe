import { HOVER_GRACE_MS, HoverGrace } from '@axe/ui/tabletop/hover-grace';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('HoverGrace', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is over the thing from the pointer coming over it until a moment after it leaves', () => {
    const hover = new HoverGrace();
    expect(hover.over()).toBe(false);

    hover.enter();
    expect(hover.over()).toBe(true);

    hover.leave();
    vi.advanceTimersByTime(HOVER_GRACE_MS - 1);
    expect(hover.over()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(hover.over()).toBe(false);
  });

  it('stays over the thing where the pointer comes back within that moment', () => {
    const hover = new HoverGrace();
    hover.enter();
    hover.leave();
    vi.advanceTimersByTime(HOVER_GRACE_MS - 100);
    hover.enter();
    vi.advanceTimersByTime(HOVER_GRACE_MS * 2);

    expect(hover.over()).toBe(true);
  });

  it('waits on nothing once disposed of', () => {
    const hover = new HoverGrace();
    hover.enter();
    hover.leave();
    hover.dispose();

    expect(vi.getTimerCount()).toBe(0);
  });
});

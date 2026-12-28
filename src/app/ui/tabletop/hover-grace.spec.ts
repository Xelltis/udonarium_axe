import { HOVER_GRACE_MS, HoverGrace } from '@axe/ui/tabletop/hover-grace';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('HoverGrace', () => {
  let thing: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    thing = document.body.appendChild(document.createElement('div'));
    thing.append(document.createElement('img'));
  });
  afterEach(() => {
    thing.remove();
    vi.useRealTimers();
  });

  it('is over the thing from the pointer coming over it until a moment after it leaves', () => {
    const hover = new HoverGrace(() => thing);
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
    const hover = new HoverGrace(() => thing);
    hover.enter();
    hover.leave();
    vi.advanceTimersByTime(HOVER_GRACE_MS - 100);
    hover.enter();
    vi.advanceTimersByTime(HOVER_GRACE_MS * 2);

    expect(hover.over()).toBe(true);
  });

  it('takes the pointer to have left once it is over anything else, the thing never being told where it was moved', () => {
    const hover = new HoverGrace(() => thing);
    const over = (one: Element) => one.dispatchEvent(new Event('pointerover', { bubbles: true }));
    hover.enter();
    over(thing.firstElementChild!);
    expect(hover.now()).toBe(true);

    document.body.append(thing);
    over(document.body);
    expect(hover.now()).toBe(false);
    expect(hover.over()).toBe(true);
    vi.advanceTimersByTime(HOVER_GRACE_MS / 2);
    over(document.body);
    vi.advanceTimersByTime(HOVER_GRACE_MS / 2);

    expect(hover.over()).toBe(false);
  });

  it('waits on nothing once disposed of', () => {
    const hover = new HoverGrace(() => thing);
    hover.enter();
    hover.leave();
    hover.dispose();

    expect(vi.getTimerCount()).toBe(0);
  });
});

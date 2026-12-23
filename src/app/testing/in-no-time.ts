/**
 * Does something that waits by the clock on its way, as walking a piece a cell at a time does, with each of its waits
 * let by at once, and answers what it came to.
 *
 * Only the timers set while it goes on are let by. Those set before it go on by the page's own clock.
 */
export async function inNoTime<T>(does: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    let isOver = false;
    const over = () => {
      isOver = true;
    };
    const going = does();
    going.then(over, over);
    while (!isOver) await vi.runAllTimersAsync();
    return await going;
  } finally {
    vi.useRealTimers();
  }
}

import { waitZeroTimeout } from '@axe/core/util/zero-timeout';

/** Something long that may be broken off between any two of its steps, and gone on with. */
export type Slow<T> = Generator<void, T>;

/** How long something goes on before the rest of the app is let in: about half of what there is to a frame. */
const SLICE_MS = 8;

/** Does all of something long at once. */
export function atOnce<T>(work: Slow<T>): T {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** What became of something long done a little at a time, and whether anything else was let in meanwhile. */
export interface Sliced<T> {
  readonly value: T;
  readonly isBroken: boolean;
}

/** Does something long a little at a time, the rest of the app let in between, so that nothing on the screen waits for it. */
export async function inSlices<T>(work: Slow<T>, now: () => number = () => performance.now()): Promise<Sliced<T>> {
  let isBroken = false;
  for (;;) {
    const until = now() + SLICE_MS;
    do {
      const { done, value } = work.next();
      if (done) return { value, isBroken };
    } while (now() < until);
    isBroken = true;
    await waitZeroTimeout();
  }
}

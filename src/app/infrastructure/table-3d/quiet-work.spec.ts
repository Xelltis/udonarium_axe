import { QuietWork } from '@axe/infrastructure/table-3d/quiet-work';

/** Quiet moments that come when a spec says so. */
function quietMoments(): {
  readonly quietly: (work: () => void) => void;
  come(): Promise<void>;
  readonly asked: number;
} {
  const waiting: (() => void)[] = [];
  return {
    quietly: (work) => void waiting.push(work),
    async come() {
      waiting.shift()?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    get asked() {
      return waiting.length;
    },
  };
}

describe('QuietWork', () => {
  it('does nothing until it is let begin, then one piece after another, each at a quiet moment of its own', async () => {
    const moments = quietMoments();
    const work = new QuietWork(moments.quietly);
    const done: string[] = [];
    let finish: () => void = () => undefined;
    work.add(() => new Promise<void>((resolve) => (finish = resolve)).then(() => done.push('first')));
    work.add(() => done.push('second'));
    expect(moments.asked).toBe(0);

    work.begin();
    work.begin();
    expect(moments.asked).toBe(1);
    await moments.come();
    expect([moments.asked, done]).toEqual([0, []]);

    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([moments.asked, done]).toEqual([1, ['first']]);
    await moments.come();
    expect(done).toEqual(['first', 'second']);

    work.add(() => done.push('third'));
    await moments.come();
    expect(done).toEqual(['first', 'second', 'third']);
  });

  it('goes on after a piece that fails, and drops what still waits once it is let go of', async () => {
    const moments = quietMoments();
    const work = new QuietWork(moments.quietly);
    const done: string[] = [];
    work.begin();
    work.add(() => Promise.reject(new Error('refused')));
    work.add(() => done.push('after'));
    work.add(() => done.push('never'));

    await moments.come();
    await moments.come();
    expect(done).toEqual(['after']);
    work.dispose();
    await moments.come();
    expect(done).toEqual(['after']);
  });
});

import { HandDrawnTurn } from '@axe/application/ui/hand-drawn-turn';

describe('HandDrawnTurn', () => {
  let frames: Map<number, FrameRequestCallback>;
  let now: number;
  let gone: number[];
  let isGliding: boolean;
  let turn: HandDrawnTurn;

  /** Goes on to the next picture: every frame asked for by now is run. */
  function nextPicture(): void {
    now += 1000 / 60;
    const asked = [...frames.values()];
    frames.clear();
    for (const run of asked) run(now);
  }

  beforeEach(() => {
    [frames, now, gone, isGliding] = [new Map(), 1000, [], true];
    let id = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => (frames.set(++id, run), id));
    vi.stubGlobal('cancelAnimationFrame', (asked: number) => frames.delete(asked));
    turn = new HandDrawnTurn(
      ({ across }) => gone.push(across),
      () => isGliding
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('goes on once to a picture, however often the hand is heard in one, until it is all of the way there', () => {
    for (let picture = 0; picture < 5; picture++) {
      for (let heard = 0; heard < 8; heard++) turn.heard({ across: 1, down: 0 });
      expect(gone).toHaveLength(picture);
      nextPicture();
    }
    while (frames.size > 0) nextPicture();

    expect(gone.length).toBeGreaterThan(8);
    expect(gone.reduce((sum, by) => sum + by, 0)).toBeCloseTo(40, 6);
  });

  it('is there with the next picture where a view may not glide', () => {
    isGliding = false;
    turn.heard({ across: 40, down: 0 });
    nextPicture();

    expect(gone).toEqual([40]);
    expect(frames.size).toBe(0);
  });

  it('goes no further once it is stopped, and goes after the hand afresh the next time', () => {
    turn.heard({ across: 40, down: 0 });
    nextPicture();
    turn.stop();
    nextPicture();
    expect(gone).toHaveLength(1);

    now += 5000;
    turn.heard({ across: 40, down: 0 });
    nextPicture();
    expect(gone[1]).toBeCloseTo(gone[0], 6);
  });

  it('may be stopped by what it has go on', () => {
    turn = new HandDrawnTurn(
      () => turn.stop(),
      () => true
    );
    turn.heard({ across: 40, down: 0 });
    nextPicture();

    expect(frames.size).toBe(0);
  });
});

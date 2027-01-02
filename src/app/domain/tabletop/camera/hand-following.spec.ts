import { HandFollowing } from '@axe/domain/tabletop/camera/hand-following';

/** What each picture goes on by after a hand that goes across at a pace in pixels a second and is heard in whole ones. */
function shownBy(pace: number, pictures: number, seconds: number): number[] {
  const following = new HandFollowing();
  let heard = 0;
  return Array.from({ length: pictures * seconds }, (_, at) => {
    const now = Math.round((pace * (at + 1)) / pictures);
    following.heard({ across: now - heard, down: 0 });
    heard = now;
    return following.goOn(1000 / pictures).across;
  });
}

describe('HandFollowing', () => {
  it.each([
    [60, 20],
    [60, 40],
    [60, 160],
    [60, 600],
    [144, 40],
    [144, 160],
    [144, 600],
  ])('goes on evenly at %i pictures a second after a hand that goes %i pixels in one', (pictures, pace) => {
    const steady = shownBy(pace, pictures, 3).slice(pictures);
    const even = pace / pictures;
    expect(Math.max(...steady.map((by) => Math.abs(by - even) / even))).toBeLessThan(0.12);
  });

  it('comes to where the hand stopped, all of the way and never past it either way, and is at rest soon', () => {
    const following = new HandFollowing();
    following.heard({ across: 240, down: -90 });
    const gone = { across: 0, down: 0 };
    let took = 0;
    while (!following.isAtRest) {
      const { across, down } = following.goOn(1000 / 60);
      [gone.across, gone.down] = [gone.across + across, gone.down + down];
      took += 1000 / 60;
      expect(gone.across).toBeLessThan(240.01);
      expect(gone.down).toBeGreaterThan(-90.01);
      expect(took).toBeLessThan(700);
    }
    expect([gone.across, gone.down]).toEqual([expect.closeTo(240, 6), expect.closeTo(-90, 6)]);
  });

  it('makes up for no more than a moment after the page stood still', () => {
    const after = (ms: number) => {
      const following = new HandFollowing();
      following.heard({ across: 100, down: 0 });
      return following.goOn(ms).across;
    };
    expect(after(5000)).toBe(after(50));
    expect(after(5000)).toBeLessThan(60);
  });

  it('tells all that is still to come at once, or lets go of it', () => {
    const following = new HandFollowing();
    following.heard({ across: 30, down: 12 });
    expect([following.finish(), following.isAtRest]).toEqual([{ across: 30, down: 12 }, true]);
    following.heard({ across: 30, down: 12 });
    following.forget();
    expect([following.goOn(16), following.isAtRest]).toEqual([{ across: 0, down: 0 }, true]);
  });
});

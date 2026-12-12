import type { MinigameView } from '@axe/infrastructure/minigame-3d/minigame-motion';
import {
  BOARD_REGION,
  boardView,
  COVER_ASIDE,
  COVER_RESTING,
  coverInReveal,
  coverInShake,
  coverOnDish,
  coverStill,
  dieInShake,
  dieLightAt,
  dishInShake,
  NEAR_VIEW,
  PANEL_VIEW,
  REVEAL_CUES,
  REVEAL_MS,
  SHAKE_CUES,
  SHAKE_MS,
  SLAM_AT,
  SLIDE_MS,
  stackSpot,
  stakeSliding,
  TRIPLE_AT,
  tripleAt,
  viewInReveal,
  viewInShake,
} from '@axe/infrastructure/sicbo-3d/sicbo-motion';

const FLOOR = 0.05;

function expectView(view: MinigameView, like: MinigameView): void {
  [...view.at, ...view.look, view.fov].forEach((value, i) =>
    expect(value).toBeCloseTo([...like.at, ...like.look, like.fov][i], 6)
  );
}

describe('how the sic bo table moves', () => {
  it('swings the cover over the dish and down onto it before the dish is lifted', () => {
    expect(coverInShake(0, FLOOR)).toEqual(COVER_RESTING);
    expect(coverInShake(500, FLOOR)).toEqual(coverOnDish(FLOOR));
    expect(dishInShake(300).y).toBe(0);
    expect(dishInShake(800).y).toBeGreaterThan(0.8);
  });

  it('slams the dish back down where it stood by the end of the shake', () => {
    expect(dishInShake(SLAM_AT).y).toBeCloseTo(0, 5);
    const end = dishInShake(SHAKE_MS);
    expect(Math.abs(end.y)).toBeLessThan(0.01);
    expect(end.x).toBe(0);
  });

  it('shows the dice tossed up only until the cover is down', () => {
    expect(dieInShake(100, 0, FLOOR)?.y).toBeGreaterThan(FLOOR);
    expect(dieInShake(450, 0, FLOOR)).toBeNull();
  });

  it('tells its moments in order, each within what is played', () => {
    for (const [cues, length] of [
      [SHAKE_CUES, SHAKE_MS],
      [REVEAL_CUES, REVEAL_MS],
    ] as const) {
      const times = cues.map((cue) => cue.at);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(Math.max(...times)).toBeLessThan(length);
    }
    expect(TRIPLE_AT).toBeLessThan(REVEAL_MS);
  });

  it('lifts the cover off the dish and lays it aside by the end of the reveal', () => {
    expect(coverInReveal(0, FLOOR)).toEqual(coverOnDish(FLOOR));
    expect(coverInReveal(400, FLOOR).y).toBeGreaterThan(0.3);
    expect(coverInReveal(REVEAL_MS, FLOOR)).toEqual(COVER_ASIDE);
    expect(coverStill('shown', FLOOR)).toEqual(COVER_ASIDE);
    expect(coverStill('open', FLOOR)).toEqual(coverOnDish(FLOOR));
    expect(coverStill('idle', FLOOR)).toEqual(COVER_RESTING);
  });

  it('closes in on the dish and stands back over the layout once it lights', () => {
    expectView(viewInReveal(0), PANEL_VIEW);
    expectView(viewInReveal(1200), NEAR_VIEW);
    expectView(viewInReveal(REVEAL_MS), PANEL_VIEW);
  });

  it('rests enlarged in the view over the layout and the dish, and plays the shake and the reveal back to it', () => {
    const rest = boardView(1.64);
    expect(rest.look[2]).toBeCloseTo((BOARD_REGION.z0 + BOARD_REGION.z1) / 2, 6);
    expect(rest.at[1]).toBeGreaterThan(rest.at[2] - rest.look[2]);
    expectView(viewInReveal(0, rest), rest);
    expectView(viewInReveal(1200, rest), NEAR_VIEW);
    expectView(viewInReveal(REVEAL_MS, rest), rest);
    expectView(viewInShake(SHAKE_MS, NEAR_VIEW, rest), rest);
  });

  it('lights each die one after another, keeping a glow once the throw is shown', () => {
    expect(dieLightAt(700, 0)).toBe(0);
    expect(dieLightAt(830, 0)).toBeGreaterThan(0.9);
    expect(dieLightAt(830, 1)).toBe(0);
    expect(dieLightAt(REVEAL_MS, 2)).toBeCloseTo(0.35);
    expect(dieLightAt(null, 0)).toBeCloseTo(0.35);
  });

  it('sends out a triple’s golden rings only for a while after its stamp', () => {
    expect(tripleAt(TRIPLE_AT - 1)).toBeNull();
    expect(tripleAt(TRIPLE_AT + 100)?.flash).toBeGreaterThan(0);
    expect(tripleAt(TRIPLE_AT + 1000)).toBeNull();
  });

  it('stands a spot’s stacks apart, and slides a bet in from the seats’ edge to its stack', () => {
    const first = stackSpot('big', 0);
    const second = stackSpot('big', 1);
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(0.05);
    expect(stakeSliding(0, first).z).toBeGreaterThan(first.z);
    expect(stakeSliding(SLIDE_MS, first).z).toBeCloseTo(first.z);
  });
});

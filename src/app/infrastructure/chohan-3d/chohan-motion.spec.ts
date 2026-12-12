import {
  cameraJolt,
  CLOTH_HALF,
  CUP_DOWN,
  cupAside,
  cupInReveal,
  cupInShake,
  cupResting,
  diceToLay,
  dieInShake,
  MAT_REGION,
  matView,
  NEAR_VIEW,
  PANEL_VIEW,
  REVEAL_CUES,
  REVEAL_MS,
  SHAKE_CUES,
  SHAKE_MS,
  sideAt,
  SLAM_AT,
  SLIDE_MS,
  stakeSliding,
  stakeSpot,
  STAMP_AT,
  stampAt,
  viewInReveal,
  viewInShake,
} from '@axe/infrastructure/chohan-3d/chohan-motion';
import { chipsFor } from '@axe/infrastructure/minigame-3d/minigame-motion';

const HEIGHT = 0.885;
const RADIUS = 0.6;

describe('how the chō-han table moves', () => {
  it('takes the cup from upright by the dealer to down on the cloth, landing at the slam', () => {
    expect(cupInShake(0, HEIGHT)).toEqual(cupResting(HEIGHT));
    expect(cupInShake(SLAM_AT, HEIGHT).y).toBeCloseTo(0, 6);
    expect(cupInShake(SLAM_AT - 60, HEIGHT).y).toBeGreaterThan(0.2);
    const end = cupInShake(SHAKE_MS, HEIGHT);
    expect([end.x, end.z, end.rx]).toEqual([CUP_DOWN.x, CUP_DOWN.z, CUP_DOWN.rx]);
    expect(end.y).toBeLessThan(0.01);
  });

  it('tosses the dice into the cup at the start of the shake and keeps them out of sight after', () => {
    const start = dieInShake(0, 0, HEIGHT)!;
    expect(start.y).toBeCloseTo(0.17, 6);
    expect(dieInShake(200, 1, HEIGHT)!.y).toBeGreaterThan(0.5);
    expect(dieInShake(400, 0, HEIGHT)).toBeNull();
  });

  it('jolts the camera only in the moments after the slam', () => {
    expect(cameraJolt(SLAM_AT - 1)).toEqual({ dx: 0, dy: 0 });
    expect(Math.abs(cameraJolt(SLAM_AT + 60).dy)).toBeGreaterThan(0.01);
    expect(cameraJolt(SLAM_AT + 1000)).toEqual({ dx: 0, dy: 0 });
  });

  it('lifts the cup off the throw and lays it aside on the cloth, closing in on the dice', () => {
    expect(cupInReveal(0, RADIUS)).toEqual(CUP_DOWN);
    expect(cupInReveal(500, RADIUS).y).toBeGreaterThan(0.5);
    const aside = cupInReveal(REVEAL_MS, RADIUS);
    expect(aside).toEqual(cupAside(RADIUS));
    expect(Math.abs(aside.x) + RADIUS).toBeLessThanOrEqual(CLOTH_HALF.x);
    expect(viewInReveal(0)).toEqual(PANEL_VIEW);
    expect(viewInReveal(REVEAL_MS)).toEqual(NEAR_VIEW);
  });

  it('drops the stamp large at its moment and settles it at its own size', () => {
    expect(stampAt(STAMP_AT - 1)).toBeNull();
    expect(stampAt(STAMP_AT)!.scale).toBeCloseTo(2.4, 6);
    expect(stampAt(STAMP_AT + 900)!.scale).toBeCloseTo(1, 2);
    expect(stampAt(STAMP_AT + 900)!.opacity).toBe(1);
  });

  it('stands each side’s stacks on its own half of the cloth, apart from each other', () => {
    const spots = (side: 'cho' | 'han') => Array.from({ length: 9 }, (_, i) => stakeSpot(side, i));
    for (const spot of spots('cho')) {
      expect(spot.x).toBeLessThan(-0.5);
      expect(Math.abs(spot.x)).toBeLessThan(CLOTH_HALF.x - 0.1);
      expect(Math.abs(spot.z)).toBeLessThan(CLOTH_HALF.z - 0.1);
    }
    for (const spot of spots('han')) expect(spot.x).toBeGreaterThan(0.5);
    expect(new Set(spots('cho').map((s) => `${s.x},${s.z}`)).size).toBe(9);
  });

  it('slides a bet in from the seats’ edge of the cloth to its stack', () => {
    const spot = stakeSpot('han', 0);
    expect(stakeSliding(0, spot).z).toBeGreaterThan(CLOTH_HALF.z);
    expect(stakeSliding(SLIDE_MS, spot)).toEqual({ x: spot.x, y: expect.closeTo(0, 6), z: spot.z });
  });

  it('stacks more chips for a larger bet, from one to a dozen', () => {
    expect(chipsFor(1)).toBe(1);
    expect(chipsFor(100)).toBeLessThan(chipsFor(1000));
    expect(chipsFor(10 ** 12)).toBe(12);
  });

  it('lays the throw shown, the throw before while no round is open, and nothing under the cup', () => {
    expect(diceToLay('shown', [1, 2], [3, 4])).toEqual([1, 2]);
    expect(diceToLay('idle', null, [3, 4])).toEqual([3, 4]);
    expect(diceToLay('open', null, [3, 4])).toBeNull();
  });

  it('tells the slam as the cup lands and the stamp as it drops, each moment within what it plays in', () => {
    expect(SHAKE_CUES.find((cue) => cue.kind === 'slam')?.at).toBe(SLAM_AT);
    expect(REVEAL_CUES.find((cue) => cue.kind === 'stamp')?.at).toBe(STAMP_AT);
    for (const cue of SHAKE_CUES) expect(cue.at).toBeLessThan(SHAKE_MS);
    for (const cue of REVEAL_CUES) expect(cue.at).toBeLessThan(REVEAL_MS);
  });

  it('tells the side a point on the cloth lies on, chō on the left and han on the right, and none off it', () => {
    expect(sideAt(-1, 0.3)).toBe('cho');
    expect(sideAt(1, -0.3)).toBe('han');
    expect(sideAt(-CLOTH_HALF.x - 0.05, 0)).toBeNull();
    expect(sideAt(0.5, CLOTH_HALF.z + 0.05)).toBeNull();
  });

  it('rests enlarged in the view over the whole cloth, and plays the reveal from it and the shake back to it', () => {
    const rest = matView(0.97);
    expect(rest.look[2]).toBeCloseTo((MAT_REGION.z0 + MAT_REGION.z1) / 2, 6);
    expect(viewInReveal(0, rest)).toEqual(rest);
    expect(viewInReveal(REVEAL_MS, rest)).toEqual(NEAR_VIEW);
    expect(viewInShake(SHAKE_MS, NEAR_VIEW, rest)).toEqual(rest);
  });
});

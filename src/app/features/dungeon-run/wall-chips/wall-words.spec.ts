import type { WallChoices, WallDrawn } from '@axe/domain/rules5e/wall-hand';
import { wallSaidOf, type WallTold } from '@axe/features/dungeon-run/wall-chips/wall-words';

const STRAIGHT: WallChoices = {
  sides: [],
  isGate: false,
  lies: false,
  slopes: false,
  hangs: false,
  highest: 0,
  spares: false,
  isRound: false,
  turns: false,
};
const DRAWN: WallDrawn = {
  laid: { points: [1, 3] },
  cells: [1, 2, 3],
  band: [],
  left: 45,
  isOfPanels: false,
  isSpent: false,
  pushed: [],
  lifted: [],
  caught: [],
  isReady: true,
};

/** What is told of a wall, by the keys it is told with. */
function saidOf(told: Partial<{ [name in keyof WallTold]: ReturnType<WallTold[name]> }>) {
  const now = {
    stage: 'draw',
    choices: STRAIGHT,
    drawn: DRAWN,
    refusal: null,
    pushing: null,
    caught: null,
    pressed: 1,
    ...told,
  };
  const walls = Object.fromEntries(Object.entries(now).map(([name, value]) => [name, () => value]));
  return wallSaidOf(
    walls as unknown as WallTold,
    (who) => `<${who}>`,
    (key, params) => [key, ...Object.values(params ?? {}).filter((one) => one !== '<>')].join(' ')
  );
}

describe('wallSaidOf', () => {
  it('says nothing where no wall is laid', () => {
    expect(saidOf({ stage: null })).toBeNull();
    expect(saidOf({ choices: null })).toBeNull();
  });

  it('says what to press next, by the shape of it and how far it has come', () => {
    const round = { ...STRAIGHT, isRound: true };
    const bent = { ...STRAIGHT, turns: true };
    const hints = [
      saidOf({ stage: 'start', drawn: null }),
      saidOf({ stage: 'start', drawn: null, choices: round }),
      saidOf({ choices: round }),
      saidOf({}),
      saidOf({ choices: bent }),
      saidOf({ choices: bent, pressed: 2 }),
      saidOf({ stage: 'push', pushing: { who: 'foe', offers: [5, 7], to: 5 } }),
      saidOf({ stage: 'spare' }),
    ].map((said) => said?.hint);
    expect(hints).toEqual([
      'wall.start',
      'wall.middle',
      'wall.rim',
      'wall.end',
      'wall.on',
      'wall.corner',
      'wall.whither <foe>',
      'wall.sparing',
    ]);
  });

  it('says how much of it is left in feet or in panels, and how far across a round one is', () => {
    const sizes = [
      saidOf({ drawn: null }),
      saidOf({}),
      saidOf({ drawn: { ...DRAWN, isOfPanels: true, left: 7 } }),
      saidOf({ drawn: { ...DRAWN, across: 20 } }),
    ].map((said) => said?.size);
    expect(sizes).toEqual(['', 'wall.left 45', 'wall.leftPanels 7', 'wall.across 20']);
  });

  it('says why it stops short, and of one point alone not that it is no wall yet', () => {
    expect(saidOf({ drawn: { ...DRAWN, stop: 'ground' } })?.stop).toBe('wall.stops.ground');
    expect(saidOf({ drawn: { ...DRAWN, stop: 'bent' } })?.stop).toBe('');
    expect(saidOf({ drawn: { ...DRAWN, stop: 'bent' }, pressed: 2 })?.stop).toBe('wall.stops.bent');
    expect(saidOf({ stage: 'start', drawn: null, refusal: 'far' })?.stop).toBe('wall.stops.far');
  });

  it('says whom it harms, and that a friend is among them', () => {
    expect(saidOf({ caught: { foes: 2, friends: 0 } })).toMatchObject({ caught: 'caughtFoes 2 0', isOfFriends: false });
    expect(saidOf({ caught: { foes: 2, friends: 1 } })).toMatchObject({ caught: 'caught 2 1', isOfFriends: true });
  });
});

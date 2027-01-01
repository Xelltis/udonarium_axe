import {
  goesOnOver,
  isFrontDoorOf,
  isPieredDoor,
  standsAlone,
  WALL_LOOKS,
  WALL_LOOKS_SEEN_THROUGH,
  wallLookOf,
} from '@axe/domain/tabletop/wall-look';

describe('wallLookOf()', () => {
  it('reads each look it knows, and the plain wall for an empty or an unknown one', () => {
    for (const look of WALL_LOOKS) expect(wallLookOf(look)).toBe(look);
    for (const other of ['', 'lattice', undefined, null, 3]) expect(wallLookOf(other)).toBe('');
  });

  it('sees through every look but a whole pier, a door dressed as its wall, the panels between two rooms and the shutters of a shop', () => {
    expect(WALL_LOOKS.filter((look) => !WALL_LOOKS_SEEN_THROUGH.includes(look))).toEqual([
      'pier',
      'secret',
      'panel',
      'shut',
    ]);
  });

  it('has the front of a shop go on from a counter to one shut, and over the doors made for it, each for its own', () => {
    expect([goesOnOver('stall', 'shut'), goesOnOver('stall', 'stall'), goesOnOver('window', 'window')]).toEqual([
      true,
      true,
      true,
    ]);
    expect([goesOnOver('stall', 'window'), goesOnOver('stall', ''), goesOnOver('', '')]).toEqual([false, false, false]);
    expect([isFrontDoorOf('door_shop', 'shut'), isFrontDoorOf('door_auto', 'window')]).toEqual([true, true]);
    expect([isFrontDoorOf('door_shop', 'window'), isFrontDoorOf('door_wood', 'stall')]).toEqual([false, false]);
    expect([isPieredDoor('door_shop'), isPieredDoor('door_auto'), isPieredDoor('door_wood')]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('stands a pier alone, whole or broken off, and nothing else', () => {
    expect(WALL_LOOKS.filter(standsAlone)).toEqual(['pier', 'stump']);
    expect([standsAlone(''), standsAlone(null), standsAlone(undefined)]).toEqual([false, false, false]);
  });
});

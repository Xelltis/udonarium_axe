import {
  crackOutline,
  foePlaces,
  heroPlaces,
  letterSize,
  lightShards,
} from '@axe/features/dungeon-run/fight-call/fight-call-look';

describe('what the start of a fight is drawn with', () => {
  it('stands the party on their own half, whoever goes ahead nearest the foes and over the others', () => {
    const four = heroPlaces(4);
    expect(four.map(({ left }) => left)).toEqual([32, 23, 14, 5]);
    expect(four.map(({ layer }) => layer)).toEqual([4, 3, 2, 1]);
    const eight = heroPlaces(8);
    expect(eight[0].left).toBe(32);
    expect(eight[7].left).toBeCloseTo(5);
    expect(heroPlaces(1)).toEqual([{ left: 20, height: 104, layer: 1 }]);
    expect(heroPlaces(0)).toEqual([]);
  });

  it('puts the mightiest foe in front, then one of every kind, then more of them while there is room', () => {
    expect(foePlaces([1, 3, 1]).map(({ kind }) => kind)).toEqual([0, 1, 2, 1, 1]);
    const [leader, ...others] = foePlaces([20]);
    expect(others).toHaveLength(6);
    for (const { height, layer } of others) {
      expect(height).toBeLessThan(leader.height);
      expect(layer).toBeLessThan(leader.layer);
    }
    expect(foePlaces([])).toEqual([]);
  });

  it('throws the same splinters every time, each of them away from the middle', () => {
    const shards = lightShards();
    expect(lightShards()).toEqual(shards);
    for (const { x, y, shape } of shards) {
      expect(Math.hypot(x, y / 0.8)).toBeGreaterThanOrEqual(29.9);
      expect(shape).toMatch(/^polygon\((-?[\d.]+% \d+%,){3}-?[\d.]+% \d+%\)$/);
    }
  });

  it('cracks from past the top to the foot along the middle, and back', () => {
    const corners = crackOutline()
      .split(' ')
      .map((corner) => corner.split(',').map(Number));
    expect(corners.length % 2).toBe(0);
    for (const [x] of corners) expect(Math.abs(x - 50)).toBeLessThan(3);
    expect(corners[0]).toEqual([expect.any(Number), -4]);
    expect(Math.max(...corners.map(([, y]) => y))).toBeGreaterThan(90);
  });

  it('makes the letters of a longer line smaller where the table is narrow, by how broad each of them is', () => {
    expect(letterSize('戦闘開始')).toBe('min(22cqh, 20.9cqw)');
    expect(letterSize('Battle!')).toBe('min(22cqh, 17.3cqw)');
    expect(letterSize('전투 시작')).toBe('min(22cqh, 19.1cqw)');
    expect(letterSize('')).toBe('min(22cqh, 87.0cqw)');
  });
});

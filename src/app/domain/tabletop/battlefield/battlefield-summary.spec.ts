import { planBattlefield } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import { BATTLEFIELD_COMPOSITIONS } from '@axe/domain/tabletop/battlefield/battlefield-request';
import {
  battlefieldNumbers,
  type BattlefieldSummaryLabels,
  buildBattlefieldSummary,
} from '@axe/domain/tabletop/battlefield/battlefield-summary';

describe('battlefieldNumbers', () => {
  it('shares the whole board out among its grounds, the most of them first', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.coast, size: 40, seed: 5 });
    const { shares, width, height } = battlefieldNumbers(plan);

    expect(shares.reduce((total, { cells }) => total + cells, 0)).toBe(width * height);
    expect(shares.reduce((total, { share }) => total + share, 0)).toBeCloseTo(1);
    expect(shares.map(({ cells }) => cells)).toEqual(shares.map(({ cells }) => cells).sort((a, b) => b - a));
    expect(shares.map(({ ground }) => ground)).toEqual(expect.arrayContaining(['sea', 'sand', 'forest', 'house']));
  });

  it('counts the houses, the bridges and the cells each side comes up on', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.river, size: 40, seed: 5 });
    const { houses, bridges, piers, zoneCells } = battlefieldNumbers(plan);

    expect(houses).toBe(plan.towns[0].buildings.length);
    expect(bridges).toBeGreaterThanOrEqual(2);
    expect(piers).toBe(0);
    expect(zoneCells).toEqual({ ally: 12, enemy: 12 });
  });

  it('counts what stands in a square as the square', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.town, size: 40, seed: 5 });
    const grounds = battlefieldNumbers(plan).shares.map(({ ground }) => ground);

    expect(grounds).toEqual(expect.arrayContaining(['street', 'house', 'plaza']));
    expect(grounds).not.toContain('fixture');
  });

  it('counts the gate of a fort as a gate rather than as its yard', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.fort, size: 40, seed: 5 });

    expect(battlefieldNumbers(plan).shares.map(({ ground }) => ground)).toEqual(
      expect.arrayContaining(['court', 'gate', 'rampart'])
    );
  });
});

describe('buildBattlefieldSummary', () => {
  const labels: BattlefieldSummaryLabels = {
    seed: 'seed',
    ground: 'ground',
    houses: 'houses',
    bridges: 'bridges',
    piers: 'piers',
    zones: 'zones',
    cells: (count) => `${count} cells`,
    groundName: (ground) => ground,
    sideName: (side) => side,
  };

  it('tells the seed and size, the grounds with the most first, what is built and where the sides come up', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.river, size: 40, seed: 5 });
    const [head, ground, built, zones, ...rest] = buildBattlefieldSummary(plan, 'River town', labels).split('\n');
    const { shares, houses, bridges } = battlefieldNumbers(plan);

    expect(head).toBe('River town / seed 5 / 40x30');
    expect(ground.startsWith(`ground: ${shares[0].ground} ${Math.round(shares[0].share * 100)}%`)).toBe(true);
    expect(ground).not.toMatch(/ 0%/);
    expect(built).toBe(`houses ${houses} / bridges ${bridges}`);
    const [ally, enemy] = plan.zones.map(({ rect: { x, y, w, h } }) => `(${x}, ${y})-(${x + w - 1}, ${y + h - 1})`);
    expect(zones).toBe(`zones: ally 12 cells ${ally} / enemy 12 cells ${enemy}`);
    expect(rest).toEqual([]);
  });

  it('tells of piers only where there are any', () => {
    const plan = planBattlefield({ makeup: BATTLEFIELD_COMPOSITIONS.port, size: 40, seed: 5 });
    const { piers } = battlefieldNumbers(plan);

    expect(piers).toBeGreaterThan(0);
    expect(buildBattlefieldSummary(plan, 'Port', labels)).toContain(`piers ${piers}`);
  });
});

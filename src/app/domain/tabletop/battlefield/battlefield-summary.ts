import { type BattlefieldGroundName, groundNameOf } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import { BATTLEFIELD_GROUND_IDS, type BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import type { BattlefieldPlan } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import type { BattlefieldSide } from '@axe/domain/tabletop/battlefield/battlefield-sites';

/** How much of a board a kind of ground takes. */
export interface BattlefieldShare {
  readonly ground: BattlefieldGroundId;
  readonly cells: number;
  /** Its part of the whole board, from none of it to 1. */
  readonly share: number;
}

/** What a master reads a battlefield by at a glance, in numbers for a panel to put into words. */
export interface BattlefieldNumbers {
  readonly width: number;
  readonly height: number;
  /** Every kind of ground there is any of, the one there is most of first. */
  readonly shares: readonly BattlefieldShare[];
  /** Every building of its towns: houses, shops, inns and churches. */
  readonly houses: number;
  readonly bridges: number;
  readonly piers: number;
  /** How many cells each side has to come up on. */
  readonly zoneCells: Readonly<Record<BattlefieldSide, number>>;
}

/**
 * What each kind of ground is counted as, and shown as on a plan of the board: what stands in a square as
 * the square.
 */
export const BATTLEFIELD_COUNTED_AS: Readonly<Partial<Record<BattlefieldGroundId, BattlefieldGroundId>>> = {
  fixture: 'plaza',
};

/**
 * Counts a battlefield up: what share of it each kind of ground takes, its houses and bridges, and
 * where the sides come up.
 */
export function battlefieldNumbers(plan: BattlefieldPlan): BattlefieldNumbers {
  const cells = new Map<BattlefieldGroundId, number>();
  for (const number of plan.ground) {
    const ground = BATTLEFIELD_GROUND_IDS[number];
    const counted = BATTLEFIELD_COUNTED_AS[ground] ?? ground;
    cells.set(counted, (cells.get(counted) ?? 0) + 1);
  }
  const zoneCells = { ally: 0, enemy: 0 };
  for (const { side, rect } of plan.zones) zoneCells[side] = rect.w * rect.h;
  const crossed = (kind: 'bridge' | 'pier') => plan.crossings.filter((crossing) => crossing.kind === kind).length;
  return {
    width: plan.width,
    height: plan.height,
    shares: [...cells]
      .map(([ground, count]) => ({ ground, cells: count, share: count / plan.ground.length }))
      .sort((left, right) => right.cells - left.cells),
    houses: plan.towns.reduce((total, town) => total + town.buildings.length, 0),
    bridges: crossed('bridge'),
    piers: crossed('pier'),
    zoneCells,
  };
}

export interface BattlefieldSummaryLabels {
  seed: string;
  ground: string;
  houses: string;
  bridges: string;
  piers: string;
  zones: string;
  /** What a side comes up on is counted in, told of so many cells. */
  cells(count: number): string;
  groundName(ground: BattlefieldGroundName): string;
  sideName(side: BattlefieldSide): string;
}

/**
 * What the master needs to read a battlefield at a glance: what it is made of, the most of it first,
 * what is built on it, and where each side comes up, shown on its ground or not.
 */
export function buildBattlefieldSummary(plan: BattlefieldPlan, name: string, labels: BattlefieldSummaryLabels): string {
  const { width, height, shares, houses, bridges, piers, zoneCells } = battlefieldNumbers(plan);
  const { climate } = plan.request.makeup;
  const ground = shares
    .map(({ ground: id, share }) => ({ id, percent: Math.round(share * 100) }))
    .filter(({ percent }) => percent > 0)
    .map(({ id, percent }) => `${labels.groundName(groundNameOf(id, climate))} ${percent}%`);
  const built = [`${labels.houses} ${houses}`, `${labels.bridges} ${bridges}`];
  if (piers > 0) built.push(`${labels.piers} ${piers}`);
  const zones = plan.zones.map(({ side, rect: { x, y, w, h } }) => {
    const corners = `(${x}, ${y})-(${x + w - 1}, ${y + h - 1})`;
    return `${labels.sideName(side)} ${labels.cells(zoneCells[side])} ${corners}`;
  });
  return [
    `${name} / ${labels.seed} ${plan.request.seed} / ${width}x${height}`,
    `${labels.ground}: ${ground.join(' / ')}`,
    built.join(' / '),
    ...(zones.length > 0 ? [`${labels.zones}: ${zones.join(' / ')}`] : []),
  ].join('\n');
}

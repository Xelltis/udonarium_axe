import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { BattlefieldPlan } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import { buildBattlefieldSummary } from '@axe/domain/tabletop/battlefield/battlefield-summary';

/**
 * The text summary handed over with a generated battlefield, built from its plan with labels in the
 * reader's language.
 */
export function describeBattlefield(plan: BattlefieldPlan, name: string, t: TranslateFn): string {
  const key = 'feature.tabletop.dungeonGenerator';
  return buildBattlefieldSummary(plan, name, {
    seed: t(`${key}.summary.seed`),
    ground: t(`${key}.summary.ground`),
    houses: t(`${key}.battlefield.houses`),
    bridges: t(`${key}.battlefield.bridges`),
    piers: t(`${key}.battlefield.piers`),
    zones: t(`${key}.battlefield.zones`),
    cells: (count) => t(`${key}.battlefield.cells`, { count }),
    groundName: (ground) => t(`${key}.battlefield.ground.${ground}`),
    sideName: (side) => t(`${key}.battlefield.side.${side}`),
  });
}

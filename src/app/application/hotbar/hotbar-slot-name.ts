import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { getRangeMenuItems } from '@axe/application/tabletop/tabletop-action-helpers';
import { decodeRangeShapeField } from '@axe/domain/data/range-shape-field';
import { hotbarSlotFormula } from '@axe/domain/hotbar/hotbar-appearance';
import type { HotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import type { HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';

/** What a slot does, as its name and what is said beside it are read from. */
export interface HotbarSlotDeed {
  readonly kind: HotbarSlotKind;
  readonly argument: string;
  readonly label: string;
  readonly payload: HotbarPayload;
}

/**
 * What a slot is called by what it does, for one whose value names nothing to read, as one that moves the
 * order of turns on: the shape of its range, the panel it opens, the turn it gives. Empty for a kind that
 * is called by what it holds, as a line to say or a sound.
 */
export function hotbarDeedName({ kind, argument, payload }: HotbarSlotDeed, t: TranslateFn): string {
  switch (kind) {
    case 'range':
      return (payload.kind === 'range' && payload.name.trim()) || rangeShapeName(argument, t);
    case 'panel':
      return payload.kind === 'panel' ? t(`feature.hotbar.panelName.${payload.panel}`) : '';
    case 'turn':
      return t(`feature.hotbar.deed.turn.${payload.kind === 'turn' ? payload.action : 'next'}`);
    case 'focus':
    case 'firstPerson':
    case 'diceDeploy':
    case 'diceRoll':
    case 'appearance':
    case 'group':
      return t(`feature.hotbar.deed.${kind}`);
    default:
      return '';
  }
}

/** What is said of a slot beside its name: what its line rolls or does, or else what sort of thing it is. */
export function hotbarDeedNote(deed: HotbarSlotDeed, t: TranslateFn): string {
  const { kind, payload } = deed;
  if (kind === 'chat') return hotbarSlotFormula(deed.argument, deed.label);
  if (payload.kind === 'group') return t('feature.hotbar.note.group', { count: payload.steps.length });
  return t(`feature.hotbar.note.${kind}`);
}

function rangeShapeName(argument: string, t: TranslateFn): string {
  const custom = decodeRangeShapeField(argument)?.name.trim();
  if (custom) return custom;
  const shape = getRangeMenuItems().find((item) => item.typeName === argument.trim());
  return t(shape?.menuName ?? 'feature.hotbar.note.range');
}

import { TranslateFn } from '@axe/application/i18n/translate.token';
import {
  ContextMenuAction,
  ContextMenuRadialGroup,
  ContextMenuSeparator,
} from '@axe/application/ui/context-menu.service';
import {
  buildCopyAction,
  buildDeleteAction,
  buildLockToggleAction,
} from '@axe/application/ui/tabletop-context-menu-actions';
import { AMBIENCE_BRIGHTNESS } from '@axe/domain/effect/ambience/ambience-brightness';
import { GROUND_AMBIENCE_GROUPS, GROUND_AMBIENCE_KINDS_BY_GROUP } from '@axe/domain/effect/ambience/ambience-kind';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { SHOWN_TO } from '@axe/domain/tabletop/shown-to';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';

/** How dense it is. Finer steps look no different, so there are three. */
const DENSITY_STEPS: readonly { labelKey: string; value: number }[] = [
  { labelKey: 'feature.ambience.densityThin', value: 0.3 },
  { labelKey: 'feature.ambience.densityNormal', value: 0.6 },
  { labelKey: 'feature.ambience.densityThick', value: 1 },
];

const SIZE_STEPS: readonly number[] = [2, 4, 6, 10, 16, 24];

export interface TableAmbienceContextMenuModel {
  actions: ContextMenuAction[];
  radialGroups: ContextMenuRadialGroup[];
}

/**
 * A ground ambience's right-click menu, as a flat list and as groups for the radial menu.
 *
 * It offers the settings panel, the kind, three densities and a set of square sizes, then lock, copy
 * and delete. Resizing keeps the ambience's centre where it was; a copy is unlocked. Every entry
 * changes the ambience and is marked with it, so that the menu offers them only to a reader who may
 * change the board (`ContextMenuAction.writes`); the entries for its switches, which hold their own
 * say over who is offered what, come before copying.
 */
export function buildTableAmbienceContextMenuModel(
  ambience: TableAmbience,
  gridSize: number,
  onEdit: () => void,
  t: TranslateFn,
  switchEntries: readonly ContextMenuAction[] = []
): TableAmbienceContextMenuModel {
  const settingsAction: ContextMenuAction = {
    name: t('feature.ambience.contextMenu.settings'),
    action: () => onEdit(),
  };

  const kindAction: ContextMenuAction = {
    name: t('feature.ambience.contextMenu.kind'),
    action: undefined,
    subActions: GROUND_AMBIENCE_GROUPS.map((group) => {
      const kinds = GROUND_AMBIENCE_KINDS_BY_GROUP[group];
      return {
        name: (kinds.includes(ambience.kind) ? '✔ ' : '') + t(`feature.ambience.groundGroup.${group}`),
        action: undefined,
        subActions: kinds.map((kind) => ({
          name: (ambience.kind === kind ? '✔ ' : '') + t(`feature.ambience.kind.${kind}`),
          action: () => {
            ambience.ambienceKind = kind;
            SoundEffect.play(PresetSound.sweep);
          },
        })),
      };
    }),
  };

  const densityAction: ContextMenuAction = {
    name: t('feature.ambience.contextMenu.density'),
    action: undefined,
    subActions: DENSITY_STEPS.map((step) => ({
      name: (Math.abs(ambience.density - step.value) < 0.05 ? '✔ ' : '') + t(step.labelKey),
      action: () => {
        ambience.ambienceDensity = step.value;
        SoundEffect.play(PresetSound.sweep);
      },
    })),
  };

  const sizeAction: ContextMenuAction = {
    name: t('feature.ambience.contextMenu.size'),
    action: undefined,
    subActions: SIZE_STEPS.map((size) => ({
      name: (ambience.width === size && ambience.height === size ? '✔ ' : '') + `${size} × ${size}`,
      action: () => {
        resize(ambience, size, gridSize);
        SoundEffect.play(PresetSound.sweep);
      },
    })),
  };

  const sightAction: ContextMenuAction = {
    name: (ambience.blocksSight ? '✔ ' : '') + t('feature.ambience.contextMenu.blocksSight'),
    action: () => {
      ambience.blocksSight = !ambience.blocksSight;
      SoundEffect.play(PresetSound.sweep);
    },
  };

  const brightnessAction: ContextMenuAction = {
    name: t('feature.ambience.contextMenu.brightness'),
    action: undefined,
    subActions: AMBIENCE_BRIGHTNESS.map((shade) => ({
      name: (ambience.shade === shade ? '✔ ' : '') + t(`feature.ambience.brightness_${shade}`),
      action: () => {
        ambience.brightness = shade;
        SoundEffect.play(PresetSound.sweep);
      },
    })),
  };

  const shownToAction: ContextMenuAction = {
    name: t('feature.ambience.contextMenu.shownTo'),
    action: undefined,
    subActions: SHOWN_TO.map((shown) => ({
      name: (ambience.shows === shown ? '✔ ' : '') + t(`feature.tabletop.shownTo_${shown}`),
      action: () => {
        ambience.shownTo = shown;
        SoundEffect.play(PresetSound.sweep);
      },
    })),
  };

  const lockAction = buildLockToggleAction(ambience.isLock, (next) => (ambience.isLock = next), t);
  const copyAction = buildCopyAction(ambience, gridSize, t, {
    sound: PresetSound.cardPut,
    afterClone: (clone) => (clone.isLock = false),
  });
  const deleteAction = buildDeleteAction(ambience, t);

  const writing = (entries: ContextMenuAction[]): ContextMenuAction[] =>
    entries.map((entry) => (entry === ContextMenuSeparator ? entry : { ...entry, writes: ambience }));
  const appearanceActions = writing([
    settingsAction,
    kindAction,
    densityAction,
    sizeAction,
    sightAction,
    brightnessAction,
    shownToAction,
  ]);
  const objectActions = writing([lockAction, copyAction, deleteAction]);
  return {
    actions: [
      ...appearanceActions,
      ...writing([lockAction]),
      ContextMenuSeparator,
      ...(switchEntries.length > 0 ? [...switchEntries, ContextMenuSeparator] : []),
      ...writing([copyAction, deleteAction]),
    ],
    radialGroups: [
      {
        name: t('feature.ambience.contextMenu.radialAppearance'),
        icon: 'auto_awesome',
        actions: appearanceActions,
      },
      {
        name: t('feature.ambience.contextMenu.radialObject'),
        icon: 'settings',
        actions: [...switchEntries, ...objectActions],
      },
    ],
  };
}

/** Moves up and left by half of what it gains, so the centre stays put. */
function resize(ambience: TableAmbience, size: number, gridSize: number): void {
  const shiftX = ((ambience.width - size) * gridSize) / 2;
  const shiftY = ((ambience.height - size) * gridSize) / 2;
  ambience.width = size;
  ambience.height = size;
  ambience.location.x += shiftX;
  ambience.location.y += shiftY;
  ambience.update();
}

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  type AmbienceKind,
  ambiencePalette,
  GROUND_AMBIENCE_GROUPS,
  GROUND_AMBIENCE_KINDS_BY_GROUP,
} from '@axe/domain/effect/ambience/ambience-kind';
import { WIDEST_BRUSH } from '@axe/domain/map-editor/grid-cells';
import type { AmbiencePaintSpec } from '@axe/domain/tabletop/function-paint';
import { FLOW_DIRECTIONS } from '@axe/domain/tabletop/water/water-flow';
import { WATER_PRESET_IDS, type WaterPresetId, waterPresetOf } from '@axe/domain/tabletop/water/water-presets';
import { MAX_SURFACE_CELLS } from '@axe/domain/tabletop/water/water-surface';
import { LOOK_WAYS, lookPictureUrl, MapEditorLooks } from '@axe/features/map-editor/editor/map-editor-looks';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TranslocoModule } from '@jsverse/transloco';

/** One look to choose, and of water one of the ways it may look. */
interface LookTile {
  readonly id: string;
  readonly kind: AmbienceKind;
  readonly water: WaterPresetId | null;
  readonly labelKey: string;
  readonly picture: string;
}

/** A share of a look set by a slider, as a percentage. */
type LookShare = 'density' | 'turbidity' | 'dirt' | 'leaves' | 'flowSpeed' | 'ice';

function tileOf(kind: AmbienceKind, water: WaterPresetId | null = null): LookTile {
  const id = water ? `${kind}_${water}` : kind;
  const labelKey = water ? `feature.ambience.waterPreset_${water}` : `feature.ambience.kind.${kind}`;
  return { id, kind, water, labelKey, picture: lookPictureUrl(id) };
}

/**
 * The water, the fire, the fog and whatever else is laid over the ground of the map, by their pictures, with how a hand
 * lays them and how the one in hand looks.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-look-tool',
  templateUrl: './map-editor-look-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [FormsModule, NgTemplateOutlet, TranslocoModule],
})
export class MapEditorLookToolComponent {
  protected readonly looks = inject(MapEditorLooks);
  protected readonly state = inject(MapEditorState);

  protected readonly ways = LOOK_WAYS;
  protected readonly widestBrush = WIDEST_BRUSH;
  protected readonly deepest = MAX_SURFACE_CELLS;
  protected readonly flowDirections = FLOW_DIRECTIONS;
  protected readonly groups = [
    { id: 'water', labelKey: 'feature.ambience.kind.water', tiles: WATER_PRESET_IDS.map((id) => tileOf('water', id)) },
    ...GROUND_AMBIENCE_GROUPS.map((group) => ({
      id: group,
      labelKey: `feature.ambience.groundGroup.${group}`,
      tiles: GROUND_AMBIENCE_KINDS_BY_GROUP[group].filter((kind) => kind !== 'water').map((kind) => tileOf(kind)),
    })),
  ];
  /** What water is set by besides its colour and how thick it is. */
  protected readonly waterShares: readonly { key: LookShare; labelKey: string }[] = [
    { key: 'turbidity', labelKey: 'feature.ambience.turbidityLabel' },
    { key: 'dirt', labelKey: 'feature.ambience.dirtLabel' },
    { key: 'leaves', labelKey: 'feature.ambience.leavesLabel' },
    { key: 'ice', labelKey: 'feature.ambience.iceLabel' },
    { key: 'flowSpeed', labelKey: 'feature.ambience.flowSpeedLabel' },
  ];

  protected readonly densityShare: { $implicit: { key: LookShare; labelKey: string } } = {
    $implicit: { key: 'density', labelKey: 'feature.ambience.densityLabel' },
  };

  protected readonly held = computed(() => {
    const { color, turbidity, dirt, leaves } = this.looks.look();
    const kind = this.looks.kind();
    if (kind !== 'water') return kind as string;
    const preset = waterPresetOf(color, turbidity, dirt, leaves);
    return preset ? `water_${preset}` : '';
  });
  protected readonly colour = computed(() => this.looks.look().color || ambiencePalette(this.looks.kind()).primary);

  protected percentOf(key: LookShare): number {
    return Math.round(this.looks.look()[key] * 100);
  }

  protected setPercent(key: LookShare, percent: number): void {
    this.looks.change({ [key]: percent / 100 } as Partial<AmbiencePaintSpec>);
  }

  protected number(event: Event): number {
    return (event.target as HTMLInputElement).valueAsNumber;
  }
}
